// 伺服器的自動測試：  npm test
// 不會真的呼叫 Claude（用假的出題函式和假的 API 端點），所以不花錢。
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.mjs';
import { createClaudeGenerator } from '../claude.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'snack-'));
const listen = handler => new Promise(resolve => {
  const srv = http.createServer(handler);
  srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
});

// 會記住 cookie 的小客戶端（模擬一台平板）
function device(base) {
  const jar = {};
  return async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', 'x-game': '1', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: res.status, body: await res.json().catch(() => null), cookies: res.headers.getSetCookie() };
  };
}

const goodQ = (i, extra = {}) => ({ subject: 'chinese', skill: '成語', stem: `第 ${i} 題：「一石二＿＿」空格要填什麼？`, correct: '鳥', wrong1: '島', wrong2: '烏', hint: '想想會飛的動物', explain: '鳥。一石二鳥是成語', expr: '', ...extra });

async function setup(opts = {}) {
  const dataDir = tmp();
  const gameDir = tmp();
  fs.writeFileSync(path.join(gameDir, 'index.html'), '<!doctype html><title>game</title>');
  const app = createApp({ dataDir, gameDir, log: () => {}, ...opts });
  const { srv, base } = await listen(app.handler);
  return { app, srv, base, dataDir, close: () => new Promise(r => { srv.close(r); srv.closeAllConnections(); }) };
}

test('遊戲頁面送得出來，其他路徑一律 404', async () => {
  const s = await setup();
  const home = await fetch(s.base + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /game/);
  for (const p of ['/server.mjs', '/data/config.json', '/../server/.env', '/api/nope']) {
    assert.equal((await fetch(s.base + p)).status, 404, p);
  }
  await s.close();
});

test('關掉家庭密碼（FAMILY_CODE=off）：不用輸入就能新增帳號，PIN 照樣要對', async () => {
  const s = await setup({ familyCode: false });
  const d = device(s.base);
  let r = await d('GET', '/api/me');
  assert.deepEqual([r.body.enrolled, r.body.accounts, r.body.canAdd], [true, [], true]);
  r = await d('POST', '/api/accounts', { name: '小明', pin: '2468' });
  assert.equal(r.status, 200);
  const d2 = device(s.base);
  const id = (await d2('GET', '/api/me')).body.accounts[0].id;
  assert.equal((await d2('POST', '/api/login', { id, pin: '0000' })).status, 403);
  assert.equal((await d2('GET', '/api/save')).status, 401);
  assert.equal((await d2('POST', '/api/login', { id, pin: '2468' })).status, 200);
  assert.equal((await d2('GET', '/api/save')).status, 200);
  await s.close();
});

test('家庭密碼 → 新增帳號 → PIN 登入', async () => {
  const s = await setup();
  const d = device(s.base);
  let r = await d('GET', '/api/me');
  assert.deepEqual([r.body.enrolled, r.body.account, r.body.accounts], [false, null, undefined]);

  assert.equal((await d('POST', '/api/accounts', { name: '哥哥', pin: '1234' })).status, 403, '沒輸入家庭密碼不能新增帳號');
  assert.equal((await d('POST', '/api/enroll', { code: 'AAAA-AAAA' })).status, 403);
  r = await d('POST', '/api/enroll', { code: s.app.auth.familyCode().toLowerCase().replace('-', ' ') });
  assert.equal(r.status, 200, '大小寫、空白、橫線都不影響');
  assert.match(r.cookies[0], /HttpOnly/);

  assert.equal((await d('POST', '/api/accounts', { name: '哥哥', pin: '12' })).status, 400);
  r = await d('POST', '/api/accounts', { name: '哥哥', pin: '1234' });
  assert.equal(r.body.account.name, '哥哥');
  assert.equal((await d('POST', '/api/accounts', { name: '哥哥', pin: '9999' })).body.error, 'taken');
  assert.equal((await d('GET', '/api/me')).body.account.name, '哥哥');

  // 另一台平板：要先輸入家庭密碼，才看得到帳號、才能登入
  const d2 = device(s.base);
  assert.equal((await d2('POST', '/api/login', { id: 'k1', pin: '1234' })).status, 403);
  await d2('POST', '/api/enroll', { code: s.app.auth.familyCode() });
  assert.deepEqual((await d2('GET', '/api/me')).body.accounts, [{ id: 'k1', name: '哥哥' }]);
  assert.equal((await d2('POST', '/api/login', { id: 'k1', pin: '0000' })).status, 403);
  assert.equal((await d2('POST', '/api/login', { id: 'k1', pin: '1234' })).status, 200);
  assert.equal((await d2('GET', '/api/save')).status, 200);
  await d2('POST', '/api/logout');
  assert.equal((await d2('GET', '/api/save')).status, 401);

  // 重設 PIN 之後，舊的登入失效
  s.app.auth.setPin('哥哥', '5678');
  assert.equal((await d('GET', '/api/save')).status, 401);
  await s.close();
});

