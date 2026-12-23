// 請 Claude 出題。API 金鑰只留在這台電腦上，不會送到平板。
import Anthropic from '@anthropic-ai/sdk';
import { QUESTION_SCHEMA, GRADE_SCOPE, SUBJECT_ZH } from './questions.mjs';

const GRADE_ZH = ['一', '二', '三', '四', '五', '六'];

export const SYSTEM_PROMPT = `你是台灣的國小老師，正在幫一款兒童經營遊戲「夜市小吃大亨」出題。

小朋友在遊戲裡顧小吃攤，收錢的時候畫面會跳出一題三選一的小題目，答對有星星和獎金。第一次答錯會看到「提示」，再答錯就會看到「解說」。題目顯示在平板的小卡片上，所以要短；作答的是小學生，旁邊沒有大人，所以題目、提示和解說都要讓這個年級的孩子自己看得懂。

出題原則：
- 依台灣現行國小課程（108 課綱）這個年級的範圍出題，用繁體中文和台灣的用語（例如「公分」「元」「便當」）。
- 每題只有一個正確答案。兩個錯的選項要是這個年級常見的錯法，看起來像對的，但一定是錯的，不能有爭議。
- 題幹盡量在 40 個字以內，選項在 12 個字以內（英文句子可以到 8 個單字）。
- hint 是第一次答錯時的提示：給思考的方向，不要直接講出答案。
- explain 會接在「答案是：」後面顯示，所以先寫出正確答案，再用一句話說明為什麼。
- 題材可以用夜市、小吃、家裡、學校這些生活情境，但不必每題都硬套。不要出現真實的人名和品牌，也不要有恐怖、暴力或不適合小孩的內容。
- 一到三年級請用這個年級學過的字詞，句子要短。
- 同一批題目不要重複同一個詞語或同一種問法。

各科說明：
- chinese（國語）：字音字形、詞語、相似詞和相反詞、量詞、成語、關聯詞、修辭、短句理解，依年級選。填空用「＿＿」表示。
- english（英文）：一二年級是字母和最簡單的單字；三四年級是生活單字和簡單句；五六年級是文法（be 動詞、現在進行式、過去式、比較級）和問答。題幹可以是中文問題，也可以是有空格的英文句子（空格用 ___）。
- math（數學）：只出「應用題」，也就是有情境的文字題，因為純計算題遊戲自己會出。expr 請寫出算出正確答案的算式，只能用數字、+ - * / 和小括號（例如 "(120-45)*2"），系統會用它驗算；correct 要以這個數字開頭，後面可以加單位（例如 "150 元"）。答案請設計成整數或有限小數。
- chinese 和 english 的 expr 請填空字串。
- skill 請用 2 到 6 個字寫出這題練習的觀念（例如「成語」「現在進行式」「找零錢」）。`;

// 每批的科目配額：國語、英文多一點（遊戲內建題庫比較少），數學少一點（遊戲自己會出計算題）
export function subjectMix(count) {
  const math = Math.max(1, Math.round(count * 0.2));
  const chinese = Math.ceil((count - math) / 2);
  return { chinese, english: count - math - chinese, math };
}

export function buildUserPrompt({ grade, level, count, weak = [], missed = [], avoid = [] }) {
  const mix = subjectMix(count);
  const lines = [
    `請出 ${count} 題，給台灣國小${GRADE_ZH[grade - 1]}年級的小朋友。`,
    `科目配額：${Object.keys(mix).map(k => `${SUBJECT_ZH[k]}（${k}）${mix[k]} 題`).join('、')}。`,
    `這位小朋友目前的程度：${level}／8（0 是剛開始學這個年級的內容，8 是已經很熟練，可以出這個年級裡比較有挑戰的題目）。`,
    `這個年級在遊戲裡練習的單元：${GRADE_SCOPE[grade - 1]}`
  ];
  if (weak.length) {
    lines.push('', '小朋友最近比較弱的單元（請多出一些相關的題目，從簡單的開始）：');
    for (const w of weak) lines.push(`- ${w.name}：${w.n} 題裡第一次就答對 ${Math.round(w.rate * w.n)} 題`);
  }
  if (missed.length) {
    lines.push('', '最近答錯的題目（請出同一個觀念、但不一樣的題目讓他再練習）：');
    for (const m of missed) lines.push(`- ［${m.skill}］${m.stem}`);
  }
  if (avoid.length) {
    lines.push('', '這些題目已經出過了，請不要重複：');
    for (const a of avoid) lines.push(`- ${a}`);
  }
  return lines.join('\n');
}

