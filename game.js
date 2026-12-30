import * as THREE from 'three';

const canvas = document.querySelector('#world');
const mapCanvas = document.querySelector('#map');
const mapCtx = mapCanvas.getContext('2d');
const ui = (id) => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcab7a3);
scene.fog = new THREE.FogExp2(0xcab7a3, 0.00056);
const skyGeo = new THREE.SphereGeometry(1800, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2);
const skyColors = [];
const skyPos = skyGeo.attributes.position;
for (let i = 0; i < skyPos.count; i++) {
  const t = THREE.MathUtils.clamp(skyPos.getY(i) / 1800, 0, 1);
  const horizon = new THREE.Color(0xe6ad83), zenith = new THREE.Color(0x4b718d);
  const color = horizon.lerp(zenith, Math.pow(t, .72)); skyColors.push(color.r, color.g, color.b);
}
skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyColors, 3));
const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
sky.position.y = -12; scene.add(sky);
const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(27, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd09b }));
sunDisc.position.set(-760, 455, -1050); scene.add(sunDisc);
const sunHalo = new THREE.Mesh(new THREE.SphereGeometry(44, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffba80, transparent: true, opacity: .14, depthWrite: false }));
sunHalo.position.copy(sunDisc.position); scene.add(sunHalo);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 2400);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
const hemi = new THREE.HemisphereLight(0xd9edff, 0x39433e, 2.05);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd3a0, 3.2);
sun.position.set(-240, 330, -170);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -380; sun.shadow.camera.right = 380; sun.shadow.camera.top = 380; sun.shadow.camera.bottom = -380;
sun.shadow.bias = -0.0004;
scene.add(sun);
const fill = new THREE.DirectionalLight(0x9acfff, 0.8); fill.position.set(240, 130, 200); scene.add(fill);

const mats = {};
function mat(name, color, roughness = .8, metalness = 0, extra = {}) {
  return mats[name] || (mats[name] = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
}
const world = new THREE.Group(); scene.add(world);
const colliders = [];
const ramps = [];
const carTypes = [
  { name: 'VORTEX GT', color: 0xc72f35, accent: 0xff594b, max: 55, accel: 25, grip: 1, style: 'SPORT · RWD' },
  { name: 'ARIA S', color: 0x1689be, accent: 0x5be0ff, max: 65, accel: 29, grip: 1.28, style: 'HYPER · AWD' },
  { name: 'RANGER XR', color: 0xd59635, accent: 0xffcb6b, max: 48, accel: 20, grip: .82, style: 'RALLY · 4WD' }
];
let carIndex = 0;
let car, wheels = [], wheelPivots = [], headlamps = [], taillamps = [];
let score = 0, best = Number(localStorage.getItem('neondrive-best') || 24500);
let speed = 0, heading = 0, verticalSpeed = 0, airborne = false, airTime = 0;
let driftTimer = 0, boost = 100, cameraMode = 0, toastTimer = 0, clockTime = 18.7;
let stuntCooldown = 0, lastPos = new THREE.Vector3(), frame = 0;
const held = new Set();
const touch = { left: false, right: false, gas: false, brake: false, boost: false };
const clock = new THREE.Clock();

function box(parent, w, h, d, material, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  parent.add(mesh);
  return mesh;
}
function groundPlane(w, d, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y, z); mesh.receiveShadow = true; world.add(mesh); return mesh;
}

function buildCity() {
  groundPlane(1900, 1900, mat('ground', 0x76806d, 1), 0, -0.32, 0);
  // Green urban medians and a broad, softly lit boulevard grid.
  for (let i = -5; i <= 5; i++) {
    const p = i * 180;
    groundPlane(1900, 28, mat('asphalt', 0x30373a, .94), 0, -.18, p);
    groundPlane(28, 1900, mat('asphalt', 0x30373a, .94), p, -.175, 0);
    groundPlane(1900, 1.2, mat('lane', 0xc8b992, .9), 0, -.13, p - 10.5);
    groundPlane(1900, 1.2, mat('lane', 0xc8b992, .9), 0, -.13, p + 10.5);
    groundPlane(1.2, 1900, mat('lane', 0xc8b992, .9), p - 10.5, -.125, 0);
    groundPlane(1.2, 1900, mat('lane', 0xc8b992, .9), p + 10.5, -.125, 0);
    // Intermittent center dashes give the streets scale and direction.
    for (let k = -9; k <= 9; k++) {
      if (k === 0) continue;
      const z = p + k * 18;
      box(world, .22, .025, 5.5, mat('dash', 0xd8cba9, .8), 0, -.105, z, { cast: false, receive: false });
      const x = p + k * 18;
      box(world, 5.5, .025, .22, mats.dash, x, -.1, 0, { cast: false, receive: false });
    }
  }
  buildBlocks();
  buildLandmarks();
  buildStreetFurniture();
}

