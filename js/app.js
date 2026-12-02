// 環島共筆 — 自架版主程式
import { firebaseConfig } from './firebase-config.js';
// 更新網站時，把這裡和 index.html 的 ?v= 一起改成新的數字，大家的瀏覽器就會抓新版
import { EXP_CATS, SPLIT_MODES, rateOf, expenseShares, balances, settle, personSpend, budgetStatus, twdPer, toCSV } from './split.js?v=20261202e';
import { buildICS, taipeiTime } from './ics.js?v=20261202e';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, GoogleAuthProvider, signOut
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDocs, onSnapshot,
  query, where, orderBy, limit, serverTimestamp, arrayUnion, arrayRemove, writeBatch
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

/* ================= constants ================= */
const CATS = ['景點', '美食', '自然', '交通', '住宿', '購物', '自訂'];
const ICONS = {
  '景點': '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>',
  '美食': '<svg viewBox="0 0 24 24"><path d="M3 12h18a9 9 0 0 1-18 0z"/><path d="M9 3.5c-1 1.5 1 2.5 0 4.5M14 3.5c-1 1.5 1 2.5 0 4.5"/></svg>',
  '自然': '<svg viewBox="0 0 24 24"><path d="M2 19l7-11 4 6 2-3 7 8z"/></svg>',
  '交通': '<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="14" rx="3"/><path d="M6 11h12M9 21l-1.5-2.5M15 21l1.5-2.5"/></svg>',
  '住宿': '<svg viewBox="0 0 24 24"><path d="M3 18V7M3 14h18v4M21 14v-1.5A3.5 3.5 0 0 0 17.5 9H11v5"/><circle cx="7" cy="11" r="1.8"/></svg>',
  '購物': '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/></svg>',
  '自訂': '<svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg>',
  '?': '<svg viewBox="0 0 24 24"><path d="M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .8-1 1.5V14M12 18h.01"/></svg>'
};
const DAY_COLORS = ['#ff6f9f', '#2fbf98', '#4a9cf0', '#f5a623', '#9b7bf2', '#ff8a5c', '#1fb5c7'];
const UNSCHED = '#a59fc0';
const MODES = { car: '開車', scooter: '機車', walk: '步行', transit: '大眾運輸' };
const STAYS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360];
const TAPES = ['#ffd36e', '#a8e6cf', '#ffc2d6', '#bcd8ff', '#d9c8ff'];
const DEFAULT_METHODS = ['現金', '信用卡', 'LINE Pay', '街口支付', 'Apple Pay', '悠遊卡／一卡通', '轉帳', '其他'];
const MAX_RECEIPTS = 5;
const TAIWAN = [[25.297,121.537],[25.22,121.64],[25.15,121.74],[25.13,121.92],[25.01,122.00],[24.86,121.84],[24.75,121.83],[24.60,121.87],[24.45,121.80],[24.30,121.75],[24.20,121.68],[24.00,121.62],[23.70,121.53],[23.48,121.51],[23.30,121.45],[23.10,121.38],[22.98,121.30],[22.77,121.17],[22.60,121.00],[22.35,120.90],[22.25,120.88],[22.10,120.89],[22.00,120.87],[21.90,120.85],[21.93,120.73],[22.03,120.70],[22.25,120.65],[22.37,120.59],[22.46,120.45],[22.60,120.27],[22.70,120.27],[22.90,120.17],[23.00,120.15],[23.14,120.08],[23.28,120.10],[23.38,120.15],[23.45,120.14],[23.70,120.15],[23.79,120.20],[24.06,120.40],[24.27,120.50],[24.40,120.58],[24.50,120.67],[24.70,120.84],[24.83,120.92],[24.93,120.97],[25.05,121.10],[25.13,121.30],[25.17,121.41],[25.28,121.50]];

/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v; // only ever given trusted constants (ICONS, illustrations)
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) { if (c == null || c === false) continue; el.append(c.nodeType ? c : String(c)); }
  return el;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dayColor = d => d >= 1 ? DAY_COLORS[(d - 1) % DAY_COLORS.length] : UNSCHED;
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}
function islandSvg(size = 300, mood = 'happy') {
  // 用台灣輪廓畫一顆會笑的 Q 版小島
  const pts = TAIWAN.map(([la, ln]) => [(ln - 119.85) * 95, (25.45 - la) * 88]);
  const d = 'M' + pts.map(p => p.map(n => n.toFixed(1)).join(' ')).join(' L') + ' Z';
  const mouth = mood === 'happy' ? '<path d="M100 176 q12 12 24 0" fill="none" stroke="#3a3456" stroke-width="4" stroke-linecap="round"/>'
    : '<path d="M102 182 q10 -8 20 0" fill="none" stroke="#3a3456" stroke-width="4" stroke-linecap="round"/>';
  return `<svg viewBox="-20 -30 250 360" width="${size}" aria-hidden="true">
    <ellipse cx="112" cy="318" rx="80" ry="10" fill="#3a3456" opacity=".08"/>
    <g class="bob">
      <path d="${d}" fill="#a8e6cf" stroke="#3a3456" stroke-width="4" stroke-linejoin="round"/>
      <path d="M150 70 l18 -6 M160 98 l16 2" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/>
      <circle cx="96" cy="150" r="7" fill="#3a3456"/><circle cx="130" cy="146" r="7" fill="#3a3456"/>
      <circle cx="98" cy="147" r="2.2" fill="#fff"/><circle cx="132" cy="143" r="2.2" fill="#fff"/>
      <ellipse cx="80" cy="170" rx="10" ry="6" fill="#ff8fb3" opacity=".75"/><ellipse cx="146" cy="166" rx="10" ry="6" fill="#ff8fb3" opacity=".75"/>
      ${mouth}
      <path d="M150 -4 l8 -20 l8 20 z" fill="#ff6f9f" stroke="#3a3456" stroke-width="3" stroke-linejoin="round"/>
      <line x1="158" y1="-4" x2="158" y2="26" stroke="#3a3456" stroke-width="3" stroke-linecap="round"/>
    </g>
    <g fill="#fff" stroke="#3a3456" stroke-width="3"><path d="M-6 40 a14 14 0 0 1 26 -6 a11 11 0 0 1 18 10 h-44 z"/><path d="M180 230 a12 12 0 0 1 22 -5 a9 9 0 0 1 15 8 h-37 z"/></g>
  </svg>`;
}
function fmtT(m) { m = Math.round(m); const d = Math.floor(m / 1440); m %= 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + (d ? '+' + d : ''); }
const fmtDur = m => m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 小時${m % 60 ? ' ' + (m % 60) + ' 分' : ''}`;
const fmtKm = k => k < 10 ? k.toFixed(1) + ' km' : Math.round(k) + ' km';
const toMin = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : 540; };
function haversine(a, b) {
  const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function estimateLeg(a, b, mode) {
  const road = haversine(a, b) * (mode === 'walk' ? 1.25 : 1.35);
  let min;
  if (mode === 'car') min = road / (road < 10 ? 28 : road < 40 ? 45 : 70) * 60 + 5;
  else if (mode === 'scooter') min = road / (road < 10 ? 30 : road < 40 ? 40 : 45) * 60 + 3;
  else if (mode === 'transit') {
    // 大眾運輸：乘車時間＋兩頭走路到車站（約 10 分）＋等車；很近的話直接走路比較快
    const walk = haversine(a, b) * 1.25 / 4.5 * 60;
    const ride = road / (road < 8 ? 18 : road < 50 ? 35 : road < 150 ? 75 : 140) * 60;
    const wait = road < 8 ? 8 : road < 50 ? 12 : 20;
    if (walk <= 20) return { km: haversine(a, b) * 1.25, min: Math.max(5, Math.round(walk / 5) * 5), est: true, walkOnly: true };
    min = ride + 10 + wait;
    return { km: road, min: Math.max(5, Math.round(min / 5) * 5), est: true, parts: { ride: Math.round(ride), walk: 10, wait } };
  }
  else min = road / 4.5 * 60;
  return { km: road, min: Math.max(5, Math.round(min / 5) * 5), est: true };
}

/* ================= firebase ================= */
const configured = !String(firebaseConfig.apiKey || '').startsWith('YOUR');
let auth = null, db = null;
if (configured) {
  const fb = initializeApp(firebaseConfig);
  auth = getAuth(fb); db = getFirestore(fb);
}
let me = null;
let authReady = false;
let subs = [];
const clearSubs = () => { subs.forEach(f => { try { f(); } catch (_) {} }); subs = []; };
const root = $('#app');
function mount(...nodes) { root.textContent = ''; root.append(...nodes); }
function errMsg(e) {
  const c = e && e.code || '';
  if (c.includes('permission-denied')) return '沒有權限，請確認你已加入這個行程。';
  if (c.includes('unavailable')) return '連不上資料庫，請檢查網路。';
  if (c.includes('resource-exhausted')) return '今天的免費額度可能用完了，明天會自動恢復。';
  return '發生錯誤，請稍後再試。';
}
function topbar(extra) {
  return h('header', { class: 'topbar' },
    h('a', { class: 'logo', href: '#/' },
      h('span', { class: 'logo-mark', html: '<svg viewBox="0 0 24 24"><path d="M14.6 2.2c1.2.6 2 1.5 2 2.8-.1 2.4-.9 5-1.7 7.4-.9 2.6-2 5.1-3.6 7.6-.5.8-1.3 1.7-1.9 1.3-.5-.4-.3-1.5-.4-2.3-.3-2.4-1.6-4.3-1.9-6.6-.3-2.3.6-4.5 2-6.4 1.4-1.8 3.4-4.3 5.5-3.8z" fill="#fff"/></svg>' }),
      h('b', {}, '環島共筆')),
    extra || null,
    h('span', { class: 'spacer' }),
    me ? h('span', { class: 'me' }, avatar(me.photoURL, me.displayName), h('span', {}, me.displayName || ''),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => signOut(auth) }, '登出')) : null);
}
function avatar(url, name) {
  if (url && /^https:\/\//.test(url)) return h('img', { class: 'avatar', src: url, alt: name || '', referrerpolicy: 'no-referrer' });
  return h('span', { class: 'avatar', 'aria-hidden': 'true' }, (name || '?').trim().slice(0, 1));
}

/* ================= router ================= */
function route() {
  clearSubs(); stopHeartbeat(); destroyMap();
  if (!configured) return viewSetup();
  const pv = /^#\/view\/([A-Za-z0-9]{16,40})$/.exec(location.hash);
  if (pv) return viewPublic(pv[1]);
  if (!authReady) return mount(h('div', { class: 'boot' }, '載入中…'));
  if (!me) return viewLogin();
  const m = /^#\/trip\/([A-Za-z0-9]{10,40})$/.exec(location.hash);
  if (m) viewTrip(m[1]); else viewHome();
}
window.addEventListener('hashchange', route);
if (configured) onAuthStateChanged(auth, u => { me = u; authReady = true; route(); });
else route();

/* ================= setup & login ================= */
function viewSetup() {
  mount(h('div', { class: 'wrap' }, topbar(), h('section', { class: 'setup' },
    h('h1', {}, '還差一步：設定 Firebase'),
    h('p', { class: 'muted' }, '網站需要你自己的 Firebase 專案來存行程和登入。照 README.md 的步驟做，大約 15 分鐘。'),
    h('ol', {},
      h('li', {}, '到 Firebase 主控台建立專案，新增「網頁應用程式」。'),
      h('li', {}, '啟用 Authentication 的 Google 登入。'),
      h('li', {}, '建立 Firestore 資料庫，把 ', h('code', {}, 'firestore.rules'), ' 的內容貼到「規則」並發布。'),
      h('li', {}, '把設定貼進 ', h('code', {}, 'js/firebase-config.js'), '，重新整理這一頁。'))
  )));
}
async function doLogin(btn) {
  btn.disabled = true;
  const provider = new GoogleAuthProvider();
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    const c = e && e.code || '';
    if (c.includes('popup-blocked') || c.includes('operation-not-supported')) { try { await signInWithRedirect(auth, provider); return; } catch (_) {} }
    if (!c.includes('popup-closed') && !c.includes('cancelled-popup')) toast(c.includes('unauthorized-domain') ? '這個網址還沒加入 Firebase 的授權網域，請看 README 第 6 步' : '登入失敗，請再試一次');
  }
  btn.disabled = false;
}
function viewLogin() {
  const btn = h('button', { class: 'btn primary', type: 'button' }, '用 Google 帳號登入');
  btn.onclick = () => doLogin(btn);
  const invited = /^#\/trip\//.test(location.hash);
  mount(h('div', { class: 'wrap', style: 'display:flex;flex-direction:column;flex:1' }, topbar(),
    h('section', { class: 'hero' },
      h('div', {},
        h('h1', {}, invited ? h('span', {}, '朋友邀你', h('em', {}, '一起排行程'), '！') : h('span', {}, '揪朋友，', h('br'), h('em', {}, '一起排台灣小旅行'))),
        h('p', {}, invited ? '登入 Google 帳號後，就能加入這個行程，跟大家一起在地圖上安排景點。' : '在地圖上搜尋景點、拖拉排順序、看路線和交通時間，所有人改的內容都會即時同步。'),
        btn,
        h('div', { class: 'bubbles' }, ['真實地圖', '多日行程', '路線與時間', '即時共編', '匯出備份'].map(t => h('span', { class: 'bubble' }, t)))),
      h('div', { class: 'hero-art', html: islandSvg(360) }))));
}

/* ================= home ================= */
function viewHome() {
  let trips = [], loaded = false, confirm = null;
  const list = h('div', { class: 'trips' });
  const titleIn = h('input', { class: 'inp', id: 'newTitle', maxlength: 40, placeholder: '例如：花東三日遊', 'aria-label': '新行程名稱' });
  const createBtn = h('button', { class: 'btn primary', type: 'submit' }, '＋ 建立新行程');
  const form = h('form', { class: 'new-trip', onsubmit: async e => {
    e.preventDefault(); createBtn.disabled = true;
    try { const id = await createTrip(titleIn.value.trim() || '我們的台灣小旅行'); location.hash = '#/trip/' + id; }
    catch (err) { toast(errMsg(err)); createBtn.disabled = false; }
  } }, titleIn, createBtn);
  mount(h('div', { class: 'wrap' }, topbar(),
    h('div', { class: 'home-head' }, h('h1', {}, `嗨，${(me.displayName || '旅人').split(' ')[0]}！想去哪裡玩？`), form),
    list));
  function render() {
    list.textContent = '';
    if (!loaded) { list.append(h('p', { class: 'muted' }, '正在讀取你的行程…')); return; }
    if (!trips.length) {
      list.style.display = 'block';
      list.append(h('div', { class: 'empty-home' }, h('div', { html: islandSvg(170, 'calm') }),
        h('h2', {}, '還沒有行程'), h('p', { class: 'muted' }, '在上面輸入名稱建立第一個行程，或打開朋友傳給你的行程連結。')));
      return;
    }
    list.style.display = '';
    trips.forEach((t, i) => {
      const own = t.owner === me.uid;
      const dateTxt = t.startDate ? `${t.startDate.slice(5).replace('-', '/')} 出發` : '日期未定';
      const acts = h('div', { class: 'acts' });
      if (confirm === t.id) {
        acts.append(h('button', { class: 'btn small', type: 'button', onclick: () => { confirm = null; render(); } }, '取消'),
          h('button', { class: 'btn small danger solid', type: 'button', onclick: () => (own ? deleteTrip(t.id, t.publicId) : leaveTrip(t.id)).then(() => toast(own ? '已刪除行程' : '已離開行程')).catch(e => toast(errMsg(e))) }, own ? '確定刪除' : '確定離開'));
      } else acts.append(h('button', { class: 'btn small ghost danger', type: 'button', onclick: () => { confirm = t.id; render(); } }, own ? '刪除' : '離開'));
      list.append(h('article', { class: 'trip-card' },
        h('span', { class: 'tape', style: `background:${TAPES[i % TAPES.length]}` }),
        h('a', { class: 'cover', href: '#/trip/' + t.id, 'aria-label': '開啟 ' + t.title }),
        h('h3', {}, t.title || '未命名行程'),
        h('div', { class: 'meta' }, h('span', { class: 'pill pink' }, `${t.days || 1} 天`), h('span', { class: 'pill' }, dateTxt),
          h('span', { class: 'pill mint' }, own ? '我建立的' : '共編中'), h('span', { class: 'pill' }, `${(t.members || []).length} 人`)),
        acts));
    });
  }
  render();
  subs.push(onSnapshot(query(collection(db, 'trips'), where('members', 'array-contains', me.uid)), snap => {
    trips = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
    loaded = true; render();
  }, e => { loaded = true; render(); toast(errMsg(e)); }));
}
async function createTrip(title) {
  const ref = await addDoc(collection(db, 'trips'), {
    title: title.slice(0, 40), startDate: '', days: 3, startTime: '09:00', dayModes: {},
    owner: me.uid, members: [me.uid], createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  });
  await setDoc(doc(db, 'trips', ref.id, 'members', me.uid), memberInfo());
  return ref.id;
}
const memberInfo = () => ({ name: (me.displayName || '旅人').slice(0, 60), photo: (me.photoURL || '').slice(0, 500), lastSeen: serverTimestamp() });
async function deleteTrip(id, publicId) {
  if (publicId) await deleteDoc(doc(db, 'public', publicId)).catch(() => {});
  for (const sub of ['places', 'receipts', 'expenses', 'history', 'todos', 'votes', 'comments', 'members']) {
    const snap = await getDocs(collection(db, 'trips', id, sub));
    const docs = sub === 'members' ? snap.docs.filter(d => d.id !== me.uid).concat(snap.docs.filter(d => d.id === me.uid)) : snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const b = writeBatch(db); docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit();
    }
  }
  await deleteDoc(doc(db, 'trips', id));
}
async function leaveTrip(id) {
  await deleteDoc(doc(db, 'trips', id, 'members', me.uid)).catch(() => {});
  await updateDoc(doc(db, 'trips', id), { members: arrayRemove(me.uid), updatedAt: serverTimestamp() });
}

/* ================= trip ================= */
let T = null;     // planner state
let map = null;
function destroyMap() {
  if (T && T.subs) T.subs.forEach(f => { try { f(); } catch (_) {} });
  stopHeartbeat();
  if (map) { map.remove(); map = null; }
  T = null;
}
let hbTimer = null, hbVis = null;
function stopHeartbeat() { clearInterval(hbTimer); hbTimer = null; if (hbVis) document.removeEventListener('visibilitychange', hbVis); hbVis = null; }
function startHeartbeat(tripId) {
  const beat = () => { if (document.visibilityState === 'visible') setDoc(doc(db, 'trips', tripId, 'members', me.uid), memberInfo(), { merge: true }).catch(() => {}); };
  beat(); hbTimer = setInterval(beat, 120000);
  hbVis = () => { if (document.visibilityState === 'visible') beat(); };
  document.addEventListener('visibilitychange', hbVis);
}

function viewTrip(id) {
  let shown = null; // 'planner' | 'join' | 'missing'
  mount(h('div', { class: 'wrap' }, topbar(), h('p', { class: 'muted' }, '正在打開行程…')));
  subs.push(onSnapshot(doc(db, 'trips', id), snap => {
    if (!snap.exists()) { if (shown !== 'missing') { shown = 'missing'; destroyMap(); viewMissing(); } return; }
    const data = snap.data();
    const member = (data.members || []).includes(me.uid);
    if (!member) { if (shown !== 'join') { shown = 'join'; destroyMap(); stopHeartbeat(); viewJoin(id, data); } return; }
    if (shown !== 'planner') { shown = 'planner'; buildPlanner(id); }
    T.trip = normTrip(data); T.tripLoaded = true; renderAll();
  }, e => { mount(h('div', { class: 'wrap' }, topbar(), h('div', { class: 'setup' }, h('h1', {}, '打不開這個行程'), h('p', {}, errMsg(e)), h('a', { class: 'btn', href: '#/' }, '回到我的行程')))); }));
}
function viewMissing() {
  mount(h('div', { class: 'wrap' }, topbar(), h('section', { class: 'setup', style: 'text-align:center' },
    h('div', { html: islandSvg(150, 'calm') }), h('h1', {}, '找不到這個行程'),
    h('p', { class: 'muted' }, '它可能已經被建立的人刪除，或連結不完整。'), h('a', { class: 'btn primary', href: '#/' }, '回到我的行程'))));
}
function viewJoin(id, data) {
  const btn = h('button', { class: 'btn primary', type: 'button' }, '加入這個行程');
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      await updateDoc(doc(db, 'trips', id), { members: arrayUnion(me.uid), updatedAt: serverTimestamp() });
      await setDoc(doc(db, 'trips', id, 'members', me.uid), memberInfo());
      toast('加入成功！');
    } catch (e) { toast(errMsg(e)); btn.disabled = false; }
  };
  mount(h('div', { class: 'wrap' }, topbar(), h('section', { class: 'setup', style: 'text-align:center' },
    h('div', { html: islandSvg(150) }),
    h('h1', {}, `「${data.title || '未命名行程'}」`),
    h('p', { class: 'muted' }, `${data.days || 1} 天的行程，目前有 ${(data.members || []).length} 人一起規劃。加入後你也可以新增和修改地點。`),
    h('div', { style: 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap' }, btn, h('a', { class: 'btn', href: '#/' }, '先不要')))));
}
function normTrip(t) {
  const dm = {}, rates = {};
  if (t.dayModes && typeof t.dayModes === 'object') for (const [k, v] of Object.entries(t.dayModes)) if (MODES[v]) dm[k] = v;
  if (t.rates && typeof t.rates === 'object') for (const [k, v] of Object.entries(t.rates)) if (/^[A-Z]{3}$/.test(k) && k !== 'TWD' && +v > 0) rates[k] = +v;
  const methods = Array.isArray(t.methods)
    ? [...new Set(t.methods.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim().slice(0, 20)))].slice(0, 20) : [];
  const cleanList = (arr, max) => [...new Set(arr.filter(s => typeof s === 'string' && s.trim()).map(s => s.trim().slice(0, 20)))].slice(0, max);
  const payMethods = Array.isArray(t.payMethods) && t.payMethods.length ? cleanList(t.payMethods, 30) : null;
  const guests = {};
  if (t.guests && typeof t.guests === 'object') for (const [k, v] of Object.entries(t.guests)) if (/^g_[A-Za-z0-9]{4,30}$/.test(k) && typeof v === 'string' && v.trim()) guests[k] = v.trim().slice(0, 20);
  // 預算：整趟 total、每天 perDay、每個人 people{uid}、每個分類 cats{類別}，都是台幣，沒填就沒有
  const budget = {}, B = t.budget && typeof t.budget === 'object' ? t.budget : {};
  if (+B.total > 0) budget.total = +B.total;
  if (+B.perDay > 0) budget.perDay = +B.perDay;
  for (const k of ['people', 'cats']) if (B[k] && typeof B[k] === 'object') {
    const m = {}; for (const [a, v] of Object.entries(B[k])) if (+v > 0) m[a] = +v;
    if (Object.keys(m).length) budget[k] = m;
  }
  // 每天從哪出發 dayStart{天: 'auto'|'none'|地點id}、每天出發時間 dayTimes{天: 'HH:MM'}、手動交通時間 legMin{抵達的地點id: 分鐘}
  const dayStart = {}, dayTimes = {}, legMin = {};
  if (t.dayStart && typeof t.dayStart === 'object') for (const [k, v] of Object.entries(t.dayStart)) if (/^\d{1,2}$/.test(k) && typeof v === 'string' && v.length <= 40) dayStart[k] = v;
  if (t.dayTimes && typeof t.dayTimes === 'object') for (const [k, v] of Object.entries(t.dayTimes)) if (/^\d{1,2}$/.test(k) && /^\d{2}:\d{2}$/.test(v)) dayTimes[k] = v;
  if (t.legMin && typeof t.legMin === 'object') for (const [k, v] of Object.entries(t.legMin)) if (+v > 0 && +v <= 1440) legMin[k] = Math.round(+v);
  const publicId = typeof t.publicId === 'string' && /^[A-Za-z0-9]{16,40}$/.test(t.publicId) ? t.publicId : '';
  return {
    rates, methods, payMethods, guests, budget, dayStart, dayTimes, legMin, publicId,
    title: typeof t.title === 'string' && t.title.trim() ? t.title : '未命名行程',
    startDate: /^\d{4}-\d{2}-\d{2}$/.test(t.startDate || '') ? t.startDate : '',
    days: Math.min(14, Math.max(1, Math.round(+t.days || 3))),
    startTime: /^\d{2}:\d{2}$/.test(t.startTime || '') ? t.startTime : '09:00',
    dayModes: dm, owner: t.owner, members: Array.isArray(t.members) ? t.members : []
  };
}
function normPlace(p) {
  if (!p || typeof p !== 'object') return null;
  const lat = +p.lat, lng = +p.lng;
  if (!isFinite(lat) || !isFinite(lng)) return null;
  return {
    name: String(p.name || '未命名地點').slice(0, 100), address: String(p.address || '').slice(0, 200),
    cat: CATS.includes(p.cat) ? p.cat : '自訂', lat, lng,
    day: Math.max(0, Math.round(+p.day || 0)), order: isFinite(+p.order) ? +p.order : 0,
    stay: p.stay == null ? 60 : Math.min(720, Math.max(0, Math.round(+p.stay) || 0)),
    note: String(p.note || '').slice(0, 1000), by: typeof p.by === 'string' ? p.by : '', createdAt: +p.createdAt || 0
  };
}
function normExpense(e) {
  if (!e || typeof e !== 'object') return null;
  const amount = +e.amount;
  if (!(amount > 0) || typeof e.payer !== 'string' || !e.payer) return null;
  const parts = {};
  if (e.parts && typeof e.parts === 'object') for (const [k, v] of Object.entries(e.parts)) if (+v > 0) parts[k] = +v;
  if (!Object.keys(parts).length) return null;
  return {
    kind: e.kind === 'transfer' ? 'transfer' : 'expense',
    title: String(e.title || '').slice(0, 60), amount,
    currency: /^[A-Z]{3}$/.test(e.currency || '') ? e.currency : 'TWD',
    payer: e.payer, splitMode: SPLIT_MODES[e.splitMode] ? e.splitMode : 'equal', parts,
    day: Math.max(0, Math.min(14, Math.round(+e.day || 0))), placeId: typeof e.placeId === 'string' ? e.placeId.slice(0, 40) : '',
    cat: EXP_CATS.includes(e.cat) ? e.cat : '其他', note: String(e.note || '').slice(0, 500),
    method: typeof e.method === 'string' ? e.method.slice(0, 20) : '',
    receipts: Array.isArray(e.receipts) ? e.receipts.filter(x => typeof x === 'string' && x).slice(0, MAX_RECEIPTS) : [],
    by: typeof e.by === 'string' ? e.by : '', createdAt: +e.createdAt || 0,
    updatedBy: typeof e.updatedBy === 'string' && e.updatedBy ? e.updatedBy : (typeof e.by === 'string' ? e.by : ''),
    updatedAt: +e.updatedAt || +e.createdAt || 0
  };
}

/* ---------- planner skeleton ---------- */
function buildPlanner(id) {
  T = {
    id, trip: null, tripLoaded: false, places: new Map(), placesLoaded: false, members: new Map(),
    selDay: 'all', selPlace: null, expanded: null, confirmDel: null, preview: null, clickMode: null,
    tab: 'plan', results: [], searching: false, searchErr: '', lastQ: '', addTarget: 0,
    routes: new Map(), routePending: new Set(), fitted: false, subs: [], sch: null,
    view: 'map', expenses: new Map(), expensesLoaded: false, expForm: null, expCat: 'all', expMethod: 'all', confirmExp: null,
    receiptCache: new Map(), receiptLoading: new Set(), settleMethod: {},
    hist: new Map(), recent: null, mergeAsk: null, calDay: null, personOpen: null, fxPreview: null, fxBusy: false, legEdit: null, weather: new Map(),
    todos: new Map(), todosLoaded: false, todoForm: null, votes: new Map(), comments: new Map(), unschedByVotes: false, pubLast: '', pubTimer: null
  };
  const titleIn = h('input', { id: 'tripTitle', class: 'title-input', maxlength: 40, 'aria-label': '行程名稱' });
  titleIn.addEventListener('change', () => { const v = titleIn.value.trim(); if (v && v !== T.trip.title) writeTrip({ title: v }); else titleIn.value = T.trip.title; });
  titleIn.addEventListener('keydown', e => { if (e.key === 'Enter') titleIn.blur(); });
  const shareBtn = h('button', { class: 'btn mint', type: 'button', onclick: shareLink }, '分享連結');
  const searchIn = h('input', { id: 'q', class: 'inp', type: 'search', maxlength: 100, placeholder: '搜尋景點、店名或地址', 'aria-label': '搜尋地點', autocomplete: 'off' });
  const searchForm = h('form', { class: 'search', onsubmit: e => { e.preventDefault(); doSearch(searchIn.value.trim()); } }, searchIn, h('button', { class: 'btn primary', type: 'submit', id: 'searchBtn' }, '搜尋'));
  mount(h('div', { class: 'planner wrap', style: 'max-width:1440px' },
    h('header', { class: 'topbar' },
      h('a', { class: 'btn small ghost', href: '#/', 'aria-label': '回到我的行程' }, '← 我的行程'),
      titleIn, h('div', { class: 'crew', id: 'crew' }), h('span', { class: 'spacer' }), shareBtn,
      h('button', { class: 'btn small ghost', type: 'button', onclick: copyText }, '複製文字行程')),
    h('div', { class: 'board' },
      h('section', { class: 'mapbox', 'aria-label': '地圖' },
        h('div', { id: 'map' }), h('div', { class: 'day-chips', id: 'dayChips' }),
        h('div', { class: 'banner', id: 'banner', hidden: true }), h('div', { class: 'card', id: 'card', hidden: true }),
        h('div', { class: 'cal', id: 'cal', hidden: true }),
        h('div', { class: 'viewtog', role: 'group', 'aria-label': '切換地圖或行事曆' },
          h('button', { id: 'view-map', type: 'button', onclick: () => setView('map') }, '地圖'),
          h('button', { id: 'view-cal', type: 'button', onclick: () => setView('cal') }, '行事曆'))),
      h('aside', { class: 'side' },
        h('div', { class: 'tabs', role: 'tablist' },
          h('button', { id: 'tab-plan', role: 'tab', type: 'button', onclick: () => { T.tab = 'plan'; renderAll(); } }, '行程手帳'),
          h('button', { id: 'tab-find', role: 'tab', type: 'button', onclick: () => { T.tab = 'find'; renderAll(); setTimeout(() => searchIn.focus(), 0); } }, '找地點'),
          h('button', { id: 'tab-split', role: 'tab', type: 'button', onclick: () => { T.tab = 'split'; renderAll(); } }, '分帳'),
          h('button', { id: 'tab-todo', role: 'tab', type: 'button', onclick: () => { T.tab = 'todo'; renderAll(); } }, '清單', h('span', { class: 'tab-n', id: 'todoCount' }))),
        h('div', { class: 'pane', id: 'planPane', role: 'tabpanel' }),
        h('div', { class: 'pane', id: 'splitPane', role: 'tabpanel', hidden: true }),
        h('div', { class: 'pane', id: 'todoPane', role: 'tabpanel', hidden: true }),
        h('div', { class: 'pane', id: 'findPane', role: 'tabpanel', hidden: true },
          searchForm,
          h('div', { class: 'addto' }, h('label', { for: 'addTarget' }, '加入到'), h('select', { id: 'addTarget', onchange: e => { T.addTarget = +e.target.value; } }),
            h('span', { class: 'spacer' }), h('button', { class: 'btn small', type: 'button', onclick: startPick }, '在地圖上點選位置')),
          h('div', { id: 'findBody' }),
          h('p', { class: 'credit' }, '搜尋資料來自 ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, 'OpenStreetMap'), '（Nominatim）。路線來自 ', h('a', { href: 'https://routing.openstreetmap.de/', target: '_blank', rel: 'noopener' }, 'FOSSGIS OSRM'), '。'))))
  ));
  initMap();
  T.subs.push(onSnapshot(collection(db, 'trips', id, 'places'), snap => {
    if (!T) return;
    const m = new Map();
    for (const d of snap.docs) { const p = normPlace(d.data()); if (p) m.set(d.id, p); }
    T.places = m; T.placesLoaded = true;
    if (T.selPlace && !m.has(T.selPlace)) T.selPlace = null;
    renderAll();
    if (!T.fitted && m.size) { T.fitted = true; fitCurrent(); }
  }, e => { if (T) toast(errMsg(e)); }));
  T.subs.push(onSnapshot(collection(db, 'trips', id, 'members'), snap => {
    if (!T) return;
    T.members = new Map(snap.docs.map(d => [d.id, d.data()])); renderCrew(); if (T.sch) preserveFocus(() => { renderPlan(); renderSplit(); renderCal(); });
  }, () => {}));
  T.subs.push(onSnapshot(collection(db, 'trips', id, 'expenses'), snap => {
    if (!T) return;
    const m = new Map();
    for (const d of snap.docs) { const e = normExpense(d.data()); if (e) m.set(d.id, e); }
    T.expenses = m; T.expensesLoaded = true;
    renderAll(true);
  }, e => { if (T) { T.expensesLoaded = true; toast(errMsg(e)); renderAll(true); } }));
  T.subs.push(onSnapshot(collection(db, 'trips', id, 'todos'), snap => {
    if (!T) return;
    const m = new Map();
    for (const d of snap.docs) { const t = normTodo(d.data()); if (t) m.set(d.id, t); }
    T.todos = m; T.todosLoaded = true; renderAll(true);
  }, e => { if (T) { T.todosLoaded = true; toast(errMsg(e)); } }));
  T.subs.push(onSnapshot(collection(db, 'trips', id, 'votes'), snap => {
    if (!T) return;
    T.votes = new Map(snap.docs.map(d => [d.id, Array.isArray(d.data().uids) ? d.data().uids.filter(u => typeof u === 'string') : []]));
    renderAll(true);
  }, () => {}));
  T.subs.push(onSnapshot(collection(db, 'trips', id, 'comments'), snap => {
    if (!T) return;
    const m = new Map();
    for (const d of snap.docs) { const c = d.data(); if (c && typeof c.text === 'string' && typeof c.placeId === 'string') m.set(d.id, { placeId: c.placeId, text: c.text.slice(0, 500), by: String(c.by || ''), createdAt: +c.createdAt || 0 }); }
    T.comments = m; renderAll(true);
  }, () => {}));
  startHeartbeat(id);
}

/* ---------- map ---------- */
function initMap() {
  map = L.map('map', { zoomControl: false, attributionControl: true }).setView([23.75, 120.95], 7);
  L.control.zoom({ position: 'topright', zoomInTitle: '放大', zoomOutTitle: '縮小' }).addTo(map);
  // 內政部國土測繪中心「臺灣通用電子地圖」：免金鑰、中文標示
  L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}', {
    maxZoom: 19, minZoom: 6,
    attribution: '底圖：<a href="https://maps.nlsc.gov.tw/" target="_blank" rel="noopener">內政部國土測繪中心</a>｜搜尋：&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(map);
  T.routeLayer = L.layerGroup().addTo(map);
  T.markerLayer = L.layerGroup().addTo(map);
  map.on('click', onMapClick);
  map.on('zoomend', () => renderMarkers());
}
function pinIcon(color, cat, num, cls) {
  return L.divIcon({
    className: 'pin-wrap',
    html: `<div class="pin ${cls || ''}" style="--c:${color}"><div class="pin-body">${ICONS[cat] || ICONS['自訂']}</div>${num ? `<span class="pin-num">${esc(num)}</span>` : ''}</div>`,
    iconSize: [40, 48], iconAnchor: [20, 46], tooltipAnchor: [14, -28]
  });
}
function renderMarkers() {
  if (!map || !T || !T.sch) return;
  T.markerLayer.clearLayers();
  const showLabels = map.getZoom() >= 12;
  for (const [id, p] of T.places) {
    const pos = T.sch.pos.get(id) || { d: 0, idx: 0 };
    const dim = T.selDay !== 'all' && T.selDay !== pos.d;
    const sel = id === T.selPlace;
    const mk = L.marker([p.lat, p.lng], {
      icon: pinIcon(dayColor(pos.d), p.cat, pos.d ? pos.idx : '', (sel ? 'sel ' : '') + (dim ? 'dim' : '')),
      draggable: true, zIndexOffset: sel ? 1000 : dim ? -500 : 0, keyboard: true, title: p.name, alt: p.name
    });
    mk.on('click', () => selectPlace(id));
    mk.on('dragend', () => { const ll = mk.getLatLng(); updatePlace(id, { lat: ll.lat, lng: ll.lng }); toast(`已移動「${p.name}」`); });
    if ((showLabels && !dim) || sel) mk.bindTooltip(esc(p.name), { permanent: true, direction: 'right', className: 'pin-tip', offset: [0, 0] });
    mk.addTo(T.markerLayer);
  }
  if (T.preview) {
    const p = T.preview;
    L.marker([p.lat, p.lng], { icon: pinIcon('var(--ink)', p.custom ? '?' : p.cat, '', 'preview sel'), zIndexOffset: 2000, interactive: false })
      .bindTooltip(esc(p.name || '新地點'), { permanent: true, direction: 'right', className: 'pin-tip' }).addTo(T.markerLayer);
  }
}
function renderRoutes() {
  if (!map || !T || !T.sch) return;
  T.routeLayer.clearLayers();
  for (const day of T.sch.days) {
    if (day.pts.length < 2) continue;
    const dim = T.selDay !== 'all' && T.selDay !== day.d;
    const r = day.route && !day.route.error ? day.route : null;
    const latlngs = r ? r.geom : day.pts.map(({ p }) => [p.lat, p.lng]);
    const dash = !r || day.mode === 'transit' ? '2 10' : null;
    L.polyline(latlngs, { color: '#ffffff', weight: 9, opacity: dim ? 0.2 : 0.9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(T.routeLayer);
    L.polyline(latlngs, { color: dayColor(day.d), weight: 5, opacity: dim ? 0.2 : 0.95, dashArray: dash, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(T.routeLayer);
  }
}
function fitCurrent() {
  if (!map || !T || !T.sch) return;
  const pts = [];
  for (const [id, p] of T.places) { const d = (T.sch.pos.get(id) || {}).d ?? 0; if (T.selDay === 'all' || T.selDay === d) pts.push([p.lat, p.lng]); }
  if (!pts.length) return map.setView([23.75, 120.95], 7);
  if (pts.length === 1) return map.setView(pts[0], Math.max(map.getZoom(), 14));
  map.fitBounds(pts, { padding: [60, 60], maxZoom: 16 });
}
async function onMapClick(e) {
  if (!T.clickMode) {
    if (T.selPlace || T.preview) { T.selPlace = null; T.preview = null; renderAll(); }
    return;
  }
  const { lat, lng } = e.latlng;
  T.clickMode = null;
  T.preview = { name: '', address: '', cat: '自訂', lat, lng, custom: true, loading: true };
  T.selPlace = null; renderAll();
  try {
    const r = await nominatim(`reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&accept-language=zh-TW`);
    if (T && T.preview && T.preview.lat === lat) {
      T.preview = { ...T.preview, name: r && r.name ? r.name : '', address: r && r.display_name ? shortAddr(r.display_name) : '', loading: false };
      renderCard(); renderMarkers();
    }
  } catch (_) { if (T && T.preview) { T.preview.loading = false; renderCard(); } }
}
function startPick() {
  T.clickMode = { type: 'add' }; T.preview = null; renderAll();
  if (window.innerWidth <= 880) $('#map').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------- external services ---------- */
let lastNomi = 0;
async function nominatim(path) {
  const wait = Math.max(0, lastNomi + 1100 - Date.now()); if (wait) await sleep(wait);
  lastNomi = Date.now();
  const r = await fetch('https://nominatim.openstreetmap.org/' + path, { headers: { 'Accept-Language': 'zh-TW' } });
  if (!r.ok) throw new Error('nominatim ' + r.status);
  return r.json();
}
function shortAddr(s) { return s.split(',').map(x => x.trim()).filter(x => !/^\d{3,6}$/.test(x) && x !== '臺灣' && x !== '台灣').reverse().join('').slice(0, 120); }
function catFromOsm(r) {
  const c = r.category || r.class || '', t = r.type || '';
  if (c === 'amenity' && /restaurant|cafe|fast_food|food_court|bar|pub|ice_cream|marketplace/.test(t)) return '美食';
  if (c === 'tourism' && /hotel|hostel|guest_house|motel|apartment|camp_site/.test(t)) return '住宿';
  if (c === 'railway' || c === 'aeroway' || c === 'public_transport' || (c === 'amenity' && /bus_station|ferry_terminal/.test(t))) return '交通';
  if (c === 'natural' || c === 'waterway' || (c === 'leisure' && /park|nature_reserve|garden|beach_resort/.test(t)) || c === 'boundary') return '自然';
  if (c === 'shop') return '購物';
  return '景點';
}
async function doSearch(q) {
  if (!q) return;
  T.searching = true; T.searchErr = ''; T.lastQ = q; renderFind();
  try {
    // OSM 認不得開頭的郵遞區號和太細的門牌，找不到時逐步放寬（最多 3 次，每次間隔 1 秒以上）
    const base = q.replace(/^\s*\d{3,6}\s*/, '').replace(/\s+/g, ' ').trim() || q;
    const tries = [base];
    const loose = base.replace(/\d+(之\d+)?號.*$/, '').replace(/\d+弄$/, '').replace(/\d+巷$/, '').trim();
    if (loose && loose !== base) tries.push(loose);
    const swapped = (tries[tries.length - 1]).replace(/[台臺]/g, c => c === '台' ? '臺' : '台');
    if (swapped !== tries[tries.length - 1]) tries.push(swapped);
    let res = [];
    for (const t of tries.slice(0, 3)) {
      res = await nominatim(`search?format=jsonv2&q=${encodeURIComponent(t)}&countrycodes=tw&accept-language=zh-TW&limit=10&addressdetails=0`);
      if (!T || (Array.isArray(res) && res.length)) break;
    }
    if (!T) return;
    T.results = (Array.isArray(res) ? res : []).map(r => ({
      name: r.name || r.display_name.split(',')[0], address: shortAddr(r.display_name || ''),
      cat: catFromOsm(r), lat: +r.lat, lng: +r.lon
    })).filter(r => isFinite(r.lat) && isFinite(r.lng));
  } catch (_) { if (T) { T.results = []; T.searchErr = '搜尋服務暫時連不上，請稍後再試，或改用「在地圖上點選位置」。'; } }
  if (!T) return;
  T.searching = false; renderFind();
  if (T.results.length) map.fitBounds(T.results.map(r => [r.lat, r.lng]), { padding: [60, 60], maxZoom: 15 });
}
let lastRoute = 0, routeTimer = null;
function routeKey(mode, items) { return mode + '|' + items.map(({ p }) => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';'); }
function scheduleRoutes() { clearTimeout(routeTimer); routeTimer = setTimeout(fetchRoutes, 700); }
async function fetchRoutes() {
  if (!T) return;
  const tripId = T.id;
  for (const day of T.sch.days) {
    if (day.pts.length < 2 || day.mode === 'transit' || day.pts.length > 25) continue;
    const key = routeKey(day.mode, day.pts);
    const cached = T.routes.get(key);
    if ((cached && !(cached.error && Date.now() - cached.at > 60000)) || T.routePending.has(key)) continue;
    T.routePending.add(key);
    const prof = day.mode === 'walk' ? 'routed-foot' : 'routed-car';
    const coords = day.pts.map(({ p }) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const wait = Math.max(0, lastRoute + 1100 - Date.now()); if (wait) await sleep(wait);
    lastRoute = Date.now();
    let val;
    try {
      const r = await fetch(`https://routing.openstreetmap.de/${prof}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`);
      const j = await r.json();
      if (!r.ok || j.code !== 'Ok' || !j.routes || !j.routes[0]) throw new Error('route');
      const rt = j.routes[0];
      val = { geom: rt.geometry.coordinates.map(([x, y]) => [y, x]), legs: rt.legs.map(l => ({ sec: l.duration, m: l.distance })) };
    } catch (_) { val = { error: true, at: Date.now() }; }
    if (!T || T.id !== tripId) return;
    T.routePending.delete(key); T.routes.set(key, val);
    renderAll(true);
  }
}

