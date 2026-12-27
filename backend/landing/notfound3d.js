// MarosimGo — 404 sahifasining 3D sahnasi: oltin 404 ("0" o'rnida nikoh uzuklari), uzilgan kinolenta,
// kinokamera nuri va gulbarglar. Faqat 404.html yuklaydi; WebGL yo'q, sekin yoki harakat kamaytirilgan
// qurilmalarda bu fayl umuman yuklanmaydi yoki to'xtaydi — o'rniga tayyor rasm (html.no3d) qoladi.
// Sahifa istalgan manzilda ochiladi, shuning uchun hamma yo'llar ildizdan (/) boshlanadi.
import * as THREE from 'three';
import { GLTFLoader } from '/vendor/GLTFLoader.js';

const root = document.documentElement, canvas = document.querySelector('canvas');
const small = matchMedia('(max-width: 859px)').matches;
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { root.classList.add('no3d'); throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 80);
cam.position.z = 14;
const stage = new THREE.Group(); scene.add(stage);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function studio() { // metallda aks etadigan softbox'lar
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: 0x2c1a1f, side: THREE.BackSide })));
  for (const [w, h, p, color, pos] of [[16, 7, 7, 0xfff5ec, [0, 15, 3]], [3.5, 14, 10, 0xffe7d4, [-15, 2, 7]], [2.5, 13, 6, 0xfff1f3, [15, 1, 4]], [44, 18, 1.4, 0xfff0dc, [0, 0, 15]], [7, 11, 4, 0xffc2cf, [9, 3, -15]]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(p), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, 0.02).texture; pm.dispose(); return t;
}
scene.environment = studio();
const key = new THREE.DirectionalLight(0xfff0e2, 1.6); key.position.set(-4, 6, 8); scene.add(key);
const rim = new THREE.PointLight(0xff9fb0, 40, 30); rim.position.set(6, 3, -4); stage.add(rim);

/* ---------- Oltin 404: "0" o'rnida ikki nikoh uzugi ---------- */
const GOLD_POS = new THREE.Vector3(0, 0.75, 0);
const four = (() => {
  const s = new THREE.Shape([[0.95, 0], [1.32, 0], [1.32, 0.5], [1.65, 0.5], [1.65, 0.83], [1.32, 0.83], [1.32, 2.3], [0.93, 2.3], [0, 0.86], [0, 0.5], [0.95, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes.push(new THREE.Path([[0.95, 0.83], [0.95, 1.66], [0.42, 0.83]].map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.28, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 5 });
  g.center(); return g;
})();
function band(R, w, t) {
  const p = [], n = 24;
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; p.push(new THREE.Vector2(R + t * 0.3 + Math.sin(a) * t * 0.7, -Math.cos(a) * w / 2)); }
  for (let i = 1; i < n; i++) { const a = i / n * Math.PI; p.push(new THREE.Vector2(R + t * 0.3 - Math.sin(a) * t * 0.3, Math.cos(a) * w / 2)); }
  p.push(p[0].clone());
  return new THREE.LatheGeometry(p, 140).rotateX(Math.PI / 2);
}
const goldM = new THREE.MeshStandardMaterial({ color: 0xe8b85f, metalness: 1, roughness: 0.2 });
const roseM = new THREE.MeshStandardMaterial({ color: 0xe9a58f, metalness: 1, roughness: 0.17 });
const gold = new THREE.Group(); stage.add(gold); gold.position.copy(GOLD_POS);
const digits = [-2.15, 2.15].map((x) => { const m = new THREE.Mesh(four, goldM); m.position.x = x; gold.add(m); return m; });
const rings = new THREE.Group(); gold.add(rings);
const ringA = new THREE.Mesh(band(0.86, 0.3, 0.13), goldM), ringB = new THREE.Mesh(band(0.7, 0.24, 0.11), roseM);
ringA.position.y = 0.16; ringB.position.set(0.12, -0.42, 0.05); rings.add(ringA, ringB);

/* ---------- Kamera va uning nuri ---------- */
const camera3 = new THREE.Group(); stage.add(camera3);
const CAM_POS = new THREE.Vector3(-2.2, -2.1, 4.2), CAM_SCALE = 0.72, FWD = new THREE.Vector3(0, 0, 1);
const LENS = new THREE.Vector3(0, 0, 1); // obyektiv uchi: model +Z ga qaragan
const beam = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 0.03, 1, 72, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2),
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { power: { value: 0 } },
    vertexShader: 'varying float d; varying vec3 n; varying vec3 v; void main(){ d=position.z; n=normalMatrix*normal; vec4 p=modelViewMatrix*vec4(position,1.); v=-p.xyz; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'uniform float power; varying float d; varying vec3 n; varying vec3 v; void main(){ float e=abs(dot(normalize(n),normalize(v))); gl_FragColor=vec4(vec3(1.,.72,.6)*power*pow(e,2.)*pow(1.-d,1.4)*.55,1.); }',
  }));
