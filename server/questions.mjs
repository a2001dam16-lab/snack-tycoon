// 題目池：把 Claude 出的題目驗證過、存起來，再一點一點發給遊戲。
// 出題在背景做，小朋友不用等；每個帳號每天有上限，才不會把額度用完。
import path from 'node:path';
import crypto from 'node:crypto';
import { readJson, writeJson, today } from './store.mjs';

export const SUBJECTS = { math: 'm', chinese: 'c', english: 'e' };
export const SUBJECT_ZH = { math: '數學應用題', chinese: '國語', english: '英文' };

// 遊戲裡的題型代號 → 單元名稱（用來告訴 Claude 小朋友哪裡比較弱）
export const TYPE_NAMES = {
  count: '數數', add: '20 以內加法', sub: '20 以內減法', compare: '比大小',
  add2: '兩位數加法', sub2: '兩位數減法', change: '找零錢', times: '乘法',
  times9: '九九乘法', divide: '除法', add3: '三位數加減', change3: '找零錢（大數字）',
  word: '認字', zhuyin: '注音拼讀', pic2word: '看圖選字', word2: '認詞語', measure: '量詞', opposite: '相反詞', fill: '填字',
  abc: '英文字母', english: '英文單字', engnum: '英文數字', pic2eng: '看圖選英文', color: '英文顏色', spell: '英文拼字',
  mul2: '多位數乘法', div2: '多位數除法', frac: '同分母分數加減', dec: '小數加減',
  factor: '因數和倍數', fracadd2: '異分母分數加減', decmul: '小數乘法', area: '面積',
  gcdlcm: '公因數和公倍數', percent: '折扣和百分率', ratio: '比', speed: '速率',
  fill2: '同音字、形近字辨別', synonym: '相似詞', antonym2: '相反詞（詞語）', idiom: '成語', idiommean: '成語的意思', conj: '關聯詞', rhetoric: '修辭',
  envocab: '英文生活單字', engram: '英文文法', enqa: '英文問答',
  ai_m: '數學應用題', ai_c: '國語綜合', ai_e: '英文綜合'
};

export const GRADE_SCOPE = [
  '數學：數數、20 以內加減、比大小｜國語：認字、注音拼讀、簡單詞語｜英文：字母、最簡單的單字、數字',
  '數學：100 以內加減、找零錢、乘法入門｜國語：詞語、量詞、相反詞｜英文：單字、顏色',
  '數學：九九乘法、除法、三位數加減｜國語：相反詞、量詞、短句填空｜英文：生活單字、拼字',
  '數學：多位數乘除、同分母分數加減、小數加減｜國語：同音字和形近字、相似詞、成語｜英文：生活單字、簡單文法、拼字',
  '數學：因數倍數、異分母分數、小數乘法、面積｜國語：成語、關聯詞、相反詞｜英文：單字、文法、問答',
  '數學：公因數公倍數、折扣和百分率、比、速率｜國語：成語意思、修辭、關聯詞｜英文：單字、過去式和比較級、點餐問答'
];

// 請 Claude 照這個格式回答（結構化輸出）。三個選項分開寫，伺服器自己洗牌，
// 就不會有「答案是第幾個」對不上的問題。
export const QUESTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['questions'],
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['subject', 'skill', 'stem', 'correct', 'wrong1', 'wrong2', 'hint', 'explain', 'expr'],
        properties: {
          subject: { type: 'string', enum: ['math', 'chinese', 'english'] },
          skill: { type: 'string', description: '這題練習的觀念，2 到 6 個字' },
          stem: { type: 'string', description: '題目' },
          correct: { type: 'string', description: '正確的選項' },
          wrong1: { type: 'string', description: '錯的選項' },
          wrong2: { type: 'string', description: '另一個錯的選項' },
          hint: { type: 'string', description: '第一次答錯時的提示，不直接講答案' },
          explain: { type: 'string', description: '接在「答案是：」後面的解說，先寫答案再說原因' },
          expr: { type: 'string', description: '數學題：算出正確答案的算式；其他科目填空字串' }
        }
      }
    }
  }
};

// ---------------------------------------------------------------------------
// 驗算：只認得數字、+ - * / 和括號的小計算機（不用 eval）
// ---------------------------------------------------------------------------
export function safeEval(src) {
  const s = String(src || '').replace(/[×xX✕]/g, '*').replace(/[÷]/g, '/').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[－−]/g, '-').replace(/[＋]/g, '+').replace(/\s+/g, '');
  if (!s || s.length > 80 || !/^[0-9+\-*/().]+$/.test(s)) return NaN;
  let i = 0;
  const peek = () => s[i];
  function number() {
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (!m) return NaN;
    i += m[0].length;
    return Number(m[0]);
  }
  function factor() {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '(') {
      i++;
      const v = expr();
      if (peek() !== ')') return NaN;
      i++;
      return v;
    }
    return number();
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = s[i++];
      const r = factor();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = s[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const out = expr();
  return i === s.length && Number.isFinite(out) ? out : NaN;
}

