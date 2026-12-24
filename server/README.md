# 家用伺服器（雲端存檔＋Claude 出題）

給自己家裡用的小後端，開在家裡的電腦上：

- **雲端存檔**：每個小朋友一個帳號（暱稱＋4～6 位數字密碼），進度存在這台電腦，換平板也能接著玩。
- **Claude 出題**：伺服器請 Claude 依年級、程度和小朋友最近答錯的地方出題（國語、英文、數學應用題），驗證過才發給遊戲，和內建題目混著出。
- **離線照玩**：出門在外或電腦關機時，遊戲照常開得起來，進度先存在平板，連上之後自動上傳。

API 金鑰只留在這台電腦，不會送到平板。沒有設定 Claude 憑證也可以用，只是不會有 AI 題目。

## 第一次設定

需要 Node.js 20.12 以上。

```
cd server
npm install
npm start
```

視窗會印出**遊戲網址**和**家庭密碼**（像 `ABCD-2345`）。用瀏覽器開 `http://localhost:8787/`，按開店畫面上的「☁️ 雲端存檔」，輸入家庭密碼，就可以幫小朋友建帳號。家庭密碼每台裝置只要輸入一次，用來擋掉網路上亂試的人。

### Claude 的憑證（要 AI 出題才需要）

```
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

兩種擇一：用 `ant auth login` 登入 Claude Console（不用建金鑰），或是把 `.env.example` 複製成 `.env`，填入 `ANTHROPIC_API_KEY`。`.env` 不會進 git。設定好之後重新 `npm start`，視窗上會顯示「Claude 出題：開啟」。

建議到 Claude Console 的 Billing 設定每月花費上限。

### 設定（`.env`）

| 設定 | 預設 | 說明 |
|---|---|---|
| `CLAUDE_MODEL` | `claude-opus-5-6` | 也可以用 `claude-sonnet-5-6`（約一半價錢）或 `claude-haiku-5-5`（最便宜） |
| `CLAUDE_EFFORT` | `medium` | 想得多仔細：`low`／`medium`／`high` |
| `AI_DAILY_BATCHES` | `4` | 每個小朋友每天最多出幾批題目 |
| `AI_BATCH_SIZE` | `10` | 一批幾題 |
| `AI_QUESTIONS` | | 設成 `off` 就完全不呼叫 Claude |
| `PORT`／`HOST` | `8787`／`127.0.0.1` | 預設只有這台電腦和隧道連得到 |
| `MAX_ACCOUNTS` | `4` | 最多幾個小朋友帳號 |
| `FAMILY_CODE` | | 設成 `off` 就不用家庭密碼（`docker-compose.yml` 裡已經關掉）。這時知道網址的人都看得到帳號名單、可以新增帳號，所以帳號建好後請把 `MAX_ACCOUNTS` 改成實際人數 |

`claude-opus-5-6` 需要帳號的資料保留設定為 30 天（預設就是）。

## 用 Docker 跑（遊戲＋隧道一起）

專案根目錄有 `Dockerfile` 和 `docker-compose.yml`，會開兩個容器：`game`（遊戲和伺服器）和 `tunnel`（Cloudflare 隧道）。

```
docker compose up -d --build     啟動（git pull 之後也是用這行更新）
docker compose logs game         看家庭密碼和出題紀錄
docker compose exec game node admin.mjs list     爸媽的小工具（見下面）
docker compose down              停掉
```

- 資料在 `server/data/`，和不用 Docker 時是同一個位置，容器重建不會不見。
- 隧道的設定和憑證放在 `server/tunnel/`（`config.yml` 和 `<隧道 UUID>.json`，不進 git）。`config.yml` 長這樣：

  ```yml
  tunnel: <隧道的 UUID>
  credentials-file: /etc/cloudflared/<隧道的 UUID>.json
  ingress:
    - hostname: game.example.com
      service: http://game:8787
    - service: http_status:404
  ```

  隧道本身照下一節的 `login`、`create`、`route dns` 建立一次，再把 `%USERPROFILE%\.cloudflared\<UUID>.json` 複製到 `server/tunnel/`。
- 要 AI 出題，在 `server/.env` 設定 `ANTHROPIC_API_KEY`（容器讀不到 `ant auth login` 的登入），改完 `docker compose up -d`。
- 這台電腦上的 `http://localhost:8787/` 也開得到遊戲；8787 只開給本機。
- 開機自動啟動：Docker Desktop 設定裡勾「Start Docker Desktop when you sign in」，容器會跟著起來。

## 讓平板在外面也連得到：Cloudflare 隧道（不用 Docker 時）

需要一個 DNS 由 Cloudflare 代管的網域。下面的 `game.example.com` 換成自己要用的子網域。

```
cloudflared tunnel login
cloudflared tunnel create snack-tycoon
```

`create` 會印出隧道的 UUID 和憑證檔的位置。在 `%USERPROFILE%\.cloudflared\config.yml` 寫入：

```yml
url: http://localhost:8787
tunnel: <隧道的 UUID>
credentials-file: C:\Users\<使用者名稱>\.cloudflared\<隧道的 UUID>.json
```

然後把子網域指到隧道，並啟動：

```
cloudflared tunnel route dns snack-tycoon game.example.com
cloudflared tunnel run snack-tycoon
```

平板開 `https://game.example.com/` 就是遊戲。iPad 用 Safari「分享 → 加入主畫面」，離線時也開得起來。

之後每次開機：執行 `start.cmd`（會開兩個視窗：伺服器和隧道）。想要開機自動啟動，把 `start.cmd` 的捷徑放進「啟動」資料夾（Win+R 輸入 `shell:startup`）；要裝成 Windows 服務請看 [Cloudflare 的說明](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/local-management/as-a-service/windows/)。

## 爸媽的小工具

```
node admin.mjs list             看有哪些帳號
node admin.mjs add 暱稱 1234    新增小朋友
node admin.mjs pin 暱稱 5678    重設密碼（小朋友忘記時用；舊的登入會失效）
node admin.mjs remove 暱稱      刪除帳號（存檔會留著）
node admin.mjs code             看家庭密碼
node admin.mjs code new         換一組家庭密碼（所有裝置要重新輸入，伺服器要重開）
```

## 資料放在哪

全部在 `server/data/`（不會進 git）：

- `saves/k1.json`：小朋友的進度。`saves/backup/` 每天留一份，保留 14 天；`saves/k1.prev.json` 是最近一次被別台裝置蓋掉的那一份。
- `questions/k1.json`：還沒發出去的 AI 題目和出題紀錄。
- `accounts.json`、`config.json`：帳號（密碼只存雜湊）和家庭密碼。

**救回進度**：把 `saves/backup/` 裡想要的那天複製成 `saves/k1.json`，再把檔案裡的 `rev` 數字加大（例如加 100），小朋友下次開遊戲就會換成這一份。

**兩台裝置的進度不一樣時**：以比較晚玩的那一份為準，另一份留在 `k1.prev.json`。

## 出題怎麼把關

- Claude 用結構化輸出回答；格式不合就丟掉重試一次。
- 伺服器再檢查一次：三個選項不能重複、長度、科目；數學題要附算式，伺服器自己算一遍，和答案對不上的題目直接丟掉。
- 每個帳號每天有批數上限；出題失敗會隔一陣子才再試，視窗上會印出原因。
- 送給 Claude 的只有年級、程度、各單元答對率和最近答錯的 AI 題目，不含暱稱。

## 測試

```
npm test
```

不會真的呼叫 Claude（用假的 API 端點），不花錢。
