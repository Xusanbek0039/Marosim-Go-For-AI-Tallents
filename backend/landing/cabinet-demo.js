// MarosimGo landing — "Kabinetlar" bo'limidagi uchta ishlaydigan namuna: oila, studiya va to'yxona kabinetlari.
// Uchala ilova bitta umumiy holatni (S) ishlatadi, shuning uchun ular bir-biriga bog'langan:
//   oila bron so'raydi        → to'yxona kabinetida "Kutilmoqda" bo'lib chiqadi → tasdiqlansa oilada holat yangilanadi;
//   studiya egani taklif qiladi → oila kabinetida taklif chiqadi → qabul qilinsa marosim "Marosimlarim"ga qo'shiladi;
//   studiya fayl yuklaydi       → oila galereyasida paydo bo'ladi.
// Hamma ma'lumot o'ylab topilgan, faqat brauzer xotirasida yashaydi va hech qayerga yuborilmaydi.
// Tanlangan haqiqiy fayllar ham faqat shu sahifada (blob: URL) ko'rsatiladi.
(() => {
  'use strict';
  const stage = document.querySelector('.apps-stage');
  if (!stage) return;
  const box = stage.closest('[data-tabs]'), urlEl = box.querySelector('.bar [data-url]');

  // ---------- yordamchilar ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (n) => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const MONTHS_T = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
  const WD = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
  const fmt = (s) => { const d = parse(s); return `${d.getDate()}-${MONTHS[d.getMonth()]}`; };
  const wd = (s) => WD[(parse(s).getDay() + 6) % 7];
  const TODAY = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
  const T = iso(TODAY);
  const rel = (n) => iso(addDays(TODAY, n));
  const SHIFT = { kun: 'Kunduzgi', kech: 'Kechki' };
  const SHIFT_T = { kun: '11:00–16:00', kech: '18:00–23:00' };
  const TYPES = ['Nikoh to‘yi', 'Beshik to‘yi', 'Sunnat to‘yi', 'Fotiha', 'Qiz bazmi', 'Kelin salom', 'Muchal to‘yi', 'Yubiley'];
  const DUR = { '24 soat': 1, '3 kun': 3, '1 hafta': 7, '1 oy': 30 };
  const VIEWER_LIMIT = 5;
  let uid = 1000; const nid = (p) => p + (++uid);
  const bytes = (n) => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? Math.round(n / 1e6) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
  const initials = (s) => String(s).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
  const left = (until) => {
    const ms = until - Date.now(); if (ms <= 0) return 'muddati tugadi';
    const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5);
    return d ? `${d} kun ${h} soat qoldi` : `${h || 1} soat qoldi`;
  };
  const maskPhone = (p) => { const d = p.replace(/\D/g, '').slice(-9); return d.length < 9 ? p : `+998 ${d.slice(0, 2)} *** ** ${d.slice(7)}`; };

  // ---------- namuna ma'lumotlari ----------
  const VENUES = [
    { id: 'v1', name: 'Gulshan saroyi', region: 'Toshkent', district: 'Yunusobod', hue: 345 },
    { id: 'v2', name: 'Bahor koshonasi', region: 'Toshkent', district: 'Chilonzor', hue: 18 },
    { id: 'v3', name: 'Zarafshon', region: 'Samarqand', district: 'Markaz', hue: 38 },
    { id: 'v4', name: 'Afsona', region: 'Buxoro', district: 'Eski shahar', hue: 282 },
    { id: 'v5', name: 'Lola bog‘i', region: 'Farg‘ona', district: 'Marg‘ilon', hue: 150 },
    { id: 'v6', name: 'Navro‘z', region: 'Samarqand', district: 'Bog‘ishamol', hue: 205 },
  ];
  const FAMILIES = ['Karimovlar', 'Rahimovlar', 'Yusupovlar', 'Tursunovlar', 'Nazarovlar', 'Ergashevlar', 'Qodirovlar', 'Saidovlar'];
  const MEDIA_NAMES = ['Kelin salom', 'Nikoh o‘qilishi', 'Birinchi raqs', 'Mehmonlar', 'To‘y kechasi', 'Fotosessiya', 'Qisqa film'];

  let S;
  function seed() {
    let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const halls = [
      { id: 'h1', venue: 'v1', name: 'Katta zal', cap: 600, active: true },
      { id: 'h2', venue: 'v1', name: 'Kichik zal', cap: 250, active: true },
      { id: 'h3', venue: 'v2', name: 'Asosiy zal', cap: 450, active: true },
      { id: 'h4', venue: 'v3', name: 'Oltin zal', cap: 800, active: true },
      { id: 'h5', venue: 'v3', name: 'Ayvon', cap: 300, active: true },
      { id: 'h6', venue: 'v4', name: 'Asosiy zal', cap: 350, active: true },
      { id: 'h7', venue: 'v5', name: 'Bog‘ zali', cap: 500, active: true },
      { id: 'h8', venue: 'v6', name: 'Asosiy zal', cap: 300, active: true },
    ];
    const bookings = [];
    halls.forEach((h) => {
      for (let i = -10; i < 75; i++) {
        const date = rel(i), weekend = [0, 5, 6].includes(parse(date).getDay());
        ['kun', 'kech'].forEach((shift) => {
          const p = (shift === 'kech' ? 0.3 : 0.14) + (weekend ? 0.3 : 0);
          if (rnd() < p) bookings.push({ id: nid('b'), venue: h.venue, hall: h.id, date, shift, who: FAMILIES[Math.floor(rnd() * FAMILIES.length)] + ' oilasi', guests: 50 * Math.round((h.cap * (0.45 + rnd() * 0.5)) / 50), status: 'ok', mine: false });
        });
      }
    });
    // to'yxona kabinetini ochganda ko'rinadigan, javob kutayotgan so'rovlar
    const free = (hall, from) => { for (let i = from; i < from + 30; i++) for (const shift of ['kech', 'kun']) { const date = rel(i); if (!bookings.some((b) => b.hall === hall && b.date === date && b.shift === shift && b.status === 'ok')) return { date, shift }; } };
    [['h1', 6, 'Abdullayevlar oilasi', 420], ['h2', 9, 'Mirzayevlar oilasi', 180], ['h1', 17, 'Xolmatovlar oilasi', 550]].forEach(([hall, from, who, guests]) => bookings.push({ id: nid('b'), venue: 'v1', hall, ...free(hall, from), who, guests, status: 'pending', mine: false, created: Date.now() - from * 36e5 }));
    bookings.push({ id: nid('b'), venue: 'v1', hall: 'h2', ...free('h2', 22), who: 'Hamidovlar oilasi', guests: 300, status: 'no', mine: false, note: 'Mehmonlar soni zal sig‘imidan ko‘p' });
    bookings.push({ id: nid('b'), venue: 'v2', hall: 'h3', ...free('h3', 40), who: 'Siz', guests: 320, status: 'ok', mine: true, created: Date.now() - 3 * 864e5 });

    const media = (n, base, hue) => Array.from({ length: n }, (_, i) => ({ id: nid('m'), kind: i % 3 === 0 ? 'video' : 'photo', name: MEDIA_NAMES[(i + base) % MEDIA_NAMES.length], hue: (hue + i * 23) % 360, dur: `${pad(3 + (i * 7) % 40)}:${pad((i * 17) % 60)}` }));
    const ceremonies = [
      { id: 'c1', title: 'Aziz & Madina', type: 'Nikoh to‘yi', date: rel(-18), time: '18:00', owner: 'accepted', mine: true, media: media(7, 0, 340) },
      { id: 'c2', title: 'Sardorbek', type: 'Sunnat to‘yi', date: rel(-6), time: '11:00', owner: 'accepted', mine: false, media: media(4, 2, 200) },
      { id: 'c3', title: 'Kamola & Jasur', type: 'Fotiha', date: rel(-2), time: '16:00', owner: 'invited', mine: true, ownerPhone: '+998 90 *** ** 12', media: media(3, 4, 20) },
      { id: 'c4', title: 'Nilufar', type: 'Qiz bazmi', date: rel(1), time: '17:00', owner: 'none', mine: false, media: [] },
      { id: 'c5', title: 'Doniyor & Sevara', type: 'Nikoh to‘yi', date: rel(3), time: '18:00', owner: 'none', mine: false, media: [] },
      { id: 'c6', title: 'Bobur', type: 'Muchal to‘yi', date: rel(5), time: '12:00', owner: 'none', mine: false, media: [] },
      { id: 'c7', title: 'Otabek & Zarina', type: 'Nikoh to‘yi', date: rel(9), time: '18:00', owner: 'none', mine: false, media: [] },
    ];
    const viewers = [
      { id: nid('w'), cer: 'c1', name: 'Buvijon', phone: '+998 93 *** ** 41', dur: '1 oy', status: 'active', until: Date.now() + 26 * 864e5 },
      { id: nid('w'), cer: 'c1', name: 'Sherzod aka', phone: '+998 97 *** ** 08', dur: '3 kun', status: 'active', until: Date.now() + 2 * 864e5 + 5 * 36e5 },
    ];
    S = { halls, bookings, ceremonies, viewers, uploads: [] };
    state.family = { view: 'toyxonalar', venue: null, hall: null, month: 0, date: null, shift: null, guests: 300, q: '', region: 'all', capMin: 0, cer: 'c1', media: null, vname: '', vphone: '', vdur: '3 kun' };
    state.studio = { view: 'grafik', week: 0, open: 'c4', creating: false, ntitle: '', ntype: TYPES[0], ndate: rel(14), invitePhone: '' };
    state.venue = { view: 'bronlar', filter: 'pending', hall: 'h1', month: 0, day: null, hname: '', hcap: 200 };
  }
  const state = {};

  // ---------- holat bo'yicha so'rovlar ----------
  const venue = (id) => VENUES.find((v) => v.id === id);
  const hall = (id) => S.halls.find((h) => h.id === id);
  const hallsOf = (v, all) => S.halls.filter((h) => h.venue === v && (all || h.active));
  const capOf = (v) => Math.max(0, ...hallsOf(v).map((h) => h.cap));
  const cer = (id) => S.ceremonies.find((c) => c.id === id);
  const slot = (hallId, date, shift) => S.bookings.filter((b) => b.hall === hallId && b.date === date && b.shift === shift && b.status !== 'cancel' && b.status !== 'no');
  const taken = (hallId, date, shift) => slot(hallId, date, shift).find((b) => b.status === 'ok' || b.status === 'block');
  const freeShifts = (v, days = 30) => {
    let n = 0;
    hallsOf(v).forEach((h) => { for (let i = 0; i < days; i++) ['kun', 'kech'].forEach((s) => { if (!taken(h.id, rel(i), s)) n++; }); });
    return n;
  };
  const viewersOf = (c) => S.viewers.filter((w) => w.cer === c);
  const STATUS = { pending: ['Kutilmoqda', 'amber'], ok: ['Tasdiqlandi', 'ok'], no: ['Rad etildi', 'bad'], cancel: ['Bekor qilindi', 'mute'], block: ['Yopiq', 'mute'] };
  const badge = (st) => `<span class="ma-badge ${STATUS[st][1]}">${STATUS[st][0]}</span>`;

  // ---------- umumiy qismlar ----------
  function monthGrid(offset, cell) {
    const first = new Date(TODAY.getFullYear(), TODAY.getMonth() + offset, 1);
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    let html = WD.map((d) => `<span class="ma-wd">${d}</span>`).join('') + '<span class="ma-pad"></span>'.repeat(lead);
    for (let d = 1; d <= days; d++) html += cell(iso(new Date(first.getFullYear(), first.getMonth(), d)), d);
    return { title: `${MONTHS_T[first.getMonth()]} ${first.getFullYear()}`, html };
  }
  const monthNav = (title, off, max = 5) => `<div class="ma-mnav"><button class="ma-icon" data-act="month" data-d="-1" ${off <= 0 ? 'disabled' : ''} aria-label="Oldingi oy">${ic('left')}</button><b>${title}</b><button class="ma-icon" data-act="month" data-d="1" ${off >= max ? 'disabled' : ''} aria-label="Keyingi oy">${ic('right')}</button></div>`;
  const thumb = (m, cls = '') => m.url && m.kind === 'photo'
    ? `<span class="ma-art ${cls}" style="background-image:url('${m.url}')"></span>`
    : `<span class="ma-art ${cls}" style="--h:${m.hue}">${m.kind === 'video' ? `<i class="ma-play">${ic('play')}</i>` : ic('image')}</span>`;
  const empty = (icon, title, text, btn = '') => `<div class="ma-empty">${ic(icon)}<b>${title}</b><p>${text}</p>${btn}</div>`;
  const seg = (act, cur, items) => `<div class="ma-seg" role="group">${items.map(([v, l]) => `<button data-act="${act}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>`;

  // =====================================================================
  //  01 · OILA
  // =====================================================================
  const FAMILY = {
    title: 'Oilaviy kabinet', host: 'userlogin.marosimgo.uz', user: 'Madina A.', role: 'Marosim egasi',
    nav: [['toyxonalar', 'To‘yxonalar', 'castle'], ['bronlarim', 'Bronlarim', 'calendar'], ['marosimlar', 'Marosimlarim', 'film']],
    badge: { bronlarim: () => S.bookings.filter((b) => b.mine && b.status === 'pending').length, marosimlar: () => S.ceremonies.filter((c) => c.mine && c.owner === 'invited').length },
    path: (st) => st.view === 'toyxonalar' && st.venue ? `/toyxonalar/${st.venue}` : '/' + st.view,
    heading: (st) => st.view === 'toyxonalar' ? (st.venue ? venue(st.venue).name : 'To‘yxonalar katalogi') : st.view === 'bronlarim' ? 'Bron so‘rovlarim' : 'Marosimlarim',
    views: {
      toyxonalar(st) { return st.venue ? familyVenue(st) : familyCatalog(st); },
      bronlarim() {
        const mine = S.bookings.filter((b) => b.mine).sort((a, b) => a.date.localeCompare(b.date));
        if (!mine.length) return empty('calendar', 'Hali bron so‘rovi yo‘q', 'Katalogdan to‘yxona tanlab, bo‘sh smenaga so‘rov yuboring.', `<button class="ma-btn" data-act="view" data-v="toyxonalar">To‘yxona tanlash</button>`);
        const hint = mine.some((b) => b.status === 'pending' && b.venue === 'v1')
          ? `<div class="ma-hint">${ic('castle')}<span><b>Namunani davom ettiring:</b> «Gulshan saroyi» kabinetiga o‘tib, so‘rovingizni tasdiqlang yoki rad eting.</span><button class="ma-btn sm" data-act="goto" data-tab="venue" data-v="bronlar">03 To‘yxona →</button></div>` : '';
        return hint + `<div class="ma-list">${mine.map((b) => { const v = venue(b.venue);
          return `<div class="ma-row"><span class="ma-art sm" style="--h:${v.hue}">${ic('castle')}</span>
            <div class="ma-row-m"><b>${v.name}</b><small>${hall(b.hall).name} · ${b.guests} mehmon</small></div>
            <div class="ma-row-m"><b>${fmt(b.date)}, ${wd(b.date)}</b><small>${SHIFT[b.shift]} · ${SHIFT_T[b.shift]}</small></div>
            ${badge(b.status)}
            ${b.status === 'pending' ? `<button class="ma-ghost" data-act="cancelBooking" data-id="${b.id}">Bekor qilish</button>` : '<span class="ma-row-sp"></span>'}</div>`; }).join('')}</div>
          <p class="ma-note">${ic('clock')} So‘rov to‘yxona tasdiqlamaguncha sana band hisoblanmaydi. Tasdiqlangan bron o‘z-o‘zidan media arxiv ochmaydi — uni studiya yaratadi.</p>`;
      },
      marosimlar(st) {
        const invites = S.ceremonies.filter((c) => c.mine && c.owner === 'invited');
        const mine = S.ceremonies.filter((c) => c.mine && c.owner === 'accepted');
        let html = invites.map((c) => `<div class="ma-invite">${ic('film')}<div><b>Yangi taklif: «${esc(c.title)}» — ${c.type}</b><small>Nur Studio sizni marosim egasi sifatida taklif qildi · ${c.ownerPhone || ''}</small></div>
          <button class="ma-btn sm" data-act="acceptInvite" data-id="${c.id}">Qabul qilish</button><button class="ma-ghost" data-act="declineInvite" data-id="${c.id}">Rad etish</button></div>`).join('');
        if (!mine.length) return html + empty('film', 'Marosim hali yo‘q', 'Studiya marosim ochib sizni taklif qilganda u shu yerda paydo bo‘ladi.');
        if (!mine.some((c) => c.id === st.cer)) st.cer = mine[0].id;
        const c = cer(st.cer), ws = viewersOf(c.id), full = ws.length >= VIEWER_LIMIT;
        html += mine.length > 1 ? `<div class="ma-chips">${mine.map((m) => `<button data-act="cer" data-id="${m.id}" aria-pressed="${m.id === c.id}">${esc(m.title)}</button>`).join('')}</div>` : '';
        html += `<div class="ma-cols wide">
          <div class="ma-panel">
            <div class="ma-ph"><div><b>${esc(c.title)}</b><small>${c.type} · ${fmt(c.date)} · Nur Studio</small></div><span class="ma-count">${c.media.length} ta fayl</span></div>
            ${c.media.length ? `<div class="ma-gallery">${c.media.map((m, i) => `<button class="ma-tile${m.fresh ? ' fresh' : ''}" data-act="openMedia" data-i="${i}" aria-label="${esc(m.name)} — ochish">${thumb(m)}<span class="ma-tile-t">${esc(m.name)}${m.kind === 'video' ? `<em>${m.dur}</em>` : ''}</span></button>`).join('')}</div>`
              : empty('upload', 'Media hali yuklanmagan', 'Studiya tayyor video va suratlarni yuklaganda ular shu yerda chiqadi.', `<button class="ma-btn sm" data-act="goto" data-tab="studio" data-v="marosimlar" data-open="${c.id}">02 Studiyada yuklash →</button>`)}
          </div>
          <div class="ma-panel">
            <div class="ma-ph"><div><b>Yaqinlarga ulashish</b><small>Ko‘ruvchilar: ${ws.length} / ${VIEWER_LIMIT} (obunasiz)</small></div>${ic('share')}</div>
            <div class="ma-meter"><i style="width:${ws.length / VIEWER_LIMIT * 100}%"></i></div>
            <div class="ma-form">
              <input class="ma-in" data-model="vname" placeholder="Ism, masalan: Xolajon" maxlength="30" value="${esc(st.vname)}" ${full ? 'disabled' : ''} aria-label="Ko‘ruvchi ismi">
              <input class="ma-in" data-model="vphone" inputmode="tel" placeholder="+998 90 123 45 67" maxlength="17" value="${esc(st.vphone)}" ${full ? 'disabled' : ''} aria-label="Telefon raqami">
              ${seg('vdur', st.vdur, Object.keys(DUR).map((k) => [k, k]))}
              <button class="ma-btn" data-act="invite" ${full ? 'disabled' : ''}>${ic('share')} Taklif yuborish</button>
              ${full ? '<p class="ma-err">Obunasiz limit — 5 ko‘ruvchi. Kimnidir bekor qiling yoki obunani faollashtiring.</p>' : ''}
            </div>
            <div class="ma-viewers">${ws.map((w) => `<div class="ma-viewer"><span class="ma-av">${esc(initials(w.name))}</span><div><b>${esc(w.name)}</b><small>${w.status === 'pending' ? 'Taklif yuborildi · qabul qilinishi kutilmoqda' : `Faol · ${w.dur} · ${left(w.until)}`}</small></div><button class="ma-icon" data-act="revoke" data-id="${w.id}" aria-label="${esc(w.name)} ruxsatini bekor qilish" title="Ruxsatni bekor qilish">${ic('x')}</button></div>`).join('') || '<p class="ma-muted">Hali hech kim taklif qilinmagan.</p>'}</div>
            <p class="ma-note">${ic('lock')} Ko‘ruvchi faqat ko‘radi, yuklab ololmaydi. Muddat taklif qabul qilingandan boshlanadi.</p>
          </div></div>`;
        return html;
      },
    },
    model: { q: 'grid', region: 'grid', capMin: 'grid' },
    parts: { grid: (st) => familyCards(st) },
    acts: {
      openVenue(st, el) { Object.assign(st, { venue: el.dataset.id, hall: hallsOf(el.dataset.id)[0]?.id, month: 0, date: null, shift: null }); },
      back(st) { st.venue = null; },
      hall(st, el) { st.hall = el.dataset.v; st.shift = null; },
      month(st, el) { st.month = Math.max(0, Math.min(5, st.month + Number(el.dataset.d))); },
      day(st, el) { st.date = el.dataset.date; st.shift = ['kech', 'kun'].find((s) => !taken(st.hall, st.date, s) && !mineSlot(st.hall, st.date, s)) || null; },
      shift(st, el) { st.shift = el.dataset.v; },
      guests(st, el) { st.guests = Math.max(20, Math.min(1500, st.guests + Number(el.dataset.d))); },
      request(st) {
        const h = hall(st.hall);
        if (!st.date || !st.shift) return toast('family', 'Avval sana va smenani tanlang.', 'bad');
        if (st.guests > h.cap) return toast('family', `${h.name} sig‘imi — ${h.cap} mehmon. Kichikroq son yoki boshqa zal tanlang.`, 'bad');
        if (taken(st.hall, st.date, st.shift) || mineSlot(st.hall, st.date, st.shift)) return toast('family', 'Bu smenaga so‘rov yuborib bo‘lmaydi.', 'bad');
        S.bookings.push({ id: nid('b'), venue: st.venue, hall: st.hall, date: st.date, shift: st.shift, who: 'Siz', guests: st.guests, status: 'pending', mine: true, created: Date.now() });
        const v1 = st.venue === 'v1';
        toast('family', `So‘rov yuborildi: ${fmt(st.date)}, ${SHIFT[st.shift].toLowerCase()} smena. To‘yxona tasdiqlashini kuting.`, 'ok',
          v1 ? { label: '03 To‘yxonada ko‘rish', tab: 'venue', v: 'bronlar' } : { label: 'Bronlarim', tab: 'family', v: 'bronlarim' });
        st.shift = null;
      },
      cancelBooking(st, el) { const b = S.bookings.find((x) => x.id === el.dataset.id); if (b?.status === 'pending') { b.status = 'cancel'; toast('family', 'So‘rov bekor qilindi.'); } },
      acceptInvite(st, el) { const c = cer(el.dataset.id); c.owner = 'accepted'; st.cer = c.id; toast('family', `«${c.title}» marosimiga ega sifatida qo‘shildingiz.`, 'ok', { label: 'Studiyada ko‘rish', tab: 'studio', v: 'marosimlar', open: c.id }); },
      declineInvite(st, el) { const c = cer(el.dataset.id); c.owner = 'none'; c.mine = false; c.ownerPhone = ''; toast('family', 'Taklif rad etildi. Studiya buni o‘z kabinetida ko‘radi.'); },
      cer(st, el) { st.cer = el.dataset.id; },
      vdur(st, el) { st.vdur = el.dataset.v; },
      invite(st) {
        const name = st.vname.trim(), digits = st.vphone.replace(/\D/g, '');
        if (name.length < 2) return toast('family', 'Ko‘ruvchining ismini yozing.', 'bad');
        if (digits.length < 9) return toast('family', 'Telefon raqamini to‘liq kiriting: +998 90 123 45 67', 'bad');
        if (viewersOf(st.cer).length >= VIEWER_LIMIT) return toast('family', 'Ko‘ruvchilar limiti to‘lgan.', 'bad');
        const w = { id: nid('w'), cer: st.cer, name, phone: maskPhone(st.vphone), dur: st.vdur, status: 'pending' };
        S.viewers.push(w); st.vname = ''; st.vphone = '';
        toast('family', `${name}ga taklif yuborildi (${w.dur}).`, 'ok');
        later(3500, () => { if (!S.viewers.includes(w)) return; w.status = 'active'; w.until = Date.now() + DUR[w.dur] * 864e5; toast('family', `${name} taklifni qabul qildi — muddat hozir boshlandi.`, 'ok'); });
      },
      revoke(st, el) { const w = S.viewers.find((x) => x.id === el.dataset.id); S.viewers = S.viewers.filter((x) => x !== w); if (w) toast('family', `${w.name} uchun ruxsat bekor qilindi.`); },
      openMedia(st, el) { openLightbox(Number(el.dataset.i)); return false; },
    },
  };
  const mineSlot = (h, d, s) => S.bookings.some((b) => b.mine && b.hall === h && b.date === d && b.shift === s && b.status === 'pending');
  function familyCards(st) {
    const q = st.q.trim().toLowerCase();
    const list = VENUES.filter((v) => (st.region === 'all' || v.region === st.region) && capOf(v.id) >= st.capMin && (!q || (v.name + ' ' + v.district).toLowerCase().includes(q)));
    if (!list.length) return empty('search', 'Hech narsa topilmadi', 'Filtrlarni o‘zgartirib ko‘ring.');
    return list.map((v) => { const hs = hallsOf(v.id);
      return `<button class="ma-card" data-act="openVenue" data-id="${v.id}"><span class="ma-art" style="--h:${v.hue}">${ic('castle')}<em>${v.region}</em></span>
        <span class="ma-card-b"><b>${v.name}</b><small>${ic('pin')} ${v.region}, ${v.district}</small>
        <span class="ma-tags"><em>${capOf(v.id)} gacha mehmon</em><em>${hs.length} zal</em></span>
        <span class="ma-free">${freeShifts(v.id)} bo‘sh smena · 30 kun</span></span></button>`; }).join('');
  }
  function familyCatalog(st) {
    const regions = ['all', ...new Set(VENUES.map((v) => v.region))];
    return `<div class="ma-filters">
      <label class="ma-search">${ic('search')}<input data-model="q" placeholder="Nomi yoki tuman" value="${esc(st.q)}" aria-label="To‘yxona qidirish"></label>
      <select class="ma-in" data-model="region" aria-label="Hudud">${regions.map((r) => `<option value="${r}" ${r === st.region ? 'selected' : ''}>${r === 'all' ? 'Barcha hududlar' : r}</option>`).join('')}</select>
      <select class="ma-in" data-model="capMin" data-num aria-label="Mehmonlar soni">${[[0, 'Istalgan sig‘im'], [300, '300+ mehmon'], [500, '500+ mehmon'], [700, '700+ mehmon']].map(([v, l]) => `<option value="${v}" ${v === st.capMin ? 'selected' : ''}>${l}</option>`).join('')}</select>
    </div><div class="ma-grid" data-part="grid">${familyCards(st)}</div>`;
  }
  function familyVenue(st) {
    const v = venue(st.venue), hs = hallsOf(v.id);
    if (!hs.some((h) => h.id === st.hall)) st.hall = hs[0]?.id;
    if (!st.hall) return `<button class="ma-back" data-act="back">${ic('left')} Katalog</button>` + empty('castle', 'Faol zal yo‘q', 'To‘yxona hozircha zallarni yopib qo‘ygan.');
    const h = hall(st.hall);
    const m = monthGrid(st.month, (date, d) => {
      const past = date < T, st2 = (s) => taken(h.id, date, s) ? 'busy' : mineSlot(h.id, date, s) ? 'mine' : 'free';
      return `<button class="ma-day${date === st.date ? ' sel' : ''}${date === T ? ' today' : ''}" data-act="day" data-date="${date}" ${past ? 'disabled' : ''} aria-label="${fmt(date)}">${d}<span class="ma-dots"><i class="${st2('kun')}"></i><i class="${st2('kech')}"></i></span></button>`;
    });
    const shifts = st.date ? ['kun', 'kech'].map((s) => {
      const t = taken(h.id, st.date, s), mine = mineSlot(h.id, st.date, s);
      return `<button class="ma-shift${st.shift === s ? ' sel' : ''}" data-act="shift" data-v="${s}" ${t || mine ? 'disabled' : ''}><b>${SHIFT[s]}</b><small>${SHIFT_T[s]}</small><em>${t ? 'Band' : mine ? 'So‘rovingiz bor' : 'Bo‘sh'}</em></button>`;
    }).join('') : '<p class="ma-muted">Kalendardan bo‘sh kunni tanlang.</p>';
    return `<button class="ma-back" data-act="back">${ic('left')} Katalog</button>
      <div class="ma-vhead" style="--h:${v.hue}"><span class="ma-art sm" style="--h:${v.hue}">${ic('castle')}</span><div><b>${v.name}</b><small>${ic('pin')} ${v.region}, ${v.district} · ${hs.length} zal</small></div></div>
      <div class="ma-cols">
        <div class="ma-panel">
          ${seg('hall', st.hall, hs.map((x) => [x.id, `${x.name} · ${x.cap}`]))}
          ${monthNav(m.title, st.month)}
          <div class="ma-cal">${m.html}</div>
          <div class="ma-legend"><span><i class="free"></i>Bo‘sh</span><span><i class="busy"></i>Band</span><span><i class="mine"></i>So‘rovingiz</span><span class="ma-muted">chap — kunduzgi, o‘ng — kechki</span></div>
        </div>
        <div class="ma-panel ma-book">
          <div class="ma-ph"><div><b>Bron so‘rovi</b><small>${st.date ? `${fmt(st.date)}, ${wd(st.date)} · ${h.name}` : h.name}</small></div>${ic('calendar')}</div>
          <div class="ma-shifts">${shifts}</div>
          <div class="ma-field"><span>Mehmonlar soni</span><div class="ma-step"><button class="ma-icon" data-act="guests" data-d="-50" aria-label="Kamaytirish">−</button><b>${st.guests}</b><button class="ma-icon" data-act="guests" data-d="50" aria-label="Ko‘paytirish">+</button></div></div>
          ${st.guests > h.cap ? `<p class="ma-err">Zal sig‘imi ${h.cap} mehmon.</p>` : ''}
          <button class="ma-btn" data-act="request" ${st.date && st.shift && st.guests <= h.cap ? '' : 'disabled'}>So‘rov yuborish</button>
          <p class="ma-note">${ic('clock')} Sana to‘yxona tasdiqlagandan keyingina band bo‘ladi.</p>
        </div>
      </div>`;
  }

  // =====================================================================
  //  02 · STUDIYA
  // =====================================================================
  const STUDIO = {
    title: 'Studiya kabineti', host: 'studio.marosimgo.uz', user: 'Nur Studio', role: 'Video studiya',
    nav: [['grafik', 'Grafik', 'calendar'], ['marosimlar', 'Marosimlar', 'film'], ['yuklamalar', 'Yuklamalar', 'upload']],
    badge: { yuklamalar: () => S.uploads.filter((u) => u.p < 100).length, marosimlar: () => S.ceremonies.filter((c) => c.date <= T && !c.media.length).length },
    path: (st) => '/' + st.view,
    heading: (st) => ({ grafik: 'Ish grafigi', marosimlar: 'Marosimlar', yuklamalar: 'Yuklamalar' })[st.view],
    views: {
      grafik(st) {
        const mon = addDays(TODAY, -((TODAY.getDay() + 6) % 7) + st.week * 7), days = Array.from({ length: 7 }, (_, i) => iso(addDays(mon, i)));
        const ev = (d) => S.ceremonies.filter((c) => c.date === d);
        const wk = days.reduce((n, d) => n + ev(d).length, 0);
        const waiting = S.ceremonies.filter((c) => c.date <= T && !c.media.length).length, noOwner = S.ceremonies.filter((c) => c.owner === 'none').length;
        return `<div class="ma-stats">
            <div><b>${wk}</b><small>shu haftada marosim</small></div>
            <div><b>${waiting}</b><small>media kutilmoqda</small></div>
            <div><b>${noOwner}</b><small>ega taklif qilinmagan</small></div>
          </div>
          <div class="ma-mnav"><button class="ma-icon" data-act="week" data-d="-1" aria-label="Oldingi hafta">${ic('left')}</button><b>${fmt(days[0])} — ${fmt(days[6])}</b><button class="ma-icon" data-act="week" data-d="1" aria-label="Keyingi hafta">${ic('right')}</button>${st.week ? '<button class="ma-ghost" data-act="week" data-d="0">Bugun</button>' : ''}</div>
          <div class="ma-week">${days.map((d) => `<div class="ma-wcol${d === T ? ' today' : ''}"><span class="ma-wh">${wd(d)} <b>${parse(d).getDate()}</b></span>
            ${ev(d).map((c) => `<button class="ma-ev${c.date < T ? ' past' : ''}" data-act="openCer" data-id="${c.id}"><b>${c.time}</b><span>${esc(c.title)}</span><small>${c.type}</small></button>`).join('') || '<span class="ma-free-day">—</span>'}</div>`).join('')}</div>
          <button class="ma-btn sm" data-act="newCer">${ic('plus')} Yangi marosim</button>`;
      },
      marosimlar(st) {
        const list = [...S.ceremonies].sort((a, b) => b.date.localeCompare(a.date));
        const form = st.creating ? `<div class="ma-panel ma-newcer">
            <input class="ma-in" data-model="ntitle" placeholder="Marosim nomi, masalan: Ali & Laylo" maxlength="40" value="${esc(st.ntitle)}" aria-label="Marosim nomi">
            <select class="ma-in" data-model="ntype" aria-label="Marosim turi">${TYPES.map((t) => `<option ${t === st.ntype ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <input class="ma-in" type="date" data-model="ndate" value="${st.ndate}" aria-label="Sana">
            <button class="ma-btn" data-act="createCer">Yaratish</button><button class="ma-ghost" data-act="newCer">Bekor</button>
          </div>` : `<button class="ma-btn sm" data-act="newCer">${ic('plus')} Yangi marosim</button>`;
        return form + `<div class="ma-list">${list.map((c) => {
          const open = st.open === c.id, ob = { none: ['Ega yo‘q', 'mute'], invited: ['Taklif yuborildi', 'amber'], accepted: ['Ega qo‘shildi', 'ok'] }[c.owner];
          return `<div class="ma-cer${open ? ' open' : ''}"><button class="ma-row" data-act="openCer" data-id="${c.id}" aria-expanded="${open}">
              <span class="ma-art sm" style="--h:${(c.title.length * 37) % 360}">${ic('film')}</span>
              <span class="ma-row-m"><b>${esc(c.title)}</b><small>${c.type}</small></span>
              <span class="ma-row-m"><b>${fmt(c.date)}</b><small>${c.time}</small></span>
              <span class="ma-badge ${ob[1]}">${ob[0]}</span><span class="ma-count">${c.media.length} fayl</span></button>
            ${open ? studioCer(c, st) : ''}</div>`; }).join('')}</div>`;
      },
      yuklamalar() {
        if (!S.uploads.length) return empty('upload', 'Yuklamalar yo‘q', 'Marosimni ochib, video yoki suratlarni tanlang — yuklash jarayoni shu yerda ko‘rinadi.', `<button class="ma-btn sm" data-act="view" data-v="marosimlar">Marosimlarga o‘tish</button>`);
        return `<div class="ma-list">${[...S.uploads].reverse().map((u) => `<div class="ma-row ma-up"><span class="ma-art sm" style="--h:${u.hue}">${ic(u.kind === 'video' ? 'film' : 'image')}</span>
          <div class="ma-row-m"><b>${esc(u.name)}</b><small>${esc(cer(u.cer)?.title || '')} · ${bytes(u.size)}</small></div>
          <div class="ma-prog" data-up="${u.id}"><i style="width:${u.p}%"></i></div><span class="ma-pct" data-upt="${u.id}">${u.p < 100 ? Math.floor(u.p) + '%' : 'Tayyor'}</span></div>`).join('')}</div>
          <p class="ma-note">${ic('lock')} Namunada fayllar kompyuteringizdan chiqmaydi — yuklash jarayoni faqat ko‘rsatiladi.</p>`;
      },
    },
    acts: {
      week(st, el) { const d = Number(el.dataset.d); st.week = d ? st.week + d : 0; },
      openCer(st, el) { st.open = st.open === el.dataset.id && st.view === 'marosimlar' ? null : el.dataset.id; st.view = 'marosimlar'; },
      newCer(st) { st.creating = !st.creating; st.view = 'marosimlar'; },
      createCer(st) {
        const title = st.ntitle.trim();
        if (title.length < 2) return toast('studio', 'Marosim nomini yozing.', 'bad');
        if (!st.ndate) return toast('studio', 'Sanani tanlang.', 'bad');
        const c = { id: nid('c'), title, type: st.ntype, date: st.ndate, time: '18:00', owner: 'none', mine: false, media: [] };
        S.ceremonies.push(c); Object.assign(st, { creating: false, ntitle: '', open: c.id });
        toast('studio', `«${title}» marosimi yaratildi. Endi egasini taklif qiling.`, 'ok');
      },
      ownerInvite(st, el) {
        const c = cer(el.dataset.id), d = st.invitePhone.replace(/\D/g, '');
        if (d.length < 9) return toast('studio', 'Ega telefonini to‘liq kiriting.', 'bad');
        Object.assign(c, { owner: 'invited', mine: true, ownerPhone: maskPhone(st.invitePhone) }); st.invitePhone = '';
        toast('studio', 'Taklif yuborildi. Namunada u sizning oila kabinetingizga keladi.', 'ok', { label: '01 Oilada qabul qilish', tab: 'family', v: 'marosimlar' });
      },
      sample(st, el) { addUploads(el.dataset.id, [{ name: 'kelin-salom.mp4', size: 2.4e9, type: 'video/mp4' }, { name: 'fotosessiya-012.jpg', size: 8.6e6, type: 'image/jpeg' }, { name: 'qisqa-film.mp4', size: 9.1e8, type: 'video/mp4' }]); },
      pick(st, el) { stage.querySelector(`input[type=file][data-cer="${el.dataset.id}"]`)?.click(); return false; },
    },
  };
  function studioCer(c, st) {
    const owner = c.owner === 'none'
      ? `<div class="ma-inline"><input class="ma-in" data-model="invitePhone" inputmode="tel" placeholder="Ega telefoni: +998 90 123 45 67" maxlength="17" value="${esc(st.invitePhone)}" aria-label="Ega telefoni"><button class="ma-btn sm" data-act="ownerInvite" data-id="${c.id}">Egani taklif qilish</button></div>`
      : `<p class="ma-muted">${c.owner === 'invited' ? `Taklif ${c.ownerPhone || ''} raqamiga yuborilgan — ega qabul qilishi kutilmoqda.` : 'Ega taklifni qabul qilgan. Yuklangan media uning kabinetida ko‘rinadi.'}</p>`;
    return `<div class="ma-cer-b">
      <div><h5>Marosim egasi</h5>${owner}</div>
      <div><h5>Video va suratlar</h5>
        <div class="ma-drop" data-drop="${c.id}">${ic('upload')}<span><b>Fayllarni shu yerga tashlang</b> yoki tanlang · video, surat</span>
          <button class="ma-btn sm" data-act="pick" data-id="${c.id}">Fayl tanlash</button><button class="ma-ghost" data-act="sample" data-id="${c.id}">Namuna fayllar</button>
          <input type="file" data-cer="${c.id}" accept="image/*,video/*" multiple hidden></div>
        ${c.media.length ? `<div class="ma-strip">${c.media.slice(-8).map((m) => thumb(m, 'sm')).join('')}</div>` : ''}
      </div></div>`;
  }
  const blobs = [];
  function addUploads(cerId, files) {
    const c = cer(cerId); if (!c) return;
    [...files].slice(0, 8).forEach((f, i) => {
      const kind = /^video/.test(f.type) ? 'video' : 'photo', real = f instanceof Blob;
      const url = real ? URL.createObjectURL(f) : null; if (url) blobs.push(url);
      S.uploads.push({ id: nid('u'), cer: cerId, name: f.name, size: f.size, kind, url, hue: (cerId.length * 40 + i * 50) % 360, p: 0, speed: 100 / (16 + Math.min(30, f.size / 1.2e8) + i * 4) });
    });
    toast('studio', `${Math.min(files.length, 8)} ta fayl yuklanmoqda…`, 'ok', { label: 'Yuklamalar', tab: 'studio', v: 'yuklamalar' });
    pump();
  }
  let pumping = false;
  function pump() {
    if (pumping) return; pumping = true;
    const tick = () => {
      const active = S.uploads.filter((u) => u.p < 100);
      if (!active.length) { pumping = false; return; }
      active.forEach((u) => {
        u.p = Math.min(100, u.p + u.speed * (0.6 + Math.random() * 0.8));
        stage.querySelectorAll(`[data-up="${u.id}"] i`).forEach((i) => { i.style.width = u.p + '%'; });
        stage.querySelectorAll(`[data-upt="${u.id}"]`).forEach((t) => { t.textContent = u.p < 100 ? Math.floor(u.p) + '%' : 'Tayyor'; });
        if (u.p >= 100) {
          const c = cer(u.cer);
          c?.media.push({ id: nid('m'), kind: u.kind, name: u.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '), hue: u.hue, url: u.url, dur: '04:12', fresh: true });
          if (!S.uploads.some((x) => x.p < 100)) toast('studio', c?.mine && c.owner === 'accepted' ? 'Yuklash tugadi. Fayllar egasining galereyasida ko‘rinadi.' : 'Yuklash tugadi.', 'ok',
            c?.mine && c.owner === 'accepted' ? { label: '01 Oilada ko‘rish', tab: 'family', v: 'marosimlar', cer: c.id } : null);
          refresh();
        }
      });
      setTimeout(tick, 140);
    };
    tick();
  }

  // =====================================================================
  //  03 · TO'YXONA
  // =====================================================================
  const VENUE = {
    title: 'To‘yxona kabineti', host: 'toyxona.marosimgo.uz', user: 'Gulshan saroyi', role: 'To‘yxona egasi',
    nav: [['bronlar', 'Bronlar', 'list'], ['jadval', 'Bandlik jadvali', 'calendar'], ['zallar', 'Zallar', 'castle']],
    badge: { bronlar: () => S.bookings.filter((b) => b.venue === 'v1' && b.status === 'pending').length },
    path: (st) => '/' + st.view,
    heading: (st) => ({ bronlar: 'Bron so‘rovlari', jadval: 'Bandlik jadvali', zallar: 'Zallar' })[st.view],
    views: {
      bronlar(st) {
        const all = S.bookings.filter((b) => b.venue === 'v1' && b.status !== 'cancel' && b.status !== 'block');
        const pend = all.filter((b) => b.status === 'pending');
        const month = all.filter((b) => b.status === 'ok' && b.date.slice(0, 7) === T.slice(0, 7)).length;
        const list = all.filter((b) => st.filter === 'all' ? b.date >= T : b.status === st.filter && (st.filter === 'pending' || b.date >= T))
          .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 40);
        return `<div class="ma-stats">
            <div class="${pend.length ? 'hot' : ''}"><b>${pend.length}</b><small>javob kutmoqda</small></div>
            <div><b>${month}</b><small>bu oy tasdiqlangan</small></div>
            <div><b>${freeShifts('v1')}</b><small>bo‘sh smena · 30 kun</small></div>
          </div>
          ${seg('filter', st.filter, [['pending', `Kutilmoqda${pend.length ? ` · ${pend.length}` : ''}`], ['ok', 'Tasdiqlangan'], ['no', 'Rad etilgan'], ['all', 'Hammasi']])}
          <div class="ma-list">${list.map((b) => bookingRow(b)).join('') || empty('check', st.filter === 'pending' ? 'Hammasiga javob berildi' : 'Ro‘yxat bo‘sh', st.filter === 'pending' ? 'Yangi so‘rov kelsa shu yerda chiqadi. Oila kabinetidan so‘rov yuborib ko‘ring.' : 'Bu bo‘limda yozuv yo‘q.', st.filter === 'pending' ? `<button class="ma-btn sm" data-act="goto" data-tab="family" data-v="toyxonalar" data-venue="v1">01 Oiladan so‘rov yuborish</button>` : '')}</div>`;
      },
      jadval(st) {
        const hs = hallsOf('v1', true); if (!hs.some((h) => h.id === st.hall)) st.hall = hs[0].id;
        const cls = (d, s) => { const t = taken(st.hall, d, s); return t ? (t.status === 'block' ? 'block' : 'busy') : slot(st.hall, d, s).some((b) => b.status === 'pending') ? 'pend' : 'free'; };
        const m = monthGrid(st.month, (date, d) => `<button class="ma-day big${date === st.day ? ' sel' : ''}${date === T ? ' today' : ''}" data-act="vday" data-date="${date}" ${date < T ? 'disabled' : ''}><span>${d}</span><span class="ma-halves"><i class="${cls(date, 'kun')}"></i><i class="${cls(date, 'kech')}"></i></span></button>`);
        const day = st.day ? ['kun', 'kech'].map((s) => {
          const t = taken(st.hall, st.day, s), pend = slot(st.hall, st.day, s).filter((b) => b.status === 'pending');
          let body;
          if (t?.status === 'ok') body = `<b>${esc(t.who)}</b><small>${t.guests} mehmon${t.mine ? ' · namuna so‘rovingiz' : ''}</small>`;
          else if (t?.status === 'block') body = `<b>Yopiq</b><small>Smena bron uchun yopilgan</small><button class="ma-ghost" data-act="unblock" data-id="${t.id}">Ochish</button>`;
          else body = (pend.length ? pend.map((b) => `<div class="ma-pq"><span><b>${esc(b.who)}</b><small>${b.guests} mehmon</small></span><button class="ma-btn sm ok" data-act="approve" data-id="${b.id}">Tasdiqlash</button><button class="ma-ghost" data-act="reject" data-id="${b.id}">Rad</button></div>`).join('') : '<b>Bo‘sh</b><small>So‘rov yo‘q</small>')
            + `<button class="ma-ghost" data-act="block" data-s="${s}">Smenani yopish</button>`;
          return `<div class="ma-slot ${cls(st.day, s)}"><h5>${SHIFT[s]} <small>${SHIFT_T[s]}</small></h5>${body}</div>`;
        }).join('') : '<p class="ma-muted">Kunni tanlang — smenalar, so‘rovlar va amallar shu yerda chiqadi.</p>';
        return `${seg('vhall', st.hall, hs.map((h) => [h.id, h.name + (h.active ? '' : ' (yopiq)')]))}
          <div class="ma-cols"><div class="ma-panel">${monthNav(m.title, st.month)}<div class="ma-cal">${m.html}</div>
            <div class="ma-legend"><span><i class="free"></i>Bo‘sh</span><span><i class="pend"></i>So‘rov</span><span><i class="busy"></i>Band</span><span><i class="block"></i>Yopiq</span></div></div>
            <div class="ma-panel"><div class="ma-ph"><div><b>${st.day ? `${fmt(st.day)}, ${wd(st.day)}` : 'Kun tanlanmagan'}</b><small>${hall(st.hall).name}</small></div>${ic('calendar')}</div>${day}</div></div>`;
      },
      zallar(st) {
        return `<div class="ma-halls">${hallsOf('v1', true).map((h) => {
          const n = S.bookings.filter((b) => b.hall === h.id && b.status === 'ok' && b.date >= T && b.date < rel(30)).length, pct = Math.round(n / 60 * 100);
          return `<div class="ma-panel ma-hall${h.active ? '' : ' off'}"><div class="ma-ph"><div><b>${esc(h.name)}</b><small>${h.active ? 'Bron qabul qilinadi' : 'Katalogda ko‘rinmaydi'}</small></div>
              <button class="ma-switch" role="switch" aria-checked="${h.active}" data-act="toggleHall" data-id="${h.id}" aria-label="${esc(h.name)} faol"><i></i></button></div>
            <div class="ma-field"><span>Sig‘im</span><div class="ma-step"><button class="ma-icon" data-act="cap" data-id="${h.id}" data-d="-10" aria-label="Kamaytirish">−</button><b>${h.cap}</b><button class="ma-icon" data-act="cap" data-id="${h.id}" data-d="10" aria-label="Ko‘paytirish">+</button></div></div>
            <div class="ma-field"><span>30 kunlik bandlik</span><b>${pct}%</b></div><div class="ma-meter"><i style="width:${pct}%"></i></div>
            <small class="ma-muted">${n} ta tasdiqlangan smena</small></div>`; }).join('')}
          <div class="ma-panel ma-hall add"><div class="ma-ph"><div><b>Yangi zal</b><small>Katalogda darhol ko‘rinadi</small></div>${ic('plus')}</div>
            <input class="ma-in" data-model="hname" placeholder="Zal nomi, masalan: Ayvon" maxlength="24" value="${esc(st.hname)}" aria-label="Zal nomi">
            <div class="ma-field"><span>Sig‘im</span><div class="ma-step"><button class="ma-icon" data-act="ncap" data-d="-10" aria-label="Kamaytirish">−</button><b>${st.hcap}</b><button class="ma-icon" data-act="ncap" data-d="10" aria-label="Ko‘paytirish">+</button></div></div>
            <button class="ma-btn sm" data-act="addHall">${ic('plus')} Qo‘shish</button></div></div>`;
      },
    },
    acts: {
      filter(st, el) { st.filter = el.dataset.v; },
      approve(st, el) {
        const b = S.bookings.find((x) => x.id === el.dataset.id); if (!b || b.status !== 'pending') return;
        if (taken(b.hall, b.date, b.shift)) return toast('venue', 'Bu smena allaqachon band — avval jadvalni tekshiring.', 'bad');
        if (b.guests > hall(b.hall).cap) return toast('venue', `Mehmonlar soni (${b.guests}) zal sig‘imidan ko‘p.`, 'bad');
        b.status = 'ok';
        toast('venue', `${b.who === 'Siz' ? 'Namuna so‘rovingiz' : b.who}: ${fmt(b.date)}, ${SHIFT[b.shift].toLowerCase()} smena tasdiqlandi.`, 'ok', b.mine ? { label: '01 Oilada holat', tab: 'family', v: 'bronlarim' } : null);
      },
      reject(st, el) {
        const b = S.bookings.find((x) => x.id === el.dataset.id); if (!b || b.status !== 'pending') return;
        b.status = 'no'; toast('venue', 'So‘rov rad etildi. Oila buni o‘z kabinetida ko‘radi.', '', b.mine ? { label: '01 Oilada holat', tab: 'family', v: 'bronlarim' } : null);
      },
      vhall(st, el) { st.hall = el.dataset.v; },
      month(st, el) { st.month = Math.max(0, Math.min(5, st.month + Number(el.dataset.d))); },
      vday(st, el) { st.day = el.dataset.date; },
      block(st, el) { S.bookings.push({ id: nid('b'), venue: 'v1', hall: st.hall, date: st.day, shift: el.dataset.s, who: 'Yopiq', guests: 0, status: 'block' }); toast('venue', 'Smena yopildi — oilalar katalogda uni band deb ko‘radi.'); },
      unblock(st, el) { S.bookings = S.bookings.filter((b) => b.id !== el.dataset.id); toast('venue', 'Smena yana bron uchun ochildi.'); },
      toggleHall(st, el) { const h = hall(el.dataset.id); if (h.active && hallsOf('v1').length < 2) return toast('venue', 'Kamida bitta zal faol bo‘lishi kerak.', 'bad'); h.active = !h.active; toast('venue', `${h.name} ${h.active ? 'yana katalogda' : 'katalogdan yashirildi'}.`); },
      cap(st, el) { const h = hall(el.dataset.id); h.cap = Math.max(50, Math.min(1500, h.cap + Number(el.dataset.d))); },
      ncap(st, el) { st.hcap = Math.max(50, Math.min(1500, st.hcap + Number(el.dataset.d))); },
      addHall(st) {
        const name = st.hname.trim(); if (name.length < 2) return toast('venue', 'Zal nomini yozing.', 'bad');
        S.halls.push({ id: nid('h'), venue: 'v1', name, cap: st.hcap, active: true }); st.hname = '';
        toast('venue', `«${name}» qo‘shildi va oilalar katalogida ko‘rinadi.`, 'ok', { label: '01 Oilada ko‘rish', tab: 'family', v: 'toyxonalar', venue: 'v1' });
      },
    },
  };
  function bookingRow(b) {
    const h = hall(b.hall);
    return `<div class="ma-row"><span class="ma-av">${esc(b.who === 'Siz' ? 'MA' : initials(b.who))}</span>
      <div class="ma-row-m"><b>${esc(b.who === 'Siz' ? 'Madina A. oilasi' : b.who)}${b.mine ? ' <em class="ma-you">namuna so‘rovingiz</em>' : ''}</b><small>${h.name} · ${b.guests} mehmon${b.guests > h.cap ? ' · <span class="ma-warn">sig‘imdan ko‘p</span>' : ''}</small></div>
      <div class="ma-row-m"><b>${fmt(b.date)}, ${wd(b.date)}</b><small>${SHIFT[b.shift]} · ${SHIFT_T[b.shift]}</small></div>
      ${b.status === 'pending' ? `<span class="ma-acts"><button class="ma-btn sm ok" data-act="approve" data-id="${b.id}">${ic('check')} Tasdiqlash</button><button class="ma-ghost" data-act="reject" data-id="${b.id}">Rad etish</button></span>` : badge(b.status)}</div>`;
  }

  // =====================================================================
  //  qobiq, render va hodisalar
  // =====================================================================
  const APPS = { family: FAMILY, studio: STUDIO, venue: VENUE };
  const roots = {}, lastKey = {};
  const timers = [];
  const later = (ms, fn) => timers.push(setTimeout(() => { fn(); refresh(); }, ms));
  const activeApp = () => box.querySelector('[role=tab][aria-selected=true]')?.getAttribute('aria-controls')?.replace('app-', '') || 'family';

  function shell(name) {
    const A = APPS[name], root = stage.querySelector(`[data-app="${name}"]`);
    root.innerHTML = `<aside class="ma-side">
        <div class="ma-brand"><img src="/img/logo-icon.png" alt="" width="28" height="23"><div><b>Marosim<em>Go</em></b><small>${A.title}</small></div></div>
        <nav class="ma-nav" aria-label="${A.title} bo‘limlari">${A.nav.map(([v, l, i]) => `<button data-act="view" data-v="${v}">${ic(i)}<span>${l}</span><em class="ma-nb" data-nb="${v}"></em></button>`).join('')}</nav>
        <div class="ma-user"><span class="ma-av">${initials(A.user)}</span><div><b>${A.user}</b><small>${A.role}</small></div></div>
      </aside>
      <div class="ma-main">
        <header class="ma-top"><h3 class="ma-title"></h3><button class="ma-ghost ma-reset" data-act="reset" title="Namunani boshidan boshlash">${ic('reset')}<span>Qayta boshlash</span></button></header>
        <div class="ma-body"></div>
      </div>
      <div class="ma-toasts" aria-live="polite"></div>
      <div class="ma-layer" hidden></div>`;
    roots[name] = root;
    root.addEventListener('click', (e) => onClick(name, e));
    root.addEventListener('input', (e) => onInput(name, e));
    root.addEventListener('change', (e) => {
      if (e.target.matches('input[type=file]')) { if (e.target.files.length) addUploads(e.target.dataset.cer, e.target.files); refresh(); return; }
      onInput(name, e);
    });
    root.addEventListener('dragover', (e) => { const d = e.target.closest('[data-drop]'); if (d) { e.preventDefault(); d.classList.add('over'); } });
    root.addEventListener('dragleave', (e) => e.target.closest('[data-drop]')?.classList.remove('over'));
    root.addEventListener('drop', (e) => { const d = e.target.closest('[data-drop]'); if (!d) return; e.preventDefault(); d.classList.remove('over'); if (e.dataTransfer.files.length) { addUploads(d.dataset.drop, e.dataTransfer.files); refresh(); } });
  }

  function render(name) {
    const A = APPS[name], st = state[name], root = roots[name], body = root.querySelector('.ma-body');
    // qayta chizishda yozilayotgan maydon fokusini saqlaymiz (fon taymerlari ham refresh chaqiradi)
    const ae = root.contains(document.activeElement) ? document.activeElement : null;
    const f = ae?.dataset.model ? { m: ae.dataset.model, s: ae.selectionStart } : null;
    // tugma bosilgandan keyin klaviatura fokusi ham o'sha tugmada qolsin
    const fb = !f && ae?.dataset.act ? ['act', 'id', 'v', 'd', 'date'].filter((k) => ae.dataset[k] !== undefined).map((k) => `[data-${k}="${CSS.escape(ae.dataset[k])}"]`).join('') : null;
    const scroll = body.scrollTop;
    root.querySelectorAll('.ma-nav button').forEach((b) => {
      const on = b.dataset.v === st.view; b.setAttribute('aria-current', on ? 'page' : 'false');
      const n = A.badge[b.dataset.v]?.() || 0, nb = b.querySelector('.ma-nb'); nb.textContent = n || ''; nb.hidden = !n;
    });
    root.querySelector('.ma-title').textContent = A.heading(st);
    // kirish animatsiyasi faqat boshqa sahifaga o'tganda — oddiy yangilanishda ekran "miltillamasin"
    const key = st.view + (st.venue || '') + (name === 'family' && st.view === 'marosimlar' ? st.cer : '');
    const enter = lastKey[name] !== undefined && lastKey[name] !== key; lastKey[name] = key;
    body.innerHTML = `<div class="ma-view${enter ? ' enter' : ''}" data-view="${st.view}">${A.views[st.view](st)}</div>`;
    body.scrollTop = scroll;
    if (f) { const el = body.querySelector(`[data-model="${f.m}"]`); if (el) { el.focus(); try { el.setSelectionRange(f.s, f.s); } catch { /* select/date */ } } }
    else if (fb && ae && !ae.isConnected) root.querySelector(fb)?.focus({ preventScroll: true });
    if (activeApp() === name && urlEl) urlEl.textContent = A.host + A.path(st);
  }
  const refresh = () => Object.keys(APPS).forEach(render);

  function go(name, view, extra = {}) {
    const st = state[name];
    Object.assign(st, { view }, extra);
    const tab = document.getElementById('tab-' + name);
    if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
    render(name);
    roots[name].querySelector('.ma-body').scrollTop = 0;
  }

  function onClick(name, e) {
    const el = e.target.closest('[data-act]'); if (!el || !roots[name].contains(el) || el.disabled) return;
    const act = el.dataset.act, st = state[name];
    if (act === 'view') { const changed = st.view !== el.dataset.v; st.view = el.dataset.v; if (name === 'family' && el.closest('.ma-nav')) st.venue = null; render(name); if (changed) roots[name].querySelector('.ma-body').scrollTop = 0; return; }
    if (act === 'goto') {
      const extra = {}; if (el.dataset.venue) Object.assign(extra, { venue: el.dataset.venue, hall: hallsOf(el.dataset.venue)[0]?.id, date: null, shift: null, month: 0 });
      if (el.dataset.open) extra.open = el.dataset.open; if (el.dataset.cer) extra.cer = el.dataset.cer;
      el.closest('.ma-toast')?.remove(); go(el.dataset.tab, el.dataset.v, extra); return;
    }
    if (act === 'reset') { timers.splice(0).forEach(clearTimeout); blobs.splice(0).forEach((u) => URL.revokeObjectURL(u)); seed(); refresh(); Object.values(roots).forEach((r) => { r.querySelector('.ma-toasts').innerHTML = ''; closeLightbox(r); }); toast(name, 'Namuna boshlang‘ich holatga qaytdi.'); return; }
    if (act === 'closeToast') { el.closest('.ma-toast')?.remove(); return; }
    const fn = APPS[name].acts[act];
    if (fn && fn(st, el, e) !== false) refresh();
  }

  function onInput(name, e) {
    const el = e.target, key = el.dataset.model; if (!key) return;
    const st = state[name];
    st[key] = el.dataset.num !== undefined ? Number(el.value) : el.value;
    const part = APPS[name].model?.[key];
    if (part) { const p = roots[name].querySelector(`[data-part="${part}"]`); if (p) p.innerHTML = APPS[name].parts[part](st); }
  }

  function toast(name, msg, type = '', link = null) {
    const wrap = roots[name]?.querySelector('.ma-toasts'); if (!wrap) return;
    const t = document.createElement('div');
    t.className = 'ma-toast ' + type;
    t.innerHTML = `<span>${ic(type === 'bad' ? 'x' : 'check')}</span><p>${esc(msg)}</p>${link ? `<button class="ma-link" data-act="goto" data-tab="${link.tab}" data-v="${link.v}"${link.open ? ` data-open="${link.open}"` : ''}${link.cer ? ` data-cer="${link.cer}"` : ''}${link.venue ? ` data-venue="${link.venue}"` : ''}>${esc(link.label)} →</button>` : ''}<button class="ma-x" data-act="closeToast" aria-label="Yopish">${ic('x')}</button>`;
    wrap.append(t);
    while (wrap.children.length > 3) wrap.firstElementChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, link ? 6500 : 4200);
  }

  // ---------- oila: media ko'ruvchi ----------
  let lb = null;
  function openLightbox(i) {
    const st = state.family, c = cer(st.cer), root = roots.family, layer = root.querySelector('.ma-layer');
    if (!c?.media.length) return;
    i = (i + c.media.length) % c.media.length; st.media = i;
    const m = c.media[i]; m.fresh = false;
    cancelAnimationFrame(lb?.raf);
    layer.hidden = false;
    layer.innerHTML = `<div class="ma-lb" role="dialog" aria-modal="true" aria-label="${esc(m.name)}">
      <button class="ma-icon ma-lb-x" data-lb="close" aria-label="Yopish">${ic('x')}</button>
      <div class="ma-player" style="--h:${m.hue}">
        ${m.url ? (m.kind === 'video' ? `<video src="${m.url}" controls playsinline></video>` : `<img src="${m.url}" alt="${esc(m.name)}">`) : `<span class="ma-scene"></span>`}
        <span class="ma-wm">MarosimGo</span>
        ${m.kind === 'video' && !m.url ? `<button class="ma-bigplay" data-lb="play" aria-label="Ijro etish">${ic('play')}</button>
          <div class="ma-ctrl"><button class="ma-icon" data-lb="play" aria-label="Ijro / pauza">${ic('play')}</button><div class="ma-seek"><i></i></div><span class="ma-time">00:00 / ${m.dur}</span></div>` : ''}
      </div>
      <div class="ma-lb-info"><button class="ma-icon" data-lb="prev" aria-label="Oldingi">${ic('left')}</button>
        <div><b>${esc(m.name)}</b><small>${m.kind === 'video' ? 'Video · ' + m.dur : 'Surat'} · ${i + 1} / ${c.media.length}</small></div>
        <button class="ma-ghost" data-lb="dl" title="Asl faylni yuklab olish">${ic('download')} Yuklab olish</button>
        <button class="ma-icon" data-lb="next" aria-label="Keyingi">${ic('right')}</button></div>
    </div>`;
    const [mm, ss] = m.dur.split(':').map(Number);
    lb = { i, playing: false, t: 0, total: mm * 60 + ss, raf: 0 };
    layer.querySelector('.ma-lb-x').focus();
  }
  function closeLightbox(root = roots.family) { cancelAnimationFrame(lb?.raf); lb = null; const l = root.querySelector('.ma-layer'); l.hidden = true; l.innerHTML = ''; }
  function playToggle() {
    const layer = roots.family.querySelector('.ma-layer'), player = layer.querySelector('.ma-player');
    lb.playing = !lb.playing; player.classList.toggle('playing', lb.playing);
    let last = performance.now();
    const step = (now) => {
      if (!lb?.playing) return;
      lb.t = Math.min(lb.total, lb.t + (now - last) / 1000 * 12); last = now; // namunada 12× tez
      const k = lb.t / lb.total, s = Math.floor(lb.t);
      layer.querySelector('.ma-seek i').style.width = k * 100 + '%';
      layer.querySelector('.ma-time').textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)} / ${pad(Math.floor(lb.total / 60))}:${pad(lb.total % 60)}`;
      if (k >= 1) { lb.playing = false; lb.t = 0; player.classList.remove('playing'); return; }
      lb.raf = requestAnimationFrame(step);
    };
    if (lb.playing) lb.raf = requestAnimationFrame(step);
  }
  stage.addEventListener('click', (e) => {
    if (lb && e.target.classList.contains('ma-layer')) { closeLightbox(); refresh(); return; }
    const b = e.target.closest('[data-lb]'); if (!b || !lb) return;
    const a = b.dataset.lb;
    if (a === 'close') { closeLightbox(); refresh(); }
    else if (a === 'prev' || a === 'next') openLightbox(lb.i + (a === 'next' ? 1 : -1));
    else if (a === 'play') playToggle();
    else if (a === 'dl') toast('family', 'Asl faylni yuklab olish faol obunali marosim egasiga ochiq. Obunasiz media MarosimGo belgisi bilan ko‘rsatiladi.');
  });
  stage.addEventListener('keydown', (e) => {
    if (!lb) return;
    if (e.key === 'Escape') { e.stopPropagation(); closeLightbox(); refresh(); }
    if (e.key === 'ArrowRight') openLightbox(lb.i + 1);
    if (e.key === 'ArrowLeft') openLightbox(lb.i - 1);
  });

  // ---------- ishga tushirish ----------
  seed();
  Object.keys(APPS).forEach(shell);
  refresh();
  box.addEventListener('tabchange', () => { const n = activeApp(); if (urlEl) urlEl.textContent = APPS[n].host + APPS[n].path(state[n]); });
  // ko'ruvchi muddati sanog'i daqiqa sayin yangilanadi
  setInterval(() => { if (activeApp() === 'family' && state.family.view === 'marosimlar' && !lb && !roots.family.contains(document.activeElement)) render('family'); }, 60000);
})();
