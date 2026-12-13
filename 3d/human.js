/* Jointed footballer built in code: no model files to download.
   Units are metres. The figure faces +z and stands on y = 0, about 1.8 m tall.
   Side s is the sign of x: s = -1 is the figure's RIGHT side, s = +1 its left. */
import * as THREE from './vendor/three.module.js';

const PI = Math.PI, DEG = PI / 180;

/* smooth body part: elliptical rings [y, radiusX, radiusZ, shiftZ], listed bottom to top */
export function loft(rings, material, seg = 22) {
  const pos = [], uv = [], idx = [], n = rings.length, w = seg + 1;
  const y0 = rings[0][0], y1 = rings[n - 1][0];
  for (const [y, rx, rz, dz = 0] of rings)
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * 2 * PI;                          // a = PI is the middle of the back
      pos.push(rx * Math.sin(a), y, rz * Math.cos(a) + dz);
      uv.push(i / seg, (y - y0) / (y1 - y0));
    }
  for (let r = 0; r < n - 1; r++)
    for (let i = 0; i < seg; i++) {
      const a = r * w + i, b = a + 1, c = a + w, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  for (const [r, up] of [[0, false], [n - 1, true]]) {     // end caps
    const centre = pos.length / 3;
    pos.push(0, rings[r][0], rings[r][3] || 0); uv.push(.02, up ? .98 : .02);
    for (let i = 0; i < seg; i++) {
      const a = r * w + i;
      if (up) idx.push(a, a + 1, centre); else idx.push(a + 1, a, centre);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nm = g.attributes.normal, v = new THREE.Vector3();  // hide the seam
  for (let r = 0; r < n; r++) {
    const a = r * w, b = a + seg;
    v.set(nm.getX(a) + nm.getX(b), nm.getY(a) + nm.getY(b), nm.getZ(a) + nm.getZ(b)).normalize();
    nm.setXYZ(a, v.x, v.y, v.z); nm.setXYZ(b, v.x, v.y, v.z);
  }
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  return m;
}

const cache = new Map();
export function cloth(color, roughness = .82) {
  const key = color + '|' + roughness;
  if (!cache.has(key)) cache.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 }));
  return cache.get(key);
}

