// MarosimGo — bosh sahifa hero 3D sahnasi. Faqat bosh sahifa yuklaydi; boshqa sahifalarda 3D yo'q.
// Sahna: haqiqiy ilova skrinshotlari qo'yilgan ikki telefon va platformaning o'z belgilari:
//   nikoh uzuklari (oila), kinokamera (studiya videolari), bron kalendari (to'yxona),
//   xarita va lokatsiya belgisi (to'yxonalar katalogi), ochilib-yopiladigan qulf (ruxsatli kirish).
// Buyumlar real ko'rinishi uchun: oltin/platina PBR materiallar, olmos — sindiruvchi (ior 2.42, dispersiya),
// teri va cho'tkalangan metall uchun protsedura bump-teksturalar, LatheGeometry bilan haqiqiy profillar.
// Three.js vendor/ dan (CSP faqat 'self'). Intro MG loader yopilgach boshlanadi (site.js → MGLoaderGone).
import * as THREE from 'three';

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
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0, 13);
const key = new THREE.DirectionalLight(0xfff0e2, 1.8); key.position.set(-4, 6, 8); scene.add(key);
key.castShadow = true;
const lowEnd = matchMedia('(max-width: 959px)').matches;
key.shadow.mapSize.setScalar(lowEnd ? 1024 : 2048);
Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025;
const rim = new THREE.PointLight(0xf192a2, 60, 30); rim.position.set(6, 2, -3); scene.add(rim);
const world = new THREE.Group(); scene.add(world);
scene.add(new THREE.HemisphereLight(0xfff1ea, 0x3a1822, 0.25));
// kun rejimida fon och — studiya muhiti yorqinroq, kontur yorug'ligi yumshoqroq
const setTheme = (th) => {
  const light = th !== 'dark';
  scene.environment = light ? envMaps.light : envMaps.dark;
  renderer.toneMappingExposure = light ? 1 : 1.08; rim.intensity = light ? 35 : 60;
};
setTheme(document.documentElement.dataset.theme); document.addEventListener('mg-theme', (e) => setTheme(e.detail));