/* ---------- schedule ---------- */
const effDay = p => (p.day >= 1 && p.day <= T.trip.days) ? p.day : 0;
function dayList(d) {
  return [...T.places.entries()].filter(([, p]) => effDay(p) === d).sort((a, b) => a[1].order - b[1].order || a[1].createdAt - b[1].createdAt);
}
function dayDate(d) {
  if (!T.trip.startDate) return '';
  const dt = new Date(T.trip.startDate + 'T00:00:00'); if (isNaN(dt)) return '';
  dt.setDate(dt.getDate() + d - 1);
  return `${dt.getMonth() + 1}/${dt.getDate()}（${'日一二三四五六'[dt.getDay()]}）`;
}
// 這天從哪裡出發：設定 'auto'（預設，前一天最後一站如果是住宿就從那裡）、'none'、或某個地點 id
function dayStartOf(d, prevList) {
  const set = T.trip.dayStart[d] || 'auto';
  if (set === 'none') return null;
  if (set !== 'auto') { const p = T.places.get(set); return p ? { id: set, p, auto: false } : null; }
  const last = prevList && prevList[prevList.length - 1];
  return last && last[1].cat === '住宿' ? { id: last[0], p: last[1], auto: true } : null;
}
const dayStartTime = d => T.trip.dayTimes[d] || T.trip.startTime;
function computeSchedule() {
  const days = [], pos = new Map();
  let prevList = null;
  for (let d = 1; d <= T.trip.days; d++) {
    const mode = T.trip.dayModes[d] || 'car';
    const list = dayList(d);
    let start = list.length ? dayStartOf(d, prevList) : null;
    if (start && list.some(([id]) => id === start.id)) start = null; // 住宿本身就排在這天裡，就不另外加起點
    prevList = list;
    const pts = [...(start ? [{ p: start.p }] : []), ...list.map(([, p]) => ({ p }))];
    const route = pts.length >= 2 && mode !== 'transit' ? T.routes.get(routeKey(mode, pts)) : null;
    let t = toMin(dayStartTime(d)), travel = 0, dist = 0;
    const off = start ? 1 : 0;
    const items = list.map(([id, p], i) => {
      let leg = null;
      const from = i > 0 ? list[i - 1][1] : start ? start.p : null;
      if (from) {
        const rl = route && !route.error && route.legs[i - 1 + off];
        if (rl) {
          const factor = mode === 'scooter' ? 1.1 : 1, extra = mode === 'car' ? 5 : mode === 'scooter' ? 2 : 0;
          leg = { km: rl.m / 1000, min: Math.max(5, Math.ceil((rl.sec * factor / 60 + extra) / 5) * 5), est: false };
        } else leg = estimateLeg(from, p, mode);
        const own = T.trip.legMin[id];
        if (own > 0) leg = { ...leg, min: own, auto: leg.min, own: true };
        leg.from = from;
        t += leg.min; travel += leg.min; dist += leg.km;
      }
      const arrive = t; t += p.stay;
      pos.set(id, { d, idx: i + 1, arrive });
      return { id, p, leg, arrive };
    });
    days.push({ d, mode, items, start, pts, depart: toMin(dayStartTime(d)), travel, dist, end: t, route, loading: route == null && pts.length >= 2 && mode !== 'transit' });
  }
  const unsched = dayList(0);
  unsched.forEach(([id], i) => pos.set(id, { d: 0, idx: i + 1 }));
  return { days, unsched, pos };
}
// 單一段路的 Google 地圖導航（大眾運輸用來看班次）
function legUrl(a, b, mode) {
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('origin', `${a.lat.toFixed(6)},${a.lng.toFixed(6)}`);
  u.searchParams.set('destination', `${b.lat.toFixed(6)},${b.lng.toFixed(6)}`);
  u.searchParams.set('travelmode', { car: 'driving', scooter: 'driving', walk: 'walking', transit: 'transit' }[mode]);
  return u.toString();
}
function gmapsUrl(day) {
  const pts = day.pts.map(({ p }) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`);
  const u = new URL('https://www.google.com/maps/dir/');
  u.searchParams.set('api', '1');
  u.searchParams.set('origin', pts[0]);
  u.searchParams.set('destination', pts[pts.length - 1]);
  if (day.mode !== 'transit' && pts.length > 2) u.searchParams.set('waypoints', pts.slice(1, -1).slice(0, 8).join('|'));
  u.searchParams.set('travelmode', { car: 'driving', scooter: 'driving', walk: 'walking', transit: 'transit' }[day.mode]);
  return u.toString();
}

/* ---------- writes ---------- */
const placeRef = pid => doc(db, 'trips', T.id, 'places', pid);
function writePlace(pid, data) {
  T.places.set(pid, data);
  return setDoc(placeRef(pid), data).catch(e => toast(errMsg(e)));
}
function updatePlace(pid, patch) { const cur = T.places.get(pid); if (!cur) return; writePlace(pid, { ...cur, ...patch }); renderAll(); }
function deletePlace(pid) { T.places.delete(pid); if (T.selPlace === pid) T.selPlace = null; deleteDoc(placeRef(pid)).catch(e => toast(errMsg(e))); renderAll(); }
function writeTrip(patch) {
  Object.assign(T.trip, patch);
  updateDoc(doc(db, 'trips', T.id), { ...patch, updatedAt: serverTimestamp() }).catch(e => toast(errMsg(e)));
  renderAll();
}
function addPlace(base, day) {
  day = Math.max(0, Math.min(T.trip.days, day | 0));
  const list = dayList(day);
  const order = list.length ? list[list.length - 1][1].order + 1 : 1;
  const pid = doc(collection(db, 'trips', T.id, 'places')).id;
  const p = normPlace({
    name: base.name || '新地點', address: base.address || '', cat: base.cat || '自訂', lat: base.lat, lng: base.lng,
    day, order, stay: base.cat === '交通' ? 15 : base.cat === '美食' ? 90 : base.cat === '住宿' ? 0 : 60,
    note: '', by: me.uid, createdAt: Date.now()
  });
  writePlace(pid, p);
  toast(`已把「${p.name}」加入${day ? `第 ${day} 天` : '待安排'}`);
  return pid;
}
function reorder(pid, dir) {
  const p = T.places.get(pid); if (!p) return;
  const ids = dayList(effDay(p)).map(([k]) => k);
  const i = ids.indexOf(pid), j = i + dir;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  ids.forEach((k, idx) => { const q = T.places.get(k); if (q.order !== idx + 1) writePlace(k, { ...q, order: idx + 1 }); });
  renderAll();
}
function moveToDay(pid, day) {
  const list = dayList(day).filter(([k]) => k !== pid);
  updatePlace(pid, { day, order: list.length ? list[list.length - 1][1].order + 1 : 1 });
}

/* ---------- 幫我排順序（路線最佳化） ---------- */
// 回傳 n×n 交通分鐘矩陣；OSRM table 失敗或大眾運輸時改用直線估算
async function travelMatrix(pts, mode) {
  const est = () => ({ est: true, min: pts.map(a => pts.map(b => a === b ? 0 : estimateLeg(a, b, mode).min)) });
  if (mode === 'transit' || pts.length > 25) return est();
  const prof = mode === 'walk' ? 'routed-foot' : 'routed-car';
  const coords = pts.map(p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const wait = Math.max(0, lastRoute + 1100 - Date.now()); if (wait) await sleep(wait);
  lastRoute = Date.now();
  try {
    const r = await fetch(`https://routing.openstreetmap.de/${prof}/table/v1/driving/${coords}?annotations=duration`);
    const j = await r.json();
    if (!r.ok || j.code !== 'Ok' || !Array.isArray(j.durations)) throw new Error('table');
    const f = mode === 'scooter' ? 1.1 : 1;
    return { est: false, min: j.durations.map((row, i) => row.map((s, k) => i === k ? 0 : s == null ? 1e6 : s * f / 60)) };
  } catch (_) { return est(); }
}
const pathCost = (M, ord) => ord.reduce((s, v, i) => i ? s + M[ord[i - 1]][v] : 0, 0);
// 開放路徑最短：start/end 為固定的索引或 null（null 表示不限）
function bestOrder(M, start, end) {
  const n = M.length, all = [...Array(n).keys()];
  if (n <= 12) { // Held-Karp 精確解
    const FULL = (1 << n) - 1, dp = new Float64Array((1 << n) * n).fill(Infinity), par = new Int8Array((1 << n) * n).fill(-1);
    for (const j of all) if ((start == null ? j !== end || n === 1 : j === start)) dp[(1 << j) * n + j] = 0;
    for (let mask = 1; mask <= FULL; mask++) for (let j = 0; j < n; j++) {
      const c = dp[mask * n + j]; if (!(mask >> j & 1) || c === Infinity) continue;
      for (let k = 0; k < n; k++) {
        if (mask >> k & 1) continue;
        const nm = mask | (1 << k); if (k === end && nm !== FULL) continue;
        const v = c + M[j][k];
        if (v < dp[nm * n + k]) { dp[nm * n + k] = v; par[nm * n + k] = j; }
      }
    }
    let j = end != null ? end : all.reduce((b, k) => dp[FULL * n + k] < dp[FULL * n + b] ? k : b, 0);
    const ord = []; let mask = FULL;
    while (j >= 0) { ord.push(j); const pj = par[mask * n + j]; mask &= ~(1 << j); j = pj; }
    return ord.reverse();
  }
  // 地點太多：用 2-opt 從目前順序慢慢改良
  let ord = all.slice(), best = pathCost(M, ord), improved = true;
  const lo = start != null ? 1 : 0, hi = end != null ? n - 2 : n - 1;
  while (improved) {
    improved = false;
    for (let i = lo; i < hi; i++) for (let k = i + 1; k <= hi; k++) {
      const cand = ord.slice(0, i).concat(ord.slice(i, k + 1).reverse(), ord.slice(k + 1));
      const c = pathCost(M, cand);
      if (c < best - 0.01) { ord = cand; best = c; improved = true; }
    }
  }
  return ord;
}
async function optimizeDay(d) {
  if (!T || T.optimizing) return;
  const list = dayList(d); if (list.length < 3) return;
  const mode = T.trip.dayModes[d] || 'car', tripId = T.id;
  T.optimizing = d; T.optim = null; renderAll();
  const pts = list.map(([, p]) => p), n = pts.length;
  const M = await travelMatrix(pts, mode);
  if (!T || T.id !== tripId) return;
  T.optimizing = null;
  // 住宿放在第一站／最後一站時，視為固定的出發點／終點
  const start = pts[0].cat === '住宿' ? 0 : null;
  const end = pts[n - 1].cat === '住宿' && n - 1 !== start ? n - 1 : null;
  const ord = bestOrder(M.min, start, end);
  const before = pathCost(M.min, [...Array(n).keys()]), after = pathCost(M.min, ord);
  if (before - after < 1 || ord.every((v, i) => v === i)) {
    toast(`第 ${d} 天目前的順序已經是最順的了 👍`);
    renderAll(); return;
  }
  T.optim = { d, ids: ord.map(i => list[i][0]), was: list.map(([k]) => k).join(','), before, after, est: M.est, fixed: start != null || end != null };
  renderAll();
}
function applyOptim() {
  const o = T.optim; if (!o) return;
  o.ids.forEach((k, idx) => { const q = T.places.get(k); if (q && q.order !== idx + 1) writePlace(k, { ...q, order: idx + 1 }); });
  T.optim = null; toast(`第 ${o.d} 天已改成建議順序`); renderAll();
}
function optimBox(day) {
  if (T.optimizing === day.d) return h('div', { class: 'optim' }, h('p', {}, '正在比較各種順序…'));
  const o = T.optim;
  if (!o || o.d !== day.d) return null;
  if (day.items.map(it => it.id).join(',') !== o.was) { T.optim = null; return null; } // 行程被改過，建議作廢
  const name = k => (T.places.get(k) || {}).name || '?';
  const saved = Math.round(o.before - o.after);
  return h('div', { class: 'optim', role: 'status' },
    h('p', {}, h('b', {}, '✨ 建議順序：'), o.ids.map(name).join(' → ')),
    h('p', { class: 'optim-sum' }, `交通約 ${fmtDur(Math.round(o.after))}（原本 ${fmtDur(Math.round(o.before))}，省 ${fmtDur(saved)}）`,
      o.est ? '・直線估算' : '', o.fixed ? '・住宿固定在頭尾' : ''),
    h('div', { class: 'optim-btns' },
      h('button', { type: 'button', class: 'btn small primary', onclick: applyOptim }, '套用這個順序'),
      h('button', { type: 'button', class: 'btn small', onclick: () => { T.optim = null; renderAll(); } }, '不用了')));
}
function selectPlace(pid) {
  T.selPlace = pid; T.preview = null;
  const p = T.places.get(pid);
  if (p && map && !map.getBounds().pad(-0.15).contains([p.lat, p.lng])) map.panTo([p.lat, p.lng]);
  renderAll();
}
function openInPlan(pid) {
  T.tab = 'plan'; T.expanded = pid; T.selPlace = pid; renderAll();
  const el = document.getElementById('stop-' + pid); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- render ---------- */
function preserveFocus(fn) {
  const a = document.activeElement; let st = null;
  if (a && a.id && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) st = { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd, typing: a.tagName !== 'SELECT' };
  fn();
  if (st) {
    const n = document.getElementById(st.id);
    if (n && n !== a) { if (st.typing) n.value = st.v; n.focus({ preventScroll: true }); try { if (st.typing && st.s != null) n.setSelectionRange(st.s, st.e); } catch (_) {} }
  }
}
function renderAll(fromRoute) {
  if (!T || !T.tripLoaded) return;
  T.sch = computeSchedule();
  preserveFocus(() => {
    const ti = $('#tripTitle'); if (ti && document.activeElement !== ti) ti.value = T.trip.title;
    document.title = T.trip.title + '・環島共筆';
    renderChips(); renderPlan(); renderFind(); renderSplit(); renderCal(); renderTodo(); renderCard(); renderBanner(); renderTabs();
  });
  schedulePublish();
  renderMarkers(); renderRoutes();
  if (!fromRoute) scheduleRoutes();
}
function renderCrew() {
  const el = $('#crew'); if (!el) return; el.textContent = '';
  const now = Date.now();
  const list = [...T.members.entries()];
  list.sort((a, b) => (a[0] === me.uid ? -1 : b[0] === me.uid ? 1 : 0));
  list.slice(0, 6).forEach(([uid, m]) => {
    const seen = m.lastSeen && m.lastSeen.toMillis ? m.lastSeen.toMillis() : 0;
    const online = uid === me.uid || now - seen < 180000;
    const label = (m.name || '旅伴') + (uid === me.uid ? '（你）' : online ? '・在線上' : '');
    el.append(h('span', { class: 'person', title: label }, avatar(m.photo, m.name), online ? h('span', { class: 'on' }) : null));
  });
  el.append(h('span', { class: 'count' }, `${list.length} 人`));
}
const nameOf = uid => uid === me.uid ? '你' : ((T.members.get(uid) || {}).name || '旅伴');
function renderChips() {
  const el = $('#dayChips'); el.textContent = '';
  const mk = (val, label, color, n) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(T.selDay === val), onclick: () => { T.selDay = val; renderAll(); fitCurrent(); } },
    color ? h('span', { class: 'sw', style: `background:${color}` }) : null, label, h('span', { class: 'n' }, n));
  el.append(mk('all', '全部', null, T.places.size));
  for (const d of T.sch.days) el.append(mk(d.d, `第 ${d.d} 天`, dayColor(d.d), d.items.length));
  if (T.sch.unsched.length) el.append(mk(0, '待安排', UNSCHED, T.sch.unsched.length));
}
function modeSelect(d, value) {
  return h('select', { id: 'mode-' + d, 'aria-label': `第 ${d} 天交通方式`, onchange: e => writeTrip({ dayModes: { ...T.trip.dayModes, [d]: e.target.value } }) },
    Object.entries(MODES).map(([k, v]) => h('option', { value: k, selected: k === value }, v)));
}
function renderPlan() {
  const pane = $('#planPane'); if (!pane) return; pane.textContent = '';
  const days = T.trip.days;
  pane.append(h('div', { class: 'settings' },
    h('label', { class: 'field' }, h('span', {}, '出發日'), h('input', { id: 'startDate', type: 'date', value: T.trip.startDate, onchange: e => writeTrip({ startDate: e.target.value }) })),
    h('div', { class: 'field' }, h('span', { id: 'daysLabel' }, '天數'),
      h('div', { class: 'stepper', role: 'group', 'aria-labelledby': 'daysLabel' },
        h('button', { type: 'button', 'aria-label': '少一天', disabled: days <= 1, onclick: () => writeTrip({ days: days - 1 }) }, '−'),
        h('output', {}, `${days} 天`),
        h('button', { type: 'button', 'aria-label': '多一天', disabled: days >= 14, onclick: () => writeTrip({ days: days + 1 }) }, '+'))),
    h('label', { class: 'field' }, h('span', {}, '每天出發'), h('input', { id: 'startTime', type: 'time', value: T.trip.startTime, onchange: e => e.target.value && writeTrip({ startTime: e.target.value }) }))));
  if (!T.placesLoaded) { pane.append(h('div', { class: 'note' }, '正在讀取地點…')); return; }
  if (!T.places.size) {
    pane.append(h('div', { class: 'empty' }, h('div', { html: islandSvg(110, 'calm') }), h('h3', {}, '行程手帳還是空的'),
      h('p', {}, '到「找地點」搜尋想去的地方，或直接在地圖上點選。按右上角「分享連結」邀朋友一起排。'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { T.tab = 'find'; renderAll(); setTimeout(() => $('#q') && $('#q').focus(), 0); } }, '開始找地點')));
  }
  for (const day of T.sch.days) {
    const sel = T.selDay === day.d, date = dayDate(day.d);
    const sec = h('section', { class: 'day' + (sel ? ' sel' : ''), style: `--dc:${dayColor(day.d)}`, 'aria-label': `第 ${day.d} 天`, 'data-drop-day': day.d });
    const sum = h('div', { class: 'day-sum' });
    if (day.items.length) {
      sum.append(h('span', {}, `${day.items.length} 站・交通 ${fmtDur(day.travel)}・${fmtKm(day.dist)}・${fmtT(day.depart)}–${fmtT(day.end)}`));
      if (day.loading) sum.append(h('span', {}, '路線計算中…'));
      if (day.pts.length >= 2) sum.append(h('a', { href: gmapsUrl(day), target: '_blank', rel: 'noopener' }, 'Google 地圖導航 ↗'));
      if (day.items.length >= 3) sum.append(h('button', { type: 'button', class: 'linkish', disabled: !!T.optimizing, onclick: () => optimizeDay(day.d) }, '✨ 幫我排順序'));
    } else sum.append(h('span', {}, '還沒有安排'));
    sec.append(h('div', { class: 'day-head' },
      h('button', { type: 'button', class: 'day-title', title: '在地圖上只看這一天', onclick: () => { T.selDay = sel ? 'all' : day.d; renderAll(); fitCurrent(); } },
        h('span', { class: 'sw' }), `第 ${day.d} 天`, date ? h('small', {}, date) : null),
      modeSelect(day.d, day.mode), sum));
    sec.append(dayStartBox(day));
    const ob = optimBox(day); if (ob) sec.append(ob);
    if (!day.items.length) sec.append(h('div', { class: 'empty-day' }, '從「待安排」或「找地點」把地點排進這一天。'));
    else {
      const ul = h('ul', { class: 'stops' });
      if (day.start) ul.append(h('li', { class: 'start-stop' },
        h('span', { class: 'num start-ic', 'aria-hidden': 'true' }, '🏨'), h('span', { class: 'time' }, fmtT(day.depart)),
        h('span', { class: 'start-name' }, h('b', {}, `從「${day.start.p.name}」出發`), h('small', {}, day.start.auto ? '前一晚的住宿（自動）' : '指定的住宿'))));
      day.items.forEach((it, i) => {
        if (it.leg) ul.append(legRow(day, it));
        ul.append(stopItem(it.id, it.p, day.d, i + 1, day.items.length, it.arrive));
      });
      sec.append(ul);
    }
    pane.append(sec);
  }
  if (T.sch.unsched.length) {
    const sec = h('section', { class: 'day' + (T.selDay === 0 ? ' sel' : ''), style: `--dc:${UNSCHED}`, 'data-drop-day': 0 });
    sec.append(h('div', { class: 'day-head' },
      h('button', { type: 'button', class: 'day-title', onclick: () => { T.selDay = T.selDay === 0 ? 'all' : 0; renderAll(); fitCurrent(); } },
        h('span', { class: 'sw' }), '待安排', h('small', {}, `${T.sch.unsched.length} 個地點`)),
      h('div', { class: 'day-sum' }, '想去、但還沒決定哪天的地方',
        h('button', { type: 'button', class: 'linkish', 'aria-pressed': String(T.unschedByVotes), onclick: () => { T.unschedByVotes = !T.unschedByVotes; renderAll(); } },
          T.unschedByVotes ? '👍 照票數排（按一下改回原本順序）' : '👍 照票數排'))));
    const ul = h('ul', { class: 'stops' });
    const uns = T.unschedByVotes ? [...T.sch.unsched].sort((a, b) => (T.votes.get(b[0]) || []).length - (T.votes.get(a[0]) || []).length) : T.sch.unsched;
    uns.forEach(([pid, p], i) => ul.append(stopItem(pid, p, 0, i + 1, uns.length, null, T.unschedByVotes)));
    sec.append(ul); pane.append(sec);
  }
  pane.append(h('h2', { class: 'section-h' }, '備份與分享'),
    h('div', { class: 'backup' },
      h('button', { class: 'btn small', type: 'button', onclick: copyText }, '複製文字行程'),
      h('button', { class: 'btn small', type: 'button', onclick: exportICS }, '加到行事曆 .ics'),
      h('button', { class: 'btn small', type: 'button', onclick: () => printTrip(T.printCost) }, '列印／存 PDF'),
      h('label', { class: 'print-opt' }, h('input', { id: 'printCost', type: 'checkbox', checked: !!T.printCost, onchange: e => { T.printCost = e.target.checked; } }), '列印時包含花費'),
      publicBox(),
      h('button', { class: 'btn small', type: 'button', onclick: () => download('txt') }, '下載 .txt'),
      h('button', { class: 'btn small', type: 'button', onclick: () => download('json') }, '下載備份 .json'),
      h('label', { class: 'btn small', for: 'importFile' }, '匯入 .json', h('input', { id: 'importFile', type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile }))),
    h('p', { class: 'credit' }, '開車、機車、步行的時間來自 OSRM 路線（開車每段另加 5 分鐘停車）；大眾運輸沒有免費路線服務，標「估算」的是用直線距離推算的。實際請以 Google 地圖為準。'));
}
// 每天「從哪出發」和「幾點出發」
function dayStartBox(day) {
  const d = day.d, set = T.trip.dayStart[d] || 'auto';
  const prev = d > 1 ? dayList(d - 1) : [], last = prev[prev.length - 1];
  const autoLabel = d === 1 ? '自動（第 1 天沒有前一晚）' : last && last[1].cat === '住宿' ? `自動：前一晚的「${last[1].name}」` : '自動（前一天最後一站不是住宿）';
  const lodgings = [...T.places.entries()].filter(([id, p]) => p.cat === '住宿' || id === set)
    .sort((a, b) => (effDay(a[1]) || 99) - (effDay(b[1]) || 99) || a[1].order - b[1].order);
  const setStart = v => { const m = { ...T.trip.dayStart }; if (v === 'auto') delete m[d]; else m[d] = v; writeTrip({ dayStart: m }); };
  const setTime = v => {
    if (!/^\d{2}:\d{2}$/.test(v)) return;
    const m = { ...T.trip.dayTimes }; if (v === T.trip.startTime) delete m[d]; else m[d] = v; writeTrip({ dayTimes: m });
  };
  return h('div', { class: 'day-start' },
    h('label', {}, h('span', {}, '從'),
      h('select', { id: 'start-' + d, 'aria-label': `第 ${d} 天從哪裡出發`, onchange: e => setStart(e.target.value) },
        h('option', { value: 'auto', selected: set === 'auto' }, autoLabel),
        h('option', { value: 'none', selected: set === 'none' }, '不從住宿出發（從第一站開始）'),
        lodgings.length ? h('optgroup', { label: '指定住宿' }, lodgings.map(([id, p]) => h('option', { value: id, selected: set === id }, `${p.name}${effDay(p) ? `（第 ${effDay(p)} 天）` : ''}`))) : null),
      h('span', {}, '出發')),
    h('label', {}, h('span', {}, '出發時間'),
      h('input', { id: 'dtime-' + d, type: 'time', value: dayStartTime(d), 'aria-label': `第 ${d} 天出發時間`, onchange: e => setTime(e.target.value) }),
      T.trip.dayTimes[d] ? h('button', { type: 'button', class: 'linkish', onclick: () => setTime(T.trip.startTime) }, '用預設') : null));
}
// 兩站之間的交通：可以手動改分鐘數；大眾運輸有「看班次」
function setLegMin(pid, v) {
  const m = {};
  for (const [k, x] of Object.entries(T.trip.legMin)) if (T.places.has(k)) m[k] = x; // 順便清掉已刪除地點的設定
  const n = Math.round(+v);
  if (n > 0 && n <= 1440) m[pid] = n; else delete m[pid];
  T.legEdit = null; writeTrip({ legMin: m });
}
function legRow(day, it) {
  const L = it.leg, id = it.id;
  const label = L.walkOnly ? `步行 ${fmtDur(L.min)}・${fmtKm(L.km)}` : `${MODES[day.mode]} ${fmtDur(L.min)}・${fmtKm(L.km)}`;
  if (T.legEdit === id) {
    const inp = h('input', { id: 'leg-' + id, class: 'inp', type: 'number', min: 1, max: 1440, step: 1, value: String(L.min), 'aria-label': '這段要幾分鐘',
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); setLegMin(id, inp.value); } else if (e.key === 'Escape') { T.legEdit = null; renderAll(); } } });
    return h('li', { class: 'leg editing' }, h('span', {}, '這段實際要'), inp, h('span', {}, '分鐘'),
      h('button', { type: 'button', class: 'btn small primary', onclick: () => setLegMin(id, inp.value) }, '存'),
      L.own ? h('button', { type: 'button', class: 'btn small', onclick: () => setLegMin(id, 0) }, `改回自動（${fmtDur(L.auto)}）`) : null,
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => { T.legEdit = null; renderAll(); } }, '取消'));
  }
  return h('li', { class: 'leg' + (L.est && !L.own ? ' est' : '') },
    h('span', {}, label),
    L.own ? h('i', { class: 'own' }, '自訂') : L.est ? h('i', {}, '估算') : null,
    L.parts && !L.own ? h('small', {}, `含走路 ${L.parts.walk}・等車 ${L.parts.wait} 分`) : null,
    day.mode === 'transit' && L.from ? h('a', { class: 'leg-a', href: legUrl(L.from, it.p, 'transit'), target: '_blank', rel: 'noopener' }, '看班次 ↗') : null,
    h('button', { type: 'button', class: 'leg-edit', title: '改這段的交通時間', 'aria-label': '改這段的交通時間',
      onclick: () => { T.legEdit = id; renderAll(); setTimeout(() => { const i = document.getElementById('leg-' + id); if (i) { i.focus(); i.select(); } }, 0); } }, '✎'));
}
function stopItem(pid, p, d, idx, total, arrive, noMove) {
  const open = T.expanded === pid;
  const votes = T.votes.get(pid) || [], nc = commentsOf(pid).length;
  const li = h('li', { class: 'stop' + (T.selPlace === pid ? ' sel' : ''), id: 'stop-' + pid, style: `--dc:${dayColor(d)}`, 'data-drop-pid': pid });
  li.append(h('div', { class: 'stop-row' },
    grip(pid, p.name),
    h('span', { class: 'num', html: ICONS[p.cat] || ICONS['自訂'], title: p.cat }),
    h('span', { class: 'time' }, arrive != null ? fmtT(arrive) : `#${idx}`),
    h('button', { type: 'button', class: 'stop-name', 'aria-expanded': String(open), onclick: () => { T.expanded = open ? null : pid; selectPlace(pid); } },
      h('b', {}, p.name), h('span', {}, [p.cat, d ? `停留 ${fmtDur(p.stay)}` : null, p.note ? '有備註' : null, votes.length ? `👍 ${votes.length}` : null, nc ? `💬 ${nc}` : null].filter(Boolean).join('・'))),
    h('span', { class: 'stop-tools' },
      h('button', { type: 'button', class: 'icon-btn vote' + (votes.includes(me.uid) ? ' on' : ''), 'aria-pressed': String(votes.includes(me.uid)),
        title: votes.length ? '想去：' + votes.map(nameOf).join('、') : '按「想去」', 'aria-label': `想去（${votes.length} 票）`, onclick: () => toggleVote(pid) }, '👍'),
      noMove ? null : h('button', { type: 'button', class: 'icon-btn', 'aria-label': '往前移', disabled: idx === 1, onclick: () => reorder(pid, -1) }, '▲'),
      noMove ? null : h('button', { type: 'button', class: 'icon-btn', 'aria-label': '往後移', disabled: idx === total, onclick: () => reorder(pid, 1) }, '▼'))));
  if (open) {
    li.append(h('div', { class: 'stop-edit' },
      h('label', { class: 'field' }, h('span', {}, '排到'),
        h('select', { id: 'day-' + pid, onchange: e => moveToDay(pid, +e.target.value) },
          h('option', { value: 0, selected: d === 0 }, '待安排'),
          Array.from({ length: T.trip.days }, (_, i) => h('option', { value: i + 1, selected: d === i + 1 }, `第 ${i + 1} 天${dayDate(i + 1) ? ' ' + dayDate(i + 1) : ''}`)))),
      h('label', { class: 'field' }, h('span', {}, '停留時間'),
        h('select', { id: 'stay-' + pid, onchange: e => updatePlace(pid, { stay: +e.target.value }) },
          [...new Set([0, ...STAYS, p.stay])].sort((a, b) => a - b).map(m => h('option', { value: m, selected: m === p.stay }, m ? fmtDur(m) : '不停留')))),
      h('label', { class: 'field full' }, h('span', {}, '類別'),
        h('select', { id: 'cat-' + pid, onchange: e => updatePlace(pid, { cat: e.target.value }) }, CATS.map(c => h('option', { value: c, selected: c === p.cat }, c)))),
      h('label', { class: 'field full' }, h('span', {}, '備註（訂位、門票、必吃…）'),
        h('textarea', { id: 'note-' + pid, maxlength: 1000, value: p.note, onchange: e => { if (e.target.value !== p.note) updatePlace(pid, { note: e.target.value }); } })),
      p.address ? h('div', { class: 'byline' }, p.address) : null,
      h('div', { class: 'acts' },
        h('a', { class: 'btn small', href: `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`, target: '_blank', rel: 'noopener' }, 'Google 地圖 ↗'),
        h('button', { type: 'button', class: 'btn small', onclick: () => { selectPlace(pid); map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15)); } }, '在地圖上看'),
        T.confirmDel === pid
          ? h('button', { type: 'button', class: 'btn small danger solid', onclick: () => { T.confirmDel = null; deletePlace(pid); toast(`已刪除「${p.name}」`); } }, '確定刪除')
          : h('button', { type: 'button', class: 'btn small ghost danger', onclick: () => { T.confirmDel = pid; renderAll(); } }, '刪除')),
      h('div', { class: 'byline' }, `${p.by ? `由 ${nameOf(p.by)} 加入・` : ''}地圖上的圖釘可以直接拖曳調整位置`),
      voteLine(pid), commentBox(pid)));
  }
  return li;
}
function targetOptions(sel) {
  return [h('option', { value: 0, selected: sel === 0 }, '待安排'), ...Array.from({ length: T.trip.days }, (_, i) => h('option', { value: i + 1, selected: sel === i + 1 }, `第 ${i + 1} 天`))];
}
const defaultTarget = () => typeof T.selDay === 'number' ? T.selDay : Math.min(T.addTarget, T.trip.days);
function renderFind() {
  if (!$('#findPane')) return;
  const at = $('#addTarget'); const tv = Math.min(T.addTarget, T.trip.days); at.textContent = ''; at.append(...targetOptions(tv)); at.value = String(tv);
  $('#searchBtn').disabled = T.searching;
  const body = $('#findBody'); body.textContent = '';
  if (T.searching) { body.append(h('p', { class: 'muted' }, `正在找「${T.lastQ}」…`)); return; }
  if (T.searchErr) { body.append(h('div', { class: 'note warn' }, T.searchErr)); return; }
  if (!T.lastQ) {
    body.append(h('div', { class: 'note' }, '輸入景點、店名或地址後按「搜尋」。例如：九份老街、阿妹茶樓、台南市中西區民生路。也可以在地圖上直接點選位置。'));
    return;
  }
  if (!T.results.length) { body.append(h('div', { class: 'note' }, `找不到「${T.lastQ}」。換個關鍵字，加上縣市，或改用「在地圖上點選位置」。`)); return; }
  const names = new Set([...T.places.values()].map(p => p.name));
  const ul = h('ul', { class: 'results' });
  for (const r of T.results) {
    const sel = T.preview && !T.preview.custom && T.preview.lat === r.lat && T.preview.lng === r.lng;
    ul.append(h('li', { class: 'res' + (sel ? ' sel' : '') },
      h('span', { class: 'num', style: '--dc:var(--lilac)', html: ICONS[r.cat] }),
      h('button', { type: 'button', class: 'res-name', onclick: () => preview(r) }, h('b', {}, r.name), h('span', {}, r.address)),
      names.has(r.name) ? h('span', { class: 'pill' }, '已加入') :
        h('button', { type: 'button', class: 'btn small', onclick: () => { const pid = addPlace(r, T.addTarget); T.preview = null; selectPlace(pid); } }, '加入')));
  }
  body.append(ul);
}
function preview(r) { T.selPlace = null; T.preview = { ...r }; map.setView([r.lat, r.lng], Math.max(map.getZoom(), 15)); renderAll(); }
function renderCard() {
  const c = $('#card'); if (!c) return; c.textContent = '';
  const close = h('button', { type: 'button', class: 'x', 'aria-label': '關閉', onclick: () => { T.selPlace = null; T.preview = null; renderAll(); } }, '×');
  if (T.preview) {
    const p = T.preview;
    const nameIn = p.custom ? h('input', { id: 'customName', class: 'inp', maxlength: 100, placeholder: p.loading ? '正在查這裡的地名…' : '幫這個地點取個名字', value: p.name }) : null;
    if (nameIn) nameIn.addEventListener('input', () => { p.name = nameIn.value; });
    const daySel = h('select', { id: 'prevDay', class: 'inp', style: 'width:auto' }, targetOptions(defaultTarget()));
    c.append(close, h('h3', {}, p.custom ? '新增這個位置' : p.name),
      h('div', { class: 'meta' }, p.address || (p.custom ? `北緯 ${p.lat.toFixed(5)}・東經 ${p.lng.toFixed(5)}` : '')),
      nameIn,
      h('div', { class: 'row' }, daySel, h('button', { type: 'button', class: 'btn primary small', onclick: () => {
        const name = (p.custom ? nameIn.value : p.name).trim();
        if (!name) { toast('請先幫地點取個名字'); return; }
        const pid = addPlace({ ...p, name }, +daySel.value); T.preview = null; selectPlace(pid);
      } }, '加入行程')));
    c.hidden = false; return;
  }
  const p = T.selPlace && T.places.get(T.selPlace);
  if (!p) { c.hidden = true; return; }
  const pos = T.sch.pos.get(T.selPlace) || { d: 0, idx: 0 };
  const where = pos.d ? `第 ${pos.d} 天・第 ${pos.idx} 站${pos.arrive != null ? `・${fmtT(pos.arrive)} 抵達` : ''}` : '待安排';
  const pid = T.selPlace;
  c.append(close, h('h3', {}, p.name), h('div', { class: 'meta' }, `${p.cat}・${where}`),
    p.address ? h('div', { class: 'meta' }, p.address) : null,
    p.note ? h('div', { style: 'font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere' }, p.note) : null,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn small primary', onclick: () => openInPlan(pid) }, '編輯'),
      h('a', { class: 'btn small', href: `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`, target: '_blank', rel: 'noopener' }, 'Google 地圖 ↗')),
    p.by ? h('div', { class: 'meta' }, `由 ${nameOf(p.by)} 加入`) : null);
  c.hidden = false;
}
function renderBanner() {
  const b = $('#banner'); if (!b) return; b.textContent = '';
  $('#map').classList.toggle('picking', !!T.clickMode);
  if (!T.clickMode) { b.hidden = true; return; }
  b.append(h('span', {}, '點地圖選擇要新增的位置'), h('button', { type: 'button', class: 'btn small', onclick: () => { T.clickMode = null; renderAll(); } }, '取消'));
  b.hidden = false;
}

