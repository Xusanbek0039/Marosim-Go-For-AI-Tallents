// MarosimGo — bosh sahifa hero 3D sahnasi. Faqat bosh sahifa yuklaydi; boshqa sahifalarda 3D yo'q.
// Sahna: haqiqiy ilova skrinshotlari qo'yilgan ikki telefon va platformaning o'z belgilari:
//   nikoh uzuklari (oila), kinokamera (studiya videolari), bron kalendari (to'yxona),
//   xarita va lokatsiya belgisi (to'yxonalar katalogi), ochilib-yopiladigan qulf (ruxsatli kirish).
// Kinokamera — haqiqiy fotoskan 3D model (Poly Haven, CC0). Qolgan buyumlar uchun: oltin/platina PBR materiallar, olmos — sindiruvchi (ior 2.42, dispersiya),
// teri va cho'tkalangan metall uchun protsedura bump-teksturalar, LatheGeometry bilan haqiqiy profillar.
// Three.js vendor/ dan (CSP faqat 'self'). Intro MG loader yopilgach boshlanadi (site.js → MGLoaderGone).
import * as THREE from 'three';
import { GLTFLoader } from '/vendor/GLTFLoader.js';
import { HDRLoader } from '/vendor/HDRLoader.js';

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
// Khronos PBR Neutral: mahsulot suratlaridagidek ranglarni buzmaydi (oltin oltinligicha, qizil qizilligicha qoladi)
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
// Foto-studiya muhiti: metall va shishada aks etadigan haqiqiy softbox'lar (tepa, chap kalit, o'ng chiziq, old to'ldiruvchi,
// orqa rozali kontur). Rang qiymatlari 1 dan katta — HDR, PMREM ularni yorqin aks sifatida saqlaydi.
function studioEnvironment(light) {
  const s = new THREE.Scene();
  const wall = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: light ? 0x8f8483 : 0x2a2224, side: THREE.BackSide }));
  s.add(wall);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(28, 48), new THREE.MeshBasicMaterial({ color: light ? 0xb8a6a2 : 0x3b2c2c }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -9; s.add(floor);
  const box = (w, h, power, color, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  box(16, 7, 7, 0xfff5ec, [0, 15, 3]);      // tepadagi katta softbox
  box(3.5, 14, 10, 0xffe7d4, [-15, 2, 7]);  // chap kalit chiziq-softbox (iliq)
  box(2.5, 13, 6, 0xfff1f3, [15, 1, 4]);    // o'ng chiziq-softbox
  box(12, 4, 2.2, 0xffffff, [0, -3, 17]);   // old to'ldiruvchi (kamera orqasida)
  box(7, 11, 4, 0xffc2cf, [9, 3, -15]);     // orqa rozali kontur
  return pmrem.fromScene(s, 0.02).texture;
}
const envMaps = { light: studioEnvironment(true), dark: studioEnvironment(false) };
// Haqiqiy fotostudiya HDRI (Poly Haven studio_small_09, CC0): metall va shishadagi akslar suratdagidek bo'ladi.
// 1.6 MB — sahna ochilishini kutdirmaslik uchun keyin yuklanadi; kelguncha yuqoridagi sun'iy studiya ishlaydi.
let hdrEnv = null;
new HDRLoader().loadAsync('/img/hdri/studio_small_09_1k.hdr').then((hdr) => {
  hdrEnv = pmrem.fromEquirectangular(hdr).texture; hdr.dispose();
  setTheme(document.documentElement.dataset.theme);
}).catch(() => {});
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0, 13);
const key = new THREE.DirectionalLight(0xfff0e2, 1.8); key.position.set(-4, 6, 8); scene.add(key);
key.castShadow = true;
const lowEnd = matchMedia('(max-width: 959px)').matches;
key.shadow.mapSize.setScalar(lowEnd ? 1024 : 2048);
Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025;
const rim = new THREE.PointLight(0xffd9de, 30, 30); rim.position.set(6, 2, -3); scene.add(rim);
const world = new THREE.Group(); scene.add(world);
scene.add(new THREE.HemisphereLight(0xfff1ea, 0x3a1822, 0.25));
// kun rejimida fon och — studiya muhiti yorqinroq, kontur yorug'ligi yumshoqroq
function setTheme(th) {
  const light = th !== 'dark';
  scene.environment = hdrEnv || (light ? envMaps.light : envMaps.dark);
  scene.environmentIntensity = hdrEnv ? (light ? 1.05 : 0.95) : 1;
  scene.environmentRotation.y = 2.2;                                     // softbox'lar chap-tepadan tushadi
  renderer.toneMappingExposure = light ? 1 : 1.08; rim.intensity = light ? 18 : 30;
}
setTheme(document.documentElement.dataset.theme); document.addEventListener('mg-theme', (e) => setTheme(e.detail));

