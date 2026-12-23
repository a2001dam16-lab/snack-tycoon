// 帳號與登入：
//   1. 「家庭密碼」：爸媽在每台裝置輸入一次，這台裝置才看得到登入畫面（擋掉網路上亂試的人）
//   2. 小朋友的暱稱＋PIN：選自己的名字、輸入 4～6 位數字
// 登入狀態放在簽章過的 HttpOnly cookie 裡，伺服器不用另外存 session。
import crypto from 'node:crypto';
import path from 'node:path';
import { readJson, writeJson } from './store.mjs';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 不放 0/O、1/I，免得看錯
const DAY = 86400;
export const DEVICE_MAX_AGE = 400 * DAY;
export const SESSION_MAX_AGE = 180 * DAY;

const b64 = buf => Buffer.from(buf).toString('base64url');
const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function newFamilyCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex');
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function cleanName(raw) {
  return String(raw || '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').trim().slice(0, 8);
}
export const validPin = pin => /^\d{4,6}$/.test(String(pin || ''));

export function createAuth({ dataDir, maxAccounts = 4, now = () => Date.now() }) {
  const configFile = path.join(dataDir, 'config.json');
  const accountsFile = path.join(dataDir, 'accounts.json');

  let config = readJson(configFile, null);
  let created = false;
  if (!config || !config.familyCode || !config.secret) {
    config = { familyCode: newFamilyCode(), secret: crypto.randomBytes(32).toString('hex') };
    writeJson(configFile, config);
    created = true;
  }
  const loadAccounts = () => readJson(accountsFile, []);
  const saveAccounts = list => writeJson(accountsFile, list);

  // ---- 簽章 token ----
  const sign = payload => {
    const body = b64(JSON.stringify(payload));
    const mac = crypto.createHmac('sha256', config.secret).update(body).digest('base64url');
    return `${body}.${mac}`;
  };
  const verify = token => {
    if (typeof token !== 'string' || token.length > 600) return null;
    const i = token.lastIndexOf('.');
    if (i < 1) return null;
    const body = token.slice(0, i);
    const mac = crypto.createHmac('sha256', config.secret).update(body).digest('base64url');
    if (!safeEqual(mac, token.slice(i + 1))) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (!p || typeof p !== 'object' || !(p.exp > now() / 1000)) return null;
      return p;
    } catch (_) { return null; }
  };

  // ---- 試錯限制（放記憶體就好，重開機會歸零）----
  const fails = new Map();
  const blockedFor = key => {
    const f = fails.get(key);
    return f && f.until > now() ? Math.ceil((f.until - now()) / 1000) : 0;
  };
  // 連錯 limit 次就鎖住；一直錯，鎖的時間加倍（最多一小時）
  const noteFail = (key, limit, baseSec) => {
    const f = fails.get(key) || { n: 0, until: 0, locks: 0 };
    f.n += 1;
    if (f.n >= limit) {
      f.until = now() + Math.min(3600, baseSec * 2 ** f.locks) * 1000;
      f.locks += 1; f.n = 0;
    }
    fails.set(key, f);
    if (fails.size > 5000) fails.clear();
  };
  const clearFail = key => fails.delete(key);

  const publicAccount = a => ({ id: a.id, name: a.name });

  return {
    created,
    maxAccounts,
    familyCode: () => config.familyCode,
    // 換一組家庭密碼：所有裝置和登入都會失效
    resetFamilyCode() {
      config = { familyCode: newFamilyCode(), secret: crypto.randomBytes(32).toString('hex') };
      writeJson(configFile, config);
      return config.familyCode;
    },

    listAccounts: () => loadAccounts().map(publicAccount),
    getAccount: id => loadAccounts().find(a => a.id === id) || null,

    addAccount(rawName, pin) {
      const name = cleanName(rawName);
      if (!name) return { error: 'name', message: '請輸入暱稱' };
      if (!validPin(pin)) return { error: 'pin', message: '密碼要 4 到 6 個數字' };
      const list = loadAccounts();
      if (list.length >= maxAccounts) return { error: 'full', message: '帳號已經滿了' };
      if (list.some(a => a.name === name)) return { error: 'taken', message: '這個暱稱有人用了' };
      const salt = crypto.randomBytes(16).toString('hex');
      let n = list.length + 1;
      while (list.some(a => a.id === `k${n}`)) n++;
      const acct = { id: `k${n}`, name, salt, hash: hashPin(pin, salt), pinVer: 1, createdAt: new Date(now()).toISOString() };
      list.push(acct);
      saveAccounts(list);
      return { account: publicAccount(acct) };
    },
    setPin(idOrName, pin) {
      if (!validPin(pin)) return { error: 'pin', message: '密碼要 4 到 6 個數字' };
      const list = loadAccounts();
      const acct = list.find(a => a.id === idOrName || a.name === idOrName);
      if (!acct) return { error: 'missing', message: '找不到這個帳號' };
      acct.salt = crypto.randomBytes(16).toString('hex');
      acct.hash = hashPin(pin, acct.salt);
      acct.pinVer = (acct.pinVer || 1) + 1;     // 舊的登入全部失效
      saveAccounts(list);
      clearFail(`pin:${acct.id}`);
      return { account: publicAccount(acct) };
    },
    removeAccount(idOrName) {
      const list = loadAccounts();
      const acct = list.find(a => a.id === idOrName || a.name === idOrName);
      if (!acct) return { error: 'missing', message: '找不到這個帳號' };
      saveAccounts(list.filter(a => a !== acct));
      return { account: publicAccount(acct) };
    },

    // ---- 裝置（家庭密碼）----
    enroll(code, ip) {
      const wait = blockedFor(`enroll:${ip}`) || blockedFor('enroll:*');
      if (wait) return { error: 'locked', wait };
      if (!safeEqual(normCode(code), normCode(config.familyCode))) {
        noteFail(`enroll:${ip}`, 5, 300);
        noteFail('enroll:*', 40, 900);        // 全部加起來也有上限：換 IP 亂試也沒用
        return { error: 'wrong' };
      }
      clearFail(`enroll:${ip}`);
      return { token: sign({ k: 'dev', id: crypto.randomBytes(6).toString('hex'), exp: Math.floor(now() / 1000) + DEVICE_MAX_AGE }) };
    },
    deviceOk(token) {
      const p = verify(token);
      return !!p && p.k === 'dev';
    },

    // ---- 小朋友登入 ----
    login(id, pin) {
      const acct = loadAccounts().find(a => a.id === id);
      if (!acct) return { error: 'missing' };
      const key = `pin:${acct.id}`;
      const wait = blockedFor(key);
      if (wait) return { error: 'locked', wait };
      if (!validPin(pin) || !safeEqual(hashPin(pin, acct.salt), acct.hash)) {
        noteFail(key, 5, 60);
        return { error: 'wrong', wait: blockedFor(key) };
      }
      clearFail(key);
      return { account: publicAccount(acct), token: this.sessionToken(acct) };
    },
    sessionToken(acct) {
      return sign({ k: 'sid', a: acct.id, v: acct.pinVer || 1, exp: Math.floor(now() / 1000) + SESSION_MAX_AGE });
    },
    sessionAccount(token) {
      const p = verify(token);
      if (!p || p.k !== 'sid') return null;
      const acct = loadAccounts().find(a => a.id === p.a);
      return acct && (acct.pinVer || 1) === p.v ? acct : null;
    }
  };
}
