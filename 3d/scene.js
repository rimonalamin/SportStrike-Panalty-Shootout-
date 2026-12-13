/* SportStrike 3D renderer (Three.js).
   Only draws: rules, input, HUD and sound stay in ../game.js, so 2D and 3D play identically.
   Game coordinates (1000 x 700, y up) map onto a real-size pitch: goal line at z = 0, spot at z = 11 m. */
import * as THREE from './vendor/three.module.js';
import { makeHuman, applyPose, pose, mix } from './human.js';
import { buildStadium } from './stadium.js';

const UX = 400 / 7.32, UY = 130 / 2.44;                  // game units per metre at the goal
const gx = x => (x - 500) / UX, gy = y => (y - 395) / UY;
const SPOT_Z = 11, BALL_R = 0.13;
const PI = Math.PI, DEG = PI / 180;
const clamp = THREE.MathUtils.clamp;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = THREE.MathUtils.lerp;

const canvas = document.getElementById('game');
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  console.warn('WebGL is not available, using the 2D view.', err);
}

if (renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const HOME = new THREE.Vector3(0, 3.5, 18.5);
  camera.position.copy(HOME);
  camera.lookAt(0, 1.1, 4);
  camera.updateMatrixWorld();

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2c5a30, 1.35));
  const sun = new THREE.DirectionalLight(0xfff4dc, 2.1);     // main floodlight, casts the shadows
  sun.position.set(6, 13, 15); sun.target.position.set(0, 0, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 11, bottom: -11, near: 3, far: 35 });
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .02; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0x9fb8ff, .9);       // cool light from behind the stands
  rim.position.set(-9, 8, -6);
  scene.add(rim);

  const stadium = buildStadium(scene, renderer);

  /* ---------- people ---------- */
  const rimon = makeHuman({ shirt: '#006a4e', trim: '#f42a41', shorts: '#00533d', socks: '#006a4e', name: 'RIMON', number: '10' });
  const keeper = makeHuman({ shirt: '#f7d417', trim: '#141419', shorts: '#17171c', socks: '#f7d417', number: '1', print: '#141419', gloves: '#ff730d', skin: '#d29c78' });
  const referee = makeHuman({ shirt: '#16181f', trim: '#e8ff3a', shorts: '#101116', socks: '#16181f', skin: '#a87050' });
  const rival = makeHuman({ shirt: '#c8102e', trim: '#ffffff', shorts: '#8c0b20', socks: '#c8102e', name: 'PLAYER 2', number: '7', skin: '#d8a178', beard: true });
  scene.add(rimon.root, rival.root, referee.root);
  const keeperPivot = new THREE.Group();                      // rotates about the hips, like the 2D keeper
  keeper.root.position.y = -.95;
  keeperPivot.add(keeper.root);
  scene.add(keeperPivot);

  /* ---------- football: leather panels with seams ---------- */
  const ballGeo = new THREE.SphereGeometry(BALL_R, 72, 48);
  const phi = (1 + Math.sqrt(5)) / 2, ip = 1 / phi;
  const dirs = list => list.map(v => new THREE.Vector3(...v).normalize());
  const pent = dirs([[0,1,phi],[0,-1,phi],[0,1,-phi],[0,-1,-phi],[1,phi,0],[-1,phi,0],[1,-phi,0],[-1,-phi,0],[phi,0,1],[-phi,0,1],[phi,0,-1],[-phi,0,-1]]);
  const hexa = dirs([[1,1,1],[1,1,-1],[1,-1,1],[1,-1,-1],[-1,1,1],[-1,1,-1],[-1,-1,1],[-1,-1,-1],[0,ip,phi],[0,-ip,phi],[0,ip,-phi],[0,-ip,-phi],
                     [ip,phi,0],[-ip,phi,0],[ip,-phi,0],[-ip,-phi,0],[phi,0,ip],[-phi,0,ip],[phi,0,-ip],[-phi,0,-ip]]);
  const pos = ballGeo.attributes.position, colors = [], v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k).normalize();
    let first = 9, second = 9, black = false;
    pent.forEach(p => { const a = v.angleTo(p); if (a < .33) black = true; if (a < first) { second = first; first = a; } else if (a < second) second = a; });
    hexa.forEach(p => { const a = v.angleTo(p); if (a < first) { second = first; first = a; } else if (a < second) second = a; });
    const c = black ? .012 : second - first < .035 ? .12 : .88;
    colors.push(c, c, c);
  }
  ballGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const football = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, emissive: 0x151515 }));
  football.castShadow = true;
  scene.add(football);

  /* ---------- aim indicator ---------- */
  const group = parent => { const g = new THREE.Group(); parent.add(g); return g; };
  const add = (parent, geo, material, x = 0, y = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, 0); m.renderOrder = 5; parent.add(m); return m; };
  const aim = group(scene);
  const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
  const zoneMat = flat(0xffffff, .35), redMat = flat(0xff331a, 1), goldMat = flat(0xffd91a, .35), arrowMat = flat(0xffff33, .95);
  const zones = Array.from({ length: 5 }, () => add(aim, new THREE.RingGeometry(.3, .345, 32), zoneMat));
  const mark = group(aim);
  add(mark, new THREE.CircleGeometry(.4, 32), goldMat);
  add(mark, new THREE.RingGeometry(.38, .45, 32), redMat);
  for (let k = 0; k < 4; k++)
    add(mark, new THREE.PlaneGeometry(.36, .055), redMat, Math.cos(k * PI / 2) * .4, Math.sin(k * PI / 2) * .4).rotation.z = k * PI / 2;
  const dots = Array.from({ length: 12 }, () => add(aim, new THREE.SphereGeometry(.045, 8, 6), arrowMat));

  /* ---------- confetti ---------- */
  const confettiMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(.14, .07), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), 90);
  confettiMesh.frustumCulled = false;
  scene.add(confettiMesh);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  let confettiColoured = '';

  /* ---------- shooter animation ---------- */
  const IDLE = pose({ lean: 6, outR: 14, outL: 14, elbR: 22, elbL: 22, hipR: 2, hipL: 2, kneeR: 7, kneeL: 7, footR: -5, footL: -5 });
  const KICK = [                                             // [kick frame, pose]; the boot meets the ball at 14
    [0, IDLE],
    [5, pose({ lean: 12, hipL: 34, kneeL: 40, hipR: -22, kneeR: 40, armR: 35, armL: -30, elbR: 60, elbL: 50 })],
    [10, pose({ lean: 14, twist: -20, nod: 14, hipL: 20, kneeL: 30, footL: -10, hipR: -38, kneeR: 100, footR: 30, outL: 78, armL: 20, armR: -28, outR: 28, elbR: 30 })],
    [14, pose({ lean: 8, twist: 4, nod: 18, hipL: 6, kneeL: 18, footL: -10, hipR: 24, kneeR: 16, footR: 34, splayR: -4, outL: 70, armL: 25, armR: -22, outR: 34 })],
    [21, pose({ lean: -8, twist: 22, hipL: -6, kneeL: 8, hipR: 82, kneeR: 22, footR: 36, splayR: -10, outL: 45, armL: -20, armR: 45, outR: 30, elbR: 50, lift: .06 })],
    [29, pose({ lean: 10, twist: 8, hipR: 30, kneeR: 34, kneeL: 22, hipL: 8, outL: 30, outR: 24 })],
    [38, IDLE],
  ];
  const CHEER = pose({ lean: -6, nod: -15, outR: 148, outL: 148, elbR: 18, elbL: 18, hipR: 28, kneeR: 60, hipL: -4, kneeL: 14 });
  const DESPAIR = pose({ lean: 9, nod: 26, armR: 148, armL: 148, outR: -8, outL: -8, elbR: 128, elbL: 128, kneeR: 8, kneeL: 8 });
  const shot = pose(), from = new THREE.Vector3(), to = new THREE.Vector3();

  function updateShooter(s) {
    const f = s.kickFrame;
    let x = -.85, z = SPOT_Z + .95, yaw = PI - .48;
    const struck = s.state === 'result' || (s.state === 'shooting' && (f < 0 || f >= 14));
    if (f >= 0 && f < 14) { const t = smooth(f / 14); x = lerp(-.85, -.2, t); z = lerp(SPOT_Z + .95, SPOT_Z + .28, t); yaw = lerp(PI - .48, PI, t); }
    else if (struck) { x = -.2; z = SPOT_Z + .28; yaw = PI; }

    if (f >= 0) {
      let k = 1;
      while (k < KICK.length - 1 && KICK[k][0] < f) k++;
      const [a, pa] = KICK[k - 1], [b, pb] = KICK[k];
      mix(shot, pa, pb, smooth((f - a) / (b - a)));
    } else {
      mix(shot, IDLE, IDLE, 0);
      shot.lean += 1.2 * Math.sin(s.frameCount * .08);        // breathing
    }
    if (s.state === 'result' && f < 0) {
      const t = smooth(s.resultTimer / 22);
      if (s.lastResult === 'goal') {
        const hop = Math.abs(Math.sin(s.resultTimer * .13));
        mix(shot, IDLE, CHEER, t);
        shot.lift = .22 * hop * t;
        yaw = lerp(PI, 0.25, smooth((s.resultTimer - 8) / 45));   // turns to the camera
      } else mix(shot, IDLE, DESPAIR, t);
    }
    const man = s.turn ? rival : rimon;
    rimon.root.visible = man === rimon; rival.root.visible = man === rival;
    man.root.position.set(x, 0, z);
    man.root.rotation.y = yaw;
    applyPose(man, shot);
  }

  /* ---------- goalkeeper: hip path and tilt are the same numbers as the 2D game ---------- */
  const keeperHipX = [405, 500, 595, 410, 590], keeperHipY = [478, 455, 478, 425, 425], keeperAngle = [65, 0, -65, 80, -80];
  const READY = pose({ lean: 22, nod: -20, hipR: 36, hipL: 36, kneeR: 66, kneeL: 66, footR: -30, footL: -30, splayR: 11, splayL: 11,
                       armR: 32, armL: 32, outR: 38, outL: 38, elbR: 48, elbL: 48 });
  const STRETCH = pose({ lean: -4, nod: -6, hipR: 4, hipL: -6, kneeR: 10, kneeL: 12, footR: 28, footL: 28, splayR: 14, splayL: 14,
                         armR: 8, armL: 8, outR: 166, outL: 166, elbR: 8, elbL: 8 });
  const PUMP = pose({ lean: -4, nod: -10, armR: 40, outR: 95, elbR: 112, armL: 12, outL: 24, elbL: 80 });
  const GUTTED = pose({ lean: 14, nod: 28, outR: 38, outL: 38, elbR: 100, elbL: 100, armR: -12, armL: -12, kneeR: 6, kneeL: 6 });
  const dive = pose(), held = pose(), stretch = pose();

  function updateKeeper(s) {
    const e2 = smooth(s.keeperT), d = s.keeperDive;
    const waiting = s.state === 'aiming' || s.state === 'start';
    const bounce = waiting ? Math.sin(s.frameCount * .12) : 0;
    const sway = waiting ? .22 * Math.sin(s.frameCount * .033) : 0;

    mix(stretch, STRETCH, STRETCH, 0);
    if (keeperAngle[d] > 0) { stretch.kneeL = 55; stretch.hipL = 18; }      // trailing leg tucks
    if (keeperAngle[d] < 0) { stretch.kneeR = 55; stretch.hipR = 18; }
    mix(dive, READY, stretch, e2);
    dive.lift = .018 * bounce * (1 - e2);

    let settle = 0;
    if (s.state === 'result' && s.resultTimer > 100) {                      // reaction after getting up
      settle = smooth((s.resultTimer - 100) / 18);
      mix(held, dive, s.lastResult === 'goal' ? GUTTED : PUMP, settle);
    }
    applyPose(keeper, settle ? held : dive);

    const hx = 500 + (keeperHipX[d] - 500) * e2, hy = 441 + (keeperHipY[d] - 441) * e2;
    const stand = lerp(lerp(.9, gy(hy), e2), .98, settle);
    keeperPivot.position.set(gx(hx) + sway * (1 - e2), stand, .25);
    keeperPivot.rotation.z = keeperAngle[d] * e2 * DEG;
  }

  /* ---------- referee ---------- */
  const WATCH = pose({ lean: 3, outR: 11, outL: 11, elbR: 14, elbL: 14 });
  const WHISTLE = pose({ armR: 64, outR: -16, elbR: 118, outL: 11 });
  const SIGNAL = pose({ armR: 82, outR: 24, elbR: 4, outL: 11 });
  const ref = pose();
  let aimSince = 0, lastState = '';
  function updateReferee(s) {
    if (s.state !== lastState) { if (s.state === 'aiming') aimSince = s.frameCount; lastState = s.state; }
    const sinceAim = s.frameCount - aimSince;
    if (s.state === 'aiming' && sinceAim < 45) mix(ref, WATCH, WHISTLE, Math.sin(PI * sinceAim / 45) ** .4);
    else if (s.state === 'result' && s.lastResult === 'goal') mix(ref, WATCH, SIGNAL, smooth((s.resultTimer - 25) / 20));
    else mix(ref, WATCH, WATCH, 0);
    applyPose(referee, ref);
  }

  /* ---------- ball and net ---------- */
  function updateBall(s) {
    let x = 0, y = BALL_R, z = SPOT_Z, net = 0, nx = 0, ny = 1;
    if (s.state === 'shooting' && s.ballLaunched) {
      const t = s.ballT;
      x = gx(s.ballTX) * t;
      y = BALL_R + (gy(s.ballTY) - BALL_R) * t + 35 / UY * Math.sin(PI * t);
      z = SPOT_Z * (1 - t);
    } else if ((s.state === 'result' || s.state === 'gameover') && s.lastResult) {
      const n = s.resultTimer;
      x = gx(s.ballX); y = Math.max(BALL_R, gy(s.ballY));
      if (s.lastResult === 'goal') {
        const arrive = gy(s.ballTY);
        const back = 2 - .6 * clamp(arrive / 2.44, 0, 1) - BALL_R;           // where the net is
        const hitAt = back / .14, m = n - hitAt;
        z = -Math.min(back, n * .14);
        y = Math.max(BALL_R, arrive - .0022 * Math.max(0, m) ** 2);
        if (m > 0) { z += .35 * smooth(m / 30); net = .5 * Math.exp(-m / 16) * Math.cos(m * .4); }
        x = clamp(x, -3.4, 3.4); nx = x; ny = arrive;
      } else if (s.lastResult === 'save') {
        z = .4 + n * .045;
      } else {
        z = -n * .12;
      }
    }
    football.position.set(x, y, z);
    football.rotation.set(-s.ballRot * DEG, 0, s.ballRot * DEG * .35);
    stadium.bulge(nx, ny, net);
  }

  function updateAim(s) {
    aim.visible = s.state === 'aiming';
    if (!aim.visible) return;
    for (let k = 0; k < 5; k++) zones[k].position.set(gx(s.targetX[k]), gy(s.targetY[k]), .5);
    const t = s.selectedTarget;
    to.set(gx(s.targetX[t]), gy(s.targetY[t]), .52);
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
      s.confetti.forEach((c, k) => confettiMesh.setColorAt(k, col.setStyle(c.color).offsetHSL(0, .45, 0)));
      confettiMesh.instanceColor.needsUpdate = true;
    }
    s.confetti.forEach((c, k) => {
      p3.set((c.x - 500) / 75, c.y / 95, 1 + (k % 11) * .8);
      q.setFromEuler(e.set(c.rot * DEG, c.rot * DEG * .7, c.rot * DEG));
      confettiMesh.setMatrixAt(k, m4.compose(p3, q, one));
    });
    confettiMesh.instanceMatrix.needsUpdate = true;
  }

  /* ---------- ball trail and turf kicked up by the boot ---------- */
  const trail = Array.from({ length: 9 }, (_, k) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * (.8 - k * .07), 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .26 - k * .027, depthWrite: false }));
    m.visible = false; scene.add(m); return m;
  });
  const path = [];
  const turf = Array.from({ length: 16 }, (_, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(.05, .05), new THREE.MeshBasicMaterial({ color: k % 3 ? 0x5cc24a : 0x7a5a33, side: THREE.DoubleSide }));
    m.visible = false; scene.add(m); return m;
  });
  let sprayFrom = -1, pathFrame = -1;
  function updateEffects(s) {
    const flying = s.state === 'shooting' && s.ballLaunched;
    if (!flying) path.length = 0;
    else if (s.frameCount !== pathFrame) {
      if (!path.length) sprayFrom = s.frameCount;
      path.unshift(football.position.clone()); path.length = Math.min(path.length, trail.length + 1);
      pathFrame = s.frameCount;
    }
    trail.forEach((m, k) => { m.visible = k + 1 < path.length; if (m.visible) m.position.copy(path[k + 1]); });
    const age = sprayFrom < 0 ? 99 : s.frameCount - sprayFrom;
    turf.forEach((m, k) => {
      m.visible = age < 28 && s.state !== 'aiming';
      if (!m.visible) return;
      const a = k * 2.4, v = .012 + (k % 5) * .004;
      m.position.set(Math.cos(a) * v * age, Math.max(.01, (.045 + (k % 4) * .012) * age - .0034 * age * age), SPOT_Z + Math.sin(a) * v * age * .6 - age * .012);
      m.rotation.set(age * .3 + k, age * .2, k);
    });
  }

  /* ---------- close-up of the scorer ---------- */
  const closeCam = new THREE.PerspectiveCamera(40, 1, .3, 160);
  function liveCamera(s) {
    if (s.state !== 'result' || s.lastResult !== 'goal' || s.resultTimer < 62) return camera;
    const t = (s.resultTimer - 62) / 73, swing = lerp(.7, -.15, smooth(t)), far = wide ? 4.6 : 5.6;
    closeCam.aspect = width / height;
    closeCam.fov = wide ? 36 : 46;
    closeCam.updateProjectionMatrix();
    closeCam.position.set(-.2 + Math.sin(swing) * far, 1.35 + .25 * t, SPOT_Z + .28 + Math.cos(swing) * far);
    closeCam.lookAt(-.2, wide ? 1.3 : 1.45, SPOT_Z + .28);
    return closeCam;
  }

  /* ---------- camera: fits any screen, then pushes in towards the goal while the ball flies ---------- */
  const framing = [[-4, 0, 0], [4, 0, 0], [-4, 2.75, 0], [4, 2.75, 0], [-1.25, 0, 12.1], [-1.25, 1.85, 11.9], [.3, 0, 11]]
    .map(a => new THREE.Vector3(...a).applyMatrix4(camera.matrixWorldInverse))
    .map(a => [a.x / -a.z, a.y / -a.z]);
  const halfU = Math.max(...framing.map(a => Math.abs(a[0])));
  const minV = Math.min(...framing.map(a => a[1])), maxV = Math.max(...framing.map(a => a[1]));
  let width = 1, height = 1, wide = false, push = 0, follow = 0, camFrame = 0;

  function resize(w, h, hudH, botH) {
    width = w; height = h; wide = w > h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const space = Math.max(60, h - hudH - botH - 8);
    const f = Math.min(w * .48 / halfU, space / (maxV - minV));   // pixels per unit of view slope
    const cx = w / 2, cy = hudH + space / 2 + (maxV + minV) / 2 * f;
    const near = .5;
    camera.projectionMatrix.makePerspective(-cx / f * near, (w - cx) / f * near, cy / f * near, (cy - h) / f * near, near, 160);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // keep the floodlight towers inside narrow screens
    const edge = Math.min(9, (w / 2) / f * 25.5 - 1);
    stadium.towers[0].position.x = -edge; stadium.towers[1].position.x = edge;
    referee.root.position.set(-Math.min(5.4, (w / 2) / f * 15 - .5), 0, 3);
    referee.root.rotation.y = .6;
    referee.root.visible = wide;               // no room beside the goal in portrait
    const keep = camera.position.clone();
    camera.position.copy(HOME); camera.updateMatrixWorld();
    const a = new THREE.Vector3(0, 1, 0).project(camera), b = new THREE.Vector3(1, 1, 0).project(camera);
    camera.position.copy(keep);
    return (b.x - a.x) * w / 2 / UX;                       // screen pixels per game unit at the goal
  }

  function updateCamera(s) {
    const steps = clamp(s.frameCount - camFrame, 0, 10);
    camFrame = s.frameCount;
    const flying = s.state === 'shooting' && s.ballLaunched || s.state === 'result' && s.resultTimer < 80;
    const ease = 1 - Math.pow(.94, steps);
    push += ((flying ? 1 : 0) - push) * ease;
    follow += ((flying ? gx(s.ballTX) * .22 : 0) - follow) * ease;
    camera.position.set(HOME.x + follow, HOME.y - (wide ? .1 : .25) * push, HOME.z - (wide ? .9 : 1.5) * push);
    camera.updateMatrixWorld();
  }

  const ray = new THREE.Raycaster(), goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3(), ndc = new THREE.Vector2();
  function pick(px, py) {                                  // finger position -> game coordinates on the goal plane
    ray.setFromCamera(ndc.set(px / width * 2 - 1, 1 - py / height * 2), camera);
    if (!ray.ray.intersectPlane(goalPlane, hit)) return { x: -1e4, y: -1e4 };
    return { x: hit.x * UX + 500, y: hit.y * UY + 395 };
  }

  const touch = document.getElementById('touch');
  function render(s) {
    updateCamera(s);
    updateShooter(s); updateKeeper(s); updateReferee(s); updateBall(s); updateAim(s); updateConfetti(s); updateEffects(s);
    stadium.update(s.frameCount, s.state === 'result' && s.lastResult === 'goal' ? s.resultTimer : -1);
    touch.hidden = s.drag.id === null;
    if (!touch.hidden) { touch.style.left = s.drag.x + 'px'; touch.style.top = s.drag.y + 'px'; }
    renderer.render(scene, liveCamera(s));
  }

  window.SportStrikeRenderer = { resize, render, pick, info: renderer.info };
}
