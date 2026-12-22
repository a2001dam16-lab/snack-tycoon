/* 小吃大亨 美術提案：全部用 Canvas 2D 繪製，座標沿用遊戲現有的 1200x680 場景 */
(() => {
'use strict';
const P = new URLSearchParams(location.search);
const TOD = ['day', 'dusk', 'night'].includes(P.get('t')) ? P.get('t') : 'night';
const VIEW = P.get('view') || 'scene';
document.body.classList.add(TOD);
if (VIEW === 'sheet' || VIEW === 'tw') document.body.classList.add('sheet');
const showErr = e => { const el = document.getElementById('err'); el.style.display = 'block'; el.textContent = String(e && e.stack || e); };
window.onerror = (m, s, l, c, e) => showErr(e || m);

const W = 1200, H = 680, DPR = 2, TAU = Math.PI * 2;
const cv = document.getElementById('c');
cv.width = W * DPR; cv.height = H * DPR;
let ctx = cv.getContext('2d');
ctx.scale(DPR, DPR);
const FONT = '"Chiron GoRound TC","Microsoft JhengHei",sans-serif';
const INK = '#4a2b1e';

const T = {
  day:   { sky: ['#6fc3ff', '#dff3ff'], amb: null,      k: 0,    far: '#b9d6ee', near: '#9cc0df', win: null,      clock: '12:10', name: '中午' },
  dusk:  { sky: ['#4a4898', '#ff9d6e'], amb: '#e9a995', light: '255,238,214', k: 0.6, far: '#8a66a6', near: '#69498f', win: '#ffd98a', clock: '17:30', name: '傍晚' },
  night: { sky: ['#0e1030', '#40296c'], amb: '#4b4f9e', light: '255,228,186', k: 1,    far: '#2c2d66', near: '#1c1d4c', win: '#ffd27a', clock: '19:40', name: '晚上' }
}[TOD];
const LIT = T.k > 0;

// ---------- 小工具 ----------
const lg = (x0, y0, x1, y1, ...s) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); s.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
const rg = (x, y, r, ...s) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); s.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
const fill = c => { ctx.fillStyle = c; ctx.fill(); };
const stroke = (c = INK, w = 1.6) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); };
const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
const ell = (x, y, rx, ry = rx, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); };
const rgbOf = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => { const [r, g, b] = rgbOf(h); return `rgba(${r},${g},${b},${a})`; };
const shade = (h, k) => { const f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); const [r, g, b] = rgbOf(h); return `rgb(${f(r)},${f(g)},${f(b)})`; };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function text(s, x, y, px, color, o = {}) {
  ctx.font = `${o.w || 900} ${px}px ${FONT}`; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.sw || 4; ctx.strokeText(s, x, y); }
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
const softShadow = (x, y, rx, ry, a = 0.22) => { ctx.fillStyle = rg(0, 0, 1, [0, `rgba(45,22,10,${a})`], [0.6, `rgba(45,22,10,${a * 0.75})`], [1, 'rgba(45,22,10,0)']); ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry); ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore(); };

