/* SportStrike 3D renderer (Three.js).
   Only draws: rules, input, HUD and sound stay in ../game.js, so 2D and 3D play identically.
   Game coordinates (1000 x 700, y up) map onto a real-size pitch: goal line at z = 0, spot at z = 11 m. */
import * as THREE from './vendor/three.module.js';

const UX = 400 / 7.32, UY = 130 / 2.44;                  // game units per metre at the goal
const gx = x => (x - 500) / UX, gy = y => (y - 395) / UY;
const SPOT_Z = 11, BALL_R = 0.14;
const PI = Math.PI, DEG = PI / 180;

const canvas = document.getElementById('game');
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  console.warn('WebGL is not available, using the 2D view.', err);
}

if (renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b1f);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 3.5, 18.5);
  camera.lookAt(0, 1.1, 4);
  camera.updateMatrixWorld();

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2c5a30, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4dc, 1.5);
  sun.position.set(5, 12, 14);
  scene.add(sun);

  /* ---------- helpers ---------- */
  const mats = new Map();
  const mat = c => mats.get(c) || mats.set(c, new THREE.MeshLambertMaterial({ color: c })).get(c);
  function add(parent, geo, material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, typeof material === 'object' ? material : mat(material));
    m.position.set(x, y, z); parent.add(m); return m;
  }
  const box = (p, w, h, d, c, x, y, z) => add(p, new THREE.BoxGeometry(w, h, d), c, x, y, z);
  const ball = (p, r, c, x, y, z) => add(p, new THREE.SphereGeometry(r, 20, 14), c, x, y, z);
  const tube = (p, r1, r2, h, c, x, y, z) => add(p, new THREE.CylinderGeometry(r1, r2, h, 14), c, x, y, z);
  const group = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
  function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  const fr = Math.fround;
  const hash2 = (a, b) => { const v = fr(fr(Math.sin(fr(fr(a * fr(12.9898)) + fr(b * fr(78.233))))) * fr(43758.5453)); return v - Math.floor(v); };

  /* ---------- pitch: stripes and lines painted on one texture ---------- */
  const PW = 70, Z0 = -6, Z1 = 30;                        // metres covered
  const pitchTex = canvasTexture(2048, 1024, (c, w, h) => {
    const X = x => (x + PW / 2) / PW * w, Z = z => (z - Z0) / (Z1 - Z0) * h;
    for (let z = Z0, i = 0; z < Z1; z += 2.75, i++) {
      c.fillStyle = i % 2 ? '#269930' : '#1a8024';
      c.fillRect(0, Z(z), w, Z(z + 2.75) - Z(z) + 1);
    }
    for (let n = 0; n < 14000; n++) {                      // grass blades
      c.fillStyle = n % 2 ? 'rgba(77,204,77,.2)' : 'rgba(13,77,20,.2)';
      c.fillRect(hash2(n, 1) * w, hash2(n, 2) * h, 1.5, 3);
    }
    c.strokeStyle = 'rgba(255,255,255,.95)'; c.fillStyle = '#fff'; c.lineWidth = 4.5;
    const line = (...p) => { c.beginPath(); c.moveTo(X(p[0]), Z(p[1])); for (let i = 2; i < p.length; i += 2) c.lineTo(X(p[i]), Z(p[i + 1])); c.stroke(); };
    line(-34, 0, 34, 0);                                             // goal line
    line(-9.16, 0, -9.16, 5.5, 9.16, 5.5, 9.16, 0);                  // goal area
    line(-20.16, 0, -20.16, 16.5, 20.16, 16.5, 20.16, 0);            // penalty area
    c.beginPath();                                                   // the "D"
    const a = Math.asin(5.5 / 9.15);
    for (let t = a; t <= PI - a + .001; t += .05) c.lineTo(X(9.15 * Math.cos(t)), Z(SPOT_Z + 9.15 * Math.sin(t)));
    c.stroke();
    c.beginPath(); c.ellipse(X(0), Z(SPOT_Z), .13 / PW * w, .13 / (Z1 - Z0) * h, 0, 0, 2 * PI); c.fill();
  });
  const pitch = add(scene, new THREE.PlaneGeometry(PW, Z1 - Z0), new THREE.MeshLambertMaterial({ map: pitchTex }), 0, 0, (Z0 + Z1) / 2);
  pitch.rotation.x = -PI / 2;

  /* ---------- stands and crowd (instanced, so thousands of fans stay cheap) ---------- */
  const seatPal = [0xcc1f1f, 0x1f4dcc, 0xf2bf1a, 0xe6e6eb];
  const shirtPal = [0xe61a1a, 0x1a4de6, 0xffd91a, 0xffffff, 0x1ab34d, 0xe66600];
  const skinPal = [0xf2c79e, 0xcc946b, 0x8c6142];
  const ROWS = 34, COLS = 110, N = ROWS * COLS;
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const crowdPart = () => { const m = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), N); scene.add(m); return m; };
  const seats = crowdPart(), bodies = crowdPart(), heads = crowdPart();
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  function place(mesh, i, x, y, z, sx, sy, sz, color) {
    m4.makeScale(sx, sy, sz).setPosition(x, y, z);
    mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.set(color));
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);     // aisles and empty seats stay invisible
  for (const mesh of [seats, bodies, heads]) for (let k = 0; k < N; k++) mesh.setMatrixAt(k, zero);
  let i = 0;
  for (let r = 0; r < ROWS; r++) {
    const y = 1.0 + r * .56, z = -7 - r * .72, fade = 1 - .55 * Math.max(0, r - 6) / (ROWS - 6);
    box(scene, 66, .56, .72, new THREE.Color(.16 + .004 * r, .17 + .004 * r, .2 + .004 * r).getHex(), 0, y - .28, z);
    for (let c = 0; c < COLS; c++, i++) {
      const x = (c - COLS / 2) * .56 + .28;
      if (c % 22 === 0) continue;                          // aisles
      place(seats, i, x, y + .1, z, .46, .2, .3, col.set(seatPal[(Math.floor(c / 14) + Math.floor(r / 4)) % 4]).multiplyScalar(fade * .8).getHex());
      if (hash2(c, r) <= .2) continue;
      place(bodies, i, x, y + .36, z + .05, .34, .36, .2, col.set(shirtPal[Math.floor(hash2(c + 100, r) * 6) % 6]).multiplyScalar(fade).getHex());
      place(heads, i, x, y + .64, z + .05, .19, .2, .18, col.set(skinPal[Math.floor(hash2(c, r + 200) * 3) % 3]).multiplyScalar(fade).getHex());
    }
  }
  box(scene, 66, 1.0, .3, 0x0d0d12, 0, .5, -6.6);

  /* ---------- advertising boards ---------- */
  const ADS = ['OPENGL', 'FREEGLUT', 'C++', 'CG LAB', 'GOAL!', 'SPORT', 'OPENGL', 'GLUT', 'C++', 'CG LAB'];
  const adCol = ['#1a4dbf', '#cc1f1f', '#f2990d', '#1a8c4d', '#73269f'];
  for (let k = -9; k <= 9; k++) {
    const n = ((k + 14) % 10 + 10) % 10;
    const tex = canvasTexture(256, 72, (c, w, h) => {
      c.fillStyle = adCol[n % 5]; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(0, 0, w, h * .3);
      c.fillStyle = '#fff'; c.font = 'bold 40px Helvetica, Arial, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ADS[n], w / 2, h / 2 + 4);
    });
    add(scene, new THREE.PlaneGeometry(2.6, .8), new THREE.MeshBasicMaterial({ map: tex }), k * 2.75, .55, -5.5);
  }

  /* ---------- floodlights ---------- */
  const glowTex = canvasTexture(128, 128, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,215,.6)'); g.addColorStop(1, 'rgba(255,255,215,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, w);
  });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffd9 });
  const lights = [-1, 1].map(side => {
    const g = group(scene, side * 8, 0, -6);
    tube(g, .1, .12, 6.4, 0x595966, 0, 3.2, 0);
    box(g, 1.5, 1.0, .2, 0x242429, 0, 6.7, 0);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) add(g, new THREE.CircleGeometry(.13, 12), lampMat, -.51 + .34 * c, 6.4 + .3 * r, .12);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.position.set(0, 6.7, .3); glow.scale.set(5, 5, 1); g.add(glow);
    return g;
  });

  /* ---------- goal: posts, crossbar, net ---------- */
  const HW = 3.66, H = 2.44, DEPTH = 2;
  for (const s of [-1, 1]) tube(scene, .07, .07, H, 0xffffff, s * HW, H / 2, 0);
  tube(scene, .07, .07, HW * 2 + .14, 0xffffff, 0, H, 0).rotation.z = PI / 2;
  const net = [], frame = [];
  const seg = (arr, a, b, c, d, e, f) => arr.push(a, b, c, d, e, f);
  const TOPD = 1.4;                                        // roof is shallower than the floor
  for (let k = 0; k <= 30; k++) {
    const x = -HW + k * HW * 2 / 30;
    seg(net, x, 0, -DEPTH, x, H, -TOPD); seg(net, x, H, 0, x, H, -TOPD);
  }
  for (let k = 0; k <= 10; k++) {
    const f = k / 10, y = f * H, z = -DEPTH + f * (DEPTH - TOPD);
    seg(net, -HW, y, z, HW, y, z);
    for (const s of [-1, 1]) seg(net, s * HW, y, 0, s * HW, y, z);
  }
  for (let k = 1; k < 7; k++) {
    const f = k / 7;
    for (const s of [-1, 1]) seg(net, s * HW, 0, -DEPTH * f, s * HW, H, -TOPD * f);
    seg(net, -HW, H, -TOPD * f, HW, H, -TOPD * f);
  }
  for (const s of [-1, 1]) { seg(frame, s * HW, 0, -DEPTH, s * HW, H, -TOPD); seg(frame, s * HW, H, 0, s * HW, H, -TOPD); seg(frame, s * HW, .02, 0, s * HW, .02, -DEPTH); }
  seg(frame, -HW, H, -TOPD, HW, H, -TOPD); seg(frame, -HW, .02, -DEPTH, HW, .02, -DEPTH);
  for (const [pts, color, opacity] of [[net, 0xebf0ff, .38], [frame, 0xd9d9e0, .9]]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity })));
  }

  /* ---------- blob shadows ---------- */
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .3, depthWrite: false });
  function shadow(r) {
    const m = add(scene, new THREE.CircleGeometry(r, 24), shadowMat, 0, .012, 0);
    m.rotation.x = -PI / 2; return m;
  }

  /* ---------- goalkeeper: same proportions and pose maths as the 2D keeper ---------- */
  const SKIN = 0xedbd99, YEL = 0xfad91a, DARK = 0x141419;
  const keeper = group(scene), kb = group(keeper);
  kb.scale.setScalar(.85 / UY);
  const kLegs = [], kArms = [];
  for (const s of [-1, 1]) {
    const leg = group(kb, s * 8, -4, 0); kLegs.push(leg);
    tube(leg, 5.5, 5, 26, SKIN, 0, -13, 0);
    tube(leg, 5, 4.5, 18, YEL, 0, -35, 0);
    tube(leg, 5.1, 5.1, 3, DARK, 0, -35.5, 0);
    ball(leg, 1, DARK, 0, -47, 2).scale.set(7, 4.5, 10);
    const arm = group(kb, s * 20, 43, 0); kArms.push(arm);
    tube(arm, 5.5, 4.5, 33, YEL, 0, -13.5, 0);
    tube(arm, 4.8, 4.8, 3, 0xffffff, 0, -30.5, 0);
    ball(arm, 8.5, 0xff730d, 0, -38, 0).scale.z = .7;
    for (const fx of [-5, 0, 5]) ball(arm, 3, 0xff730d, fx, fx ? -44 : -46, 0);
  }
  tube(kb, 17, 18, 30, DARK, 0, -7, 0).scale.z = .65;
  tube(kb, 21, 16, 40, YEL, 0, 26, 0).scale.z = .6;
  tube(kb, 19.2, 18.4, 4, DARK, 0, 28, 0).scale.z = .62;
  tube(kb, 4.5, 4.5, 8, SKIN, 0, 49, 0);
  ball(kb, 11, SKIN, 0, 62, 0);
  add(kb, new THREE.SphereGeometry(11.6, 20, 10, 0, 2 * PI, 0, PI / 2), 0x1f140d, 0, 63, -.6);
  for (const s of [-1, 1]) ball(kb, 1.6, DARK, s * 4, 61, 10.6);
  box(kb, 6, 1.4, 1, DARK, 0, 56, 10.4);
  const keeperShadow = shadow(.55);

  /* ---------- shooter: RIMON, Bangladesh green and red ---------- */
  const GREEN = 0x006a4e, DKGREEN = 0x00533d, RED = 0xf42a41;
  const U = 1.8 / 155;                                     // 155 local units = 1.8 m tall
  const player = group(scene), pb = group(player);
  pb.scale.setScalar(U);
  function makeLeg(x) {
    const leg = group(pb, x, 80, 0);
    tube(leg, 7, 5.5, 32, SKIN, 0, -16, 0);
    tube(leg, 5.6, 4.5, 40, GREEN, 0, -50, 0);
    tube(leg, 5.6, 5.4, 4, RED, 0, -44, 0);
    ball(leg, 1, 0x0d0d0d, 0, -74, -3).scale.set(6.5, 5.5, 11);
    box(leg, 6, 3, 2, 0xff9900, 0, -74, 8);
    return leg;
  }
  const kickLeg = makeLeg(10);
  makeLeg(-10).rotation.x = -2 * DEG;
  tube(pb, 16, 18, 28, DKGREEN, 0, 75, 0).scale.z = .62;
  tube(pb, 23, 17, 40, GREEN, 0, 104, 0).scale.z = .55;
  tube(pb, 17.3, 17.3, 4, RED, 0, 86, 0).scale.z = .57;
  tube(pb, 9, 9, 3, RED, 0, 124, 0).scale.z = .75;
  const shirtTex = canvasTexture(256, 256, (c, w) => {
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.font = 'bold 58px Helvetica, Arial, sans-serif'; c.fillText('RIMON', w / 2, 66, w - 16);
    c.font = 'bold 150px Helvetica, Arial, sans-serif'; c.fillText('10', w / 2, 206);
  });
  add(pb, new THREE.PlaneGeometry(31, 31), new THREE.MeshBasicMaterial({ map: shirtTex, transparent: true }), 0, 104, 13.2);
  tube(pb, 5, 5, 9, SKIN, 0, 128, 0);
  ball(pb, 12.5, SKIN, 0, 142, 0);
  add(pb, new THREE.SphereGeometry(13.1, 24, 16, 0, 2 * PI, 0, PI * .66), 0x26170d, 0, 143, .8).rotation.x = .35;
  for (const s of [-1, 1]) ball(pb, 3, SKIN, s * 13, 140, 0);
  const pArms = [-1, 1].map(s => {
    const arm = group(pb, s * 23, 120, 0);
    tube(arm, 6, 5, 21, GREEN, 0, -8, 0);
    tube(arm, 5.2, 5.2, 3, RED, 0, -17, 0);
    tube(arm, 4.2, 3.6, 19, SKIN, 0, -27, 0);
    ball(arm, 4.5, SKIN, 0, -39, 0);
    return arm;
  });
  const playerShadow = shadow(.42);

  /* ---------- football with black patches ---------- */
  const ballGeo = new THREE.SphereGeometry(BALL_R, 64, 48);
  const phi = (1 + Math.sqrt(5)) / 2;
  const patches = [[0,1,phi],[0,-1,phi],[0,1,-phi],[0,-1,-phi],[1,phi,0],[-1,phi,0],[1,-phi,0],[-1,-phi,0],[phi,0,1],[-phi,0,1],[phi,0,-1],[-phi,0,-1]]
    .map(v => new THREE.Vector3(...v).normalize());
  const pos = ballGeo.attributes.position, colors = [], v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k).normalize();
    const black = patches.some(p => v.angleTo(p) < .34);
    colors.push(...(black ? [.01, .01, .01] : [.9, .9, .9]));
  }
  ballGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const football = add(scene, ballGeo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x222222 }));
  const ballShadow = shadow(.17);

  /* ---------- aim indicator ---------- */
  const aim = group(scene);
  const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, side: THREE.DoubleSide });
  const zoneMat = flat(0xffffff, .35), redMat = flat(0xff331a, 1), goldMat = flat(0xffd91a, .35), arrowMat = flat(0xffff33, .95);
  const zones = Array.from({ length: 5 }, () => add(aim, new THREE.RingGeometry(.3, .345, 32), zoneMat));
  const mark = group(aim);
  add(mark, new THREE.CircleGeometry(.4, 32), goldMat);
  add(mark, new THREE.RingGeometry(.38, .45, 32), redMat);
  for (let k = 0; k < 4; k++) {
    const hair = add(mark, new THREE.PlaneGeometry(.36, .055), redMat, Math.cos(k * PI / 2) * .4, Math.sin(k * PI / 2) * .4, 0);
    hair.rotation.z = k * PI / 2;
  }
  const dots = Array.from({ length: 12 }, () => add(aim, new THREE.SphereGeometry(.045, 8, 6), arrowMat));
  aim.traverse(o => { o.renderOrder = 5; });

  /* ---------- confetti ---------- */
  const confettiMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(.16, .08), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 90);
  confettiMesh.frustumCulled = false;
  scene.add(confettiMesh);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let confettiColoured = '';

  /* ---------- per frame ---------- */
  const keeperHipX = [405, 500, 595, 410, 590], keeperHipY = [478, 455, 478, 425, 425], keeperAngle = [65, 0, -65, 80, -80];
  const smooth = t => t * t * (3 - 2 * t);
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  const touch = document.getElementById('touch');

  function updateKeeper(s) {
    const e2 = smooth(s.keeperT), d = s.keeperDive;
    const hx = 500 + (keeperHipX[d] - 500) * e2, hy = 441 + (keeperHipY[d] - 441) * e2;
    const idle = (s.state === 'aiming' || s.state === 'start') ? 1.5 * Math.sin(s.frameCount * .12) : 0;
    keeper.position.set(gx(hx), gy(hy + idle), .2);
    keeper.rotation.z = keeperAngle[d] * e2 * DEG;
    const armA = (38 + 130 * e2) * DEG, spread = (7 + 12 * e2) * DEG;
    kArms[0].rotation.z = -armA; kArms[1].rotation.z = armA;
    kLegs[0].rotation.z = -spread; kLegs[1].rotation.z = spread;
    keeperShadow.position.set(gx(hx), .012, .2);
  }

  function updatePlayer(s) {
    const f = s.kickFrame;
    let swing = 0, step = 0, k = 0;
    if (f >= 0) {
      if (f < 10) swing = -40 * f / 10;
      else if (f < 14) swing = -40 + 100 * (f - 10) / 4;
      else if (f < 20) swing = 60 + 15 * (f - 14) / 6;
      else swing = 75 * (1 - (f - 20) / 18);
      step = f < 14 ? smooth(f / 14) : f < 20 ? 1 : 1 - smooth((f - 20) / 18);
      k = Math.sin(PI * f / 38);
    }
    const bob = s.state === 'aiming' ? .012 * Math.sin(s.frameCount * .08) : 0;
    player.position.set(-.75 + .5 * step, bob, SPOT_Z + .75 - .2 * step);
    kickLeg.rotation.x = swing * DEG;
    pArms[0].rotation.z = -(12 + 35 * k) * DEG;
    pArms[1].rotation.z = (12 + 35 * k) * DEG;
    playerShadow.position.set(player.position.x, .012, player.position.z);
  }

  function updateBall(s) {
    let x = 0, y = BALL_R, z = SPOT_Z;
    if (s.state === 'shooting' && s.ballLaunched) {
      const t = s.ballT;
      x = gx(s.ballTX) * t;
      y = BALL_R + (gy(s.ballTY) - BALL_R) * t + 35 / UY * Math.sin(PI * t);
      z = SPOT_Z * (1 - t);
    } else if (s.state === 'result' || s.state === 'gameover' && s.lastResult) {
      const n = s.resultTimer;
      x = gx(s.ballX); y = Math.max(BALL_R, gy(s.ballY));
      if (s.lastResult === 'goal') {
        z = -Math.min(1.45, n * .09);
        const arrive = gy(s.ballTY);                       // drops to the turf inside the net
        y = Math.max(BALL_R, arrive - .0022 * n * n);
        x = THREE.MathUtils.clamp(x, -3.4, 3.4);
      } else if (s.lastResult === 'save') {
        z = .35 + n * .045;
      } else {
        z = -n * .12;
      }
    }
    football.position.set(x, y, z);
    football.rotation.set(-s.ballRot * DEG, 0, s.ballRot * DEG * .35);
    ballShadow.position.set(x, .013, z);
    ballShadow.visible = y < 1.5;
  }

  function updateAim(s) {
    aim.visible = s.state === 'aiming';
    if (!aim.visible) return;
    for (let k = 0; k < 5; k++) zones[k].position.set(gx(s.targetX[k]), gy(s.targetY[k]), .3);
    const t = s.selectedTarget;
    to.set(gx(s.targetX[t]), gy(s.targetY[t]), .32);
    mark.position.copy(to);
    mark.scale.setScalar(1 + .15 * Math.sin(s.frameCount * .2));
    from.set(0, BALL_R + .2, SPOT_Z - .3);
    const slide = (s.frameCount % 20) / 20;
    dots.forEach((dot, k) => {
      const u = (k + slide) / 13.5;
      dot.position.lerpVectors(from, to, u);
      dot.position.y += .6 * Math.sin(PI * u);
    });
  }

  function updateConfetti(s) {
    confettiMesh.visible = s.confettiActive;
    if (!s.confettiActive) return;
    const stamp = s.confetti[0].color + s.confetti[1].color;
    if (stamp !== confettiColoured) {
      confettiColoured = stamp;
      s.confetti.forEach((c, k) => confettiMesh.setColorAt(k, col.setStyle(c.color)));
      confettiMesh.instanceColor.needsUpdate = true;
    }
    s.confetti.forEach((c, k) => {
      p3.set((c.x - 500) / 75, c.y / 95, 1 + (k % 11) * .8);
      q.setFromEuler(e.set(c.rot * DEG, c.rot * DEG * .7, c.rot * DEG));
      confettiMesh.setMatrixAt(k, m4.compose(p3, q, one));
    });
    confettiMesh.instanceMatrix.needsUpdate = true;
  }

  /* ---------- camera fit: keeps goal and shooter between the HUD bars on any screen ---------- */
  const framing = [[-4, 0, 0], [4, 0, 0], [-4, 2.75, 0], [4, 2.75, 0], [-1.1, 0, 11.9], [-1.1, 1.85, 11.7], [.3, 0, 11]]
    .map(a => new THREE.Vector3(...a).applyMatrix4(camera.matrixWorldInverse))
    .map(a => [a.x / -a.z, a.y / -a.z]);
  const halfU = Math.max(...framing.map(a => Math.abs(a[0])));
  const minV = Math.min(...framing.map(a => a[1])), maxV = Math.max(...framing.map(a => a[1]));
  let width = 1, height = 1;

  function resize(w, h, hudH, botH) {
    width = w; height = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const space = Math.max(60, h - hudH - botH - 8);
    const f = Math.min(w * .48 / halfU, space / (maxV - minV));   // pixels per unit of view slope
    const cx = w / 2, cy = hudH + space / 2 + (maxV + minV) / 2 * f;
    const near = .5;
    camera.projectionMatrix.makePerspective(-cx / f * near, (w - cx) / f * near, cy / f * near, (cy - h) / f * near, near, 140);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // keep the floodlights inside narrow screens
    const edge = Math.min(8, (w / 2) / f * 24.5 - .9);
    lights[0].position.x = -edge; lights[1].position.x = edge;
    const a = new THREE.Vector3(0, 1, 0).project(camera), b = new THREE.Vector3(1, 1, 0).project(camera);
    return (b.x - a.x) * w / 2 / UX;                       // screen pixels per game unit at the goal
  }

  const ray = new THREE.Raycaster(), goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3(), ndc = new THREE.Vector2();
  function pick(px, py) {                                  // finger position -> game coordinates on the goal plane
    ray.setFromCamera(ndc.set(px / width * 2 - 1, 1 - py / height * 2), camera);
    if (!ray.ray.intersectPlane(goalPlane, hit)) return { x: -1e4, y: -1e4 };
    return { x: hit.x * UX + 500, y: hit.y * UY + 395 };
  }

  function render(s) {
    updateKeeper(s); updatePlayer(s); updateBall(s); updateAim(s); updateConfetti(s);
    touch.hidden = s.drag.id === null;
    if (!touch.hidden) { touch.style.left = s.drag.x + 'px'; touch.style.top = s.drag.y + 'px'; }
    renderer.render(scene, camera);
  }

  window.SportStrikeRenderer = { resize, render, pick };
}