/* ---------- tabs & view ---------- */
function renderTabs() {
  for (const k of ['plan', 'find', 'split', 'todo']) {
    const b = $('#tab-' + k), p = $('#' + k + 'Pane'); if (!b || !p) continue;
    b.setAttribute('aria-selected', String(T.tab === k)); p.hidden = T.tab !== k;
  }
  const cal = T.view === 'cal';
  $('#view-map').setAttribute('aria-pressed', String(!cal)); $('#view-cal').setAttribute('aria-pressed', String(cal));
  $('#cal').hidden = !cal; $('#dayChips').hidden = cal;
  if (cal) { $('#card').hidden = true; $('#banner').hidden = true; }
}
function setView(v) {
  T.view = v; if (v === 'cal') { T.clickMode = null; T.preview = null; }
  renderAll(true);
  if (v === 'map' && map) setTimeout(() => map.invalidateSize(), 0);
}

/* ---------- 分帳 ---------- */
const expRef = eid => doc(db, 'trips', T.id, 'expenses', eid);
const fmtNT = n => 'NT$' + Math.round(n).toLocaleString('zh-TW');
const fmtNum = n => (+n).toLocaleString('zh-TW', { maximumFractionDigits: 2 });
const fmtOrig = e => e.currency === 'TWD' ? fmtNT(e.amount) : `${e.currency} ${fmtNum(e.amount)}`;
const CUR_HINTS = ['JPY', 'USD', 'EUR', 'KRW', 'HKD', 'CNY', 'THB', 'SGD', 'MYR', 'VND', 'GBP', 'AUD'];
// 用在結算文字、備份檔：要真名，不要「你」
function realName(uid) {
  if (T.trip.guests[uid]) return T.trip.guests[uid];
  const m = T.members.get(uid);
  if (m && m.name) return m.name;
  if (uid === me.uid) return me.displayName || '我';
  return '已離開的旅伴';
}
const shortName = uid => uid === me.uid ? '你' : realName(uid);
const isGuest = uid => !!T.trip.guests[uid];
const guestIds = () => Object.keys(T.trip.guests);
// 排序：自己 → 登入成員 → 未登入旅伴 → 已離開的人
const personRank = uid => uid === me.uid ? 0 : T.trip.members.includes(uid) ? 1 : isGuest(uid) ? 2 : 3;
// 分帳的人＝登入成員＋未登入旅伴；舊支出裡已離開的人也列出來，差額才對得上
function splitPeople() {
  const set = new Set([...T.trip.members, ...guestIds()]);
  for (const e of T.expenses.values()) { set.add(e.payer); Object.keys(e.parts).forEach(u => set.add(u)); }
  return [...set].sort((a, b) => personRank(a) - personRank(b));
}
function addGuest(name) {
  name = String(name || '').trim().slice(0, 20);
  if (!name) { toast('請輸入旅伴的名字'); return null; }
  if (guestIds().length >= 50) { toast('未登入的旅伴最多 50 位'); return null; }
  const id = 'g_' + doc(collection(db, 'trips', T.id, 'expenses')).id.slice(0, 16).replace(/[^A-Za-z0-9]/g, 'x');
  writeTrip({ guests: { ...T.trip.guests, [id]: name } });
  toast(`已新增旅伴「${name}」`);
  return id;
}
const personUsed = uid => [...T.expenses.values()].filter(e => e.payer === uid || uid in e.parts).length;