function buildBlocks() {
  const palette = [0x58636a, 0x82786e, 0x6a7476, 0x9a8b7a, 0x505e67, 0x756c66, 0x9c9b8c, 0x5b686b];
  const glassMat = mat('window', 0x46636a, .26, .35, { emissive: 0x192d35, emissiveIntensity: .55 });
  const warmGlass = mat('warmwindow', 0xf3b96c, .3, .1, { emissive: 0xb77734, emissiveIntensity: .58 });
  const dummy = new THREE.Object3D();
  const panes = [];
  for (let bx = -5; bx < 5; bx++) for (let bz = -5; bz < 5; bz++) {
    if (Math.abs(bx) > 4 || Math.abs(bz) > 4) continue;
    const cx = bx * 180 + 90, cz = bz * 180 + 90;
    // A planted square and paved verge frame the building parcels.
    const park = Math.random() < .15;
    const parcel = new THREE.Mesh(new THREE.BoxGeometry(151, .34, 151), mat('sidewalk', 0xaca89b, 1));
    parcel.position.set(cx, -.13, cz); parcel.receiveShadow = true; world.add(parcel);
    if (park) {
      const lawn = new THREE.Mesh(new THREE.BoxGeometry(142, .38, 142), mat('lawn', 0x66785f, 1)); lawn.position.set(cx, .03, cz); lawn.receiveShadow = true; world.add(lawn);
      for (let t = 0; t < 8; t++) makeTree(cx + (Math.random() - .5) * 116, cz + (Math.random() - .5) * 116, .8 + Math.random() * .5);
      continue;
    }
    const n = 2 + Math.floor(Math.random() * 3);
    const cell = 132 / n;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      if (Math.random() < .17) continue;
      const bw = Math.min(cell * (.65 + Math.random() * .24), 44);
      const bd = Math.min(cell * (.65 + Math.random() * .24), 44);
      const px = cx - 66 + cell * (a + .5) + (Math.random() - .5) * 4;
      const pz = cz - 66 + cell * (b + .5) + (Math.random() - .5) * 4;
      const h = 12 + Math.random() * 43 + ((Math.abs(bx) < 2 && Math.abs(bz) < 2) ? Math.random() * 28 : 0);
      const color = palette[Math.floor(Math.random() * palette.length)];
      const buildingMat = new THREE.MeshStandardMaterial({ color, roughness: .8, metalness: .08 });
      const body = box(world, bw, h, bd, buildingMat, px, h / 2 + .1, pz);
      body.receiveShadow = true;
      const roof = box(world, bw + .7, .45, bd + .7, mat('roof', 0x414b4e, .82), px, h + .28, pz, { cast: false });
      // Mechanical rooftop units, parapets and antennae.
      if (Math.random() > .5) box(world, bw * .32, 1.2, bd * .29, mat('roofUnit', 0x687375, .7, .18), px + bw * .13, h + 1, pz - bd * .1);
      if (h > 42 && Math.random() > .35) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(.12, .18, 7, 6), mat('mast', 0x555e60, .6, .5)); mast.position.set(px, h + 4, pz); world.add(mast);
      }
      colliders.push({ x: px, z: pz, hx: bw * .53, hz: bd * .53, h });
      const rows = Math.max(2, Math.floor(h / 4.1));
      const colsX = Math.max(2, Math.floor(bw / 4));
      const colsZ = Math.max(2, Math.floor(bd / 4));
      for (let row = 0; row < rows; row++) {
        const wy = 2.6 + row * ((h - 4) / rows);
        for (let c = 0; c < colsX; c++) {
          const wx = px - bw / 2 + (c + .5) * bw / colsX;
          if (Math.random() > .15) panes.push({ x: wx, y: wy, z: pz - bd / 2 - .035, ry: 0, warm: Math.random() < .19, w: Math.min(1.15, bw / colsX * .4), h: 1.75 });
          if (Math.random() > .15) panes.push({ x: wx, y: wy, z: pz + bd / 2 + .035, ry: Math.PI, warm: Math.random() < .19, w: Math.min(1.15, bw / colsX * .4), h: 1.75 });
        }
        for (let c = 0; c < colsZ; c++) {
          const wz = pz - bd / 2 + (c + .5) * bd / colsZ;
          if (Math.random() > .15) panes.push({ x: px - bw / 2 - .035, y: wy, z: wz, ry: -Math.PI / 2, warm: Math.random() < .19, w: Math.min(1.15, bd / colsZ * .4), h: 1.75 });
          if (Math.random() > .15) panes.push({ x: px + bw / 2 + .035, y: wy, z: wz, ry: Math.PI / 2, warm: Math.random() < .19, w: Math.min(1.15, bd / colsZ * .4), h: 1.75 });
        }
      }
    }
    // A line of street trees softens the hard city edges.
    if (Math.random() < .55) for (let t = 0; t < 3; t++) makeTree(cx - 57 + t * 56, cz + 70, .75 + Math.random() * .25);
  }
  const winGeo = new THREE.BoxGeometry(1, 1, .12);
  for (const isWarm of [false, true]) {
    const list = panes.filter(p => p.warm === isWarm);
    const mesh = new THREE.InstancedMesh(winGeo, isWarm ? warmGlass : glassMat, list.length);
    mesh.castShadow = false; mesh.receiveShadow = false;
    list.forEach((p, i) => { dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.ry, 0); dummy.scale.set(p.w, p.h, 1); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    mesh.instanceMatrix.needsUpdate = true; world.add(mesh);
  }
}