// ---------- 燈光系統：先畫場景，再疊環境色，最後畫發光物與光暈 ----------
const pools = [], glows = [], emis = [];
const pool = (x, y, rx, ry, a = 1) => pools.push([x, y, rx, ry, a]);
const glow = (x, y, r, color, a = 0.5, ry) => glows.push([x, y, r, color, a, ry || r]);
const emit = fn => emis.push(fn);
function applyLight() {
  if (T.amb) {
    const d = document.createElement('canvas'); d.width = cv.width; d.height = cv.height;
    const g = d.getContext('2d'); g.scale(DPR, DPR);
    g.fillStyle = T.amb; g.fillRect(0, 0, W, H);
    for (const [x, y, rx, ry, a] of pools) {
      g.save(); g.translate(x, y); g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx), s = Math.min(1, a * T.k), L = T.light;
      gr.addColorStop(0, `rgba(${L},${s})`); gr.addColorStop(0.45, `rgba(${L},${s * 0.7})`); gr.addColorStop(1, `rgba(${L},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
    }
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000'; g.fillRect(0, 0, W, 62);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(d, 0, 0); ctx.restore();
    // 光照到的地方帶一點暖色
    ctx.save(); ctx.globalCompositeOperation = 'soft-light';
    for (const [x, y, rx, ry, a] of pools) {
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
      ctx.fillStyle = rg(0, 0, rx, [0, `rgba(255,150,60,${0.22 * a * T.k})`], [1, 'rgba(255,170,70,0)']);
      ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
  emis.forEach(f => f());
  if (LIT) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [x, y, r, color, a, ry] of glows) {
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / r);
      ctx.fillStyle = rg(0, 0, r, [0, rgba(color, a * T.k)], [0.4, rgba(color, a * T.k * 0.35)], [1, rgba(color, 0)]);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
}

// =====================================================================
// 食物圖示（取代 emoji）
// =====================================================================
function bowl(stripe) {
  ctx.beginPath(); ctx.moveTo(-13, -1); ctx.quadraticCurveTo(-12.5, 12, -5, 12.5); ctx.lineTo(5, 12.5); ctx.quadraticCurveTo(12.5, 12, 13, -1); ctx.closePath();
  fill(lg(-13, 0, 13, 0, [0, '#ffffff'], [1, '#e3e8ee'])); stroke(INK, 1.6);
  ctx.save(); ctx.clip(); ctx.fillStyle = stripe; ctx.fillRect(-14, 3.2, 28, 2.6); ctx.fillStyle = rgba('#ffffff', 0.7); ctx.fillRect(-10, 0, 3, 12); ctx.restore();
  rr(-5.5, 12, 11, 2.6, 1.2); fill('#e3e8ee'); stroke(INK, 1.4);
  ell(0, -1, 13, 4.2); fill('#f2f4f7'); stroke(INK, 1.6);
}
const FOODS = {
  rice() { // 滷肉飯
    bowl('#3f7fd6');
    ell(0, -3, 10.6, 5.2); fill('#fffaf0'); stroke(INK, 1.3);
    ctx.beginPath(); ctx.moveTo(-8, -4); ctx.quadraticCurveTo(-5, -10, 1, -8.5); ctx.quadraticCurveTo(5, -8, 4.5, -4); ctx.quadraticCurveTo(-1, -1.5, -8, -4); fill('#8a4a24'); stroke(INK, 1.2);
    ell(-3.5, -6, 1.5, 1); fill('#c27a3e'); ell(0.5, -5.5, 1.3, 0.9); fill('#c27a3e');
    ell(6, -4, 3.7, 3.1); fill('#fff'); stroke(INK, 1.2); ell(6, -4, 1.8); fill('#ffb020');
    ell(-7.5, -2.2, 2.2, 1.2, 0.4); fill('#5cb85c');
  },
  soup() { // 貢丸湯
    bowl('#e8503a');
    ell(0, -1, 11, 3.2); fill('#f6dfae');
    [[-5, -2.2], [1.2, -3.2], [6, -1.4]].forEach(([x, y]) => { ell(x, y, 3.4); fill(lg(x - 3, y - 3, x + 3, y + 3, [0, '#fff6e8'], [1, '#e2c9a6'])); stroke(INK, 1.1); });
    [[-1.5, 0.4], [3.5, 0.8], [-7.5, 0.2]].forEach(([x, y]) => { ell(x, y, 1.1, 0.7); fill('#5cb85c'); });
  },
  omelet() { // 蚵仔煎
    ell(0, 6, 15, 6.4); fill(lg(-15, 0, 15, 0, [0, '#fff'], [1, '#e3e8ee'])); stroke(INK, 1.6);
    ell(0, 5.6, 11.5, 4.4); stroke('rgba(120,140,160,.35)', 1);
    ctx.beginPath(); ctx.moveTo(-11, 3); ctx.quadraticCurveTo(-10, -4, -2, -3.5); ctx.quadraticCurveTo(6, -6, 10.5, -0.5); ctx.quadraticCurveTo(13, 5, 5, 7.5); ctx.quadraticCurveTo(-5, 9, -11, 3);
    fill(lg(0, -5, 0, 8, [0, '#ffe07a'], [1, '#f4b63a'])); stroke(INK, 1.4);
    ell(-4, 1, 3.2, 1.8, 0.2); fill('#fff3bd'); ell(4.5, 2.5, 2.6, 1.5, -0.3); fill('#fff3bd');
    [[-1, -1], [6, 0], [-6.5, 3.5]].forEach(([x, y]) => { ell(x, y, 1.9, 1.3, 0.5); fill('#b9a48d'); stroke(INK, 0.8); });
    [[1.5, 3.5], [-3, 4.5], [8, 3.5]].forEach(([x, y]) => { ell(x, y, 1.6, 1, 0.6); fill('#62bd4e'); });
    ctx.beginPath(); ctx.moveTo(-8, 0.5); ctx.quadraticCurveTo(-4, 4, 0, 0.5); ctx.quadraticCurveTo(4, -2.5, 8.5, 2); ctx.lineCap = 'round'; stroke('#e8442f', 2.3);
  },
  boba() { // 珍珠奶茶
    ctx.save(); ctx.rotate(0.14); rr(1, -21, 3.6, 22, 1.6); fill('#ff7fae'); stroke(INK, 1.2); ctx.restore();
    ctx.beginPath(); ctx.moveTo(-8.5, -8); ctx.lineTo(8.5, -8); ctx.lineTo(6.4, 11); ctx.quadraticCurveTo(6, 13.5, 3.5, 13.5); ctx.lineTo(-3.5, 13.5); ctx.quadraticCurveTo(-6, 13.5, -6.4, 11); ctx.closePath();
    fill(lg(0, -8, 0, 13, [0, '#f3d6ae'], [1, '#d09a62'])); stroke(INK, 1.6);
    ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(-6.4, -8, 2.4, 22);
    [[-3.5, 10], [0.5, 11], [4, 9.6], [-1.6, 7.2], [2.6, 6.6], [-4.6, 6.4]].forEach(([x, y]) => { ell(x, y, 2); fill('#3a2318'); });
    ctx.restore();
    rr(-9.8, -10.6, 19.6, 3.6, 1.6); fill('#fff'); stroke(INK, 1.4);
  },
  tofu() { // 臭豆腐
    ell(0, 6, 15, 6.4); fill(lg(-15, 0, 15, 0, [0, '#fff'], [1, '#e3e8ee'])); stroke(INK, 1.6);
    ctx.beginPath(); ctx.moveTo(3, 5); ctx.quadraticCurveTo(5, -1, 10, 1); ctx.quadraticCurveTo(14, 3, 11, 7); ctx.quadraticCurveTo(6, 9, 3, 5); fill('#d6ecb0'); stroke(INK, 1.1);
    ell(8, 3, 1.4, 0.8, 0.5); fill('#ff7a5c'); ell(10, 5.4, 1.2, 0.7); fill('#ffb020');
    [[-9, 0], [-2.5, -2.5], [-5.5, 3.6]].forEach(([x, y]) => { rr(x - 4.2, y - 3.6, 8.4, 7.4, 1.8); fill(lg(0, y - 4, 0, y + 4, [0, '#f8cf72'], [1, '#d98a2a'])); stroke(INK, 1.2); rr(x - 2.8, y - 2.4, 4, 1.4, 0.7); fill('rgba(255,255,255,.55)'); });
  },
  sausage() { // 大腸包小腸
    rr(-14, 3, 28, 9, 3); fill('#fff8ea'); stroke(INK, 1.5);
    ctx.save(); rr(-14, 3, 28, 9, 3); ctx.clip(); ctx.fillStyle = '#e8503a'; for (let x = -14; x < 14; x += 7) ctx.fillRect(x, 3, 3.5, 9); ctx.restore(); rr(-14, 3, 28, 9, 3); stroke(INK, 1.5);
    ell(0, 1, 13.5, 6.2); fill(lg(0, -5, 0, 7, [0, '#fffaf0'], [1, '#f0ddc0'])); stroke(INK, 1.5);
    ell(0, -1.4, 11, 3.9); fill(lg(0, -5, 0, 2, [0, '#e2583c'], [1, '#b3381f'])); stroke(INK, 1.3);
    ell(-4, -3, 3.4, 0.9, -0.1); fill('rgba(255,255,255,.5)');
    ctx.beginPath(); ctx.moveTo(-7, -0.5); for (let i = 0; i < 6; i++) ctx.lineTo(-7 + (i + 1) * 2.4, i % 2 ? -0.2 : -2.6); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; stroke('#ffcf3f', 1.5);
    [[-9, 2.5], [8.5, 2.2]].forEach(([x, y]) => { ell(x, y, 1.8, 1, 0.4); fill('#62bd4e'); });
  }
};
function food(kind, x, y, s = 1) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineJoin = 'round'; FOODS[kind](); ctx.restore(); }
function steam(x, y, s = 1, a = 0.55) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineCap = 'round';
  [[-5, 0, 1], [2, -2, 0.85], [8, 1, 0.7]].forEach(([dx, dy, k]) => {
    ctx.beginPath(); ctx.moveTo(dx, dy); ctx.bezierCurveTo(dx - 5, dy - 6, dx + 5, dy - 11, dx, dy - 17 * k); stroke(`rgba(255,255,255,${a * k})`, 3);
  });
  ctx.restore();
}

// =====================================================================
// 角色
// =====================================================================
function hairCap(fr) {
  ctx.beginPath(); ctx.arc(0, -16, 14.3, Math.PI * 0.98, Math.PI * 2.02);
  if (fr === 1) { ctx.quadraticCurveTo(12, -24, 1, -26.5); ctx.quadraticCurveTo(-12, -24, -14.3, -15.1); }
  else if (fr === 2) { ctx.lineTo(13, -20.5); ctx.quadraticCurveTo(0, -18.5, -13, -20.5); }
  else if (fr === 3) { ctx.quadraticCurveTo(13, -25, 6, -26); ctx.quadraticCurveTo(-6, -27.5, -11, -22); ctx.quadraticCurveTo(-13, -19, -14.3, -15.1); }
  else { ctx.quadraticCurveTo(11, -23, 4, -21.5); ctx.quadraticCurveTo(-1, -20.5, -5, -23); ctx.quadraticCurveTo(-11, -22.5, -14.3, -15.1); }
  ctx.closePath();
}
function person(x, y, o = {}) {
  const S = o.s || 1.3;
  const skin = o.skin || '#ffdcbf', shirt = o.shirt || '#4aa8ff', pants = o.pants || '#56688c', hair = o.hair || '#3a2618';
  ctx.save(); ctx.translate(x, y);
  if (!o.seated) softShadow(0, 18.5 * S, 15 * S, 5 * S, 0.3);
  ctx.scale(S * (o.flip ? -1 : 1), S); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (o.slim && !o.seated) ctx.translate(0, -3.4);   // 腿比較長，整個人高一點
  const hs = o.hairStyle || 0;
  if (hs === 3) { ctx.beginPath(); ctx.moveTo(-14.4, -18); ctx.quadraticCurveTo(-18, -2, -11, 3); ctx.lineTo(11, 3); ctx.quadraticCurveTo(18, -2, 14.4, -18); ctx.closePath(); fill(hair); stroke(INK, 1.5); }
  if (hs === 8) {
    ctx.beginPath(); ctx.moveTo(-14.4, -18); ctx.bezierCurveTo(-17.5, -6, -14.5, 2, -12, 10); ctx.quadraticCurveTo(-10, 6.5, -8, 9.4); ctx.lineTo(-6.5, -4); ctx.lineTo(6.5, -4); ctx.lineTo(8, 9.4);
    ctx.quadraticCurveTo(10, 6.5, 12, 10); ctx.bezierCurveTo(14.5, 2, 17.5, -6, 14.4, -18); ctx.closePath(); fill(hair); stroke(INK, 1.5);
  }
  if (hs === 6) { ctx.beginPath(); ctx.moveTo(9, -24); ctx.quadraticCurveTo(24, -24, 19, -6); ctx.quadraticCurveTo(15, -10, 12, -16); ctx.closePath(); fill(hair); stroke(INK, 1.5); }
  if (o.pack) { rr(-13.5, -7, 27, 17, 6); fill(o.pack); stroke(INK, 1.5); }
  // 腿與鞋
  const legC = (o.skirt || o.shorts) ? skin : pants;
  const shoe = (sx, sy) => {
    if (o.slippers) {
      ell(sx, sy, 5.3, 2.8); fill('#f7f7f2'); stroke(INK, 1.2);
      ctx.beginPath(); ctx.moveTo(sx - 3.5, sy - 1.7); ctx.lineTo(sx, sy + 0.7); ctx.lineTo(sx + 3.5, sy - 1.7); stroke('#2f6fd6', 1.8);
    } else { ell(sx, sy, 5, 2.9); fill(o.shoes || '#3b2a22'); stroke(INK, 1.2); }
  };
  if (o.slim && !o.seated) {
    const sw = o.walk ? 2 : 0;
    rr(-5.9, 9, 4.5, 11.4 - sw, 2); fill(skin); stroke(INK, 1.3); rr(1.4, 9, 4.5, 11.4, 2); fill(skin); stroke(INK, 1.3);
    [[-3.9, 20.4 - sw], [3.9, 20.4]].forEach(([sx, sy]) => { ell(sx, sy, 4.1, 2.4); fill(o.shoes || '#3b2a22'); stroke(INK, 1.2); });
  } else if (!o.seated) {
    const sw = o.walk ? 2.2 : 0;
    rr(-7.6, 8, 6.6, 8.5 - sw, 2.5); fill(legC); stroke(INK, 1.4); rr(1, 8, 6.6, 8.5, 2.5); fill(legC); stroke(INK, 1.4);
    if (o.shorts) { rr(-8.3, 8, 7.6, 4.8, 2); fill(pants); stroke(INK, 1.4); rr(0.7, 8, 7.6, 4.8, 2); fill(pants); stroke(INK, 1.4); }
    shoe(-4.6, 16.6 - sw); shoe(4.6, 16.6);
  } else { shoe(-4.6, 12.5); shoe(4.6, 12.5); }
  // 手臂
  const sleeve = o.role === 'chef' ? '#ffffff' : o.bareArms ? skin : shirt;
  const arm = (sx, sy, hx, hy) => {
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); stroke(INK, o.slim ? 5.8 : 7.2); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); stroke(sleeve, o.slim ? 3.2 : 4.4);
    ell(hx, hy, o.slim ? 2.4 : 2.9); fill(skin); stroke(INK, 1.2);
  };
  const pose = o.pose || 'idle';
  if (pose === 'carry') { arm(-9, -1, -12.5, 7); }
  else if (pose === 'wave') { arm(9, -1, 12.5, 7); arm(-9, -2, -15, -11); }
  else if (pose === 'cook') { arm(-9, -1, -8, 9); arm(9, -1, 8, 9); }
  else if (o.slim) { arm(-6.6, -3.6, -10.2, 6.2); arm(6.6, -3.6, 10.2, 6.2); }
  else { arm(-9, -1, -12.8, 7.2); arm(9, -1, 12.8, 7.2); }
  if (o.tattoo) { ell(-12.1, 4.3, 1.5, 2.1, 0.4); fill('#2f7f86'); ell(12.1, 4.3, 1.5, 2.1, -0.4); fill('#2f7f86'); }
  // 身體
  const body = () => {
    if (!o.slim) return rr(-10.2, -6, 20.4, 17.6, 7);
    ctx.beginPath(); ctx.moveTo(-4.6, -6.6); ctx.lineTo(4.6, -6.6); ctx.quadraticCurveTo(7.8, -6.6, 7.6, -3.2); ctx.quadraticCurveTo(7, 0.6, 4.9, 3.4); ctx.quadraticCurveTo(5.2, 6.4, 7.4, 8.4);
    ctx.lineTo(7.4, 10.2); ctx.quadraticCurveTo(7.4, 11.8, 5.6, 11.8); ctx.lineTo(-5.6, 11.8); ctx.quadraticCurveTo(-7.4, 11.8, -7.4, 10.2); ctx.lineTo(-7.4, 8.4);
    ctx.quadraticCurveTo(-5.2, 6.4, -4.9, 3.4); ctx.quadraticCurveTo(-7, 0.6, -7.6, -3.2); ctx.quadraticCurveTo(-7.8, -6.6, -4.6, -6.6); ctx.closePath();
  };
  body(); fill(o.role === 'chef' ? '#ffffff' : o.crop ? skin : shirt); 
  ctx.save(); body(); ctx.clip();
  if (o.stripe) { ctx.fillStyle = o.stripe; for (let yy = -3; yy < 12; yy += 5) ctx.fillRect(-11, yy, 22, 2.3); }
  if (o.crop) {
    ctx.beginPath(); ctx.moveTo(-11, -3.6); ctx.quadraticCurveTo(0, -2.2, 11, -3.6); ctx.lineTo(11, 0.9); ctx.quadraticCurveTo(0, 2.4, -11, 0.9); ctx.closePath(); fill(shirt); stroke(INK, 1.2);
    [-1, 1].forEach(m => { ctx.beginPath(); ctx.moveTo(m * 3.6, -3.2); ctx.lineTo(m * 4.4, -6.8); stroke(INK, 2.4); stroke(shirt, 1.3); });
    ctx.beginPath(); ctx.moveTo(-11, 7.6); ctx.quadraticCurveTo(0, 8.8, 11, 7.6); ctx.lineTo(11, 13); ctx.lineTo(-11, 13); ctx.closePath(); fill(pants); stroke(INK, 1.2);
    ell(0, 9.8, 0.9); fill('#ffe08a'); ctx.beginPath(); ctx.moveTo(0, 10.8); ctx.lineTo(0, 12); stroke('rgba(30,40,70,.5)', 0.9);
    ctx.beginPath(); ctx.arc(0, 4.8, 0.9, 0.3, Math.PI - 0.3); stroke('rgba(140,70,40,.7)', 0.9);
  }
  if (o.floral) {
    const fl = [[-6, -2], [1, -3.4], [6.4, 0.6], [-2.6, 3.4], [4, 6.6], [-7, 8], [0, 9.6]];
    ctx.fillStyle = o.floral; fl.forEach(([fx, fy]) => { ell(fx, fy, 1.9); ctx.fill(); });
    ctx.fillStyle = 'rgba(255,255,255,.85)'; fl.forEach(([fx, fy]) => { ell(fx, fy, 0.7); ctx.fill(); });
  }
  if (o.tube) { ctx.fillStyle = skin; ctx.fillRect(-11, -6.5, 22, 5.2); ctx.beginPath(); ctx.moveTo(-11, -1.3); ctx.quadraticCurveTo(0, 0.4, 11, -1.3); stroke(INK, 1.2); }
  if (o.tank) {
    ctx.fillStyle = skin;
    [-1, 1].forEach(m => { ctx.beginPath(); ctx.moveTo(m * 11, -7); ctx.lineTo(m * 5.6, -7); ctx.quadraticCurveTo(m * 6.4, -0.5, m * 11, 2.2); ctx.closePath(); ctx.fill(); stroke(INK, 1.1); });
    ctx.beginPath(); ctx.moveTo(-3.6, -7); ctx.quadraticCurveTo(0, -0.6, 3.6, -7); ctx.closePath(); ctx.fillStyle = skin; ctx.fill(); stroke(INK, 1.1);
  }
  ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(-11, -6, 22, 4.2);
  ctx.fillStyle = 'rgba(70,25,0,.13)'; ctx.fillRect(4.5, -6, 7, 19); ctx.fillRect(-11, 8.5, 22, 4);
  ctx.restore();
  body(); stroke(INK, 1.6);
  if (o.role === 'chef') {
    [[-3, 0], [3, 0], [-3, 5], [3, 5]].forEach(([bx, by]) => { ell(bx, by, 1.1); fill('#c9d2da'); });
    ctx.beginPath(); ctx.moveTo(-6, -6.5); ctx.lineTo(0, -1); ctx.lineTo(6, -6.5); ctx.closePath(); fill(o.scarf || '#e8503a'); stroke(INK, 1.3);
  } else if (o.role === 'waiter') {
    rr(-7.2, -1, 14.4, 12, 3); fill('#fff8ea'); stroke(INK, 1.3); rr(-3.4, 4, 6.8, 4.6, 1.5); stroke('rgba(74,43,30,.45)', 1);
    ctx.beginPath(); ctx.moveTo(-5.5, -1); ctx.lineTo(-4, -6); ctx.moveTo(5.5, -1); ctx.lineTo(4, -6); stroke(INK, 1.2);
  } else if (o.hood) {
    ctx.beginPath(); ctx.moveTo(-2, -5); ctx.lineTo(-2, 0); ctx.moveTo(2, -5); ctx.lineTo(2, 0); stroke('rgba(255,255,255,.8)', 1.1);
    rr(-5.5, 3.5, 11, 5, 2.2); stroke('rgba(74,43,30,.4)', 1);
  } else if (!o.tank && !o.tube && !o.crop) { ell(0, -6, 3.8, 2.2); fill(skin); stroke(INK, 1.1); }
  if (o.handbag && pose === 'idle') { ctx.beginPath(); ctx.arc(10.4, 8.4, 2.6, Math.PI, TAU); stroke(INK, 1.2); rr(7, 8.2, 6.8, 5.6, 1.8); fill(o.handbag); stroke(INK, 1.2); ell(10.4, 10.2, 0.8); fill('#fff4c2'); }
  if (o.tie) {
    ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(-1.2, -2.6); ctx.moveTo(5, -6); ctx.lineTo(1.2, -2.6); stroke(INK, 1.1);
    ctx.beginPath(); ctx.moveTo(-1.5, -3.4); ctx.lineTo(1.5, -3.4); ctx.lineTo(2.2, 4.2); ctx.lineTo(0, 6.6); ctx.lineTo(-2.2, 4.2); ctx.closePath(); fill(o.tie); stroke(INK, 1.1);
  }
  if (o.chain) { ctx.beginPath(); ctx.moveTo(-5.4, -5.6); ctx.quadraticCurveTo(0, 6, 5.4, -5.6); stroke(INK, 3.1); stroke('#ffcf33', 1.7); ell(0, 0.9, 2); fill('#ffcf33'); stroke(INK, 1); }
  if (o.skirt && !o.seated) { ctx.beginPath(); ctx.moveTo(-10.4, 7); ctx.lineTo(10.4, 7); ctx.lineTo(12.8, 13.8); ctx.lineTo(-12.8, 13.8); ctx.closePath(); fill(o.skirt); stroke(INK, 1.5); }
  if (o.bag) {
    ctx.beginPath(); ctx.moveTo(-7.5, -5.4); ctx.lineTo(9, 5.6); stroke(INK, 2.8); stroke(shade(o.bag, -0.2), 1.3);
    rr(5.6, 4.4, 9, 7.4, 2.4); fill(o.bag); stroke(INK, 1.3); ell(10.1, 6.4, 1); fill('#fff4c2');
  }
  if (pose === 'carry') arm(9, -1, 15.5, -7.5);
  // 頭
  ell(-13.2, -14.5, 3, 3.5); fill(skin); stroke(INK, 1.3); ell(13.2, -14.5, 3, 3.5); fill(skin); stroke(INK, 1.3);
  if (o.earring) [-13.4, 13.4].forEach(ex => { ell(ex, -9.4, 2.2); stroke(INK, 2.4); stroke(o.earring, 1.2); });
  ell(0, -16, 13.5); fill(skin); stroke(INK, 1.6);
  ctx.save(); ell(0, -16, 13.5); ctx.clip(); ctx.fillStyle = 'rgba(190,90,40,.12)'; ctx.fillRect(6, -30, 9, 28); ctx.restore();
  // 臉
  const mood = o.mood || 'smile';
  ctx.fillStyle = 'rgba(255,120,110,.42)'; ell(-8.6, -11, 3, 1.9); ctx.fill(); ell(8.6, -11, 3, 1.9); ctx.fill();
  if (mood === 'happy') {
    ctx.beginPath(); ctx.arc(-5, -14, 2.5, Math.PI * 1.1, Math.PI * 1.9); stroke(INK, 1.7); ctx.beginPath(); ctx.arc(5, -14, 2.5, Math.PI * 1.1, Math.PI * 1.9); stroke(INK, 1.7);
    ctx.beginPath(); ctx.arc(0, -11.4, 3.3, 0, Math.PI); ctx.closePath(); fill('#a63a32'); stroke(INK, 1.2); ell(0, -9.4, 1.8, 1); fill('#ff8a8a');
  } else {
    ell(-5, -15, 1.95, 2.8); fill(INK); ell(5, -15, 1.95, 2.8); fill(INK);
    ell(-5.6, -16.1, 0.8); fill('#fff'); ell(4.4, -16.1, 0.8); fill('#fff');
    if (mood === 'wait') { ctx.beginPath(); ctx.moveTo(-2, -9.6); ctx.lineTo(2, -9.6); stroke(INK, 1.4); }
    else if (mood === 'wow') { ell(0, -9.6, 1.8, 2.2); fill('#a63a32'); stroke(INK, 1.1); }
    else if (o.lips) { ell(0, -9.4, 2.7, 1.6); fill(o.lips); stroke(INK, 0.9); ctx.beginPath(); ctx.moveTo(-2.3, -9.6); ctx.quadraticCurveTo(0, -8.7, 2.3, -9.6); stroke(INK, 0.8); }
    else { ctx.beginPath(); ctx.arc(0, -11.6, 3, Math.PI * 0.18, Math.PI * 0.82); stroke(INK, 1.5); }
    if (o.lash) [-1, 1].forEach(m => { ctx.beginPath(); ctx.moveTo(m * 6.7, -16.3); ctx.lineTo(m * 8.9, -17.3); ctx.moveTo(m * 6.95, -14.9); ctx.lineTo(m * 9.3, -15); stroke(INK, 1.1); });
  }
  if (o.mask) {
    rr(-7.6, -13.4, 15.2, 8.8, 3.2); fill(o.mask === true ? '#eef4f8' : o.mask); stroke(INK, 1.2);
    ctx.beginPath(); ctx.moveTo(-4.4, -10.6); ctx.lineTo(4.4, -10.6); ctx.moveTo(-4.4, -8.2); ctx.lineTo(4.4, -8.2); stroke('rgba(74,43,30,.25)', 0.9);
    ctx.beginPath(); ctx.moveTo(-7.6, -11.4); ctx.lineTo(-12.6, -13.6); ctx.moveTo(7.6, -11.4); ctx.lineTo(12.6, -13.6); stroke(INK, 0.9);
  }
  const lens = ly => {
    [-9.5, 1.3].forEach(lx => { rr(lx, ly, 8.2, 6, 2.6); fill('#22262e'); stroke(INK, 1.3); ctx.beginPath(); ctx.moveTo(lx + 1.8, ly + 1.7); ctx.lineTo(lx + 4.2, ly + 1.7); stroke('rgba(255,255,255,.6)', 1.1); });
    ctx.beginPath(); ctx.moveTo(-1.3, ly + 2); ctx.lineTo(1.3, ly + 2); stroke(INK, 1.5);
  };
  if (o.shades) lens(-18.2);
  if (o.glasses) { ell(-5, -15, 4.1, 3.9); stroke(INK, 1.3); ell(5, -15, 4.1, 3.9); stroke(INK, 1.3); ctx.beginPath(); ctx.moveTo(-0.9, -15.4); ctx.lineTo(0.9, -15.4); stroke(INK, 1.3); }
  // 頭髮
  if (hs === 2) { [-10.6, 10.6].forEach(bx => { ell(bx, -28.6, 5.4); fill(hair); stroke(INK, 1.5); }); }
  if (hs === 4) {
    [-12, 12].forEach(bx => { ell(bx, -20.5, 4.6, 5.4); fill(hair); stroke(INK, 1.4); });
    ctx.beginPath(); ctx.arc(0, -16, 14, Math.PI * 1.25, Math.PI * 1.75); stroke(hair, 3);
  } else if (!o.cap && !o.helmet) {
    hairCap(o.fringe || 0); fill(hair); stroke(INK, 1.6);
    if (hs === 7) for (let a = 0; a <= 8; a++) { const t = Math.PI * (1.02 + a * 0.12); ell(Math.cos(t) * 13.2, -16.6 + Math.sin(t) * 13.2, 4.5); fill(hair); stroke(INK, 1.5); }
    if (hs === 1) { [[-1], [1]].forEach(([m]) => { ctx.beginPath(); ctx.moveTo(m * 14.3, -17); ctx.quadraticCurveTo(m * 15.5, -8, m * 12, -5); ctx.quadraticCurveTo(m * 9, -7, m * 10.6, -18); ctx.closePath(); fill(hair); stroke(INK, 1.4); }); }
    if (hs === 5) { ctx.beginPath(); ctx.moveTo(-6, -29); ctx.lineTo(-3, -35); ctx.lineTo(0, -29.6); ctx.lineTo(4, -35.5); ctx.lineTo(6.5, -28.6); ctx.closePath(); fill(hair); stroke(INK, 1.4); }
    ctx.beginPath(); ctx.arc(0, -16, 10.8, Math.PI * 1.18, Math.PI * 1.42); stroke('rgba(255,255,255,.3)', 2);
  }
  if (o.cap) {
    ctx.beginPath(); ctx.arc(0, -17.5, 14.4, Math.PI, TAU); ctx.closePath(); fill(o.cap); stroke(INK, 1.6);
    rr(-2, -20.2, 19, 4.4, 2.2); fill(shade(o.cap, -0.18)); stroke(INK, 1.4); ell(0, -31.6, 1.7); fill(shade(o.cap, -0.18));
    ctx.beginPath(); ctx.arc(0, -17.5, 10.8, Math.PI * 1.18, Math.PI * 1.42); stroke('rgba(255,255,255,.35)', 2);
  }
  if (o.helmet) {
    ctx.beginPath(); ctx.arc(0, -17.5, 15.4, Math.PI, TAU); ctx.lineTo(15.4, -12.6); ctx.lineTo(11.6, -12.6); ctx.lineTo(11.6, -20); ctx.lineTo(-11.6, -20); ctx.lineTo(-11.6, -12.6); ctx.lineTo(-15.4, -12.6); ctx.closePath();
    fill(o.helmet); stroke(INK, 1.6);
    rr(-2.4, -32.6, 4.8, 12.4, 1.2); fill('rgba(255,255,255,.85)');
    ctx.beginPath(); ctx.arc(0, -17.5, 11.6, Math.PI * 1.18, Math.PI * 1.4); stroke('rgba(255,255,255,.4)', 2);
    ctx.beginPath(); ctx.moveTo(-11.6, -13); ctx.quadraticCurveTo(0, 1.5, 11.6, -13); stroke(INK, 1.1);
  }
  if (o.shadesUp) lens(-28.4);
  if (o.role === 'chef') {
    const puff = () => { ctx.beginPath(); ctx.arc(-6.4, -36, 5.8, 0, TAU); ctx.moveTo(7.4, -39); ctx.arc(0.4, -39, 7, 0, TAU); ctx.moveTo(12.4, -36); ctx.arc(6.6, -36, 5.8, 0, TAU); };
    puff(); stroke(INK, 3.2); puff(); fill('#ffffff');
    rr(-9.6, -34.6, 19.2, 8, 2.4); fill('#ffffff'); stroke(INK, 1.6);
    ctx.fillStyle = 'rgba(120,150,190,.22)'; ctx.fillRect(3, -33.8, 5.6, 6.4);
  }
  if (o.role === 'waiter') { rr(-12.6, -27.6, 25.2, 5, 2.4); fill(shirt); stroke(INK, 1.4); }
  ctx.restore();
  if (pose === 'carry' && o.carry) {
    const hx = x + 15.5 * S * (o.flip ? -1 : 1), hy = y - 7.5 * S;
    ell(hx, hy - 2, 16, 4.4); fill('#c9d2da'); stroke(INK, 1.5); food(o.carry, hx, hy - 13, 0.92);
  }
}
function bubble(x, y, kind, o = {}) {
  ctx.save(); ctx.translate(x, y);
  softShadow(0, -18, 26, 22, 0.16);
  ctx.beginPath(); ctx.roundRect(-21, -42, 42, 37, 13); ctx.moveTo(-5, -6); ctx.lineTo(0, 2); ctx.lineTo(6, -6);
  fill('#fffdf6'); 
  rr(-21, -42, 42, 37, 13); stroke(INK, 1.9);
  ctx.beginPath(); ctx.moveTo(-5.4, -5.2); ctx.lineTo(0, 2.4); ctx.lineTo(6.4, -5.2); fill('#fffdf6'); ctx.beginPath(); ctx.moveTo(-5.6, -5); ctx.lineTo(0, 2.4); ctx.lineTo(6.6, -5); stroke(INK, 1.9);
  food(kind, 0, -24, 0.95);
  if (o.wait != null) { rr(-15, -9.5, 30, 3.6, 1.8); fill('#f1e2c6'); rr(-15, -9.5, 30 * o.wait, 3.6, 1.8); fill(o.wait > 0.45 ? '#4cc777' : '#ff8a3c'); }
  ctx.restore();
}

// =====================================================================
// 道具
// =====================================================================
function stool(x, y, c = '#e23b2e') {
  const d = shade(c, -0.24);
  softShadow(x, y + 14, 17, 5.5, 0.26);
  ctx.beginPath(); ctx.moveTo(x - 12.5, y); ctx.lineTo(x - 15.5, y + 12); ctx.quadraticCurveTo(x, y + 17.5, x + 15.5, y + 12); ctx.lineTo(x + 12.5, y); ctx.closePath(); fill(d); stroke(INK, 1.5);
  ctx.beginPath(); ctx.moveTo(x - 6.5, y + 15.4); ctx.quadraticCurveTo(x, y + 3.5, x + 6.5, y + 15.4); ctx.closePath(); fill(shade(c, -0.52));
  ell(x, y, 13, 6.4); fill(lg(x - 13, y - 6, x + 13, y + 6, [0, shade(c, 0.16)], [1, c])); stroke(INK, 1.5);
  ell(x, y, 8.6, 3.9); stroke('rgba(255,255,255,.42)', 1.2); ell(x, y, 2.8, 1.3); fill(d);
  ell(x - 5, y - 2.2, 4.6, 1.3, -0.25); fill('rgba(255,255,255,.4)');
}
function condiments(x, y) {
  rr(x - 5, y - 9, 10, 10, 2.5); fill(lg(x - 5, 0, x + 5, 0, [0, '#f4f7fa'], [1, '#aeb9c3'])); stroke(INK, 1.3);
  ctx.lineCap = 'round'; [[-2.4, -16, -1.6], [0.4, -17.5, 0.4], [2.8, -15.5, 2.2]].forEach(([a, b, c]) => { ctx.beginPath(); ctx.moveTo(x + c, y - 8.5); ctx.lineTo(x + a, y + b); stroke('#d9a25a', 1.6); });
  rr(x + 7.5, y - 6.5, 9, 7.5, 2); fill('#ffe1ea'); stroke(INK, 1.2); rr(x + 10, y - 8.6, 4, 2.6, 1); fill('#fff');
}
function coins(x, y) {
  [[0, 3], [-7, 5], [6, 6], [0, -1], [-1, -5]].forEach(([dx, dy]) => { ell(x + dx, y + dy + 1.6, 6.4, 3.3); fill('#c9861a'); stroke(INK, 1.2); ell(x + dx, y + dy, 6.4, 3.3); fill(lg(x + dx - 6, 0, x + dx + 6, 0, [0, '#ffe680'], [1, '#ffb62e'])); stroke(INK, 1.2); });
  emit(() => { ctx.save(); ctx.translate(x + 11, y - 12); ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, r = i % 2 ? 2 : 6.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); fill('#fff7c2'); stroke(INK, 1.1); ctx.restore(); });
  glow(x, y - 2, 30, '#ffc94a', 0.35);
}
function table(t) {
  const { x, y, cap } = t;
  if (cap < 6) {
    const rx = cap === 2 ? 42 : 55, ry = cap === 2 ? 25 : 31;
    softShadow(x, y + ry + 13, rx * 0.95, 11, 0.3);
    rr(x - 4.5, y + 6, 9, ry + 5, 3); fill(lg(x - 5, 0, x + 5, 0, [0, '#b3bec8'], [1, '#6c7782'])); stroke(INK, 1.4);
    ell(x, y + ry + 10, 17, 5); fill('#87929c'); stroke(INK, 1.4);
    ell(x, y + 5.5, rx, ry); fill(lg(x - rx, 0, x + rx, 0, [0, '#9aa6b1'], [0.5, '#7b8793'], [1, '#5f6b77'])); stroke(INK, 1.8);
    ell(x, y, rx, ry); fill(lg(x - rx, y - ry, x + rx, y + ry, [0, '#fbfdff'], [0.45, '#dde4ea'], [1, '#b1bcc7'])); stroke(INK, 1.8);
    ctx.save(); ell(x, y, rx - 1, ry - 1); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.moveTo(x - rx * 0.75, y + ry); ctx.lineTo(x - rx * 0.2, y - ry); ctx.lineTo(x + rx * 0.02, y - ry); ctx.lineTo(x - rx * 0.5, y + ry); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.moveTo(x + rx * 0.05, y + ry); ctx.lineTo(x + rx * 0.5, y - ry); ctx.lineTo(x + rx * 0.6, y - ry); ctx.lineTo(x + rx * 0.16, y + ry); ctx.fill();
    ctx.restore();
    ell(x, y, rx - 5.5, ry - 3.6); stroke('rgba(120,135,150,.35)', 1);
    if (t.dirty) { [[-14, 4], [10, -6], [20, 7], [-24, -3]].forEach(([dx, dy]) => { ell(x + dx, y + dy, 6, 2.6); fill('rgba(160,110,60,.3)'); }); }
    else if (!t.bare) condiments(x - 6, y - ry * 0.42);
  } else {
    const w = 146, h = 62;
    softShadow(x, y + h / 2 + 14, w * 0.52, 11, 0.3);
    [[-w / 2 + 12], [w / 2 - 18]].forEach(([lx]) => { rr(x + lx, y + 10, 6, h / 2 + 10, 2); fill(lg(x + lx, 0, x + lx + 6, 0, [0, '#b3bec8'], [1, '#6c7782'])); stroke(INK, 1.3); });
    rr(x - w / 2, y - h / 2 + 6, w, h, 12); fill('#7b8793'); stroke(INK, 1.8);
    rr(x - w / 2, y - h / 2, w, h, 12); fill(lg(x - w / 2, y - h / 2, x + w / 2, y + h / 2, [0, '#fbfdff'], [0.45, '#dde4ea'], [1, '#b1bcc7'])); stroke(INK, 1.8);
    ctx.save(); rr(x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2, 11); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.moveTo(x - 52, y + h); ctx.lineTo(x - 20, y - h); ctx.lineTo(x - 6, y - h); ctx.lineTo(x - 38, y + h); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.moveTo(x + 10, y + h); ctx.lineTo(x + 40, y - h); ctx.lineTo(x + 47, y - h); ctx.lineTo(x + 17, y + h); ctx.fill(); ctx.restore();
    condiments(x - 6, y - 12);
  }
  // 桌號
  const bx = x - (cap === 2 ? 40 : cap === 4 ? 52 : 68), by = y - (cap === 2 ? 26 : cap === 4 ? 31 : 34);
  ell(bx, by + 1.6, 10.5); fill('rgba(60,25,10,.3)'); ell(bx, by, 10.5); fill(lg(0, by - 10, 0, by + 10, [0, '#ff8571'], [1, '#e8442f'])); stroke('#fff', 2.4); text(String(t.id), bx, by + 0.6, 13, '#fff');
}
function seatsOf(t) {
  if (t.cap === 2) return [{ x: t.x - 62, y: t.y + 6 }, { x: t.x + 62, y: t.y + 6 }];
  const cols = t.cap === 4 ? 2 : 3, sp = t.cap === 4 ? 50 : 42, sx = t.x - (cols - 1) * sp / 2, out = [];
  for (let i = 0; i < cols; i++) out.push({ x: sx + i * sp, y: t.y - 52 });
  for (let i = 0; i < cols; i++) out.push({ x: sx + i * sp, y: t.y + 58 });
  return out;
}
function plant(x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineJoin = 'round';
  softShadow(0, 17, 17, 5, 0.26);
  const leaf = (a, l, c) => { ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-7, -l * 0.55, 0, -l); ctx.quadraticCurveTo(7, -l * 0.55, 0, 0); fill(c); stroke(INK, 1.4); ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -l + 4); stroke('rgba(255,255,255,.35)', 1); ctx.restore(); };
  leaf(-0.95, 22, '#3f9e58'); leaf(0.95, 22, '#3f9e58'); leaf(-0.45, 28, '#52b86a'); leaf(0.45, 28, '#52b86a'); leaf(0, 31, '#6fd07f');
  ctx.beginPath(); ctx.moveTo(-11, 2); ctx.lineTo(-8, 16); ctx.lineTo(8, 16); ctx.lineTo(11, 2); ctx.closePath(); fill(lg(-11, 0, 11, 0, [0, '#e8895a'], [1, '#b85a30'])); stroke(INK, 1.5);
  rr(-12.5, -1.5, 25, 5.5, 2.4); fill(lg(-12, 0, 12, 0, [0, '#f5a06f'], [1, '#c96a3c'])); stroke(INK, 1.5);
  ctx.restore();
}
function lantern(x, y, s = 1, ch = '福', top = -4) {
  ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, y - 20 * s); stroke('#2b2440', 1.6);
  const body = () => {
    rr(x - 8 * s, y - 22 * s, 16 * s, 5 * s, 2); fill(lg(0, y - 22 * s, 0, y - 17 * s, [0, '#ffe08a'], [1, '#d9961f'])); stroke(INK, 1.4);
    ell(x, y, 16 * s, 18.5 * s); fill(LIT ? rg(x, y, 19 * s, [0, '#ffd08a'], [0.35, '#ff6a45'], [1, '#d42a1c']) : rg(x - 4 * s, y - 5 * s, 22 * s, [0, '#ff7a62'], [1, '#d42a1c'])); stroke(INK, 1.6);
    ctx.save(); ell(x, y, 16 * s, 18.5 * s); ctx.clip(); [-9, -4.5, 4.5, 9].forEach(dx => { ell(x + dx * s * 0.2, y, Math.abs(dx) * s, 18.5 * s); stroke('rgba(120,15,10,.32)', 1.1); }); ctx.restore();
    rr(x - 8 * s, y + 16.5 * s, 16 * s, 5 * s, 2); fill(lg(0, y + 16 * s, 0, y + 22 * s, [0, '#ffe08a'], [1, '#d9961f'])); stroke(INK, 1.4);
    ctx.lineCap = 'round'; [-4, 0, 4].forEach(dx => { ctx.beginPath(); ctx.moveTo(x + dx * s, y + 22 * s); ctx.lineTo(x + dx * s, y + 31 * s); stroke('#e8442f', 1.8); });
    text(ch, x, y + 0.5, 15 * s, '#ffe9a8', { stroke: 'rgba(140,20,10,.55)', sw: 2.4 });
  };
  emit(body);
  glow(x, y, 54 * s, '#ff5a30', 0.36); glow(x, y, 20 * s, '#ffb070', 0.14);
}

// =====================================================================
// 場景
// =====================================================================
function drawSky() {
  ctx.fillStyle = lg(0, 0, 0, 72, [0, T.sky[0]], [1, T.sky[1]]); ctx.fillRect(0, 0, W, 72);
  const R = rng(11);
  if (TOD === 'night') {
    for (let i = 0; i < 90; i++) { const x = R() * W, y = R() * 50, r = 0.5 + R() * 1.1; ell(x, y, r); fill(`rgba(255,255,255,${0.35 + R() * 0.6})`); }
    ctx.fillStyle = rg(1132, 24, 46, [0, 'rgba(255,244,205,.5)'], [1, 'rgba(255,244,205,0)']); ctx.fillRect(1080, -24, 104, 96);
    ell(1132, 24, 11.5); fill('#fff6d6'); ell(1128, 21, 2.2); fill('rgba(220,200,150,.5)'); ell(1136, 28, 1.6); fill('rgba(220,200,150,.5)');
  } else if (TOD === 'dusk') {
    ctx.fillStyle = rg(990, 66, 150, [0, 'rgba(255,225,150,.85)'], [1, 'rgba(255,200,120,0)']); ctx.fillRect(820, -30, 340, 110);
    ell(990, 62, 20); fill('#fff0b8');
    [[230, 22, 60], [620, 12, 80], [880, 30, 50]].forEach(([x, y, w]) => { rr(x, y, w, 9, 4.5); fill('rgba(255,190,200,.55)'); rr(x + 14, y - 6, w * 0.6, 9, 4.5); fill('rgba(255,190,200,.4)'); });
  } else {
    ell(1120, 22, 15); fill('#fff3a8'); ctx.fillStyle = rg(1120, 22, 50, [0, 'rgba(255,245,170,.6)'], [1, 'rgba(255,245,170,0)']); ctx.fillRect(1060, -30, 120, 104);
    [[200, 18, 1], [560, 10, 0.8], [930, 26, 0.9]].forEach(([x, y, s]) => { ctx.fillStyle = '#fff'; [[0, 0, 13], [14, -5, 16], [30, 0, 12], [15, 5, 15]].forEach(([dx, dy, r]) => { ell(x + dx * s, y + dy * s, r * s, r * s * 0.62); ctx.fill(); }); });
  }
  const row = (color, hmin, hmax, win) => {
    let x = -12;
    while (x < W) {
      const w = 20 + R() * 34, h = hmin + R() * (hmax - hmin);
      ctx.fillStyle = color; ctx.fillRect(x, 66 - h, w, h + 2);
      if (R() > 0.72) ctx.fillRect(x + w * 0.3, 66 - h - 5, w * 0.4, 6);
      if (win && T.win) for (let wy = 66 - h + 4; wy < 62; wy += 6) for (let wx = x + 3; wx < x + w - 4; wx += 6) if (R() > 0.58) { ctx.fillStyle = rgba(T.win, 0.55 + R() * 0.45); ctx.fillRect(wx, wy, 2.6, 3); }
      x += w + 1;
    }
  };
  row(T.far, 20, 46, true); 
  // 摩天輪（台中）
  const fx = 196, fy = 33, fr = 27, fc = TOD === 'day' ? '#7fa8cc' : TOD === 'dusk' ? '#4a3672' : '#3a3c82';
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx - 14, 66); ctx.moveTo(fx, fy); ctx.lineTo(fx + 14, 66); stroke(fc, 3);
  ell(fx, fy, fr); stroke(fc, 3); ell(fx, fy, fr - 7); stroke(fc, 1.2);
  for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + 0.2; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(a) * fr, fy + Math.sin(a) * fr); stroke(fc, 1.3); }
  const cc = ['#ff6b7d', '#ffd23d', '#63d6c0', '#ff9a4a', '#9a8bff'];
  for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + 0.2, cx = fx + Math.cos(a) * fr, cy = fy + Math.sin(a) * fr; ell(cx, cy, 3.6); fill(cc[i % 5]); stroke(TOD === 'day' ? INK : '#1a1b44', 1); if (LIT) glow(cx, cy, 9, cc[i % 5], 0.55); }
  ell(fx, fy, 3.4); fill('#ffd23d');
  row(T.near, 8, 26, true);
}
function stringLights(x0, y0, x1, y1, sag, n, seed) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag]); }
  ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); stroke(TOD === 'day' ? '#5b6477' : '#16173a', 1.5);
  const cols = ['#fff0b8', '#ff7a6a', '#ffd23d', '#6fe0cf'];
  pts.forEach(([x, y], i) => {
    if (i === 0 || i === n) return;
    const c = cols[(i + seed) % 4];
    emit(() => { rr(x - 1.6, y - 1, 3.2, 3.4, 1); fill('#3a3f52'); ell(x, y + 5.4, 3.3, 4.2); fill(LIT ? c : shade(c, 0.35)); stroke(LIT ? rgba('#ffffff', 0.7) : INK, LIT ? 0.8 : 1); });
    glow(x, y + 5, 17, c, 0.6);
  });
}
function signBoard() {
  const x = 351, y = 7, w = 498, h = 54;
  emit(() => {
    ctx.beginPath(); ctx.moveTo(x + 46, -4); ctx.lineTo(x + 46, y + 2); ctx.moveTo(x + w - 46, -4); ctx.lineTo(x + w - 46, y + 2); stroke('#2b2440', 3);
    rr(x, y + 3, w, h, 17); fill('rgba(40,15,30,.45)');
    rr(x, y, w, h, 17); fill(lg(0, y, 0, y + h, [0, '#ffe58f'], [0.5, '#ffc53d'], [1, '#d9901a'])); stroke(INK, 2.2);
    rr(x + 7, y + 7, w - 14, h - 14, 11); fill(lg(0, y + 7, 0, y + h - 7, [0, '#ff7a62'], [1, '#d5341f'])); stroke(INK, 1.8);
    ctx.save(); rr(x + 7, y + 7, w - 14, h - 14, 11); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(x, y + 7, w, 12); ctx.restore();
    const bulbs = [];
    for (let i = 0; i <= 21; i++) { bulbs.push([x + 16 + i * (w - 32) / 21, y + 3.6]); bulbs.push([x + 16 + i * (w - 32) / 21, y + h - 3.6]); }
    bulbs.forEach(([bx, by], i) => { ell(bx, by, 2.5); fill(LIT ? (i % 4 < 2 ? '#fffbe0' : '#ffe08a') : '#fff6d0'); stroke(rgba('#7a4a10', 0.7), 0.8); });
    text('台中逢甲夜市・小吃攤', x + w / 2, y + h / 2 + 1, 27, '#fff8e2', { stroke: '#8f2414', sw: 5.5 });
    food('rice', x + 38, y + h / 2 + 1, 0.92); food('boba', x + w - 38, y + h / 2 + 1, 0.86);
  });
  glow(x + w / 2, y + h / 2, 300, '#ffb04a', 0.34, 62); glow(x + w / 2, y + h / 2, 160, '#fff0b8', 0.12, 40);
}
function drawStreet() {
  ctx.fillStyle = lg(0, 64, 0, H, [0, '#8388a4'], [1, '#6c7190']); ctx.fillRect(0, 64, 80, H - 64);
  const R = rng(5); for (let i = 0; i < 150; i++) { ctx.fillStyle = R() > 0.5 ? `rgba(255,255,255,${0.04 + R() * 0.08})` : `rgba(30,30,60,${0.05 + R() * 0.09})`; ctx.fillRect(R() * 78, 66 + R() * (H - 66), 1.5 + R() * 3, 1.2 + R() * 1.6); }
  for (let y = 84; y < H; y += 58) { rr(9, y, 7, 30, 3); fill('rgba(255,255,255,.55)'); }
  ctx.fillStyle = '#ffcf3f'; ctx.fillRect(68, 64, 4, H - 64); ctx.fillStyle = 'rgba(40,30,60,.25)'; ctx.fillRect(0, 64, 80, 5);
  for (let i = 0, y = 64; y < H; y += 30, i++) { ctx.fillStyle = i % 2 ? '#fff3dc' : '#e8442f'; ctx.fillRect(78, y, 9, 30); }
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(78, 64, 2.4, H); ctx.fillStyle = 'rgba(60,25,10,.35)'; ctx.fillRect(86.4, 64, 1.6, H);
  // 路燈
  rr(27, 176, 18, 8, 3); fill('#3e4760'); stroke(INK, 1.4);
  rr(32.5, 24, 7, 156, 3.5); fill(lg(32, 0, 40, 0, [0, '#7a86a4'], [1, '#46506c'])); stroke(INK, 1.4);
  ctx.beginPath(); ctx.moveTo(36, 28); ctx.quadraticCurveTo(38, 12, 54, 14); ctx.lineCap = 'round'; stroke(INK, 6.4); ctx.beginPath(); ctx.moveTo(36, 28); ctx.quadraticCurveTo(38, 12, 54, 14); stroke('#5a6684', 3.6);
  emit(() => { ctx.beginPath(); ctx.moveTo(46, 15); ctx.lineTo(66, 15); ctx.lineTo(62, 22); ctx.lineTo(50, 22); ctx.closePath(); fill('#46506c'); stroke(INK, 1.4); ell(56, 23.5, 6, 3.6); fill(LIT ? '#fff6c9' : '#eef2f7'); stroke(LIT ? 'rgba(255,255,255,.8)' : INK, 1); });
  glow(56, 26, 46, '#ffd88a', 0.4); glow(56, 26, 14, '#fff6c9', 0.5);
  pool(58, 250, 150, 250, 0.75);
}
function scooter(x, y) {
  ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  softShadow(0, 21, 34, 6, 0.3);
  const wheel = wx => { ell(wx, 12, 9); fill('#2b2b33'); stroke(INK, 1.5); ell(wx, 12, 4.2); fill('#c9d2da'); stroke(INK, 1); };
  wheel(-20); wheel(20);
  ctx.beginPath(); ctx.moveTo(-31, 8); ctx.quadraticCurveTo(-32, -6, -18, -6); ctx.lineTo(-2, -6); ctx.lineTo(2, 6); ctx.lineTo(13, 6); ctx.lineTo(16, -19); ctx.lineTo(23, -19); ctx.quadraticCurveTo(29, -4, 26, 8); ctx.quadraticCurveTo(20, 2, 13, 11); ctx.lineTo(-9, 11); ctx.quadraticCurveTo(-20, 0, -31, 8); ctx.closePath();
  fill(lg(0, -19, 0, 11, [0, '#5fe0d2'], [1, '#1fa89a'])); stroke(INK, 1.7);
  rr(-23, -11.5, 24, 6.5, 3.2); fill('#3a2b2b'); stroke(INK, 1.4);
  ctx.beginPath(); ctx.moveTo(14, -21); ctx.lineTo(26, -24); stroke(INK, 3.4); ell(27.5, -24.5, 2.4); fill('#3a2b2b');
  ctx.beginPath(); ctx.moveTo(-26, 0); ctx.quadraticCurveTo(-20, -3, -6, -2); stroke('rgba(255,255,255,.5)', 1.6);
  rr(-34, -1, 7, 5, 1.5); fill('#fff'); stroke(INK, 1);
  ctx.restore();
  emit(() => { ell(x + 24, y - 12, 3, 4.2); fill(LIT ? '#fff6c9' : '#f2f5f8'); stroke(INK, 1.1); });
  glow(x + 26, y - 12, 18, '#fff0b8', 0.45);
}
function drawShopShell() {
  // 牆
  ctx.fillStyle = lg(0, 100, 0, 180, [0, '#f4e3c2'], [0.3, '#fff3da'], [1, '#fff6e2']); ctx.fillRect(87, 100, W - 87, 80);
  for (let x = 87; x < W; x += 20) { ctx.fillStyle = 'rgba(190,140,80,.2)'; ctx.fillRect(x, 100, 1.2, 72); }
  for (let y = 112; y < 172; y += 20) { ctx.fillStyle = 'rgba(190,140,80,.2)'; ctx.fillRect(87, y, W - 87, 1.2); }
  const R = rng(3); for (let i = 0; i < 46; i++) { const x = 87 + Math.floor(R() * 56) * 20, y = 112 + Math.floor(R() * 3) * 20 - 12; ctx.fillStyle = R() > 0.5 ? 'rgba(255,255,255,.4)' : 'rgba(225,180,120,.16)'; ctx.fillRect(x + 1.2, y + 1.2, 18.8, 18.8); }
  ctx.fillStyle = lg(0, 170, 0, 181, [0, '#63cdb8'], [1, '#2f9e8a']); ctx.fillRect(87, 170, W - 87, 11); ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(87, 170, W - 87, 2.4); ctx.fillStyle = 'rgba(60,25,10,.35)'; ctx.fillRect(87, 180, W - 87, 1.6);
  // 地板
  ctx.fillStyle = lg(0, 181, 0, H, [0, '#f7e4c2'], [1, '#efd3a6']); ctx.fillRect(87, 181, W - 87, H - 181);
  const TS = 62;
  for (let j = 0, y = 181; y < H; y += TS, j++) for (let i = 0, x = 87; x < W; x += TS, i++) {
    if ((i + j) % 2) { ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(x, y, TS, TS); } else { ctx.fillStyle = 'rgba(214,150,84,.1)'; ctx.fillRect(x, y, TS, TS); }
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(x + 1.5, y + 1.5, TS - 3, 1.6); ctx.fillStyle = 'rgba(150,95,45,.12)'; ctx.fillRect(x, y + TS - 1.6, TS, 1.6); ctx.fillRect(x + TS - 1.6, y, 1.6, TS);
  }
  const R2 = rng(9); for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(150,95,45,${0.04 + R2() * 0.07})`; ell(90 + R2() * (W - 92), 184 + R2() * (H - 186), 0.8 + R2() * 1.6); ctx.fill(); }
  ctx.fillStyle = lg(0, 181, 0, 206, [0, 'rgba(70,35,10,.28)'], [1, 'rgba(70,35,10,0)']); ctx.fillRect(87, 181, W - 87, 25);
  ctx.fillStyle = lg(87, 0, 110, 0, [0, 'rgba(70,35,10,.16)'], [1, 'rgba(70,35,10,0)']); ctx.fillRect(87, 181, 23, H - 181);
}
function drawAwning() {
  const y0 = 62, y1 = 96;
  ctx.fillStyle = 'rgba(60,25,10,.2)'; ctx.fillRect(87, y1 + 8, W - 87, 14);
  ctx.fillStyle = lg(0, y1 + 6, 0, y1 + 40, [0, 'rgba(60,25,10,.26)'], [1, 'rgba(60,25,10,0)']); ctx.fillRect(87, y1 + 6, W - 87, 34);
  const sw = 42;
  for (let i = 0, x = 87; x < W; x += sw, i++) {
    const red = i % 2 === 0;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + sw, y0); ctx.lineTo(x + sw, y1); ctx.arc(x + sw / 2, y1, sw / 2, 0, Math.PI); ctx.closePath();
    fill(red ? lg(0, y0, 0, y1 + 20, [0, '#c9301c'], [0.55, '#f05a42'], [1, '#ff7a62']) : lg(0, y0, 0, y1 + 20, [0, '#e8d6b4'], [0.55, '#fff3da'], [1, '#fffaf0'])); stroke(INK, 1.6);
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x + 4, y0 + 4, 5, y1 - y0 + 4); ctx.fillStyle = 'rgba(60,20,0,.1)'; ctx.fillRect(x + sw - 8, y0 + 2, 6, y1 - y0 + 6);
  }
  rr(84, y0 - 5, W - 78, 9, 3); fill(lg(0, y0 - 5, 0, y0 + 4, [0, '#b5301e'], [1, '#8a2012'])); stroke(INK, 1.6);
}
function lightbox(x, y, w, h, label, tint) {
  emit(() => {
    rr(x, y + 2, w, h, 6); fill('rgba(50,20,10,.3)');
    rr(x, y, w, h, 6); fill(LIT ? lg(0, y, 0, y + h, [0, '#ffffff'], [1, tint]) : lg(0, y, 0, y + h, [0, '#fffdf4'], [1, shade(tint, -0.06)])); stroke(INK, 1.7);
    rr(x + 2.4, y + 2.4, w - 4.8, h - 4.8, 4); stroke('rgba(232,68,47,.55)', 1.2);
    text(label, x + w / 2, y + h / 2 + 0.8, label.length > 4 ? 12.5 : 14.5, '#c2301d');
  });
  glow(x + w / 2, y + h / 2, w * 0.8, '#ffd27a', 0.3, h * 1.5);
}
function clock(x, y) {
  ell(x, y + 2, 21); fill('rgba(60,25,10,.28)'); ell(x, y, 21); fill(lg(0, y - 21, 0, y + 21, [0, '#ff8a71'], [1, '#e8442f'])); stroke(INK, 1.8);
  ell(x, y, 16.5); fill('#fffdf6'); stroke(INK, 1.4);
  for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ell(x + Math.cos(a) * 13, y + Math.sin(a) * 13, i % 3 ? 0.9 : 1.6); fill(INK); }
  ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y - 5.5); stroke(INK, 2.6); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 7.5, y - 9); stroke('#e8442f', 2); ell(x, y, 2); fill(INK);
}
function neon(x, y) {
  const c = '#ff6fa8';
  emit(() => {
    rr(x - 56, y - 22, 112, 44, 12); fill('#2a2148'); stroke(INK, 1.8);
    rr(x - 50, y - 16, 100, 32, 9); stroke(LIT ? '#ffd0e2' : '#f3a9c4', 2.6);
    if (LIT) { ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 10; text('營業中', x, y + 1, 21, '#fff0f6', { stroke: c, sw: 3 }); ctx.restore(); }
    else text('營業中', x, y + 1, 21, '#f6c3d6');
  });
  glow(x, y, 95, c, 0.4, 55);
}
function wallDecor() {
  // 日曆
  rr(110, 110, 34, 46, 4); fill('#fffdf6'); stroke(INK, 1.6); rr(110, 110, 34, 13, 4); fill('#e8442f'); stroke(INK, 1.6); ctx.fillStyle = '#fffdf6'; ctx.fillRect(111, 119, 32, 5);
  text('12月', 127, 117, 8.5, '#fff'); text('23', 127, 139, 20, '#c2301d'); ell(127, 108, 2.4); fill('#8a949c'); stroke(INK, 1);
  // 層架與碗
  rr(158, 150, 70, 6, 2); fill(lg(0, 150, 0, 156, [0, '#c98a4c'], [1, '#9a5f2a'])); stroke(INK, 1.5);
  [[172, '#3f7fd6'], [192, '#e8442f'], [212, '#3f7fd6']].forEach(([bx, c], k) => { for (let i = 0; i < 3 - (k === 1 ? 1 : 0); i++) { const by = 146 - i * 5; ctx.beginPath(); ctx.moveTo(bx - 8, by - 4); ctx.quadraticCurveTo(bx - 7, by + 4, bx, by + 4); ctx.quadraticCurveTo(bx + 7, by + 4, bx + 8, by - 4); ctx.closePath(); fill('#fff'); stroke(INK, 1.3); ctx.fillStyle = c; ctx.fillRect(bx - 6.4, by - 1.2, 12.8, 1.6); } });
  // 抽油煙機
  ctx.beginPath(); ctx.moveTo(264, 98); ctx.lineTo(598, 98); ctx.lineTo(614, 124); ctx.lineTo(248, 124); ctx.closePath(); fill(lg(0, 98, 0, 124, [0, '#f1f5f8'], [1, '#b7c2cc'])); stroke(INK, 1.8);
  ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(270, 101, 322, 3); rr(248, 122, 366, 6, 2); fill('#8792a0'); stroke(INK, 1.5);
  [292, 384, 476, 568].forEach(lx => {
    emit(() => { ell(lx, 128.5, 9, 2.6); fill(LIT ? '#fff6c9' : '#e9eef3'); stroke(INK, 1); });
    glow(lx, 131, 20, '#ffe2a0', 0.3);
    if (LIT) emit(() => { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); ctx.moveTo(lx - 8, 130); ctx.lineTo(lx + 8, 130); ctx.lineTo(lx + 46, 214); ctx.lineTo(lx - 46, 214); ctx.closePath(); ctx.fillStyle = lg(0, 130, 0, 214, [0, `rgba(255,220,150,${0.1 * T.k})`], [1, 'rgba(255,220,150,0)']); ctx.fill(); ctx.restore(); });
  });
  // 燈箱菜單
  const names = ['滷肉飯', '貢丸湯', '蚵仔煎', '珍珠奶茶', '臭豆腐', '大腸包小腸'], tints = ['#ffe9a8', '#ffdbe6', '#d6f1ff'];
  names.forEach((n, i) => lightbox(661 + (i % 3) * 96, 111 + Math.floor(i / 3) * 29, 90, 24, n, tints[(i + Math.floor(i / 3)) % 3]));
  clock(1000, 139); neon(1108, 138);
}
function wok(x, y, kind, on) {
  // 爐口
  ell(x, y + 5, 22, 6.4); fill('#3b4048'); stroke(INK, 1.4);
  if (on) { emit(() => { ctx.save(); ctx.globalCompositeOperation = 'source-over'; for (let i = -3; i <= 3; i++) { const fx = x + i * 5.4; ctx.beginPath(); ctx.moveTo(fx - 2.4, y + 6); ctx.quadraticCurveTo(fx, y - 3 - (i % 2 ? 2 : 0), fx + 2.4, y + 6); ctx.closePath(); fill(i % 2 ? '#7cc4ff' : '#4a8cff'); } ctx.restore(); }); glow(x, y + 3, 34, '#ff9a3c', 0.5, 16); }
  if (kind === 'pot') {
    rr(x - 17, y - 16, 34, 20, 5); fill(lg(x - 17, 0, x + 17, 0, [0, '#f4f7fa'], [0.5, '#c5ced7'], [1, '#8f9aa6'])); stroke(INK, 1.6);
    ell(x, y - 16, 17, 5.2); fill('#e9d3a2'); stroke(INK, 1.6); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(x - 13, y - 12, 3, 13);
    [[-6, -17], [3, -16], [8, -17.5]].forEach(([dx, dy]) => { ell(x + dx, y + dy, 3); fill('#fff4e2'); stroke(INK, 1); });
    rr(x - 23, y - 12, 7, 4, 2); fill('#3b4048'); stroke(INK, 1.2); rr(x + 16, y - 12, 7, 4, 2); fill('#3b4048'); stroke(INK, 1.2);
  } else if (kind === 'griddle') {
    rr(x - 24, y - 6, 48, 11, 4); fill(lg(0, y - 6, 0, y + 5, [0, '#5c626c'], [1, '#33373e'])); stroke(INK, 1.6); ell(x, y - 5, 22, 4.4); fill('#454a53');
    ell(x - 6, y - 5.5, 8, 2.6); fill('#ffd257'); stroke(INK, 1); ell(x + 9, y - 4.6, 6, 2); fill('#ffe07a'); stroke(INK, 1);
  } else {
    rr(x + 19, y - 5, 22, 5, 2.5); fill(lg(0, y - 5, 0, y, [0, '#b9763a'], [1, '#8a4f20'])); stroke(INK, 1.4);
    ctx.beginPath(); ctx.moveTo(x - 24, y - 4); ctx.quadraticCurveTo(x - 20, y + 9, x, y + 9); ctx.quadraticCurveTo(x + 20, y + 9, x + 24, y - 4); ctx.closePath(); fill(lg(0, y - 4, 0, y + 9, [0, '#4b5059'], [1, '#22252b'])); stroke(INK, 1.6);
    ell(x, y - 4, 24, 6.6); fill('#3a3e46'); stroke(INK, 1.6);
    if (on) { ell(x, y - 3.6, 17, 4.2); fill(lg(0, y - 8, 0, y + 1, [0, '#e0a04a'], [1, '#a8621f'])); [[-8, -4.5, '#62bd4e'], [3, -5, '#ffd257'], [9, -3, '#e8442f'], [-2, -2.4, '#62bd4e']].forEach(([dx, dy, c]) => { ell(x + dx, y + dy, 2.4, 1.4, 0.4); fill(c); }); }
    ctx.beginPath(); ctx.ellipse(x, y - 4, 21, 5, 0, Math.PI * 1.08, Math.PI * 1.45); stroke('rgba(255,255,255,.35)', 1.6);
  }
  if (on) emit(() => steam(x - 2, y - (kind === 'pot' ? 22 : 9), 1.15, LIT ? 0.6 : 0.75));
}
function counter() {
  const x = 241, w = 716, y = 174;
  softShadow(x + w / 2, y + 74, w * 0.52, 12, 0.3);
  // 正面
  rr(x, y + 30, w, 40, 10); fill(lg(0, y + 30, 0, y + 70, [0, '#ff7a62'], [1, '#d0351f'])); stroke(INK, 2);
  ctx.save(); rr(x, y + 30, w, 40, 10); ctx.clip();
  ctx.fillStyle = '#fff3da'; ctx.fillRect(x, y + 46, w, 9); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x, y + 30, w, 6);
  for (let i = 0; i < 40; i++) { ctx.fillStyle = i % 2 ? '#e8442f' : '#fff3da'; ctx.beginPath(); ctx.moveTo(x + i * 18, y + 55); ctx.lineTo(x + i * 18 + 9, y + 64); ctx.lineTo(x + i * 18 + 18, y + 55); ctx.fill(); }
  ctx.restore();
  // 檯面
  rr(x - 6, y, w + 12, 38, 12); fill(lg(0, y, 0, y + 38, [0, '#fcfdff'], [0.6, '#dbe2e9'], [1, '#aeb9c4'])); stroke(INK, 2);
  ctx.save(); rr(x - 5, y + 1, w + 10, 36, 11); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(x, y + 3, w, 3.4);
  ctx.fillStyle = 'rgba(255,255,255,.35)'; [[x + 60, 30], [x + 380, 46], [x + 420, 12]].forEach(([sx, sw]) => { ctx.beginPath(); ctx.moveTo(sx, y + 40); ctx.lineTo(sx + 26, y); ctx.lineTo(sx + 26 + sw, y); ctx.lineTo(sx + sw, y + 40); ctx.fill(); });
  ctx.restore();
  // 出餐口托盤
  rr(662, y + 5, 286, 28, 9); fill(lg(0, y + 5, 0, y + 33, [0, '#f3d4a2'], [1, '#d9a968'])); stroke(INK, 1.7); rr(667, y + 9, 276, 20, 6); stroke('rgba(120,70,20,.3)', 1.2);
  // 標籤
  const tag = (tx, s, c) => { rr(tx - 28, y + 39, 56, 18, 9); fill('#fffdf6'); stroke(INK, 1.5); ell(tx - 18, y + 48, 4); fill(c); stroke(INK, 1); text(s, tx + 5, y + 48.8, 11.5, INK); };
  tag(430, '廚房', '#ff9838'); tag(806, '出餐口', '#3fc380');
}
function queueZone() {
  rr(93, 258, 91, 351, 16); fill('rgba(255,255,255,.3)');
  ctx.save(); ctx.setLineDash([11, 8]); ctx.lineCap = 'round'; rr(93, 258, 91, 351, 16); stroke('#ffab1f', 3.4); ctx.restore();
  for (let i = 0; i < 5; i++) { const y = 318 + i * 64 + 18; [[-7, -0.18], [7, 0.18]].forEach(([dx, a]) => { ell(142 + dx, y, 4.6, 7.4, a); fill('rgba(255,171,31,.32)'); }); }
  rr(107, 247, 63, 22, 11); fill(lg(0, 247, 0, 269, [0, '#ffc54a'], [1, '#ff9a1f'])); stroke(INK, 1.7); text('排隊區', 138.5, 258.8, 13, '#fff', { stroke: 'rgba(150,70,0,.6)', sw: 2.6 });
}
function aFrame(x, y) {
  softShadow(x, y + 24, 22, 6, 0.26);
  ctx.beginPath(); ctx.moveTo(x - 17, y + 24); ctx.lineTo(x - 12, y - 22); ctx.lineTo(x + 12, y - 22); ctx.lineTo(x + 17, y + 24); ctx.closePath(); fill(lg(0, y - 22, 0, y + 24, [0, '#c98a4c'], [1, '#96592a'])); stroke(INK, 1.7);
  rr(x - 12.5, y - 17, 25, 33, 3); fill('#2f4a3c'); stroke(INK, 1.4);
  text('今日', x, y - 8, 9.5, '#ffe9a8'); text('特價', x, y + 2.5, 9.5, '#ffe9a8'); food('omelet', x, y + 10, 0.42);
}
function cat(x, y) {
  softShadow(x, y + 44, 44, 10, 0.3);
  rr(x - 40, y + 30, 80, 16, 8); fill(lg(0, y + 30, 0, y + 46, [0, '#ff7a62'], [1, '#cf341f'])); stroke(INK, 1.8); rr(x - 40, y + 39, 80, 4, 2); fill('#ffcf3f');
  [-40, 40].forEach(tx => { ell(tx + x, y + 38, 3.4); fill('#ffcf3f'); stroke(INK, 1.2); });
  ctx.lineJoin = 'round';
  // 舉起的手
  ctx.save(); ctx.translate(x + 23, y - 6); ctx.rotate(-0.28); rr(-8, -32, 16, 34, 8); fill('#fff'); stroke(INK, 1.8); ell(0, -24, 4.4, 3.4); fill('#ffc2cf'); ctx.restore();
  // 身體
  ctx.beginPath(); ctx.moveTo(x - 26, y + 32); ctx.quadraticCurveTo(x - 33, y - 2, x - 14, y - 6); ctx.lineTo(x + 14, y - 6); ctx.quadraticCurveTo(x + 33, y - 2, x + 26, y + 32); ctx.closePath(); fill(lg(x - 30, 0, x + 30, 0, [0, '#ffffff'], [0.7, '#fff'], [1, '#e6ebf2'])); stroke(INK, 1.8);
  ell(x, y + 14, 14, 13); fill('#fff6e6');
  // 耳朵與頭
  [[-1], [1]].forEach(([m]) => { ctx.beginPath(); ctx.moveTo(x + m * 24, y - 24); ctx.lineTo(x + m * 22, y - 46); ctx.lineTo(x + m * 7, y - 36); ctx.closePath(); fill('#fff'); stroke(INK, 1.8); ctx.beginPath(); ctx.moveTo(x + m * 20.5, y - 29); ctx.lineTo(x + m * 19.5, y - 40); ctx.lineTo(x + m * 12, y - 35); ctx.closePath(); fill('#ffb3c4'); });
  ell(x, y - 20, 26, 21.5); fill(lg(x - 26, 0, x + 26, 0, [0, '#fff'], [0.7, '#fff'], [1, '#e6ebf2'])); stroke(INK, 1.8);
  ctx.beginPath(); ctx.arc(x - 10, y - 20, 5, Math.PI * 1.1, Math.PI * 1.9); stroke(INK, 2); ctx.beginPath(); ctx.arc(x + 10, y - 20, 5, Math.PI * 1.1, Math.PI * 1.9); stroke(INK, 2);
  ell(x - 17, y - 13, 5, 3); fill('rgba(255,120,130,.5)'); ell(x + 17, y - 13, 5, 3); fill('rgba(255,120,130,.5)');
  ctx.beginPath(); ctx.moveTo(x - 2.6, y - 15.5); ctx.lineTo(x + 2.6, y - 15.5); ctx.lineTo(x, y - 12.6); ctx.closePath(); fill('#ff8fa3'); stroke(INK, 1.1);
  ctx.beginPath(); ctx.moveTo(x, y - 12.6); ctx.quadraticCurveTo(x - 1, y - 8, x - 5.5, y - 9.5); ctx.moveTo(x, y - 12.6); ctx.quadraticCurveTo(x + 1, y - 8, x + 5.5, y - 9.5); stroke(INK, 1.5);
  ctx.lineCap = 'round'; [[-1], [1]].forEach(([m]) => { ctx.beginPath(); ctx.moveTo(x + m * 19, y - 16.5); ctx.lineTo(x + m * 31, y - 19); ctx.moveTo(x + m * 19, y - 13.5); ctx.lineTo(x + m * 31, y - 12.5); stroke(INK, 1.1); });
  // 項圈與鈴鐺
  rr(x - 19, y - 4.5, 38, 7, 3.5); fill('#e8442f'); stroke(INK, 1.6); ell(x, y + 3.5, 5.4); fill(lg(0, y - 2, 0, y + 9, [0, '#ffe680'], [1, '#f0a520'])); stroke(INK, 1.4); ctx.beginPath(); ctx.moveTo(x - 3, y + 4); ctx.lineTo(x + 3, y + 4); stroke(INK, 1.1);
  // 金幣
  ctx.save(); ctx.translate(x - 15, y + 17); ctx.rotate(-0.12); rr(-11, -15, 22, 30, 10); fill(lg(-11, 0, 11, 0, [0, '#ffe680'], [1, '#f0a520'])); stroke(INK, 1.7); rr(-7.4, -11.4, 14.8, 22.8, 7); stroke('rgba(160,95,10,.55)', 1.1); ctx.restore();
  text('福', x - 15, y + 17.6, 14, '#a8650c');
  ell(x - 23, y + 21, 5.4, 4.4); fill('#fff'); stroke(INK, 1.5);
  glow(x, y, 70, '#ffc94a', 0.2); pool(x, y + 6, 110, 95, 0.85);
}
function toilet() {
  const x = 1022, y = 462, w = 148, h = 160;
  softShadow(x + w / 2, y + h + 2, w * 0.56, 10, 0.3);
  rr(x, y + 14, w, h - 14, 14); fill(lg(0, y, 0, y + h, [0, '#f2fbff'], [1, '#cfe8fa'])); stroke(INK, 2);
  ctx.save(); rr(x, y + 14, w, h - 14, 14); ctx.clip(); for (let i = 0; i < 9; i++) { ctx.fillStyle = 'rgba(74,168,255,.1)'; ctx.fillRect(x + i * 18, y, 9, h); } ctx.restore();
  // 門
  rr(x + 43, y + 44, 62, 98, 9); fill(lg(0, y + 44, 0, y + 142, [0, '#ffffff'], [1, '#e2f1fc'])); stroke(INK, 1.8);
  rr(x + 51, y + 54, 46, 38, 6); fill('#bfe3fb'); stroke(INK, 1.4);
  const fig = (fx, c, dress) => { ell(fx, y + 64, 4); fill(c); if (dress) { ctx.beginPath(); ctx.moveTo(fx, y + 69); ctx.lineTo(fx - 7, y + 86); ctx.lineTo(fx + 7, y + 86); ctx.closePath(); fill(c); } else { rr(fx - 4.5, y + 69.5, 9, 16.5, 3); fill(c); } };
  fig(x + 64, '#3a8eea', false); fig(x + 84, '#ff6b8e', true); ctx.fillStyle = '#fff'; ctx.fillRect(x + 73.4, y + 58, 1.4, 30);
  ell(x + 95, y + 106, 3.4); fill('#ffcf3f'); stroke(INK, 1.2);
  // 清潔度
  rr(x + 16, y + 146, w - 32, 8, 4); fill('#e6f0e4'); stroke(INK, 1.2); rr(x + 17.5, y + 147.5, (w - 35) * 0.82, 5, 2.5); fill(lg(0, y + 147, 0, y + 153, [0, '#6fe09c'], [1, '#2fae66']));
  emit(() => { rr(x - 6, y, w + 12, 30, 12); fill(LIT ? lg(0, y, 0, y + 30, [0, '#ffffff'], [1, '#9fd8ff']) : lg(0, y, 0, y + 30, [0, '#7cc6ff'], [1, '#3a8eea'])); stroke(INK, 2); text('洗手間', x + w / 2, y + 15.6, 16.5, LIT ? '#1f6fc4' : '#fff', LIT ? {} : { stroke: 'rgba(20,70,140,.55)', sw: 3 }); });
  glow(x + w / 2, y + 16, 120, '#8fd0ff', 0.36, 60); pool(x + w / 2, y + 86, 120, 125, 0.85);
  plant(x - 4, y + 132, 0.82);
}
function lockedSlot(x, y) {
  ctx.save(); ctx.setLineDash([9, 7]); ctx.lineCap = 'round'; rr(x - 42, y - 31, 84, 62, 16); fill('rgba(255,255,255,.2)'); rr(x - 42, y - 31, 84, 62, 16); stroke('rgba(210,140,60,.75)', 3); ctx.restore();
  ell(x, y - 8, 13); fill(lg(0, y - 21, 0, y + 5, [0, '#ffc54a'], [1, '#ff9a1f'])); stroke(INK, 1.6); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 6, y - 8); ctx.lineTo(x + 6, y - 8); ctx.moveTo(x, y - 14); ctx.lineTo(x, y - 2); stroke('#fff', 3.4);
  text('買桌子', x, y + 16, 12.5, '#b3701f');
}