// 從選項文字裡讀出數字：「150 元」→ 150、「3/4 個」→ 0.75、「1,200」→ 1200
export function leadingNumber(text) {
  const t = String(text || '').normalize('NFKC').replace(/(\d),(?=\d{3})/g, '$1').trim();
  let m = /^-?\s*(\d+)\s*\/\s*(\d+)/.exec(t);
  if (m && Number(m[2]) !== 0) return Number(m[1]) / Number(m[2]) * (t.startsWith('-') ? -1 : 1);
  m = /-?\d+(\.\d+)?/.exec(t);
  return m ? Number(m[0]) : NaN;
}

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const clean = (v, max) => String(v == null ? '' : v).normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max + 1);
export const normKey = v => String(v || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const HAN = /\p{Script=Han}/u;
const LATIN = /[A-Za-z]/;

// 檢查一題能不能用。回傳 { q } 或 { reason }。
export function validateQuestion(raw, grade) {
  if (!raw || typeof raw !== 'object') return { reason: '不是物件' };
  const s = SUBJECTS[raw.subject];
  if (!s) return { reason: '科目不對' };
  const q = {
    s,
    skill: clean(raw.skill, 10) || SUBJECT_ZH[raw.subject],
    stem: clean(raw.stem, 90),
    ok: clean(raw.correct, 40),
    no: [clean(raw.wrong1, 40), clean(raw.wrong2, 40)],
    hint: clean(raw.hint, 80),
    explain: clean(raw.explain, 120)
  };
  if (q.skill.length > 10) q.skill = q.skill.slice(0, 10);
  if (q.stem.length < 4 || q.stem.length > 90) return { reason: '題目太短或太長' };
  const opts = [q.ok, ...q.no];
  if (opts.some(o => !o || o.length > 40)) return { reason: '選項空白或太長' };
  if (new Set(opts.map(normKey)).size !== 3) return { reason: '選項重複' };
  if (!q.explain || q.explain.length > 120) return { reason: '解說空白或太長' };
  if (q.hint.length > 80) return { reason: '提示太長' };
  const all = [q.stem, ...opts, q.hint, q.explain, q.skill].join(' ');
  if (/https?:|www\.|@/i.test(all)) return { reason: '有網址' };
  if (s === 'c' && !HAN.test(q.stem)) return { reason: '國語題沒有中文' };
  if (s === 'e' && !LATIN.test(q.stem + opts.join(''))) return { reason: '英文題沒有英文' };
  if (s === 'm') {
    const v = safeEval(raw.expr);
    if (!Number.isFinite(v)) return { reason: '算式看不懂' };
    const got = leadingNumber(q.ok);
    const pct = /[%％]/.test(q.ok);
    if (!Number.isFinite(got) || !(near(got, v) || (pct && near(got, v * 100)))) return { reason: `驗算不合（算式 = ${v}，答案寫 ${q.ok}）` };
    if (q.no.some(w => { const n = leadingNumber(w); return Number.isFinite(n) && near(n, got) && normKey(w.replace(/[\d.,/\s-]/g, '')) === normKey(q.ok.replace(/[\d.,/\s-]/g, '')); })) return { reason: '錯的選項和答案一樣大' };
  }
  q.g = grade;
  q.id = `q${crypto.randomBytes(5).toString('hex')}`;
  return { q };
}

const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

// 哪些單元比較弱：至少作答 4 題、答對率不到七成，取最弱的四個
export function weakAreas(stats) {
  if (!stats || typeof stats !== 'object') return [];
  return Object.keys(stats).filter(k => TYPE_NAMES[k] && Array.isArray(stats[k])).map(k => {
    const c = Math.max(0, Number(stats[k][0]) || 0), n = Math.max(0, Number(stats[k][1]) || 0);
    return { name: TYPE_NAMES[k], rate: n ? c / n : 1, n };
  }).filter(w => w.n >= 4 && w.rate < 0.7).sort((a, b) => a.rate - b.rate).slice(0, 4);
}

export function createQuestionService({ dataDir, generate = null, batchSize = 10, dailyBatches = 4, log = console.log, now = () => Date.now() }) {
  const dir = path.join(dataDir, 'questions');
  const fileOf = acct => path.join(dir, `${acct}.json`);
  const busy = new Set();
  let coolUntil = 0;
  let lastError = '';

  const load = acct => {
    const st = readJson(fileOf(acct), null) || {};
    return {
      pool: Array.isArray(st.pool) ? st.pool : [],
      recent: Array.isArray(st.recent) ? st.recent : [],
      seen: Array.isArray(st.seen) ? st.seen : [],
      day: st.day || '', batches: st.batches || 0, made: st.made || 0
    };
  };
  const save = (acct, st) => writeJson(fileOf(acct), st);
  const quotaLeft = st => Math.max(0, dailyBatches - (st.day === today() ? st.batches : 0));

  async function refill(acct, grade, level, weak) {
    busy.add(acct);
    try {
      let st = load(acct);
      if (st.day !== today()) { st.day = today(); st.batches = 0; }
      st.batches += 1;                       // 先記一次：就算失敗也算，花費才有上限
      save(acct, st);
      const avoid = [...st.pool.map(q => q.stem), ...st.recent.slice(-30).map(r => r.stem)].slice(-40);
      const missed = st.recent.filter(r => r.missed).slice(-6).map(r => ({ stem: r.stem, skill: r.skill }));
      const out = await generate({ grade, level, count: batchSize, weak, missed, avoid });
      const rawList = out && Array.isArray(out.questions) ? out.questions : [];
      st = load(acct);                       // 等待期間檔案可能被改過，重新讀一次
      const seen = new Set(st.seen);
      let ok = 0;
      const dropped = [];
      for (const raw of rawList.slice(0, batchSize + 4)) {
        const res = validateQuestion(raw, grade);
        if (!res.q) { dropped.push(res.reason); continue; }
        const key = normKey(res.q.stem);
        if (seen.has(key)) { dropped.push('重複'); continue; }
        seen.add(key);
        st.pool.push(res.q);
        ok++;
      }
      st.seen = [...seen].slice(-800);
      st.pool = st.pool.slice(-80);
      st.made += ok;
      save(acct, st);
      lastError = '';
      const usage = out && out.usage;
      const u = usage ? `，用量 輸入 ${usage.input_tokens}／輸出 ${usage.output_tokens} tokens` : '';
      log(`[出題] ${acct}　${grade} 年級：收到 ${rawList.length} 題，通過 ${ok} 題${dropped.length ? `（沒過：${dropped.join('、')}）` : ''}${u}`);
    } catch (err) {
      const wait = err && err.coolSeconds ? err.coolSeconds : 600;
      coolUntil = now() + wait * 1000;
      lastError = err && err.message ? err.message : String(err);
      log(`[出題] 這次沒有成功：${lastError}（${Math.round(wait / 60)} 分鐘後再試）`);
    } finally {
      busy.delete(acct);
    }
  }

  return {
    enabled: () => !!generate,
    lastError: () => lastError,
    isBusy: acct => busy.has(acct),
    // 給測試用：等背景出題結束
    async idle() { while (busy.size) await new Promise(r => setTimeout(r, 10)); },

    next(acct, req = {}) {
      const grade = int(req.grade, 1, 6, 1), level = int(req.level, 0, 8, 0), have = int(req.have, 0, 500, 0);
      const st = load(acct);
      // 記下小朋友上次拿走的題目答得怎麼樣：答錯的觀念，下次會多出幾題練習
      if (Array.isArray(req.results)) {
        for (const r of req.results.slice(0, 60)) {
          const hit = r && st.recent.find(x => x.id === r.id);
          if (hit) hit.missed = !r.first;
        }
      }
      const want = Math.max(0, Math.min(12, 20 - have));
      const match = st.pool.filter(q => q.g === grade);
      const give = match.slice(0, want);
      if (give.length) {
        const ids = new Set(give.map(q => q.id));
        st.pool = st.pool.filter(q => !ids.has(q.id));
        for (const q of give) st.recent.push({ id: q.id, stem: q.stem, skill: q.skill, s: q.s });
        st.recent = st.recent.slice(-120);
      }
      save(acct, st);
      const left = match.length - give.length;
      const canMake = !!generate && !busy.has(acct) && now() >= coolUntil && quotaLeft(st) > 0;
      if (canMake && left < 6 && have + give.length < 16) {
        refill(acct, grade, level, weakAreas(req.stats));       // 不等它，背景慢慢出
      }
      return { questions: give, pending: busy.has(acct), quota: quotaLeft(load(acct)), ai: !!generate };
    }
  };
}