function makeTree(x, z, scale = 1) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.35 * scale, .52 * scale, 4 * scale, 7), mat('bark', 0x5a4b3b, 1));
  trunk.position.set(x, 1.8 * scale, z); trunk.castShadow = true; world.add(trunk);
  const greens = [0x476b56, 0x57765b, 0x73815e, 0x365f54];
  for (let i = 0; i < 3; i++) {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry((2.8 + Math.random() * 1.3) * scale, 1), mat(`leaf${greens[i]}`, greens[i], 1));
    crown.position.set(x + (Math.random() - .5) * 1.3, (4.2 + i * 1.6) * scale, z + (Math.random() - .5) * 1.3);
    crown.castShadow = true; crown.receiveShadow = true; world.add(crown);
  }
}

function buildLandmarks() {
  // A broad civic plaza and reflecting pool anchor the downtown grid.
  groundPlane(112, 112, mat('plaza', 0x98978b, .88), 90, .015, 90);
  const pool = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, .8, 40), mat('poolEdge', 0x777c77, .5, .2)); pool.position.set(90, .48, 90); pool.receiveShadow = true; world.add(pool);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(14.2, 14.2, .25, 40), mat('water', 0x3b8790, .18, .65, { emissive: 0x12343b, emissiveIntensity: .3 })); water.position.set(90, .94, 90); world.add(water);
  const fountain = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 4, 3, 12), mat('stone', 0xd0b991, .55)); fountain.position.set(90, 2.5, 90); world.add(fountain);
  const spray = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4, 10), new THREE.MeshStandardMaterial({ color: 0xb5e8e6, transparent: true, opacity: .38, roughness: .1, emissive: 0x235d63 })); spray.position.set(90, 5.7, 90); world.add(spray);
  // Landmark towers in the skyline, with crown lights and dark glazed bases.
  const tower = box(world, 32, 150, 32, mat('spire', 0x42585e, .32, .35), -300, 75, -320);
  box(world, 35, 3, 35, mat('spireBand', 0xc18d63, .4, .35), -300, 117, -320, { cast: false });
  const cap = new THREE.Mesh(new THREE.ConeGeometry(23, 30, 4), mat('spireTop', 0x68797a, .35, .3)); cap.position.set(-300, 164, -320); cap.rotation.y = Math.PI / 4; world.add(cap);
  const crown = new THREE.PointLight(0xff614f, 20, 120); crown.position.set(-300, 181, -320); world.add(crown);
  // A compact sports bowl and its floodlight masts add a destination to explore.
  const stadium = new THREE.Mesh(new THREE.CylinderGeometry(50, 62, 14, 32, 1, true), mat('stadium', 0x566065, .85)); stadium.position.set(450, 8, 270); stadium.receiveShadow = true; world.add(stadium);
  const field = new THREE.Mesh(new THREE.CircleGeometry(41, 32), mat('field', 0x527762, 1)); field.rotation.x = -Math.PI / 2; field.position.set(450, 1, 270); world.add(field);
  for (let a = 0; a < 8; a++) {
    const angle = a * Math.PI / 4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.22, .32, 28, 7), mat('lightPole', 0x586164, .6, .45)); pole.position.set(450 + Math.cos(angle) * 58, 23, 270 + Math.sin(angle) * 58); world.add(pole);
    const lamp = new THREE.PointLight(0xffd3a1, 10, 62); lamp.position.set(450 + Math.cos(angle) * 58, 38, 270 + Math.sin(angle) * 58); world.add(lamp);
  }
  buildRamp(0, -88, 0);
  buildRamp(180, 200, Math.PI / 2);
  buildRamp(-360, -180, Math.PI / 2);
  // A handful of stylized parked cars, tucked into the curb bays.
  for (const p of [[-24, 24, 0x3995a0], [24, -27, 0xe1dfd0], [202, 18, 0xba564b], [-198, -22, 0x4b6679], [355, 160, 0xd8aa53]]) makeParkedCar(...p);
}