/* ---------- 修改歷史 ---------- */
const ACTIONS = { create: '新增', update: '修改', delete: '刪除', paid: '記錄還款', merge: '合併旅伴' };
const fmtWhen = ms => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function splitDesc(e) {
  const ent = Object.entries(e.parts);
  if (e.splitMode === 'equal') return '均分：' + ent.map(([u]) => realName(u)).join('、');
  return SPLIT_MODES[e.splitMode] + '：' + ent.map(([u, v]) => `${realName(u)} ${fmtNum(v)}`).join('、');
}
function expFields(e) {
  const place = e.placeId && T.places.get(e.placeId);
  return {
    '名稱': e.title || '（無）', '金額': fmtOrig(e), '付款人': realName(e.payer), '分法': splitDesc(e),
    '第幾天': e.day ? `第 ${e.day} 天` : '不分天', '景點': place ? place.name : e.placeId ? '（已刪除的景點）' : '（無）',
    '類別': e.cat, '支付方式': methodLabel(e.method), '備註': e.note || '（無）'
  };
}
function diffExp(a, b) {
  const A = expFields(a), B = expFields(b);
  return Object.keys(B).filter(k => A[k] !== B[k]).map(k => ({ f: k, from: String(A[k]).slice(0, 120), to: String(B[k]).slice(0, 120) }));
}
function expSummary(e) {
  return (e.kind === 'transfer' ? `還款 ${realName(e.payer)} → ${realName(Object.keys(e.parts)[0])} ${fmtOrig(e)}` : `${e.title || e.cat} ${fmtOrig(e)}`).slice(0, 120);
}
// 產生一筆歷史；回傳 { ref, data }，由呼叫的人決定直接寫入或放進 batch
function histDoc(eid, action, e, changes = []) {
  const ref = doc(collection(db, 'trips', T.id, 'history'));
  const data = { expenseId: eid, action, title: expSummary(e), by: me.uid, byName: realName(me.uid).slice(0, 60), at: Date.now(), changes: changes.slice(0, 20) };
  const list = T.hist.get(eid); if (Array.isArray(list)) list.push({ id: ref.id, ...data });
  if (Array.isArray(T.recent)) T.recent.unshift({ id: ref.id, ...data });
  return { ref, data };
}
function logHistory(eid, action, e, changes) {
  const { ref, data } = histDoc(eid, action, e, changes);
  setDoc(ref, data).catch(err => toast('修改紀錄沒有存到：' + errMsg(err)));
}
async function loadHistory(eid) {
  if (T.hist.has(eid)) return;
  T.hist.set(eid, 'loading');
  const tripId = T.id;
  try {
    const snap = await getDocs(query(collection(db, 'trips', tripId, 'history'), where('expenseId', '==', eid)));
    if (!T || T.id !== tripId) return;
    T.hist.set(eid, snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.at - b.at));
  } catch (err) { if (!T) return; T.hist.delete(eid); toast(errMsg(err)); }
  renderAll(true);
}
async function loadRecent() {
  T.recent = 'loading'; renderAll(true);
  const tripId = T.id;
  try {
    const snap = await getDocs(query(collection(db, 'trips', tripId, 'history'), orderBy('at', 'desc'), limit(30)));
    if (!T || T.id !== tripId) return;
    T.recent = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (err) { if (!T) return; T.recent = null; toast(errMsg(err)); }
  renderAll(true);
}
function histItem(hh, showTitle) {
  const exists = T.expenses.has(hh.expenseId);
  return h('li', { class: 'hist-' + hh.action },
    h('div', { class: 'hist-head' },
      h('b', {}, ACTIONS[hh.action] || hh.action),
      showTitle ? (exists && hh.action !== 'delete'
        ? h('button', { type: 'button', class: 'linkish', onclick: () => openExpense(hh.expenseId) }, hh.title)
        : h('span', {}, hh.title)) : null,
      h('small', {}, `${hh.by === me.uid ? '你' : hh.byName || '旅伴'}・${fmtWhen(hh.at)}`)),
    (hh.changes || []).length ? h('ul', { class: 'hist-changes' }, hh.changes.map(c =>
      h('li', {}, h('span', { class: 'f' }, c.f + '：'), h('s', {}, c.from), ' → ', h('span', {}, c.to)))) : null);
}
function expTWD(e) { const r = rateOf(e.currency, T.trip.rates); return r == null ? null : e.amount * r; }
function daySpend(d) {
  let s = 0;
  for (const e of T.expenses.values()) if (e.kind === 'expense' && (e.day <= T.trip.days ? e.day : 0) === d) { const v = expTWD(e); if (v != null) s += v; }
  return s;
}
function writeExpense(eid, data) {
  T.expenses.set(eid, data);
  return setDoc(expRef(eid), data).catch(e => toast(errMsg(e)));
}
const receiptRef = rid => doc(db, 'trips', T.id, 'receipts', rid);
function deleteExpense(eid) {
  const e = T.expenses.get(eid);
  T.expenses.delete(eid); T.confirmExp = null;
  deleteDoc(expRef(eid)).catch(err => toast(errMsg(err)));
  if (e) logHistory(eid, 'delete', e, []);
  if (e) e.receipts.forEach(rid => { T.receiptCache.delete(rid); deleteDoc(receiptRef(rid)).catch(() => {}); });
  renderAll(true);
}
// 支付方式：行程自己的完整清單；舊行程還沒編輯過時，用「預設＋之前自訂的」
const methodsOf = () => T.trip.payMethods || [...DEFAULT_METHODS, ...T.trip.methods.filter(m => !DEFAULT_METHODS.includes(m))];
const pickDefault = (...prefs) => { const l = methodsOf(); return prefs.find(p => l.includes(p)) || l[0] || ''; };
const methodLabel = m => m || '未填';

/* ---------- 憑證照片 ---------- */
// 在瀏覽器裡縮圖：長邊最多 1600px、JPG，壓到約 250KB（存成文字約 340K 字元）以內
async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let side = 1600, q = 0.82, out = '';
    for (let n = 0; n < 10; n++) {
      const s = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * s)), hh = Math.max(1, Math.round(img.naturalHeight * s));
      const c = document.createElement('canvas'); c.width = w; c.height = hh;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh); ctx.drawImage(img, 0, 0, w, hh);
      out = c.toDataURL('image/jpeg', q);
      if (out.length <= 340000) return out;
      if (q > 0.6) q -= 0.1; else side = Math.round(side * 0.8);
    }
    return out.length <= 440000 ? out : null;
  } catch (_) { return null; } finally { URL.revokeObjectURL(url); }
}
// 打開某筆支出時才下載它的照片
async function loadReceipts(eid) {
  const e = T.expenses.get(eid);
  if (!e || !e.receipts.length || T.receiptLoading.has(eid) || e.receipts.every(r => T.receiptCache.has(r))) return;
  T.receiptLoading.add(eid);
  const tripId = T.id;
  try {
    const snap = await getDocs(query(collection(db, 'trips', tripId, 'receipts'), where('expenseId', '==', eid)));
    if (!T || T.id !== tripId) return;
    snap.docs.forEach(d => { const v = d.data(); if (typeof v.data === 'string') T.receiptCache.set(d.id, v.data); });
    e.receipts.forEach(r => { if (!T.receiptCache.has(r)) T.receiptCache.set(r, null); }); // null＝找不到
  } catch (err) { if (T) toast(errMsg(err)); }
  if (!T || T.id !== tripId) return;
  T.receiptLoading.delete(eid); renderAll(true);
}
function openViewer(src, i, total) {
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': '憑證照片', onclick: e => { if (e.target === box) close(); } },
    h('img', { src, alt: `憑證 ${i + 1}` }),
    h('div', { class: 'viewer-bar' },
      h('span', {}, `第 ${i + 1} / ${total} 張`),
      h('a', { class: 'btn small', href: src, download: `憑證-${i + 1}.jpg` }, '下載'),
      h('button', { class: 'btn small primary', type: 'button', onclick: close }, '關閉')));
  document.body.append(box);
  document.addEventListener('keydown', onKey); window.addEventListener('hashchange', close);
  box.querySelector('.btn.primary').focus();
}
function receiptThumbs(list, { onRemove } = {}) {
  return h('ul', { class: 'thumbs' }, list.map((r, i) => {
    const src = r.data || T.receiptCache.get(r.id);
    return h('li', {},
      src ? h('button', { type: 'button', class: 'thumb', 'aria-label': `放大第 ${i + 1} 張憑證`, onclick: () => openViewer(src, i, list.length) }, h('img', { src, alt: '' }))
        : h('span', { class: 'thumb empty' }, src === null ? '找不到' : '載入中…'),
      onRemove ? h('button', { type: 'button', class: 'thumb-x', 'aria-label': `移除第 ${i + 1} 張憑證`, onclick: () => onRemove(i) }, '×') : null);
  }));
}

