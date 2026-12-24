// 全台台味小吃大亨：家用電腦後端
//   - 把遊戲（上一層的 index.html）送給平板
//   - 小朋友的帳號（暱稱＋PIN）和雲端存檔
//   - 請 Claude 出題（金鑰只留在這台電腦）
// 啟動：在 server 資料夾執行  npm start
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ensureDir, readJson, writeJson, today } from './store.mjs';
import { createAuth, DEVICE_MAX_AGE, SESSION_MAX_AGE } from './auth.mjs';
import { createQuestionService } from './questions.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 400 * 1024;
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8']
};

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(v && typeof v === 'object' ? v : {});
      } catch (_) { reject(Object.assign(new Error('bad json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

export function createApp({ dataDir, gameDir, generate = null, maxAccounts = 4, batchSize = 10, dailyBatches = 4, trustProxy = false, familyCode = true, log = console.log }) {
  ensureDir(dataDir);
  const auth = createAuth({ dataDir, maxAccounts });
  const questions = createQuestionService({ dataDir, generate, batchSize, dailyBatches, log });
  const saveDir = ensureDir(path.join(dataDir, 'saves'));
  const backupDir = ensureDir(path.join(saveDir, 'backup'));
  const saveFile = id => path.join(saveDir, `${id}.json`);

  function send(res, status, body, headers = {}) {
    const data = Buffer.from(JSON.stringify(body));
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length,
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers
    });
    res.end(data);
  }

  function cookie(req, name, value, maxAge) {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
  }

  // 隧道連進來的請求，真正的來源 IP 在 Cloudflare 加的標頭裡
  function clientIp(req) {
    const sock = req.socket.remoteAddress || '';
    const local = sock === '127.0.0.1' || sock === '::1' || sock === '::ffff:127.0.0.1';
    // 在 Docker 裡，隧道是從另一個容器連進來的（不是 127.0.0.1），所以用 TRUST_PROXY 表示可以相信這個標頭
    return ((local || trustProxy) && req.headers['cf-connecting-ip']) || sock;
  }

  // 每天第一次存檔前，把前一份留一個備份（保留 14 天），小朋友按到「全部重來」還救得回來
  function dailyBackup(id, prev) {
    if (!prev || !prev.save) return;
    const file = path.join(backupDir, `${id}-${today()}.json`);
    if (fs.existsSync(file)) return;
    writeJson(file, prev);
    const mine = fs.readdirSync(backupDir).filter(f => f.startsWith(`${id}-`)).sort();
    for (const f of mine.slice(0, Math.max(0, mine.length - 14))) fs.rmSync(path.join(backupDir, f), { force: true });
  }

  const api = {
    'GET /api/ping': async () => [200, { ok: true, app: 'snack-tycoon' }],

    'GET /api/me': async ctx => {
      const body = { ok: true, enrolled: ctx.enrolled, account: ctx.account ? { id: ctx.account.id, name: ctx.account.name } : null, ai: questions.enabled() };
      if (ctx.enrolled) { body.accounts = auth.listAccounts(); body.canAdd = body.accounts.length < auth.maxAccounts; }
      return [200, body];
    },

    'POST /api/enroll': async ctx => {
      const r = auth.enroll(ctx.body.code, ctx.ip);
      if (r.error === 'locked') return [429, { error: 'locked', wait: r.wait }];
      if (r.error) { log(`[登入] 家庭密碼輸入錯誤（${ctx.ip}）`); return [403, { error: 'wrong' }]; }
      log(`[登入] 新裝置通過家庭密碼（${ctx.ip}）`);
      return [200, { ok: true }, { 'Set-Cookie': cookie(ctx.req, 'dev', r.token, DEVICE_MAX_AGE) }];
    },

    'POST /api/accounts': async ctx => {
      if (!ctx.enrolled) return [403, { error: 'enroll' }];
      const r = auth.addAccount(ctx.body.name, ctx.body.pin);
      if (r.error) return [400, { error: r.error, message: r.message }];
      log(`[帳號] 新增「${r.account.name}」`);
      const token = auth.sessionToken(auth.getAccount(r.account.id));
      return [200, { ok: true, account: r.account }, { 'Set-Cookie': cookie(ctx.req, 'sid', token, SESSION_MAX_AGE) }];
    },

    'POST /api/login': async ctx => {
      if (!ctx.enrolled) return [403, { error: 'enroll' }];
      const r = auth.login(String(ctx.body.id || ''), ctx.body.pin);
      if (r.error === 'locked') return [429, { error: 'locked', wait: r.wait }];
      if (r.error) return [403, { error: 'wrong', wait: r.wait || 0 }];
      return [200, { ok: true, account: r.account }, { 'Set-Cookie': cookie(ctx.req, 'sid', r.token, SESSION_MAX_AGE) }];
    },

    'POST /api/logout': async ctx => [200, { ok: true }, { 'Set-Cookie': cookie(ctx.req, 'sid', '', 0) }],

    'GET /api/save': async ctx => {
      if (!ctx.account) return [401, { error: 'login' }];
      const cur = readJson(saveFile(ctx.account.id), null);
      return [200, cur ? { ok: true, rev: cur.rev, savedAt: cur.savedAt, save: cur.save } : { ok: true, rev: 0, savedAt: 0, save: null }];
    },

    // baseRev 是這台裝置上次同步到的版本；對不上代表別台裝置存過了，回 409 讓遊戲決定用哪一份
    'PUT /api/save': async ctx => {
      if (!ctx.account) return [401, { error: 'login' }];
      const { save, savedAt, baseRev, force } = ctx.body;
      if (!save || typeof save !== 'object' || Array.isArray(save) || typeof save.day !== 'number') return [400, { error: 'bad-save' }];
      const cur = readJson(saveFile(ctx.account.id), null);
      const rev = cur ? cur.rev : 0;
      if (!force && Number(baseRev) !== rev) return [409, { error: 'conflict', rev, savedAt: cur.savedAt, save: cur.save }];
      dailyBackup(ctx.account.id, cur);
      if (force && cur) writeJson(path.join(saveDir, `${ctx.account.id}.prev.json`), cur);
      const next = { rev: rev + 1, savedAt: Number(savedAt) || Date.now(), updatedAt: new Date().toISOString(), save };
      writeJson(saveFile(ctx.account.id), next);
      return [200, { ok: true, rev: next.rev }];
    },

    'POST /api/questions': async ctx => {
      if (!ctx.account) return [401, { error: 'login' }];
      return [200, { ok: true, ...questions.next(ctx.account.id, ctx.body) }];
    }
  };

  async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://x');
      const route = `${req.method} ${url.pathname}`;
      if (req.method === 'GET' && STATIC[url.pathname]) {
        const [name, type] = STATIC[url.pathname];
        const file = path.join(gameDir, name);
        if (!fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
        const data = fs.readFileSync(file);
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
        res.end(data);
        return;
      }
      const fn = api[route];
      if (!fn) return send(res, 404, { error: 'not-found' });
      if (req.method !== 'GET') {
        // 只接受遊戲自己送來的請求（別的網站沒辦法加這個標頭）
        if (req.headers['x-game'] !== '1') return send(res, 403, { error: 'forbidden' });
        const origin = req.headers.origin;
        let sameSite = true;
        if (origin) { try { sameSite = new URL(origin).host === req.headers.host; } catch (_) { sameSite = false; } }
        if (!sameSite) return send(res, 403, { error: 'forbidden' });
      }
      const cookies = parseCookies(req.headers.cookie);
      const ctx = {
        req, ip: clientIp(req),
        enrolled: !familyCode || auth.deviceOk(cookies.dev),   // FAMILY_CODE=off：不用家庭密碼，每台裝置都算通過
        account: null,
        body: req.method === 'GET' ? {} : await readBody(req)
      };
      if (ctx.enrolled) ctx.account = auth.sessionAccount(cookies.sid);
      const [status, body, headers] = await fn(ctx);
      send(res, status, body, headers);
    } catch (err) {
      if (!err.status) log(`[錯誤] ${req.method} ${req.url}：${err.stack || err}`);
      if (!res.headersSent) send(res, err.status || 500, { error: err.status ? 'bad-request' : 'server' });
      else res.end();
    }
  }

  return { handler, auth, questions };
}

// ---------------------------------------------------------------------------
// 直接執行這個檔案時：讀設定、啟動伺服器
// ---------------------------------------------------------------------------
async function main() {
  try { process.loadEnvFile(path.join(HERE, '.env')); } catch (_) { /* 沒有 .env 也可以 */ }
  const env = process.env;
  const port = Number(env.PORT) || 8787;
  const host = env.HOST || '127.0.0.1';
  const dataDir = path.resolve(HERE, env.DATA_DIR || 'data');
  const model = env.CLAUDE_MODEL || 'claude-opus-5-6';

  let generate = null;
  let aiNote = '';
  if (env.AI_QUESTIONS === 'off') {
    aiNote = '已關閉（AI_QUESTIONS=off）';
  } else {
    const { createClaudeGenerator } = await import('./claude.mjs');
    const gen = createClaudeGenerator({ model, effort: env.CLAUDE_EFFORT || 'medium' });
    const chk = await gen.check();
    if (chk.ok) { generate = gen; aiNote = `開啟，模型 ${chk.name}`; }
    else if (chk.why === 'no-credentials') aiNote = '關閉：找不到 Claude 的憑證（先執行 ant auth login，或在 server/.env 設定 ANTHROPIC_API_KEY）';
    else if (chk.why === 'bad-credentials') aiNote = '關閉：Claude 的憑證無效或過期了';
    else if (chk.why === 'bad-model') aiNote = `關閉：找不到模型 ${model}，請檢查 CLAUDE_MODEL`;
    else aiNote = `關閉：連不上 Claude（${chk.message}）`;
  }

  const app = createApp({
    dataDir, gameDir: path.resolve(HERE, '..'), generate,
    maxAccounts: Number(env.MAX_ACCOUNTS) || 4,
    batchSize: Number(env.AI_BATCH_SIZE) || 10,
    dailyBatches: Number(env.AI_DAILY_BATCHES) || 4,
    trustProxy: env.TRUST_PROXY === '1',
    familyCode: env.FAMILY_CODE !== 'off'
  });
  const server = http.createServer(app.handler);
  server.listen(port, host, () => {
    console.log('');
    console.log('  🍜 全台台味小吃大亨　家用伺服器');
    console.log(`  遊戲網址（這台電腦）：http://localhost:${port}/`);
    console.log(env.FAMILY_CODE === 'off' ? '  家庭密碼：已關閉（知道網址的人都看得到帳號名單、可以新增帳號）' : `  家庭密碼（每台平板輸入一次）：${app.auth.familyCode()}`);
    console.log(`  小朋友帳號：${app.auth.listAccounts().map(a => a.name).join('、') || '還沒有（在遊戲裡按「雲端存檔」就能新增）'}`);
    console.log(`  Claude 出題：${aiNote}`);
    console.log(`  資料放在：${dataDir}`);
    console.log('');
  });
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? `連接埠 ${port} 已經有人在用了（伺服器是不是已經開著？）` : err);
    process.exit(1);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
