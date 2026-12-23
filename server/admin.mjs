// 爸媽用的小工具（在 server 資料夾執行）：
//   node admin.mjs list             看有哪些帳號
//   node admin.mjs add 暱稱 1234    新增小朋友
//   node admin.mjs pin 暱稱 5678    重設 PIN（忘記密碼時用）
//   node admin.mjs remove 暱稱      刪除帳號（存檔會留著）
//   node admin.mjs code             看家庭密碼
//   node admin.mjs code new         換一組家庭密碼（所有裝置要重新輸入）
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuth } from './auth.mjs';
import { ensureDir } from './store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(HERE, '.env')); } catch (_) {}
const dataDir = ensureDir(path.resolve(HERE, process.env.DATA_DIR || 'data'));
const auth = createAuth({ dataDir, maxAccounts: Number(process.env.MAX_ACCOUNTS) || 4 });
const [cmd, a, b] = process.argv.slice(2);
const show = r => console.log(r.error ? `✗ ${r.message}` : `✓ ${r.account.name}（${r.account.id}）`);

switch (cmd) {
  case 'list': {
    const list = auth.listAccounts();
    console.log(list.length ? list.map(x => `${x.id}　${x.name}`).join('\n') : '還沒有帳號');
    break;
  }
  case 'add': show(auth.addAccount(a, b)); break;
  case 'pin': show(auth.setPin(a, b)); break;
  case 'remove': show(auth.removeAccount(a)); break;
  case 'code':
    console.log(a === 'new' ? `新的家庭密碼：${auth.resetFamilyCode()}（伺服器要重新啟動才會生效）` : `家庭密碼：${auth.familyCode()}`);
    break;
  default:
    console.log('用法：node admin.mjs list | add 暱稱 PIN | pin 暱稱 PIN | remove 暱稱 | code [new]');
}