function newDraft() {
  const ppl = [...T.trip.members, ...guestIds()];
  return {
    id: null, title: '', amount: '', currency: 'TWD', payer: me.uid, splitMode: 'equal',
    inc: Object.fromEntries(ppl.map(u => [u, true])), vals: {},
    day: typeof T.selDay === 'number' ? T.selDay : 0, placeId: '', cat: '餐飲', note: '',
    method: pickDefault('現金'), receipts: [], removed: [], busy: false, guestName: ''
  };
}
function draftFrom(eid, e) {
  return {
    id: eid, title: e.title, amount: String(e.amount), currency: e.currency, payer: e.payer, splitMode: e.splitMode,
    inc: Object.fromEntries(Object.keys(e.parts).map(u => [u, true])),
    vals: Object.fromEntries(Object.entries(e.parts).map(([u, v]) => [u, String(v)])),
    day: e.day, placeId: e.placeId, cat: e.cat, note: e.note,
    method: e.method, receipts: e.receipts.map(id => ({ id })), removed: [], busy: false, guestName: ''
  };
}
async function addReceiptFiles(f, files) {
  const room = MAX_RECEIPTS - f.receipts.length;
  const pick = [...files].filter(x => /^image\//.test(x.type) || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(x.name));
  if (!pick.length) { toast('請選擇照片檔'); return; }
  if (pick.length > room) toast(`每筆最多 ${MAX_RECEIPTS} 張，只加入前 ${room} 張`);
  f.busy = true; renderAll(true);
  let bad = 0;
  for (const file of pick.slice(0, room)) {
    const data = await compressImage(file);
    if (!T || T.expForm !== f) return;
    if (data) f.receipts.push({ id: doc(collection(db, 'trips', T.id, 'receipts')).id, data, isNew: true }); else bad++;
  }
  f.busy = false;
  if (bad) toast(`有 ${bad} 張照片讀不出來（可能是 HEIC 格式），請改用 JPG 或截圖再上傳`);
  renderAll(true);
}
function openExpense(eid) {
  const e = eid && T.expenses.get(eid);
  T.expForm = e ? draftFrom(eid, e) : newDraft(); T.tab = 'split'; renderAll(true);
  if (e) { loadReceipts(eid); loadHistory(eid); }
  setTimeout(() => { const f = $('#expForm'); if (f) { f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const t = $('#exp-title'); if (t && !eid) t.focus(); } }, 0);
}
// 草稿 → 要寫入的 parts；不合法時回傳錯誤訊息字串
function draftParts(f) {
  const amt = +f.amount;
  const ppl = Object.keys(f.inc).filter(u => f.inc[u]);
  if (f.splitMode === 'equal') return ppl.length ? Object.fromEntries(ppl.map(u => [u, 1])) : '請至少勾選一個要分的人';
  const parts = {};
  for (const u of ppl) { const v = +f.vals[u]; if (v > 0) parts[u] = Math.round(v * 100) / 100; }
  if (!Object.keys(parts).length) return f.splitMode === 'amount' ? '請填每個人要分的金額' : '請填每個人的份數';
  if (f.splitMode === 'amount') {
    const sum = Object.values(parts).reduce((s, v) => s + v, 0);
    if (Math.abs(sum - amt) > 0.009) return `各人金額加起來是 ${fmtNum(sum)}，跟總額 ${fmtNum(amt)} 不一樣`;
  }
  return parts;
}
async function saveExpense() {
  const f = T.expForm; if (!f || f.busy) return;
  const title = f.title.trim(), amount = Math.round(+f.amount * 100) / 100;
  if (!title) { toast('請填寫這筆花在什麼'); return; }
  if (!(amount > 0) || amount > 1e8) { toast('請填寫正確的金額'); return; }
  if (rateOf(f.currency, T.trip.rates) == null) { toast(`還沒設定 ${f.currency} 的匯率`); return; }
  const parts = draftParts(f);
  if (typeof parts === 'string') { toast(parts); return; }
  const old = f.id && T.expenses.get(f.id);
  const data = normExpense({
    kind: 'expense', title, amount, currency: f.currency, payer: f.payer, splitMode: f.splitMode, parts,
    day: Math.min(f.day, T.trip.days), placeId: T.places.has(f.placeId) ? f.placeId : '', cat: f.cat, note: f.note.trim(),
    method: f.method, receipts: f.receipts.map(r => r.id),
    by: old ? old.by : me.uid, createdAt: old ? old.createdAt : Date.now(),
    updatedBy: me.uid, updatedAt: Date.now()
  });
  const eid = f.id || doc(collection(db, 'trips', T.id, 'expenses')).id;
  // 修改歷史：比對改了哪些欄位（照片另外算）
  const changes = old ? diffExp(old, data) : [];
  const added = f.receipts.filter(r => r.isNew).length;
  if (old && (added || f.removed.length))
    changes.push({ f: '憑證', from: `${old.receipts.length} 張`, to: `${data.receipts.length} 張（${[added ? `新增 ${added}` : '', f.removed.length ? `移除 ${f.removed.length}` : ''].filter(Boolean).join('、')}）` });
  if (old && !changes.length) { T.expForm = null; toast('沒有任何修改'); renderAll(true); return; }
  // 先把新照片傳上去，全部成功才存支出，避免支出指到不存在的照片
  const fresh = f.receipts.filter(r => r.isNew);
  if (fresh.length) {
    f.busy = 'upload'; renderAll(true);
    try {
      await Promise.all(fresh.map(r => setDoc(receiptRef(r.id), { expenseId: eid, data: r.data, by: me.uid, createdAt: Date.now() })));
    } catch (err) {
      if (T && T.expForm === f) { f.busy = false; renderAll(true); }
      toast('照片上傳失敗：' + errMsg(err)); return;
    }
    if (!T) return;
    fresh.forEach(r => { T.receiptCache.set(r.id, r.data); delete r.isNew; });
  }
  writeExpense(eid, data);
  logHistory(eid, old ? 'update' : 'create', data, changes);
  f.removed.forEach(rid => { T.receiptCache.delete(rid); deleteDoc(receiptRef(rid)).catch(() => {}); });
  if (T.expForm === f) T.expForm = null;
  toast(old ? '已更新' : `已記下「${title}」`); renderAll(true);
}
function markPaid(t) {
  const eid = doc(collection(db, 'trips', T.id, 'expenses')).id;
  const method = T.settleMethod[t.from + '>' + t.to] || pickDefault('轉帳');
  const now = Date.now();
  const data = normExpense({
    kind: 'transfer', title: '還款', amount: t.amount, currency: 'TWD', payer: t.from, splitMode: 'amount',
    parts: { [t.to]: t.amount }, day: 0, placeId: '', cat: '其他', note: '', method, receipts: [],
    by: me.uid, createdAt: now, updatedBy: me.uid, updatedAt: now
  });
  writeExpense(eid, data);
  logHistory(eid, 'paid', data, [{ f: '支付方式', from: '', to: methodLabel(method) }]);
  toast(`已記下 ${shortName(t.from)} → ${shortName(t.to)} ${fmtNT(t.amount)}（${method}）`); renderAll(true);
}
function settleText(bal, plan) {
  const lines = [`【${T.trip.title}】分帳結算`, `總花費 ${fmtNT(bal.total)}`, ''];
  for (const r of bal.rows) lines.push(`・${realName(r.uid)}：實付 ${fmtNT(r.paid)}，應付 ${fmtNT(r.owed)}`);
  lines.push('', plan.length ? '要轉帳：' : '大家都結清了！');
  for (const t of plan) lines.push(`${realName(t.from)} → ${realName(t.to)}　${fmtNT(t.amount)}`);
  if (bal.missing.length) lines.push('', `※ ${bal.missing.join('、')} 還沒設定匯率，相關支出沒算進去`);
  return lines.join('\n');
}
function renderSplit() {
  const pane = $('#splitPane'); if (!pane) return; pane.textContent = '';
  if (!T.expensesLoaded) { pane.append(h('div', { class: 'note' }, '正在讀取帳目…')); return; }
  const all = [...T.expenses.entries()];
  const bal = balances(all.map(([, e]) => e), T.trip.rates, splitPeople());
  const plan = settle(bal.rows);
  const spends = all.filter(([, e]) => e.kind === 'expense');

  // 總覽
  const sum = h('section', { class: 'split-sum' },
    h('div', { class: 'split-total' }, h('span', {}, '總花費'), h('b', {}, fmtNT(bal.total)),
      h('small', {}, `${spends.length} 筆・${bal.rows.length} 人${bal.rows.length ? `・平均 ${fmtNT(bal.total / Math.max(1, T.trip.members.length + guestIds().length))}` : ''}`)),
    h('button', { class: 'btn primary', type: 'button', onclick: () => openExpense(null) }, '＋ 記一筆'),
    budgetBar(budgetStatus(bal.total, T.trip.budget.total), '整趟預算'));
  pane.append(sum);
  if (bal.missing.length) pane.append(h('div', { class: 'note warn' }, `${bal.missing.join('、')} 還沒設定匯率，這些支出暫時沒算進去。到下方「匯率」設定。`));
  if (T.expForm) pane.append(expenseForm());

  if (bal.rows.length) {
    pane.append(h('h2', { class: 'section-h' }, '每個人'));
    const spentBy = personSpend(spends.map(([, e]) => e), T.trip.rates), pb = T.trip.budget.people || {};
    pane.append(h('ul', { class: 'bal' }, bal.rows.map(r => {
      const m = T.members.get(r.uid) || {}, net = Math.round(r.net), open = T.personOpen === r.uid;
      const st = budgetStatus(spentBy.get(r.uid) || 0, pb[r.uid]);
      return [h('li', {},
        avatar(m.photo, realName(r.uid)),
        h('button', { type: 'button', class: 'bal-name', 'aria-expanded': String(open), title: '看這個人的明細',
          onclick: () => { T.personOpen = open ? null : r.uid; renderAll(true); } },
          h('b', {}, shortName(r.uid), isGuest(r.uid) ? h('span', { class: 'tag' }, '未登入') : null, h('span', { class: 'caret' }, open ? '▴' : '▾')),
          h('small', {}, `實付 ${fmtNT(r.paid)}・應付 ${fmtNT(r.owed)}`),
          st ? h('small', { class: 'pbudget' + (st.over ? ' over' : '') }, `花費 ${fmtNT(st.spent)} / 預算 ${fmtNT(st.budget)}${st.over ? `・超過 ${fmtNT(-st.left)}` : ''}`) : null),
        h('span', { class: 'bal-net ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : '') }, net > 0 ? `應收 ${fmtNT(net)}` : net < 0 ? `應付 ${fmtNT(-net)}` : '結清')),
        open ? h('li', { class: 'pdetail' }, personDetail(r.uid)) : null];
    })));
  }

  // 結算
  pane.append(h('h2', { class: 'section-h' }, '結算建議'));
  if (!plan.length) pane.append(h('div', { class: 'note' }, spends.length ? '大家都結清了 🎉' : '記下第一筆花費後，這裡會算出誰該轉給誰。'));
  else {
    pane.append(h('ul', { class: 'settle' }, plan.map((t, i) => {
      const k = t.from + '>' + t.to, cur = T.settleMethod[k] || pickDefault('轉帳');
      return h('li', {},
        h('span', { class: 'who' }, h('b', {}, shortName(t.from)), h('span', { class: 'arrow', 'aria-label': '轉給' }, '→'), h('b', {}, shortName(t.to))),
        h('b', { class: 'amt' }, fmtNT(t.amount)),
        h('span', { class: 'settle-act' },
          h('select', { id: 'settle-m-' + i, 'aria-label': '用什麼方式還', onchange: e => { T.settleMethod[k] = e.target.value; } },
            methodsOf().map(m => h('option', { value: m, selected: m === cur }, m))),
          h('button', { class: 'btn small mint', type: 'button', onclick: () => markPaid(t) }, '標記已還')));
    })));
    pane.append(h('p', { class: 'credit' }, `用最少的轉帳次數結清（${plan.length} 筆），金額四捨五入到元。按「標記已還」會記成一筆還款。`));
  }
  if (spends.length) pane.append(h('div', { class: 'backup' },
    h('button', { class: 'btn small', type: 'button', onclick: () => copyToClipboard(settleText(bal, plan), '已複製結算結果，可以貼到 LINE') }, '複製結算結果'),
    h('button', { class: 'btn small', type: 'button', onclick: downloadCSV }, '下載表格 .csv')));

  // 分類統計
  if (spends.length) {
    const byCat = new Map(EXP_CATS.map(c => [c, 0]));
    for (const [, e] of spends) { const v = expTWD(e); if (v != null) byCat.set(e.cat, byCat.get(e.cat) + v); }
    const cb = T.trip.budget.cats || {};
    const max = Math.max(...byCat.values(), ...Object.values(cb), 1);
    pane.append(h('h2', { class: 'section-h' }, '花在哪裡'));
    pane.append(h('ul', { class: 'catbars' }, [...byCat.entries()].filter(([c, v]) => v > 0 || cb[c]).sort((a, b) => b[1] - a[1]).map(([c, v]) => {
      const st = budgetStatus(v, cb[c]);
      return h('li', { class: st && st.over ? 'over' : '' }, h('span', { class: 'cat-l' }, c),
        h('span', { class: 'bar' }, h('i', { style: `width:${(v / max * 100).toFixed(1)}%;background:${catColor(c)}` }),
          st ? h('b', { class: 'bmark', style: `left:${(st.budget / max * 100).toFixed(1)}%`, title: `預算 ${fmtNT(st.budget)}` }) : null),
        h('span', { class: 'cat-v' }, `${fmtNT(v)}・${bal.total ? Math.round(v / bal.total * 100) : 0}%`,
          st ? h('small', {}, st.over ? `超過預算 ${fmtNT(-st.left)}` : `預算剩 ${fmtNT(st.left)}`) : null));
    })));
    // 怎麼付的
    const byM = new Map();
    for (const [, e] of spends) { const v = expTWD(e); if (v != null) byM.set(e.method, (byM.get(e.method) || 0) + v); }
    const mmax = Math.max(...byM.values(), 1);
    pane.append(h('h2', { class: 'section-h' }, '怎麼付的'));
    pane.append(h('ul', { class: 'catbars methods' }, [...byM.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([m, v]) =>
      h('li', {}, h('span', { class: 'cat-l' }, methodLabel(m)), h('span', { class: 'bar' }, h('i', { style: `width:${(v / mmax * 100).toFixed(1)}%;background:${m ? 'var(--sky)' : '#c9c4dd'}` })),
        h('span', { class: 'cat-v' }, `${fmtNT(v)}・${Math.round(v / bal.total * 100)}%`)))));
  }

  // 明細
  pane.append(h('h2', { class: 'section-h' }, '明細'));
  if (spends.length) {
    const chip = (key, v, label) => h('button', { type: 'button', class: 'chip small', 'aria-pressed': String(T[key] === v), onclick: () => { T[key] = v; renderAll(true); } }, label);
    const usedM = [...new Set(spends.map(([, e]) => e.method))];
    const order = methodsOf();
    usedM.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    pane.append(h('div', { class: 'catfilter', role: 'group', 'aria-label': '依類別篩選' }, h('span', { class: 'filter-l' }, '類別'),
      chip('expCat', 'all', '全部'), EXP_CATS.filter(c => spends.some(([, e]) => e.cat === c)).map(c => chip('expCat', c, c))));
    pane.append(h('div', { class: 'catfilter', role: 'group', 'aria-label': '依支付方式篩選' }, h('span', { class: 'filter-l' }, '支付'),
      chip('expMethod', 'all', '全部'), usedM.map(m => chip('expMethod', m, methodLabel(m)))));
  }
  const shown = spends.filter(([, e]) => (T.expCat === 'all' || e.cat === T.expCat) && (T.expMethod === 'all' || e.method === T.expMethod));
  if (!shown.length) pane.append(h('div', { class: 'note' }, spends.length ? '沒有符合篩選條件的支出。' : '還沒有任何支出。'));
  const groups = [];
  for (let d = 1; d <= T.trip.days; d++) groups.push(d);
  groups.push(0);
  for (const d of groups) {
    const items = shown.filter(([, e]) => (e.day <= T.trip.days ? e.day : 0) === d).sort((a, b) => b[1].createdAt - a[1].createdAt);
    if (!items.length) continue;
    const sub = items.reduce((s, [, e]) => s + (expTWD(e) || 0), 0);
    pane.append(h('section', { class: 'day exp-day', style: `--dc:${dayColor(d)}`, 'data-exp-day': d },
      h('div', { class: 'day-head' }, h('span', { class: 'day-title' }, h('span', { class: 'sw' }), d ? `第 ${d} 天` : '不分天', d && dayDate(d) ? h('small', {}, dayDate(d)) : null),
        h('span', { class: 'exp-sub' }, fmtNT(sub))),
      h('ul', { class: 'exps' }, items.map(([eid, e]) => expRow(eid, e)))));
  }

  // 還款紀錄
  const transfers = all.filter(([, e]) => e.kind === 'transfer').sort((a, b) => b[1].createdAt - a[1].createdAt);
  if (transfers.length) {
    pane.append(h('h2', { class: 'section-h' }, '還款紀錄'));
    pane.append(h('ul', { class: 'settle done' }, transfers.map(([eid, e]) => {
      const to = Object.keys(e.parts)[0];
      return h('li', {},
        h('span', { class: 'who' }, h('b', {}, shortName(e.payer)), h('span', { class: 'arrow', 'aria-label': '轉給' }, '→'), h('b', {}, shortName(to))),
        h('b', { class: 'amt' }, fmtOrig(e)),
        h('span', { class: 'pill' }, methodLabel(e.method)),
        T.confirmExp === eid
          ? h('button', { class: 'btn small danger solid', type: 'button', onclick: () => deleteExpense(eid) }, '確定刪除')
          : h('button', { class: 'btn small ghost danger', type: 'button', onclick: () => { T.confirmExp = eid; renderAll(true); } }, '刪除'));
    })));
  }

  pane.append(budgetBox(), peopleBox(), methodsBox(), ratesBox(), recentBox());
}

/* ---------- 預算 ---------- */
function budgetBar(st, label) {
  if (!st) return null;
  return h('div', { class: 'budget' + (st.over ? ' over' : '') },
    h('div', { class: 'budget-l' }, h('span', {}, `${label} ${fmtNT(st.budget)}`),
      h('b', {}, st.over ? `超過 ${fmtNT(-st.left)}` : `還剩 ${fmtNT(st.left)}`)),
    h('span', { class: 'bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(st.pct * 100) },
      h('i', { style: `width:${Math.min(100, st.pct * 100).toFixed(1)}%` })));
}
const dayBudget = d => d ? budgetStatus(daySpend(d), T.trip.budget.perDay) : null;
function setBudget(path, val) {
  const b = JSON.parse(JSON.stringify(T.trip.budget));
  const v = Math.round(+val);
  const [k, sub] = path;
  if (sub == null) { if (v > 0) b[k] = v; else delete b[k]; }
  else {
    const m = b[k] || {};
    if (v > 0) m[sub] = v; else delete m[sub];
    if (Object.keys(m).length) b[k] = m; else delete b[k];
  }
  writeTrip({ budget: b });
}
function budgetBox() {
  const B = T.trip.budget;
  const inp = (id, label, path, cur) => h('label', { class: 'bud' }, h('span', {}, label),
    h('input', { id, class: 'inp', type: 'number', min: 0, step: 100, inputmode: 'numeric', placeholder: '不設定', value: cur ? String(cur) : '',
      'aria-label': label + ' 預算（台幣）', onchange: e => setBudget(path, e.target.value) }));
  const people = [...T.trip.members, ...guestIds()].sort((a, b) => personRank(a) - personRank(b));
  return h('section', { class: 'budgets' },
    h('h2', { class: 'section-h' }, '預算'),
    h('p', { class: 'credit' }, '都用新台幣，沒填的就不顯示。個人預算是跟「他分攤到的花費」比，不算還款。'),
    h('div', { class: 'bud-grid' }, inp('bud-total', '整趟', ['total'], B.total), inp('bud-day', '每天', ['perDay'], B.perDay)),
    h('h3', { class: 'bud-h' }, '每個人'),
    h('div', { class: 'bud-grid' }, people.map(u => inp('bud-p-' + u, shortName(u), ['people', u], (B.people || {})[u]))),
    h('h3', { class: 'bud-h' }, '每個分類'),
    h('div', { class: 'bud-grid' }, EXP_CATS.map(c => inp('bud-c-' + c, c, ['cats', c], (B.cats || {})[c]))));
}

/* ---------- 每個人的明細 ---------- */
function personDetail(uid) {
  const rates = T.trip.rates;
  const all = [...T.expenses.entries()].sort((a, b) => (a[1].day || 99) - (b[1].day || 99) || a[1].createdAt - b[1].createdAt);
  const paid = all.filter(([, e]) => e.kind === 'expense' && e.payer === uid);
  const shared = all.filter(([, e]) => e.kind === 'expense' && uid in e.parts).map(([eid, e]) => {
    const sh = expenseShares(e, rates); return [eid, e, sh ? sh.get(uid) : null];
  });
  const trans = all.filter(([, e]) => e.kind === 'transfer' && (e.payer === uid || uid in e.parts));
  const sum = arr => arr.reduce((s, v) => s + (v || 0), 0);
  const dayTag = e => e.day && e.day <= T.trip.days ? `D${e.day}` : '';
  const row = (eid, e, right, sub) => h('li', {},
    h('button', { type: 'button', class: 'pd-name', onclick: () => openExpense(eid) }, h('span', { class: 'pd-day' }, dayTag(e)), e.title || e.cat, sub ? h('small', {}, sub) : null),
    h('span', { class: 'pd-v' }, right));
  return h('div', { class: 'pd' },
    h('h4', {}, `${shortName(uid)}付的（${paid.length} 筆，共 ${fmtNT(sum(paid.map(([, e]) => expTWD(e))))}）`),
    paid.length ? h('ul', {}, paid.map(([eid, e]) => row(eid, e, fmtOrig(e), `${Object.keys(e.parts).length} 人分`))) : h('p', { class: 'muted' }, '沒有'),
    h('h4', {}, `${shortName(uid)}分到的（${shared.length} 筆，共 ${fmtNT(sum(shared.map(x => x[2])))}）`),
    shared.length ? h('ul', {}, shared.map(([eid, e, v]) => row(eid, e, v == null ? '缺匯率' : fmtNT(v), `${shortName(e.payer)} 付 ${fmtOrig(e)}`))) : h('p', { class: 'muted' }, '沒有'),
    trans.length ? [h('h4', {}, '還款'), h('ul', {}, trans.map(([eid, e]) => {
      const to = Object.keys(e.parts)[0];
      return h('li', {}, h('span', { class: 'pd-name' }, `${shortName(e.payer)} → ${shortName(to)}`, h('small', {}, methodLabel(e.method))), h('span', { class: 'pd-v' }, fmtOrig(e)));
    }))] : null);
}

/* ---------- 匯出表格 ---------- */
function saveFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const fileBase = () => T.trip.title.replace(/[\\/:*?"<>|]/g, '').trim() || '行程';
function csvRows() {
  const ppl = splitPeople().sort((a, b) => personRank(a) - personRank(b));
  const head = ['類型', '第幾天', '日期', '項目', '類別', '金額', '幣別', '匯率', '台幣', '付款人', '分法', '支付方式', '景點', '備註', '憑證張數', '建立者', '最後修改',
    ...ppl.map(u => `${realName(u)} 分攤（台幣）`)];
  const rows = [...T.expenses.values()].sort((a, b) => (a.day || 99) - (b.day || 99) || a.createdAt - b.createdAt).map(e => {
    const r = rateOf(e.currency, T.trip.rates), twd = expTWD(e), sh = e.kind === 'expense' ? expenseShares(e, T.trip.rates) : null;
    const day = e.day && e.day <= T.trip.days ? e.day : 0, place = e.placeId && T.places.get(e.placeId);
    return [e.kind === 'transfer' ? '還款' : '支出', day || '不分天', day ? dayDate(day) : '', e.kind === 'transfer' ? `${realName(e.payer)} → ${realName(Object.keys(e.parts)[0])}` : e.title,
      e.cat, e.amount, e.currency, r ?? '', twd == null ? '' : Math.round(twd * 100) / 100, realName(e.payer), e.kind === 'transfer' ? '' : SPLIT_MODES[e.splitMode],
      e.method, place ? place.name : '', e.note, e.receipts.length, e.by ? realName(e.by) : '', e.updatedAt > 1e12 ? `${realName(e.updatedBy)} ${fmtWhen(e.updatedAt)}` : '',
      ...ppl.map(u => sh && sh.has(u) ? Math.round(sh.get(u) * 100) / 100 : '')];
  });
  return [head, ...rows];
}
function downloadCSV() { saveFile(`${fileBase()}-分帳.csv`, toCSV(csvRows()), 'text/csv;charset=utf-8'); }

/* ---------- 自動匯率（ExchangeRate-API 免金鑰版，每天更新一次；條款要求標示來源） ---------- */
let fxCache = null;
async function getFx() {
  if (fxCache && Date.now() - fxCache.at < 3600000) return fxCache;
  const r = await fetch('https://open.er-api.com/v6/latest/TWD');
  if (!r.ok) throw new Error(r.status === 429 ? '匯率服務暫時限流，20 分鐘後再試' : '抓不到匯率（' + r.status + '）');
  const d = await r.json();
  if (d.result !== 'success' || !d.rates) throw new Error('匯率服務回傳錯誤');
  fxCache = { at: Date.now(), rates: d.rates, updated: d.time_last_update_unix ? d.time_last_update_unix * 1000 : Date.now() };
  return fxCache;
}
async function fetchFxPreview() {
  const codes = Object.keys(T.trip.rates);
  if (!codes.length) { toast('先在下面新增幣別（可以只填代碼，匯率會自動抓）'); return; }
  T.fxBusy = true; renderAll(true);
  try {
    const fx = await getFx(); if (!T) return;
    T.fxPreview = { updated: fx.updated, list: codes.map(c => ({ code: c, cur: T.trip.rates[c], next: twdPer(fx.rates[c]) })) };
  } catch (err) { if (T) toast(err.message || '抓不到匯率'); }
  if (T) { T.fxBusy = false; renderAll(true); }
}
function applyFxPreview() {
  const p = T.fxPreview; if (!p) return;
  const rates = { ...T.trip.rates }; let n = 0;
  for (const x of p.list) if (x.next != null) { rates[x.code] = x.next; n++; }
  T.fxPreview = null; writeTrip({ rates }); toast(`已更新 ${n} 種幣別的匯率`);
}

/* ---------- 收據辨識（在瀏覽器裡跑 Tesseract.js） ---------- */
function dayOfDate(iso) {
  if (!iso || !T.trip.startDate) return 0;
  const d = Math.round((new Date(iso + 'T00:00:00') - new Date(T.trip.startDate + 'T00:00:00')) / 86400000) + 1;
  return d >= 1 && d <= T.trip.days ? d : 0;
}
async function runOCR(f) {
  const r = [...f.receipts].reverse().find(x => x.data || T.receiptCache.get(x.id));
  if (!r) { toast('照片還在載入，請稍等一下'); return; }
  f.ocr = { busy: true, msg: '準備中…' }; renderAll(true);
  const setMsg = (p, msg) => { if (f.ocr) f.ocr.msg = `${msg} ${Math.round(p * 100)}%`; const el = document.getElementById('ocr-msg'); if (el) el.textContent = f.ocr.msg; };
  try {
    const mod = await import('./ocr.js?v=20261202e');
    const res = await mod.recognizeReceipt(r.data || T.receiptCache.get(r.id), setMsg);
    if (!T || T.expForm !== f) return;
    res.day = dayOfDate(res.date);
    const filled = [];
    if (!(+f.amount > 0) && res.total) { f.amount = String(res.total); filled.push('金額'); }
    if (!f.day && res.day) { f.day = res.day; filled.push('第幾天'); }
    f.ocr = { res, filled };
  } catch (err) {
    if (!T || T.expForm !== f) return;
    f.ocr = { error: err && err.message || '辨識失敗' };
  }
  renderAll(true);
}
function ocrBox(f, rerender) {
  const o = f.ocr;
  if (!o) return null;
  if (o.busy) return h('div', { class: 'note ocr' }, h('span', { id: 'ocr-msg' }, o.msg));
  if (o.error) return h('div', { class: 'note warn ocr' }, `辨識失敗：${o.error}`);
  const r = o.res;
  return h('div', { class: 'note ocr' },
    h('div', {}, o.filled.length ? `已自動填入：${o.filled.join('、')}（請確認）` : r.total ? '金額欄已經有填，沒有覆蓋。' : '沒找到總金額，可以從下面選一個：'),
    r.cands.length ? h('div', { class: 'ocr-chips' }, h('span', {}, '辨識到的金額：'), r.cands.map(v =>
      h('button', { type: 'button', class: 'chip small', 'aria-pressed': String(+f.amount === v), onclick: () => { f.amount = String(v); rerender(); } }, v.toLocaleString('zh-TW')))) : h('div', {}, '照片上沒有辨識到金額。'),
    r.date ? h('div', { class: 'ocr-chips' }, h('span', {}, `收據日期 ${r.date.replace(/-/g, '/')}`),
      r.day ? h('button', { type: 'button', class: 'chip small', 'aria-pressed': String(f.day === r.day), onclick: () => { f.day = r.day; rerender(); } }, `設為第 ${r.day} 天`) : h('small', {}, '（不在行程日期內）')) : null,
    r.text ? h('details', {}, h('summary', {}, '看辨識出的文字'), h('pre', {}, r.text.slice(0, 2000))) : null,
    h('button', { type: 'button', class: 'btn small ghost', onclick: () => { f.ocr = null; rerender(); } }, '關閉'));
}

/* ---------- 旅伴（登入成員＋未登入旅伴） ---------- */
async function mergeGuest(gid, uid) {
  const gname = realName(gid), uname = realName(uid);
  const affected = [...T.expenses.entries()].filter(([, e]) => e.payer === gid || gid in e.parts);
  const batches = [writeBatch(db)];
  let n = 0;
  for (const [eid, e] of affected) {
    const parts = { ...e.parts };
    if (gid in parts) {
      const v = parts[gid]; delete parts[gid];
      parts[uid] = e.splitMode === 'equal' ? 1 : Math.round(((parts[uid] || 0) + v) * 100) / 100;
    }
    const ne = { ...e, payer: e.payer === gid ? uid : e.payer, parts, updatedBy: me.uid, updatedAt: Date.now() };
    const hd = histDoc(eid, 'merge', ne, [{ f: '旅伴', from: `${gname}（未登入）`, to: uname }]);
    if (n >= 200) { batches.push(writeBatch(db)); n = 0; }
    batches[batches.length - 1].set(expRef(eid), ne).set(hd.ref, hd.data); n++;
    T.expenses.set(eid, ne);
  }
  const g = { ...T.trip.guests }; delete g[gid];
  batches[batches.length - 1].update(doc(db, 'trips', T.id), { guests: g, updatedAt: serverTimestamp() });
  T.trip.guests = g; T.mergeAsk = null; renderAll(true);
  try { for (const b of batches) await b.commit(); toast(`已把「${gname}」合併到 ${uname}（${affected.length} 筆）`); }
  catch (err) { toast('合併失敗：' + errMsg(err)); }
}
function peopleBox() {
  const members = [...T.trip.members].sort((a, b) => personRank(a) - personRank(b));
  const guests = guestIds();
  const inp = h('input', { id: 'guest-new', class: 'inp', maxlength: 20, placeholder: '沒登入的旅伴名字，例如：阿嬤', 'aria-label': '新旅伴名字' });
  const ask = T.mergeAsk;
  return h('section', { class: 'rates people' },
    h('h2', { class: 'section-h' }, '旅伴'),
    h('p', { class: 'credit' }, '用 Google 登入並加入行程的人會自動列在這裡；沒登入的人可以直接打名字新增，之後他登入了，再把他合併到帳號。'),
    h('ul', {},
      members.map(uid => { const m = T.members.get(uid) || {};
        return h('li', {}, avatar(m.photo, realName(uid)), h('span', { class: 'pname' }, shortName(uid)), h('span', { class: 'tag on' }, '已登入')); }),
      guests.map(gid => {
        const used = personUsed(gid);
        const row = h('li', {}, avatar('', realName(gid)),
          h('input', { id: 'guest-' + gid, class: 'inp pname-in', maxlength: 20, value: T.trip.guests[gid], 'aria-label': '旅伴名字',
            onchange: e => { const v = e.target.value.trim().slice(0, 20); if (!v) { e.target.value = T.trip.guests[gid]; return; } if (v !== T.trip.guests[gid]) writeTrip({ guests: { ...T.trip.guests, [gid]: v } }); } }),
          h('span', { class: 'tag' }, '未登入'),
          members.length ? h('select', { id: 'merge-' + gid, 'aria-label': `把 ${realName(gid)} 合併到帳號`, onchange: e => { T.mergeAsk = e.target.value ? { gid, uid: e.target.value } : null; renderAll(true); } },
            h('option', { value: '' }, '合併到帳號…'), members.map(uid => h('option', { value: uid, selected: ask && ask.gid === gid && ask.uid === uid }, realName(uid)))) : null,
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': '移除 ' + realName(gid), onclick: () => {
            if (used) { toast(`「${realName(gid)}」還有 ${used} 筆帳，請先合併到帳號或改掉那些支出`); return; }
            const g = { ...T.trip.guests }; delete g[gid]; writeTrip({ guests: g });
          } }, '×'));
        const out = [row];
        if (ask && ask.gid === gid) out.push(h('li', { class: 'merge-ask' },
          h('span', {}, `把「${realName(gid)}」的 ${used} 筆帳全部轉給「${realName(ask.uid)}」，然後移除「${realName(gid)}」？`),
          h('button', { type: 'button', class: 'btn small primary', onclick: () => mergeGuest(gid, ask.uid) }, '確定合併'),
          h('button', { type: 'button', class: 'btn small', onclick: () => { T.mergeAsk = null; renderAll(true); } }, '取消')));
        return out;
      })),
    h('form', { class: 'rate-add', onsubmit: e => { e.preventDefault(); const v = inp.value; inp.value = ''; if (!addGuest(v)) inp.value = v; } },
      inp, h('button', { class: 'btn small', type: 'submit' }, '新增旅伴')),
    h('button', { type: 'button', class: 'btn small mint', style: 'align-self:flex-start', onclick: shareLink }, '邀請朋友登入（複製連結）'));
}
function methodsBox() {
  const list = methodsOf();
  const save = arr => writeTrip({ payMethods: arr });
  const inp = h('input', { id: 'method-new', class: 'inp', maxlength: 20, placeholder: '例如：阿傑的玉山卡', 'aria-label': '新的支付方式' });
  return h('section', { class: 'rates' },
    h('h2', { class: 'section-h' }, '支付方式'),
    h('p', { class: 'credit' }, '可以改名、調順序、刪除或新增。改名或刪除不會影響已經記好的支出，它們會保留原本的名稱。'),
    h('ul', { class: 'pm-list' }, list.map((m, i) => h('li', {},
      h('input', { id: 'pm-' + i, class: 'inp', maxlength: 20, value: m, 'aria-label': `第 ${i + 1} 個支付方式`, onchange: e => {
        const v = e.target.value.trim().slice(0, 20);
        if (!v) { e.target.value = m; return; }
        if (v !== m && list.includes(v)) { toast('已經有這個支付方式了'); e.target.value = m; return; }
        if (v !== m) { const arr = [...list]; arr[i] = v; save(arr); }
      } }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `把 ${m} 往上移`, disabled: i === 0, onclick: () => { const arr = [...list]; [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; save(arr); } }, '▲'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `把 ${m} 往下移`, disabled: i === list.length - 1, onclick: () => { const arr = [...list]; [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; save(arr); } }, '▼'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '刪除 ' + m, onclick: () => {
        if (list.length <= 1) { toast('至少要留一個支付方式'); return; }
        save(list.filter((_, k) => k !== i)); toast(`已刪除「${m}」，用過它的支出會保留原本的名稱`);
      } }, '×')))),
    h('form', { class: 'rate-add', onsubmit: e => {
      e.preventDefault();
      const m = inp.value.trim().slice(0, 20);
      if (!m) return;
      if (list.includes(m)) { toast('已經有這個支付方式了'); return; }
      if (list.length >= 30) { toast('支付方式最多 30 個'); return; }
      inp.value = '';
      save([...list, m]); toast(`已新增「${m}」`);
    } }, inp, h('button', { class: 'btn small', type: 'submit' }, '新增')));
}
function recentBox() {
  const r = T.recent;
  return h('section', { class: 'rates' },
    h('h2', { class: 'section-h' }, '最近的修改'),
    r == null ? h('button', { type: 'button', class: 'btn small', style: 'align-self:flex-start', onclick: loadRecent }, '載入最近 30 筆修改紀錄')
      : r === 'loading' ? h('p', { class: 'muted' }, '讀取中…')
      : !r.length ? h('div', { class: 'note' }, '還沒有修改紀錄（這個功能加入之前的修改不會留下紀錄）。')
      : h('ul', { class: 'hist' }, r.map(x => histItem(x, true))),
    Array.isArray(r) ? h('button', { type: 'button', class: 'btn small ghost', style: 'align-self:flex-start', onclick: loadRecent }, '重新整理') : null);
}
function catColor(c) { return ['#ff8a5c', '#4a9cf0', '#9b7bf2', '#2fbf98', '#ff6f9f', '#a59fc0'][EXP_CATS.indexOf(c)] || '#a59fc0'; }
function expRow(eid, e) {
  const twd = expTWD(e), n = Object.keys(e.parts).length;
  const place = e.placeId && T.places.get(e.placeId);
  return h('li', { class: 'exp', 'data-drop-eid': e.kind === 'expense' ? eid : null },
    e.kind === 'expense' ? grip(eid, e.title || e.cat, 'exp') : null,
    h('span', { class: 'exp-cat', style: `background:${catColor(e.cat)}` }, e.cat.slice(0, 1)),
    h('button', { type: 'button', class: 'exp-name', onclick: () => openExpense(eid) },
      h('b', {}, e.title || e.cat),
      h('span', {}, [`${shortName(e.payer)} 付`, e.method || null, e.splitMode === 'equal' ? `${n} 人均分` : `${n} 人${SPLIT_MODES[e.splitMode]}`,
        e.receipts.length ? `📎 ${e.receipts.length}` : null, place ? '📍' + place.name : null].filter(Boolean).join('・')),
      h('small', { class: 'exp-by' }, e.updatedBy && e.updatedAt > 1e12 ? `${shortName(e.updatedBy)}・${fmtWhen(e.updatedAt)} ${e.updatedAt > e.createdAt + 1000 ? '修改' : '新增'}` : e.by ? `${shortName(e.by)} 新增` : '')),
    h('span', { class: 'exp-amt' }, h('b', {}, fmtOrig(e)), e.currency !== 'TWD' ? h('small', {}, twd == null ? '缺匯率' : '≈ ' + fmtNT(twd)) : null));
}
function expenseForm() {
  const f = T.expForm, editing = !!f.id;
  const people = [...new Set([...T.trip.members, ...guestIds(), f.payer, ...Object.keys(f.inc)])].sort((a, b) => personRank(a) - personRank(b));
  const hist = editing ? T.hist.get(f.id) : null;
  const guestIn = h('input', { id: 'exp-guest', class: 'inp', maxlength: 20, placeholder: '沒登入的旅伴名字', 'aria-label': '新增沒登入的旅伴', value: f.guestName,
    oninput: e => { f.guestName = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); addGuestInForm(); } } });
  function addGuestInForm() {
    const id = addGuest(f.guestName); if (!id) return;
    f.guestName = ''; f.inc[id] = true; if (f.splitMode === 'shares') f.vals[id] = '1';
    guestIn.value = ''; rerender();
  }
  // 等焦點移到下一個欄位後再重畫，preserveFocus 才能把焦點放回同一個欄位
  const rerender = () => setTimeout(() => { if (T && T.expForm === f) renderAll(true); }, 0);
  const curs = ['TWD', ...Object.keys(T.trip.rates)];
  if (!curs.includes(f.currency)) curs.push(f.currency);
  const placesOfDay = [...T.places.entries()].filter(([, p]) => !f.day || effDay(p) === f.day)
    .sort((a, b) => effDay(a[1]) - effDay(b[1]) || a[1].order - b[1].order);
  if (f.placeId && !placesOfDay.some(([k]) => k === f.placeId)) f.placeId = '';

  // 每個人分到多少（預覽）
  const amt = +f.amount || 0, rate = rateOf(f.currency, T.trip.rates);
  const parts = draftParts(f);
  const preview = typeof parts === 'object' && amt > 0 && rate != null ? expenseShares({ amount: amt, currency: f.currency, parts }, T.trip.rates) : null;

  const partRows = people.map(u => {
    const on = !!f.inc[u];
    const box = h('input', { type: 'checkbox', id: 'inc-' + u, checked: on, onchange: e => {
      f.inc[u] = e.target.checked;
      if (f.splitMode === 'shares' && f.inc[u] && !(+f.vals[u] > 0)) f.vals[u] = '1';
      rerender();
    } });
    const val = f.splitMode === 'equal' ? null : h('input', {
      id: 'val-' + u, class: 'inp', type: 'number', min: 0, step: f.splitMode === 'amount' ? '0.01' : '0.5', inputmode: 'decimal',
      disabled: !on, value: f.vals[u] ?? '', placeholder: f.splitMode === 'amount' ? '金額' : '份數',
      'aria-label': `${shortName(u)} 的${f.splitMode === 'amount' ? '金額' : '份數'}`, oninput: e => { f.vals[u] = e.target.value; },
      onchange: rerender
    });
    const sh = preview && preview.get(u);
    return h('li', { class: on ? '' : 'off' },
      h('label', { for: 'inc-' + u }, box, h('span', {}, shortName(u)), isGuest(u) ? h('span', { class: 'tag' }, '未登入') : null), val,
      h('span', { class: 'share' }, sh != null ? fmtNT(sh) : ''));
  });
  let warn = null;
  if (typeof parts === 'string' && (amt > 0 || f.splitMode !== 'amount')) warn = parts;
  if (rate == null) warn = `還沒設定 ${f.currency} 的匯率，到下方「匯率」新增。`;

  const field = (label, el, cls) => h('label', { class: 'field' + (cls ? ' ' + cls : '') }, h('span', {}, label), el);
  return h('form', { class: 'exp-form', id: 'expForm', onsubmit: e => { e.preventDefault(); saveExpense(); } },
    h('h3', {}, editing ? '編輯支出' : '記一筆支出'),
    h('div', { class: 'grid' },
      field('花在什麼', h('input', { id: 'exp-title', maxlength: 60, placeholder: '例如：晚餐 阿美熱炒', value: f.title, oninput: e => { f.title = e.target.value; } }), 'full'),
      field('金額', h('input', { id: 'exp-amount', type: 'number', min: 0, step: '0.01', inputmode: 'decimal', value: f.amount, oninput: e => { f.amount = e.target.value; }, onchange: rerender })),
      field('幣別', h('select', { id: 'exp-cur', onchange: e => { f.currency = e.target.value; rerender(); } }, curs.map(c => h('option', { value: c, selected: c === f.currency }, c === 'TWD' ? 'TWD 新台幣' : c)))),
      field('誰付的', h('select', { id: 'exp-payer', onchange: e => { f.payer = e.target.value; rerender(); } }, people.map(u => h('option', { value: u, selected: u === f.payer }, shortName(u))))),
      field('類別', h('select', { id: 'exp-cat', onchange: e => { f.cat = e.target.value; } }, EXP_CATS.map(c => h('option', { value: c, selected: c === f.cat }, c)))),
      field('支付方式', h('select', { id: 'exp-method', onchange: e => { f.method = e.target.value; } },
        f.method === '' ? h('option', { value: '', selected: true }, '（未填）') : null,
        [...new Set([...methodsOf(), ...(f.method ? [f.method] : [])])].map(m => h('option', { value: m, selected: m === f.method }, m))), 'full'),
      field('第幾天', h('select', { id: 'exp-day', onchange: e => { f.day = +e.target.value; rerender(); } },
        h('option', { value: 0, selected: f.day === 0 }, '不分天'),
        Array.from({ length: T.trip.days }, (_, i) => h('option', { value: i + 1, selected: f.day === i + 1 }, `第 ${i + 1} 天${dayDate(i + 1) ? ' ' + dayDate(i + 1) : ''}`)))),
      field('景點', h('select', { id: 'exp-place', onchange: e => { f.placeId = e.target.value; } },
        h('option', { value: '' }, placesOfDay.length ? '（不指定）' : '（這天還沒有景點）'),
        placesOfDay.map(([k, p]) => h('option', { value: k, selected: k === f.placeId }, (f.day ? '' : (effDay(p) ? `D${effDay(p)} ` : '')) + p.name))))),
    h('div', { class: 'field' }, h('span', {}, '怎麼分'),
      h('div', { class: 'seg', role: 'group' }, Object.entries(SPLIT_MODES).map(([k, v]) =>
        h('button', { type: 'button', 'aria-pressed': String(f.splitMode === k), onclick: () => {
          if (f.splitMode === k) return;
          f.splitMode = k;
          // 換分法時重設每人的數字：份數預設 1；金額預設先均分好，再讓人微調
          const inc = people.filter(u => f.inc[u]);
          f.vals = {};
          if (k === 'shares') inc.forEach(u => { f.vals[u] = '1'; });
          if (k === 'amount' && +f.amount > 0 && inc.length) {
            const each = Math.floor(+f.amount * 100 / inc.length) / 100;
            inc.forEach((u, i) => { f.vals[u] = String(i === 0 ? Math.round((+f.amount - each * (inc.length - 1)) * 100) / 100 : each); });
          }
          rerender();
        } }, v)))),
    h('ul', { class: 'parts' }, partRows),
    h('div', { class: 'rate-add' }, guestIn, h('button', { type: 'button', class: 'btn small', onclick: addGuestInForm }, '＋ 加旅伴')),
    warn ? h('div', { class: 'note warn' }, warn) : null,
    field('備註', h('textarea', { id: 'exp-note', maxlength: 500, value: f.note, oninput: e => { f.note = e.target.value; } })),
    h('div', { class: 'field' }, h('span', {}, `憑證照片（最多 ${MAX_RECEIPTS} 張）`),
      f.receipts.length ? receiptThumbs(f.receipts, { onRemove: i => {
        const [r] = f.receipts.splice(i, 1);
        if (r && !r.isNew) f.removed.push(r.id);
        rerender();
      } }) : null,
      f.receipts.length < MAX_RECEIPTS ? h('label', { class: 'btn small upload' + (f.busy ? ' disabled' : ''), for: 'exp-files' },
        f.busy === true ? '照片壓縮中…' : '📷 加憑證',
        h('input', { id: 'exp-files', type: 'file', accept: 'image/*', multiple: true, hidden: true, disabled: !!f.busy,
          onchange: e => { const files = e.target.files; if (files && files.length) addReceiptFiles(f, files); e.target.value = ''; } })) : null,
      f.receipts.length ? h('button', { type: 'button', class: 'btn small', disabled: !!(f.ocr && f.ocr.busy) || !!f.busy, onclick: () => runOCR(f) },
        f.ocr && f.ocr.busy ? '辨識中…' : '🔍 辨識金額') : null,
      f.removed.length || f.receipts.some(r => r.isNew) ? h('small', { class: 'muted' }, '照片的新增、移除要按「儲存」後才生效') : null,
      ocrBox(f, rerender)),
    h('div', { class: 'acts' },
      h('button', { class: 'btn primary', type: 'submit', disabled: !!f.busy }, f.busy === 'upload' ? '上傳中…' : editing ? '儲存' : '記下來'),
      h('button', { class: 'btn', type: 'button', onclick: () => { T.expForm = null; T.confirmExp = null; rerender(); } }, '取消'),
      h('span', { class: 'spacer' }),
      editing ? (T.confirmExp === f.id
        ? h('button', { class: 'btn small danger solid', type: 'button', onclick: () => { const id = f.id; T.expForm = null; deleteExpense(id); toast('已刪除'); } }, '確定刪除')
        : h('button', { class: 'btn small ghost danger', type: 'button', onclick: () => { T.confirmExp = f.id; rerender(); } }, '刪除')) : null),
    editing && T.expenses.get(f.id) ? (() => { const e = T.expenses.get(f.id);
      return h('div', { class: 'byline' }, `${e.by ? `${shortName(e.by)}${e.createdAt > 1e12 ? ` 在 ${fmtWhen(e.createdAt)}` : ''} 建立` : ''}${e.updatedBy && e.updatedAt > e.createdAt + 1000 ? `・最後由 ${shortName(e.updatedBy)} 在 ${fmtWhen(e.updatedAt)} 修改` : ''}`); })() : null,
    editing ? h('div', { class: 'field' }, h('span', {}, '修改紀錄'),
      hist === 'loading' || hist == null ? h('p', { class: 'muted' }, '讀取中…')
        : hist.length ? h('ul', { class: 'hist' }, hist.map(x => histItem(x, false)))
        : h('div', { class: 'note' }, '這筆是修改紀錄功能加入前記的，還沒有紀錄；之後的修改都會記在這裡。')) : null);
}
function ratesBox() {
  const rates = T.trip.rates;
  const used = new Set([...T.expenses.values()].map(e => e.currency));
  const codeIn = h('input', { id: 'rate-code', class: 'inp', maxlength: 3, placeholder: 'JPY', list: 'curHints', 'aria-label': '幣別代碼', autocomplete: 'off' });
  const valIn = h('input', { id: 'rate-val', class: 'inp', type: 'number', min: 0, step: 'any', placeholder: '自動', 'aria-label': '匯率（留空會自動抓）' });
  const add = async e => {
    e.preventDefault();
    const code = codeIn.value.trim().toUpperCase();
    let v = +valIn.value;
    if (!/^[A-Z]{3}$/.test(code) || code === 'TWD') { toast('幣別請填 3 個英文字母，例如 JPY'); return; }
    if (!valIn.value.trim()) {
      // 沒填匯率：自動抓今天的
      try { const fx = await getFx(); v = twdPer(fx.rates[code]); } catch (err) { toast((err.message || '抓不到匯率') + '，請自己填'); return; }
      if (!T) return;
      if (v == null) { toast(`查不到 ${code} 的匯率，請確認代碼或自己填`); return; }
    }
    if (!(v > 0)) { toast('請填寫匯率，例如 1 日圓 ＝ 0.21 台幣'); return; }
    if (Object.keys(rates).length >= 20 && !(code in rates)) { toast('最多 20 種幣別'); return; }
    writeTrip({ rates: { ...rates, [code]: v } }); toast(`已設定 1 ${code} ＝ ${v} 台幣`);
  };
  return h('section', { class: 'rates' },
    h('h2', { class: 'section-h' }, '匯率'),
    h('p', { class: 'credit' }, '每筆支出可以用不同幣別記，結算時依這裡的匯率換成新台幣。可以自己填，或按「抓今天的匯率」；新增幣別時匯率留空也會自動抓。存下來後不會自己變動。'),
    h('div', { class: 'backup' }, h('button', { class: 'btn small', type: 'button', disabled: T.fxBusy, onclick: fetchFxPreview }, T.fxBusy ? '抓取中…' : '抓今天的匯率')),
    T.fxPreview ? h('div', { class: 'note fx' },
      h('div', {}, `今天的匯率（${fmtWhen(T.fxPreview.updated)} 更新）：`),
      h('ul', {}, T.fxPreview.list.map(x => h('li', {}, h('b', {}, x.code), ` 1 ${x.code} ＝ ${x.cur} → `, x.next == null ? '查不到' : h('b', {}, String(x.next)), ' 台幣'))),
      h('div', { class: 'acts' }, h('button', { class: 'btn small primary', type: 'button', onclick: applyFxPreview }, '全部套用'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { T.fxPreview = null; renderAll(true); } }, '不用了'))) : null,
    Object.keys(rates).length ? h('ul', {}, Object.entries(rates).sort().map(([c, v]) => h('li', {},
      h('b', {}, c), h('span', {}, '1 ' + c + ' ＝'),
      h('input', { id: 'rate-' + c, class: 'inp', type: 'number', min: 0, step: 'any', value: String(v), 'aria-label': c + ' 匯率',
        onchange: e => { const n = +e.target.value; if (n > 0) writeTrip({ rates: { ...rates, [c]: n } }); else e.target.value = String(v); } }),
      h('span', {}, '台幣'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '移除 ' + c, onclick: () => {
        if (used.has(c)) { toast(`還有支出用 ${c}，先改掉那些支出才能移除`); return; }
        const r = { ...rates }; delete r[c]; writeTrip({ rates: r });
      } }, '×')))) : null,
    h('form', { class: 'rate-add', onsubmit: add }, codeIn, h('span', {}, '1 單位 ＝'), valIn, h('span', {}, '台幣'), h('button', { class: 'btn small', type: 'submit' }, '新增')),
    h('datalist', { id: 'curHints' }, CUR_HINTS.filter(c => !(c in rates)).map(c => h('option', { value: c }))),
    h('p', { class: 'credit' }, '自動匯率來源：', h('a', { href: 'https://www.exchangerate-api.com', target: '_blank', rel: 'noopener' }, 'Rates By Exchange Rate API')));
}