function buildRamp(x, z, rotation) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = rotation; world.add(group);
  const rampMat = mat('ramp', 0x464d50, .7, .28);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 1.25, 22), rampMat); deck.rotation.x = .2; deck.position.set(0, 2.1, 0); deck.castShadow = true; deck.receiveShadow = true; group.add(deck);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.55, 2.4, 22), mat('rampRail', 0xe57550, .48, .24)); rail.position.set(side * 7.65, 2.8, 0); rail.rotation.x = .2; rail.castShadow = true; group.add(rail);
    for (let k = -8; k <= 8; k += 4) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(.18, .025, 1.5), mat('rampStripe', 0xf2c079, .45, .2)); stripe.position.set(side * 7.65, 4.02 - k * .2, k); group.add(stripe);
    }
  }
  const sign = box(group, 5, 1.5, .3, mat('sign', 0xe0a653, .55, .1), 0, 4.5, -12, { cast: false });
  ramps.push({ x, z, rotation, hx: 10, hz: 15 });
}

function buildStreetFurniture() {
  const poleMat = mat('lampPole', 0x58605f, .4, .65);
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffd296, emissive: 0xffa75c, emissiveIntensity: 3, roughness: .3 });
  for (let road = -4; road <= 4; road++) for (let k = -4; k <= 4; k++) {
    if (Math.abs(k) < 1 && Math.abs(road) < 1) continue;
    const x = road * 180 + 22, z = k * 180 + 66;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.18, .28, 8.2, 7), poleMat); pole.position.set(x, 4, z); pole.castShadow = true; world.add(pole);
    box(world, 2.3, .2, .25, poleMat, x - .9, 8.05, z, { cast: false });
    const orb = new THREE.Mesh(new THREE.BoxGeometry(.75, .12, .45), glowMat); orb.position.set(x - 1.9, 7.95, z); world.add(orb);
    if ((k + road) % 3 === 0) {
      const signPole = new THREE.Mesh(new THREE.CylinderGeometry(.12, .16, 4, 6), poleMat); signPole.position.set(x + 4, 2, z + 4); world.add(signPole);
      box(world, 2.2, 2.1, .25, mat('streetSign', 0x227a79, .6), x + 4, 4.2, z + 4, { cast: false });
    }
  }
  // Lamp pools and window glow are mostly visual; light count stays deliberately low.
  for (const [x, z, color] of [[90, 90, 0xffc27f], [-300, -320, 0xff6f53], [450, 270, 0x8fd7ff]]) {
    const light = new THREE.PointLight(color, 38, 120, 2); light.position.set(x, 44, z); scene.add(light);
  }
}

function makeParkedCar(x, z, color) {
  const g = new THREE.Group(); g.position.set(x, .2, z); world.add(g);
  box(g, 4.2, 1, 7, new THREE.MeshStandardMaterial({ color, metalness: .55, roughness: .3 }), 0, .8, 0);
  box(g, 3.25, .95, 3.2, mat('parkedGlass', 0x304650, .19, .35), 0, 1.72, -.4, { cast: false });
  for (const xx of [-1.7, 1.7]) for (const zz of [-2.2, 2.2]) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(.48, .48, .3, 12), mat('tire', 0x15191a, .95)); wh.rotation.z = Math.PI / 2; wh.position.set(xx, .45, zz); g.add(wh);
  }
}

