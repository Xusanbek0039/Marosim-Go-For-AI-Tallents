// MarosimGo — bosh sahifa hero 3D sahnasi. Faqat bosh sahifa yuklaydi; boshqa sahifalarda 3D yo'q.
// Sahna: haqiqiy ilova skrinshotlari qo'yilgan ikki telefon va platformaning o'z belgilari:
//   nikoh uzuklari (oila), play tugmasi (studiya videolari), bron kalendari (to'yxona),
//   xarita belgisi (to'yxonalar katalogi), qulf (ruxsatli kirish).
// Three.js vendor/ dan (CSP faqat 'self'). Intro MG loader yopilgach boshlanadi (site.js → MGLoaderGone).
import * as THREE from 'three';
import { RoomEnvironment } from '/vendor/RoomEnvironment.js';

const hero = document.querySelector('.hero');
const canvas = hero.querySelector('canvas');
const toasts = [...hero.querySelectorAll('.toast')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  hero.classList.add('no-webgl');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0, 13);
const key = new THREE.DirectionalLight(0xffe3c8, 2.2); key.position.set(-4, 6, 8); scene.add(key);
const rim = new THREE.PointLight(0xf192a2, 60, 30); rim.position.set(6, 2, -3); scene.add(rim);
const world = new THREE.Group(); scene.add(world);

// ---------- materiallar ----------
const M = {
  gold: new THREE.MeshPhysicalMaterial({ color: 0xf0c77a, metalness: 1, roughness: 0.14, clearcoat: 0.4 }),
  roseGold: new THREE.MeshPhysicalMaterial({ color: 0xe39a98, metalness: 0.85, roughness: 0.26, clearcoat: 0.6 }),
  body: new THREE.MeshPhysicalMaterial({ color: 0x1b1013, metalness: 0.7, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 }),
  glassBlack: new THREE.MeshPhysicalMaterial({ color: 0x050304, metalness: 0, roughness: 0.05, clearcoat: 1 }),
  diamond: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, thickness: 0.6, ior: 2.4, iridescence: 0.6 }),
  rose: new THREE.MeshPhysicalMaterial({ color: 0xf192a2, metalness: 0.15, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 }),
  wine: new THREE.MeshPhysicalMaterial({ color: 0x7e243f, metalness: 0.2, roughness: 0.3, clearcoat: 1 }),
  pearl: new THREE.MeshPhysicalMaterial({ color: 0xfff6f1, metalness: 0, roughness: 0.22, clearcoat: 1, sheen: 1, sheenColor: new THREE.Color(0xf7c9d2) }),
};

// ---------- yordamchi shakllar ----------
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// Tekis yumaloq panel; UV 0..1 ga moslanadi — rasm burchaklari geometriyaning o'zida yumaloq bo'ladi.
function roundedPlane(w, h, r, seg = 12) {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), seg);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}
function roundedSlab(w, h, r, depth, bevel = 0.04) {
  const g = new THREE.ExtrudeGeometry(roundedRect(w, h, r), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 14 });
  g.center(); return g;
}
function loadTexture(src) {
  return new Promise((res, rej) => new THREE.TextureLoader().load(src, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t); }, undefined, rej));
}

// ---------- telefon ----------
// Korpus (burchak r=0.32 + 0.04 bevel) va ekran bir markazli: ekran burchagi = korpus burchagi − chet qalinligi.
const PH = { w: 2.12, h: 4.46, r: 0.32, d: 0.16, bevel: 0.04 };
function makePhone(tex) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(roundedSlab(PH.w, PH.h, PH.r, PH.d, PH.bevel), M.body));
  const front = (PH.d + PH.bevel * 2) / 2;
  const glass = new THREE.Mesh(roundedPlane(PH.w - 0.02, PH.h - 0.02, PH.r - 0.01), M.glassBlack); // qora shisha ramka
  glass.position.z = front + 0.001; g.add(glass);
  const sw = 1.94, sh = 4.2, sr = PH.r - (PH.w - sw) / 2 + 0.02;                                     // ekran
  const screen = new THREE.Mesh(roundedPlane(sw, sh, sr), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.z = front + 0.002; g.add(screen);
  const island = new THREE.Mesh(roundedPlane(0.4, 0.11, 0.055), new THREE.MeshBasicMaterial({ color: 0x050304 }));
  island.position.set(0, sh / 2 - 0.13, front + 0.003); g.add(island);
  const glare = new THREE.Mesh(roundedPlane(sw, sh, sr), new THREE.MeshBasicMaterial({ map: glareTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glare.position.z = front + 0.004; g.add(glare);
  [[0.75, 0.5], [0.35, 0.32]].forEach(([y, len]) => { // yon tugmalar
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, len, 4, 12), M.body);
    b.position.set(PH.w / 2 + PH.bevel + 0.01, y, 0); g.add(b);
  });
  return g;
}
function glareTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 64, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.42, 'rgba(255,255,255,0)');
  gr.addColorStop(0.5, 'rgba(255,255,255,.09)'); gr.addColorStop(0.62, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 128);
  return new THREE.CanvasTexture(c);
}