/* ---------- 行事曆 ---------- */
function calCell(d, dt) {
  const day = T.sch.days[d - 1];
  const spend = daySpend(d);
  const stops = day.items;
  return h('button', { type: 'button', class: 'cal-cell trip', style: `--dc:${dayColor(d)}`, 'data-drop-day': d, 'data-exp-day': d,
    'aria-label': `第 ${d} 天，${stops.length} 個景點，花費 ${fmtNT(spend)}，看這天的景點和支出明細`,
    onclick: () => openCalDay(d) },
    h('span', { class: 'cal-date' }, dt ? h('b', {}, dt.getDate()) : null, h('span', { class: 'cal-d' }, h('span', { class: 'long' }, '第 '), d, h('span', { class: 'long' }, ' 天')), wxBadge(d, true)),
    h('ul', {}, stops.slice(0, 5).map(it => h('li', {}, h('time', {}, fmtT(it.arrive)), ' ', it.p.name)),
      stops.length > 5 ? h('li', { class: 'more' }, `還有 ${stops.length - 5} 站`) : null,
      !stops.length ? h('li', { class: 'more' }, '還沒有安排') : null),
    spend || dayBudget(d) ? h('span', { class: 'cal-spend' + (dayBudget(d) && dayBudget(d).over ? ' over' : '') }, fmtNT(spend), dayBudget(d) ? h('span', { class: 'long' }, ' / ' + fmtNT(dayBudget(d).budget)) : null) : null);
}
function openCalDay(d) {
  T.calDay = d; renderAll(true);
  const el = $('#cal'); if (el) el.scrollTop = 0;
  const b = $('#calBack'); if (b) b.focus();
}
function showDayOnMap(d, pid) {
  T.calDay = null; T.selDay = d;
  if (pid) { T.selPlace = pid; T.tab = 'plan'; T.expanded = pid; }
  setView('map'); fitCurrent();
}
function addExpenseOnDay(d) {
  T.expForm = { ...newDraft(), day: d }; T.tab = 'split'; renderAll(true);
  setTimeout(() => { const f = $('#expForm'); if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const t = $('#exp-title'); if (t) t.focus(); }, 0);
}
const dayExps = d => [...T.expenses.entries()].filter(([, e]) => e.kind === 'expense' && (e.day <= T.trip.days ? e.day : 0) === d)
  .sort((a, b) => a[1].createdAt - b[1].createdAt);