function drawScene() {
  drawSky();
  stringLights(87, 6, 351, 12, 13, 9, 0); stringLights(849, 12, 1200, 4, 13, 12, 2);
  drawStreet();
  drawShopShell();
  drawAwning();
  wallDecor();
  lantern(150, 40, 0.92, '福'); lantern(292, 42, 0.92, '味'); lantern(908, 42, 0.92, '香'); lantern(1040, 40, 0.92, '旺');
  signBoard();
  queueZone();

  // 廚師（在櫃台後面）
  person(292, 158, { role: 'chef', hair: '#2b211c', mood: 'happy', pose: 'cook', s: 1.3 });
  person(476, 158, { role: 'chef', hair: '#6b4326', skin: '#f5c595', scarf: '#3a8eea', pose: 'cook', s: 1.3, fringe: 2 });
  counter();
  wok(292, 190, 'wok', true); wok(384, 190, 'pot', true); wok(476, 190, 'wok', true); wok(568, 190, 'griddle', false);
  food('omelet', 700, 188, 0.95); food('soup', 753, 188, 0.95); emit(() => steam(752, 174, 0.8, 0.6));
  // 鈴
  ell(926, 196, 11, 3.4); fill('#8a5a2b'); stroke(INK, 1.3); ctx.beginPath(); ctx.arc(926, 195, 9.5, Math.PI, TAU); ctx.closePath(); fill(lg(0, 185, 0, 196, [0, '#ffe680'], [1, '#e79a16'])); stroke(INK, 1.5); ell(926, 184.5, 2.2); fill('#ffcf3f'); stroke(INK, 1.1);
  pool(600, 168, 470, 120, 1); pool(803, 138, 220, 70, 0.7);

  const tables = [
    { id: 1, x: 460, y: 335, cap: 2 }, { id: 2, x: 650, y: 335, cap: 4 }, { id: 3, x: 840, y: 335, cap: 2, dirty: true },
    { id: 4, x: 460, y: 520, cap: 4 }, { id: 5, x: 650, y: 520, cap: 6 }
  ];
  const C = {
    a: { shirt: '#ff7fae', hair: '#3a2618', hairStyle: 2, mood: 'happy' },
    b: { shirt: '#4aa8ff', hair: '#2b211c', glasses: true, hood: true },
    c: { shirt: '#ffd23d', hair: '#6b4326', hairStyle: 1, fringe: 2, mood: 'wait' },
    d: { shirt: '#3fc380', hair: '#1f2a44', cap: '#e8442f', mood: 'wait' },
    e: { shirt: '#9a7bff', hair: '#4a3122', hairStyle: 3, fringe: 1 },
    f: { shirt: '#ff9838', hair: '#2b211c', hairStyle: 5, s: 1.08, mood: 'happy' },
    g: { shirt: '#2cc4b5', hair: '#c9c9d2', hairStyle: 4, glasses: true, skin: '#f5c595' },
    h: { shirt: '#ff6b5e', hair: '#3a2618', hairStyle: 6, stripe: 'rgba(255,255,255,.55)', mood: 'happy' },
    i: { shirt: '#f4f1ea', hair: '#7a4a1e', fringe: 3, pack: '#3a8eea' },
    j: { shirt: '#6c8cff', hair: '#2b211c', hairStyle: 1, mood: 'happy', skin: '#fcd5ad' },
    k: { shirt: '#ffb3c4', hair: '#4a3122', hairStyle: 2, s: 1.05, mood: 'wow' },
    l: { shirt: '#5b6b8c', hair: '#2b211c', cap: '#ffd23d', stripe: 'rgba(255,255,255,.35)' },
    m: TW.girl, n: TW.bro
  };
  const D = []; // 依 y 排序的物件
  const seat = (t, i, who, dish) => { const s = seatsOf(t)[i]; D.push({ y: s.y + 8, f: () => stool(s.x, s.y + 12, i % 3 === 1 && t.cap > 2 ? '#3a8eea' : '#e23b2e') }); if (who) D.push({ y: s.y + 9, f: () => person(s.x, s.y - 4, { ...C[who], seated: true }) }); return s; };
  tables.forEach(t => {
    D.push({ y: t.y + (t.cap === 2 ? 5 : 0), f: () => table(t) });
    pool(t.x, t.y + 4, t.cap === 6 ? 165 : 135, 105, 0.95);
  });
  // 1 號桌：兩人用餐中
  seat(tables[0], 0, 'a'); seat(tables[0], 1, 'b');
  D.push({ y: 342, f: () => { food('rice', 444, 337, 0.82); food('boba', 480, 331, 0.82); } });
  // 2 號桌：三人等上菜
  seat(tables[1], 0, 'c'); seat(tables[1], 1, 'd'); seat(tables[1], 2, 'e'); seat(tables[1], 3, null);
  // 3 號桌：吃完了，桌上有錢
  seat(tables[2], 0, null); seat(tables[2], 1, null);
  D.push({ y: 342, f: () => coins(840, 330) });
  // 4 號桌：一家四口
  seat(tables[3], 0, 'g'); seat(tables[3], 1, 'h'); seat(tables[3], 2, 'f'); seat(tables[3], 3, 'k');
  D.push({ y: 526, f: () => { food('tofu', 440, 512, 0.8); food('soup', 478, 512, 0.8); food('sausage', 444, 530, 0.8); food('rice', 480, 531, 0.8); } });
  // 5 號桌：六人桌
  seat(tables[4], 0, 'j'); seat(tables[4], 1, 'l'); seat(tables[4], 2, 'i'); seat(tables[4], 3, 'b'); seat(tables[4], 4, 'a'); seat(tables[4], 5, null);
  D.push({ y: 526, f: () => { food('omelet', 612, 512, 0.8); food('boba', 652, 524, 0.74); food('rice', 690, 512, 0.8); food('tofu', 616, 532, 0.76); } });
  D.push({ y: 522, f: () => lockedSlot(840, 520) });
  // 排隊
  D.push({ y: 318, f: () => person(142, 318, C.m) }, { y: 382, f: () => person(142, 382, C.n) }, { y: 446, f: () => person(142, 446, { ...C.f, s: 1.12 }) });
  // 路人
  D.push({ y: 404, f: () => person(40, 404, { ...C.l, walk: true }) });
  // 服務生
  D.push({ y: 262, f: () => person(742, 262, { role: 'waiter', shirt: '#3fc380', hair: '#3a2618', hairStyle: 1, pose: 'carry', carry: 'sausage', mood: 'happy', walk: true }) });
  D.push({ y: 404, f: () => person(905, 404, { role: 'waiter', shirt: '#3fc380', hair: '#2b211c', fringe: 2, flip: true, pose: 'wave', mood: 'happy' }) });
  D.push({ y: 232, f: () => plant(214, 222) }, { y: 232, f: () => plant(1164, 226) });
  D.push({ y: 300, f: () => cat(1094, 348) });
  D.push({ y: 470, f: () => toilet() });
  D.push({ y: 640, f: () => scooter(40, 634) });
  D.push({ y: 205, f: () => aFrame(150, 208) });
  D.sort((p, q) => p.y - q.y).forEach(d => d.f());
  // 點餐泡泡（畫在最上層）
  emit(() => { bubble(650, 240, 'omelet', { wait: 0.7 }); });
  pool(650, 430, 560, 290, 0.42); pool(140, 440, 95, 200, 0.45); pool(640, 84, 640, 46, 0.9);
  applyLight();
  // 加一點對比與飽和，夜晚的燈光才會亮
  if (LIT) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = TOD === 'night' ? 0.34 : 0.14; ctx.drawImage(cv, 0, 0); ctx.restore(); }
  // 邊角壓暗
  const v = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.42, W / 2, H * 0.52, H * 1.05);
  v.addColorStop(0, 'rgba(20,10,40,0)'); v.addColorStop(1, `rgba(20,10,40,${TOD === 'night' ? 0.5 : TOD === 'dusk' ? 0.26 : 0.1})`);
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}