test('PIN 連錯五次會鎖住；家庭密碼亂試也會鎖', async () => {
  const s = await setup();
  const d = device(s.base);
  await d('POST', '/api/enroll', { code: s.app.auth.familyCode() });
  await d('POST', '/api/accounts', { name: '妹妹', pin: '2468' });
  await d('POST', '/api/logout');
  for (let i = 0; i < 5; i++) assert.equal((await d('POST', '/api/login', { id: 'k1', pin: '1111' })).status, 403);
  const locked = await d('POST', '/api/login', { id: 'k1', pin: '2468' });
  assert.equal(locked.status, 429, '鎖住的時候，就算密碼對也不行');
  assert.ok(locked.body.wait > 0);

  const bad = device(s.base);
  for (let i = 0; i < 5; i++) await bad('POST', '/api/enroll', { code: 'ZZZZ-ZZZZ' });
  assert.equal((await bad('POST', '/api/enroll', { code: s.app.auth.familyCode() })).status, 429);
  await s.close();
});

test('別的網站送來的請求會被擋掉', async () => {
  const s = await setup();
  const d = device(s.base);
  assert.equal((await d('POST', '/api/enroll', { code: 'x' }, { 'x-game': '' })).status, 403);
  assert.equal((await d('POST', '/api/enroll', { code: 'x' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await d('POST', '/api/enroll', { code: 'x' }, { origin: 'null' })).status, 403);
  await s.close();
});

test('存檔：版本對不上回 409，強制覆蓋會留備份', async () => {
  const s = await setup();
  const d = device(s.base);
  await d('POST', '/api/enroll', { code: s.app.auth.familyCode() });
  await d('POST', '/api/accounts', { name: '哥哥', pin: '1234' });
  assert.deepEqual((await d('GET', '/api/save')).body, { ok: true, rev: 0, savedAt: 0, save: null });
  assert.equal((await d('PUT', '/api/save', { save: { cash: 1 }, baseRev: 0 })).status, 400, '不像存檔的東西不收');

  let r = await d('PUT', '/api/save', { save: { day: 3, cash: 500 }, savedAt: 1000, baseRev: 0 });
  assert.deepEqual(r.body, { ok: true, rev: 1 });
  r = await d('PUT', '/api/save', { save: { day: 4, cash: 900 }, savedAt: 2000, baseRev: 1 });
  assert.equal(r.body.rev, 2);

  // 另一台裝置拿著舊版本來存
  r = await d('PUT', '/api/save', { save: { day: 9, cash: 1 }, savedAt: 1500, baseRev: 1 });
  assert.equal(r.status, 409);
  assert.deepEqual([r.body.rev, r.body.savedAt, r.body.save.day], [2, 2000, 4]);
  r = await d('PUT', '/api/save', { save: { day: 9, cash: 1 }, savedAt: 3000, baseRev: 1, force: true });
  assert.equal(r.body.rev, 3);
  assert.equal((await d('GET', '/api/save')).body.save.day, 9);
  const prev = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'saves', 'k1.prev.json'), 'utf8'));
  assert.equal(prev.save.day, 4, '被蓋掉的那一份有留下來');
  assert.equal(fs.readdirSync(path.join(s.dataDir, 'saves', 'backup')).length, 1, '每天一份備份');
  await s.close();
});