function calStopLi(d, it, i, day) {
  return h('li', { 'data-drop-pid': it.id },
    it.leg ? h('div', { class: 'calday-leg' }, `↓ ${it.leg.walkOnly ? '步行' : MODES[day.mode]} 約 ${fmtDur(it.leg.min)}（${fmtKm(it.leg.km)}）${it.leg.own ? '・自訂' : ''}`) : null,
    h('div', { class: 'calday-stop-wrap' },
      grip(it.id, it.p.name),
      h('button', { type: 'button', class: 'calday-stop', onclick: () => showDayOnMap(d, it.id) },
        h('span', { class: 'calday-n' }, i + 1),
        h('span', { class: 'calday-main' },
          h('b', {}, it.p.name),
          h('small', {}, `${fmtT(it.arrive)} 抵達・停留 ${fmtDur(it.p.stay)}${it.p.address ? '・' + it.p.address : ''}`),
          it.p.note ? h('small', { class: 'calday-note' }, it.p.note) : null))));
}
// 某一天的「景點」和「支出明細」兩個框
function dayBoxes(d) {
  const day = T.sch.days[d - 1], exps = dayExps(d);
  const total = daySpend(d), missing = exps.filter(([, e]) => expTWD(e) == null).length;
  const byCat = EXP_CATS.map(c => [c, exps.filter(([, e]) => e.cat === c).reduce((s, [, e]) => s + (expTWD(e) || 0), 0)]).filter(([, v]) => v > 0);
  const stops = day.items;
  const placesBox = h('section', { class: 'cal-month calday-box', style: `--dc:${dayColor(d)}`, 'data-drop-day': d },
    h('div', { class: 'calday-h' }, h('h3', {}, `景點（${stops.length}）`),
      h('button', { type: 'button', class: 'btn small', onclick: () => showDayOnMap(d) }, '在地圖上看這天')),
    stops.length && day.start ? h('div', { class: 'calday-start' }, `🏨 ${fmtT(day.depart)} 從「${day.start.p.name}」出發`) : null,
    stops.length ? h('ol', { class: 'calday-stops' }, stops.map((it, i) => calStopLi(d, it, i, day))) : h('div', { class: 'note' }, '這天還沒有安排景點，可以把其他天的景點拖過來。'),
    stops.length ? h('p', { class: 'muted calday-foot' }, `${fmtT(day.depart)} 出發 → ${fmtT(day.end)} 結束・交通約 ${fmtDur(day.travel)}`) : null);
  const expBox = h('section', { class: 'cal-month calday-box', 'data-exp-day': d },
    h('div', { class: 'calday-h' }, h('h3', {}, `支出明細（${exps.length}）`),
      h('button', { type: 'button', class: 'btn small primary', onclick: () => addExpenseOnDay(d) }, '＋ 記一筆')),
    exps.length ? h('div', { class: 'calday-total' }, h('span', {}, '這天合計'), h('b', {}, fmtNT(total)),
      missing ? h('small', {}, `（${missing} 筆缺匯率沒算進去）`) : null) : null,
    budgetBar(dayBudget(d), '這天預算'),
    byCat.length > 1 ? h('p', { class: 'muted calday-cats' }, byCat.map(([c, v]) => `${c} ${fmtNT(v)}`).join('・')) : null,
    exps.length ? h('ul', { class: 'exps' }, exps.map(([eid, e]) => expRow(eid, e)))
      : h('div', { class: 'note' }, '這天還沒有支出。'));
  return h('div', { class: 'calday' }, placesBox, expBox);
}
const allBtn = () => h('button', { type: 'button', class: 'btn small', onclick: () => openCalDay('all') }, '全部日期');
// 行事曆點某一天：那天的景點＋支出明細
function renderCalDay(el, d) {
  const n = T.trip.days;
  el.append(h('div', { class: 'cal-head' },
    h('button', { id: 'calBack', type: 'button', class: 'btn small', onclick: () => { T.calDay = null; renderAll(true); } }, '← 回月曆'),
    h('h2', { class: 'calday-title', style: `--dc:${dayColor(d)}` }, h('span', { class: 'cal-d' }, `第 ${d} 天`), dayDate(d) ? ' ' + dayDate(d) : ''),
    wxBadge(d, false),
    h('span', { class: 'spacer' }),
    h('span', { class: 'calday-nav' },
      h('button', { type: 'button', class: 'btn small ghost', disabled: d <= 1, 'aria-label': '前一天', onclick: () => openCalDay(d - 1) }, '‹ 前一天'),
      h('button', { type: 'button', class: 'btn small ghost', disabled: d >= n, 'aria-label': '後一天', onclick: () => openCalDay(d + 1) }, '後一天 ›'),
      allBtn())));
  el.append(dayBoxes(d));
  el.append(h('p', { class: 'muted calday-foot' }, '點支出可以查看照片、修改或看修改紀錄；按住景點或支出左邊的 ⠿ 可以拖到其他天。'));
  el.append(wxCredit(d));
}
// 全部日期：每一天的景點＋支出，一次列出
function renderCalAll(el) {
  const n = T.trip.days;
  const total = [...Array(n)].reduce((s, _, i) => s + daySpend(i + 1), 0), undated = daySpend(0);
  el.append(h('div', { class: 'cal-head' },
    h('button', { id: 'calBack', type: 'button', class: 'btn small', onclick: () => { T.calDay = null; renderAll(true); } }, '← 回月曆'),
    h('h2', {}, '全部日期'),
    h('span', { class: 'muted' }, `${n} 天・${T.places.size} 個地點・花費 ${fmtNT(total + undated)}`)));
  el.append(h('p', { class: 'muted calday-foot' }, '按住景點或支出左邊的 ⠿ 拖到其他天；景點也可以拖到同一天的其他位置調整順序。'));
  for (let d = 1; d <= n; d++) {
    const day = T.sch.days[d - 1], sp = daySpend(d);
    el.append(h('section', { class: 'calall-day', style: `--dc:${dayColor(d)}` },
      h('div', { class: 'calall-h' },
        h('button', { type: 'button', class: 'calday-title linkish', onclick: () => openCalDay(d), title: '只看這一天' },
          h('span', { class: 'cal-d' }, `第 ${d} 天`), dayDate(d) ? ' ' + dayDate(d) : ''),
        wxBadge(d, false),
        h('span', { class: 'muted' }, `${day.items.length} 個景點・${fmtNT(sp)}`, dayBudget(d) ? h('span', { class: dayBudget(d).over ? 'over-txt' : '' }, ` / 預算 ${fmtNT(dayBudget(d).budget)}${dayBudget(d).over ? '（超過）' : ''}`) : null)),
      dayBoxes(d)));
  }
  const und = dayExps(0), uns = T.sch.unsched;
  {
    el.append(h('section', { class: 'calall-day', style: `--dc:${UNSCHED}` },
      h('div', { class: 'calall-h' }, h('h3', { class: 'calday-title' }, h('span', { class: 'cal-d' }, '不分天'))),
      h('div', { class: 'calday' },
        h('section', { class: 'cal-month calday-box', 'data-drop-day': 0 },
          h('div', { class: 'calday-h' }, h('h3', {}, `待安排的景點（${uns.length}）`)),
          uns.length ? h('ol', { class: 'calday-stops' }, uns.map(([pid, p]) => h('li', { 'data-drop-pid': pid },
            h('div', { class: 'calday-stop-wrap' }, grip(pid, p.name),
              h('button', { type: 'button', class: 'calday-stop', onclick: () => showDayOnMap(0, pid) },
                h('span', { class: 'calday-main' }, h('b', {}, p.name), p.address ? h('small', {}, p.address) : null))))))
            : h('div', { class: 'note' }, '沒有待安排的景點，可以把景點拖到這裡。')),
        h('section', { class: 'cal-month calday-box', 'data-exp-day': 0 },
          h('div', { class: 'calday-h' }, h('h3', {}, `不分天的支出（${und.length}）`)),
          und.length ? h('div', { class: 'calday-total' }, h('span', {}, '合計'), h('b', {}, fmtNT(undated))) : null,
          und.length ? h('ul', { class: 'exps' }, und.map(([eid, e]) => expRow(eid, e))) : h('div', { class: 'note' }, '沒有不分天的支出，可以把支出拖到這裡。')))));
  }
}

/* ---------- 天氣（Open-Meteo 免費版：非商業用途、免金鑰、最多 16 天預報；授權 CC BY 4.0 要標示來源） ---------- */
const wxCache = new Map(); // 座標（取到小數 1 位）→ { at, daily } 或 { at, error }
const wxPending = new Set();
function wmo(c) {
  if (c === 0) return ['☀️', '晴'];
  if (c <= 2) return ['🌤️', '晴時多雲'];
  if (c === 3) return ['☁️', '陰'];
  if (c === 45 || c === 48) return ['🌫️', '霧'];
  if (c >= 51 && c <= 57) return ['🌦️', '毛毛雨'];
  if (c >= 61 && c <= 67) return ['🌧️', '雨'];
  if (c >= 71 && c <= 77) return ['🌨️', '雪'];
  if (c >= 80 && c <= 82) return ['🌦️', '陣雨'];
  if (c >= 85 && c <= 86) return ['🌨️', '陣雪'];
  if (c >= 95) return ['⛈️', '雷雨'];
  return ['🌡️', ''];
}
const isoOf = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
function dayIso(d) {
  if (!T.trip.startDate) return '';
  const dt = new Date(T.trip.startDate + 'T00:00:00'); if (isNaN(dt)) return '';
  dt.setDate(dt.getDate() + d - 1); return isoOf(dt);
}
// 這天的天氣看哪裡：出發的住宿，沒有就看第一站
function dayPoint(d) { const day = T.sch && T.sch.days[d - 1]; return day ? (day.start ? day.start.p : day.items[0] && day.items[0].p) : null; }
function wxInRange(iso) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(iso + 'T00:00:00') - today) / 86400000);
  return diff >= 0 && diff <= 15;
}
function dayWeather(d) {
  const iso = dayIso(d), p = dayPoint(d);
  if (!iso || !p || !wxInRange(iso)) return null;
  const key = p.lat.toFixed(1) + ',' + p.lng.toFixed(1);
  const c = wxCache.get(key);
  const stale = !c || (c.error ? Date.now() - c.at > 600000 : Date.now() - c.at > 3600000);
  if (stale && !wxPending.has(key)) fetchWeather(key);
  if (!c || !c.daily) return null;
  const i = c.daily.time.indexOf(iso);
  if (i < 0) return null;
  return { code: c.daily.weather_code[i], max: c.daily.temperature_2m_max[i], min: c.daily.temperature_2m_min[i], rain: c.daily.precipitation_probability_max[i] };
}
async function fetchWeather(key) {
  wxPending.add(key);
  const [lat, lng] = key.split(',');
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTaipei&forecast_days=16`);
    if (!r.ok) throw new Error('weather ' + r.status);
    const j = await r.json();
    if (!j.daily || !Array.isArray(j.daily.time)) throw new Error('weather data');
    wxCache.set(key, { at: Date.now(), daily: j.daily });
  } catch (_) { wxCache.set(key, { at: Date.now(), error: true }); }
  wxPending.delete(key);
  if (T && T.view === 'cal') renderAll(true);
}
function wxBadge(d, compact) {
  const w = dayWeather(d);
  if (!w) return null;
  const [ic, txt] = wmo(w.code);
  const tip = `${txt} ${Math.round(w.min)}–${Math.round(w.max)}°C${w.rain != null ? `・降雨機率 ${w.rain}%` : ''}`;
  return compact
    ? h('span', { class: 'wx', title: tip, 'aria-label': '天氣：' + tip }, ic, h('span', { class: 'wx-t' }, `${Math.round(w.max)}°`))
    : h('span', { class: 'wx wide', title: tip }, ic, ' ', tip);
}
function wxCredit(d) {
  if (!T.trip.startDate) return null;
  const iso = d ? dayIso(d) : '';
  return h('p', { class: 'credit wx-credit' },
    d && iso && !wxInRange(iso) ? '天氣預報要在出發前 16 天內才看得到。' : null,
    '天氣資料：', h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, 'Open-Meteo.com'), '（CC BY 4.0）');
}

/* ---------- 匯出到行事曆（.ics） ---------- */
function exportICS() {
  if (!T.trip.startDate) { toast('先設定出發日，才知道每天是哪一天'); return; }
  const events = [];
  for (const day of T.sch.days) {
    const iso = dayIso(day.d);
    day.items.forEach((it, i) => {
      const next = day.items[i + 1];
      const desc = [`第 ${day.d} 天・第 ${i + 1} 站・${it.p.cat}`,
        it.leg ? `交通：${it.leg.walkOnly ? '步行' : MODES[day.mode]} 約 ${fmtDur(it.leg.min)}` : day.start ? '' : '',
        next && next.leg ? `下一站：${next.p.name}（約 ${fmtDur(next.leg.min)}）` : '',
        it.p.address ? '地址：' + it.p.address : '', it.p.note ? '備註：' + it.p.note : ''].filter(Boolean).join('\n');
      events.push({
        uid: `${it.id}-d${day.d}@${T.id}.huandao-trip`,
        start: taipeiTime(iso, it.arrive), end: taipeiTime(iso, it.arrive + Math.max(15, it.p.stay)),
        summary: it.p.name, location: it.p.address || `${it.p.lat.toFixed(5)},${it.p.lng.toFixed(5)}`,
        description: desc, lat: it.p.lat, lng: it.p.lng,
        url: `https://www.google.com/maps/search/?api=1&query=${it.p.lat.toFixed(6)},${it.p.lng.toFixed(6)}`
      });
    });
  }
  if (!events.length) { toast('還沒有排進任何一天的景點'); return; }
  saveFile(`${fileBase()}.ics`, buildICS(T.trip.title, events), 'text/calendar;charset=utf-8');
  toast(`已下載 ${events.length} 個行程，用手機或 Google 日曆打開就能加入`);
}

