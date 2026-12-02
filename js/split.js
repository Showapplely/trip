// 環島共筆 — 分帳計算（純函式，不碰畫面和資料庫，可以用 node 單獨測試）
export const EXP_CATS = ['餐飲', '交通', '住宿', '門票', '購物', '其他'];
export const SPLIT_MODES = { equal: '均分', amount: '自訂金額', shares: '依份數' };

// 1 單位外幣 = 多少新台幣；沒設定匯率回傳 null
export function rateOf(cur, rates) {
  if (cur === 'TWD') return 1;
  const r = rates ? +rates[cur] : NaN;
  return r > 0 && isFinite(r) ? r : null;
}

// 一筆支出（或轉帳）每個人「應付」多少台幣。
// 三種分法都化成「依 parts 的比例分攤總額」：均分時每人 1、份數時是份數、金額時是各自金額
// （金額加總不等於總額時按比例縮放，確保每筆都剛好分完）。沒有匯率回傳 null。
export function expenseShares(e, rates) {
  const r = rateOf(e.currency, rates);
  if (r == null) return null;
  const total = e.amount * r;
  const parts = Object.entries(e.parts || {}).filter(([, v]) => +v > 0);
  const sum = parts.reduce((s, [, v]) => s + +v, 0);
  const out = new Map();
  if (!sum) return out;
  for (const [uid, v] of parts) out.set(uid, total * +v / sum);
  return out;
}

// 每個人實付／應付／差額（台幣）。差額 > 0 表示別人欠他。
export function balances(expenses, rates, uids = []) {
  const acc = new Map();
  const get = uid => { if (!acc.has(uid)) acc.set(uid, { paid: 0, owed: 0 }); return acc.get(uid); };
  uids.forEach(get);
  const missing = new Set();
  let total = 0;
  for (const e of expenses) {
    const sh = expenseShares(e, rates);
    if (sh == null) { missing.add(e.currency); continue; }
    const amt = e.amount * rateOf(e.currency, rates);
    get(e.payer).paid += amt;
    for (const [uid, v] of sh) get(uid).owed += v;
    if (e.kind !== 'transfer') total += amt;
  }
  const rows = [...acc.entries()].map(([uid, a]) => ({ uid, paid: a.paid, owed: a.owed, net: a.paid - a.owed }));
  return { rows, total, missing: [...missing] };
}

// 每個人「花了」多少（只算支出、不算還款）：用在個人預算
export function personSpend(expenses, rates) {
  const out = new Map();
  for (const e of expenses) {
    if (e.kind === 'transfer') continue;
    const sh = expenseShares(e, rates);
    if (sh) for (const [uid, v] of sh) out.set(uid, (out.get(uid) || 0) + v);
  }
  return out;
}

// 預算狀態；沒設預算回傳 null
export function budgetStatus(spent, budget) {
  const b = +budget;
  if (!(b > 0)) return null;
  return { budget: b, spent, left: b - spent, over: spent > b + 0.5, pct: spent / b };
}

// 匯率 API 回傳「1 台幣 = 多少外幣」，換成「1 外幣 = 多少台幣」，取 4 位有效數字
export function twdPer(rateFromTWD) {
  const r = +rateFromTWD;
  if (!(r > 0) || !isFinite(r)) return null;
  return +(1 / r).toPrecision(4);
}

// CSV：每格加引號、引號重複一次；開頭加 BOM，Excel 才不會把中文變亂碼
export function toCSV(rows) {
  const cell = v => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
}

// 最少轉帳：最大的債務人先還給最大的債權人，最多 n−1 筆。金額以「元」為單位取整數，差 1 元以內視為結清。
export function settle(rows) {
  const cred = [], debt = [];
  for (const r of rows) {
    const v = Math.round(r.net);
    if (v >= 1) cred.push({ uid: r.uid, v });
    else if (v <= -1) debt.push({ uid: r.uid, v: -v });
  }
  const out = [];
  while (cred.length && debt.length) {
    cred.sort((a, b) => b.v - a.v); debt.sort((a, b) => b.v - a.v);
    const c = cred[0], d = debt[0], x = Math.min(c.v, d.v);
    out.push({ from: d.uid, to: c.uid, amount: x });
    c.v -= x; d.v -= x;
    if (c.v < 1) cred.shift();
    if (d.v < 1) debt.shift();
  }
  return out;
}