// ---------- loyiha belgilari ----------
function makeRings() { // oila: ikki nikoh uzugi
  const geo = new THREE.TorusGeometry(0.62, 0.1, 48, 128), g = new THREE.Group();
  const r1 = new THREE.Mesh(geo, M.gold); r1.rotation.set(0.3, 0.5, 0);
  const r2 = new THREE.Mesh(geo, M.roseGold); r2.position.set(0.62, -0.08, 0.05); r2.rotation.set(-0.2, -0.9, 0.3);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), M.diamond); gem.scale.y = 1.25; gem.position.set(0, 0.8, 0);
  r1.add(gem); g.add(r1, r2); return g;
}
function makePlay() { // studiya: video play tugmasi
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 64), M.rose); disc.rotation.x = Math.PI / 2; g.add(disc);
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 16, 96), M.gold); rimRing.position.z = 0.05; g.add(rimRing);
  const tri = new THREE.Shape(); tri.moveTo(-0.17, 0.27); tri.lineTo(0.3, 0); tri.lineTo(-0.17, -0.27); tri.closePath();
  const t = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.03, bevelSegments: 3 }), M.pearl);
  t.position.z = 0.09; g.add(t);
  return g;
}
function calendarTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 540;
  const x = c.getContext('2d');
  x.fillStyle = '#fffaf6'; x.fillRect(0, 0, 512, 540);
  x.fillStyle = '#b8475e'; x.fillRect(0, 0, 512, 150);
  x.fillStyle = '#fff'; x.font = '600 50px "Instrument Sans", system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('SENTABR', 256, 96);
  x.fillStyle = '#24161a'; x.font = '600 230px "MG Serif", Georgia, serif'; x.fillText('14', 256, 390);
  x.fillStyle = '#2f8a5b'; x.beginPath(); x.roundRect(86, 430, 340, 64, 32); x.fill();
  x.fillStyle = '#fff'; x.font = '600 34px "Instrument Sans", system-ui, sans-serif'; x.fillText('✓  Bron', 256, 474);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function makeCalendar() { // to'yxona: bron kalendari
  const g = new THREE.Group(), w = 1.35, h = 1.42, r = 0.2;
  g.add(new THREE.Mesh(roundedSlab(w, h, r, 0.1, 0.035), M.pearl));
  const face = new THREE.Mesh(roundedPlane(w, h, r), new THREE.MeshBasicMaterial({ map: calendarTexture(), toneMapped: false }));
  face.position.z = 0.086; g.add(face);
  [-0.35, 0.35].forEach((px) => { // kalendar halqalari
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 12, 32), M.gold);
    ring.position.set(px, h / 2 + 0.02, 0.05); ring.rotation.y = Math.PI / 2; g.add(ring);
  });
  return g;
}
function makePin() { // katalog: xarita belgisi
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const a = -Math.PI / 2 + (i / 40) * Math.PI;                // pastdagi uchdan (−90°) tepa nuqtagacha (+90°)
    if (a < -Math.PI / 6) { const k = (a + Math.PI / 2) / (Math.PI / 3); pts.push(new THREE.Vector2(0.001 + k * 0.43, -0.85 + k * 0.85)); }
    else pts.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 0.5), 0.25 + Math.sin(a) * 0.5));
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 64), M.wine));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.19, 32, 32), M.pearl); dot.position.set(0, 0.27, 0.36); g.add(dot);
  return g;
}
function makeLock() { // ruxsatli kirish: qulf
  const g = new THREE.Group();
  g.add(new THREE.Mesh(roundedSlab(0.92, 0.74, 0.16, 0.26, 0.05), M.gold));
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.07, 20, 48, Math.PI), M.roseGold); shackle.position.y = 0.48; g.add(shackle);
  [-0.27, 0.27].forEach((px) => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 20), M.roseGold); leg.position.set(px, 0.42, 0); g.add(leg); });
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.08, 24), M.glassBlack); hole.position.set(0, 0.06, 0.186); g.add(hole);
  const slot = new THREE.Mesh(roundedPlane(0.06, 0.2, 0.03), M.glassBlack); slot.position.set(0, -0.06, 0.186); g.add(slot);
  return g;
}

// ---------- aktyorlar: yakuniy holat + intro siljishi + suzish ----------
const actors = [];
function actor(obj, rest, { delay = 0, from = [0, -4, -2], spin = [0, 0, 0], sway = 0, float = 0.14, speed = 1, scale = 1 } = {}) {
  obj.userData = { rest: new THREE.Vector3(...rest), restRot: obj.rotation.clone(), from: new THREE.Vector3(...from), delay, spin, sway, float, speed, scale, ph: Math.random() * 6.28 };
  obj.position.copy(obj.userData.rest).add(obj.userData.from); obj.scale.setScalar(0.001);
  world.add(obj); actors.push(obj); return obj;
}