const TW = {
  girl: { slim: true, crop: true, bareArms: true, shirt: '#ff4f8b', pants: '#3f6fb5', hair: '#c98a4b', hairStyle: 8, fringe: 1, lips: '#e8334f', lash: true, earring: '#ffcf33', shadesUp: true, handbag: '#ffd23d', shoes: '#e8334f' },
  bro: { shirt: '#22242b', tank: true, bareArms: true, tattoo: true, chain: true, hair: '#f2c84b', hairStyle: 5, fringe: 2, shorts: true, pants: '#3a3f4b', slippers: true, skin: '#f5c595' },
  uncle: { shirt: '#ffffff', tank: true, bareArms: true, hair: '#a9a9b4', hairStyle: 4, skin: '#f0b98a', shorts: true, pants: '#5b6b8c', slippers: true, mood: 'happy' },
  granny: { shirt: '#b455c8', floral: '#ffd23d', hair: '#c4c4d0', hairStyle: 7, fringe: 2, glasses: true, mood: 'happy', pants: '#4a3a5c' },
  rider: { shirt: '#ff9838', helmet: '#e8442f', mask: true, hood: true },
  student: { shirt: '#ffffff', tie: '#2f4fa8', pants: '#2f3a5c', hair: '#2b211c', fringe: 2, pack: '#2f3a5c' },
  hip: { shirt: '#6c5ce7', hood: true, cap: '#22242b', shades: true, chain: true, hair: '#2b211c', shoes: '#f4f1ea' },
  auntie: { shirt: '#2cc4b5', floral: '#ff7fae', hair: '#3a2618', hairStyle: 7, lips: '#e8503a', bag: '#e8442f', pants: '#3b4a6b' }
};
function drawSheetTW() {
  ctx.fillStyle = lg(0, 0, 0, H, [0, '#fff8ea'], [1, '#ffe9c7']); ctx.fillRect(0, 0, W, H);
  const head = (s, x, y) => { rr(x, y - 14, 8, 28, 4); fill('#e8442f'); text(s, x + 18, y + 1, 22, INK, { align: 'left' }); };
  const list = [['girl', '辣妹'], ['bro', '8+9'], ['uncle', '吊嘎阿伯'], ['granny', '阿嬤'], ['rider', '機車騎士'], ['student', '高中生'], ['hip', '潮男'], ['auntie', '夜市阿姨']];
  head('台味客人', 40, 44);
  list.forEach(([k, n], i) => { const x = 110 + i * 140; rr(x - 62, 78, 124, 262, 22); fill('#fffdf6'); stroke('#f1cf9c', 3); person(x, 216, { s: 3.2, ...TW[k] }); text(n, x, 316, 19, '#7a5236'); });
  head('遊戲裡的大小：排隊、走路、坐著吃', 40, 380);
  rr(40, 408, 1120, 232, 22); fill('#f6dfb4'); stroke('#e2c08a', 3);
  list.forEach(([k], i) => person(110 + i * 62, 488, { ...TW[k], walk: i % 2 === 1 }));
  const t = { id: 6, x: 800, y: 520, cap: 4 }, t2 = { id: 7, x: 1040, y: 520, cap: 2 }, at = (tt, j, k) => { const p = seatsOf(tt)[j]; return () => person(p.x, p.y - 4, { ...TW[k], seated: true }); };
  const stools = tt => seatsOf(tt).forEach(p => stool(p.x, p.y + 12));
  stools(t); at(t, 0, 'girl')(); at(t, 1, 'bro')(); table(t); food('boba', 786, 512, 0.8); food('sausage', 818, 528, 0.8); at(t, 2, 'uncle')(); at(t, 3, 'granny')();
  stools(t2); table(t2); at(t2, 0, 'student')(); at(t2, 1, 'rider')(); food('rice', 1040, 520, 0.8);
  text('先畫 8 種，之後每個夜市可以再加在地角色', 330, 590, 15, '#94704f');
  emis.forEach(f => f());
}
function drawSheet() {
  ctx.fillStyle = lg(0, 0, 0, H, [0, '#fff8ea'], [1, '#ffe9c7']); ctx.fillRect(0, 0, W, H);
  const head = (s, x, y) => { rr(x, y - 14, 8, 28, 4); fill('#e8442f'); text(s, x + 18, y + 1, 22, INK, { align: 'left' }); };
  head('角色', 40, 40);
  const ps = [
    [{ role: 'chef', hair: '#2b211c', mood: 'happy' }, '老闆'], [{ role: 'waiter', shirt: '#3fc380', hair: '#3a2618', hairStyle: 1, mood: 'happy' }, '服務生'],
    [{ shirt: '#ff7fae', hair: '#3a2618', hairStyle: 2, mood: 'happy' }, '學生'], [{ shirt: '#4aa8ff', hair: '#2b211c', glasses: true, hood: true }, '上班族'],
    [{ shirt: '#2cc4b5', hair: '#c9c9d2', hairStyle: 4, glasses: true, skin: '#f5c595' }, '阿公'], [{ shirt: '#ff9838', hair: '#2b211c', hairStyle: 5, s: 1.9, mood: 'happy' }, '小朋友'],
    [{ shirt: '#f4f1ea', hair: '#7a4a1e', fringe: 3, pack: '#3a8eea' }, '觀光客'], [{ shirt: '#3fc380', hair: '#1f2a44', cap: '#e8442f', mood: 'wow' }, '外送員'],
    [{ shirt: '#9a7bff', hair: '#4a3122', hairStyle: 3, fringe: 1 }, '網紅'], [{ shirt: '#ff6b5e', hair: '#3a2618', hairStyle: 6, stripe: 'rgba(255,255,255,.55)', mood: 'happy' }, '媽媽']
  ];
  ps.forEach(([o, n], i) => { const x = 100 + i * 111; person(x, 162, { s: 2.2, ...o }); text(n, x, 228, 15, '#94704f'); });
  head('餐點', 40, 270);
  [['rice', '滷肉飯'], ['soup', '貢丸湯'], ['omelet', '蚵仔煎'], ['boba', '珍珠奶茶'], ['tofu', '臭豆腐'], ['sausage', '大腸包小腸']].forEach(([k, n], i) => {
    const x = 100 + i * 112; ell(x, 344, 44); fill('#fffdf6'); stroke('#f1cf9c', 3); food(k, x, 342, 2.5); text(n, x, 404, 15, '#94704f');
  });
  head('道具', 760, 270);
  stool(800, 330); stool(846, 330, '#3a8eea'); text('塑膠椅', 823, 404, 15, '#94704f');
  plant(910, 350, 1.2); text('盆栽', 910, 404, 15, '#94704f');
  ctx.save(); ctx.translate(985, 322); ctx.scale(1.25, 1.25); condiments(0, 20); ctx.restore(); text('筷子筒', 992, 404, 15, '#94704f');
  coins(1070, 346); text('金幣', 1070, 404, 15, '#94704f'); bubble(1146, 372, 'boba', { wait: 0.7 }); text('點餐泡泡', 1146, 404, 15, '#94704f');
  head('桌椅與招財貓', 40, 450);
  const t2 = { id: 1, x: 150, y: 560, cap: 2 }, t4 = { id: 2, x: 420, y: 560, cap: 4 }, t6 = { id: 3, x: 720, y: 560, cap: 6 };
  [t2, t4, t6].forEach(t => { const ss = seatsOf(t); ss.filter(s => s.y < t.y + 20).forEach(s => stool(s.x, s.y + 12)); table(t); ss.filter(s => s.y >= t.y + 20).forEach(s => stool(s.x, s.y + 12)); });
  food('rice', 136, 562, 0.82); food('boba', 172, 556, 0.82); food('omelet', 404, 552, 0.8); food('soup', 440, 570, 0.8); food('tofu', 690, 552, 0.8); food('sausage', 748, 566, 0.8);
  cat(960, 560); lantern(1100, 548, 1.5, '福', 492);
  emis.forEach(f => f());
}

