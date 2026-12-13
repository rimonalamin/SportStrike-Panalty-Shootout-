/* Night stadium: turf, three roofed stands with a reacting crowd, LED boards,
   floodlights, and a goal whose net ripples when the ball hits it. */
import * as THREE from './vendor/three.module.js';

const PI = Math.PI, SPOT_Z = 11;
const fr = Math.fround;
const hash2 = (a, b) => { const v = fr(fr(Math.sin(fr(fr(a * fr(12.9898)) + fr(b * fr(78.233))))) * fr(43758.5453)); return v - Math.floor(v); };

export function buildStadium(scene, renderer) {
  const mats = new Map();
  const mat = c => mats.get(c) || mats.set(c, new THREE.MeshLambertMaterial({ color: c })).get(c);
  function add(parent, geo, material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, material && material.isMaterial ? material : mat(material));
    m.position.set(x, y, z); parent.add(m); return m;
  }
  const box = (p, w, h, d, c, x, y, z) => add(p, new THREE.BoxGeometry(w, h, d), c, x, y, z);
  function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  scene.background = canvasTexture(8, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#04061a'); g.addColorStop(1, '#1b2350');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });

  /* ---------- turf ---------- */
  const PW = 60, Z0 = -8, Z1 = 28;
  const pitchTex = canvasTexture(2048, 2048, (c, w, h) => {
    const X = x => (x + PW / 2) / PW * w, Z = z => (z - Z0) / (Z1 - Z0) * h;
    for (let z = Z0, i = 0; z < Z1; z += 2.75, i++)
      for (let x = -PW / 2, j = 0; x < PW / 2; x += 6, j++) {                 // mown in a check pattern
        c.fillStyle = i % 2 ? (j % 2 ? '#2e9a36' : '#2a9132') : (j % 2 ? '#227f2a' : '#1f7727');
        c.fillRect(X(x), Z(z), X(x + 6) - X(x) + 1, Z(z + 2.75) - Z(z) + 1);
      }
    for (let n = 0; n < 60000; n++) {
      c.fillStyle = n % 2 ? 'rgba(150,230,120,.16)' : 'rgba(0,40,5,.2)';
      c.fillRect(Math.random() * w, Math.random() * h, 1.5, 4);
    }
    c.strokeStyle = 'rgba(255,255,255,.93)'; c.fillStyle = '#fff'; c.lineWidth = 6;
    const line = (...p) => { c.beginPath(); c.moveTo(X(p[0]), Z(p[1])); for (let i = 2; i < p.length; i += 2) c.lineTo(X(p[i]), Z(p[i + 1])); c.stroke(); };
    line(-29, 0, 29, 0);
    line(-9.16, 0, -9.16, 5.5, 9.16, 5.5, 9.16, 0);
    line(-20.16, 0, -20.16, 16.5, 20.16, 16.5, 20.16, 0);
    c.beginPath();
    const a = Math.asin(5.5 / 9.15);
    for (let t = a; t <= PI - a + .001; t += .04) c.lineTo(X(9.15 * Math.cos(t)), Z(SPOT_Z + 9.15 * Math.sin(t)));
    c.stroke();
    c.beginPath(); c.ellipse(X(0), Z(SPOT_Z), .12 / PW * w, .12 / (Z1 - Z0) * h, 0, 0, 2 * PI); c.fill();
    c.fillStyle = 'rgba(96,76,40,.16)';                                       // worn goalmouth
    c.beginPath(); c.ellipse(X(0), Z(.9), 2.6 / PW * w, .8 / (Z1 - Z0) * h, 0, 0, 2 * PI); c.fill();
  });
  const pitch = add(scene, new THREE.PlaneGeometry(PW, Z1 - Z0), new THREE.MeshStandardMaterial({ map: pitchTex, roughness: .95 }), 0, 0, (Z0 + Z1) / 2);
  pitch.rotation.x = -PI / 2;
  pitch.receiveShadow = true;

  /* ---------- stands: one behind the goal, one on each side ---------- */
  const seatPal = [0xcc1f1f, 0x1f4dcc, 0xf2bf1a, 0xe6e6eb];
  const shirtPal = [0xf42a41, 0x006a4e, 0x1a4de6, 0xffd91a, 0xffffff, 0x006a4e, 0xe66600, 0xf42a41];
  const skinPal = [0xd9a57c, 0xb57b55, 0x80553a];
  const STANDS = [{ x: 0, z: -9, turn: 0, cols: 84 }, { x: -23, z: 3, turn: PI / 2.3, cols: 40 }, { x: 23, z: 3, turn: -PI / 2.3, cols: 40 }];
  const ROWS = 24, W = .56;
  const total = STANDS.reduce((n, s) => n + s.cols * ROWS, 0);
  const part = geo => { const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), total); m.frustumCulled = false; scene.add(m); return m; };
  const seats = part(new THREE.BoxGeometry(1, 1, 1));
  const bodies = part(new THREE.CylinderGeometry(.42, .5, 1, 7));
  const heads = part(new THREE.IcosahedronGeometry(.55, 0));
  const arms = part(new THREE.BoxGeometry(1, 1, 1));
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s3 = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const mesh of [seats, bodies, heads, arms]) for (let k = 0; k < total; k++) mesh.setMatrixAt(k, zero);
  const fans = [];
  let i = 0;
  STANDS.forEach((st, n) => {
    const g = new THREE.Group(); g.position.set(st.x, 0, st.z); g.rotation.y = st.turn; scene.add(g);
    g.updateMatrixWorld();
    const width = st.cols * W + 1;
    for (let r = 0; r < ROWS; r++) {
      const y = 1.1 + r * .46, z = -r * .66, fade = 1 - .5 * r / ROWS;
      box(g, width, .46, .66, new THREE.Color().setRGB(.028 + .001 * r, .03 + .001 * r, .045 + .001 * r), 0, y - .23, z);
      for (let c = 0; c < st.cols; c++, i++) {
        if (c % 16 === 0) continue;                                            // stair aisles
        const x = (c - st.cols / 2) * W;
        v.set(x, y + .09, z).applyMatrix4(g.matrixWorld); q.setFromRotationMatrix(g.matrixWorld);
        seats.setMatrixAt(i, m4.compose(v, q, s3.set(.44, .18, .24)));
        seats.setColorAt(i, col.set(seatPal[(Math.floor(c / 14) + Math.floor(r / 4) + n) % 4]).multiplyScalar(fade * .5));
        if (hash2(c + n * 97, r) <= .12) continue;
        v.set(x, y + .42, z + .08).applyMatrix4(g.matrixWorld);
        fans.push({ i, x: v.x, y: v.y, z: v.z, turn: st.turn, phase: hash2(c, r + n) * 6.3, up: hash2(c + 7, r + n * 3) > .45 });
        bodies.setColorAt(i, col.set(shirtPal[Math.floor(hash2(c + 100, r) * 8) % 8]).multiplyScalar(fade * .8));
        arms.setColorAt(i, col);
        heads.setColorAt(i, col.set(skinPal[Math.floor(hash2(c, r + 200) * 3) % 3]).multiplyScalar(fade));
      }
    }
    const top = 1.1 + ROWS * .46, depth = ROWS * .66;
    box(g, width, top + 3, .5, 0x10131f, 0, (top + 3) / 2, -depth - .4);        // back wall
    box(g, width, .25, 7, 0x20263a, 0, top + 3, -depth + 2.6);                  // roof
    box(g, width, .12, .2, new THREE.MeshBasicMaterial({ color: 0xfff6d0 }), 0, top + 2.82, -depth + 6);
    for (let x = -width / 2 + 2; x < width / 2; x += 6) box(g, .16, .16, 7, 0x3a4260, x, top + 3.2, -depth + 2.6);
    box(g, width, .09, .09, 0x9aa4c0, 0, 1.45, .55);                            // front rail
    box(g, width, 1.1, .2, 0x0d0f18, 0, .55, .5);
  });

  function placeFans(t, joy) {                  // joy: 0 sitting, 1 jumping with arms up
    for (const f of fans) {
      const jump = joy * Math.max(0, Math.sin(t * .28 + f.phase)) * .28;
      q.setFromAxisAngle(v.set(0, 1, 0), f.turn);
      v.set(f.x, f.y + jump, f.z);
      bodies.setMatrixAt(f.i, m4.compose(v, q, s3.set(.34, .46 + joy * .1, .22)));
      v.y += .36 + joy * .04;
      heads.setMatrixAt(f.i, m4.compose(v, q, s3.set(.21, .23, .2)));
      if (joy > 0 && f.up) {
        v.y += .1;
        arms.setMatrixAt(f.i, m4.compose(v, q, s3.set(.46, .07, .07)));
      } else arms.setMatrixAt(f.i, zero);
    }
    for (const mesh of [bodies, heads, arms]) mesh.instanceMatrix.needsUpdate = true;
  }
  placeFans(0, 0);

  /* ---------- camera flashes in the crowd ---------- */
  const glowTex = canvasTexture(64, 64, (c, w) => {
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,235,1)'); g.addColorStop(.3, 'rgba(255,255,220,.35)'); g.addColorStop(1, 'rgba(255,255,220,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, w);
  });
  const glow = (x, y, z, size, opacity = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.set(x, y, z); s.scale.set(size, size, 1); scene.add(s); return s;
  };
  const flashes = Array.from({ length: 10 }, () => glow(0, -50, 0, 1.2, 0));   // parked until first used

  /* ---------- scrolling LED boards with the original slogans ---------- */
  const ADS = ['OPENGL', 'FREEGLUT', 'C++', 'CG LAB', 'GOAL!', 'SPORT', 'OPENGL', 'GLUT', 'C++', 'CG LAB'];
  const adCol = ['#1a4dbf', '#cc1f1f', '#f2990d', '#1a8c4d', '#73269f'];
  const adTex = canvasTexture(2560, 72, (c, w, h) => {
    ADS.forEach((ad, n) => {
      c.fillStyle = adCol[n % 5]; c.fillRect(n * 256 + 3, 0, 250, h);
      c.fillStyle = '#fff'; c.font = 'bold 42px Helvetica, Arial, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ad, n * 256 + 128, h / 2 + 3);
    });
  });
  adTex.wrapS = THREE.RepeatWrapping;
  adTex.repeat.x = 52 / 27;
  add(scene, new THREE.PlaneGeometry(52, .82), new THREE.MeshBasicMaterial({ map: adTex }), 0, .45, -5.2);
  box(scene, 52.2, .1, .3, 0x08080c, 0, .9, -5.3);

  /* ---------- floodlight towers ---------- */
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffe6 });
  const towers = [-1, 1].map(side => {
    const g = new THREE.Group(); g.position.set(side * 9, 0, -7.5); scene.add(g);
    add(g, new THREE.CylinderGeometry(.09, .14, 7, 10), 0x595f70, 0, 3.5, 0);
    box(g, 1.7, 1.1, .2, 0x20222b, 0, 7.4, 0);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) add(g, new THREE.CircleGeometry(.14, 12), lamp, -.57 + .38 * c, 7.06 + .34 * r, .12);
    const halo = glow(0, 7.4, .4, 5.5, .55); g.add(halo);
    const beam = add(g, new THREE.ConeGeometry(3.6, 12, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: .035, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    beam.geometry.translate(0, -6, 0); beam.position.set(0, 7.3, .2); beam.rotation.set(-.85, 0, side * .5);
    return g;
  });

  /* ---------- goal and net ---------- */
  const HW = 3.66, H = 2.44, D = 2, TD = 1.4;
  const paint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .35 });
  const bar = (a, b, r) => {
    const from = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(from);
    const m = add(scene, new THREE.CylinderGeometry(r, r, dir.length(), 14), paint);
    m.position.copy(from).addScaledVector(dir, .5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true;
  };
  for (const s of [-1, 1]) {
    bar([s * HW, 0, 0], [s * HW, H, 0], .065);
    bar([s * HW, H, 0], [s * HW, H, -TD], .028);
    bar([s * HW, H, -TD], [s * HW, 0, -D], .028);
    bar([s * HW, .03, 0], [s * HW, .03, -D], .025);
  }
  bar([-HW, H, 0], [HW, H, 0], .065);
  bar([-HW, H, -TD], [HW, H, -TD], .028);
  bar([-HW, .03, -D], [HW, .03, -D], .025);

  const pts = [];
  function sheet(nu, nv, at) {                  // a grid of short segments, so it can bend
    for (let a = 0; a <= nu; a++) for (let b = 0; b < nv; b++) pts.push(...at(a / nu, b / nv), ...at(a / nu, (b + 1) / nv));
    for (let b = 0; b <= nv; b++) for (let a = 0; a < nu; a++) pts.push(...at(a / nu, b / nv), ...at((a + 1) / nu, b / nv));
  }
  sheet(44, 16, (u, w) => [-HW + 2 * HW * u, H * w, -D + (D - TD) * w]);                  // back
  sheet(44, 8, (u, w) => [-HW + 2 * HW * u, H, -TD * w]);                                 // roof
  for (const s of [-1, 1]) sheet(12, 16, (u, w) => [s * HW, H * w, -u * (D - (D - TD) * w)]);
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts.slice(), 3));
  const netLines = new THREE.LineSegments(netGeo, new THREE.LineBasicMaterial({ color: 0xeef2ff, transparent: true, opacity: .42 }));
  netLines.frustumCulled = false;
  scene.add(netLines);

  let bulging = false;
  function bulge(x, y, amount) {                // push the back of the net out around (x, y)
    if (!amount && !bulging) return;
    bulging = amount !== 0;
    const a = netGeo.attributes.position.array;
    for (let k = 0; k < a.length; k += 3) {
      const depth = Math.min(1, Math.max(0, -pts[k + 2] / D));
      const d2 = (pts[k] - x) ** 2 + (pts[k + 1] - y) ** 2;
      a[k + 2] = pts[k + 2] - amount * depth * Math.exp(-d2 / .55);
    }
    netGeo.attributes.position.needsUpdate = true;
  }

  let joyWas = 0;
  function update(t, goalTime) {                // goalTime: frames since a goal, or -1
    const joy = goalTime >= 0 ? Math.min(1, goalTime / 10) : 0;
    if (joy > 0 || joyWas > 0) placeFans(t, joy);
    joyWas = joy;
    adTex.offset.x = (t * .0012) % 1;
    flashes.forEach((f, k) => {
      const cycle = (t + k * 13) % (goalTime >= 0 ? 24 : 130);
      if (cycle === 0) {
        const fan = fans[Math.floor(Math.random() * fans.length)];
        f.position.set(fan.x, fan.y + .3, fan.z + .2);
      }
      f.material.opacity = cycle < 6 ? 1 - cycle / 6 : 0;
    });
  }

  return { update, bulge, towers };
}