let started = false, t0 = 0, frontPhone = null;
const clock = new THREE.Clock();
Promise.all([loadTexture('/img/panels/app-user.webp'), loadTexture('/img/panels/app-venue.webp'), document.fonts.ready])
  .then(([tu, tv]) => {
    const back = makePhone(tv); back.rotation.set(0.06, -0.5, 0.1);
    actor(back, [2.3, 0.35, -1.6], { delay: 0.15, from: [2, -1, -3], float: 0.1, speed: 0.8 });
    frontPhone = makePhone(tu); frontPhone.rotation.set(-0.04, -0.28, -0.06);
    actor(frontPhone, [0, -0.15, 0], { from: [0, -6, 0], float: 0.14 });

    const rings = makeRings();
    actor(rings, [-1.75, -1.7, 1.6], { delay: 0.45, from: [-3, -2, 2], spin: [0, 0.25, 0], float: 0.18, speed: 1.2 });
    const play = makePlay(); play.rotation.set(0.1, 0.45, -0.1);
    actor(play, [-1.9, 1.75, 0.5], { delay: 0.55, from: [-2, 2, -2], sway: 0.35, float: 0.2, speed: 0.9 });
    const cal = makeCalendar(); cal.rotation.set(-0.08, -0.5, 0.12);
    actor(cal, [3.25, -0.35, 0.9], { delay: 0.65, from: [3, -2, 0], sway: 0.25, float: 0.2, speed: 0.8, scale: 0.95 });
    const pin = makePin(); pin.rotation.set(0.1, -0.3, 0.12);
    actor(pin, [3.55, 2.3, -0.9], { delay: 0.75, from: [2, 3, -2], spin: [0, 0.5, 0], float: 0.25, speed: 1.1 });
    const lock = makeLock(); lock.rotation.set(0.15, 0.5, -0.1);
    actor(lock, [0.55, -2.85, 1.3], { delay: 0.85, from: [0, -3, 1], sway: 0.4, float: 0.16, speed: 1.3, scale: 0.85 });

    layout();
    hero.classList.add('ready3d');
    // Intro MG loader yopilganda boshlanadi — aks holda u loader orqasida o'ynab o'tib ketadi.
    (window.MGLoaderGone || Promise.resolve()).then(() => {
      started = true; t0 = clock.getElapsedTime();
      setTimeout(() => toasts[0]?.classList.add('show'), 1700);
      setTimeout(() => toasts[1]?.classList.add('show'), 2500);
    });
  })
  .catch(() => hero.classList.add('no-webgl'));

// ---------- joylashuv ----------
let baseX = 0, baseY = 0, baseS = 1;
function layout() {
  const w = hero.clientWidth, h = hero.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const mobile = w < 960;
  const visW = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z * camera.aspect;
  baseX = mobile ? 0.3 : visW * 0.2;
  baseY = mobile ? 2.35 : 0;
  baseS = mobile ? 0.48 : Math.min(1.05, Math.max(0.78, visW / 15.5));
}
addEventListener('resize', layout); layout();

// ---------- bildirishnomalarni telefon yoniga yopishtirish ----------
const v = new THREE.Vector3(), anchors = [new THREE.Vector3(1.05, 1.5, 0.2), new THREE.Vector3(1.3, -1.6, 0.2)];
function placeToasts() {
  if (!frontPhone || hero.clientWidth < 960) return;
  toasts.forEach((el, i) => {
    v.copy(anchors[i]); frontPhone.localToWorld(v); v.project(camera);
    el.style.left = ((v.x + 1) / 2 * hero.clientWidth) + 'px';
    el.style.top = ((1 - v.y) / 2 * hero.clientHeight) + 'px';
  });
}

// ---------- kadr sikli ----------
let mx = 0, my = 0, tx = 0, ty = 0, sp = 0, visible = true;
addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });
new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(hero);
const ease = (k) => 1 - Math.pow(1 - k, 3);
const easeBack = (k) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);

function frame() {
  requestAnimationFrame(frame);
  if (!visible || document.hidden) return;
  const t = clock.getElapsedTime();
  mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
  sp += (Math.min(1, scrollY / hero.clientHeight) - sp) * 0.1;
  world.position.set(baseX, baseY + sp * 2.2, -sp * 2);
  world.scale.setScalar(baseS);
  world.rotation.set(my * 0.18 + sp * 0.35, mx * 0.35 - 0.05, 0);

  const life = started ? t - t0 : -1;
  for (const a of actors) {
    const u = a.userData;
    const k = reduce && started ? 1 : Math.min(1, Math.max(0, (life - u.delay) / 1.5));
    const pos = ease(k), sc = easeBack(Math.min(1, k * 1.1));
    const fl = reduce ? 0 : Math.sin(t * u.speed + u.ph) * u.float;
    a.position.copy(u.rest).addScaledVector(u.from, 1 - pos); a.position.y += fl;
    a.scale.setScalar(Math.max(0.001, sc * u.scale));
    const sw = reduce ? 0 : Math.sin(t * 0.6 + u.ph) * u.sway;
    a.rotation.x = u.restRot.x + (reduce ? 0 : t * u.spin[0]) + (1 - pos) * 0.8;
    a.rotation.y = u.restRot.y + (reduce ? 0 : t * u.spin[1]) + sw + (1 - pos) * 1.2;
  }
  placeToasts();
  renderer.render(scene, camera);
}
frame();