test('出題：背景補題、驗證、每天上限', async () => {
  const calls = [];
  const generate = async req => {
    calls.push(req);
    return {
      usage: { input_tokens: 900, output_tokens: 1500 },
      questions: [
        goodQ(calls.length * 10 + 1), goodQ(calls.length * 10 + 2), goodQ(calls.length * 10 + 3),
        goodQ(calls.length * 10 + 1),                                                  // 重複的題目
        goodQ(99, { wrong1: '鳥' }),                                                    // 選項重複
        { subject: 'math', skill: '找零錢', stem: `第 ${calls.length} 批：滷肉飯 35 元，買 3 碗付 200 元，找多少？`, correct: '95 元', wrong1: '105 元', wrong2: '85 元', hint: '先算三碗多少錢', explain: '95 元', expr: '200-35*3' },
        { subject: 'math', skill: '乘法', stem: `第 ${calls.length} 批：一串 15 元，買 4 串多少元？`, correct: '50 元', wrong1: '60 元', wrong2: '45 元', hint: '', explain: '60 元', expr: '15*4' }  // 答案和算式對不上
      ]
    };
  };
  const logs = [];
  const s = await setup({ generate, dailyBatches: 2, batchSize: 6, log: m => logs.push(m) });
  const d = device(s.base);
  await d('POST', '/api/enroll', { code: s.app.auth.familyCode() });
  await d('POST', '/api/accounts', { name: '哥哥', pin: '1234' });

  let r = await d('POST', '/api/questions', { grade: 4, level: 3, have: 0, stats: { idiom: [1, 6], add: [9, 10] } });
  assert.deepEqual([r.body.questions.length, r.body.pending, r.body.ai], [0, true, true], '第一次是空的，但已經開始在背景出題');
  await s.app.questions.idle();
  assert.equal(calls.length, 1);
  assert.match(logs.find(l => l.startsWith('[出題]')), /收到 7 題，通過 4 題.*輸出 1500 tokens/, '紀錄裡看得到用量');
  assert.equal(s.app.questions.lastError(), '');
  assert.deepEqual([calls[0].grade, calls[0].level, calls[0].count], [4, 3, 6]);
  assert.deepEqual(calls[0].weak.map(w => w.name), ['成語'], '弱點只挑答對率低的');

  r = await d('POST', '/api/questions', { grade: 4, level: 3, have: 0 });
  const got = r.body.questions;
  assert.equal(got.length, 4, '7 題裡只有 4 題通過驗證');
  assert.deepEqual(Object.keys(got[0]).sort(), ['explain', 'g', 'hint', 'id', 'no', 'ok', 's', 'skill', 'stem']);
  assert.deepEqual(got.map(q => q.s), ['c', 'c', 'c', 'm']);
  await s.app.questions.idle();                       // 題目拿光了，又補了一批（今天第二批）
  assert.equal(calls.length, 2);
  assert.ok(calls[1].avoid.some(a => a.includes('第 11 題')), '出過的題目會請 Claude 避開');

  // 回報答錯的題目，下次出題會帶上
  r = await d('POST', '/api/questions', { grade: 4, level: 3, have: 0, results: [{ id: got[0].id, first: false }, { id: got[1].id, first: true }] });
  assert.equal(r.body.quota, 0);
  await s.app.questions.idle();
  assert.equal(calls.length, 2, '今天的上限到了，不再出題');
  r = await d('POST', '/api/questions', { grade: 4, level: 3, have: 20 });
  assert.equal(r.body.questions.length, 0, '平板上還有很多題就不再發');
  assert.equal((await d('POST', '/api/questions', { grade: 5, have: 0 })).body.questions.length, 0, '別的年級的題目不會混進來');
  await s.close();
});