stage.add(beam);
const glow = new THREE.Sprite(new THREE.SpriteMaterial({
  map: canvasTexture(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#fff3e2'); g.addColorStop(0.18, '#ffc9a8'); g.addColorStop(0.45, '#2c1a14'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }),
  blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
stage.add(glow);

/* ---------- Uzilgan kinolenta: bitta kadri bo'sh ---------- */
const FRAMES = 13, BLANK = 3;
const film = new THREE.Group(); stage.add(film); film.position.set(0, 0.1, 0);
const filmSpin = new THREE.Group(); film.add(filmSpin); film.rotation.set(0.36, 0, -0.1);
const FW = 256, FH = 224;
const filmCtx = document.createElement('canvas'); filmCtx.width = FW * FRAMES; filmCtx.height = FH;
const fx = filmCtx.getContext('2d');
fx.fillStyle = '#1a1012'; fx.fillRect(0, 0, filmCtx.width, FH);
for (let i = 0; i < FRAMES * 8; i++) for (const y of [9, FH - 25]) fx.clearRect(i * 32 + 9, y, 14, 16); // perforatsiya
const cell = (i) => [i * FW + 8, 36, FW - 16, FH - 72];
for (let i = 0; i < FRAMES; i++) { fx.fillStyle = '#4a2630'; fx.fillRect(...cell(i)); }
{ const [x, y, w, h] = cell(BLANK); fx.fillStyle = '#ffe9d6'; fx.fillRect(x, y, w, h); fx.fillStyle = '#b8475e'; fx.font = '600 100px Georgia, serif'; fx.textAlign = 'center'; fx.fillText('?', x + w / 2, y + 110); }
const filmTex = new THREE.CanvasTexture(filmCtx); filmTex.colorSpace = THREE.SRGBColorSpace; filmTex.anisotropy = 8;
const PHOTOS = [1, 2, 3, 4, 5, 6].map((i) => `/img/demo/gallery-0${i}.webp`);
PHOTOS.forEach((src, k) => {
  const im = new Image();
  im.onload = () => {
    for (let i = k; i < FRAMES; i += PHOTOS.length) {
      if (i === BLANK) continue;
      const [x, y, w, h] = cell(i), s = Math.max(w / im.width, h / im.height), sw = w / s, sh = h / s;
      fx.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y, w, h);
    }
    filmTex.needsUpdate = true;
  };
  im.src = src;
});
{ // ochiq halqa: ikki uchi uzilgan va tashqariga qayrilgan
  const n = 260, H = 0.98, arc = Math.PI * 2 * 0.9, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = u * arc, end = Math.max(0, 1 - Math.min(u, 1 - u) / 0.09), r = 3.75 + end * end * 0.75;
    const y = Math.sin(a * 2) * 0.2 + (u < 0.5 ? -1 : 1) * end * end * 0.5, tilt = Math.sin(a * 3) * 0.12;
    for (const s of [-1, 1]) { const rr = r + s * tilt; pos.push(Math.sin(a) * rr, y + s * H / 2, Math.cos(a) * rr); uv.push(u, (s + 1) / 2); }
    if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  filmSpin.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: filmTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.32, metalness: 0.1, emissive: 0xffffff, emissiveMap: filmTex, emissiveIntensity: 0.35 })));
}