function makeCar(typeIndex) {
  const type = carTypes[typeIndex];
  const group = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: type.color, metalness: .66, roughness: .24, clearcoat: 1, clearcoatRoughness: .12 });
  const dark = mat('carTrim', 0x14191c, .42, .42);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x263f4a, metalness: .4, roughness: .13, clearcoat: 1, transparent: true, opacity: .94 });
  box(group, 4.25, .78, 7.7, paint, 0, 1.05, 0);
  box(group, 3.9, .38, 2.2, paint, 0, 1.47, -2.5);
  box(group, 3.18, 1.03, 3.35, glass, 0, 1.92, -.35, { cast: false });
  // Roof, pillars, bonnet crease and rear deck give each car a layered silhouette.
  box(group, 2.9, .15, 2.25, paint, 0, 2.49, -.3);
  for (const s of [-1, 1]) {
    box(group, .16, .88, .16, paint, s * 1.47, 1.98, -1.68, { rz: s * -.16 });
    box(group, .16, .78, .16, paint, s * 1.47, 1.94, 1.05, { rz: s * .16 });
    box(group, .12, .12, 2.4, typeIndex === 2 ? mat('rack', 0x242b2d, .45, .55) : paint, s * 1.84, 1.28, -.25);
    box(group, .35, .22, .1, mat('mirror', type.color, .3, .6), s * 2.07, 1.68, -1.6);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.05, .22, .08), new THREE.MeshStandardMaterial({ color: 0xd8f4ed, emissive: 0xa3e7ff, emissiveIntensity: 2.2 })); lamp.position.set(s * .97, 1.33, -3.91); group.add(lamp); headlamps.push(lamp);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.82, .2, .09), new THREE.MeshStandardMaterial({ color: 0xa2181d, emissive: 0xff1721, emissiveIntensity: 1.8 })); tail.position.set(s * 1.15, 1.3, 3.91); group.add(tail); taillamps.push(tail);
  }
  box(group, 3.35, .14, .2, dark, 0, .77, -3.83);
  box(group, 3.75, .12, .2, dark, 0, .76, 3.82);
  // Low front splitter and rear diffuser.
  box(group, 4.5, .13, .45, dark, 0, .61, -3.85);
  box(group, 3.5, .2, .55, dark, 0, .6, 3.75);
  if (typeIndex === 0) box(group, 3.4, .14, .8, dark, 0, 2.46, 3.05);
  if (typeIndex === 1) {
    box(group, 3.2, .12, .22, type.accent ? new THREE.MeshStandardMaterial({ color: type.accent, emissive: type.accent, emissiveIntensity: .5 }) : paint, 0, 1.52, -3.2);
    box(group, .15, .18, 1.2, dark, 0, 2.02, 2.5);
  }
  if (typeIndex === 2) {
    box(group, .22, .18, 3.2, dark, -1.55, 2.16, .1);
    box(group, .22, .18, 3.2, dark, 1.55, 2.16, .1);
  }
  const wheelGeo = new THREE.CylinderGeometry(.68, .68, .48, 16);
  const rubber = mat('rubber', 0x111517, .96);
  const rim = new THREE.MeshStandardMaterial({ color: 0xb5b9b3, metalness: .88, roughness: .23 });
  wheels = []; wheelPivots = [];
  for (const x of [-1.9, 1.9]) for (const z of [-2.52, 2.52]) {
    const pivot = new THREE.Group(); pivot.position.set(x, .66, z); group.add(pivot); wheelPivots.push(pivot);
    const wheel = new THREE.Mesh(wheelGeo, rubber); wheel.rotation.z = Math.PI / 2; wheel.castShadow = true; pivot.add(wheel); wheels.push(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .495, 12), rim); hub.rotation.z = Math.PI / 2; pivot.add(hub);
    for (let spoke = 0; spoke < 5; spoke++) {
      const a = spoke * Math.PI * 2 / 5;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(.085, .48, .12), mat('spoke', 0xe1e2dc, .26, .8));
      bar.position.set(Math.cos(a) * .18, 0, Math.sin(a) * .18); bar.rotation.y = -a; hub.add(bar);
    }
  }
  const exhaustMat = new THREE.MeshBasicMaterial({ color: type.accent, transparent: true, opacity: .82 });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.4, 2.8, 10), exhaustMat); flame.rotation.x = -Math.PI / 2; flame.position.set(0, .83, 5); flame.visible = false; group.add(flame); group.userData.flame = flame;
  group.position.set(0, 0, 42); group.rotation.y = 0;
  return group;
}

