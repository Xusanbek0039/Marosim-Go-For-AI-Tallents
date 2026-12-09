// MarosimGo landing: navigatsiya, kirish oynasi, kabinet havolalari va chiqish animatsiyalari (3D emas).
// 3D faqat bosh sahifada (hero3d.js). Hamkorlik formasi — partner-form.js, ilova yuklash — download.js.
//
// Animatsiya atributlari:
//   data-anim="up|left|right|zoom|tilt|wipe"  ko'rinishga kirganda chiqadi
//   data-stagger="0.1" (+ data-child-anim)     bolalari navbat bilan chiqadi
//   class="split"                              sarlavha so'zlari niqob ichidan ko'tariladi
//   data-count="5"                             raqam 0 dan sanab chiqadi
(() => {
  'use strict';
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const year = document.getElementById('year'); if (year) year.textContent = new Date().getFullYear();

  // ---------- tun rejimi ----------
  // Boshlang'ich qiymatni <head> dagi skript qo'yadi (sahifa oq yonib o'chmasligi uchun). Tanlov "theme"
  // kalitida saqlanadi — kabinetlar ham shu kalitni o'qiydi. Tanlanmagan bo'lsa, tizim sozlamasiga ergashadi.
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const META = { dark: '#140a0e', light: '#f7f1ec' };
  const applyTheme = (theme) => {
    root.dataset.theme = theme;
    const dark = theme === 'dark';
    document.querySelectorAll('.theme-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(dark));
      b.setAttribute('aria-label', dark ? 'Kunduzgi rejimni yoqish' : 'Tun rejimini yoqish');
      b.title = dark ? 'Kunduzgi rejim' : 'Tun rejimi';
    });
    if (themeMeta) themeMeta.content = META[theme];
    document.dispatchEvent(new CustomEvent('mg-theme', { detail: theme }));
  };
  applyTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
  // Almashish: View Transitions bo'lsa — yangi rejim tugmadan doira bo'lib butun sahifaga yoyiladi;
  // bo'lmasa — barcha ranglar silliq o'tadi (.theme-switching).
  const switchTheme = (btn) => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', next); } catch { /* saqlab bo'lmasa — faqat shu sahifa uchun */ }
    btn.classList.remove('flip'); void btn.offsetWidth; btn.classList.add('flip');
    if (reduce) { applyTheme(next); return; }
    if (!document.startViewTransition) {
      root.classList.add('theme-switching');
      applyTheme(next);
      setTimeout(() => root.classList.remove('theme-switching'), 650);
      return;
    }
    const r = btn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(() => applyTheme(next)).ready.then(() => {
      root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
        { duration: 850, easing: 'cubic-bezier(.65,0,.25,1)', pseudoElement: '::view-transition-new(root)' });
    }).catch(() => {});
  };
  document.querySelectorAll('.theme-btn').forEach((b) => b.addEventListener('click', () => switchTheme(b)));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch { /* yo'q */ }
    if (saved !== 'light' && saved !== 'dark') applyTheme(e.matches ? 'dark' : 'light');
  });

  // ---------- MG loader: yopilganini bilish ----------
  // Loader (tools/mg-loader) yopilganda #mgl ga "mgl-out" qo'shiladi; hero animatsiyasi shundan keyin boshlanadi.
  window.MGLoaderGone = new Promise((resolve) => {
    const el = document.getElementById('mgl');
    if (!el || el.classList.contains('mgl-out')) return resolve();
    new MutationObserver((_, o) => { if (el.classList.contains('mgl-out') || !el.isConnected) { o.disconnect(); resolve(); } })
      .observe(el, { attributes: true, attributeFilter: ['class'] });
    setTimeout(resolve, 16000); // loader o'zi ham 15 s da yopiladi
  });

  // ---------- kabinet havolalari (avvalgi landing.js mantig'i) ----------
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1' || /^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname);
  const cabinets = { user: ['userlogin', 3002], studio: ['studio', 8002], venue: ['toyxona', 3003] };
  document.querySelectorAll('[data-cabinet]').forEach((link) => {
    const [subdomain, port] = cabinets[link.dataset.cabinet], path = link.dataset.path || '/';
    // Boshqa domen (masalan marosim-itc-host.uz): server havolani o'zi to'g'ri yozib beradi
    // (/studio/ — PANEL_PATHS, /go/studio/ — PANEL_SWITCH), uni o'zgartirmaymiz.
    if (!local && !/(^|\.)marosimgo\.uz$/.test(location.hostname)) return;
    const target = local ? new URL(location.origin) : new URL(`https://${subdomain}.marosimgo.uz`);
    if (local) target.port = String(port);
    target.pathname = path; link.href = target.href;
  });

  // ---------- mobil menyu ----------
  const menuBtn = document.getElementById('menu-button'), menu = document.getElementById('mobile-menu');
  const closeMenu = (focus) => { if (!menu || menu.hidden) return; menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.setAttribute('aria-label', 'Menyuni ochish'); if (focus) menuBtn.focus(); };
  menuBtn?.addEventListener('click', () => {
    const open = menu.hidden; menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open)); menuBtn.setAttribute('aria-label', open ? 'Menyuni yopish' : 'Menyuni ochish');
  });
  menu?.querySelectorAll('a,button').forEach((a) => a.addEventListener('click', () => closeMenu()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(true); });
  matchMedia('(min-width: 961px)').addEventListener('change', (e) => { if (e.matches) closeMenu(); });

  // ---------- kirish oynasi ----------
  const login = document.getElementById('login-dialog');
  if (login) {
    document.querySelectorAll('.login-trigger').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); closeMenu(); login.showModal(); }));
    document.getElementById('close-login')?.addEventListener('click', () => login.close());
    login.addEventListener('click', (e) => {
      if (e.target !== login) return;
      const r = login.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) login.close();
    });
  }

  // ---------- hamkorlik sahifasi: ?tur=VENUE kabi havola turini tanlaydi ----------
  const kind = new URLSearchParams(location.search).get('tur');
  if (kind) addEventListener('load', () => document.querySelector(`#apply-form [data-kind="${kind === 'VENUE' ? 'VENUE' : 'STUDIO'}"]`)?.click());

  // ---------- sarlavhani so'zlarga bo'lish ----------
  function splitWords(el) {
    let i = 0;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    const walk = (node) => [...node.childNodes].forEach((ch) => {
      if (ch.nodeType === 3) {
        const frag = document.createDocumentFragment();
        ch.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(' '); return; }
          const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true');
          const s = document.createElement('span'); s.textContent = part; s.style.setProperty('--i', i++);
          w.append(s); frag.append(w);
        });
        ch.replaceWith(frag);
      } else if (ch.nodeType === 1 && ch.tagName !== 'BR') walk(ch);
    });
    walk(el);
  }
  document.querySelectorAll('.split').forEach(splitWords);

  document.querySelectorAll('[data-stagger]').forEach((p) => {
    const step = parseFloat(p.dataset.stagger) || 0.1, base = parseFloat(getComputedStyle(p).getPropertyValue('--d')) || 0;
    [...p.children].forEach((c, k) => { if (!c.hasAttribute('data-anim')) c.dataset.anim = p.dataset.childAnim || 'up'; c.style.setProperty('--d', (base + k * step).toFixed(2) + 's'); });
  });

  function countUp(el) {
    const to = parseFloat(el.dataset.count), dur = 1600, t0 = performance.now();
    if (reduce) { el.textContent = to; return; }
    const tick = (now) => { const k = Math.min(1, (now - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 4))); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  const targets = [...document.querySelectorAll('[data-anim], .split, [data-count]')];
  const show = (el) => { el.classList.add('in'); if (el.dataset.count !== undefined) countUp(el); };
  if (!('IntersectionObserver' in window)) targets.forEach(show);
  else {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { show(en.target); io.unobserve(en.target); } }),
      { threshold: 0.14, rootMargin: '0px 0px -6% 0px' });
    // Hero matni loader yopilgandan keyin chiqadi, qolganlari darhol kuzatiladi.
    const inHero = (el) => el.closest('.hero');
    targets.filter((el) => !inHero(el)).forEach((el) => io.observe(el));
    window.MGLoaderGone.then(() => targets.filter(inHero).forEach((el) => io.observe(el)));
  }

  // ---------- navigatsiya foni va faol bo'lim ----------
  const nav = document.querySelector('.nav');
  const onScroll = () => nav?.classList.toggle('solid', scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const links = [...document.querySelectorAll('.nav-links a[href^="#"]')];
  if (links.length && 'IntersectionObserver' in window) {
    const spy = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle('active', a.hash === '#' + e.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
    links.forEach((a) => { const s = document.querySelector(a.hash); if (s) spy.observe(s); });
  }

  // ---------- timeline chizig'i skroll bilan to'ladi ----------
  const tl = document.querySelector('.timeline');
  if (tl) {
    const bar = tl.querySelector('.rail b'), items = [...tl.querySelectorAll('.tl-item')];
    const upd = () => {
      const r = tl.getBoundingClientRect(), mid = innerHeight * 0.6;
      bar.style.transform = `scaleY(${Math.min(1, Math.max(0, (mid - r.top) / r.height))})`;
      items.forEach((it) => it.classList.toggle('lit', it.getBoundingClientRect().top < mid));
    };
    addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
  }

  // ---------- kabinet tablari (klaviatura bilan ham) ----------
  // Har bir tab o'z panelini ochadi. Manzil satri (.bar [data-url]) — faqat brauzer ramkasidagi span:
  // tab tugmalarining o'zida ham data-url bor, shuning uchun selektor aniq bo'lishi shart.
  document.querySelectorAll('[data-tabs]').forEach((box) => {
    const tabs = [...box.querySelectorAll('[role=tab]')], url = box.querySelector('.bar [data-url]');
    const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')));
    const select = (tab, focus) => {
      tabs.forEach((t, j) => {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
        panels[j]?.classList.toggle('on', on); if (panels[j]) panels[j].hidden = !on;
      });
      if (url) url.textContent = tab.dataset.url;
      box.dispatchEvent(new CustomEvent('tabchange', { detail: tab }));
      if (focus) tab.focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', (e) => {
        const n = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
        if (n !== undefined) { e.preventDefault(); select(tabs[n], true); }
      });
    });
  });

  // ---------- FAQ ----------
  document.querySelectorAll('.qa button').forEach((b) => b.addEventListener('click', () => {
    const qa = b.closest('.qa'), open = !qa.classList.contains('open');
    qa.classList.toggle('open', open); b.setAttribute('aria-expanded', String(open));
  }));

  // ---------- MG loader: sessiyada bir marta ----------
  // Saytga birinchi kirishda to'liq loader ko'rinadi; ichki sahifadan qaytganda u darhol yopiladi.
  try {
    if (document.getElementById('mgl')) {
      if (sessionStorage.getItem('mg-intro')) window.MGLoader?.hide();
      else sessionStorage.setItem('mg-intro', '1');
    }
  } catch { /* sessionStorage yopiq bo'lsa — loader odatdagidek */ }

  // ---------- sahifalar orasida o'tish pardasi ----------
  const curtain = document.querySelector('.curtain');
  if (curtain) {
    const reveal = () => requestAnimationFrame(() => { curtain.classList.remove('cover'); curtain.classList.add('gone'); });
    if (document.readyState === 'complete') reveal(); else addEventListener('load', reveal);
    setTimeout(reveal, 1200);
    addEventListener('pageshow', (e) => { if (e.persisted) reveal(); });
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || reduce || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname) return;
    if (!/(^\/$|\.html$|^\/hamkorlik$)/.test(url.pathname)) return; // faqat landing sahifalari
    let c = curtain;
    if (!c) { c = document.createElement('div'); c.className = 'curtain enter'; c.innerHTML = '<span class="brand">Marosim<b>Go</b></span>'; document.body.append(c); }
    e.preventDefault();
    c.classList.remove('gone', 'cover'); c.classList.add('enter');
    void c.offsetHeight; // reflow: parda pastdan boshlansin
    c.classList.remove('enter'); c.classList.add('cover');
    setTimeout(() => { location.href = url.href; }, 750);
  });
})();