/* ---------- Gulbarglar: butun ekran bo'ylab, ko'rsatkichdan qochadi ---------- */
const N = small ? 55 : 110;
const petalG = new THREE.PlaneGeometry(0.34, 0.42, 8, 10);
{ const p = petalG.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) / 0.42 + 0.5, u = p.getX(i) / 0.17, w = Math.sin(Math.PI * Math.pow(0.06 + v * 0.86, 0.75)) * (0.55 + v * 0.45);
    p.setXYZ(i, u * 0.17 * w, p.getY(i) - (v > 0.9 ? (1 - Math.abs(u)) * 0.025 : 0), u * u * 0.07 * w + (v - 0.5) ** 2 * 0.22);
  } petalG.computeVertexNormals(); }
const petals = new THREE.InstancedMesh(petalG, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, emissive: 0x4a0f1f, emissiveIntensity: 0.5 }), N);
petals.frustumCulled = false; scene.add(petals);
let view = { w: 10, h: 8.8 }, quiet = null; // quiet: matn turgan joy, u yerda barg ko'rinmaydi
const rnd = (a, b) => a + Math.random() * (b - a), tint = new THREE.Color();
const flock = Array.from({ length: N }, (_, i) => {
  petals.setColorAt(i, tint.set(['#d8506c', '#f192a2', '#f7c4c4', '#b8324f'][i % 4]));
  return { x: rnd(-0.5, 0.5), y: rnd(-0.5, 0.5), z: rnd(-4, 3.2), vx: 0, vy: 0, fall: rnd(0.35, 0.8), ph: rnd(0, 7), spin: rnd(0.4, 1.3), s: rnd(0.65, 1.2), rx: rnd(0, 6), rz: rnd(0, 6), fresh: true };
});
const dummy = new THREE.Object3D();
function movePetals(t, dt) {
  flock.forEach((p, i) => {
    const k = (14 - p.z) / 14, W = view.w * k + 1, H = view.h * k + 1;
    if (p.fresh) { p.x *= W; p.y *= H; p.fresh = false; }
    if (pointer.on) {
      const dx = p.x - pointer.x * view.w / 2 * k, dy = p.y - pointer.y * view.h / 2 * k, d2 = dx * dx + dy * dy;
      if (d2 < 2.6) { const f = (2.6 - d2) * 6 * dt / Math.sqrt(d2 + 0.05); p.vx += dx * f; p.vy += dy * f; }
    }
    const drag = Math.exp(-1.8 * dt); p.vx *= drag; p.vy *= drag;
    p.x += (p.vx + Math.sin(t * 0.7 + p.ph) * 0.35 + 0.12) * dt; p.y += (p.vy - p.fall) * dt;
    if (p.y < -H / 2) { p.y = H / 2; p.x = rnd(-W / 2, W / 2); p.vx = p.vy = 0; }
    if (p.x > W / 2) p.x = -W / 2; else if (p.x < -W / 2) p.x = W / 2;
    dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(p.rx + t * p.spin, Math.sin(t * p.spin + p.ph), p.rz + t * p.spin * 0.4); 
    let clear = 1;
    if (quiet) clear = Math.min(1, Math.max(0, Math.abs(p.x / k - quiet.x) - quiet.w, Math.abs(p.y / k - quiet.y) - quiet.h) / 0.5);
    dummy.scale.setScalar(p.s * clear + 1e-4);
    dummy.updateMatrix(); petals.setMatrixAt(i, dummy.matrix);
  });
  petals.instanceMatrix.needsUpdate = true;
}

/* ---------- O'lcham, boshqaruv, kadr ---------- */
const pointer = { x: 0, y: 0, on: false }, look = { x: 0, y: 0 };
addEventListener('pointermove', (e) => { pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = 1 - e.clientY / innerHeight * 2; pointer.on = true; });
document.addEventListener('pointerleave', () => { pointer.on = false; });
addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') pointer.on = false; });