// ---------- materiallar ----------
function noiseTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// cho'tkalangan metall (qulf korpusi): gorizontal chiziqlar
const brushed = noiseTex(512, 64, (x, w, h) => {
  x.fillStyle = '#7a7a7a'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { const v = 100 + Math.random() * 80 | 0; x.strokeStyle = `rgba(${v},${v},${v},.5)`; x.lineWidth = Math.random() * 1.2; const y = Math.random() * h; x.beginPath(); x.moveTo(0, y); x.lineTo(w, y + Math.random() * 2 - 1); x.stroke(); }
});
// Mikro-yuza: haqiqiy metall hech qachon ideal oyna emas — mayda tirnalishlar, barmoq izlari, notekis sayqal.
// roughnessMap sifatida ishlatiladi (yashil kanal × roughness): yaltiroq joylar ichida xira dog'lar paydo bo'ladi.
const wear = noiseTex(512, 512, (x, w, h) => {
  x.fillStyle = 'rgb(120,120,120)'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {                                         // barmoq izi / xira dog'lar
    const r = 20 + Math.random() * 70, cx = Math.random() * w, cy = Math.random() * h, v = 150 + Math.random() * 70 | 0;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, `rgba(${v},${v},${v},.45)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  for (let i = 0; i < 1400; i++) {                                       // ingichka tirnalishlar
    const v = Math.random() < 0.5 ? 200 + Math.random() * 55 | 0 : 60 + Math.random() * 40 | 0;
    x.strokeStyle = `rgba(${v},${v},${v},${0.25 + Math.random() * 0.4})`; x.lineWidth = 0.4 + Math.random() * 0.8;
    const sx = Math.random() * w, sy = Math.random() * h, a = Math.random() * Math.PI, l = 4 + Math.random() * 40;
    x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l); x.stroke();
  }
});
// qog'oz tolasi: bumpMap uchun mayda notekislik
const paperGrain = noiseTex(512, 512, (x, w, h) => {
  const d = x.createImageData(w, h);
  for (let i = 0; i < d.data.length; i += 4) { const v = 118 + Math.random() * 20 | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  for (let i = 0; i < 500; i++) { x.strokeStyle = `rgba(${Math.random() < 0.5 ? '90,90,90' : '170,170,170'},.35)`; x.lineWidth = 0.6; const sx = Math.random() * w, sy = Math.random() * h, a = Math.random() * 6.28; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * 9, sy + Math.sin(a) * 9); x.stroke(); }
});
const metal = (color, roughness, extra = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness, roughnessMap: wear, ...extra });
const M = {
  // metallar: o'lchangan F0 ranglari (sRGB) — 18K oltin, 14K qizil oltin, platina, toblangan po'lat
  gold: metal(0xf8d48a, 0.2),
  roseGold: metal(0xf2c6b0, 0.24),
  platinum: metal(0xdedcd8, 0.18),
  chrome: metal(0xd4d6da, 0.16),
  steel: metal(0xc3c5c8, 0.42),
  // cho'tkalangan latun: anizotrop aks (yorug'lik chiziq bo'lib cho'ziladi) + mayda chiziqlar
  brass: metal(0xdcb873, 0.34, { anisotropy: 0.8, bumpMap: brushed, bumpScale: 0.35 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xfbf7f0, roughness: 0.88, bumpMap: paperGrain, bumpScale: 0.6 }),
  board: new THREE.MeshStandardMaterial({ color: 0x3a3533, roughness: 0.92, bumpMap: paperGrain, bumpScale: 0.8 }),
  // telefon: orqa matlangan shisha (ustida yaltiroq qatlam) va titan ramka
  body: new THREE.MeshPhysicalMaterial({ color: 0x24161a, metalness: 0, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.03 }),
  frame: new THREE.MeshPhysicalMaterial({ color: 0x8c7b78, metalness: 1, roughness: 0.26, anisotropy: 0.6, envMapIntensity: 1.1 }),
  glassBlack: new THREE.MeshPhysicalMaterial({ color: 0x050304, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }),
  // ekran ustidagi qoplama shisha: qora albedo + qo'shuvchi aralashma = faqat studiya akslari qo'shiladi
  coverGlass: new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: 0.03, specularIntensity: 0.45, envMapIntensity: 1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  diamond: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, thickness: 0.3, ior: 2.42, dispersion: 0.9, specularIntensity: 1, envMapIntensity: 2.2 }),
  // to'g'nog'ich boshi: quyma akril plastik — ichi to'q, ustida silliq yaltiroq qatlam
  pinRed: new THREE.MeshPhysicalMaterial({ color: 0xc4162f, metalness: 0, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0.3, sheenColor: new THREE.Color(0xff6070) }),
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
  g.add(new THREE.Mesh(roundedSlab(PH.w, PH.h, PH.r, PH.d, PH.bevel), [M.body, M.frame])); // orqa shisha + titan ramka
  const front = (PH.d + PH.bevel * 2) / 2;
  const glass = new THREE.Mesh(roundedPlane(PH.w - 0.02, PH.h - 0.02, PH.r - 0.01), M.glassBlack); // qora shisha ramka
  glass.position.z = front + 0.001; g.add(glass);
  const sw = 1.94, sh = 4.2, sr = PH.r - (PH.w - sw) / 2 + 0.02;                                     // ekran
  const screen = new THREE.Mesh(roundedPlane(sw, sh, sr), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.z = front + 0.002; g.add(screen);
  const island = new THREE.Mesh(roundedPlane(0.4, 0.11, 0.055), new THREE.MeshBasicMaterial({ color: 0x050304 }));
  island.position.set(0, sh / 2 - 0.13, front + 0.003); g.add(island);
  const cover = new THREE.Mesh(roundedPlane(PH.w - 0.02, PH.h - 0.02, PH.r - 0.01), M.coverGlass); // old shishadagi akslar
  cover.position.z = front + 0.004; cover.renderOrder = 2; g.add(cover);
  [[0.75, 0.5], [0.35, 0.32]].forEach(([y, len]) => { // yon tugmalar
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, len, 4, 12), M.frame);
    b.position.set(PH.w / 2 + PH.bevel + 0.01, y, 0); g.add(b);
  });
  return g;
}
// ---------- loyiha belgilari ----------
// Nikoh uzugi profili (comfort-fit): tashqi tomoni gumbaz, ichki tomoni biroz qavariq. Lathe Y o'qi atrofida aylantiradi,
// so'ng geometriyani X bo'yicha 90° buramiz — uzuk XY tekisligida, kameraga qaragan bo'ladi.
function bandGeometry(R, w, t) {
  const pts = [], n = 28;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push(new THREE.Vector2(R + t * 0.3 + Math.sin(a) * t * 0.7, -Math.cos(a) * w / 2)); }
  for (let i = 1; i < n; i++) { const a = (i / n) * Math.PI; pts.push(new THREE.Vector2(R + t * 0.3 - Math.sin(a) * t * 0.3, Math.cos(a) * w / 2)); }
  pts.push(pts[0].clone());
  const g = new THREE.LatheGeometry(pts, 180); g.rotateX(Math.PI / 2); return g;
}
// Dumaloq brilliant kesim (Tolkowsky nisbatlari, diametr = 1): maydoncha 57%, toj 16%, pavilyon 43%.
// Haqiqiy qirralar: maydoncha, 8 yulduz, 8 bezel (kite), 16 yuqori kamar, 16 pastki kamar, 8 asosiy pavilyon.
// Indekssiz uchburchaklar → har qirra alohida tekis normal oladi (olmosning "chaqnashi" shundan).
function diamondGeometry(size) {
  const P = (r, y, deg) => new THREE.Vector3(Math.cos(deg * Math.PI / 180) * r, y, Math.sin(deg * Math.PI / 180) * r);
  const Gt = [], Gb = [], T = [], S = [], L = [];
  for (let i = 0; i < 16; i++) { Gt.push(P(0.5, 0.015, i * 22.5)); Gb.push(P(0.5, -0.015, i * 22.5)); }
  for (let k = 0; k < 8; k++) {
    T.push(P(0.285, 0.175, k * 45 + 22.5)); S.push(P(0.4, 0.1, k * 45)); L.push(P(0.22, -0.26, k * 45));
  }
  const top = new THREE.Vector3(0, 0.175, 0), culet = new THREE.Vector3(0, -0.43, 0), c = new THREE.Vector3(0, -0.05, 0);
  const tris = [], g = (i) => (i + 16) % 16, e = (k) => (k + 8) % 8;
  for (let k = 0; k < 8; k++) {
    tris.push([top, T[e(k - 1)], T[k]]);                                  // maydoncha
    tris.push([T[e(k - 1)], T[k], S[k]]);                                 // yulduz
    tris.push([T[k], S[k], Gt[2 * k + 1]], [T[k], Gt[2 * k + 1], S[e(k + 1)]]); // bezel
    tris.push([S[k], Gt[g(2 * k - 1)], Gt[2 * k]], [S[k], Gt[2 * k], Gt[2 * k + 1]]); // yuqori kamar
    tris.push([Gb[g(2 * k - 1)], Gb[2 * k], L[k]], [Gb[2 * k], Gb[2 * k + 1], L[k]]); // pastki kamar
    tris.push([L[k], Gb[2 * k + 1], L[e(k + 1)]], [L[k], L[e(k + 1)], culet]);      // asosiy pavilyon
  }
  for (let i = 0; i < 16; i++) tris.push([Gt[i], Gt[g(i + 1)], Gb[g(i + 1)]], [Gt[i], Gb[g(i + 1)], Gb[i]]); // kamar
  const pos = [], ab = new THREE.Vector3(), ac = new THREE.Vector3(), mid = new THREE.Vector3();
  for (let [a, b, d] of tris) {
    ab.subVectors(b, a); ac.subVectors(d, a); mid.copy(a).add(b).add(d).divideScalar(3).sub(c);
    if (ab.cross(ac).dot(mid) < 0) [b, d] = [d, b];                      // tashqariga qaragan tomon
    for (const v of [a, b, d]) pos.push(v.x * size, v.y * size, v.z * size);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals(); return geo;
}
function sparkleTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,245,235,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgba(255,255,255,.9)';
  [[0, 3, 64, 1.6], [Math.PI / 2, 3, 64, 1.6], [Math.PI / 4, 2, 34, 1], [-Math.PI / 4, 2, 34, 1]].forEach(([a, wdt, len]) => {
    x.save(); x.translate(64, 64); x.rotate(a); x.beginPath(); x.moveTo(-len, 0); x.lineTo(0, -wdt); x.lineTo(len, 0); x.lineTo(0, wdt); x.fill(); x.restore();
  });
  return new THREE.CanvasTexture(c);
}
function makeRings() { // oila: unashuv uzugi (olmosli) va nikoh uzugi bir-biriga o'tgan
  const g = new THREE.Group();
  const ring = new THREE.Group(), R = 0.5, T = 0.075;
  ring.add(new THREE.Mesh(bandGeometry(R, 0.13, T), M.gold));
  const top = R + T;                                                       // uzukning eng tepa nuqtasi
  const head = new THREE.Group(); head.position.y = top - 0.01; ring.add(head);
  const basket = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.016, 12, 40), M.platinum); basket.rotation.x = Math.PI / 2; basket.position.y = 0.09; head.add(basket);
  const gem = new THREE.Mesh(diamondGeometry(0.4), M.diamond); gem.position.y = 0.2; head.add(gem);
  for (let i = 0; i < 4; i++) {                                            // to'rtta tirnoq olmosni ushlab turadi
    const a = Math.PI / 4 + i * Math.PI / 2, th = 0.22;
    const prong = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.22, 4, 10), M.platinum);
    prong.position.set(Math.cos(a) * 0.17, 0.16, Math.sin(a) * 0.17);
    prong.rotation.set(-Math.sin(a) * th, 0, Math.cos(a) * th);
    head.add(prong);
  }
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkleTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  spark.position.set(0.05, 0.25, 0.12); spark.scale.setScalar(0.2); head.add(spark);
  ring.rotation.set(0.25, 0.35, 0.05);
  const band = new THREE.Mesh(bandGeometry(0.54, 0.2, 0.08), M.roseGold);  // kengroq nikoh uzugi
  band.position.set(0.5, -0.16, -0.05); band.rotation.set(-0.15, 1.05, 0.35);
  g.add(ring, band);
  g.userData.tick = (t) => { const k = Math.pow(Math.max(0, Math.sin(t * 1.3)), 24); spark.scale.setScalar(0.001 + k * 0.28); spark.material.opacity = k; spark.material.rotation = t * 0.6; };
  return g;
}
// studiya: haqiqiy 8mm kinokamera — Poly Haven fotoskan modeli (CC0, models/vintage_video_camera/).
// Sahifa ochilishini kutdirmaslik uchun alohida yuklanadi; o'lchami boshqa buyumlarga moslab normallashtiriladi.
function loadCamera() {
  return new GLTFLoader().loadAsync('/models/vintage_video_camera/vintage_video_camera.gltf').then(({ scene: model }) => {
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
    const k = 1.7 / Math.max(size.x, size.y, size.z);
    model.scale.setScalar(k); model.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-k);
    model.traverse((m) => { if (m.isMesh) m.material.envMapIntensity = 1.1; });
    const g = new THREE.Group(); g.add(model); return g;
  });
}
// To'yxona: haqiqiy stol kalendari — qattiq karton taglik, qog'oz varaqlar to'plami, tepada qo'sh simli spiral.
// Ustki varaq bosma (ofset) ko'rinishida, "Bron" — qo'lda bosilgan rezina muhr; varaq pastki cheti biroz qayrilgan.
const CAL = { w: 1.35, h: 1.5, loops: 13 };
const calLoopX = (i) => (i - (CAL.loops - 1) / 2) * (CAL.w - 0.24) / (CAL.loops - 1);
function calendarTexture() {
  const W = 540, H = 600, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), px = (wx) => (wx / CAL.w + 0.5) * W;
  x.fillStyle = '#fbf8f2'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < CAL.loops; i++) [-5, 5].forEach((d) => {         // spiral teshiklari
    x.fillStyle = '#2a2523'; x.beginPath(); x.roundRect(px(calLoopX(i)) + d - 3.5, 12, 7, 12, 3); x.fill();
  });
  x.fillStyle = '#a8283e'; x.fillRect(0, 40, W, 116);                   // bosma sarlavha
  x.fillStyle = '#fbf3ee'; x.textAlign = 'center';
  x.font = '600 52px "Instrument Sans", system-ui, sans-serif'; x.fillText('SENTABR', W / 2, 112);
  x.font = '500 22px "Instrument Sans", system-ui, sans-serif'; x.fillStyle = 'rgba(251,243,238,.75)'; x.fillText('2026', W / 2, 142);
  x.fillStyle = '#22191b'; x.font = '600 240px "MG Serif", Georgia, serif'; x.fillText('14', W / 2, 390);
  x.fillStyle = '#7a6a6c'; x.font = '500 30px "Instrument Sans", system-ui, sans-serif'; x.fillText('DUSHANBA', W / 2, 462);
  x.strokeStyle = 'rgba(34,25,27,.12)'; x.lineWidth = 1.5;                // eslatma chiziqlari
  [492, 528, 564].forEach((y) => { x.beginPath(); x.moveTo(48, y); x.lineTo(W - 48, y); x.stroke(); });
  // rezina muhr: qiyshiq, ikki qator chegara, siyoh notekis
  x.save(); x.translate(W * 0.66, 520); x.rotate(-0.16);
  x.strokeStyle = x.fillStyle = 'rgba(24,120,72,.86)'; x.lineWidth = 5; x.beginPath(); x.roundRect(-118, -40, 236, 80, 12); x.stroke();
  x.lineWidth = 2; x.beginPath(); x.roundRect(-108, -30, 216, 60, 8); x.stroke();
  x.font = '700 40px "Instrument Sans", system-ui, sans-serif'; x.fillText('✓ BRON', 0, 14);
  x.restore();
  x.globalCompositeOperation = 'destination-out';                       // siyoh tushmagan joylar
  for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.7})`; x.fillRect(W * 0.66 - 140 + Math.random() * 280, 460 + Math.random() * 120, 1.6, 1.6); }
  x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fbf8f2'; x.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function makeCalendar() {
  const g = new THREE.Group(), { w, h } = CAL;
  const board = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, h + 0.03, 0.035), M.board); board.position.z = -0.045; g.add(board);
  for (let i = 0; i < 5; i++) {                                         // ostki varaqlar — qalinlik va qirralar ko'rinsin
    const s = new THREE.Mesh(new THREE.BoxGeometry(w - 0.01, h - 0.01 - i * 0.002, 0.006), M.paper);
    s.position.set((Math.random() - 0.5) * 0.006, -i * 0.001, -0.022 + i * 0.007); g.add(s);
  }
  // ustki varaq: pastki qismi bir oz ko'tarilgan (qog'oz qayrilishi)
  const top = new THREE.PlaneGeometry(w - 0.01, h - 0.01, 24, 36), p = top.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = Math.max(0, (-p.getY(i) / h) * 2); p.setZ(i, Math.pow(k, 2.6) * 0.06); }
  top.computeVertexNormals();
  const page = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ map: calendarTexture(), roughness: 0.86, bumpMap: paperGrain, bumpScale: 0.5, side: THREE.DoubleSide }));
  page.position.z = 0.014; g.add(page);
  const wire = new THREE.TorusGeometry(0.05, 0.0075, 10, 28);           // qo'sh simli spiral (twin-loop)
  for (let i = 0; i < CAL.loops; i++) [-0.012, 0.012].forEach((d) => {
    const m = new THREE.Mesh(wire, M.chrome); m.rotation.y = Math.PI / 2;
    m.position.set(calLoopX(i) + d, h / 2 - 0.012, -0.012); g.add(m);
  });
  return g;
}
// Katalog: bosma shahar xaritasi (uch bo'lakka buklangan qog'oz) va unga qadalgan qizil to'g'nog'ich.
const MAP = { w: 1.8, h: 1.25 };
const mapFold = (x, z) => { const u = (x + MAP.w / 2) / (MAP.w / 3); return 0.04 * Math.abs((u % 2) - 1) + 0.012 * (1 - Math.abs(2 * z / MAP.h)); };
function mapTexture() {
  const W = 720, H = 500, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#efe7d8'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 110; i++) {                                        // mahalla bloklari
    x.fillStyle = Math.random() < 0.15 ? '#e2cfc2' : '#e4dccd';
    x.beginPath(); x.roundRect(Math.random() * W, Math.random() * H, 22 + Math.random() * 46, 16 + Math.random() * 34, 2); x.fill();
  }
  x.fillStyle = '#c9dcb8'; x.beginPath(); x.ellipse(520, 120, 120, 72, 0.3, 0, 7); x.fill();      // bog'lar
  x.beginPath(); x.ellipse(100, 410, 90, 52, -0.4, 0, 7); x.fill();
  x.strokeStyle = '#a9cbe0'; x.lineWidth = 30; x.lineCap = 'round';                                  // Anhor
  x.beginPath(); x.moveTo(-20, 130); x.bezierCurveTo(180, 64, 250, 290, 400, 330); x.bezierCurveTo(520, 360, 620, 460, 760, 440); x.stroke();
  const road = (wd, pts, col = '#ffffff') => { x.lineWidth = wd + 4; x.strokeStyle = '#cdbfae'; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); x.lineWidth = wd; x.strokeStyle = col; x.stroke(); };
  road(16, [[0, 280], [W, 228]], '#f8e3a6'); road(16, [[335, 0], [385, 500]], '#f8e3a6');
  road(9, [[0, 66], [W, 22]]); road(9, [[130, 0], [176, 500]]); road(9, [[580, 0], [625, 500]]); road(7, [[0, 450], [W, 405]]);
  x.fillStyle = '#6d5f55'; x.font = 'italic 500 15px "Instrument Sans", system-ui, sans-serif';
  [['Amir Temur ko\'ch.', 470, 238, -0.072], ['Navoiy ko\'ch.', 352, 120, 1.47], ['Anhor', 230, 170, 0.55]].forEach(([s, a, b, r]) => { x.save(); x.translate(a, b); x.rotate(r); x.fillText(s, 0, 0); x.restore(); });
  // marker bilan chizilgan yo'nalish — qo'l chizig'i, siyoh qog'ozga singgan
  x.globalCompositeOperation = 'multiply'; x.strokeStyle = 'rgba(214,40,64,.75)'; x.lineWidth = 6; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(70, 470);
  [[160, 432], [250, 408], [370, 395], [366, 330], [358, 262]].forEach(([a, b]) => x.lineTo(a + Math.random() * 3, b + Math.random() * 3)); x.stroke();
  x.globalCompositeOperation = 'source-over';
  [W / 3, W * 2 / 3].forEach((fx, i) => {                               // buklanish izlari
    const gr = x.createLinearGradient(fx - 10, 0, fx + 10, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, i ? 'rgba(255,255,255,.35)' : 'rgba(60,40,20,.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(fx - 10, 0, 20, H);
  });
  x.fillStyle = 'rgba(60,40,20,.08)'; x.fillRect(0, H / 2 - 1, W, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function makePin() {
  const g = new THREE.Group(), { w: W, h: H } = MAP;
  const geo = new THREE.PlaneGeometry(W, H, 60, 30); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, mapFold(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: mapTexture(), roughness: 0.82, bumpMap: paperGrain, bumpScale: 0.4, side: THREE.DoubleSide })));
  // marshrut tugaydigan nuqta (teksturadagi 358,262 piksel) — to'g'nog'ich shu yerga qadalgan
  const sx = (358 / 720 - 0.5) * W, sz = (262 / 500 - 0.5) * H;
  const pin = new THREE.Group(); pin.position.set(sx, mapFold(sx, sz), sz); pin.rotation.set(-0.18, 0, 0.26); g.add(pin);
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.002, 0.2, 12), M.chrome); needle.position.y = 0.06; pin.add(needle); // yarmi qog'oz ichida
  const head = new THREE.Group(); head.position.y = 0.15; pin.add(head);
  head.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 0.05, 24), M.pinRed));       // bo'yincha
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 48, 32), M.pinRed); cap.position.y = 0.13; head.add(cap);
  pin.scale.setScalar(1.7);
  g.userData.tick = (t) => { pin.rotation.y = Math.sin(t * 0.5) * 0.15; };
  return g;
}
// Ruxsatli kirish: jez korpusli, toblangan po'lat kamonli osma qulf; vaqti-vaqti bilan ochilib-yopiladi.
function makeLock() {
  const g = new THREE.Group(), lock = new THREE.Group(); g.add(lock);
  const bodyGeo = new THREE.ExtrudeGeometry(roundedRect(0.92, 0.78, 0.12), { depth: 0.34, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 10, curveSegments: 20 });
  bodyGeo.center(); lock.add(new THREE.Mesh(bodyGeo, M.brass));
  const front = 0.17 + 0.06;
  // silindr mexanizmi: po'lat tiqin, atrofida jez gardish, ingichka egri kalit teshigi
  const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 48), M.steel); plug.rotation.x = Math.PI / 2; plug.position.set(0, -0.08, front); lock.add(plug);
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 12, 48), M.brass); bezel.position.set(0, -0.08, front + 0.004); lock.add(bezel);
  const slot = new THREE.Shape(); [[-0.012, 0.07], [0.012, 0.07], [0.012, 0.03], [0.022, 0.015], [0.006, -0.005], [0.016, -0.03], [0.008, -0.07], [-0.012, -0.07], [-0.004, -0.03], [-0.016, -0.005], [0.0, 0.015], [-0.012, 0.03]]
    .forEach(([a, b], i) => i ? slot.lineTo(a, b) : slot.moveTo(a, b));
  const key = new THREE.Mesh(new THREE.ShapeGeometry(slot), new THREE.MeshBasicMaterial({ color: 0x0a0807 })); key.position.set(0, -0.08, front + 0.011); lock.add(key);
  // kamon: chap oyoq atrofida aylanadi (pivot), o'ng oyoq korpusdagi teshikdan chiqadi
  const topY = 0.39 + 0.05, legX = 0.29, path = new THREE.CurvePath();
  // chap oyoq uzunroq: kamon ko'tarilganda ham korpus ichida qoladi, o'ng oyoq esa teshikdan chiqadi
  path.add(new THREE.LineCurve3(new THREE.Vector3(0, topY - 0.55, 0), new THREE.Vector3(0, topY + 0.28, 0)));
  const arc = new THREE.EllipseCurve(legX, topY + 0.28, legX, legX, Math.PI, 0, true);
  path.add(new THREE.CatmullRomCurve3(arc.getPoints(32).map((q) => new THREE.Vector3(q.x, q.y, 0))));
  path.add(new THREE.LineCurve3(new THREE.Vector3(legX * 2, topY + 0.28, 0), new THREE.Vector3(legX * 2, topY - 0.2, 0)));
  const shackle = new THREE.Group(); shackle.position.x = -legX; lock.add(shackle);
  shackle.add(new THREE.Mesh(new THREE.TubeGeometry(path, 120, 0.065, 24, false), M.chrome));
  [[0, -0.55], [legX * 2, -0.2]].forEach(([a, b]) => { const end = new THREE.Mesh(new THREE.SphereGeometry(0.065, 20, 12), M.chrome); end.position.set(a, topY + b, 0); shackle.add(end); });
  const ease = (k) => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  g.userData.tick = (t) => {
    const c = t % 7, seg = (a, b) => ease(Math.min(1, Math.max(0, (c - a) / (b - a))));
    const lift = seg(3.4, 3.9) - seg(6.3, 6.6), turn = seg(3.9, 4.7) - seg(5.6, 6.3);
    shackle.position.y = lift * 0.3; shackle.rotation.y = -turn * 2.1;
    // yopilish "chiq"i ichki guruhda: aktyorning o'z joylashuvi (rest) buzilmaydi
    const click = c > 6.6 && c < 6.9 ? Math.sin((c - 6.6) / 0.3 * Math.PI) * 0.03 : 0;
    lock.position.y = -click; lock.rotation.z = click * 0.5;
  };
  return g;
}