/* ---------- 列印版 ---------- */
function printTrip(withCost) {
  const old = document.getElementById('printArea'); if (old) old.remove();
  const n = T.trip.days;
  const expOfDay = d => dayExps(d);
  const area = h('div', { id: 'printArea' },
    h('h1', {}, T.trip.title),
    h('p', { class: 'pr-sub' }, [T.trip.startDate ? `${dayDate(1)} 出發` : '', `${n} 天`, `${T.places.size} 個地點`, withCost ? `總花費 ${fmtNT([...Array(n + 1)].reduce((s, _, i) => s + daySpend(i), 0))}` : ''].filter(Boolean).join('・')),
    T.sch.days.map(day => {
      const d = day.d, rows = [];
      if (day.start && day.items.length) rows.push(h('tr', { class: 'pr-start' }, h('td', {}, fmtT(day.depart)), h('td', { colspan: 3 }, `從「${day.start.p.name}」出發`)));
      day.items.forEach((it, i) => {
        if (it.leg) rows.push(h('tr', { class: 'pr-leg' }, h('td', {}), h('td', { colspan: 3 }, `↓ ${it.leg.walkOnly ? '步行' : MODES[day.mode]} 約 ${fmtDur(it.leg.min)}（${fmtKm(it.leg.km)}）${it.leg.own ? '・自訂' : it.leg.est ? '・估算' : ''}`)));
        rows.push(h('tr', {}, h('td', { class: 'pr-t' }, fmtT(it.arrive)),
          h('td', {}, h('b', {}, `${i + 1}. ${it.p.name}`), it.p.address ? h('div', { class: 'pr-addr' }, it.p.address) : null),
          h('td', { class: 'pr-stay' }, it.p.stay ? fmtDur(it.p.stay) : ''),
          h('td', { class: 'pr-note' }, it.p.note)));
      });
      const exps = withCost ? expOfDay(d) : [];
      return h('section', { class: 'pr-day' },
        h('h2', {}, `第 ${d} 天`, dayDate(d) ? ' ' + dayDate(d) : '', h('small', {}, `${MODES[day.mode]}・${fmtT(day.depart)} 出發${day.items.length ? `・${fmtT(day.end)} 結束` : ''}`)),
        day.items.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '時間'), h('th', {}, '景點'), h('th', {}, '停留'), h('th', {}, '備註'))), h('tbody', {}, rows))
          : h('p', { class: 'pr-empty' }, '還沒有安排'),
        withCost && exps.length ? h('div', { class: 'pr-cost' }, h('b', {}, `當天花費 ${fmtNT(daySpend(d))}`),
          h('ul', {}, exps.map(([, e]) => h('li', {}, `${e.title || e.cat}　${fmtOrig(e)}（${realName(e.payer)} 付）`)))) : null);
    }),
    T.sch.unsched.length ? h('section', { class: 'pr-day' }, h('h2', {}, '待安排'), h('ul', {}, T.sch.unsched.map(([, p]) => h('li', {}, p.name)))) : null,
    h('p', { class: 'pr-foot' }, '交通時間為估算，實際以導航為準。'));
  document.body.append(area);
  const done = () => { area.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

/* ---------- 行前清單（trips/{id}/todos） ---------- */
const TODO_CATS = ['預訂', '行李', '文件', '其他'];
function normTodo(t) {
  if (!t || typeof t.title !== 'string' || !t.title.trim()) return null;
  return {
    title: t.title.slice(0, 80), cat: typeof t.cat === 'string' ? t.cat.slice(0, 10) : '其他',
    assignee: typeof t.assignee === 'string' ? t.assignee : '', due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : '',
    perPerson: !!t.perPerson, done: !!t.done, doneBy: Array.isArray(t.doneBy) ? t.doneBy.filter(x => typeof x === 'string') : [],
    by: String(t.by || ''), createdAt: +t.createdAt || 0, updatedBy: String(t.updatedBy || ''), updatedAt: +t.updatedAt || 0
  };
}
const todoRef = tid => doc(db, 'trips', T.id, 'todos', tid);
const todoPeople = () => [...T.trip.members, ...guestIds()].sort((a, b) => personRank(a) - personRank(b));
function todoDone(t) { return t.perPerson ? todoPeople().every(u => t.doneBy.includes(u)) : t.done; }
function dueState(t) {
  if (!t.due || todoDone(t)) return '';
  const today = isoOf(new Date());
  if (t.due < today) return 'over';
  const days = Math.round((new Date(t.due + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
  return days <= 3 ? 'soon' : '';
}
function saveTodo() {
  const f = T.todoForm, title = f.title.trim();
  if (!title) { toast('請填寫要做什麼'); return; }
  const old = f.id && T.todos.get(f.id);
  const now = Date.now();
  const data = {
    title: title.slice(0, 80), cat: (f.cat.trim() || '其他').slice(0, 10), assignee: f.assignee, due: f.due, perPerson: f.perPerson,
    done: old ? old.done : false, doneBy: old ? old.doneBy : [], by: old ? old.by : me.uid, createdAt: old ? old.createdAt : now, updatedBy: me.uid, updatedAt: now
  };
  const tid = f.id || doc(collection(db, 'trips', T.id, 'todos')).id;
  T.todos.set(tid, data); T.todoForm = null;
  setDoc(todoRef(tid), data).catch(e => toast(errMsg(e)));
  renderAll(true);
}
function toggleTodo(tid, who) {
  const t = T.todos.get(tid); if (!t) return;
  const patch = { updatedBy: me.uid, updatedAt: Date.now() };
  if (t.perPerson) {
    const has = t.doneBy.includes(who);
    t.doneBy = has ? t.doneBy.filter(x => x !== who) : [...t.doneBy, who];
    patch.doneBy = has ? arrayRemove(who) : arrayUnion(who);
  } else { t.done = !t.done; patch.done = t.done; }
  updateDoc(todoRef(tid), patch).catch(e => toast(errMsg(e)));
  renderAll(true);
}
function deleteTodo(tid) { T.todos.delete(tid); T.todoForm = null; deleteDoc(todoRef(tid)).catch(e => toast(errMsg(e))); renderAll(true); }
function todoForm() {
  const f = T.todoForm, editing = !!f.id;
  const cats = [...new Set([...TODO_CATS, ...[...T.todos.values()].map(t => t.cat)])];
  const field = (label, el, cls) => h('label', { class: 'field' + (cls ? ' ' + cls : '') }, h('span', {}, label), el);
  return h('form', { class: 'exp-form todo-form', id: 'todoForm', onsubmit: e => { e.preventDefault(); saveTodo(); } },
    h('h3', {}, editing ? '修改項目' : '新增項目'),
    h('div', { class: 'grid' },
      field('要做什麼', h('input', { id: 'todo-title', maxlength: 80, placeholder: '例如：訂第一晚的民宿', value: f.title, oninput: e => { f.title = e.target.value; } }), 'full'),
      field('分類', h('input', { id: 'todo-cat', maxlength: 10, list: 'todoCats', value: f.cat, oninput: e => { f.cat = e.target.value; } })),
      field('截止日', h('input', { id: 'todo-due', type: 'date', value: f.due, onchange: e => { f.due = e.target.value; } })),
      field('負責人', h('select', { id: 'todo-who', onchange: e => { f.assignee = e.target.value; } },
        h('option', { value: '', selected: !f.assignee }, '（不指定）'),
        todoPeople().map(u => h('option', { value: u, selected: u === f.assignee }, shortName(u) + (isGuest(u) ? '（未登入）' : '')))), 'full')),
    h('label', { class: 'check' }, h('input', { id: 'todo-pp', type: 'checkbox', checked: f.perPerson, onchange: e => { f.perPerson = e.target.checked; } }),
      '每個人各自打勾（例如「帶身分證」，每人都要做）'),
    h('datalist', { id: 'todoCats' }, cats.map(c => h('option', { value: c }))),
    h('div', { class: 'acts' },
      h('button', { class: 'btn primary', type: 'submit' }, editing ? '儲存' : '新增'),
      h('button', { class: 'btn', type: 'button', onclick: () => { T.todoForm = null; renderAll(true); } }, '取消'),
      h('span', { class: 'spacer' }),
      editing ? h('button', { class: 'btn small ghost danger', type: 'button', onclick: () => deleteTodo(f.id) }, '刪除') : null));
}
function todoItem(tid, t) {
  const done = todoDone(t), ds = dueState(t);
  const ppl = todoPeople();
  const head = t.perPerson
    ? h('span', { class: 'todo-pp' }, `${ppl.filter(u => t.doneBy.includes(u)).length}/${ppl.length}`)
    : h('input', { type: 'checkbox', class: 'todo-ck', id: 'todo-ck-' + tid, checked: t.done, 'aria-label': (t.done ? '取消完成：' : '完成：') + t.title, onchange: () => toggleTodo(tid) });
  return h('li', { class: 'todo' + (done ? ' done' : '') + (ds ? ' ' + ds : '') },
    head,
    h('div', { class: 'todo-main' },
      h('button', { type: 'button', class: 'todo-title', title: '修改', onclick: () => { T.todoForm = { id: tid, title: t.title, cat: t.cat, assignee: t.assignee, due: t.due, perPerson: t.perPerson }; renderAll(true); setTimeout(() => { const i = $('#todo-title'); if (i) i.focus(); }, 0); } }, t.title),
      h('small', {}, [t.assignee ? `負責：${shortName(t.assignee)}` : null,
        t.due ? `${t.due.slice(5).replace('-', '/')} 前${ds === 'over' ? '（過期了）' : ds === 'soon' ? '（快到了）' : ''}` : null].filter(Boolean).join('・')),
      t.perPerson ? h('div', { class: 'todo-chips' }, ppl.map(u => {
        const ok = t.doneBy.includes(u), mine = u === me.uid || isGuest(u);
        return h('button', { type: 'button', class: 'chip small' + (ok ? ' ok' : ''), 'aria-pressed': String(ok), disabled: !mine,
          title: mine ? (ok ? '取消打勾' : '打勾') : '只有本人可以打勾', onclick: () => toggleTodo(tid, u) }, (ok ? '✓ ' : '') + shortName(u));
      })) : null));
}
function renderTodo() {
  const pane = $('#todoPane'); if (!pane) return;
  const all = [...T.todos.entries()];
  const left = all.filter(([, t]) => !todoDone(t)).length;
  const cnt = $('#todoCount'); if (cnt) cnt.textContent = left ? String(left) : '';
  pane.textContent = '';
  if (!T.todosLoaded) { pane.append(h('div', { class: 'note' }, '正在讀取清單…')); return; }
  pane.append(h('section', { class: 'split-sum' },
    h('div', { class: 'split-total' }, h('span', {}, '行前清單'), h('b', {}, all.length ? `${all.length - left} / ${all.length}` : '0'),
      h('small', {}, all.length ? (left ? `還有 ${left} 項沒完成` : '全部完成了 🎉') : '出發前要準備的事')),
    h('button', { class: 'btn primary', type: 'button', onclick: () => { T.todoForm = { id: null, title: '', cat: '預訂', assignee: '', due: '', perPerson: false }; renderAll(true); setTimeout(() => { const i = $('#todo-title'); if (i) i.focus(); }, 0); } }, '＋ 新增')));
  if (T.todoForm) pane.append(todoForm());
  if (!all.length) { pane.append(h('div', { class: 'note' }, '例如：訂民宿、租車、買門票、帶身分證、充電線。「帶身分證」這種每個人都要做的，可以勾選「每個人各自打勾」。')); return; }
  const cats = [...new Set(all.map(([, t]) => t.cat))].sort((a, b) => (TODO_CATS.indexOf(a) + 1 || 99) - (TODO_CATS.indexOf(b) + 1 || 99));
  for (const c of cats) {
    const items = all.filter(([, t]) => t.cat === c).sort((a, b) =>
      todoDone(a[1]) - todoDone(b[1]) || (a[1].due || '9999') .localeCompare(b[1].due || '9999') || a[1].createdAt - b[1].createdAt);
    const n = items.filter(([, t]) => !todoDone(t)).length;
    pane.append(h('h2', { class: 'section-h' }, c, h('small', { class: 'muted' }, n ? ` 還有 ${n} 項` : ' 完成')),
      h('ul', { class: 'todos' }, items.map(([tid, t]) => todoItem(tid, t))));
  }
}

/* ---------- 投票＋留言 ---------- */
function toggleVote(pid) {
  const cur = T.votes.get(pid) || [], has = cur.includes(me.uid);
  T.votes.set(pid, has ? cur.filter(u => u !== me.uid) : [...cur, me.uid]);
  setDoc(doc(db, 'trips', T.id, 'votes', pid), { uids: has ? arrayRemove(me.uid) : arrayUnion(me.uid) }, { merge: true }).catch(e => toast(errMsg(e)));
  renderAll(true);
}
function voteLine(pid) {
  const v = T.votes.get(pid) || [];
  return h('div', { class: 'vote-line' },
    h('button', { type: 'button', class: 'btn small' + (v.includes(me.uid) ? ' mint' : ''), 'aria-pressed': String(v.includes(me.uid)), onclick: () => toggleVote(pid) },
      v.includes(me.uid) ? '👍 我想去（按一下取消）' : '👍 我想去'),
    h('span', { class: 'muted' }, v.length ? `${v.length} 人想去：${v.map(nameOf).join('、')}` : '還沒有人投票'));
}
const commentsOf = pid => [...T.comments.entries()].filter(([, c]) => c.placeId === pid).sort((a, b) => a[1].createdAt - b[1].createdAt);
function commentBox(pid) {
  const list = commentsOf(pid);
  const ta = h('textarea', { id: 'cm-' + pid, class: 'inp', maxlength: 500, rows: 2, placeholder: '留言，例如：這家要先訂位', 'aria-label': '留言',
    onkeydown: e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } } });
  function send() {
    const text = ta.value.trim(); if (!text) return;
    const ref = doc(collection(db, 'trips', T.id, 'comments'));
    const data = { placeId: pid, text: text.slice(0, 500), by: me.uid, createdAt: Date.now() };
    T.comments.set(ref.id, data); ta.value = '';
    setDoc(ref, data).catch(e => toast(errMsg(e)));
    renderAll(true);
  }
  return h('div', { class: 'comments' },
    h('h4', {}, `留言（${list.length}）`),
    list.length ? h('ul', {}, list.map(([cid, c]) => h('li', {},
      h('div', { class: 'cm-head' }, h('b', {}, nameOf(c.by)), h('small', {}, fmtWhen(c.createdAt)),
        c.by === me.uid || T.trip.owner === me.uid ? h('button', { type: 'button', class: 'linkish danger', 'aria-label': '刪除這則留言',
          onclick: () => { T.comments.delete(cid); deleteDoc(doc(db, 'trips', T.id, 'comments', cid)).catch(e => toast(errMsg(e))); renderAll(true); } }, '刪除') : null),
      h('p', {}, c.text)))) : null,
    h('div', { class: 'cm-new' }, ta, h('button', { type: 'button', class: 'btn small primary', onclick: send }, '送出')));
}

/* ---------- 唯讀分享連結（public/{代號}：整理過的公開版本，不含明細） ---------- */
function randomId(n = 20) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return [...a].map(x => abc[x % abc.length]).join('');
}
const publicUrl = id => location.href.split('#')[0] + '#/view/' + id;
const r5 = x => Math.round(x * 1e5) / 1e5;
function thin(pts, max) { if (pts.length <= max) return pts; const step = (pts.length - 1) / (max - 1); return Array.from({ length: max }, (_, i) => pts[Math.round(i * step)]); }
// 公開版本的內容：只有行程、時間、路線、每天和整趟的花費總額
function publicSnapshot() {
  const days = T.sch.days.map(day => ({
    d: day.d, date: dayDate(day.d), mode: day.mode, depart: day.depart, end: day.end, travel: day.travel, dist: Math.round(day.dist * 10) / 10,
    spend: Math.round(daySpend(day.d)),
    start: day.start && day.items.length ? { name: day.start.p.name, lat: r5(day.start.p.lat), lng: r5(day.start.p.lng) } : null,
    items: day.items.map(it => ({ name: it.p.name, address: it.p.address, cat: it.p.cat, lat: r5(it.p.lat), lng: r5(it.p.lng), arrive: it.arrive, stay: it.p.stay,
      leg: it.leg ? { min: it.leg.min, km: Math.round(it.leg.km * 10) / 10, walk: !!it.leg.walkOnly } : null })),
    geom: day.route && !day.route.error ? thin(day.route.geom, 200).map(([a, b]) => [r5(a), r5(b)]) : null
  }));
  return {
    title: T.trip.title, startDate: T.trip.startDate, days: T.trip.days, total: Math.round([...Array(T.trip.days + 1)].reduce((s, _, i) => s + daySpend(i), 0)),
    plan: days, unsched: T.sch.unsched.map(([, p]) => ({ name: p.name, cat: p.cat, lat: r5(p.lat), lng: r5(p.lng) }))
  };
}
function schedulePublish() {
  if (!T || !T.trip.publicId || !T.placesLoaded || !T.expensesLoaded) return;
  clearTimeout(T.pubTimer);
  T.pubTimer = setTimeout(publishNow, 4000);
}
async function publishNow() {
  if (!T || !T.trip.publicId) return;
  const snap = publicSnapshot(), key = JSON.stringify(snap);
  if (key === T.pubLast) return;
  T.pubLast = key;
  try { await setDoc(doc(db, 'public', T.trip.publicId), { ...snap, tripId: T.id, by: me.uid, updatedAt: Date.now() }); }
  catch (e) { if (T) { T.pubLast = ''; toast('唯讀連結沒有更新：' + errMsg(e)); } }
}
async function enablePublic() {
  const id = randomId();
  T.pubLast = '';
  writeTrip({ publicId: id });
  await publishNow();
  // 等寫入完成後才複製的話，瀏覽器可能已經不算「使用者剛按了按鈕」而拒絕，所以只提示，讓使用者自己按「複製」
  if (T) toast('已產生唯讀連結，按「複製」傳給家人朋友');
}
function disablePublic() {
  const id = T.trip.publicId; if (!id) return;
  T.pubLast = ''; clearTimeout(T.pubTimer);
  deleteDoc(doc(db, 'public', id)).catch(e => toast(errMsg(e)));
  writeTrip({ publicId: '' });
  toast('已停止分享，舊的唯讀連結打不開了');
}
function publicBox() {
  const id = T.trip.publicId;
  return h('div', { class: 'pub-box' },
    h('b', {}, '唯讀分享連結'),
    h('p', { class: 'credit' }, '給家人朋友看行程用：對方不用登入，只能看不能改。看得到景點、時間、路線、每天和整趟花費總額；看不到每筆支出、誰付錢、誰欠誰、收據、景點備註、留言和清單。行程有修改時，開著這個網站的成員會自動更新公開版本。'),
    id ? h('div', { class: 'rate-add' },
      h('input', { id: 'pubUrl', class: 'inp', readonly: true, value: publicUrl(id), 'aria-label': '唯讀連結', onfocus: e => e.target.select() }),
      h('button', { type: 'button', class: 'btn small', onclick: () => copyToClipboard(publicUrl(id), '已複製唯讀連結') }, '複製'),
      h('a', { class: 'btn small', href: publicUrl(id), target: '_blank', rel: 'noopener' }, '預覽'),
      h('button', { type: 'button', class: 'btn small ghost danger', onclick: disablePublic }, '停止分享'))
      : h('button', { type: 'button', class: 'btn small', onclick: enablePublic }, '產生唯讀連結'));
}

/* ---------- 唯讀頁面（不用登入） ---------- */
function viewPublic(pid) {
  const info = h('div', { class: 'pub-head' }, h('p', { class: 'muted' }, '載入中…'));
  const list = h('div', { class: 'pub-days' });
  mount(h('div', { class: 'wrap pub', style: 'max-width:1200px' },
    h('header', { class: 'topbar' }, h('span', { class: 'logo' }, h('b', {}, '環島共筆')), h('span', { class: 'pill' }, '唯讀'), h('span', { class: 'spacer' }),
      me ? h('a', { class: 'btn small ghost', href: '#/' }, '我的行程') : null),
    info, h('div', { id: 'pubMap', class: 'pub-map' }), list,
    h('p', { class: 'credit' }, '這是唯讀版本，交通時間為估算，實際以導航為準。底圖：內政部國土測繪中心。')));
  map = L.map('pubMap', { zoomControl: true, attributionControl: true }).setView([23.75, 120.95], 7);
  L.tileLayer('https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}', { maxZoom: 19, minZoom: 6, attribution: '底圖：<a href="https://maps.nlsc.gov.tw/" target="_blank" rel="noopener">內政部國土測繪中心</a>' }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  let fitted = false;
  subs.push(onSnapshot(doc(db, 'public', pid), snap => {
    info.textContent = ''; list.textContent = ''; layer.clearLayers();
    if (!snap.exists()) {
      info.append(h('h1', {}, '這個連結已經停止分享'), h('p', { class: 'muted' }, '可能是行程的成員停止了分享，或連結打錯了。請向傳連結給你的人要新的連結。'));
      return;
    }
    const v = snap.data();
    document.title = (v.title || '行程') + '・環島共筆（唯讀）';
    const plan = Array.isArray(v.plan) ? v.plan : [];
    info.append(h('h1', {}, v.title || '未命名行程'),
      h('p', { class: 'muted' }, [v.startDate ? `${v.startDate.replace(/-/g, '/')} 出發` : '日期未定', `${v.days || plan.length} 天`, v.total ? `花費總額 NT$${(+v.total).toLocaleString('zh-TW')}` : null, v.updatedAt ? `更新於 ${fmtWhen(v.updatedAt)}` : null].filter(Boolean).join('・')));
    const pts = [];
    for (const day of plan) {
      const color = dayColor(day.d);
      const line = day.geom || [...(day.start ? [[day.start.lat, day.start.lng]] : []), ...(day.items || []).map(it => [it.lat, it.lng])];
      if (line.length >= 2) {
        L.polyline(line, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(layer);
        L.polyline(line, { color, weight: 5, opacity: .95, dashArray: day.geom && day.mode !== 'transit' ? null : '2 10', interactive: false }).addTo(layer);
      }
      (day.items || []).forEach((it, i) => {
        pts.push([it.lat, it.lng]);
        L.marker([it.lat, it.lng], { icon: pinIcon(color, it.cat, i + 1, ''), title: it.name, keyboard: false }).bindTooltip(`第 ${day.d} 天 ${i + 1}. ${esc(it.name)}`).addTo(layer);
      });
      list.append(h('section', { class: 'day', style: `--dc:${color}` },
        h('div', { class: 'day-head' }, h('span', { class: 'day-title' }, h('span', { class: 'sw' }), `第 ${day.d} 天`, day.date ? h('small', {}, day.date) : null),
          h('div', { class: 'day-sum' }, (day.items || []).length ? `${day.items.length} 站・${MODES[day.mode] || ''}・${fmtT(day.depart)}–${fmtT(day.end)}` : '還沒有安排', day.spend ? h('b', { class: 'pub-spend' }, `花費 NT$${(+day.spend).toLocaleString('zh-TW')}`) : null)),
        h('ul', { class: 'stops' },
          day.start ? h('li', { class: 'start-stop' }, h('span', { class: 'num start-ic', 'aria-hidden': 'true' }, '🏨'), h('span', { class: 'time' }, fmtT(day.depart)), h('span', { class: 'start-name' }, h('b', {}, `從「${day.start.name}」出發`))) : null,
          (day.items || []).map((it, i) => [
            it.leg ? h('li', { class: 'leg' }, h('span', {}, `${it.leg.walk ? '步行' : MODES[day.mode] || ''} ${fmtDur(it.leg.min)}・${fmtKm(it.leg.km)}`)) : null,
            h('li', { class: 'stop' }, h('div', { class: 'stop-row pub-row' },
              h('span', { class: 'num', html: ICONS[it.cat] || ICONS['自訂'] }), h('span', { class: 'time' }, fmtT(it.arrive)),
              h('button', { type: 'button', class: 'stop-name', onclick: () => { map.setView([it.lat, it.lng], 15); document.getElementById('pubMap').scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
                h('b', {}, `${i + 1}. ${it.name}`), h('span', {}, [it.stay ? `停留 ${fmtDur(it.stay)}` : null, it.address].filter(Boolean).join('・')))))]))));
    }
    if (Array.isArray(v.unsched) && v.unsched.length) list.append(h('section', { class: 'day', style: `--dc:${UNSCHED}` },
      h('div', { class: 'day-head' }, h('span', { class: 'day-title' }, h('span', { class: 'sw' }), '還沒排進哪一天')),
      h('ul', { class: 'pub-uns' }, v.unsched.map(u => h('li', {}, u.name)))));
    if (!fitted && pts.length) { fitted = true; pts.length === 1 ? map.setView(pts[0], 14) : map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 }); }
  }, () => { info.textContent = ''; info.append(h('h1', {}, '打不開這個連結'), h('p', { class: 'muted' }, '可能是連結已經停止分享，或網路有問題。')); }));
}

/* ---------- 拖曳景點換天／換順序（滑鼠和手指都可以） ---------- */
// 可以放的地方標 data-drop-day；裡面的景點標 data-drop-pid，用來決定插在哪個位置
let drag = null;
// 景點：data-drop-day / data-drop-pid；支出：data-exp-day / data-drop-eid（支出只換天，同一天裡依建立時間排）
const DRAG_KIND = {
  place: { box: 'data-drop-day', item: 'data-drop-pid', key: 'dropPid', day: 'dropDay', order: true },
  exp: { box: 'data-exp-day', item: 'data-drop-eid', key: 'dropEid', day: 'expDay', order: false }
};
function grip(pid, name, kind = 'place') {
  return h('span', { class: 'grip', title: '按住拖到其他天', 'aria-hidden': 'true', onpointerdown: e => startDrag(e, pid, name, kind) }, '⠿');
}
function startDrag(e, pid, name, kind) {
  if (e.button !== 0 || drag) return;
  e.preventDefault();
  drag = { kind, k: DRAG_KIND[kind], pid, name, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, on: false, ghost: null, box: null, before: null, raf: 0 };
  document.addEventListener('pointermove', dragMove);
  document.addEventListener('pointerup', dragEnd);
  document.addEventListener('pointercancel', dragCancel);
}
function clearDropMarks() {
  document.querySelectorAll('.drop-over, .drop-before, .drop-after').forEach(el => el.classList.remove('drop-over', 'drop-before', 'drop-after'));
}
function dragMove(e) {
  if (!drag) return;
  drag.x = e.clientX; drag.y = e.clientY;
  if (!drag.on) {
    if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 6) return;
    drag.on = true;
    drag.ghost = h('div', { class: 'drag-ghost' }, '⠿ ', drag.name);
    document.body.append(drag.ghost); document.body.classList.add('dragging');
    document.querySelectorAll(`[${drag.k.item}="${drag.pid}"]`).forEach(el => el.classList.add('drag-src'));
    drag.raf = requestAnimationFrame(dragScroll);
  }
  drag.ghost.style.transform = `translate(${drag.x + 14}px, ${drag.y + 10}px)`;
  dragTarget();
}
function dragTarget() {
  clearDropMarks();
  const under = document.elementFromPoint(drag.x, drag.y);
  const box = under && under.closest(`[${drag.k.box}]`);
  drag.box = box; drag.before = null;
  if (!box) return;
  box.classList.add('drop-over');
  if (!drag.k.order) return;
  const items = [...box.querySelectorAll(`[${drag.k.item}]`)].filter(el => el.dataset[drag.k.key] !== drag.pid);
  const next = items.find(el => { const r = el.getBoundingClientRect(); return drag.y < r.top + r.height / 2; });
  if (next) { drag.before = next.dataset.dropPid; next.classList.add('drop-before'); }
  else if (items.length) items[items.length - 1].classList.add('drop-after');
}
// 拖到捲動區的上下邊緣時自動捲動
function dragScroll() {
  if (!drag || !drag.on) return;
  let el = document.elementFromPoint(drag.x, drag.y);
  while (el && el !== document.body) {
    const st = getComputedStyle(el);
    if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 1) break;
    el = el.parentElement;
  }
  const sc = el && el !== document.body ? el : document.scrollingElement;
  const r = sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
  const edge = 48, sp = drag.y < r.top + edge ? -(r.top + edge - drag.y) : drag.y > r.bottom - edge ? drag.y - (r.bottom - edge) : 0;
  if (sp) { sc.scrollTop += Math.max(-24, Math.min(24, sp / 2)); dragTarget(); }
  drag.raf = requestAnimationFrame(dragScroll);
}
function dragStop() {
  document.removeEventListener('pointermove', dragMove);
  document.removeEventListener('pointerup', dragEnd);
  document.removeEventListener('pointercancel', dragCancel);
  if (drag) { cancelAnimationFrame(drag.raf); if (drag.ghost) drag.ghost.remove(); }
  document.body.classList.remove('dragging');
  document.querySelectorAll('.drag-src').forEach(el => el.classList.remove('drag-src'));
  clearDropMarks();
}
function dragCancel() { dragStop(); drag = null; }
function dragEnd() {
  const d = drag; dragStop(); drag = null;
  if (!d || !d.on) return;
  // 放開後瀏覽器可能補一個 click，不要讓它觸發底下的按鈕
  const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
  document.addEventListener('click', eat, true); setTimeout(() => document.removeEventListener('click', eat, true), 0);
  if (!d.box || !T) return;
  if (d.kind === 'exp') moveExpenseDay(d.pid, +d.box.dataset.expDay);
  else dropPlace(d.pid, +d.box.dataset.dropDay, d.before);
}
function moveExpenseDay(eid, day) {
  const old = T.expenses.get(eid); if (!old || old.kind !== 'expense') return;
  day = Math.max(0, Math.min(T.trip.days, day | 0));
  if ((old.day <= T.trip.days ? old.day : 0) === day) return;
  // 綁定的景點不在新的那天就拿掉（跟記帳表單的規則一樣）
  const place = old.placeId && T.places.get(old.placeId);
  const placeId = place && (!day || effDay(place) === day) ? old.placeId : '';
  const data = { ...old, day, placeId, updatedBy: me.uid, updatedAt: Date.now() };
  const changes = diffExp(old, data);
  writeExpense(eid, data);
  logHistory(eid, 'update', data, changes);
  if (T.expForm && T.expForm.id === eid) { T.expForm.day = day; T.expForm.placeId = placeId; }
  renderAll(true);
  toast(`已把「${old.title || old.cat}」移到${day ? `第 ${day} 天` : '不分天'}${old.placeId && !placeId ? '（原本綁的景點不在這天，已取消綁定）' : ''}`);
}
function dropPlace(pid, day, beforePid) {
  const p = T.places.get(pid); if (!p) return;
  day = Math.max(0, Math.min(T.trip.days, day | 0));
  const from = effDay(p);
  const ids = dayList(day).map(([k]) => k).filter(k => k !== pid);
  let i = beforePid ? ids.indexOf(beforePid) : -1; if (i < 0) i = ids.length;
  ids.splice(i, 0, pid);
  ids.forEach((k, idx) => {
    const q = T.places.get(k);
    if (k === pid) { if (q.order !== idx + 1 || q.day !== day) writePlace(k, { ...q, day, order: idx + 1 }); }
    else if (q.order !== idx + 1) writePlace(k, { ...q, order: idx + 1 });
  });
  renderAll(true);
  if (from !== day) toast(`已把「${p.name}」移到${day ? `第 ${day} 天` : '待安排'}`);
}
function renderCal() {
  const el = $('#cal'); if (!el || T.view !== 'cal') return;
  const top = el.scrollTop; el.textContent = '';
  renderCalBody(el);
  el.scrollTop = top;
}
function renderCalBody(el) {
  const n = T.trip.days;
  if (typeof T.calDay === 'number' && T.calDay > n) T.calDay = null;
  if (T.calDay === 'all') { renderCalAll(el); el.append(wxCredit()); return; }
  if (T.calDay) { renderCalDay(el, T.calDay); return; }
  const total = [...Array(n)].reduce((s, _, i) => s + daySpend(i + 1), 0), undated = daySpend(0);
  el.append(h('div', { class: 'cal-head' },
    h('h2', {}, '行事曆'),
    h('span', { class: 'muted' }, `${n} 天・${T.places.size} 個地點・花費 ${fmtNT(total + undated)}${undated ? `（不分天 ${fmtNT(undated)}）` : ''}`),
    h('span', { class: 'spacer' }),
    allBtn(),
    h('button', { type: 'button', class: 'btn small', onclick: exportICS }, '加到手機行事曆'),
    h('label', { class: 'cal-start' }, '出發日', h('input', { id: 'calStart', type: 'date', class: 'inp', value: T.trip.startDate, onchange: e => writeTrip({ startDate: e.target.value }) }))));
  if (!T.trip.startDate) {
    el.append(h('div', { class: 'note' }, '設定出發日後，會用月曆顯示每一天。'));
    el.append(h('div', { class: 'cal-cols' }, Array.from({ length: n }, (_, i) => calCell(i + 1, null))));
    return;
  }
  const start = new Date(T.trip.startDate + 'T00:00:00');
  const end = new Date(start); end.setDate(end.getDate() + n - 1);
  const key = dt => dt.getFullYear() * 10000 + dt.getMonth() * 100 + dt.getDate();
  const tripDay = new Map();
  for (let i = 0; i < n; i++) { const dt = new Date(start); dt.setDate(dt.getDate() + i); tripDay.set(key(dt), i + 1); }
  const todayKey = key(new Date());
  for (let m = new Date(start.getFullYear(), start.getMonth(), 1); m <= end; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const grid = h('div', { class: 'cal-grid' }, [...'日一二三四五六'].map(w => h('span', { class: 'cal-w' }, w)));
    for (let i = 0; i < m.getDay(); i++) grid.append(h('span', { class: 'cal-cell blank' }));
    const last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    for (let dd = 1; dd <= last; dd++) {
      const dt = new Date(m.getFullYear(), m.getMonth(), dd), d = tripDay.get(key(dt));
      const cell = d ? calCell(d, dt) : h('span', { class: 'cal-cell' }, h('span', { class: 'cal-date' }, h('b', {}, dd)));
      if (key(dt) === todayKey) cell.classList.add('today');
      grid.append(cell);
    }
    el.append(h('section', { class: 'cal-month' }, h('h3', {}, `${m.getFullYear()} 年 ${m.getMonth() + 1} 月`), grid));
  }
  el.append(wxCredit());
}

/* ---------- share / export ---------- */
async function copyToClipboard(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); }
  catch (_) { window.prompt('請複製以下內容：', text); }
}
function shareLink() {
  const url = location.href.split('#')[0] + '#/trip/' + T.id;
  copyToClipboard(url, '連結已複製！朋友打開並用 Google 登入後按「加入」就能一起編');
}
function tripText() {
  const lines = [T.trip.title, ''];
  for (const day of T.sch.days) {
    lines.push(`【第 ${day.d} 天${dayDate(day.d) ? ' ' + dayDate(day.d) : ''}】${MODES[day.mode]}`);
    if (!day.items.length) lines.push('（還沒有安排）');
    for (const it of day.items) {
      if (it.leg) lines.push(`　↓ ${MODES[day.mode]} 約 ${fmtDur(it.leg.min)}（${fmtKm(it.leg.km)}）`);
      lines.push(`${fmtT(it.arrive)} ${it.p.name}　停留 ${fmtDur(it.p.stay)}`);
      if (it.p.note) lines.push('　　備註：' + it.p.note.replace(/\n/g, ' '));
    }
    if (day.pts.length >= 2) lines.push('　導航：' + gmapsUrl(day));
    lines.push('');
  }
  if (T.sch.unsched.length) { lines.push('【待安排】'); T.sch.unsched.forEach(([, p]) => lines.push('・' + p.name)); lines.push(''); }
  lines.push('※ 交通時間為估算，實際以導航為準');
  return lines.join('\n');
}
function copyText() { copyToClipboard(tripText(), '已複製，可以貼到 LINE 或筆記'); }
function download(kind) {
  const base = T.trip.title.replace(/[\\/:*?"<>|]/g, '').trim() || '行程';
  const data = kind === 'json'
    ? JSON.stringify({ format: 'taiwan-trip-plan', version: 2, exportedAt: new Date().toISOString(),
        trip: { title: T.trip.title, startDate: T.trip.startDate, days: T.trip.days, startTime: T.trip.startTime, dayModes: T.trip.dayModes, rates: T.trip.rates, budget: T.trip.budget },
        places: [...T.places.values()].map(({ by, ...p }) => p),
        expenses: [...T.expenses.values()].map(({ by, payer, parts, receipts, ...e }) => ({ ...e, receiptCount: receipts.length, payer: realName(payer), parts: Object.fromEntries(Object.entries(parts).map(([u, v]) => [realName(u), v])) })) }, null, 2)
    : tripText();
  const url = URL.createObjectURL(new Blob([data], { type: kind === 'json' ? 'application/json' : 'text/plain;charset=utf-8' }));
  const a = h('a', { href: url, download: `${base}.${kind}` }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function importFile(e) {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    let obj; try { obj = JSON.parse(r.result); } catch (_) { toast('檔案不是有效的 JSON'); return; }
    const arr = Array.isArray(obj && obj.places) ? obj.places.slice(0, 300) : null;
    if (!arr) { toast('檔案裡找不到地點資料'); return; }
    let n = 0, maxDay = 0;
    for (const raw of arr) {
      const p = normPlace({ ...raw, by: me.uid, createdAt: Date.now() + n });
      if (!p || p.lat < 20 || p.lat > 27.5 || p.lng < 117 || p.lng > 123) continue;
      n++; maxDay = Math.max(maxDay, p.day);
      writePlace(doc(collection(db, 'trips', T.id, 'places')).id, p);
    }
    if (maxDay > T.trip.days) writeTrip({ days: Math.min(14, maxDay) }); else renderAll();
    toast(n ? `已匯入 ${n} 個地點` : '沒有可以匯入的地點');
  };
  r.readAsText(f);
}
