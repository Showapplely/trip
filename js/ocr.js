// 環島共筆 — 收據辨識
// 用 Tesseract.js 在使用者自己的瀏覽器裡辨識（照片不會傳給其他服務）。
// 第一次使用時才從 jsDelivr 下載程式和繁體中文／英文資料，之後瀏覽器會快取。
const TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
let loading = null, worker = null;

function loadScript() {
  if (window.Tesseract) return Promise.resolve();
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = TESS_URL; s.async = true; s.crossOrigin = 'anonymous';
    s.onload = () => res(); s.onerror = () => { loading = null; rej(new Error('辨識程式下載失敗，請檢查網路')); };
    document.head.append(s);
  });
  return loading;
}

// onProgress(0~1, 文字說明)
export async function recognizeReceipt(image, onProgress = () => {}) {
  onProgress(0, '下載辨識程式…');
  await loadScript();
  if (!worker) {
    onProgress(0.05, '下載中文資料（第一次比較久）…');
    worker = await window.Tesseract.createWorker(['chi_tra', 'eng'], 1, {
      logger: m => { if (m && m.status === 'recognizing text') onProgress(0.2 + 0.8 * (m.progress || 0), '辨識中…'); }
    });
  }
  onProgress(0.2, '辨識中…');
  const { data } = await worker.recognize(image);
  onProgress(1, '完成');
  return parseReceipt(data && data.text || '');
}

// ---- 從辨識出的文字找金額和日期（純函式，可以單獨測試） ----
const FW = '０１２３４５６７８９，．：／－';
const HW = '0123456789,.:/-';
function normalize(text) {
  let s = '';
  for (const ch of text) { const i = FW.indexOf(ch); s += i >= 0 ? HW[i] : ch; }
  // OCR 常把數字拆開（"1 2 8 0"）、把千分位逗號辨識成句點或空白
  return s.replace(/(\d)[ \t]+(?=\d)/g, '$1').replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0');
}
const STRONG = /(總計|合計|總額|總金額|應付|實付|實收|應收|付款金額|TOTAL|Total|total|AMOUNT|Amount)/;
const WEAK = /(小計|金額|NT\$|\$|元)/;
function numbersIn(line) {
  const out = [];
  // 1,280 / 1280 / 1,280.50 / 128.5；排除像電話、統編、發票號碼那種一長串
  for (const m of line.matchAll(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?![\d,])/g)) {
    const digits = m[1].replace(/,/g, '');
    if (digits.length > 7) continue;
    const v = +(digits + (m[2] ? '.' + m[2] : ''));
    if (v > 0 && v < 10000000) out.push(v);
  }
  return out;
}
function dateIn(s) {
  let m = s.match(/(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
  if (m) return fmt(+m[1], +m[2], +m[3]);
  // 民國年：115/12/01、115-12-01、民國115年12月1日
  m = s.match(/(?:民國\s*)?(1[0-4]\d)\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
  if (m) return fmt(+m[1] + 1911, +m[2], +m[3]);
  return '';
  function fmt(y, mo, d) {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
}
export function parseReceipt(text) {
  const lines = normalize(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const date = lines.map(dateIn).find(Boolean) || '';
  const isDateLine = l => !!dateIn(l) || /\d{1,2}:\d{2}/.test(l);
  let total = null;
  // 1) 「總計／合計」那行（或下一行）的最後一個數字，取最大的
  const strong = [];
  lines.forEach((l, i) => {
    if (!STRONG.test(l) || /小計/.test(l) && !/(總計|合計)/.test(l)) return;
    let ns = numbersIn(l.replace(STRONG, ' '));
    if (!ns.length && lines[i + 1] && !isDateLine(lines[i + 1])) ns = numbersIn(lines[i + 1]);
    if (ns.length) strong.push(ns[ns.length - 1]);
  });
  if (strong.length) total = Math.max(...strong);
  // 2) 候選：所有看起來像金額的數字（跳過日期、時間那幾行），大的排前面
  const seen = new Set(), cands = [];
  const push = v => { if (!seen.has(v)) { seen.add(v); cands.push(v); } };
  if (total != null) push(total);
  const weak = [], rest = [];
  for (const l of lines) {
    if (isDateLine(l)) continue;
    (WEAK.test(l) ? weak : rest).push(...numbersIn(l));
  }
  weak.sort((a, b) => b - a).forEach(push);
  rest.filter(v => v >= 10 || v % 1).sort((a, b) => b - a).forEach(push);
  if (total == null && weak.length) total = Math.max(...weak);
  return { total, cands: cands.slice(0, 8), date, text: lines.join('\n') };
}