function shirtTexture(kit) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = kit.shirt; x.fillRect(0, 0, 1024, 512);
  x.globalAlpha = .1; x.fillStyle = '#000';
  for (let u = 0; u < 1024; u += 48) x.fillRect(u, 0, 20, 512);           // woven stripes
  x.globalAlpha = 1; x.fillStyle = kit.trim;
  for (const u of [256, 768]) x.fillRect(u - 14, 130, 28, 382);           // side panels
  x.fillRect(0, 490, 1024, 22);                                           // hem
  x.textAlign = 'center'; x.fillStyle = kit.print || '#fff';
  if (kit.name) {                                                         // back of the shirt
    x.font = 'bold 62px Helvetica, Arial, sans-serif'; x.fillText(kit.name, 512, 150, 280);
  }
  if (kit.number) {
    x.font = 'bold 200px Helvetica, Arial, sans-serif'; x.fillText(kit.number, 512, 350, 260);
    x.font = 'bold 62px Helvetica, Arial, sans-serif';                    // front (wraps at the seam)
    x.fillText(kit.number, 0, 215); x.fillText(kit.number, 1024, 215);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function makeHuman(kit) {
  const skin = cloth(kit.skin || '#c68a62', .62), hair = cloth(kit.hair || '#17100c', .9);
  const shirt = new THREE.MeshStandardMaterial({ map: shirtTexture(kit), roughness: .8 });
  const sleeve = cloth(kit.shirt), trim = cloth(kit.trim), shorts = cloth(kit.shorts), socks = cloth(kit.socks);
  const boot = cloth(kit.boot || '#111114', .35), white = cloth('#f4f4f4', .5), dark = cloth('#151010', .4);

  const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const put = (parent, mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); parent.add(mesh); return mesh; };
  const orb = (parent, r, material, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), material);
    m.scale.set(sx, sy, sz); m.castShadow = true;
    return put(parent, m, x, y, z);
  };
  const capsule = (parent, r, len, material, x, y, z) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 2, 6), material);   // small details: no shadow
    return put(parent, m, x, y, z);
  };

  const root = new THREE.Group();                          // position on the pitch, heading
  const hips = group(root, 0, .95, 0);                     // body pivot
  put(hips, loft([[-.11, .118, .085], [-.05, .165, .112], [.04, .158, .108], [.11, .142, .098]], shorts));
  put(hips, loft([[.085, .146, .102], [.12, .148, .104]], trim));

  const spine = group(hips, 0, .08, 0);
  put(spine, loft([[0, .14, .098], [.1, .138, .098], [.22, .162, .114, .006], [.33, .188, .122, .008],
                   [.41, .198, .108], [.46, .165, .09], [.49, .085, .07]], shirt, 32));
  put(spine, loft([[.475, .082, .07], [.505, .062, .058]], trim));

  const neck = group(spine, 0, .49, 0);
  put(neck, loft([[-.02, .056, .058], [.05, .048, .05], [.1, .05, .052]], skin));
  const head = group(neck, 0, .17, .008);
  put(head, loft([[-.11, .03, .032, .04], [-.085, .062, .07, .018], [-.045, .085, .092, .008], [.01, .097, .104],
                  [.065, .092, .103, -.004], [.105, .064, .072, -.006], [.122, .02, .024, -.006]], skin, 28));
  for (const s of [-1, 1]) {
    orb(head, .022, skin, s * .097, -.005, -.008, .45, 1.15, .8);          // ears
    orb(head, .014, white, s * .033, .008, .095, 1.25, .75, .5);           // eyes
    orb(head, .0075, dark, s * .033, .007, .103, 1, 1, .6);
    const brow = capsule(head, .0055, .03, hair, s * .035, .034, .1);
    brow.rotation.z = PI / 2 - s * .09;
  }
  const nose = put(head, new THREE.Mesh(new THREE.ConeGeometry(.018, .048, 10), skin), 0, -.02, .106);
  nose.rotation.x = -.22;
  const lip = capsule(head, .0065, .028, cloth('#8a4438', .6), 0, -.056, .092);
  lip.rotation.z = PI / 2;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18, 0, 2 * PI, 0, PI * .47), hair);
  cap.scale.set(.108, .118, .12); cap.rotation.x = -.42; cap.castShadow = true;
  put(head, cap, 0, .018, -.01);
  orb(head, .085, hair, 0, .005, -.038, 1.12, 1.05, .85);                  // back of the hair
  orb(head, .05, hair, .008, .112, .035, 1.6, .6, 1.1);                    // quiff
  if (kit.beard) orb(head, .06, cloth('#2a1a12', .95), 0, -.075, .038, 1.15, .62, 1.05);

  const legs = [-1, 1].map(s => {
    const hip = group(hips, s * .092, -.03, 0);
    put(hip, loft([[-.43, .052, .056], [-.3, .062, .068], [-.14, .08, .085], [0, .083, .087]], skin));
    put(hip, loft([[-.27, .074, .078], [-.14, .088, .092], [.01, .09, .094]], shorts));
    put(hip, loft([[-.275, .076, .08], [-.255, .078, .082]], trim));
    orb(hip, .085, shorts, 0, 0, 0);
    const knee = group(hip, 0, -.43, 0);
    orb(knee, .052, skin, 0, 0, .004);
    put(knee, loft([[-.43, .034, .038], [-.3, .042, .047], [-.15, .06, .066, -.012], [-.04, .05, .056], [.01, .052, .056]], skin));
    put(knee, loft([[-.43, .039, .043], [-.3, .047, .052], [-.15, .065, .071, -.012], [-.075, .056, .062, -.004]], socks));
    put(knee, loft([[-.115, .063, .069, -.007], [-.088, .06, .066, -.005]], trim));
    const ankle = group(knee, 0, -.44, 0);
    orb(ankle, .043, socks, 0, 0, 0);
    orb(ankle, 1, boot, 0, -.028, .055, .055, .046, .132);
    orb(ankle, 1, trim, 0, -.02, .05, .058, .012, .09);                    // boot stripe
    for (const [sx, sz] of [[-.025, -.02], [.025, -.02], [-.03, .11], [.03, .11]])
      capsule(ankle, .008, .012, white, sx, -.076, sz);                    // studs
    return { hip, knee, ankle };
  });

  const arms = [-1, 1].map(s => {
    const shoulder = group(spine, s * .215, .4, 0);
    orb(shoulder, .066, sleeve, -s * .008, 0, 0);
    put(shoulder, loft([[-.29, .037, .039], [-.15, .048, .05], [0, .056, .058]], skin));
    put(shoulder, loft([[-.165, .053, .055], [-.06, .061, .063], [.01, .063, .065]], sleeve));
    put(shoulder, loft([[-.17, .055, .057], [-.145, .055, .057]], trim));
    const elbow = group(shoulder, 0, -.29, 0);
    const forearm = kit.gloves ? sleeve : skin;
    orb(elbow, .038, forearm, 0, 0, 0);
    put(elbow, loft([[-.26, .025, .027], [-.13, .039, .04], [.01, .038, .039]], forearm));
    const hand = group(elbow, 0, -.27, 0);
    const palm = kit.gloves ? cloth(kit.gloves, .55) : skin, k = kit.gloves ? 1.55 : 1;
    orb(hand, 1, palm, 0, -.035 * k, 0, .024 * k, .048 * k, .04 * k);
    for (let f = 0; f < 4; f++) capsule(hand, .0085 * k, .045 * k, palm, 0, -.098 * k, (f - 1.5) * .019 * k);
    const thumb = capsule(hand, .01 * k, .032 * k, palm, -s * .018 * k, -.052 * k, .038 * k);
    thumb.rotation.x = -.7;
    if (kit.gloves) put(hand, loft([[-.015, .038, .044], [.03, .034, .036]], white));
    return { shoulder, elbow, hand };
  });

  return { root, hips, spine, neck, head, legs, arms };
}