function setCar(index) {
  const previousCar = car;
  if (previousCar) scene.remove(previousCar);
  carIndex = (index + carTypes.length) % carTypes.length;
  wheels = []; wheelPivots = []; headlamps = []; taillamps = [];
  car = makeCar(carIndex);
  if (previousCar) {
    car.position.copy(previousCar.position);
    car.rotation.copy(previousCar.rotation);
  }
  scene.add(car);
  if (!previousCar) {
    const follow = 11.8, height = 6.3;
    camera.position.set(car.position.x + Math.sin(heading) * follow, car.position.y + height, car.position.z + Math.cos(heading) * follow);
    camera.lookAt(car.position.x - Math.sin(heading) * 2.5, car.position.y + 1.2, car.position.z - Math.cos(heading) * 2.5);
  }
  ui('car-name').textContent = carTypes[carIndex].name;
  document.querySelectorAll('.car-choice').forEach((el, i) => el.classList.toggle('selected', i === carIndex));
  showToast('GARAGE READY', carTypes[carIndex].style, 0);
}

function initUI() {
  ui('best').textContent = String(best).padStart(6, '0');
  document.querySelectorAll('.car-choice').forEach(button => button.addEventListener('click', () => setCar(Number(button.dataset.car))));
  document.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    held.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyC') { cameraMode = (cameraMode + 1) % 3; ui('camera-count').textContent = `0${cameraMode + 1} / 03`; }
    if (e.code === 'KeyR') resetCar();
    if (e.code === 'Digit1') setCar(0); if (e.code === 'Digit2') setCar(1); if (e.code === 'Digit3') setCar(2);
  });
  document.addEventListener('keyup', e => held.delete(e.code));
  window.addEventListener('blur', () => { held.clear(); Object.keys(touch).forEach(k => touch[k] = false); });
  document.querySelectorAll('[data-control]').forEach(button => {
    const control = button.dataset.control;
    const on = e => { e.preventDefault(); touch[control] = true; button.classList.add('pressed'); };
    const off = e => { e.preventDefault(); touch[control] = false; button.classList.remove('pressed'); };
    button.addEventListener('pointerdown', on); button.addEventListener('pointerup', off); button.addEventListener('pointercancel', off); button.addEventListener('pointerleave', off);
  });
  window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
  });
  ui('loading').classList.add('done'); setTimeout(() => ui('loading').remove(), 700);
}

function showToast(title, subtitle, points = 0) {
  ui('toast-title').textContent = title;
  ui('toast-sub').textContent = subtitle;
  ui('toast').querySelector('.toast-score').textContent = points ? `+${points}` : '';
  ui('toast').classList.add('show'); toastTimer = 1.7;
}
function addScore(points) {
  score += points;
  if (score > best) { best = score; localStorage.setItem('neondrive-best', String(best)); ui('best').textContent = String(best).padStart(6, '0'); }
  ui('score').textContent = String(score).padStart(6, '0');
}
function resetCar() {
  car.position.set(0, 0, 0); car.rotation.set(0, 0, 0); speed = 0; heading = 0; verticalSpeed = 0; airborne = false; driftTimer = 0;
  showToast('VEHICLE RESET', 'BACK ON THE LINE', 0);
}

