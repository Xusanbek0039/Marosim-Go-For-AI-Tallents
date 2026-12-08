// MarosimGo — barcha sahifalar uchun umumiy chiqish animatsiyalari (3D emas).
// Elementlarga atributlar qo'yiladi:
//   data-anim="up|left|right|zoom|blur|wipe|tilt"   — ko'rinishga kirganda chiqadi
//   data-stagger="0.12"  (ota elementga)            — bolalari navbat bilan chiqadi
//   class="split"        (sarlavhaga)               — so'zlar niqob ichidan ko'tariladi
//   data-count="5"                                   — raqam 0 dan sanab chiqadi
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- sarlavhani so'zlarga bo'lish ----------
function splitWords(el){
  let i = 0;
  const walk = node => {
    [...node.childNodes].forEach(ch => {
      if(ch.nodeType === 3){
        const frag = document.createDocumentFragment();
        ch.textContent.split(/(\s+)/).forEach(part => {
          if(!part) return;
          if(/^\s+$/.test(part)){ frag.append(' '); return; }
          const w = document.createElement('span'); w.className = 'w';
          const s = document.createElement('span'); s.textContent = part; s.style.setProperty('--i', i++);
          w.append(s); frag.append(w);
        });
        ch.replaceWith(frag);
      } else if(ch.nodeType === 1 && ch.tagName !== 'BR') walk(ch);
    });
  };
  walk(el);
}
document.querySelectorAll('.split').forEach(splitWords);

// ---------- navbat bilan chiqish ----------
document.querySelectorAll('[data-stagger]').forEach(p => {
  const step = parseFloat(p.dataset.stagger) || .1;
  [...p.children].forEach((c, k) => { if(!c.hasAttribute('data-anim')) c.dataset.anim = p.dataset.childAnim || 'up'; c.style.setProperty('--d', (k*step).toFixed(2)+'s'); });
});

// ---------- raqamlar ----------
function countUp(el){
  const to = parseFloat(el.dataset.count), dur = 1600, t0 = performance.now();
  const tick = now => {
    const k = Math.min(1, (now - t0)/dur), e = 1 - Math.pow(1-k, 4);
    el.firstChild.textContent = Math.round(to*e).toLocaleString('uz-UZ').replace(/,/g,' ');
    if(k < 1) requestAnimationFrame(tick);
  };
  reduce ? (el.firstChild.textContent = to) : requestAnimationFrame(tick);
}

// ---------- kuzatuvchi ----------
const io = new IntersectionObserver(entries => {
  entries.forEach(en => {
    if(!en.isIntersecting) return;
    en.target.classList.add('in');
    if(en.target.dataset.count !== undefined) countUp(en.target);
    io.unobserve(en.target);
  });
}, {threshold: .14, rootMargin: '0px 0px -6% 0px'});
document.querySelectorAll('[data-anim], .split, [data-count]').forEach(el => io.observe(el));

// ---------- navigatsiya foni ----------
const nav = document.querySelector('.nav');
const onScrollNav = () => nav && nav.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', onScrollNav, {passive:true}); onScrollNav();

// ---------- timeline chizig'i skroll bilan to'ladi ----------
const tl = document.querySelector('.timeline');
if(tl){
  const bar = tl.querySelector('.rail b'), items = [...tl.querySelectorAll('.tl-item')];
  const upd = () => {
    const r = tl.getBoundingClientRect(), mid = innerHeight*.6;
    const p = Math.min(1, Math.max(0, (mid - r.top)/r.height));
    bar.style.transform = `scaleY(${p})`;
    items.forEach(it => it.classList.toggle('lit', it.getBoundingClientRect().top < mid));
  };
  addEventListener('scroll', upd, {passive:true}); addEventListener('resize', upd); upd();
}

// ---------- tablar (kabinet skrinshotlari) ----------
document.querySelectorAll('[data-tabs]').forEach(box => {
  const btns = box.querySelectorAll('[role=tab]'), imgs = box.querySelectorAll('.shots img'), url = box.querySelector('[data-url]');
  btns.forEach((b, k) => b.addEventListener('click', () => {
    btns.forEach(x => x.setAttribute('aria-selected', x === b));
    imgs.forEach((im, j) => im.classList.toggle('on', j === k));
    if(url) url.textContent = b.dataset.url;
  }));
});

// ---------- FAQ ----------
document.querySelectorAll('.qa button').forEach(b => b.addEventListener('click', () => {
  const qa = b.parentElement, open = !qa.classList.contains('open');
  qa.classList.toggle('open', open); b.setAttribute('aria-expanded', open);
}));

// ---------- sahifalar orasida o'tish pardasi ----------
const curtain = document.querySelector('.curtain');
if(curtain){
  const reveal = () => requestAnimationFrame(() => { curtain.classList.remove('cover'); curtain.classList.add('gone'); });
  document.readyState === 'complete' ? reveal() : addEventListener('load', reveal);
  setTimeout(reveal, 1200); // tarmoq sekin bo'lsa ham kutib qolmasin
  addEventListener('pageshow', e => { if(e.persisted){ curtain.classList.remove('cover'); curtain.classList.add('gone'); } });
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if(!a || reduce || e.metaKey || e.ctrlKey || a.target === '_blank') return;
    const href = a.getAttribute('href');
    if(!/\.html(#.*)?$/.test(href)) return;      // faqat ichki sahifalar
    e.preventDefault();
    curtain.classList.remove('gone'); curtain.classList.add('enter');
    void curtain.offsetHeight;                     // reflow: pastdan boshlansin
    curtain.classList.remove('enter'); curtain.classList.add('cover');
    setTimeout(() => location.href = href, 750);
  });
}