// ---------- materiallar ----------
function noiseTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// teri (kamera korpusi): mayda donador bo'rtiqlar
const leatherBump = noiseTex(256, 256, (x, w, h) => {
  x.fillStyle = '#808080'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) { const v = 90 + Math.random() * 90 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 0.8 + Math.random() * 2.2, 0, 7); x.fill(); }
});
leatherBump.repeat.set(3, 3);
// cho'tkalangan metall (qulf korpusi): gorizontal chiziqlar
const brushed = noiseTex(512, 64, (x, w, h) => {
  x.fillStyle = '#7a7a7a'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { const v = 100 + Math.random() * 80 | 0; x.strokeStyle = `rgba(${v},${v},${v},.5)`; x.lineWidth = Math.random() * 1.2; const y = Math.random() * h; x.beginPath(); x.moveTo(0, y); x.lineTo(w, y + Math.random() * 2 - 1); x.stroke(); }
});
const M = {
  // metallar: haqiqiy F0 ranglari (oltin, qizil oltin, platina), sayqal darajasiga mos g'adir-budurlik
  gold: new THREE.MeshPhysicalMaterial({ color: 0xffcf73, metalness: 1, roughness: 0.08, envMapIntensity: 1.15 }),
  roseGold: new THREE.MeshPhysicalMaterial({ color: 0xf3b49b, metalness: 1, roughness: 0.12, envMapIntensity: 1.1 }),
  platinum: new THREE.MeshPhysicalMaterial({ color: 0xe4e2df, metalness: 1, roughness: 0.07, envMapIntensity: 1.2 }),
  chrome: new THREE.MeshPhysicalMaterial({ color: 0xe6e8ec, metalness: 1, roughness: 0.04, envMapIntensity: 1.3 }),
  // cho'tkalangan latun: anizotrop aks (yorug'lik chiziq bo'lib cho'ziladi) + mayda chiziqlar
  brass: new THREE.MeshPhysicalMaterial({ color: 0xe3b25e, metalness: 1, roughness: 0.32, anisotropy: 0.85, bumpMap: brushed, bumpScale: 0.25 }),
  // telefon: orqa matlangan shisha (ustida yaltiroq qatlam) va titan ramka
  body: new THREE.MeshPhysicalMaterial({ color: 0x24161a, metalness: 0, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.03 }),
  frame: new THREE.MeshPhysicalMaterial({ color: 0x8c7b78, metalness: 1, roughness: 0.26, anisotropy: 0.6, envMapIntensity: 1.1 }),
  glassBlack: new THREE.MeshPhysicalMaterial({ color: 0x050304, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }),
  // ekran ustidagi qoplama shisha: qora albedo + qo'shuvchi aralashma = faqat studiya akslari qo'shiladi
  coverGlass: new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: 0.03, specularIntensity: 1, envMapIntensity: 1.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  diamond: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, thickness: 0.35, ior: 2.42, dispersion: 5, specularIntensity: 1, envMapIntensity: 3, flatShading: true }),
  leather: new THREE.MeshPhysicalMaterial({ color: 0x1c1b1d, metalness: 0.05, roughness: 0.72, bumpMap: leatherBump, bumpScale: 1.2, sheen: 0.4, sheenColor: new THREE.Color(0x4a4048) }),
  camMetal: new THREE.MeshPhysicalMaterial({ color: 0x2b2b2f, metalness: 0.75, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
  anodized: new THREE.MeshPhysicalMaterial({ color: 0x141416, metalness: 0.6, roughness: 0.4 }),
  // old linza shaffof: ichidagi ko'p qatlamli elementlar va diafragma ko'rinadi, ustida antiblik qoplama tovlanadi
  lensGlass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.01, transmission: 1, thickness: 0.25, ior: 1.6, iridescence: 0.8, iridescenceIOR: 1.8, iridescenceThicknessRange: [250, 650], envMapIntensity: 2 }),
  lensCoat: new THREE.MeshPhysicalMaterial({ color: 0x0b0c18, metalness: 0.2, roughness: 0.05, clearcoat: 1, iridescence: 1, iridescenceIOR: 2, iridescenceThicknessRange: [300, 700], envMapIntensity: 2.2 }),
  rec: new THREE.MeshStandardMaterial({ color: 0xff2a3d, emissive: 0xff1030, emissiveIntensity: 2 }),
  pinRed: new THREE.MeshPhysicalMaterial({ color: 0xe0384f, metalness: 0.05, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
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
// Brilliant kesimli olmos: kulet → pavilyon → kamar → toj → maydoncha; 16 qirrali, tekis soyalanadi.
function diamondGeometry(s) {
  const pts = [[0.001, -0.2], [0.2, -0.015], [0.205, 0], [0.205, 0.012], [0.15, 0.075], [0.11, 0.1], [0.001, 0.1]].map(([r, y]) => new THREE.Vector2(r * s, y * s));
  return new THREE.LatheGeometry(pts, 16);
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
  const gem = new THREE.Mesh(diamondGeometry(0.95), M.diamond); gem.position.y = 0.2; head.add(gem);
  for (let i = 0; i < 4; i++) {                                            // to'rtta tirnoq olmosni ushlab turadi
    const a = Math.PI / 4 + i * Math.PI / 2, th = 0.22;
    const prong = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.22, 4, 10), M.platinum);
    prong.position.set(Math.cos(a) * 0.17, 0.16, Math.sin(a) * 0.17);
    prong.rotation.set(-Math.sin(a) * th, 0, Math.cos(a) * th);
    head.add(prong);
  }
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkleTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  spark.position.set(0.06, 0.27, 0.14); spark.scale.setScalar(0.3); head.add(spark);
  ring.rotation.set(0.25, 0.35, 0.05);
  const band = new THREE.Mesh(bandGeometry(0.54, 0.2, 0.08), M.roseGold);  // kengroq nikoh uzugi
  band.position.set(0.5, -0.16, -0.05); band.rotation.set(-0.15, 1.05, 0.35);
  g.add(ring, band);
  g.userData.tick = (t) => { const k = Math.pow(Math.max(0, Math.sin(t * 1.7)), 14); spark.scale.setScalar(0.05 + k * 0.55); spark.material.rotation = t * 0.6; };
  return g;
}
function makeCamera() { // studiya: kinokamera (media)
  const g = new THREE.Group();
  const lower = new THREE.Mesh(roundedSlab(1.5, 0.74, 0.14, 0.46, 0.05), M.leather); lower.position.y = -0.1; g.add(lower);
  const plate = new THREE.Mesh(roundedSlab(1.5, 0.22, 0.08, 0.47, 0.045), M.camMetal); plate.position.y = 0.38; g.add(plate);
  const hump = new THREE.Shape(); hump.moveTo(-0.32, 0); hump.lineTo(0.32, 0); hump.lineTo(0.2, 0.26); hump.lineTo(-0.2, 0.26); hump.closePath();
  const hg = new THREE.ExtrudeGeometry(hump, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4 }); hg.center();
  const hm = new THREE.Mesh(hg, M.camMetal); hm.position.set(0, 0.6, -0.02); g.add(hm);
  const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.2), M.chrome); shoe.position.set(0, 0.76, -0.02); g.add(shoe);
  const grip = new THREE.Mesh(roundedSlab(0.34, 0.86, 0.15, 0.22, 0.07), M.leather); grip.position.set(-0.58, -0.04, 0.3); g.add(grip);
  const shutter = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.05, 32), M.gold); shutter.position.set(-0.58, 0.52, 0.2); g.add(shutter);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 28, 1), M.camMetal); dial.material = dial.material.clone(); dial.material.flatShading = true;
  dial.position.set(0.45, 0.53, -0.02); g.add(dial);
  const dialTop = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 32), M.chrome); dialTop.position.set(0.45, 0.575, -0.02); g.add(dialTop);
  // obyektiv: halqa, yivli fokus halqasi, oltin chiziq, old qism
  const prof = [[0.001, 0], [0.43, 0], [0.43, 0.06], [0.395, 0.075], [0.395, 0.15]];
  for (let y = 0.16; y < 0.34; y += 0.018) prof.push([0.41, y], [0.41, y + 0.009], [0.398, y + 0.012]);
  prof.push([0.395, 0.36], [0.37, 0.38], [0.37, 0.5], [0.4, 0.53], [0.4, 0.62], [0.35, 0.63], [0.32, 0.58], [0.001, 0.58]);
  const lg = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 72); lg.rotateX(Math.PI / 2);
  const lens = new THREE.Group(); lens.position.set(0.12, -0.08, 0.28); g.add(lens);
  lens.add(new THREE.Mesh(lg, M.anodized));
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.372, 0.011, 10, 72), M.gold); stripe.position.z = 0.44; lens.add(stripe);
  // old linza: gumbaz qopqoq, asosi chuqurchaga (z=0.58) tegib turadi
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 24, 0, Math.PI * 2, 0, 0.69), M.lensGlass);
  glass.rotation.x = Math.PI / 2; glass.scale.set(1, 0.32, 1); glass.position.z = 0.58 - 0.5 * Math.cos(0.69) * 0.32; lens.add(glass);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.012, 8, 64), M.chrome); inner.position.z = 0.585; lens.add(inner);
  // ichki qism: tovlanuvchi qoplamali ikkinchi linza va qora diafragma halqasi (old shisha orqali ko'rinadi)
  const coat = new THREE.Mesh(new THREE.SphereGeometry(0.3, 40, 16, 0, Math.PI * 2, 0, 0.75), M.lensCoat);
  coat.rotation.x = Math.PI / 2; coat.scale.set(1, 0.25, 1); coat.position.z = 0.58 - 0.3 * Math.cos(0.75) * 0.25 + 0.002; lens.add(coat);
  const iris = new THREE.Mesh(new THREE.RingGeometry(0.205, 0.31, 48), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.6 }));
  iris.position.z = 0.584; lens.add(iris);
  const rec = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 16), M.rec); rec.position.set(0.6, 0.3, 0.27); g.add(rec);
  g.userData.tick = (t) => { const on = Math.sin(t * 3.2) > 0; rec.material.emissiveIntensity = on ? 2.4 : 0.15; };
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
  const face = new THREE.Mesh(roundedPlane(w, h, r), new THREE.MeshPhysicalMaterial({ map: calendarTexture(), roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.12 })); // laklangan karton
  face.position.z = 0.086; g.add(face);
  [-0.35, 0.35].forEach((px) => { // kalendar halqalari
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 16, 40), M.gold);
    ring.position.set(px, h / 2 + 0.02, 0.05); ring.rotation.y = Math.PI / 2; g.add(ring);
  });
  return g;
}
function mapTexture() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 460;
  const x = c.getContext('2d');
  x.fillStyle = '#f3ece4'; x.fillRect(0, 0, 640, 460);
  x.fillStyle = '#e6dccf';                                                 // uylar bloklari
  for (let i = 0; i < 70; i++) { x.beginPath(); x.roundRect(Math.random() * 640, Math.random() * 460, 26 + Math.random() * 40, 18 + Math.random() * 30, 4); x.fill(); }
  x.fillStyle = '#cfe4c4'; x.beginPath(); x.ellipse(470, 110, 110, 70, 0.3, 0, 7); x.fill();       // bog'
  x.beginPath(); x.ellipse(90, 370, 80, 50, -0.4, 0, 7); x.fill();
  x.strokeStyle = '#b9d6e8'; x.lineWidth = 34; x.lineCap = 'round';                                   // ariq/daryo
  x.beginPath(); x.moveTo(-20, 120); x.bezierCurveTo(160, 60, 220, 260, 360, 300); x.bezierCurveTo(470, 330, 560, 420, 680, 400); x.stroke();
  const road = (w, pts) => { x.lineWidth = w + 6; x.strokeStyle = '#d9cbbb'; x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); x.lineWidth = w; x.strokeStyle = '#ffffff'; x.stroke(); };
  road(18, [[0, 250], [640, 205]]); road(18, [[300, 0], [345, 460]]); road(10, [[0, 60], [640, 20]]); road(10, [[120, 0], [160, 460]]);
  road(10, [[520, 0], [560, 460]]); road(8, [[0, 400], [640, 360]]);
  x.setLineDash([10, 10]); x.lineWidth = 7; x.strokeStyle = '#e0384f';                                  // marshrut
  x.beginPath(); x.moveTo(60, 440); x.lineTo(150, 400); x.lineTo(330, 368); x.lineTo(320, 230); x.stroke(); x.setLineDash([]);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function shadowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(40,10,20,.55)'); g.addColorStop(1, 'rgba(40,10,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function makePin() { // katalog: xarita ustidagi lokatsiya belgisi
  const g = new THREE.Group();
  // xarita kartasi gorizontal (XZ) yotadi, belgi tik turadi; butun guruh kameraga qarab egiladi
  const W = 1.7, H = 1.2;
  const card = new THREE.Mesh(roundedSlab(W, H, 0.12, 0.04, 0.02), M.pearl); card.rotation.x = -Math.PI / 2; g.add(card);
  const map = new THREE.Mesh(roundedPlane(W, H, 0.12), new THREE.MeshStandardMaterial({ map: mapTexture(), roughness: 0.75 }));
  map.rotation.x = -Math.PI / 2; map.position.y = 0.042; g.add(map);
  const spot = new THREE.Vector3(-0.02, 0.045, 0.02);                      // marshrut tugaydigan nuqta
  // tomchi shakli: pastki uchdan sharga urinma chiziq, so'ng shar yoyi (Lathe — chok yo'q, silliq)
  const r = 0.42, cy = 0.25, tip = -0.95, alpha = Math.acos(r / (cy - tip)), pts = [];
  const T = new THREE.Vector2(r * Math.sin(alpha), cy - r * Math.cos(alpha));
  for (let i = 0; i <= 12; i++) { const k = i / 12; pts.push(new THREE.Vector2(0.001 + (T.x - 0.001) * k, tip + (T.y - tip) * k)); }
  for (let i = 1; i <= 40; i++) { const b = alpha + (Math.PI - alpha) * (i / 40); pts.push(new THREE.Vector2(Math.max(0.001, r * Math.sin(b)), cy - r * Math.cos(b))); }
  const pin = new THREE.Group(); pin.position.copy(spot); g.add(pin);
  const drop = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), M.pinRed); drop.position.y = -tip; drop.scale.setScalar(0.62); drop.position.y *= 0.62; pin.add(drop);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.15, 32, 32), M.pearl); dot.position.set(0, (cy - tip) * 0.62, 0.2); dot.scale.z = 0.6; pin.add(dot);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.copy(spot); shadow.position.y += 0.002; g.add(shadow);
  const pulses = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.1, 48), new THREE.MeshBasicMaterial({ color: 0xe0384f, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.copy(spot); m.position.y += 0.004; g.add(m); return m;
  });
  g.userData.tick = (t) => {
    const k = (t * 0.9) % 1, hop = Math.abs(Math.sin(t * 2.2)) * 0.22;   // sakrash va yerga tegish
    pin.position.y = spot.y + hop; pin.rotation.y = Math.sin(t * 0.8) * 0.5;
    drop.scale.set(0.62 * (1 + (0.22 - hop) * 0.25), 0.62 * (1 - (0.22 - hop) * 0.18), 0.62 * (1 + (0.22 - hop) * 0.25));
    shadow.scale.setScalar(1 - hop * 1.6); shadow.material.opacity = 1 - hop * 2.5;
    pulses.forEach((p, i) => { const q = (k + i * 0.5) % 1; p.scale.setScalar(1 + q * 5); p.material.opacity = (1 - q) * 0.8; });
  };
  return g;
}
function makeLock() { // ruxsatli kirish: vaqti-vaqti bilan ochilib-yopiladigan osma qulf
  const g = new THREE.Group();
  const bodyGeo = new THREE.ExtrudeGeometry(roundedRect(0.92, 0.78, 0.2), { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 10, curveSegments: 20 });
  bodyGeo.center(); g.add(new THREE.Mesh(bodyGeo, M.brass));
  const front = 0.15 + 0.08;
  const esc = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 48), M.chrome); esc.rotation.x = Math.PI / 2; esc.position.set(0, -0.04, front + 0.005); g.add(esc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 10, 48), M.brass); ring.position.set(0, -0.04, front + 0.02); g.add(ring);
  const kh = new THREE.Shape(); kh.absarc(0, 0.035, 0.05, 0, Math.PI * 2, false);
  const slot = new THREE.Shape(); slot.moveTo(-0.025, 0.02); slot.lineTo(0.025, 0.02); slot.lineTo(0.04, -0.12); slot.lineTo(-0.04, -0.12); slot.closePath();
  [kh, slot].forEach((sh) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), M.glassBlack); m.position.set(0, -0.04, front + 0.022); g.add(m); });
  // kamon: chap oyoq atrofida aylanadi (pivot), o'ng oyoq korpusdagi teshikdan chiqadi
  const top = 0.39 + 0.07, legX = 0.29, path = new THREE.CurvePath();
  // chap oyoq uzunroq: kamon ko'tarilganda ham korpus ichida qoladi, o'ng oyoq esa teshikdan chiqadi
  path.add(new THREE.LineCurve3(new THREE.Vector3(0, top - 0.55, 0), new THREE.Vector3(0, top + 0.28, 0)));
  const arc = new THREE.EllipseCurve(legX, top + 0.28, legX, legX, Math.PI, 0, true);
  path.add(new THREE.CatmullRomCurve3(arc.getPoints(32).map((p) => new THREE.Vector3(p.x, p.y, 0))));
  path.add(new THREE.LineCurve3(new THREE.Vector3(legX * 2, top + 0.28, 0), new THREE.Vector3(legX * 2, top - 0.2, 0)));
  const shackle = new THREE.Group(); shackle.position.x = -legX; g.add(shackle);
  shackle.add(new THREE.Mesh(new THREE.TubeGeometry(path, 120, 0.07, 24, false), M.chrome));
  [[0, -0.55], [legX * 2, -0.2]].forEach(([x, y]) => { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 12), M.chrome); cap.position.set(x, top + y, 0); shackle.add(cap); });
  const ease = (k) => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  g.userData.tick = (t) => {
    const c = t % 7, seg = (a, b) => ease(Math.min(1, Math.max(0, (c - a) / (b - a))));
    const lift = seg(3.4, 3.9) - seg(6.3, 6.6), turn = seg(3.9, 4.7) - seg(5.6, 6.3);
    shackle.position.y = lift * 0.3; shackle.rotation.y = -turn * 2.1;
    const click = c > 6.6 && c < 6.9 ? Math.sin((c - 6.6) / 0.3 * Math.PI) * 0.04 : 0;   // yopilish "chiq"i
    g.position.y = -click; g.rotation.z = click * 0.6;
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
Promise.all([loadTexture('/img/panels/app-user.webp'), loadTexture('/img/panels/app-venue.webp'), document.fonts.ready])
  .then(([tu, tv]) => {
    const back = makePhone(tv); back.rotation.set(0.06, -0.5, 0.1);
    actor(back, [2.3, 0.35, -1.6], { delay: 0.15, from: [2, -1, -3], float: 0.1, speed: 0.8 });
    frontPhone = makePhone(tu); frontPhone.rotation.set(-0.04, -0.28, -0.06);
    actor(frontPhone, [0, -0.15, 0], { from: [0, -6, 0], float: 0.14 });

    const rings = makeRings();
    actor(rings, [-1.75, -1.7, 1.6], { delay: 0.45, from: [-3, -2, 2], sway: 0.55, float: 0.18, speed: 1.2, scale: 1.15 });
    const cam = makeCamera(); cam.rotation.set(0.12, 0.55, -0.08);
    actor(cam, [-1.95, 1.75, 0.5], { delay: 0.55, from: [-2, 2, -2], sway: 0.3, float: 0.2, speed: 0.9, scale: 0.82 });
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