function updateDrive(dt) {
  const forward = held.has('KeyW') || held.has('ArrowUp') || touch.gas;
  const backward = held.has('KeyS') || held.has('ArrowDown') || touch.brake;
  const left = held.has('KeyA') || held.has('ArrowLeft') || touch.left;
  const right = held.has('KeyD') || held.has('ArrowRight') || touch.right;
  const handbrake = held.has('Space');
  const boosting = held.has('ShiftLeft') || held.has('ShiftRight') || touch.boost;
  const type = carTypes[carIndex];
  const boostOn = boosting && boost > 1 && speed > 4;
  if (forward) speed += type.accel * dt * (airborne ? .28 : 1);
  if (backward) speed -= (speed > 2 ? 40 : 13) * dt;
  if (!forward && !backward) speed *= Math.pow(airborne ? .999 : .985, dt * 60);
  const max = type.max + (boostOn ? 13 : 0);
  speed = THREE.MathUtils.clamp(speed, -11, max);
  if (boostOn) { speed += 13 * dt; boost = Math.max(0, boost - 24 * dt); }
  else boost = Math.min(100, boost + 7 * dt);
  const steer = (left ? 1 : 0) - (right ? 1 : 0);
  const steerPower = (0.42 + Math.min(Math.abs(speed) / 22, 1.2)) * (handbrake ? 1.38 : 1) / type.grip;
  if (Math.abs(speed) > .35) heading += steer * steerPower * dt * Math.sign(speed) * (airborne ? .42 : 1);
  const oldX = car.position.x, oldZ = car.position.z;
  car.position.x += -Math.sin(heading) * speed * dt;
  car.position.z += -Math.cos(heading) * speed * dt;
  // Buildings stop the car naturally and keep the entire city traversable without invisible walls.
  for (const b of colliders) {
    if (Math.abs(car.position.x - b.x) > b.hx + 4 || Math.abs(car.position.z - b.z) > b.hz + 4) continue;
    car.position.x = oldX; car.position.z = oldZ; speed *= -.16;
    if (Math.abs(speed) > 7) showToast('WATCH THE WALL', 'FIND A CLEAR LINE', 0);
    break;
  }
  // Drive over the purpose-built launch ramps to earn air time and style points.
  if (!airborne && Math.abs(speed) > 12) for (const r of ramps) {
    const dx = car.position.x - r.x, dz = car.position.z - r.z;
    const lx = dx * Math.cos(r.rotation) - dz * Math.sin(r.rotation);
    const lz = dx * Math.sin(r.rotation) + dz * Math.cos(r.rotation);
    if (Math.abs(lx) < r.hx && Math.abs(lz) < r.hz) {
      airborne = true; verticalSpeed = Math.max(8.5, Math.abs(speed) * .34); airTime = 0;
      showToast('RAMP LAUNCH', 'AIR TIME · KEEP IT CLEAN', 0); break;
    }
  }
  if (airborne) {
    airTime += dt; verticalSpeed -= 17 * dt; car.position.y += verticalSpeed * dt;
    car.rotation.x = THREE.MathUtils.damp(car.rotation.x, Math.min(.28, verticalSpeed * -.018), 3, dt);
    if (car.position.y <= 0 && verticalSpeed < 0) {
      car.position.y = 0; airborne = false; verticalSpeed = 0; car.rotation.x = 0;
      const points = Math.round(350 + Math.max(0, airTime - .5) * 450 + Math.abs(speed) * 4);
      addScore(points); showToast('CLEAN LANDING', `${airTime.toFixed(1)}s AIR TIME`, points); airTime = 0;
    }
  } else car.position.y = THREE.MathUtils.damp(car.position.y, 0, 8, dt);
  car.rotation.y = heading;
  car.rotation.z = THREE.MathUtils.damp(car.rotation.z, -steer * Math.min(Math.abs(speed) / 75, .12), 5, dt);
  for (const wheel of wheels) wheel.rotation.x -= speed * dt / .68;
  for (let i = 0; i < wheelPivots.length; i++) wheelPivots[i].rotation.y = i < 2 ? -steer * .38 : 0;
  const drifting = handbrake && Math.abs(speed) > 10 && Math.abs(steer) > 0;
  if (drifting) {
    driftTimer += dt; car.rotation.z = THREE.MathUtils.damp(car.rotation.z, -steer * .22, 5, dt);
    if (frame % 12 === 0 && !airborne) addScore(12 + Math.round(Math.abs(speed) * .16));
    if (driftTimer > 1.15 && frame % 28 === 0) showToast('STYLE DRIFT', 'KEEP THE CHAIN ALIVE', Math.round(80 + Math.abs(speed) * 2));
    ui('drive-state').textContent = 'DRIFTING'; ui('drive-state').style.color = '#ffc16d';
  } else {
    if (driftTimer > .75) { const p = Math.round(driftTimer * 75); addScore(p); showToast('DRIFT BANKED', `${driftTimer.toFixed(1)}s · STYLE BONUS`, p); }
    driftTimer = 0; ui('drive-state').textContent = airborne ? 'AIRBORNE' : boostOn ? 'BOOST ACTIVE' : 'CRUISE MODE';
    ui('drive-state').style.color = boostOn ? '#64dcff' : airborne ? '#ffc16d' : '#5bd0a8';
  }
  if (boostOn) car.userData.flame.visible = true; else car.userData.flame.visible = false;
  if (stuntCooldown > 0) stuntCooldown -= dt;
  const kmh = Math.round(Math.abs(speed) * 3.6);
  ui('speed').textContent = String(kmh).padStart(3, '0');
  const rpm = Math.round(850 + Math.min(Math.abs(speed) / type.max, 1) * 6500 + (forward ? 350 : 0));
  ui('rpm-number').textContent = String(rpm).padStart(4, '0');
  ui('rpm-bar').style.width = `${Math.min(100, Math.max(8, rpm / 78))}%`;
  ui('gear').textContent = speed < -1 ? 'R · 1' : `D · ${Math.max(1, Math.min(6, Math.floor(kmh / 42) + 1))}`;
  if (kmh > 0 && frame % 24 === 0 && !drifting) addScore(Math.min(5, Math.ceil(kmh / 70)));
  ui('boost-bar')?.style.setProperty('--boost', `${boost}%`);
  if (Math.abs(car.position.x) > 865 || Math.abs(car.position.z) > 865) resetCar();
}