test('沒有 Claude 憑證時，其他功能照常', async () => {
  const s = await setup();
  const d = device(s.base);
  await d('POST', '/api/enroll', { code: s.app.auth.familyCode() });
  await d('POST', '/api/accounts', { name: '哥哥', pin: '1234' });
  const r = await d('POST', '/api/questions', { grade: 2, have: 0 });
  assert.deepEqual([r.status, r.body.questions.length, r.body.pending, r.body.ai], [200, 0, false, false]);
  assert.equal((await d('GET', '/api/me')).body.ai, false);
  await s.close();
});

// ---- 假的 Claude API：檢查 SDK 實際送出去的請求，和各種回覆的處理 ----
async function fakeClaude(replies) {
  const seen = [];
  const { srv, base } = await listen((req, res) => {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      seen.push({ url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
      const reply = replies[Math.min(seen.length - 1, replies.length - 1)];
      res.writeHead(reply.status || 200, { 'content-type': 'application/json', 'request-id': 'req_test' });
      res.end(JSON.stringify(reply.status ? reply.body : {
        id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_sequence: null,
        usage: { input_tokens: 900, output_tokens: 1200 }, stop_details: null, ...reply
      }));
    });
  });
  const gen = createClaudeGenerator({ model: 'claude-opus-5-6', effort: 'medium', log: () => {}, clientOptions: { baseURL: base, apiKey: 'test-key', maxRetries: 0 } });
  return { gen, seen, close: () => new Promise(r => { srv.close(r); srv.closeAllConnections(); }) };
}
const textReply = obj => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(obj) }] });
const REQ = { grade: 5, level: 2, count: 4, weak: [], missed: [], avoid: [] };

test('Claude 請求的格式正確，回覆讀得出來', async () => {
  const f = await fakeClaude([textReply({ questions: [goodQ(1)] })]);
  const out = await f.gen(REQ);
  assert.equal(out.questions.length, 1);
  assert.equal(out.usage.output_tokens, 1200);
  const { url, headers, body } = f.seen[0];
  assert.match(url, /^\/v1\/messages/);
  assert.equal(headers.authorization, 'Bearer test-key');
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(body.model, 'claude-opus-5-6');
  assert.equal(body.fallbacks, 'default');
  assert.deepEqual(body.thinking, { type: 'adaptive' });
  assert.equal(body.output_config.effort, 'medium');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.deepEqual(body.output_config.format.schema.required, ['questions']);
  assert.equal(body.betas, undefined, 'betas 走標頭，不在 body 裡');
  for (const banned of ['temperature', 'top_p', 'top_k', 'tool_choice']) assert.equal(body[banned], undefined, banned);
  assert.match(body.system, /國小老師/);
  assert.match(body.messages[0].content, /五年級/);
  await f.close();
});

test('格式不合會重試一次；拒答和錯誤會變成看得懂的訊息', async () => {
  let f = await fakeClaude([{ stop_reason: 'schema_enforcement_failed', content: [] }, textReply({ questions: [goodQ(1), goodQ(2)] })]);
  assert.equal((await f.gen(REQ)).questions.length, 2);
  assert.equal(f.seen.length, 2);
  await f.close();

  f = await fakeClaude([{ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"questions":[{"subj' }] }]);
  await assert.rejects(f.gen(REQ), /格式一直不對/);
  assert.equal(f.seen.length, 2, '最多只試兩次');
  await f.close();

  f = await fakeClaude([{ stop_reason: 'refusal', content: [], stop_details: { type: 'refusal', category: 'general_harms', explanation: null } }]);
  await assert.rejects(f.gen(REQ), /拒絕.*general_harms/);
  assert.equal(f.seen.length, 1, '拒答不重試');
  await f.close();

  f = await fakeClaude([{ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } }]);
  await assert.rejects(f.gen(REQ), err => /憑證無效/.test(err.message) && err.coolSeconds === 3600);
  assert.deepEqual(await f.gen.check(), { ok: false, why: 'bad-credentials' });
  await f.close();

  f = await fakeClaude([{ status: 429, body: { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } } }]);
  await assert.rejects(f.gen(REQ), /429/);
  await f.close();
});
