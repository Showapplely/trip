// 環島共筆 — 產生 .ics 行事曆檔（純函式，可以單獨測試）
// 時間一律換成 UTC（台灣沒有日光節約時間，固定 +8），避免不同行事曆對時區的解讀不一致。

// 台灣時間的某天、從午夜起算的分鐘 → Date
export function taipeiTime(isoDate, minutes) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minutes - 8 * 60));
}
const pad = n => String(n).padStart(2, '0');
export function icsDate(dt) {
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}00Z`;
}
// 文字欄位要跳脫反斜線、逗號、分號、換行
export function icsText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
// 每行最多 75 個位元組（UTF-8），超過要折行：換行後加一個空白
export function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = '', bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const lim = out.length ? 74 : 75;
    if (bytes + b > lim) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}
// events: [{ uid, start: Date, end: Date, summary, location, description, lat, lng, url }]
export function buildICS(calName, events, now = new Date()) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//huandao-trip//zh-TW', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsText(calName)];
  for (const e of events) {
    L.push('BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTAMP:' + icsDate(now), 'DTSTART:' + icsDate(e.start), 'DTEND:' + icsDate(e.end), 'SUMMARY:' + icsText(e.summary));
    if (e.location) L.push('LOCATION:' + icsText(e.location));
    if (e.lat != null && e.lng != null) L.push(`GEO:${(+e.lat).toFixed(6)};${(+e.lng).toFixed(6)}`);
    if (e.description) L.push('DESCRIPTION:' + icsText(e.description));
    if (e.url) L.push('URL:' + e.url);
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