function updateCamera(dt) {
  const follow = cameraMode === 1 ? 8 : cameraMode === 2 ? 15 : 11.8;
  const height = cameraMode === 1 ? 4.1 : cameraMode === 2 ? 8.5 : 6.3;
  const target = new THREE.Vector3(car.position.x + Math.sin(heading) * follow, car.position.y + height, car.position.z + Math.cos(heading) * follow);
  camera.position.lerp(target, 1 - Math.exp(-4.8 * dt));
  const look = new THREE.Vector3(car.position.x - Math.sin(heading) * 2.5, car.position.y + 1.2, car.position.z - Math.cos(heading) * 2.5);
  camera.lookAt(look);
  const targetFov = 62 + Math.min(Math.abs(speed) / 55, 1) * 5 + (held.has('ShiftLeft') || held.has('ShiftRight') ? 3 : 0);
  camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 2, dt); camera.updateProjectionMatrix();
}

function drawMap() {
  const ctx = mapCtx, w = mapCanvas.width, h = mapCanvas.height;
  ctx.fillStyle = '#24373d'; ctx.fillRect(0, 0, w, h);
  const scale = w / 1800;
  ctx.strokeStyle = '#36484d'; ctx.lineWidth = 2;
  for (let p = -900; p <= 900; p += 180) {
    const px = w / 2 + p * scale;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
    const py = h / 2 + p * scale;
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
  }
  ctx.fillStyle = '#a88a63';
  for (const [x, z, r] of [[90, 90, 11], [-300, -320, 8], [450, 270, 9]]) {
    ctx.beginPath(); ctx.arc(w / 2 + x * scale, h / 2 + z * scale, r, 0, Math.PI * 2); ctx.fill();
  }
  for (const r of ramps) { ctx.fillStyle = '#f4b963'; ctx.fillRect(w / 2 + r.x * scale - 2, h / 2 + r.z * scale - 2, 4, 4); }
  const x = w / 2 + car.position.x * scale, y = h / 2 + car.position.z * scale;
  ctx.save(); ctx.translate(x, y); ctx.rotate(heading); ctx.fillStyle = '#ff6551'; ctx.shadowColor = '#ff5c49'; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 3); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.restore();
}

function updateLocation() {
  const x = car.position.x, z = car.position.z;
  let district = 'DOWNTOWN';
  if (x > 290 && z > 130) district = 'STADIUM DISTRICT';
  else if (x < -190 && z < -200) district = 'OLD TOWN';
  else if (Math.abs(x) > 490 || Math.abs(z) > 490) district = 'EASTSIDE';
  else if (Math.abs(x) < 170 && Math.abs(z) < 170) district = 'CIVIC CENTER';
  ui('district').textContent = district;
  const streets = ['PACIFIC AVENUE', 'GRAND BOULEVARD', 'SUNSET DRIVE', 'HARBOR STREET', 'COLUMBIA WAY'];
  const ix = Math.round((Math.abs(x) + Math.abs(z)) / 90) % streets.length;
  ui('street').textContent = streets[ix];
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), .04); frame++;
  updateDrive(dt); updateCamera(dt);
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) ui('toast').classList.remove('show'); }
  clockTime = (clockTime + dt * .002) % 24;
  const hour = Math.floor(clockTime), minute = Math.floor((clockTime % 1) * 60);
  ui('clock').textContent = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  if (frame % 8 === 0) { drawMap(); updateLocation(); }
  renderer.render(scene, camera);
}

try {
  buildCity(); initUI(); setCar(0); animate();
} catch (err) {
  console.error(err); ui('loading')?.remove(); ui('error').classList.remove('hidden');
}