function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  view = { h: 2 * 14 * Math.tan(cam.fov * Math.PI / 360) }; view.w = view.h * cam.aspect;
  if (w < 860 || w / h <= 1.55) { stage.position.set(0, view.h * 0.2, 0); stage.scale.setScalar(Math.min(view.w / 9, 0.8)); }
  else { const room = view.w * 0.62; stage.position.set(view.w / 2 - room / 2, 0.1, 0); stage.scale.setScalar(Math.min(room / 9.4, 1.15)); }
  const b = document.querySelector('.text').getBoundingClientRect(), u = view.h / h;
  quiet = { x: (b.left + b.width / 2 - w / 2) * u, y: (h / 2 - b.top - b.height / 2) * u, w: b.width / 2 * u, h: b.height / 2 * u };
  scene.background?.dispose?.();
  const cx = (stage.position.x / view.w + 0.5), cy = 0.5 - stage.position.y / view.h;
  scene.background = canvasTexture(256, 256, (x) => { const g = x.createRadialGradient(cx * 256, cy * 256, 0, cx * 256, cy * 256, 200); g.addColorStop(0, '#57202f'); g.addColorStop(0.55, '#2f101b'); g.addColorStop(1, '#1d0a11'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); });
}
const lensW = new THREE.Vector3(), target = new THREE.Vector3();
let T = 2, power = 0, modelReady = false;
function frame(dt) {
  T += dt; const t = T, e = 1 - Math.exp(-4 * dt);
  look.x += ((pointer.on ? pointer.x : 0) - look.x) * e; look.y += ((pointer.on ? pointer.y : 0) - look.y) * e;
  stage.rotation.set(-look.y * 0.08, look.x * 0.14, 0);

  digits.forEach((d, i) => { d.rotation.y = Math.sin(t * 0.6 + i * 1.4) * 0.2 + look.x * 0.2; d.position.y = Math.sin(t * 0.9 + i * 2) * 0.05; });
  ringA.rotation.set(0.1, Math.sin(t * 0.5) * 0.35 + 0.3, 0); ringB.rotation.set(-0.35, 1.05 + Math.sin(t * 0.5) * 0.3, 0.3);
  filmSpin.rotation.y = -0.5 - t * 0.16;

  if (modelReady) power = Math.min(1, power + dt * 1.5);          // kamera yuklangach ohista paydo bo'ladi
  camera3.position.copy(CAM_POS); camera3.position.y += Math.sin(t * 0.8) * 0.06;
  camera3.scale.setScalar(CAM_SCALE * power + 1e-4);
  target.copy(GOLD_POS); target.x += Math.sin(t * 0.45) * 0.5 + look.x; target.y += look.y * 0.5;
  camera3.quaternion.setFromUnitVectors(FWD, lensW.copy(target).sub(camera3.position).normalize());
  lensW.copy(LENS).multiplyScalar(camera3.scale.x).applyQuaternion(camera3.quaternion).add(camera3.position);
  const flick = 0.9 + Math.sin(t * 23) * 0.04 + Math.sin(t * 37.7) * 0.05;
  beam.position.copy(lensW); beam.quaternion.setFromUnitVectors(FWD, target.sub(lensW).normalize());
  beam.scale.set(2.5, 1.7, 5.2); beam.material.uniforms.power.value = power * flick;
  glow.position.copy(lensW); glow.scale.setScalar(1.5 * CAM_SCALE * flick); glow.material.opacity = power;
  movePetals(t, dt);
  renderer.render(scene, cam);
}
const giveUp = () => { renderer.setAnimationLoop(null); root.classList.add('no3d'); };
addEventListener('resize', resize);
canvas.addEventListener('webglcontextlost', giveUp);
resize();
document.fonts.ready.then(resize);                                  // shrift kelgach matn o'lchami o'zgaradi
new GLTFLoader().load('/models/vintage_video_camera/vintage_video_camera.gltf', ({ scene: model }) => {
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), k = 2 / Math.max(size.x, size.y, size.z);
  model.scale.setScalar(k); model.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-k);
  camera3.add(model);
  modelReady = true;
}, undefined, (e) => { console.error('Kamera modeli ochilmadi', e); });

let last = performance.now(), n = 0, since = last, slow = 0;
renderer.setAnimationLoop((now) => {
  frame(Math.min((now - last) / 1000, 0.05)); last = now;
  root.classList.add('ready');
  if (now - since > 2500) { n = 0; since = now; return; }           // varaq yashirin bo'lgan payt hisobga olinmaydi
  n++;
  if (now - since < 1000) return;
  // sekin qurilma: avval aniqlik pasayadi, shunda ham 20 kadr/s ga yetmasa — tayyor rasm
  const fps = n * 1000 / (now - since), pr = renderer.getPixelRatio(); n = 0; since = now;
  if (fps >= 40) slow = 0;
  else if (++slow >= 2) {
    if (pr > 0.75) { renderer.setPixelRatio(Math.max(0.75, pr * 0.75)); slow = 0; }
    else if (fps < 20) giveUp();
  }
});