const TXT = '台味客人辣妹吊嘎阿伯阿嬤機車騎士高中生潮男夜市阿姨遊戲裡的大小：排隊、走路、坐著吃先畫種，之後每個可以再加在地角色台中逢甲夜市・小吃攤滷肉飯貢丸湯蚵仔煎珍珠奶茶臭豆腐大腸包排隊區洗手間廚房出餐口營業中買桌子福味香旺今日特價月角色老闆服務生學上班族阿公朋友觀光客外送員網紅媽餐點道具塑膠椅盆栽筷筒金幣泡與招財貓0123456789';
const ready = (document.fonts && document.fonts.load) ? Promise.race([document.fonts.load('900 20px "Chiron GoRound TC"', TXT), new Promise(r => setTimeout(r, 3000))]) : Promise.resolve();
ready.then(() => {
  try {
    document.getElementById('clock').textContent = T.clock; document.getElementById('todName').textContent = T.name;
    document.getElementById('todIcon').innerHTML = TOD === 'night'
      ? '<path d="M17 3.500a10 10 0 1 0 6 13.500A8.500 8.500 0 0 1 17 3.500z" fill="#ffe08a" stroke="#4a2b1e" stroke-width="1.800" stroke-linejoin="round"/>'
      : '<circle cx="13" cy="13" r="5.500" fill="#ffd23d" stroke="#4a2b1e" stroke-width="1.800"/><g stroke="#f0a520" stroke-width="2.200" stroke-linecap="round"><path d="M13 2.500v3M13 20.500v3M2.500 13h3M20.500 13h3M5.600 5.600l2.100 2.100M18.300 18.300l2.100 2.100M5.600 20.400l2.100-2.100M18.300 7.700l2.100-2.100"/></g>';
    if (VIEW === 'sheet') drawSheet(); else if (VIEW === 'tw') drawSheetTW(); else drawScene();
    document.title = 'READY';
  } catch (e) { showErr(e); }
});
})();