// ---------- aktyorlar: yakuniy holat + intro siljishi + suzish ----------
const actors = [];
// Soyalar: yoritiladigan har bir jism soya tashlaydi va qabul qiladi; o'zi nur chiqaradigan yoki shaffof qismlar — yo'q.
function enableShadows(obj) {
  obj.traverse((m) => {
    if (!m.isMesh) return;
    const mats = [].concat(m.material);
    const lit = mats.every((x) => !x.isMeshBasicMaterial && !x.transparent && !x.transmission);
    m.castShadow = lit; m.receiveShadow = lit || mats.some((x) => x.transmission);
  });
}
function actor(obj, rest, { delay = 0, from = [0, -4, -2], spin = [0, 0, 0], sway = 0, float = 0.14, speed = 1, scale = 1 } = {}) {
  obj.userData = { tick: obj.userData.tick, rest: new THREE.Vector3(...rest), restRot: obj.rotation.clone(), from: new THREE.Vector3(...from), delay, spin, sway, float, speed, scale, ph: Math.random() * 6.28 };
  obj.position.copy(obj.userData.rest).add(obj.userData.from); obj.scale.setScalar(0.001);
  enableShadows(obj); world.add(obj); actors.push(obj); return obj;
}

let started = false, t0 = 0, frontPhone = null;
const clock = new THREE.Clock();
loadCamera().then((cam) => {
  cam.rotation.set(0.1, 0.65, -0.06);
  // intro o'tib ketgan bo'lsa, kamera o'z kirish animatsiyasini yuklangan paytdan boshlaydi
  const delay = started ? clock.getElapsedTime() - t0 + 0.1 : 0.55;
  actor(cam, [-1.95, 1.6, 0.5], { delay, from: [-2, 2, -2], sway: 0.3, float: 0.2, speed: 0.9 });
}).catch(() => {});
Promise.all([loadTexture('/img/panels/app-user.webp'), loadTexture('/img/panels/app-venue.webp'), document.fonts.ready])
  .then(([tu, tv]) => {
    const back = makePhone(tv); back.rotation.set(0.06, -0.5, 0.1);
    actor(back, [2.3, 0.35, -1.6], { delay: 0.15, from: [2, -1, -3], float: 0.1, speed: 0.8 });
    frontPhone = makePhone(tu); frontPhone.rotation.set(-0.04, -0.28, -0.06);
    actor(frontPhone, [0, -0.15, 0], { from: [0, -6, 0], float: 0.14 });

    const rings = makeRings();
    actor(rings, [-1.75, -1.7, 1.6], { delay: 0.45, from: [-3, -2, 2], sway: 0.55, float: 0.18, speed: 1.2, scale: 1.15 });
    const cal = makeCalendar(); cal.rotation.set(-0.08, -0.5, 0.12);
    actor(cal, [3.25, -0.35, 0.9], { delay: 0.65, from: [3, -2, 0], sway: 0.25, float: 0.2, speed: 0.8, scale: 0.95 });
    const pin = makePin(); pin.rotation.set(0.8, -0.45, 0.08);
    actor(pin, [3.5, 2.2, -0.9], { delay: 0.75, from: [2, 3, -2], sway: 0.25, float: 0.18, speed: 1.1, scale: 0.9 });
    const lock = makeLock(); lock.rotation.set(0.12, 0.45, -0.08);
    actor(lock, [0.55, -2.85, 1.3], { delay: 0.85, from: [0, -3, 1], sway: 0.35, float: 0.16, speed: 1.3, scale: 0.8 });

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
    if (u.tick && !reduce && started) u.tick(t);
  }
  placeToasts();
  renderer.render(scene, camera);
}
frame();