/* ---------- poses: angles in degrees, "forward" is positive ----------
   L/R are the figure's own sides. lift raises the hips, lean tips the chest forward. */
export const REST = {
  lift: 0, lean: 2, twist: 0, nod: 0,
  hipR: 0, kneeR: 3, footR: 0, hipL: 0, kneeL: 3, footL: 0, splayR: 3, splayL: 3,
  armR: 4, armL: 4, outR: 9, outL: 9, elbR: 14, elbL: 14,
};
export const pose = over => Object.assign({}, REST, over);
export function mix(out, a, b, t) {
  for (const k in REST) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}
export function applyPose(h, p) {
  h.hips.position.y = .95 + p.lift;
  h.spine.rotation.set(p.lean * DEG, p.twist * DEG, 0);
  h.neck.rotation.x = p.nod * DEG;
  const [legR, legL] = h.legs, [armR, armL] = h.arms;
  legR.hip.rotation.set(-p.hipR * DEG, 0, -p.splayR * DEG); legR.knee.rotation.x = p.kneeR * DEG; legR.ankle.rotation.x = p.footR * DEG;
  legL.hip.rotation.set(-p.hipL * DEG, 0, p.splayL * DEG);  legL.knee.rotation.x = p.kneeL * DEG; legL.ankle.rotation.x = p.footL * DEG;
  armR.shoulder.rotation.set(-p.armR * DEG, 0, -p.outR * DEG); armR.elbow.rotation.x = -p.elbR * DEG;
  armL.shoulder.rotation.set(-p.armL * DEG, 0, p.outL * DEG);  armL.elbow.rotation.x = -p.elbL * DEG;
}
