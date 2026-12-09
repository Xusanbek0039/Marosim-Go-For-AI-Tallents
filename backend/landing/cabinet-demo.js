// MarosimGo landing — "Kabinetlar" bo'limi: uchta haqiqiy panelning (frontend-user, frontend-studio, frontend-toyxona)
// brauzerda ishlaydigan nusxasi. Ko'rinish, matnlar va sahifalar panellarning o'zidan olingan; farqi ikkita:
//   * kirish (login) yo'q — har bir panel namunaviy foydalanuvchi nomidan ochiq turadi;
//   * bron qilish yo'q — smenalar va bo'sh kunlar faqat ko'rsatiladi, so'rov yuborilmaydi.
// Qolgan hammasi ishlaydi: menyu, filtrlar, kalendarlar, galereya, yangi marosim, fayl yuklash, xabarlar, grafik va hokazo.
// Ma'lumotlar o'ylab topilgan, faqat shu sahifa xotirasida yashaydi va hech qayerga yuborilmaydi.
// Tanlangan fayllar ham faqat shu sahifada (blob: URL) ko'rsatiladi. Rasmlar: /img/demo (CC0, catalog_assets/SOURCES.txt).
(() => {
  'use strict';
  const stage = document.querySelector('.apps-stage');
  if (!stage) return;
  const box = stage.closest('[data-tabs]'), urlEl = box?.querySelector('.bar [data-url]');

  // ---------- yordamchilar ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const MONTHS_T = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
  const WD = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
  const WD_FULL = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];
  const TODAY = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
  const T = iso(TODAY);
  const rel = (n) => iso(addDays(TODAY, n));
  const wdi = (s) => (parse(s).getDay() + 6) % 7;
  const fdate = (s) => { const d = parse(s); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
  const money = (n) => `${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;
  const ym = (s) => s.slice(0, 7);
  const ymShift = (k, n) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const ymLabel = (k) => { const [y, m] = k.split('-').map(Number); return `${MONTHS_T[m - 1]} ${y}`; };
  const monthCells = (k) => {
    const [y, m] = k.split('-').map(Number), first = new Date(y, m - 1, 1), n = new Date(y, m, 0).getDate();
    const cells = Array((first.getDay() + 6) % 7).fill(null);
    for (let d = 1; d <= n; d++) cells.push(iso(new Date(y, m - 1, d)));
    return cells;
  };
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
  const initials = (s) => String(s).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
  const IMG = (k, n) => `/img/demo/${k}-${pad(n)}.webp`;
  const setP = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
  const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const maskPhone = (raw) => { const d = String(raw).replace(/\D/g, '').slice(-9); return d.length === 9 ? `+998 ${d.slice(0, 2)} *** ** ${d.slice(7)}` : null; };
  let uid = 100; const nid = (p) => `${p}-${++uid}`;

  // lucide ikonlari (panellar lucide-react ishlatadi) — shu yerda inline, tashqi so'rovsiz
  const P = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
    wand: '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.720l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/>',
    shirt: '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.150a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
    building: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    calcheck: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    msg: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    crown: '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.020 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/><circle cx="12" cy="12" r="4"/>',
    user: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    upright: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    folder: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
    film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M3 7.5h4M3 12h18M3 16.5h4M17 3v18M17 7.5h4M17 16.5h4"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
    list: '<path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13"/>',
    door: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    settings: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  };
  const I = (n, c = '') => `<svg class="rp-i${c ? ' ' + c : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

  // ---------- umumiy bo'laklar (panellardagi komponentlar bilan bir xil) ----------
  const title = (h, p, right = '') => `<div class="rp-title"><div><h1>${h}</h1>${p ? `<p>${p}</p>` : ''}</div>${right}</div>`;
  const back = (to, label) => `<button class="rp-back" data-act="go" data-to="${to}">${I('back', 'sm')} ${label}</button>`;
  const badge = (tone, t) => `<span class="rp-badge t-${tone}">${t}</span>`;
  const stats = (r, c, l, light) => `<span class="rp-stats${light ? ' light' : ''}"><span>${I('star', 'sm star')}${r ? r.toFixed(1) : '—'} <em>(${c})</em></span><span>${I('heart', 'sm heart')}${l}</span></span>`;
  const field = (label, input, hint = '') => `<div class="rp-field"><label>${label}</label>${input}${hint ? `<small>${hint}</small>` : ''}</div>`;
  const wdHead = (off = []) => WD.map((w, i) => `<div class="rp-wd${off.includes(i) ? ' off' : i >= 5 ? ' we' : ''}">${w}</div>`).join('');
  const mnav = (key, k) => `<div class="rp-mnav"><button class="rp-sq" data-act="month" data-k="${key}" data-n="-1" aria-label="Oldingi oy">${I('left')}</button><p>${ymLabel(k)}</p><button class="rp-sq" data-act="month" data-k="${key}" data-n="1" aria-label="Keyingi oy">${I('right')}</button></div>`;
  const seg = (path, cur, opts, label, act = `data-act="set" data-k="${path}"`) => `<div class="rp-seg glass" role="group" aria-label="${label}">${opts.map(([v, t, ic]) => `<button ${act} data-v="${v}" aria-pressed="${String(cur) === String(v)}">${ic ? I(ic) : ''}${t}</button>`).join('')}</div>`;
  const empty = (ic, h, p, btn = '') => `<div class="rp-empty"><span>${I(ic, 'lg')}</span><h3>${h}</h3><p>${p}</p>${btn}</div>`;
  const actions = (ok) => `<div class="rp-row" style="justify-content:flex-end"><button type="button" class="rp-btn ghost" data-act="close">Bekor qilish</button><button class="rp-btn primary">${ok}</button></div>`;
  const icoBox = (ic, g) => `<span class="${g}" style="width:40px;height:40px;border-radius:12px;display:grid;place-items:center;color:#fff;flex:none">${I(ic)}</span>`;
  const STATUS = { DRAFT: ['Qoralama', 'neutral'], UPLOADING: ['Yuklanmoqda', 'warning'], PROCESSING: ['Qayta ishlanmoqda', 'brand'], READY: ['Tayyor', 'success'], ARCHIVED: ['Arxiv', 'neutral'] };
  const stBadge = (s) => badge(STATUS[s][1], STATUS[s][0]);
  const tile = (set, i, m) => `<button class="rp-tile" data-act="view" data-set="${set}" data-i="${i}" aria-label="${esc(m.title)}${m.video ? ', video' : ''}">
      ${m.kind === 'video' && m.blob ? `<video src="${m.src}" muted preload="metadata"></video>` : `<img src="${m.src}" alt="" loading="lazy">`}
      ${m.video ? `<span class="pl"><b>${I('play')}</b></span>${m.video !== '—' ? `<span class="dur">${m.video}</span>` : ''}` : ''}${m.fresh ? '<span class="new">Yangi</span>' : ''}<span class="wm">MarosimGo</span></button>`;
  const delTile = (set, i, m, act) => `<div style="position:relative">${tile(set, i, m)}<button class="rp-sq" data-act="${act}" data-i="${i}" aria-label="O‘chirish" style="position:absolute;top:6px;right:6px;background:rgb(0 0 0/.45);color:#fff;width:30px;height:30px">${I('trash', 'sm')}</button></div>`;
  const REGIONS = { TASHKENT_CITY: 'Toshkent shahri', TASHKENT: 'Toshkent viloyati', SAMARKAND: 'Samarqand viloyati', BUKHARA: 'Buxoro viloyati', FERGANA: 'Farg‘ona viloyati', ANDIJAN: 'Andijon viloyati' };
  const regionOpts = (cur, all = 'Barcha hududlar') => (all ? `<option value="">${all}</option>` : '') + Object.entries(REGIONS).map(([k, v]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${v}</option>`).join('');
  const SHIFTS = [{ k: 'nahor', l: 'Nahor', s: '06:00', t: '06:00–10:00' }, { k: 'kun', l: 'Kunduzgi', s: '12:00', t: '12:00–16:00' }, { k: 'kech', l: 'Kechki', s: '18:00', t: '18:00–23:00' }];
  const FAMILIES = ['Karimovlar', 'Rahimovlar', 'Yusupovlar', 'Tursunovlar', 'Nazarovlar', 'Ergashevlar', 'Qodirovlar', 'Saidovlar', 'Aliyevlar', 'Usmonovlar'];
  const TYPES = ['Nikoh to‘yi', 'Fotiha', 'Beshik to‘yi', 'Sunnat to‘yi', 'Qiz bazmi', 'Kelin salom', 'Yubiley'];

  // ---------- namuna ma'lumotlari ----------
  const MEDIA = [
    { title: 'Kelin salom', video: '04:12' }, { title: 'Nikoh o‘qilishi' }, { title: 'Birinchi raqs', video: '03:48' }, { title: 'Mehmonlar' },
    { title: 'Fotosessiya' }, { title: 'To‘y kechasi', video: '12:30' }, { title: 'Oila davrasi' }, { title: 'Qisqa film', video: '02:05' },
  ].map((m, i) => ({ ...m, src: IMG('gallery', i + 1) }));
  const media = (ids) => ids.map((i) => ({ ...MEDIA[i] }));
  const VENUES = [
    { id: 'gulshan-saroyi', name: 'Gulshan saroyi', region: 'TASHKENT_CITY', addr: 'Yunusobod tumani, Bog‘ishamol ko‘chasi 12', phone: '+998 90 000 01 01', img: 1, photos: [1, 2, 5], r: 4.9, rc: 38, likes: 214,
      halls: [{ id: 'h1', name: 'Katta zal', cap: 600, price: 185000 }, { id: 'h2', name: 'Kumush zal', cap: 250, price: 160000 }],
      about: 'Ikki zal, alohida kelin xonasi, 200 o‘rinli avtoturargoh. Milliy va Yevropa taomlari.' },
    { id: 'bahor-koshonasi', name: 'Bahor koshonasi', region: 'TASHKENT_CITY', addr: 'Chilonzor tumani, Bunyodkor ko‘chasi 41', phone: '+998 90 000 02 02', img: 2, photos: [2, 3, 6], r: 4.7, rc: 21, likes: 133,
      halls: [{ id: 'h1', name: 'Asosiy zal', cap: 400, price: 150000 }], about: 'Shahar markazida, yozgi ayvon va jonli musiqa uchun sahna.' },
    { id: 'zarafshon', name: 'Zarafshon to‘yxonasi', region: 'SAMARKAND', addr: 'Samarqand sh., Universitet xiyoboni 8', phone: '+998 90 000 03 03', img: 3, photos: [3, 4, 7], r: 4.8, rc: 45, likes: 260,
      halls: [{ id: 'h1', name: 'Oltin zal', cap: 500, price: 140000 }, { id: 'h2', name: 'Feruza zal', cap: 200, price: 120000 }], about: 'Sharqona naqshli ikki zal va keng bog‘.' },
    { id: 'afsona-saroyi', name: 'Afsona saroyi', region: 'BUKHARA', addr: 'Buxoro sh., Mustaqillik ko‘chasi 23', phone: '+998 90 000 04 04', img: 4, photos: [4, 1, 8], r: 4.6, rc: 17, likes: 98,
      halls: [{ id: 'h1', name: 'Shohona zal', cap: 700, price: 135000 }], about: 'Viloyatdagi eng katta zallardan biri, 700 mehmongacha.' },
    { id: 'lola-bogi', name: 'Lola bog‘i', region: 'FERGANA', addr: 'Marg‘ilon sh., Bog‘bon ko‘chasi 5', phone: '+998 90 000 05 05', img: 6, photos: [6, 5, 2], r: 4.8, rc: 29, likes: 176,
      halls: [{ id: 'h1', name: 'Bog‘ zali', cap: 350, price: 110000 }], about: 'Bog‘ ichidagi zal, ochiq havoda fotosessiya uchun joy.' },
    { id: 'navruz-koshonasi', name: 'Navro‘z koshonasi', region: 'TASHKENT', addr: 'Qibray tumani, Bahor ko‘chasi 2', phone: '+998 90 000 06 06', img: 7, photos: [7, 8, 3], r: 4.5, rc: 12, likes: 64,
      halls: [{ id: 'h1', name: 'Yozgi zal', cap: 300, price: 130000 }, { id: 'h2', name: 'Katta zal', cap: 550, price: 150000 }], about: 'Shahar tashqarisida, keng hovli va favvorali bog‘.' },
  ];
  const STUDIOS = [
    { id: 'oydin-studio', name: 'Oydin Studio', region: 'TASHKENT_CITY', addr: 'Mirzo Ulug‘bek tumani, Buyuk Ipak yo‘li 77', img: 1, pf: [1, 2, 3, 4], r: 4.9, rc: 52, likes: 310, desc: 'To‘y va fotiha marosimlarini 4K video va jonli fotosessiya bilan suratga olamiz. Montaj 10 kunda.' },
    { id: 'kino-lahza', name: 'Kino Lahza', region: 'TASHKENT_CITY', addr: 'Yakkasaroy tumani, Shota Rustaveli ko‘chasi 15', img: 2, pf: [5, 6, 1, 3], r: 4.8, rc: 34, likes: 205, desc: 'Kinematografik to‘y filmlari: dron, ikki kamera va professional ovoz yozish.' },
    { id: 'nur-media', name: 'Nur Media', region: 'SAMARKAND', addr: 'Samarqand sh., Rudakiy ko‘chasi 40', img: 3, pf: [2, 4, 6, 5], r: 4.7, rc: 19, likes: 122, desc: 'Samarqanddagi marosimlar uchun foto va video, chop etilgan albomlar.' },
    { id: 'zamon-foto', name: 'Zamon Foto', region: 'FERGANA', addr: 'Farg‘ona sh., Al-Farg‘oniy ko‘chasi 9', img: 4, pf: [3, 1, 5, 2], r: 4.6, rc: 11, likes: 70, desc: 'Fotosessiya, kelin-kuyov portretlari va oilaviy suratlar.' },
    { id: 'baxt-video', name: 'Baxt Video', region: 'BUKHARA', addr: 'Buxoro sh., Navoiy shoh ko‘chasi 30', img: 5, pf: [6, 2, 4, 1], r: 4.7, rc: 23, likes: 140, desc: 'Marosimning to‘liq videosi va 3 daqiqalik qisqa film.' },
    { id: 'lahzalar', name: 'Lahzalar studiyasi', region: 'TASHKENT', addr: 'Zangiota tumani, Yoshlik ko‘chasi 3', img: 6, pf: [4, 5, 3, 6], r: 4.5, rc: 8, likes: 41, desc: 'Kichik marosimlar uchun qulay paketlar: beshik to‘yi, muchal, yubiley.' },
  ];
  const GARMENTS = [
    ['kelinlik-01-oq-malika', 'Oq malika'], ['kelinlik-02-pari', 'Pari'], ['kelinlik-03-nafis-atlas', 'Nafis atlas'], ['kuyov-04-qora-frak', 'Qora frak'],
    ['kuyov-05-qora-frak-atlas', 'Atlas yoqali frak'], ['kuyov-06-toq-kok-kostyum', 'To‘q ko‘k kostyum'], ['kuyov-07-qora-smoking', 'Qora smoking'], ['kuyov-08-zardozi-chopon', 'Zardo‘zi to‘n'],
  ].map(([f, name]) => ({ src: `/img/demo/garment-${f}.webp`, title: name, cat: f.split('-')[0] }));
  // foydalanuvchi katalogida smena bandligi: sana va zalga bog'liq, har safar bir xil chiqadi
  const uBusy = (v, h, d, k) => hash(`${v.id}|${h.id}|${d}|${k}`) < (wdi(d) >= 4 ? 0.62 : 0.34);
  const firstSaturday = (() => { let d = addDays(TODAY, 7); while (d.getDay() !== 6) d = addDays(d, 1); return iso(d); })();
  const leftTxt = (until) => {
    const ms = until - Date.now(); if (ms <= 0) return 'muddati tugadi';
    const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5);
    return d ? `${d} kun ${h} soat qoldi` : `${h || 1} soat qoldi`;
  };

  // ---------- uch panelda bir xil sahifalar ----------
  function chatPage(A, sub) {
    const st = A.st, th = st.threads.find((t) => t.id === st.thread) || st.threads[0];
    return title('Xabarlar', sub) + `<div class="glass rp-card p0"><div class="rp-chat">
      <aside aria-label="Suhbatlar">${st.threads.map((t) => `<button data-act="set" data-k="thread" data-v="${t.id}" aria-current="${t === th}"><span class="rp-av">${initials(t.name)}</span><div><b>${esc(t.name)}</b><small>${esc(t.msgs.at(-1)?.t || 'Yangi suhbat')}</small></div></button>`).join('')}</aside>
      <div class="rp-msgs" aria-label="${esc(th.name)}"><div class="h"><span class="rp-av">${initials(th.name)}</span><div><b>${esc(th.name)}</b><small class="muted" style="display:block;font-size:12px">${th.sub}</small></div></div>
        <div class="b" data-scroll>${th.msgs.length ? th.msgs.map((m) => `<div class="rp-msg${m.me ? ' me' : ''}">${esc(m.t)}<small>${m.at}</small></div>`).join('') : '<p class="rp-note" style="margin:auto">Hali xabar yo‘q. Birinchi bo‘lib yozing.</p>'}${th.typing ? '<div class="rp-msg"><span class="rp-think"><i></i><i></i><i></i></span></div>' : ''}</div>
        <form data-form="send" data-id="${th.id}"><input class="rp-in" name="t" placeholder="Xabar yozing…" autocomplete="off" aria-label="Xabar" required maxlength="500"><button class="rp-btn primary" aria-label="Yuborish">${I('send')}</button></form>
      </div></div></div>`;
  }
  const FAQ = {
    user: [['Marosim videosini qanday ko‘raman?', 'Studiya marosimni ochib, sizni ega sifatida taklif qiladi. Taklifni qabul qilsangiz, papka "Mening marosimlarim"da paydo bo‘ladi.'],
      ['Yaqinlarimga qanday ko‘rsataman?', 'Papkani oching va "Ruxsat berish" tugmasini bosing: ism, telefon va muddatni tanlang. Muddat tugagach ruxsat o‘zi yopiladi.'],
      ['Videoni yuklab olsa bo‘ladimi?', 'Asl faylni yuklab olish va MarosimGo belgisisiz ko‘rish Premium obunada ochiladi.'],
      ['To‘yxona bo‘sh kunlarini qayerdan ko‘raman?', '"To‘yxonalar" bo‘limida sanani tanlang — o‘sha kuni bo‘sh smenasi bor to‘yxonalar chiqadi.']],
    studio: [['Marosimga mijozni qanday qo‘shaman?', 'Marosimni oching va ega telefon raqamini kiriting — mijozga taklif boradi.'],
      ['Qanday fayllarni yuklash mumkin?', 'Video (MP4, MOV) va suratlar (JPG, PNG, WebP). Katta fayllar bo‘lib-bo‘lib yuklanadi.'],
      ['Grafik mijozlarga ko‘rinadimi?', 'Ha, bo‘sh kunlaringiz studiya profilida ko‘rinadi. Ichki izohlar faqat sizga ko‘rinadi.']],
    venue: [['Smena vaqtlarini qanday o‘zgartiraman?', 'Jadval sahifasida "Smenalar" tugmasini bosing.'],
      ['Smenani qanday yopaman?', 'Kalendarda kunni tanlang va bo‘sh smenada "Yopish" ni bosing — mijozlar uni band deb ko‘radi.'],
      ['Jamoaga kimni qo‘sha olaman?', 'Menejer yoki administratorni telefon raqami orqali taklif qilasiz.']],
  };
  function helpPage(A) {
    const st = A.st;
    return title('Yordam', 'Ko‘p beriladigan savollar va qo‘llab-quvvatlash') + `<div class="rp-grid2" style="align-items:start">
      <div class="glass rp-card"><h2 style="margin-bottom:6px">Savol-javob</h2><div class="rp-faq">${FAQ[A.name].map(([q, a], i) => `<div class="${st.faq === i ? 'open' : ''}"><button data-act="faq" data-i="${i}" aria-expanded="${st.faq === i}">${q}${I('right')}</button>${st.faq === i ? `<p>${a}</p>` : ''}</div>`).join('')}</div></div>
      <form class="glass rp-card rp-col" data-form="help"><h2>Yordam so‘rash</h2>
        ${field('Mavzu', '<input class="rp-in" name="s" required placeholder="Masalan: video ochilmayapti">')}
        ${field('Xabar', '<textarea class="rp-in" name="m" required placeholder="Muammoni qisqacha yozing"></textarea>')}
        <button class="rp-btn primary" style="align-self:flex-start">${I('send')} Yuborish</button></form></div>`;
  }
  function profilePage(A) {
    const w = A.who;
    return title('Profil', 'Shaxsiy ma’lumotlaringiz') + `<form class="glass rp-card rp-col" data-form="profile" style="gap:16px">
      <div class="rp-row"><span class="rp-av sq">${initials(w.name)}</span><div><h2>${esc(w.name)}</h2><p class="rp-note">${w.role} · ${w.phone}</p></div></div>
      <div class="rp-grid2">${field('Ism', `<input class="rp-in" name="first" value="${esc(w.name.split(' ')[0])}" required maxlength="30">`)}${field('Familiya', `<input class="rp-in" name="last" value="${esc(w.name.split(' ').slice(1).join(' '))}" maxlength="30">`)}
        ${field('Telefon', `<input class="rp-in" value="${w.phone}" disabled>`, 'Raqam kirish uchun ishlatiladi va o‘zgartirilmaydi')}${field('Manzil', `<input class="rp-in" name="city" value="${esc(w.city)}" placeholder="Masalan: Toshkent" maxlength="60">`)}</div>
      <button class="rp-btn primary" style="align-self:flex-start">${I('check')} Saqlash</button></form>`;
  }
  function plansPage(h, p, free, pro, cta) {
    const li = (ok, t) => `<li class="${ok ? 'yes' : 'no'}">${I(ok ? 'check' : 'x')}${t}</li>`;
    return title(h, p) + `<div class="glass rp-card rp-col" style="gap:18px"><div class="rp-plan">
      <div><div class="rp-row" style="justify-content:space-between"><h3>Bepul</h3>${badge('neutral', 'Hozirgi')}</div><ul>${free.map(([ok, t]) => li(ok, t)).join('')}</ul></div>
      <div class="pro"><div class="rp-row" style="justify-content:space-between"><h3>Premium</h3>${badge('brand', I('crown', 'xs') + ' Tavsiya')}</div><ul>${pro.map((t) => li(true, t)).join('')}</ul></div></div>
      <div class="rp-row" style="flex-wrap:wrap"><button class="rp-btn primary" data-act="premium">${I('crown')} ${cta}</button><span class="rp-demo">${I('info', 'xs')} Namunada to‘lov qilinmaydi</span></div></div>`;
  }
  const COMMON_SUBMIT = {
    send(A, v, f) {
      const th = A.st.threads.find((t) => t.id === f.dataset.id), t = v.t.trim();
      if (!th || !t) return false;
      th.msgs.push({ me: true, t, at: nowHM() });
      th.typing = true;
      setTimeout(() => { th.typing = false; th.msgs.push({ me: false, t: A.reply, at: nowHM() }); render(A); }, 1400);
      A.refocus = '[name=t]';
    },
    help(A, v, f) { f.reset(); toast(A, 'Murojaatingiz qabul qilindi. Namunada u hech qayerga yuborilmaydi.'); return false; },
    profile(A, v) { const n = `${v.first.trim()} ${(v.last || '').trim()}`.trim(); if (n) A.who.name = n; A.who.city = v.city || ''; paintWho(A); toast(A, 'Profil saqlandi'); },
  };

  // =====================================================================
  // 01 — OILA (frontend-user)
  // =====================================================================
  const USER = {
    name: 'user', cls: 'rp-user', host: 'userlogin.marosimgo.uz', label: 'Oila kabineti',
    who: { name: 'Aziza Karimova', role: 'Shaxsiy kabinet', phone: '+998 90 *** ** 67', city: 'Toshkent' },
    reply: 'Rahmat, xabaringizni oldik! Tez orada javob beramiz. (Bu namunaviy javob.)',
    groups: [
      ['Asosiy', [['home', 'Mening marosimlarim', 'home', 'Marosimlar'], ['ai-reja', 'AI reja', 'sparkles'], ['ai-studio', 'AI Studio', 'wand', 'AI Studio', 'AI'], ['kiyib', 'Kiyib ko‘rish', 'shirt', 'Kiyimlar']]],
      ['Katalog', [['toyxonalar', 'To‘yxonalar', 'building'], ['studiyalar', 'Studiyalar', 'camera'], ['bronlarim', 'Bronlarim', 'calcheck']]],
      ['Shaxsiy', [['xabarlar', 'Xabarlar', 'msg'], ['obuna', 'Obuna', 'crown'], ['yordam', 'Yordam', 'help'], ['profil', 'Profil', 'user']]],
    ],
    st: {
      view: 'home', cer: null, venue: null, studio: null, faq: 0, plan: null,
      f: { date: firstSaturday, region: '', guests: '', q: '', sq: '', sregion: '', cat: 'all' },
      p: { type: 'Nikoh to‘yi', guests: '300', budget: '180000000', region: 'TASHKENT_CITY' },
      vm: ym(firstSaturday), vday: firstSaturday, sm: ym(T),
      invites: [{ id: 'ali-laylo', name: 'Ali & Laylo to‘yi', type: 'Nikoh to‘yi', date: rel(-3), studio: 'Kino Lahza', status: 'PROCESSING', media: media([4, 6, 1, 7]) }],
      cers: [
        { id: 'aziza-javohir', name: 'Aziza & Javohir to‘yi', type: 'Nikoh to‘yi', date: rel(-24), studio: 'Oydin Studio', role: 'owner', status: 'READY', media: media([0, 1, 2, 3, 4, 5, 6, 7]),
          viewers: [{ name: 'Malika opa', phone: '+998 90 *** ** 12', until: Date.now() + 2.6 * 864e5 }, { name: 'Dilshod aka', phone: '+998 93 *** ** 45', until: Date.now() + 6.2 * 864e5 }] },
        { id: 'fotiha-marosimi', name: 'Fotiha marosimi', type: 'Fotiha', date: rel(-71), studio: 'Kino Lahza', role: 'owner', status: 'READY', media: media([1, 3, 4, 6]), viewers: [] },
        { id: 'dilnoza-sardor', name: 'Dilnoza & Sardor', type: 'Nikoh to‘yi', date: rel(-6), studio: 'Nur Media', role: 'viewer', status: 'READY', media: media([2, 5, 7, 0]), until: Date.now() + 1.8 * 864e5 },
      ],
      threads: [
        { id: 'oydin-studio', name: 'Oydin Studio', sub: 'Foto va video studiya', msgs: [{ me: false, t: 'Assalomu alaykum, Aziza! To‘y videongiz montajdan chiqdi va papkangizga yuklandi.', at: '10:24' }, { me: true, t: 'Rahmat katta! Hozir ko‘raman.', at: '10:31' }, { me: false, t: 'Qisqa filmni ham ertaga qo‘shamiz.', at: '10:33' }] },
        { id: 'kino-lahza', name: 'Kino Lahza', sub: 'Foto va video studiya', msgs: [{ me: false, t: 'Fotiha suratlarini qayta ishlash tugadi.', at: 'Kecha' }] },
      ],
      thread: 'oydin-studio',
    },
    path(st) {
      if (st.view === 'home' && st.cer) return `/marosim/${st.cer}`;
      if (st.view === 'toyxonalar' && st.venue) return `/toyxonalar/${st.venue}`;
      if (st.view === 'studiyalar' && st.studio) return `/studiyalar/${st.studio}`;
      return { home: '/', 'ai-reja': '/ai-reja', 'ai-studio': '/ai-studio', kiyib: '/kiyib-korish', toyxonalar: '/toyxonalar', studiyalar: '/studiyalar', bronlarim: '/bronlarim', xabarlar: '/xabarlar', obuna: '/obuna', yordam: '/yordam', profil: '/profile' }[st.view];
    },
    items(set) {
      const [k, id] = set.split(':'), st = this.st;
      if (k === 'cer') return st.cers.find((c) => c.id === id)?.media || [];
      if (k === 'venue') { const v = VENUES.find((x) => x.id === id); return v.photos.map((n, i) => ({ src: IMG('halls', n), title: `${v.name} — ${i + 1}-rasm` })); }
      if (k === 'studio') { const s = STUDIOS.find((x) => x.id === id); return s.pf.map((n, i) => ({ src: IMG('portfolio', n), title: `${s.name} — ${i + 1}-ish` })); }
      return [];
    },
    pages: {
      home(st) {
        if (st.cer) return userCeremony(st);
        const tiles = [
          ['ai-studio', 'AI Fashion Studio', 'Kiyimni jonli kamerada sun’iy intellekt yordamida o‘zingizda ko‘ring', 'wand', 'featured'],
          ['ai-reja', 'AI Maslahatchi', 'Reja, byudjet va platformadagi real xizmatlar bo‘yicha tavsiyalar', 'sparkles', 'g-amber'],
          ['toyxonalar', 'To‘yxonalar', 'Sanani tanlang — bo‘sh smenasi bor to‘yxonalar chiqadi', 'building', 'g-emerald'],
          ['studiyalar', 'Studiyalar', 'Foto va video studiyalar ishlari, baholari va bo‘sh kunlari', 'camera', 'g-violet'],
        ].map(([to, t, d, ic, g]) => `<button class="rp-quick glass${g === 'featured' ? ' featured' : ''}" data-act="go" data-to="${to}"><span class="top"><span class="ico ${g === 'featured' ? '' : g}">${I(ic, 'lg')}</span>${I('upright', 'arrow')}</span><span><b>${t}</b><small>${d}</small></span></button>`).join('');
        const own = st.cers.filter((c) => c.role === 'owner'), shared = st.cers.filter((c) => c.role === 'viewer');
        const folder = (c) => `<article class="rp-folder glass rp-lift">
            <div class="head"><span class="ico ${c.role === 'owner' ? 'g-folder' : 'g-blue'}">${I('folder', 'lg')}</span><span class="rp-row" style="gap:6px">${stBadge(c.status)}${c.role === 'owner' ? `<button class="rp-sq" data-act="rename" data-id="${c.id}" aria-label="Nomini o‘zgartirish">${I('pencil', 'sm')}</button>` : ''}</span></div>
            <div><p class="t">${esc(c.name)}</p><p class="d">${fdate(c.date)} · ${esc(c.studio)}</p></div>
            <p class="meta"><span>${I('image', 'xs')} ${c.media.length} ta media</span>${c.role === 'owner' ? `<span>${I('users', 'xs')} ${c.viewers.length} ko‘ruvchi</span>` : `<span>${I('clock', 'xs')} ${leftTxt(c.until)}</span>`}</p>
            <button class="rp-link" data-act="openCer" data-id="${c.id}">Papkani ochish ${I('right')}</button></article>`;
        return title(`Xush kelibsiz, ${esc(USER.who.name.split(' ')[0])}!`, 'Marosimingizni rejalashtiring, kiyimlarni AI’da kiyib ko‘ring va barcha lahzalarni bir joyda saqlang.')
          + `<div class="rp-grid4">${tiles}</div>`
          + (st.invites.length ? `<div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between"><h2>Yangi takliflar</h2>${badge('brand', st.invites.length)}</div>
              ${st.invites.map((v) => `<div class="rp-invite"><span class="rp-av">${initials(v.studio)}</span><div><b>${esc(v.name)}</b><small>${esc(v.studio)} sizni marosim egasi sifatida taklif qildi · ${fdate(v.date)}</small></div>
                <button class="rp-btn outline sm" data-act="invite" data-id="${v.id}" data-ok="0">Rad etish</button><button class="rp-btn primary sm" data-act="invite" data-id="${v.id}" data-ok="1">${I('check')} Qabul qilish</button></div>`).join('')}</div>` : '')
          + `<div class="rp-col"><div class="rp-grouph"><h2>Mening to‘yim <span>· ${own.length}</span></h2><p>Siz egasi bo‘lgan marosimlar</p></div><div class="rp-grid3">${own.map(folder).join('')}</div></div>`
          + `<div class="rp-col"><div class="rp-grouph"><h2>Menga ruxsat berilganlar <span>· ${shared.length}</span></h2><p>Yaqinlaringiz ulashgan marosimlar</p></div><div class="rp-grid3">${shared.map(folder).join('')}</div></div>`;
      },
      'ai-reja'(st) {
        const p = st.p;
        let out = title('AI marosim rejasi', 'Marosim GO AI Maslahatchisi bilan reja, byudjet va platformadagi real xizmatlar')
          + `<form class="glass rp-card rp-col" data-form="plan" style="gap:16px"><div class="rp-row">${icoBox('sparkles', 'g-amber')}<div><h2>Yangi reja</h2><p class="rp-note">Javoblaringiz asosida reja va taxminiy byudjet tuziladi</p></div></div>
            <div class="rp-grid4">${field('Marosim turi', `<select class="rp-in" name="type">${TYPES.map((t) => `<option${t === p.type ? ' selected' : ''}>${t}</option>`).join('')}</select>`)}
              ${field('Mehmonlar soni', `<input class="rp-in" name="guests" type="number" min="20" max="2000" step="10" value="${p.guests}" required>`)}
              ${field('Umumiy byudjet (so‘m)', `<input class="rp-in" name="budget" type="number" min="5000000" step="1000000" value="${p.budget}" required>`)}
              ${field('Hudud', `<select class="rp-in" name="region">${regionOpts(p.region, 'Farqi yo‘q')}</select>`)}</div>
            <button class="rp-btn primary" style="align-self:flex-start"${st.plan === 'thinking' ? ' disabled' : ''}>${I('sparkles')} Reja tuzish</button></form>`;
        if (st.plan === 'thinking') out += `<div class="glass rp-card rp-row"><span class="rp-think"><i></i><i></i><i></i></span><p>AI Maslahatchi rejangizni tuzmoqda…</p></div>`;
        else if (st.plan) {
          const { budget, guests, region, type } = st.plan;
          const parts = [['To‘yxona va taomlar', 0.52], ['Kiyim va go‘zallik', 0.12], ['Foto va video', 0.1], ['Bezak va gullar', 0.08], ['Musiqa va boshlovchi', 0.07], ['Taklifnoma va sovg‘alar', 0.06], ['Kutilmagan xarajatlar', 0.05]];
          const per = budget * 0.52 / guests;
          const recs = VENUES.flatMap((v) => v.halls.map((h) => ({ v, h }))).filter(({ v, h }) => h.cap >= guests && h.price <= per && (!region || v.region === region)).sort((a, b) => b.h.price - a.h.price).slice(0, 3);
          out += `<div class="rp-grid2" style="align-items:start"><div class="glass rp-card rp-col"><h2>Taxminiy byudjet · ${esc(type)}</h2><p class="rp-note">${guests} mehmon · jami ${money(budget)} · to‘yxona uchun bir mehmonga ~${money(per)}</p>
              <div class="rp-bars">${parts.map(([t, k]) => `<div class="rp-bar"><div><span>${t}</span><b>${money(budget * k)}</b></div><div class="rp-prog"><i style="width:${k / 0.52 * 100}%"></i></div></div>`).join('')}</div></div>
            <div class="rp-col"><div class="glass rp-card rp-col"><h2>Mos to‘yxonalar</h2>${recs.length ? recs.map(({ v, h }) => `<button class="rp-invite" data-act="openVenue" data-id="${v.id}" style="text-align:left"><img src="${IMG('halls', v.img)}" alt="" style="width:56px;height:56px;border-radius:14px;object-fit:cover"><div><b>${esc(v.name)} · ${esc(h.name)}</b><small>${h.cap} kishigacha · ${money(h.price)}</small></div>${I('right')}</button>`).join('') : '<p class="rp-note">Bu byudjet va mehmonlar soniga mos zal topilmadi — byudjetni oshiring yoki hududni o‘zgartiring.</p>'}</div>
              <div class="glass rp-card rp-col"><h2>Reja</h2>${[['6 oy oldin', 'To‘yxona va sanani tanlash'], ['4 oy oldin', 'Studiya va boshlovchini kelishish'], ['2 oy oldin', 'Kiyimlar — AI Studio’da kiyib ko‘ring'], ['1 oy oldin', 'Taklifnomalar va mehmonlar ro‘yxati'], ['1 hafta oldin', 'Yakuniy reja va to‘lovlar']].map(([w, t]) => `<div class="rp-row"><span class="rp-badge t-brand" style="min-width:96px;justify-content:center">${w}</span><span>${t}</span></div>`).join('')}</div></div></div>`;
        }
        return out;
      },
      'ai-studio'() {
        return title('MarosimGo AI Fashion Studio', 'Jonli kamerada kiyimni sun’iy intellekt yordamida o‘zingizda ko‘ring')
          + `<div class="rp-hero"><h2>Kiyimni kiymasdan ko‘ring</h2><p>Kamerani yoqing va kiyimni tanlang — AI uni harakatingizga moslab ustingizda ko‘rsatadi. Kelinlik, kuyov liboslari va milliy to‘nlar.</p>
             <button class="rp-btn" data-act="camera">${I('camera')} Kamerani yoqish</button></div>
            <div class="rp-grid3">${[['shirt', 'Kiyimni tanlang', 'Katalogdan kelinlik yoki kuyov libosini tanlang'], ['camera', 'Kamerani yoqing', 'Telefon yoki kompyuter kamerasi yetarli'], ['sparkles', 'Ko‘ring va saqlang', 'Suratga oling va yaqinlaringizga ulashing']].map(([ic, t, d], i) => `<div class="glass rp-card rp-col"><span class="rp-badge t-brand" style="align-self:flex-start">${i + 1}-qadam</span><div class="rp-row">${I(ic, 'lg')}<h3>${t}</h3></div><p class="rp-note">${d}</p></div>`).join('')}</div>
            <div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between"><h2>Mashhur kiyimlar</h2><button class="rp-link" data-act="go" data-to="kiyib">Barchasi ${I('right')}</button></div>
              <div class="rp-grid4">${[0, 1, 4, 7].map(garmentCard).join('')}</div></div>`;
      },
      kiyib(st) {
        const list = GARMENTS.map((g, i) => [g, i]).filter(([g]) => st.f.cat === 'all' || g.cat === st.f.cat);
        return title('Virtual kiyib ko‘rish', 'Kiyimni tanlang va jonli kamerada o‘zingizda ko‘ring')
          + `<div>${seg('f.cat', st.f.cat, [['all', 'Barchasi'], ['kelinlik', 'Kelinlik'], ['kuyov', 'Kuyov']], 'Kiyim kategoriyalari')}</div>`
          + `<div class="rp-grid4">${list.map(([, i]) => garmentCard(i)).join('')}</div>`;
      },
      toyxonalar(st) {
        if (st.venue) return userVenue(st);
        const f = st.f, date = f.date < T ? T : f.date, g = +f.guests || 0, q = f.q.trim().toLowerCase();
        const rows = VENUES.filter((v) => (!f.region || v.region === f.region) && (!q || `${v.name} ${v.addr}`.toLowerCase().includes(q)))
          .map((v) => {
            const halls = v.halls.filter((h) => h.cap >= g).map((h) => ({ h, slots: SHIFTS.map((s) => ({ s, busy: uBusy(v, h, date, s.k) })) }));
            return { v, halls, free: halls.reduce((n, x) => n + x.slots.filter((s) => !s.busy).length, 0) };
          }).filter((x) => x.free > 0);
        const rec = VENUES.slice(0, 5).map((v) => `<div><button class="rp-vcard glass" data-act="openVenue" data-id="${v.id}">
            <span class="cover"><img src="${IMG('halls', v.img)}" alt="" loading="lazy">${v.r >= 4.8 ? '<span class="top">Top</span>' : ''}<span class="cap"><b>${esc(v.name)}</b>${stats(v.r, v.rc, v.likes, true)}</span></span>
            <span class="body"><span class="rp-addr">${I('pin', 'sm')}<span>${esc(v.addr)}</span></span><span class="rowx"><span class="muted">${Math.max(...v.halls.map((h) => h.cap))} kishigacha</span><b>${money(Math.min(...v.halls.map((h) => h.price)))} dan</b></span><span class="rp-link">Grafik va izohlar ${I('right')}</span></span></button></div>`).join('');
        return title('To‘yxonalar', 'Sanani tanlang — o‘sha kuni bo‘sh smenasi bor to‘yxonalar chiqadi')
          + `<div class="rp-col"><h2>Tavsiya etilgan to‘yxonalar</h2><div class="rp-strip">${rec}</div></div>`
          + `<div class="glass rp-card rp-filters">${field('Marosim sanasi', `<input class="rp-in" type="date" data-model="f.date" min="${T}" value="${date}">`)}
              ${field('Hudud', `<select class="rp-in" data-model="f.region">${regionOpts(f.region)}</select>`)}
              ${field('Mehmonlar', `<input class="rp-in" type="text" inputmode="numeric" maxlength="4" placeholder="300" data-model="f.guests" data-digits data-live value="${esc(f.guests)}">`)}
              ${field('Qidiruv', `<div class="rp-search">${I('search')}<input class="rp-in" type="search" placeholder="Nomi yoki manzili" data-model="f.q" data-live value="${esc(f.q)}"></div>`)}</div>`
          + `<p class="rp-note" style="font-size:13.5px"><b style="color:var(--fg)">${fdate(date)}</b> kuni ${rows.length} ta to‘yxonada bo‘sh smena bor</p>`
          + (rows.length ? rows.map(({ v, halls, free }) => `<article class="rp-result glass">
              <div class="photo"><img src="${IMG('halls', v.img)}" alt="" loading="lazy"><span class="freeb">${free} ta bo‘sh smena</span></div>
              <div class="info"><div class="hd"><div style="min-width:0"><button class="name" data-act="openVenue" data-id="${v.id}">${esc(v.name)}</button><p class="rp-addr" style="margin-top:2px">${I('pin', 'sm')}<span>${REGIONS[v.region]}, ${esc(v.addr)}</span></p><div style="margin-top:6px">${stats(v.r, v.rc, v.likes)}</div></div>
                <div class="rp-price"><small>narxi</small><b>${money(Math.min(...halls.map((x) => x.h.price)))}</b><small>dan</small></div></div>
                ${halls.map(({ h, slots }) => `<div class="rp-hall"><p>${esc(h.name)} <span>${I('users', 'xs')}${h.cap} kishi · ${money(h.price)}</span></p><div class="rp-slots">${slots.map(({ s, busy }) => `<span class="rp-slot ${busy ? 'busy' : 'free'}">${s.l} ${s.t}${busy ? '' : ' · Bo‘sh'}</span>`).join('')}</div></div>`).join('')}
                <div class="ft"><span class="rp-phone">${I('phone', 'sm')} ${v.phone}</span><button class="rp-link" data-act="openVenue" data-id="${v.id}">Batafsil va kalendar ${I('right')}</button></div></div></article>`).join('')
            : `<div class="glass rp-card">${empty('search', 'Mos to‘yxona topilmadi', 'Boshqa sana, hudud yoki mehmonlar sonini tanlab ko‘ring.', '<button class="rp-btn outline" data-act="resetF">Filtrlarni tozalash</button>')}</div>`);
      },
      studiyalar(st) {
        if (st.studio) return userStudio(st);
        const q = st.f.sq.trim().toLowerCase();
        const list = STUDIOS.filter((s) => (!st.f.sregion || s.region === st.f.sregion) && (!q || `${s.name} ${s.addr} ${s.desc}`.toLowerCase().includes(q)));
        return title('Studiyalar', 'Foto va video studiyalar ishlari, baholari va bo‘sh kunlari')
          + `<div class="glass rp-card p4 rp-filters" style="grid-template-columns:2fr 1fr"><div class="rp-search">${I('search')}<input class="rp-in" type="search" placeholder="Studiya nomi yoki manzili" aria-label="Qidiruv" data-model="f.sq" data-live value="${esc(st.f.sq)}"></div><select class="rp-in" aria-label="Hudud" data-model="f.sregion">${regionOpts(st.f.sregion)}</select></div>`
          + (list.length ? `<div class="rp-grid2">${list.map((s) => `<button class="rp-vcard glass rp-lift" data-act="openStudio" data-id="${s.id}">
              <span class="cover" style="height:180px"><img src="${IMG('studios', s.img)}" alt="" loading="lazy"><span class="cap"><b>${esc(s.name)}</b>${stats(s.r, s.rc, s.likes, true)}</span></span>
              <span class="body"><span class="rp-addr">${I('pin', 'sm')}<span>${REGIONS[s.region]}, ${esc(s.addr)}</span></span><span class="desc">${esc(s.desc)}</span>
                <span class="thumbs">${s.pf.slice(0, 3).map((n) => `<img src="${IMG('portfolio', n)}" alt="" loading="lazy">`).join('')}</span><span class="rp-link">Ishlari va bo‘sh kunlari ${I('right')}</span></span></button>`).join('')}</div>`
            : `<div class="glass rp-card">${empty('search', 'Studiya topilmadi', 'Qidiruvni o‘zgartirib ko‘ring.')}</div>`);
      },
      bronlarim() {
        return title('Bronlarim', 'To‘yxonalarga yuborgan so‘rovlaringiz va tasdiqlangan bronlar')
          + `<div class="glass rp-card">${empty('calcheck', 'Hali bron yo‘q', 'Bu namunada bron qilinmaydi. To‘yxonalarni ko‘rib chiqing — bo‘sh smenalar, zallar va narxlar ko‘rinadi.', `<button class="rp-btn primary" data-act="go" data-to="toyxonalar">${I('building')} To‘yxonalarni ko‘rish</button>`)}</div>`;
      },
      xabarlar() { return chatPage(USER, 'Studiyalar bilan yozishmalaringiz'); },
      obuna() {
        return plansPage('Premium obuna', 'AI kiyib ko‘rish, logosiz ko‘rish, yuklab olish va ko‘proq odamga ulashish',
          [[true, 'Marosim videolari va suratlarini ko‘rish'], [true, 'Yaqinlarga muddatli ruxsat'], [false, 'MarosimGo belgisisiz ko‘rish'], [false, 'Asl faylni yuklab olish'], [false, 'AI kiyib ko‘rish']],
          ['Marosim videolari va suratlarini ko‘rish', 'Ko‘proq odamga ulashish', 'MarosimGo belgisisiz ko‘rish', 'Asl faylni yuklab olish', 'AI kiyib ko‘rish'], 'Premium’ga o‘tish');
      },
      yordam() { return helpPage(USER); },
      profil() { return profilePage(USER); },
    },
    act: {
      openCer(A, t) { A.st.view = 'home'; A.st.cer = t.dataset.id; },
      openVenue(A, t) { const st = A.st; st.view = 'toyxonalar'; st.venue = t.dataset.id; st.studio = null; const d = st.f.date < T ? T : st.f.date; st.vm = ym(d); st.vday = d; },
      openStudio(A, t) { A.st.view = 'studiyalar'; A.st.studio = t.dataset.id; A.st.sm = ym(T); },
      invite(A, t) {
        const st = A.st, i = st.invites.findIndex((v) => v.id === t.dataset.id); if (i < 0) return false;
        const [v] = st.invites.splice(i, 1);
        if (t.dataset.ok === '1') { st.cers.unshift({ ...v, role: 'owner', viewers: [] }); toast(A, `“${v.name}” papkasi qo‘shildi`); }
        else toast(A, 'Taklif rad etildi', 'info');
      },
      rename(A, t) {
        const c = A.st.cers.find((x) => x.id === t.dataset.id);
        modal(A, 'Papka nomini o‘zgartirish', `<form class="rp-col" data-form="rename" data-id="${c.id}">${field('Nomi', `<input class="rp-in" name="n" value="${esc(c.name)}" required maxlength="60">`)}${actions('Saqlash')}</form>`);
        return false;
      },
      share(A, t) {
        modal(A, 'Ko‘rish ruxsatini berish', `<form class="rp-col" data-form="share" data-id="${t.dataset.id}">
          ${field('Ism', '<input class="rp-in" name="n" required maxlength="40" placeholder="Masalan: Malika opa">')}
          ${field('Telefon', '<input class="rp-in" name="p" required inputmode="tel" placeholder="+998 90 123 45 67">')}
          ${field('Muddat', '<select class="rp-in" name="d"><option value="1">24 soat</option><option value="3" selected>3 kun</option><option value="7">1 hafta</option><option value="30">1 oy</option></select>', 'Muddat tugagach ruxsat o‘zi yopiladi')}
          ${actions(I('send') + ' Ruxsat berish')}</form>`);
        return false;
      },
      revoke(A, t) { A.st.cers.find((x) => x.id === t.dataset.id).viewers.splice(+t.dataset.i, 1); toast(A, 'Ruxsat bekor qilindi', 'info'); },
      vday(A, t) { A.st.vday = t.dataset.d; },
      dl(A) { toast(A, 'Asl faylni yuklab olish Premium obunada ochiladi. Namunada fayl yuklanmaydi.', 'info'); return false; },
      camera(A) { toast(A, 'Namunada kamera yoqilmaydi — bu imkoniyat haqiqiy kabinetda ishlaydi.', 'info'); return false; },
      tryon(A, t) {
        const g = GARMENTS[+t.dataset.i];
        modal(A, esc(g.title), `<div class="rp-col"><div style="background:#fff;border-radius:18px;overflow:hidden"><img src="${g.src}" alt="${esc(g.title)}" style="width:100%;max-height:320px;object-fit:contain"></div>
          <p class="rp-note">Haqiqiy kabinetda kamera yoqiladi va bu ${g.cat === 'kelinlik' ? 'kelinlik libosi' : 'kuyov libosi'} harakatingizga moslab ustingizda ko‘rsatiladi. Namunada kamera ishlatilmaydi.</p>
          <div class="rp-row" style="justify-content:flex-end"><button class="rp-btn ghost" data-act="close">Yopish</button><button class="rp-btn primary" data-act="go" data-to="ai-studio">${I('wand')} AI Studio’ga o‘tish</button></div></div>`);
        return false;
      },
      resetF(A) { Object.assign(A.st.f, { region: '', guests: '', q: '' }); },
      write(A, t) {
        const st = A.st, s = STUDIOS.find((x) => x.id === t.dataset.id);
        if (!st.threads.some((x) => x.id === s.id)) st.threads.unshift({ id: s.id, name: s.name, sub: 'Foto va video studiya', msgs: [] });
        st.view = 'xabarlar'; st.thread = s.id; st.studio = null; A.refocus = '[name=t]';
      },
    },
    submit: {
      plan(A, v) {
        const st = A.st; st.p = { type: v.type, guests: v.guests, budget: v.budget, region: v.region };
        st.plan = 'thinking';
        setTimeout(() => { st.plan = { budget: Math.max(1e6, +v.budget || 0), guests: Math.max(10, +v.guests || 0), region: v.region, type: v.type }; render(A); }, 1300);
      },
      rename(A, v, f) { const c = A.st.cers.find((x) => x.id === f.dataset.id); c.name = v.n.trim() || c.name; closeLayer(A); toast(A, 'Nomi o‘zgartirildi'); },
      share(A, v, f) {
        const phone = maskPhone(v.p);
        if (!phone) { toast(A, 'Telefon raqamini to‘liq kiriting', 'info'); return false; }
        A.st.cers.find((x) => x.id === f.dataset.id).viewers.push({ name: v.n.trim(), phone, until: Date.now() + +v.d * 864e5 });
        closeLayer(A); toast(A, `${v.n.trim()} uchun ruxsat berildi. Namunada SMS yuborilmaydi.`);
      },
    },
  };
  function garmentCard(i) {
    const g = GARMENTS[i];
    return `<article class="rp-garment glass"><div class="img"><img src="${g.src}" alt="${esc(g.title)}" loading="lazy">${badge('warning', 'Namuna')}</div>
      <div class="b"><div><b>${esc(g.title)}</b><small style="display:block">${g.cat === 'kelinlik' ? 'Kelinlik libosi' : 'Kuyov libosi'}</small></div><button class="rp-btn outline sm" data-act="tryon" data-i="${i}">${I('wand')} Kiyib ko‘rish</button></div></article>`;
  }
  function userCeremony(st) {
    const c = st.cers.find((x) => x.id === st.cer);
    if (!c) { st.cer = null; return USER.pages.home(st); }
    const owner = c.role === 'owner';
    return back('home', 'Mening marosimlarim')
      + title(esc(c.name), `${esc(c.type)} · ${fdate(c.date)} · ${esc(c.studio)}`, `<div class="rp-row">${stBadge(c.status)}${owner ? `<button class="rp-btn primary" data-act="share" data-id="${c.id}">${I('users')} Ruxsat berish</button>` : ''}</div>`)
      + (owner ? '' : `<div class="glass rp-card p4 rp-row">${I('clock')}<p>Sizga ko‘rish uchun ruxsat berilgan — <b>${leftTxt(c.until)}</b>. Yuklab olish faqat marosim egasiga ochiq.</p></div>`)
      + `<div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between"><h2>Media · ${c.media.length}</h2>${owner ? `<button class="rp-btn outline sm" data-act="dl">${I('download')} Yuklab olish</button>` : ''}</div>
          <div class="rp-media">${c.media.map((m, i) => tile(`cer:${c.id}`, i, m)).join('')}</div></div>`
      + (owner ? `<div class="glass rp-card rp-col"><h2>Ko‘ruvchilar · ${c.viewers.length}</h2>
          ${c.viewers.length ? `<div class="rp-list">${c.viewers.map((v, i) => `<div class="rp-li"><div class="in"><span class="rp-av">${initials(v.name)}</span><span class="m"><b>${esc(v.name)}</b><small>${esc(v.phone)} · ${leftTxt(v.until)}</small></span></div><button class="rp-btn ghost sm" data-act="revoke" data-id="${c.id}" data-i="${i}">Bekor qilish</button></div>`).join('')}</div>`
            : '<p class="rp-note">Hali hech kimga ruxsat berilmagan. Yaqinlaringizga muddatli ko‘rish ruxsatini bering.</p>'}</div>` : '');
  }
  function userVenue(st) {
    const v = VENUES.find((x) => x.id === st.venue), caps = v.halls.map((h) => h.cap), cells = monthCells(st.vm);
    const day = (d) => {
      if (!d) return '<span></span>';
      const free = SHIFTS.map((s) => v.halls.some((h) => !uBusy(v, h, d, s.k)));
      const past = d < T, all = free.every((x) => !x), cls = past ? 'k-past' : all ? 'k-busy' : 'k-free';
      return `<button class="rp-day ${cls}${d === T ? ' today' : ''}${d === st.vday ? ' sel' : ''}" data-act="vday" data-d="${d}"${past ? ' disabled' : ''} aria-label="${fdate(d)}${past ? '' : all ? ', band' : ', bo‘sh smena bor'}">${+d.slice(8)}${past ? '' : `<span class="rp-dots">${free.map((x) => `<i class="${x ? 'd-free' : 'd-block'}"></i>`).join('')}</span>`}</button>`;
    };
    const sel = st.vday && ym(st.vday) === st.vm && st.vday >= T ? st.vday : null;
    return back('toyxonalar', 'To‘yxonalar')
      + `<div class="glass rp-card p0"><div class="rp-cover"><img src="${IMG('halls', v.img)}" alt=""><div class="t">${stats(v.r, v.rc, v.likes, true)}<h1>${esc(v.name)}</h1></div></div>
          <div class="rp-facts"><span>${I('pin', 'sm')} ${REGIONS[v.region]}, ${esc(v.addr)}</span><span>${I('users', 'sm')} <b>${Math.min(...caps)}–${Math.max(...caps)} kishi</b></span><span>${I('wallet', 'sm')} <b>${money(Math.min(...v.halls.map((h) => h.price)))} dan</b></span><span class="end">${I('phone', 'sm')} <b>${v.phone}</b></span></div><p>${esc(v.about)}</p></div>`
      + `<div class="rp-grid2" style="align-items:start"><div class="glass rp-card rp-col"><h2>Zallar</h2>${v.halls.map((h) => `<div class="rp-hallcard">${icoBox('door', 'g-emerald')}<div><b>${esc(h.name)}</b><small>${h.cap} kishigacha · ${money(h.price)} / kishi</small></div></div>`).join('')}</div>
          <div class="glass rp-card rp-col"><h2>Rasmlar</h2><div class="rp-media" style="grid-template-columns:repeat(3,minmax(0,1fr))">${v.photos.map((n, i) => tile(`venue:${v.id}`, i, { src: IMG('halls', n), title: v.name })).join('')}</div></div></div>`
      + `<div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between;flex-wrap:wrap"><div><h2>Bandlik kalendari</h2><p class="rp-note">Har bir nuqta — bitta smena: nahor, kunduzgi, kechki</p></div>${mnav('vm', st.vm)}</div>
          <div class="rp-legend"><span><i class="d-free"></i>Bo‘sh smena bor</span><span><i class="d-block"></i>Band</span><span class="rp-demo">${I('info', 'xs')} Namunada bron qilinmaydi</span></div>
          <div class="rp-cal">${wdHead()}${cells.map(day).join('')}</div>
          ${sel ? `<div class="rp-col" style="gap:10px;border-top:1px solid var(--border);padding-top:14px"><h3>${fdate(sel)}, ${WD_FULL[wdi(sel)].toLowerCase()}</h3>${v.halls.map((h) => `<div class="rp-hall"><p>${esc(h.name)} <span>${I('users', 'xs')}${h.cap} kishi · ${money(h.price)}</span></p><div class="rp-slots">${SHIFTS.map((s) => { const b = uBusy(v, h, sel, s.k); return `<span class="rp-slot ${b ? 'busy' : 'free'}">${s.l} ${s.t} · ${b ? 'Band' : 'Bo‘sh'}</span>`; }).join('')}</div></div>`).join('')}</div>` : '<p class="rp-note">Smenalarni ko‘rish uchun kunni tanlang.</p>'}</div>`;
  }
  function userStudio(st) {
    const s = STUDIOS.find((x) => x.id === st.studio), cells = monthCells(st.sm);
    const kind = (d) => d < T ? 'past' : wdi(d) === 6 ? 'off' : hash(s.id + d) < 0.32 ? 'busy' : 'free';
    const L = { free: 'bo‘sh', busy: 'band', off: 'dam olish' };
    return back('studiyalar', 'Studiyalar')
      + `<div class="glass rp-card p0"><div class="rp-cover"><img src="${IMG('studios', s.img)}" alt=""><div class="t">${stats(s.r, s.rc, s.likes, true)}<h1>${esc(s.name)}</h1></div></div>
          <div class="rp-facts"><span>${I('pin', 'sm')} ${REGIONS[s.region]}, ${esc(s.addr)}</span><span class="end"><button class="rp-btn primary sm" data-act="write" data-id="${s.id}">${I('msg')} Xabar yozish</button></span></div><p>${esc(s.desc)}</p></div>`
      + `<div class="glass rp-card rp-col"><h2>Ishlari</h2><div class="rp-media">${s.pf.map((n, i) => tile(`studio:${s.id}`, i, { src: IMG('portfolio', n), title: s.name })).join('')}</div></div>`
      + `<div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between;flex-wrap:wrap"><h2>Bo‘sh kunlari</h2>${mnav('sm', st.sm)}</div>
          <div class="rp-legend"><span><i class="d-free"></i>Bo‘sh</span><span><i style="background:#ef4444"></i>Band</span><span><i class="d-block"></i>Dam olish</span></div>
          <div class="rp-cal">${wdHead([6])}${cells.map((d) => { if (!d) return '<span></span>'; const k = kind(d); return `<div class="rp-day k-${k}${d === T ? ' today' : ''}">${+d.slice(8)}${k !== 'past' ? `<small>${L[k]}</small>` : ''}</div>`; }).join('')}</div></div>`;
  }

  // =====================================================================
  // 02 — STUDIYA (frontend-studio)
  // =====================================================================
  const STUDIO = {
    name: 'studio', cls: 'rp-studio', host: 'studio.marosimgo.uz', label: 'Studiya kabineti',
    who: { name: 'Nodira Yusupova', role: 'Studiya kabineti', phone: '+998 91 *** ** 08', city: 'Toshkent' },
    reply: 'Rahmat! Xabaringizni oldik. (Bu namunaviy javob.)',
    groups: [['Studiya boshqaruvi', [['home', 'Marosimlar', 'film'], ['portfolio', 'Portfolio', 'grid'], ['grafik', 'Grafik', 'calendar'], ['xabarlar', 'Xabarlar', 'msg']]],
      ['Hisob', [['premium', 'Premium', 'crown'], ['yordam', 'Yordam', 'help'], ['profil', 'Profil', 'user']]]],
    st: {
      view: 'home', cer: null, faq: 0, f: { q: '', status: 'all' }, gm: ym(T), weekOff: [], up: {},
      days: { [rel(2)]: { kind: 'busy', note: 'Samarqandda tashqi ish' }, [rel(9)]: { kind: 'off', note: '' }, [rel(16)]: { kind: 'busy', note: '' } },
      cers: [
        { id: 'aziza-javohir', title: 'Aziza & Javohir to‘yi', type: 'Nikoh to‘yi', date: rel(-24), status: 'READY', owners: [{ name: 'Aziza Karimova', phone: '+998 90 *** ** 67', ok: true }, { name: 'Javohir Karimov', phone: '+998 93 *** ** 21', ok: true }], media: media([0, 1, 2, 3, 4, 5]) },
        { id: 'fotiha-karimovlar', title: 'Fotiha — Karimovlar', type: 'Fotiha', date: rel(-10), status: 'PROCESSING', owners: [{ name: 'Zarina Karimova', phone: '+998 97 *** ** 54', ok: true }], media: media([6, 3]) },
        { id: 'beshik-rahimovlar', title: 'Beshik to‘yi — Rahimovlar', type: 'Beshik to‘yi', date: rel(4), status: 'DRAFT', owners: [{ name: 'Sardor Rahimov', phone: '+998 90 *** ** 30', ok: false }], media: [] },
        { id: 'sunnat-nazarovlar', title: 'Sunnat to‘yi — Nazarovlar', type: 'Sunnat to‘yi', date: rel(11), status: 'DRAFT', owners: [], media: [] },
        { id: 'kelin-salom-tursunovlar', title: 'Kelin salom — Tursunovlar', type: 'Kelin salom', date: rel(-140), status: 'ARCHIVED', owners: [{ name: 'Gulnora Tursunova', phone: '+998 99 *** ** 77', ok: true }], media: media([4, 7]) },
      ],
      pf: [1, 2, 3, 4, 5, 6].map((n, i) => ({ src: IMG('portfolio', n), title: `Portfolio — ${i + 1}-ish` })),
      threads: [
        { id: 'aziza', name: 'Aziza Karimova', sub: 'Mijoz · Aziza & Javohir to‘yi', msgs: [{ me: true, t: 'Assalomu alaykum, Aziza! To‘y videongiz montajdan chiqdi va papkangizga yuklandi.', at: '10:24' }, { me: false, t: 'Rahmat katta! Hozir ko‘raman.', at: '10:31' }] },
        { id: 'sardor', name: 'Sardor Rahimov', sub: 'Mijoz · Beshik to‘yi', msgs: [{ me: false, t: 'Salom! Dron bilan suratga olish ham bormi?', at: 'Kecha' }] },
      ],
      thread: 'aziza',
    },
    path(st) {
      if (st.view === 'home' && st.cer) return `/marosim/${st.cer}`;
      return { home: '/', portfolio: '/portfolio', grafik: '/grafik', xabarlar: '/xabarlar', premium: '/galichka', yordam: '/yordam', profil: '/profile' }[st.view];
    },
    items(set) { const [k, id] = set.split(':'); return k === 'pf' ? this.st.pf : this.st.cers.find((c) => c.id === id)?.media || []; },
    pages: {
      home(st) {
        if (st.cer) return studioCeremony(st);
        const q = st.f.q.trim().toLowerCase();
        const list = st.cers.filter((c) => (st.f.status === 'all' || c.status === st.f.status) && (!q || c.title.toLowerCase().includes(q))).sort((a, b) => b.date.localeCompare(a.date));
        return title('Marosimlar', 'Studiyangiz marosimlari va ishtirokchilari', `<button class="rp-btn primary" data-act="newCer">${I('plus')} Yangi marosim</button>`)
          + `<div class="glass rp-card p4 rp-row"><span class="rp-av sq">OS</span><div style="flex:1;min-width:0"><div class="rp-row" style="gap:8px"><h2>Oydin Studio</h2>${badge('brand', 'Ega')}</div><p class="rp-addr" style="font-size:13px">${I('pin', 'sm')}<span>Toshkent, Mirzo Ulug‘bek tumani, Buyuk Ipak yo‘li 77</span></p></div><b class="tnum">${st.cers.length} marosim</b></div>`
          + `<div class="glass rp-card rp-col"><div class="rp-row" style="flex-wrap:wrap"><div class="rp-search" style="flex:1;min-width:200px">${I('search')}<input class="rp-in" type="search" placeholder="Marosim nomi bo‘yicha qidirish" aria-label="Qidiruv" data-model="f.q" data-live value="${esc(st.f.q)}"></div>
              ${seg('f.status', st.f.status, [['all', 'Barchasi'], ['DRAFT', 'Qoralama'], ['READY', 'Tayyor'], ['ARCHIVED', 'Arxiv']], 'Holat bo‘yicha')}</div>
            ${list.length ? `<div class="rp-list">${list.map((c) => `<div class="rp-li"><button data-act="openCer" data-id="${c.id}"><span class="ic g-blue">${I('film')}</span><span class="m"><b>${esc(c.title)}</b><small>${fdate(c.date)} · ${esc(c.type)}</small></span><span class="ppl">${I('users', 'xs')}${c.owners.filter((o) => o.ok).length}/${c.owners.length}</span>${stBadge(c.status)}${I('right', 'chev')}</button>
                <button class="rp-upload" data-act="openCer" data-id="${c.id}">${I('upload', 'sm')}<span>Video yuklash</span></button></div>`).join('')}</div>`
              : empty('film', 'Marosim topilmadi', 'Qidiruv yoki holat filtrini o‘zgartiring.')}</div>`;
      },
      portfolio(st) {
        return title('Portfolio', 'Mijozlar studiya sahifasida ko‘radigan ishlaringiz', `<label class="rp-btn primary" tabindex="0">${I('plus')} Ish qo‘shish<input type="file" accept="image/*" multiple hidden data-file="pf"></label>`)
          + `<div class="glass rp-card rp-col"><p class="rp-note">${st.pf.length} ta ish · suratni bosing — kattalashadi</p>${st.pf.length ? `<div class="rp-media">${st.pf.map((m, i) => delTile('pf', i, m, 'pfDel')).join('')}</div>` : empty('image', 'Portfolio bo‘sh', 'Eng yaxshi ishlaringizni qo‘shing — mijozlar studiya sahifasida ko‘radi.')}</div>`;
      },
      grafik(st) {
        const cells = monthCells(st.gm), L = { free: 'bo‘sh', busy: 'band', off: 'dam olish' };
        const count = { free: 0, ceremony: 0, busy: 0, off: 0 };
        cells.forEach((d) => { if (d) { const k = sKind(st, d); if (k in count) count[k]++; } });
        return title('Grafik', 'Ish kunlari, band va dam olish kunlari — mijozlar bo‘sh kunlaringizni ko‘radi')
          + `<div class="glass rp-card rp-col" style="gap:16px"><div class="rp-row" style="justify-content:space-between;flex-wrap:wrap"><div><h2>Oydin Studio</h2><p class="rp-note">Kunni bosing — holat va ichki izohni o‘zgartiring</p></div>${mnav('gm', st.gm)}</div>
              <div class="rp-kinds">${[['free', 'Bo‘sh kunlar', 'check'], ['ceremony', 'Ish kunlari (marosim)', 'film'], ['busy', 'Band', 'lock'], ['off', 'Dam olish', 'moon']].map(([k, t, ic]) => `<div class="k-${k}">${I(ic, 'sm')}<span>${t}</span><b>${count[k]}</b></div>`).join('')}</div>
              <div class="rp-cal">${wdHead(st.weekOff)}${cells.map((d) => {
                if (!d) return '<span></span>';
                const k = sKind(st, d), n = st.cers.filter((c) => c.date === d).length, note = st.days[d]?.note;
                return `<button class="rp-day k-${k}${d === T ? ' today' : ''}" data-act="gday" data-d="${d}"${k === 'past' ? ' disabled' : ''} aria-label="${fdate(d)}: ${k === 'ceremony' ? n + ' ta marosim' : L[k] || 'o‘tgan kun'}">${+d.slice(8)}${k === 'past' ? '' : `<small>${k === 'ceremony' ? `${n} ta marosim` : L[k]}</small>`}${note ? '<span class="note" title="Ichki izoh bor"></span>' : ''}</button>`;
              }).join('')}</div></div>`
          + `<div class="glass rp-card rp-col"><h2>Haftalik dam olish kunlari</h2><div class="rp-wchips">${WD_FULL.map((w, i) => `<button data-act="weekOff" data-i="${i}" aria-pressed="${st.weekOff.includes(i)}">${w}</button>`).join('')}</div>
              <p class="rp-note">Mijozlar studiya profilida shu grafikni ko‘radi: dam olish va band kunlar bo‘sh ko‘rinmaydi. Ichki izohlar faqat sizga ko‘rinadi.</p></div>`;
      },
      xabarlar() { return chatPage(STUDIO, 'Mijozlar bilan yozishmalar'); },
      premium() {
        return plansPage('Premium', 'Tasdiqlangan belgi (galochka) va qidiruvda ustunlik',
          [[true, 'Marosimlar va fayl yuklash'], [true, 'Portfolio va grafik'], [false, 'Tasdiqlangan studiya belgisi'], [false, 'Qidiruvda yuqorida chiqish'], [false, 'Tavsiya etilganlar ro‘yxatida']],
          ['Marosimlar va fayl yuklash', 'Portfolio va grafik', 'Tasdiqlangan studiya belgisi', 'Qidiruvda yuqorida chiqish', 'Tavsiya etilganlar ro‘yxatida'], 'Galochka olish');
      },
      yordam() { return helpPage(STUDIO); },
      profil() { return profilePage(STUDIO); },
    },
    act: {
      openCer(A, t) { A.st.view = 'home'; A.st.cer = t.dataset.id; },
      newCer(A) {
        modal(A, 'Yangi marosim', `<form class="rp-col" data-form="newCer">${field('Marosim nomi', '<input class="rp-in" name="t" required maxlength="60" placeholder="Masalan: Ali & Laylo to‘yi">')}
          <div class="rp-grid2">${field('Turi', `<select class="rp-in" name="type">${TYPES.map((t) => `<option>${t}</option>`).join('')}</select>`)}${field('Sana', `<input class="rp-in" type="date" name="d" value="${rel(7)}" required>`)}</div>
          ${actions(I('plus') + ' Yaratish')}</form>`);
        return false;
      },
      status(A, t) { const c = A.st.cers.find((x) => x.id === t.dataset.id); c.status = t.dataset.v; toast(A, `Holat: ${STATUS[c.status][0]}`); },
      sample(A, t) { startUpload(A, t.dataset.id, [{ name: 'Kelin_salom_4K.mp4', size: 1.8e9, sample: true }]); },
      pfDel(A, t) { A.st.pf.splice(+t.dataset.i, 1); toast(A, 'Ish o‘chirildi', 'info'); },
      gday(A, t) {
        const st = A.st, d = t.dataset.d, k = sKind(st, d), cs = st.cers.filter((c) => c.date === d), o = st.days[d] || {};
        const cur = k === 'ceremony' ? (o.kind || 'free') : k;
        modal(A, `${fdate(d)}, ${WD_FULL[wdi(d)].toLowerCase()}`, `<form class="rp-col" data-form="gday" data-d="${d}">
          ${cs.length ? `<div class="rp-mbox"><b>${cs.length} ta marosim:</b> ${cs.map((c) => esc(c.title)).join(', ')}</div>` : ''}
          ${field('Kun holati', `<select class="rp-in" name="k">${[['free', 'Bo‘sh'], ['busy', 'Band'], ['off', 'Dam olish']].map(([v, l]) => `<option value="${v}"${cur === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`)}
          ${field('Ichki izoh', `<textarea class="rp-in" name="n" maxlength="200" placeholder="Faqat sizga ko‘rinadi">${esc(o.note || '')}</textarea>`)}
          ${actions('Saqlash')}</form>`);
        return false;
      },
      weekOff(A, t) { const w = A.st.weekOff, i = +t.dataset.i, k = w.indexOf(i); if (k < 0) w.push(i); else w.splice(k, 1); },
      remind(A) { toast(A, 'Taklif qayta yuborildi. Namunada SMS yuborilmaydi.', 'info'); return false; },
    },
    submit: {
      newCer(A, v) {
        const st = A.st, id = nid('marosim');
        st.cers.unshift({ id, title: v.t.trim(), type: v.type, date: v.d, status: 'DRAFT', owners: [], media: [] });
        closeLayer(A); st.f.status = 'all'; st.cer = id; toast(A, 'Marosim yaratildi — endi egalarini taklif qiling va video yuklang');
      },
      owner(A, v, f) {
        const phone = maskPhone(v.p);
        if (!phone) { toast(A, 'Telefon raqamini to‘liq kiriting', 'info'); return false; }
        A.st.cers.find((x) => x.id === f.dataset.id).owners.push({ name: v.n.trim() || 'Yangi ega', phone, ok: false });
        toast(A, 'Taklif yuborildi — mijoz qabul qilgach marosim uning kabinetida paydo bo‘ladi. Namunada SMS yuborilmaydi.');
      },
      gday(A, v, f) {
        const st = A.st, d = f.dataset.d, n = v.n.trim(), weekly = st.weekOff.includes(wdi(d)) ? 'off' : 'free';
        if (v.k === weekly) { if (n) st.days[d] = { kind: null, note: n }; else delete st.days[d]; }
        else st.days[d] = { kind: v.k, note: n };
        closeLayer(A); toast(A, 'Grafik saqlandi');
      },
    },
    file: {
      cer(A, files, id) { startUpload(A, id, [...files]); },
      pf(A, files) { [...files].filter((f) => f.type.startsWith('image/')).forEach((f) => A.st.pf.unshift({ src: URL.createObjectURL(f), title: f.name, fresh: true })); toast(A, 'Portfolio yangilandi (faqat shu sahifada)'); },
    },
  };
  function sKind(st, d) {
    if (d < T) return 'past';
    if (st.cers.some((c) => c.date === d)) return 'ceremony';
    const o = st.days[d]?.kind; if (o) return o;
    return st.weekOff.includes(wdi(d)) ? 'off' : 'free';
  }
  const bytes = (n) => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? Math.round(n / 1e6) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  function studioCeremony(st) {
    const c = st.cers.find((x) => x.id === st.cer);
    if (!c) { st.cer = null; return STUDIO.pages.home(st); }
    const ups = Object.values(st.up).filter((u) => u.cer === c.id);
    return back('home', 'Marosimlar')
      + title(esc(c.title), `${esc(c.type)} · ${fdate(c.date)}`, stBadge(c.status))
      + `<div class="glass rp-card p4 rp-row" style="flex-wrap:wrap"><span class="rp-note" style="font-weight:600">Holat:</span>${seg('', c.status, Object.entries(STATUS).map(([k, [l]]) => [k, l]), 'Marosim holati', `data-act="status" data-id="${c.id}"`)}</div>`
      + `<div class="rp-grid2" style="align-items:start"><div class="glass rp-card rp-col"><h2>Ishtirokchilar · ${c.owners.length}</h2>
          ${c.owners.length ? `<div class="rp-list">${c.owners.map((o) => `<div class="rp-li"><div class="in"><span class="rp-av">${initials(o.name)}</span><span class="m"><b>${esc(o.name)}</b><small>${o.phone}</small></span>${o.ok ? badge('success', 'Ega') : badge('warning', 'Taklif yuborildi')}</div>${o.ok ? '' : '<button class="rp-btn ghost sm" data-act="remind">Qayta yuborish</button>'}</div>`).join('')}</div>` : '<p class="rp-note">Hali ega taklif qilinmagan.</p>'}
          <form class="rp-col" data-form="owner" data-id="${c.id}" style="gap:10px;border-top:1px solid var(--border);padding-top:14px"><b style="font-size:13.5px">Egani taklif qilish</b><div class="rp-grid2" style="gap:10px"><input class="rp-in" name="n" placeholder="Ism" aria-label="Ism" maxlength="40"><input class="rp-in" name="p" placeholder="+998 90 123 45 67" aria-label="Telefon" inputmode="tel" required></div><button class="rp-btn outline sm" style="align-self:flex-start">${I('send')} Taklif yuborish</button></form></div>
        <div class="glass rp-card rp-col"><h2>Fayl yuklash</h2>
          <div class="rp-drop" data-drop="${c.id}">${icoBox('upload', 'g-blue')}<div><b>Video yoki suratlarni shu yerga tashlang</b><small>MP4, MOV, JPG, PNG · fayl faqat shu sahifada ko‘rsatiladi</small></div>
            <label class="rp-btn outline sm" tabindex="0">Fayl tanlash<input type="file" accept="video/*,image/*" multiple hidden data-file="cer" data-id="${c.id}"></label><button class="rp-btn ghost sm" data-act="sample" data-id="${c.id}">Namuna fayl</button></div>
          ${ups.map((u) => `<div class="rp-col" style="gap:6px"><div class="rp-row" style="justify-content:space-between;font-size:13px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(u.name)}</span><span class="muted tnum" data-pct="${u.id}">${Math.round(u.p)}% · ${bytes(u.size)}</span></div><div class="rp-prog" data-prog="${u.id}"><i style="width:${u.p}%"></i></div></div>`).join('')}</div></div>`
      + `<div class="glass rp-card rp-col"><h2>Media · ${c.media.length}</h2>${c.media.length ? `<div class="rp-media">${c.media.map((m, i) => tile(`cer:${c.id}`, i, m)).join('')}</div>` : '<p class="rp-note">Hali fayl yuklanmagan.</p>'}</div>`;
  }
  // yuklash jarayoni: haqiqiy fayl blob URL bilan ko'rsatiladi, "Namuna fayl" esa galereyadagi suratdan olinadi
  function startUpload(A, cerId, files) {
    const st = A.st, c = st.cers.find((x) => x.id === cerId);
    if (!c) return;
    if (c.status === 'DRAFT' || c.status === 'READY') c.status = 'UPLOADING';
    files.forEach((f, k) => {
      const id = nid('up'), u = st.up[id] = { id, cer: cerId, name: f.name, size: f.size, p: 0 };
      const speed = f.sample ? 9 : 12;
      const tick = setInterval(() => {
        u.p = Math.min(100, u.p + speed * (0.6 + Math.random() * 0.8));
        const bar = A.root.querySelector(`[data-prog="${id}"] i`), pct = A.root.querySelector(`[data-pct="${id}"]`);
        if (bar) bar.style.width = u.p + '%';
        if (pct) pct.textContent = `${Math.round(u.p)}% · ${bytes(u.size)}`;
        if (u.p < 100) return;
        clearInterval(tick); delete st.up[id];
        const isVid = !!f.sample || f.type?.startsWith('video/');
        c.media.unshift(f.sample ? { ...MEDIA[(c.media.length + k) % 8], video: '04:12', title: 'Kelin salom (4K)', fresh: true }
          : { src: URL.createObjectURL(f), title: f.name, kind: isVid ? 'video' : 'image', blob: true, video: isVid ? '—' : null, fresh: true });
        if (!Object.values(st.up).some((x) => x.cer === cerId)) {
          c.status = 'PROCESSING';
          setTimeout(() => { if (c.status === 'PROCESSING') { c.status = 'READY'; toast(A, `“${c.title}” tayyor — egalar kabinetida ko‘rinadi`); render(A); } }, 2200);
        }
        render(A);
      }, 160);
    });
  }

  // =====================================================================
  // 03 — TO'YXONA (frontend-toyxona)
  // =====================================================================
  const SLOT = { free: ['Bo‘sh', 's-free', 'd-free'], req: ['So‘rov', 's-req', 'd-req'], conf: ['Band', 's-conf', 'd-conf'], block: ['Yopiq', 's-block', 'd-block'] };
  const VENUE = {
    name: 'venue', cls: 'rp-venue', host: 'toyxona.marosimgo.uz', label: 'To‘yxona kabineti',
    who: { name: 'Rustam Qodirov', role: 'To‘yxona egasi', phone: '+998 90 *** ** 19', city: 'Toshkent' },
    groups: [['To‘yxona kabineti', [['home', 'To‘yxonalarim', 'building']]], ['Hisob', [['premium', 'Premium', 'crown'], ['yordam', 'Yordam', 'help'], ['profil', 'Profil', 'user']]]],
    st: {
      view: 'home', venue: null, tab: 'jadval', mode: 'oy', hall: 'h1', vm: ym(T), vday: T, faq: 0, over: {},
      venues: [
        { id: 'gulshan-saroyi', name: 'Gulshan saroyi', type: 'To‘yxona', region: 'TASHKENT_CITY', addr: 'Yunusobod tumani, Bog‘ishamol ko‘chasi 12', phone: '+998 90 000 01 01', public: true, photos: [1, 2, 5, 8].map((n, i) => ({ src: IMG('halls', n), title: `Gulshan saroyi — ${i + 1}-rasm` })),
          halls: [{ id: 'h1', name: 'Katta zal', cap: 600, price: 185000, active: true }, { id: 'h2', name: 'Kumush zal', cap: 250, price: 160000, active: true }],
          team: [{ name: 'Rustam Qodirov', role: 'Egasi', you: true }, { name: 'Shahlo Ergasheva', role: 'Menejer' }] },
        { id: 'bahor-koshonasi', name: 'Bahor koshonasi', type: 'Restoran', region: 'TASHKENT_CITY', addr: 'Chilonzor tumani, Bunyodkor ko‘chasi 41', phone: '+998 90 000 02 02', public: true, photos: [3, 6].map((n, i) => ({ src: IMG('halls', n), title: `Bahor koshonasi — ${i + 1}-rasm` })),
          halls: [{ id: 'h1', name: 'Asosiy zal', cap: 400, price: 150000, active: true }], team: [{ name: 'Rustam Qodirov', role: 'Egasi', you: true }] },
      ],
      shifts: SHIFTS.map((s) => ({ ...s })),
    },
    path(st) { return st.view === 'home' && st.venue ? `/toyxona/${st.venue}` : { home: '/', premium: '/premium', yordam: '/yordam', profil: '/profile' }[st.view]; },
    items(set) { const [, id] = set.split(':'); return this.st.venues.find((v) => v.id === id)?.photos || []; },
    pages: {
      home(st) {
        if (st.venue) return venueDetail(st);
        return title('To‘yxonalarim', 'Zallar, jamoa va bandlik jadvalini shu yerdan boshqarasiz', `<button class="rp-btn primary" data-act="newVenue">${I('plus')} Yangi to‘yxona</button>`)
          + `<div class="rp-grid2">${st.venues.map((v) => { const hs = v.halls.filter((h) => h.active); return `<article class="rp-vcard glass rp-lift"><span class="cover" style="height:140px">${v.photos[0] ? `<img src="${v.photos[0].src}" alt="">` : ''}<span class="rp-ownbadges">${v.public ? badge('success', 'Ommaga ochiq') : badge('neutral', 'Qoralama')}</span><span class="cap"><b>${esc(v.name)}</b></span></span>
              <span class="body"><span class="muted">${esc(v.type)} · ${REGIONS[v.region]}</span>
                <dl class="rp-vstat"><div><dt>${I('door', 'xs')} Zal</dt><dd>${hs.length}</dd></div><div><dt>${I('users', 'xs')} Sig‘im</dt><dd>${hs.length ? Math.max(...hs.map((h) => h.cap)) : '—'}</dd></div><div><dt>${I('wallet', 'xs')} Narx</dt><dd>${hs.length ? Math.round(Math.min(...hs.map((h) => h.price)) / 1000) + 'k' : '—'}</dd></div></dl>
                <span class="rowx">${badge('brand', 'Ega')}<button class="rp-link" data-act="openVenue" data-id="${v.id}">Boshqarish ${I('right')}</button></span></span></article>`; }).join('')}</div>`;
      },
      premium() {
        return plansPage('Premium', 'To‘yxonangizni qidiruvda yuqoriga chiqaring',
          [[true, 'Zallar, smenalar va jadval'], [true, 'Jamoa a’zolari'], [false, 'Qidiruvda yuqorida chiqish'], [false, '“Tavsiya etilgan” ro‘yxatida'], [false, 'Tasdiqlangan belgi']],
          ['Zallar, smenalar va jadval', 'Jamoa a’zolari', 'Qidiruvda yuqorida chiqish', '“Tavsiya etilgan” ro‘yxatida', 'Tasdiqlangan belgi'], 'Premium’ga o‘tish');
      },
      yordam() { return helpPage(VENUE); },
      profil() { return profilePage(VENUE); },
    },
    act: {
      openVenue(A, t) { const st = A.st; st.venue = t.dataset.id; st.tab = 'jadval'; st.hall = st.venues.find((v) => v.id === st.venue).halls[0]?.id; st.vm = ym(T); st.vday = T; },
      slot(A, t) {
        const st = A.st, k = t.dataset.k, cur = vslot(st, ...k.split('|'));
        st.over[k] = cur === 'block' ? 'free' : 'block';
        toast(A, cur === 'block' ? 'Smena ochildi — mijozlar uni bo‘sh deb ko‘radi' : 'Smena yopildi — mijozlar uni band deb ko‘radi', cur === 'block' ? 'ok' : 'info');
      },
      today(A) { A.st.vm = ym(T); A.st.vday = T; },
      hallToggle(A, t) { const h = curVenue(A.st).halls.find((x) => x.id === t.dataset.id); h.active = !h.active; toast(A, `${h.name}: ${h.active ? 'faol' : 'o‘chirildi'}`, h.active ? 'ok' : 'info'); },
      pubToggle(A) { const v = curVenue(A.st); v.public = !v.public; toast(A, v.public ? 'To‘yxona qidiruvda ko‘rinadi' : 'To‘yxona qidiruvdan yashirildi', 'info'); },
      phDel(A, t) { curVenue(A.st).photos.splice(+t.dataset.i, 1); toast(A, 'Rasm o‘chirildi', 'info'); },
      newVenue(A) {
        modal(A, 'Yangi to‘yxona', `<form class="rp-col" data-form="newVenue">${field('Nomi', '<input class="rp-in" name="n" required maxlength="50" placeholder="Masalan: Oqsaroy">')}
          <div class="rp-grid2">${field('Turi', '<select class="rp-in" name="type"><option>To‘yxona</option><option>Restoran</option><option>Banket zali</option></select>')}${field('Hudud', `<select class="rp-in" name="r">${regionOpts('TASHKENT_CITY', '')}</select>`)}</div>
          ${actions(I('plus') + ' Yaratish')}</form>`);
        return false;
      },
      newHall(A) {
        modal(A, 'Yangi zal', `<form class="rp-col" data-form="newHall">${field('Zal nomi', '<input class="rp-in" name="n" required maxlength="40" placeholder="Masalan: Oltin zal">')}
          <div class="rp-grid2">${field('Sig‘im (kishi)', '<input class="rp-in" name="c" type="number" min="20" max="3000" value="300" required>')}${field('Narx (bir kishiga, so‘m)', '<input class="rp-in" name="p" type="number" min="10000" step="5000" value="150000" required>')}</div>
          ${actions('Qo‘shish')}</form>`);
        return false;
      },
      shifts(A) {
        modal(A, 'Smenalar', `<form class="rp-col" data-form="shifts"><p class="rp-note">Har bir zal uchun kuniga uchta smena. Vaqtni o‘zgartirsangiz, jadval yangilanadi.</p>
          ${A.st.shifts.map((s, i) => `<div class="rp-row"><b style="width:90px;flex:none">${s.l}</b><input class="rp-in" name="a${i}" type="time" value="${s.t.slice(0, 5)}" aria-label="${s.l} boshlanishi" required><span>–</span><input class="rp-in" name="b${i}" type="time" value="${s.t.slice(6)}" aria-label="${s.l} tugashi" required></div>`).join('')}
          ${actions('Saqlash')}</form>`);
        return false;
      },
    },
    submit: {
      newVenue(A, v) { const st = A.st, id = nid('toyxona'); st.venues.push({ id, name: v.n.trim(), type: v.type, region: v.r, addr: 'Manzil kiritilmagan', phone: '—', public: false, photos: [], halls: [], team: [{ name: A.who.name, role: 'Egasi', you: true }] }); closeLayer(A); toast(A, 'To‘yxona yaratildi — zallar va rasmlarni qo‘shing'); st.venue = id; st.tab = 'zallar'; st.hall = null; },
      newHall(A, v) { const st = A.st, id = nid('h'); curVenue(st).halls.push({ id, name: v.n.trim(), cap: +v.c, price: +v.p, active: true }); if (!st.hall) st.hall = id; closeLayer(A); toast(A, 'Zal qo‘shildi'); },
      shifts(A, v) { A.st.shifts.forEach((s, i) => { s.s = v['a' + i]; s.t = `${v['a' + i]}–${v['b' + i]}`; }); closeLayer(A); toast(A, 'Smena vaqtlari saqlandi'); },
      team(A, v, f) {
        const phone = maskPhone(v.p);
        if (!phone) { toast(A, 'Telefon raqamini to‘liq kiriting', 'info'); return false; }
        curVenue(A.st).team.push({ name: v.n.trim() || phone, role: v.r, pending: true }); f.reset(); toast(A, 'Taklif yuborildi. Namunada SMS yuborilmaydi.');
      },
    },
    file: { ph(A, files) { const v = curVenue(A.st); [...files].filter((f) => f.type.startsWith('image/')).forEach((f) => v.photos.unshift({ src: URL.createObjectURL(f), title: f.name, fresh: true })); toast(A, 'Rasmlar qo‘shildi (faqat shu sahifada)'); } },
  };
  const curVenue = (st) => st.venues.find((v) => v.id === st.venue);
  function vslot(st, vid, hid, d, sk) {
    const k = `${vid}|${hid}|${d}|${sk}`; if (st.over[k]) return st.over[k];
    const r = hash(k), we = wdi(d) >= 4;
    return r < (we ? 0.36 : 0.15) ? 'conf' : r < (we ? 0.48 : 0.23) ? 'req' : r < (we ? 0.52 : 0.27) ? 'block' : 'free';
  }
  const client = (k) => FAMILIES[Math.floor(hash(k + 'c') * FAMILIES.length)] + ' oilasi';
  function venueDetail(st) {
    const v = curVenue(st);
    if (!v) { st.venue = null; return VENUE.pages.home(st); }
    const hs = v.halls.filter((h) => h.active), caps = hs.map((h) => h.cap);
    const tabs = [['jadval', 'Jadval', 'calendar'], ['profil', 'Profil', 'settings'], ['rasmlar', 'Rasmlar', 'image'], ['zallar', 'Zallar', 'door'], ['jamoa', 'Jamoa', 'users']];
    let body;
    if (st.tab === 'jadval') body = venueSchedule(st, v);
    else if (st.tab === 'profil') body = `<div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between;flex-wrap:wrap"><h2>To‘yxona ma’lumotlari</h2><div class="rp-row" style="gap:8px"><span class="rp-note">Ommaga ochiq</span><button class="rp-switch" role="switch" aria-checked="${v.public}" aria-label="Ommaga ochiq" data-act="pubToggle"><i></i></button></div></div>
        <dl class="rp-dl">${[['Nomi', esc(v.name)], ['Turi', esc(v.type)], ['Hudud', REGIONS[v.region]], ['Manzil', esc(v.addr)], ['Telefon', v.phone], ['Smenalar', st.shifts.map((s) => `${s.l} ${s.t}`).join(' · ')]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></div>`;
    else if (st.tab === 'rasmlar') body = `<div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between"><h2>Rasmlar · ${v.photos.length}</h2><label class="rp-btn primary sm" tabindex="0">${I('plus')} Rasm qo‘shish<input type="file" accept="image/*" multiple hidden data-file="ph"></label></div>
        ${v.photos.length ? `<div class="rp-media">${v.photos.map((m, i) => delTile(`ph:${v.id}`, i, m, 'phDel')).join('')}</div>` : empty('image', 'Hali rasm yo‘q', 'Zal, kirish va bezak rasmlarini qo‘shing — mijozlar qidiruvda ko‘radi.')}</div>`;
    else if (st.tab === 'zallar') body = `<div class="glass rp-card rp-col"><div class="rp-row" style="justify-content:space-between"><h2>Zallar · ${v.halls.length}</h2><button class="rp-btn primary sm" data-act="newHall">${I('plus')} Zal qo‘shish</button></div>
        ${v.halls.length ? v.halls.map((h) => `<div class="rp-hallcard${h.active ? '' : ' off'}">${icoBox('door', 'g-emerald')}<div><b>${esc(h.name)}</b><small>${h.cap} kishigacha · ${money(h.price)} / kishi</small></div><button class="rp-switch" role="switch" aria-checked="${h.active}" aria-label="${esc(h.name)} faol" data-act="hallToggle" data-id="${h.id}"><i></i></button></div>`).join('') : empty('door', 'Hali zal yo‘q', 'Birinchi zalni qo‘shing — jadval va smenalar zal bo‘yicha yuritiladi.')}</div>`;
    else body = `<div class="glass rp-card rp-col"><h2>Jamoa · ${v.team.length}</h2><div class="rp-list">${v.team.map((m) => `<div class="rp-li"><div class="in"><span class="rp-av">${initials(m.name)}</span><span class="m"><b>${esc(m.name)}${m.you ? ' <span class="muted" style="font-weight:500">(siz)</span>' : ''}</b><small>${m.role}</small></span>${m.pending ? badge('warning', 'Taklif yuborildi') : badge(m.role === 'Egasi' ? 'brand' : 'neutral', m.role)}</div></div>`).join('')}</div>
        <form class="rp-col" data-form="team" style="gap:10px;border-top:1px solid var(--border);padding-top:14px"><b style="font-size:13.5px">A’zo taklif qilish</b><div class="rp-grid3" style="gap:10px"><input class="rp-in" name="n" placeholder="Ism" aria-label="Ism" maxlength="40"><input class="rp-in" name="p" placeholder="+998 90 123 45 67" aria-label="Telefon" inputmode="tel" required><select class="rp-in" name="r" aria-label="Rol"><option>Menejer</option><option>Administrator</option></select></div><button class="rp-btn outline sm" style="align-self:flex-start">${I('send')} Taklif yuborish</button></form></div>`;
    return back('home', 'To‘yxonalarim')
      + `<div class="glass rp-card p0"><div class="rp-cover">${v.photos[0] ? `<img src="${v.photos[0].src}" alt="">` : ''}<div class="t">${v.public ? badge('success', 'Ommaga ochiq') : badge('neutral', 'Qoralama')}<h1>${esc(v.name)}</h1></div></div>
          <div class="rp-facts"><span>${I('pin', 'sm')} ${REGIONS[v.region]}, ${esc(v.addr)}</span><span>${I('phone', 'sm')} ${v.phone}</span><span>${I('users', 'sm')} <b>${caps.length ? `${Math.min(...caps)}–${Math.max(...caps)} kishi` : '—'}</b></span><span>${I('wallet', 'sm')} <b>${hs.length ? money(Math.min(...hs.map((h) => h.price))) + ' dan' : '—'}</b></span><span class="end">${I('shield', 'sm')} Siz: <b>Egasi</b></span></div>
          <p>${v.public ? 'Mijozlar qidiruvda ko‘radi.' : 'Qoralama — mijozlarga hali ko‘rinmaydi.'}</p></div>`
      + `<div class="rp-tabs glass" role="tablist" aria-label="To‘yxona bo‘limlari">${tabs.map(([k, l, ic]) => `<button role="tab" aria-selected="${st.tab === k}" data-act="set" data-k="tab" data-v="${k}">${I(ic)}${l}</button>`).join('')}</div>` + body;
  }
  function venueSchedule(st, v) {
    const hs = v.halls.filter((h) => h.active);
    if (!hs.length) return `<div class="glass rp-card">${empty('door', 'Faol zal yo‘q', 'Jadval zal bo‘yicha yuritiladi. "Zallar" bo‘limida zal qo‘shing yoki yoqing.')}</div>`;
    if (!hs.some((h) => h.id === st.hall)) st.hall = hs[0].id;
    const h = hs.find((x) => x.id === st.hall);
    const sess = (d, s) => { const k = `${v.id}|${h.id}|${d}|${s.k}`, x = vslot(st, v.id, h.id, d, s.k); return { k, x, who: x === 'conf' || x === 'req' ? client(k) : '' }; };
    const toolbar = `<div class="rp-row" style="flex-wrap:wrap;gap:8px">${mnav('vm', st.vm)}<button class="rp-btn outline sm" data-act="today">Bugun</button><span style="flex:1"></span>
        ${hs.length > 1 ? seg('hall', st.hall, hs.map((x) => [x.id, esc(x.name)]), 'Zal') : `<span class="rp-badge t-neutral">${esc(h.name)}</span>`}${seg('mode', st.mode, [['oy', 'Oy', 'grid'], ['royxat', 'Ro‘yxat', 'list']], 'Ko‘rinish')}<button class="rp-btn outline sm" data-act="shifts">${I('clock')} Smenalar</button></div>
      <div class="rp-legend">${Object.values(SLOT).map(([l, , d]) => `<span><i class="${d}"></i>${l}</span>`).join('')}</div>`;
    const row = (d, s) => {
      const { k, x, who } = sess(d, s), past = d < T;
      return `<div class="rp-sess glass"><div class="when"><i class="${SLOT[x][2]}" style="width:10px;height:10px;border-radius:50%;flex:none"></i><div><b>${s.l}</b><small>${s.t}</small></div></div>
        <div class="what"><span class="rp-pill ${SLOT[x][1]}" style="display:inline-block">${SLOT[x][0]}</span>${who ? `<small>${who}${x === 'req' ? ' · so‘rov ko‘rib chiqilmoqda' : ''}</small>` : ''}</div>
        ${past ? '' : x === 'free' ? `<button class="rp-btn ghost sm" data-act="slot" data-k="${k}">${I('lock')} Yopish</button>` : x === 'block' ? `<button class="rp-btn outline sm" data-act="slot" data-k="${k}">Ochish</button>` : ''}</div>`;
    };
    if (st.mode === 'royxat') {
      const rows = [];
      for (let i = 0; i < 21 && rows.length < 14; i++) { const d = rel(i); st.shifts.forEach((s) => { if (sess(d, s).x !== 'free') rows.push([d, s]); }); }
      const list = rows.slice(0, 14);
      return `<div class="glass rp-card rp-col">${toolbar}<p class="rp-note">Yaqin uch haftadagi band, so‘rov va yopiq smenalar · ${esc(h.name)}</p>
        ${list.map(([d, s], i) => `${i === 0 || list[i - 1][0] !== d ? `<h3 style="margin-top:6px">${fdate(d)}, ${WD_FULL[wdi(d)].toLowerCase()}</h3>` : ''}${row(d, s)}`).join('')}</div>`;
    }
    const cells = monthCells(st.vm), sel = st.vday && ym(st.vday) === st.vm ? st.vday : null;
    return `<div class="glass rp-card rp-col">${toolbar}
        <div class="rp-cal">${wdHead()}${cells.map((d) => d ? `<button class="rp-vday${d < T ? ' past' : ''}${d === sel ? ' sel' : ''}" data-act="set" data-k="vday" data-v="${d}" aria-label="${fdate(d)}"><b class="${d === T ? 'today' : ''}">${+d.slice(8)}</b>${st.shifts.map((s) => { const x = sess(d, s).x; return `<span class="rp-pill ${SLOT[x][1]}" title="${s.l}: ${SLOT[x][0]}">${s.s} ${s.l}</span>`; }).join('')}</button>` : '<span></span>').join('')}</div></div>
      ${sel ? `<div class="glass rp-card rp-col"><h2>${fdate(sel)}, ${WD_FULL[wdi(sel)].toLowerCase()} · ${esc(h.name)}</h2>${st.shifts.map((s) => row(sel, s)).join('')}
        <p class="rp-note">${I('info', 'xs')} Mijoz so‘rovlari va bronlar haqiqiy kabinetda ko‘rib chiqiladi — namunada faqat smenani yopish yoki ochish mumkin.</p></div>` : ''}`;
  }

  // =====================================================================
  // qobiq, chizish va hodisalar
  // =====================================================================
  const APPS = { family: USER, studio: STUDIO, venue: VENUE };
  const activeApp = () => box?.querySelector('[role=tab][aria-selected=true]')?.getAttribute('aria-controls')?.replace('app-', '') || 'family';
  const navItems = (A) => A.groups.flatMap(([, items]) => items);

  function paintWho(A) {
    A.root.querySelectorAll('[data-who-name]').forEach((e) => { e.textContent = A.who.name; });
    A.root.querySelectorAll('[data-who-av]').forEach((e) => { e.textContent = initials(A.who.name); });
  }
  const COMMON = {
    go(A, t) {
      const st = A.st; st.view = t.dataset.to;
      ['cer', 'venue', 'studio'].forEach((k) => { if (k in st) st[k] = null; });
      closeLayer(A);
      A.root.querySelector('.rp-main').focus({ preventScroll: true });
    },
    set(A, t) { setP(A.st, t.dataset.k, t.dataset.v); },
    month(A, t) { A.st[t.dataset.k] = ymShift(A.st[t.dataset.k], +t.dataset.n); },
    faq(A, t) { A.st.faq = A.st.faq === +t.dataset.i ? -1 : +t.dataset.i; },
    theme() { document.querySelector('.theme-btn')?.click(); return false; },
    logout(A) { toast(A, 'Bu namuna — tizimga kirish ham, chiqish ham yo‘q. Haqiqiy kabinetga telefon raqam orqali kirasiz.', 'info'); return false; },
    bell(A) { toast(A, 'Yangi bildirishnoma yo‘q', 'info'); return false; },
    premium(A) { toast(A, 'Namunada to‘lov qilinmaydi — Premium haqiqiy kabinetda ulanadi.', 'info'); return false; },
    close(A) { closeLayer(A); return false; },
    view(A, t) { const items = A.items(t.dataset.set); if (!items.length) return false; A.lastFocus = t; A.v = { items, i: +t.dataset.i }; drawViewer(A); return false; },
    vprev(A) { A.v.i = (A.v.i - 1 + A.v.items.length) % A.v.items.length; drawViewer(A); return false; },
    vnext(A) { A.v.i = (A.v.i + 1) % A.v.items.length; drawViewer(A); return false; },
    vplay(A) { playToggle(A); return false; },
  };

  function shell(name) {
    const A = APPS[name], host = stage.querySelector(`[data-app="${name}"]`);
    if (!host) return false;
    const chip = `<button class="rp-chip" data-act="theme" aria-label="Kun yoki tun rejimi">${I('moon', 'moon')}${I('sun', 'sun')}</button>`;
    host.innerHTML = `<div class="rp ${A.cls}">
      <div class="rp-shell">
        <aside class="rp-side lg" aria-label="${A.label}">
          <div class="rp-side-h"><div class="rp-logo"><img src="/img/logo-icon.png" alt="" width="34" height="28"><span>Marosim<em>Go</em></span></div>${chip}</div>
          <nav class="rp-nav" aria-label="${A.label} bo‘limlari"><span class="rp-lens" aria-hidden="true"></span>
            ${A.groups.map(([g, items]) => `<div class="rp-grp"><p>${g}</p>${items.map(([k, l, ic, , pill]) => `<button class="rp-item" data-act="go" data-to="${k}">${I(ic)}<span>${l}</span>${pill ? `<b class="rp-ai">${pill}</b>` : ''}</button>`).join('')}</div>`).join('')}</nav>
          <div class="rp-me"><button data-act="go" data-to="profil"><span class="rp-av" data-who-av>${initials(A.who.name)}</span><span class="t"><b data-who-name>${esc(A.who.name)}</b><small>${A.who.role}</small></span></button>
            <button class="rp-out" data-act="logout" aria-label="Chiqish">${I('logout')}</button></div>
        </aside>
        <header class="rp-head lg"><div class="rp-logo"><img src="/img/logo-icon.png" alt="" width="30" height="25"><span>Marosim<em>Go</em></span></div>
          <div class="rp-row">${chip}<button class="rp-av" data-act="go" data-to="profil" data-who-av aria-label="Profil">${initials(A.who.name)}</button></div></header>
        <main class="rp-main" tabindex="-1"></main>
      </div>
      <nav class="rp-dock lg" aria-label="${A.label} bo‘limlari">${navItems(A).map(([k, l, ic, short]) => `<button data-act="go" data-to="${k}">${I(ic)}${short || l}</button>`).join('')}</nav>
      <div class="rp-layer"></div><div class="rp-toasts" role="status" aria-live="polite"></div></div>`;
    A.root = host.querySelector('.rp');
    A.lastKey = '';
    const root = A.root;
    root.addEventListener('click', (e) => {
      if (e.target.classList.contains('rp-viewer') || e.target.classList.contains('rp-modal')) { closeLayer(A); return; }
      const t = e.target.closest('[data-act]');
      if (!t || !root.contains(t)) return;
      const fn = COMMON[t.dataset.act] || A.act?.[t.dataset.act];
      if (fn && fn(A, t, e) !== false) render(A);
    });
    root.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target, fn = COMMON_SUBMIT[f.dataset.form] || A.submit?.[f.dataset.form];
      if (fn && fn(A, Object.fromEntries(new FormData(f)), f) !== false) render(A);
    });
    root.addEventListener('input', (e) => {
      const el = e.target;
      if (!el.dataset.model) return;
      if (el.dataset.digits !== undefined && /\D/.test(el.value)) el.value = el.value.replace(/\D/g, '');
      setP(A.st, el.dataset.model, el.value);
      if (el.dataset.live !== undefined) render(A);
    });
    root.addEventListener('change', (e) => {
      const el = e.target;
      if (el.matches('input[type=file]')) { if (el.files.length) { A.file?.[el.dataset.file]?.(A, el.files, el.dataset.id); render(A); } el.value = ''; return; }
      if (!el.dataset.model || el.dataset.live !== undefined) return;
      setP(A.st, el.dataset.model, el.value);
      render(A);
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && A.layerOpen) { e.stopPropagation(); closeLayer(A); return; }
      if (A.v && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { A.v.i = (A.v.i + (e.key === 'ArrowRight' ? 1 : -1) + A.v.items.length) % A.v.items.length; drawViewer(A); return; }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('label[tabindex]')) { e.preventDefault(); e.target.querySelector('input[type=file]')?.click(); }
    });
    root.addEventListener('dragover', (e) => { const d = e.target.closest('[data-drop]'); if (d) { e.preventDefault(); d.classList.add('over'); } });
    root.addEventListener('dragleave', (e) => e.target.closest('[data-drop]')?.classList.remove('over'));
    root.addEventListener('drop', (e) => { const d = e.target.closest('[data-drop]'); if (!d) return; e.preventDefault(); d.classList.remove('over'); if (e.dataTransfer.files.length) { startUpload(A, d.dataset.drop, [...e.dataTransfer.files]); render(A); } });
    return true;
  }

  function layer(A, html) {
    if (!A.layerOpen && !A.lastFocus) A.lastFocus = document.activeElement;
    const l = A.root.querySelector('.rp-layer');
    l.innerHTML = html; A.layerOpen = true;
    (l.querySelector('input:not([type=hidden]),select,textarea') || l.querySelector('button'))?.focus({ preventScroll: true });
  }
  function closeLayer(A) {
    if (!A.layerOpen) return;
    cancelAnimationFrame(A.v?.raf); A.v = null;
    A.root.querySelector('.rp-layer').innerHTML = ''; A.layerOpen = false;
    const f = A.lastFocus; A.lastFocus = null;
    if (f?.isConnected) f.focus({ preventScroll: true });
  }
  function modal(A, h, body) {
    A.lastFocus = document.activeElement;
    layer(A, `<div class="rp-modal"><div role="dialog" aria-modal="true" aria-labelledby="${A.name}-mh"><div class="rp-modal-h"><h2 id="${A.name}-mh">${h}</h2><button class="rp-sq" data-act="close" aria-label="Yopish">${I('x')}</button></div>${body}</div></div>`);
  }
  function drawViewer(A) {
    const v = A.v; cancelAnimationFrame(v.raf); v.playing = false; v.t = 0;
    const m = v.items[v.i], n = v.items.length, vid = m.kind === 'video' && m.blob;
    const [mm, ss] = String(m.video || '').split(':').map(Number);
    v.total = (mm * 60 + ss) || 0;
    layer(A, `<div class="rp-viewer" role="dialog" aria-modal="true" aria-label="${esc(m.title)}"><figure>
        <button class="x" data-act="close" aria-label="Yopish">${I('x')}</button>
        <div class="frame">${vid ? `<video src="${m.src}" controls playsinline></video>` : `<img src="${m.src}" alt="${esc(m.title)}">`}<span class="wm">MarosimGo</span>
          ${v.total ? `<button class="rp-play" data-act="vplay" aria-label="Ijro etish yoki to‘xtatish"><b>${I('play')}</b></button><div class="rp-seek"><i></i></div>` : ''}</div>
        <figcaption><button class="rp-sq" data-act="vprev" aria-label="Oldingi"${n < 2 ? ' disabled' : ''}>${I('left')}</button><div><b>${esc(m.title)}</b><small>${m.video ? 'Video' + (v.total ? ' · ' + m.video : '') : 'Surat'} · ${v.i + 1} / ${n}</small></div><button class="rp-sq" data-act="vnext" aria-label="Keyingi"${n < 2 ? ' disabled' : ''}>${I('right')}</button></figcaption></figure></div>`);
    if (m.fresh) m.fresh = false;
  }
  // namunaviy video: surat ustida sekin "kamera harakati", vaqt chizig'i 12 baravar tez yuradi
  function playToggle(A) {
    const v = A.v, fr = A.root.querySelector('.rp-viewer .frame');
    if (!v || !fr || !v.total) return;
    v.playing = !v.playing; fr.classList.toggle('playing', v.playing);
    let last = performance.now();
    const step = (now) => {
      if (!A.v?.playing) return;
      v.t = Math.min(v.total, v.t + (now - last) / 1000 * 12); last = now;
      const bar = fr.querySelector('.rp-seek i'); if (bar) bar.style.width = v.t / v.total * 100 + '%';
      if (v.t >= v.total) { v.playing = false; v.t = 0; fr.classList.remove('playing'); return; }
      v.raf = requestAnimationFrame(step);
    };
    if (v.playing) v.raf = requestAnimationFrame(step);
  }
  function toast(A, msg, kind = 'ok') {
    const tb = A.root.querySelector('.rp-toasts'), el = document.createElement('div');
    el.className = `rp-toast ${kind}`; el.innerHTML = `${I(kind === 'ok' ? 'check' : 'info')}<span>${esc(msg)}</span>`;
    tb.append(el);
    while (tb.children.length > 3) tb.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 3600);
  }
  // tanlangan bo'lim ostidagi shisha linza; yashirin panelda (display:none) o'lcham 0 bo'ladi, shuning uchun keyin qayta o'lchanadi
  function moveLens(A, instant) {
    const nav = A.root.querySelector('.rp-nav'), cur = nav.querySelector('.rp-item[aria-current=page]'), lens = nav.querySelector('.rp-lens');
    if (!cur) { lens.style.opacity = '0'; return; }
    if (!cur.offsetWidth) return;
    const jump = instant || !A.lensReady;
    if (jump) lens.style.transition = 'none';
    Object.assign(lens.style, { opacity: '1', width: cur.offsetWidth + 'px', height: cur.offsetHeight + 'px', transform: `translate(${cur.offsetLeft}px,${cur.offsetTop}px)` });
    if (jump) { lens.getBoundingClientRect(); lens.style.transition = ''; A.lensReady = true; }
  }
  function render(A) {
    const st = A.st, root = A.root, main = root.querySelector('.rp-main');
    // qayta chizishda yozilayotgan maydon fokusini va bosilgan tugma fokusini saqlaymiz
    const ae = main.contains(document.activeElement) ? document.activeElement : null;
    const keep = ae?.dataset.model ? { m: ae.dataset.model, s: ae.selectionStart, e: ae.selectionEnd } : null;
    const keyF = !keep && ae?.dataset.act ? ['act', 'id', 'to', 'k', 'v', 'i', 'd', 'n'].filter((k) => ae.dataset[k] !== undefined).map((k) => `[data-${k}="${CSS.escape(ae.dataset[k])}"]`).join('') : null;
    const scroll = main.scrollTop;
    const key = [st.view, st.cer, st.venue, st.studio, st.tab].join('|');
    main.innerHTML = `<div class="rp-topbar"><button class="rp-bell" data-act="bell" aria-label="Bildirishnomalar">${I('bell')}<i></i></button></div><div class="rp-page${key !== A.lastKey ? ' enter' : ''}">${A.pages[st.view](st)}</div>`;
    main.scrollTop = key !== A.lastKey ? 0 : scroll;
    A.lastKey = key;
    root.querySelectorAll('.rp-item,.rp-dock button').forEach((b) => b.setAttribute('aria-current', b.dataset.to === st.view ? 'page' : 'false'));
    moveLens(A);
    const msgs = main.querySelector('[data-scroll]'); if (msgs) msgs.scrollTop = msgs.scrollHeight;
    if (keep) { const el = main.querySelector(`[data-model="${keep.m}"]`); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch { /* sana va son maydonlarida tanlash yo'q */ } } }
    else if (A.refocus) main.querySelector(A.refocus)?.focus({ preventScroll: true });
    else if (keyF) main.querySelector(keyF)?.focus({ preventScroll: true });
    A.refocus = null;
    if (APPS[activeApp()] === A && urlEl) urlEl.textContent = A.host + A.path(st);
  }

  // ---------- ishga tushirish ----------
  Object.keys(APPS).forEach((n) => { if (shell(n)) render(APPS[n]); });
  const relens = () => { const A = APPS[activeApp()]; if (A.root) moveLens(A, true); };
  box?.addEventListener('tabchange', () => { const A = APPS[activeApp()]; if (urlEl && A.root) urlEl.textContent = A.host + A.path(A.st); relens(); });
  addEventListener('resize', relens);
  document.fonts?.ready.then(relens);
  new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) relens(); }).observe(stage);
})();