class GenError extends Error {
  constructor(message, coolSeconds) { super(message); this.coolSeconds = coolSeconds; }
}

export function createClaudeGenerator({ model = 'claude-opus-5-6', effort = 'medium', log = console.log, clientOptions = {} } = {}) {
  // 不帶參數：SDK 會自己找憑證（ANTHROPIC_API_KEY，或 `ant auth login` 登入過的設定檔）
  const client = new Anthropic({ maxRetries: 1, timeout: 240_000, ...clientOptions });

  async function callOnce(req) {
    const message = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      // 模型因為安全政策拒絕時，讓 API 自動改用備援模型再試一次
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort, format: { type: 'json_schema', schema: QUESTION_SCHEMA } },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildUserPrompt(req) }]
    });
    return message;
  }

  async function generate(req) {
    try {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const message = await callOnce(req);
        const reason = message.stop_reason;
        if (reason === 'refusal') {
          const cat = message.stop_details && message.stop_details.category;
          throw new GenError(`模型拒絕了這次出題${cat ? `（${cat}）` : ''}`, 1800);
        }
        if (reason === 'end_turn') {
          // 結構化輸出的 JSON 在最後一個 text 區塊
          const texts = message.content.filter(b => b.type === 'text');
          const last = texts[texts.length - 1];
          try {
            const data = JSON.parse(last ? last.text : '');
            if (data && Array.isArray(data.questions)) return { questions: data.questions, usage: message.usage, model: message.model };
          } catch (_) { /* 往下走，當成格式不合 */ }
        }
        // schema_enforcement_failed、max_tokens、或 JSON 壞掉：這次的內容不能用，再試一次
        log(`[出題] 第 ${attempt} 次的回覆不能用（${reason}）${attempt < 2 ? '，再試一次' : ''}`);
      }
      throw new GenError('回覆的格式一直不對', 900);
    } catch (err) {
      if (err instanceof GenError) throw err;
      if (err instanceof Anthropic.AuthenticationError) throw new GenError('Claude 的憑證無效或過期了（401）：請重新 ant auth login，或檢查 ANTHROPIC_API_KEY', 3600);
      if (err instanceof Anthropic.PermissionDeniedError) throw new GenError(`這個帳號不能用 ${model}（403）：${err.message}`, 3600);
      if (err instanceof Anthropic.NotFoundError) throw new GenError(`找不到模型 ${model}（404）：請檢查 CLAUDE_MODEL`, 3600);
      if (err instanceof Anthropic.RateLimitError) throw new GenError('Claude 說太頻繁了（429），晚一點再試', 900);
      if (err instanceof Anthropic.BadRequestError) throw new GenError(`請求被退回（400）：${err.message}`, 3600);
      if (err instanceof Anthropic.APIConnectionError) throw new GenError('連不上 Claude（網路問題）', 300);
      if (err instanceof Anthropic.APIError) throw new GenError(`Claude API 錯誤 ${err.status}：${err.message}`, 900);
      // SDK 自己丟的錯（不是 API 回的）：找不到憑證、設定檔有問題
      if (err instanceof Anthropic.AnthropicError) throw new GenError('找不到可用的 Claude 憑證：請先執行 ant auth login，或在 server/.env 設定 ANTHROPIC_API_KEY', 3600);
      throw err;
    }
  }

  // 啟動時檢查憑證和模型名稱（Models API 不用錢）
  generate.check = async () => {
    try {
      const info = await client.models.retrieve(model);
      return { ok: true, name: info.display_name || model };
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) return { ok: false, why: 'bad-credentials' };
      if (err instanceof Anthropic.NotFoundError) return { ok: false, why: 'bad-model' };
      if (!(err instanceof Anthropic.APIError) && err instanceof Anthropic.AnthropicError) return { ok: false, why: 'no-credentials' };
      return { ok: false, why: 'error', message: err && err.message ? err.message : String(err) };
    }
  };
  return generate;
}
