/* SportStrike - Football Penalty Shootout.
   HTML5 Canvas port of main.cpp (C++ / OpenGL / FreeGLUT).
   All game coordinates match the original: a 1000 x 700 world with y pointing UP. */
(() => {
'use strict';

/* ---------- constants (same values as main.cpp) ---------- */
const MAX_SHOTS = 5, KICK_FRAMES = 38, PI = Math.PI;
const GOAL_L = 300, GOAL_R = 700, GOAL_B = 395, GOAL_T = 525;
const BACK_L = 335, BACK_R = 665, BACK_B = 415, BACK_T = 505;
const PLAYER_X = 440, PLAYER_Y = 25, PLAYER_SCALE = 1.2;
const BALL_START_X = 500, BALL_START_Y = 212, BALL_R = 14;
const CONTACT_THETA = 156, CONTACT_SC = 0.90;
const STEP_MS = 16;                                   // glutTimerFunc(16, ...)

const T_TL = 0, T_TC = 1, T_TR = 2, T_BL = 3, T_BR = 4;
const targetX = [365, 500, 635, 365, 635];
const targetY = [495, 497, 495, 430, 430];
const targetName = ['TOP LEFT', 'TOP CENTER', 'TOP RIGHT', 'BOTTOM LEFT', 'BOTTOM RIGHT'];
const keeperHipX = [405, 500, 595, 410, 590];
const keeperHipY = [478, 455, 478, 425, 425];
const keeperAngle = [65, 0, -65, 80, -80];
const ADS = ['OPENGL', 'FREEGLUT', 'C++', 'CG LAB', 'GOAL!', 'SPORT', 'OPENGL', 'GLUT', 'C++', 'CG LAB'];

const rgb = (r, g, b, a = 1) => `rgba(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0},${a})`;
const seatPal = [[.80,.12,.12], [.12,.30,.80], [.95,.75,.10], [.90,.90,.92]];
const shirtPal = [[.9,.1,.1], [.1,.3,.9], [1,.85,.1], [1,1,1], [.1,.7,.3], [.9,.4,0]].map(c => rgb(...c));
const skinPal = [[.95,.78,.62], [.80,.58,.42], [.55,.38,.26]].map(c => rgb(...c));
const adCol = [[.10,.30,.75], [.80,.12,.12], [.95,.60,.05], [.10,.55,.30], [.45,.15,.65]].map(c => rgb(...c));

/* ---------- game variables ---------- */
let state = 'start';                 // start | aiming | shooting | result | gameover
let lastResult = null;               // goal | save | miss
let selectedTarget = T_TC, keeperDive = T_TC;
let goals = 0, saves = 0, misses = 0, shots = 0;
// free aim: any point inside the goal. selectedTarget is the keeper zone that point falls in
const AIM = { minX: 312, maxX: 688, minY: 403, maxY: 517 };
let aimX = 500, aimY = 470, keeperOffX = 0, keeperOffY = 0, willSave = false;
let ballX = BALL_START_X, ballY = BALL_START_Y, ballScale = 1, ballRot = 0, ballT = 0;
let ballTX = 500, ballTY = 497, ballVX = 0, ballVY = 0, ballLaunched = false;
let keeperT = 0, keeperDiving = false;
let kickFrame = -1, resultTimer = 0, frameCount = 0;

// modes: NORMAL has free aim; HARD adds a power meter and a keeper who learns your habits
let hard = false, twoPlayers = false;
try { hard = localStorage.getItem('sportstrike-hard') === '1'; twoPlayers = localStorage.getItem('sportstrike-two') === '1'; } catch (_) { /* private mode */ }
const NAMES = ['RIMON', 'PLAYER 2'];
const newStats = () => ({ goals: 0, saves: 0, misses: 0, shots: 0, history: [] });
let players = [newStats(), newStats()], turn = 0;
let flight = .022, blasted = false, powerStart = 0, lastPower = 0;

function power() {                                        // swings 0 -> 1 -> 0
  const ph = ((frameCount - powerStart) % 110) / 55;
  return ph <= 1 ? ph : 2 - ph;
}

const confetti = Array.from({ length: 90 }, () => ({ x:0, y:0, vx:0, vy:0, rot:0, vr:0, color:'' }));
let confettiActive = false;

/* ---------- DOM ---------- */
const $ = id => document.getElementById(id);
const app = $('app'), canvas = $('game'), hud = $('hud'), bottomBar = $('bottom');
const renderer3d = window.SportStrikeRenderer || null;   // set by 3d/scene.js
let ctx = renderer3d ? null : canvas.getContext('2d', { alpha: false });
const bg = document.createElement('canvas');          // cached static stadium

/* ---------- sound (synthesised with Web Audio, no audio files) ---------- */
const sound = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ac = null, out = null, noise = null, muted = false;
  try { muted = localStorage.getItem('sportstrike-muted') === '1'; } catch (_) { /* private mode */ }

  function unlock() {                      // iOS only starts audio from a user gesture
    if (!AC) return;
    if (!ac) {
      ac = new AC();
      out = ac.createGain(); out.gain.value = muted ? 0 : .8; out.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state !== 'running') ac.resume();
  }
  function envelope(t, peak, attack, dur) {
    const g = ac.createGain();
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    g.connect(out); return g;
  }
  function tone(type, f1, f2, at, dur, peak, attack = .01) {
    const t = ac.currentTime + at, o = ac.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    o.connect(envelope(t, peak, attack, dur)); o.start(t); o.stop(t + dur + .05);
  }
  function hiss(filter, f1, f2, at, dur, peak, attack) {
    const t = ac.currentTime + at, src = ac.createBufferSource(), bq = ac.createBiquadFilter();
    src.buffer = noise; bq.type = filter; bq.Q.value = .8;
    bq.frequency.setValueAtTime(f1, t); bq.frequency.exponentialRampToValueAtTime(f2, t + dur);
    src.connect(bq); bq.connect(envelope(t, peak, attack, dur)); src.start(t); src.stop(t + dur + .05);
  }
  function blow(at, dur) {                 // referee's whistle: two close tones
    tone('square', 2300, 2300, at, dur, .07, .02); tone('square', 2390, 2390, at, dur, .06, .02);
  }
  const effects = {
    whistle() { blow(0, .45); },
    fulltime() { blow(.1, .25); blow(.45, .25); blow(.8, .8); },
    kick() { tone('sine', 190, 45, 0, .16, .9, .005); hiss('lowpass', 1800, 300, 0, .09, .5, .003); },
    goal() {
      hiss('highpass', 3500, 2000, 0, .25, .25, .01);                  // net
      hiss('bandpass', 700, 1300, 0, 2.4, 1.0, .25);                   // crowd roar
      hiss('bandpass', 1800, 2200, .15, 1.9, .35, .3);
      [523, 659, 784].forEach((f, i) => tone('triangle', f, f, .1 + i * .11, .5, .12));
    },
    save() {
      tone('triangle', 140, 70, 0, .2, .8, .004); hiss('lowpass', 900, 200, 0, .15, .7, .004);
      hiss('bandpass', 800, 450, .08, 1.3, .7, .15);                   // "ohh"
    },
    miss() { hiss('bandpass', 750, 260, 0, 1.3, .8, .2); tone('sawtooth', 260, 110, .05, .7, .07, .05); },
  };
  return {
    unlock,
    play(name) { if (ac && !muted && ac.state === 'running') effects[name](); },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('sportstrike-muted', muted ? '1' : '0'); } catch (_) { /* ignore */ }
      unlock();
      if (out) out.gain.value = muted ? 0 : .8;
    },
  };
})();

/* ---------- drawing helpers ---------- */
function rect(x1, y1, x2, y2, color) {
  ctx.fillStyle = color; ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
}
function poly(color, ...p) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.closePath(); ctx.fill();
}
function ellipse(cx, cy, rx, ry, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * PI); ctx.fill();
}
const circle = (cx, cy, r, color) => ellipse(cx, cy, r, r, color);
function ring(cx, cy, r, color, lw) {
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * PI); ctx.stroke();
}
function line(x1, y1, x2, y2, lw, color) {
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function vGradient(y1, y2, c1, c2) {
  const g = ctx.createLinearGradient(0, y1, 0, y2);
  g.addColorStop(0, c1); g.addColorStop(1, c2); return g;
}
function text(x, y, s, size, color) {           // the world is y-up, so flip locally
  ctx.save(); ctx.translate(x, y); ctx.scale(1, -1);
  ctx.fillStyle = color; ctx.font = `${size}px Helvetica, Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.fillText(s, 0, 0); ctx.restore();
}
const fr = Math.fround;
function hash2(a, b) {
  const v = fr(fr(Math.sin(fr(fr(a * fr(12.9898)) + fr(b * fr(78.233))))) * fr(43758.5453));
  return v - Math.floor(v);
}

/* ---------- camera: fits the pitch into any screen, portrait or landscape ---------- */
const view = { w: 0, h: 0, dpr: 1, s: 1, ox: 0, oy: 0, left: 0, right: 1000, bottom: 0, top: 700 };

function resize() {
  const w = app.clientWidth, h = app.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const hudH = hud.offsetHeight;
  const shortLandscape = w > h && h <= 500;
  const botH = shortLandscape ? parseFloat(getComputedStyle(bottomBar).paddingBottom) : bottomBar.offsetHeight;
  const space = h - hudH - botH;
  const s = Math.max(0.1, Math.min(w / 520, space / (shortLandscape ? 538 : 550)));
  const extra = Math.max(0, space - 545 * s);
  if (renderer3d) {
    view.w = w; view.h = h; view.dpr = dpr;
    view.s = renderer3d.resize(w, h, hudH, botH);
    render();
    return;
  }

  view.w = w; view.h = h; view.dpr = dpr; view.s = s;
  view.ox = w / 2 - 500 * s;
  view.oy = h - botH - extra * 0.45;               // screen y of world y = 0
  view.left = -view.ox / s; view.right = (w - view.ox) / s;
  view.top = view.oy / s;   view.bottom = (view.oy - h) / s;

  canvas.width = bg.width = Math.round(w * dpr);
  canvas.height = bg.height = Math.round(h * dpr);
  buildBackground();
  render();
}

function worldTransform() {
  const k = view.dpr * view.s;
  ctx.setTransform(k, 0, 0, -k, view.ox * view.dpr, view.oy * view.dpr);
}

/* ---------- static stadium (the original display list) ---------- */
function buildBackground() {
  const screen = ctx;
  ctx = bg.getContext('2d', { alpha: false });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  rect(0, 0, bg.width, bg.height, '#000');
  worldTransform();
  drawStadium(); drawField(); drawFloodlights(); drawAdBoardText();
  ctx = screen;
}

function drawStadium() {
  const L = Math.floor(view.left) - 12, R = Math.ceil(view.right) + 12, T = view.top + 14;

  rect(L, 480, R, T, rgb(.02,.03,.10));
  rect(L, 480, R, 700, vGradient(480, 700, rgb(.08,.10,.25), rgb(.02,.03,.10)));

  const rows = Math.max(16, Math.ceil((T - 502) / 12.4));
  const c0 = Math.floor(L / 12), c1 = Math.max(84, Math.ceil(R / 12));
  for (let r = 0; r < rows; r++) {
    const y = 502 + r * 12.4, shade = .16 + .008 * Math.min(r, 16);
    rect(L, y, R, y + 12.6, rgb(shade, shade + .01, shade + .04));
    for (let c = c0; c < c1; c++) {
      const x = c * 12;
      const sec = ((Math.trunc(c / 12) + Math.trunc(r / 4)) % 4 + 4) % 4;
      const dim = (.75 + .25 * hash2(c, r + 50)) * .8, p = seatPal[sec];
      rect(x + 1, y + 1, x + 11, y + 6, rgb(p[0] * dim, p[1] * dim, p[2] * dim));
      if (hash2(c, r) > 0.2) {
        rect(x + 2.5, y + 4, x + 9.5, y + 10, shirtPal[Math.trunc(hash2(c + 100, r) * 6) % 6]);
        rect(x + 4, y + 10, x + 8, y + 13.5, skinPal[Math.trunc(hash2(c, r + 200) * 3) % 3]);
      }
    }
  }
  for (let x = 245 - Math.ceil((245 - L) / 250) * 250; x < R; x += 250) rect(x, 502, x + 10, T, 'rgba(0,0,0,.55)');
  rect(L, 600, R, 603, 'rgba(0,0,0,.5)');
  rect(L, 560, R, 700, vGradient(560, 700, 'rgba(0,0,0,0)', 'rgba(0,0,0,.55)'));
  if (T > 700) rect(L, 700, R, T, 'rgba(0,0,0,.55)');
  rect(L, 502, R, 530, vGradient(502, 530, 'rgba(0,0,0,.35)', 'rgba(0,0,0,0)'));

  rect(L, 478, R, 503, rgb(.05,.05,.07));
  for (let i = Math.floor(L / 100); i * 100 < R; i++) {
    const x = i * 100;
    rect(x + 3, 481, x + 97, 500, adCol[((i % 5) + 5) % 5]);
    rect(x + 3, 494, x + 97, 500, 'rgba(255,255,255,.25)');
  }
}

function drawAdBoardText() {
  for (let i = Math.floor(view.left / 100) - 1; i * 100 < view.right; i++)
    text(i * 100 + 50, 486, ADS[((i % 10) + 10) % 10], 12, '#fff');
}

function drawField() {
  const L = view.left - 4, R = view.right + 4, B = view.bottom - 4;
  let y = 480, h = 16;
  for (let i = 0; y > B; i++) {
    const y2 = y - h;
    rect(L, y2, R, y + .6, i % 2 === 0 ? rgb(.10,.50,.14) : rgb(.15,.60,.19));
    y = y2; h *= 1.17;
  }
  for (let n = 0; n < 500; n++) {
    const gx = hash2(n, 1) * 1000, gy = hash2(n, 2) * 470, len = 3 + (480 - gy) * .012;
    line(gx, gy, gx + 1, gy + len, 1, n % 2 === 0 ? rgb(.30,.80,.30,.35) : rgb(.05,.30,.08,.35));
  }
  const vl = Math.max(0, view.left), vr = Math.min(1000, view.right);
  const vw = Math.min(180, (vr - vl) * .18);
  for (const [edge, inner, outer] of [[vl, vl + vw, view.left], [vr, vr - vw, view.right]]) {
    const g = ctx.createLinearGradient(edge, 0, inner, 0);
    g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    rect(Math.min(edge, inner), B, Math.max(edge, inner), 480, g);
    rect(Math.min(edge, outer), B, Math.max(edge, outer), 480, 'rgba(0,0,0,.35)');
  }

  const white = 'rgba(255,255,255,.95)';
  line(Math.min(20, L), 400, Math.max(980, R), 400, 4, white);
  line(30, 400, -60, 60, 3, white);   line(970, 400, 1060, 60, 3, white);
  line(260, 400, 215, 300, 3, white); line(215, 300, 785, 300, 3, white); line(785, 300, 740, 400, 3, white);
  line(150, 400, 70, 110, 3, white);  line(70, 110, 930, 110, 3, white);  line(930, 110, 850, 400, 3, white);
  ctx.beginPath();
  for (let a = 242; a <= 298; a += 2) ctx.lineTo(500 + 160 * Math.cos(a * PI / 180), 198 + 100 * Math.sin(a * PI / 180));
  ctx.lineWidth = 3; ctx.strokeStyle = white; ctx.stroke();
  ellipse(500, 198, 7, 4, '#fff');
}

function drawFloodlights() {
  const px = [Math.max(62, view.left + 30), Math.min(938, view.right - 30)];
  // on narrow (portrait) screens the lamp banks are smaller so they stay clear of the goal
  const k = px[0] > 150 ? 0.6 : 1;
  px.forEach((x, i) => {
    const dir = i === 0 ? 1 : -1;
    poly(vGradient(625, 60, 'rgba(255,255,217,.16)', 'rgba(255,255,217,0)'),
         x - 30 * k, 625, x + 30 * k, 625, x + dir * 480 + 130, 60, x + dir * 480 - 130, 60);
    ctx.save(); ctx.translate(x, 650); ctx.scale(k, k); ctx.translate(-x, -650);
    rect(x - 4, 650 - 180 / k, x + 4, 630, rgb(.35,.35,.40));
    rect(x - 38, 625, x + 38, 675, rgb(.14,.14,.17));
    rect(x - 38, 673, x + 38, 677, rgb(.4,.4,.45));
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 4; c++) circle(x - 27 + 18 * c, 634 + 16 * r, 6, rgb(1,1,.85));
    circle(x, 650, 90, 'rgba(255,255,204,.10)');
    circle(x, 650, 140, 'rgba(255,255,204,.07)');
    ctx.restore();
  });
}

/* ---------- goal ---------- */
function drawNet() {
  const NC = 16, NR = 8, ND = 5;
  poly(rgb(.04,.07,.09,.80), BACK_L, BACK_B, BACK_R, BACK_B, BACK_R, BACK_T, BACK_L, BACK_T);
  poly(rgb(.07,.10,.14,.60), GOAL_L, GOAL_B, BACK_L, BACK_B, BACK_L, BACK_T, GOAL_L, GOAL_T);
  poly(rgb(.07,.10,.14,.60), GOAL_R, GOAL_B, BACK_R, BACK_B, BACK_R, BACK_T, GOAL_R, GOAL_T);
  poly(rgb(.10,.13,.18,.55), GOAL_L, GOAL_T, GOAL_R, GOAL_T, BACK_R, BACK_T, BACK_L, BACK_T);
  poly(rgb(.04,.28,.07,.60), GOAL_L, GOAL_B, GOAL_R, GOAL_B, BACK_R, BACK_B, BACK_L, BACK_B);

  const seg = (a, b, c, d) => { ctx.moveTo(a, b); ctx.lineTo(c, d); };
  const lerp = (a, b, f) => a + (b - a) * f;
  ctx.beginPath();
  for (let i = 0; i <= NC; i++) { const x = lerp(BACK_L, BACK_R, i / NC); seg(x, BACK_B, x, BACK_T); }
  for (let i = 0; i <= NR; i++) { const y = lerp(BACK_B, BACK_T, i / NR); seg(BACK_L, y, BACK_R, y); }
  for (let i = 0; i <= NR; i++) {
    const fy = lerp(GOAL_B, GOAL_T, i / NR), by = lerp(BACK_B, BACK_T, i / NR);
    seg(GOAL_L, fy, BACK_L, by); seg(GOAL_R, fy, BACK_R, by);
  }
  for (let k = 1; k < ND; k++) {
    const f = k / ND, yb = lerp(GOAL_B, BACK_B, f), yt = lerp(GOAL_T, BACK_T, f);
    const xl = lerp(GOAL_L, BACK_L, f), xr = lerp(GOAL_R, BACK_R, f);
    seg(xl, yb, xl, yt); seg(xr, yb, xr, yt); seg(xl, yt, xr, yt);
  }
  for (let i = 0; i <= NC; i++) seg(lerp(GOAL_L, GOAL_R, i / NC), GOAL_T, lerp(BACK_L, BACK_R, i / NC), BACK_T);
  ctx.strokeStyle = rgb(.92,.94,1,.55); ctx.lineWidth = 1; ctx.stroke();

  ctx.beginPath();
  seg(BACK_L, BACK_B, BACK_L, BACK_T); seg(BACK_L, BACK_T, BACK_R, BACK_T); seg(BACK_R, BACK_T, BACK_R, BACK_B);
  seg(GOAL_L, GOAL_B, BACK_L, BACK_B); seg(GOAL_R, GOAL_B, BACK_R, BACK_B);
  seg(GOAL_L, GOAL_T, BACK_L, BACK_T); seg(GOAL_R, GOAL_T, BACK_R, BACK_T);
  ctx.strokeStyle = rgb(.85,.85,.88,.9); ctx.lineWidth = 2; ctx.stroke();
}

function drawGoal() {
  const shade = rgb(.70,.70,.74);
  rect(GOAL_L - 5, GOAL_B, GOAL_L + 5, GOAL_T + 5, shade);
  rect(GOAL_R - 5, GOAL_B, GOAL_R + 5, GOAL_T + 5, shade);
  rect(GOAL_L - 5, GOAL_T - 5, GOAL_R + 5, GOAL_T + 5, shade);
  rect(GOAL_L - 5, GOAL_B, GOAL_L + 2, GOAL_T + 5, '#fff');
  rect(GOAL_R - 5, GOAL_B, GOAL_R + 2, GOAL_T + 5, '#fff');
  rect(GOAL_L - 5, GOAL_T, GOAL_R + 5, GOAL_T + 5, '#fff');
  ellipse(GOAL_L, GOAL_B - 2, 10, 3, 'rgba(0,0,0,.25)');
  ellipse(GOAL_R, GOAL_B - 2, 10, 3, 'rgba(0,0,0,.25)');
}

/* ---------- goalkeeper ---------- */
const KSKIN = rgb(.93,.74,.60), KYEL = rgb(.98,.85,.10), KDARK = rgb(.08,.08,.10);

function drawGoalkeeper() {
  const e = keeperT * keeperT * (3 - 2 * keeperT), d = keeperDive;
  const hx = 500 + (keeperHipX[d] + keeperOffX - 500) * e, hy = 441 + (keeperHipY[d] + keeperOffY - 441) * e;
  const ang = keeperAngle[d] * e * PI / 180;
  const idle = (state === 'aiming' || state === 'start') ? 1.5 * Math.sin(frameCount * .12) : 0;
  const armA = (38 + 130 * e) * PI / 180, spread = (7 + 12 * e) * PI / 180;

  ellipse(hx, 402, 30 - 8 * e, 6, 'rgba(0,0,0,.28)');
  ctx.save(); ctx.translate(hx, hy + idle); ctx.rotate(ang); ctx.scale(.85, .85);

  for (let s = -1; s <= 1; s += 2) {                      // legs, socks, shoes
    ctx.save(); ctx.translate(s * 8, -4); ctx.rotate(s * spread);
    rect(-5, -26, 5, 0, KSKIN);
    rect(-4.5, -44, 4.5, -26, KYEL);
    rect(-4.5, -37, 4.5, -34, rgb(.08,.08,.08));
    ellipse(0, -47, 8, 4.5, rgb(.05,.05,.05));
    ellipse(s * 3, -46, 3, 1.5, rgb(.9,.9,.9));
    ctx.restore();
  }
  poly(KDARK, -18, -22, 18, -22, 17, 8, -17, 8);          // shorts
  rect(-18, -22, -15, 8, KYEL); rect(15, -22, 18, 8, KYEL);
  poly(KYEL, -16, 6, 16, 6, 21, 46, -21, 46);             // jersey
  rect(-18, 26, 18, 30, KDARK); circle(9, 38, 3, KDARK);

  for (let s = -1; s <= 1; s += 2) {                      // arms and gloves
    ctx.save(); ctx.translate(s * 20, 43); ctx.rotate(s * armA);
    rect(-4.5, -30, 4.5, 3, KYEL);
    rect(-4.5, -32, 4.5, -29, '#fff');
    const glove = rgb(1,.45,.05);
    circle(0, -38, 8.5, glove); circle(-5, -44, 3, glove); circle(0, -46, 3, glove); circle(5, -44, 3, glove);
    circle(0, -37, 4, rgb(1,.75,.30));
    ctx.restore();
  }
  rect(-4, 46, 4, 53, KSKIN); circle(0, 62, 11, KSKIN);   // neck, head
  ctx.fillStyle = rgb(.12,.08,.05); ctx.beginPath(); ctx.arc(0, 64, 11.5, 0, PI); ctx.fill();   // hair
  const face = rgb(.1,.1,.1);
  circle(-4, 61, 1.6, face); circle(4, 61, 1.6, face); line(-3, 56, 3, 56, 1.5, face);
  ctx.restore();
}

/* ---------- shooter ---------- */
let kickTheta = 0, kickSc = 1;
function getKickPose() {
  const f = kickFrame;
  if (f < 0) { kickTheta = 0; kickSc = 1; return; }
  if (f < 10) { kickTheta = -35 * f / 10; kickSc = 1; }
  else if (f < 14) { const t = (f - 10) / 4; kickTheta = -35 + (CONTACT_THETA + 35) * t; kickSc = 1 - (1 - CONTACT_SC) * t; }
  else if (f < 20) { const t = (f - 14) / 6; kickTheta = CONTACT_THETA + 14 * t; kickSc = CONTACT_SC; }
  else { const t = (f - 20) / (KICK_FRAMES - 20); kickTheta = (CONTACT_THETA + 14) * (1 - t); kickSc = CONTACT_SC + (1 - CONTACT_SC) * t; }
}

const SKIN = rgb(.93,.74,.60);
const KITS = [{ shirt: '#006a4e', dark: '#00533d', trim: '#f42a41', number: '10' },     // Bangladesh green and red
              { shirt: '#c8102e', dark: '#8c0b20', trim: '#ffffff', number: '7' }];
let RED = KITS[0].trim, GREEN = KITS[0].shirt, DKGREEN = KITS[0].dark;

function drawPlayerLeg(hipX, angle, yscale) {
  ctx.save(); ctx.translate(hipX, 80); ctx.rotate(angle * PI / 180); ctx.scale(1, yscale);
  rect(-5, -30, 5, 0, SKIN);
  rect(-4.5, -70, 4.5, -30, GREEN);
  rect(-4.5, -46, 4.5, -42, RED);
  poly(rgb(.05,.05,.05), -5.5, -69, 5.5, -69, 7.5, -80, -7.5, -80);
  rect(-3, -78, 3, -75, rgb(1,.6,0));
  ctx.restore();
}
function drawPlayerArm(shoulderX, angle) {
  ctx.save(); ctx.translate(shoulderX, 120); ctx.rotate(angle * PI / 180);
  rect(-4.5, -18, 4.5, 3, GREEN);
  rect(-4.5, -18, 4.5, -15, RED);
  rect(-4, -36, 4, -18, SKIN);
  circle(0, -39, 4.5, SKIN);
  ctx.restore();
}
function drawPlayer() {
  const kit = KITS[turn];
  RED = kit.trim; GREEN = kit.shirt; DKGREEN = kit.dark;
  getKickPose();
  const k = kickFrame >= 0 ? Math.sin(PI * kickFrame / KICK_FRAMES) : 0;
  const bob = state === 'aiming' ? 1.5 * Math.sin(frameCount * .08) : 0;

  ctx.save(); ctx.translate(PLAYER_X, PLAYER_Y + bob); ctx.scale(PLAYER_SCALE, PLAYER_SCALE);
  ellipse(0, 0, 34, 7, 'rgba(0,0,0,.3)');
  drawPlayerLeg(10, kickTheta, kickSc);                   // kicking leg
  drawPlayerLeg(-10, -2, 1);                              // standing leg
  poly(DKGREEN, -18, 62, 18, 62, 17, 88, -17, 88);        // shorts
  rect(-.8, 62, .8, 72, 'rgba(0,0,0,.35)');
  poly(GREEN, -17, 84, 17, 84, 23, 124, -23, 124);        // Bangladesh green jersey
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.stroke();
  rect(-17, 84, 17, 88, RED);
  rect(-9, 121, 9, 124, RED);                             // collar
  text(0, 111, NAMES[turn], turn ? 8 : 10, '#fff');
  text(0, 92, kit.number, 19, '#fff');
  drawPlayerArm(-23, -(12 + 35 * k));
  drawPlayerArm(23, 12 + 35 * k);
  rect(-5, 124, 5, 132, SKIN);
  circle(0, 142, 13, SKIN);
  circle(0, 145, 12.5, rgb(.15,.09,.05));                 // hair
  circle(-13, 140, 3, SKIN); circle(13, 140, 3, SKIN);
  ctx.restore();
}

/* ---------- football ---------- */
function pentagon(cx, cy, r, rotDeg) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (rotDeg + 72 * i) * PI / 180;
    ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  ctx.closePath(); ctx.fill();
}
function drawFootballAt(x, y, scale, rot) {
  const R = BALL_R, ink = rgb(.08,.08,.08);
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.rotate(rot * PI / 180);
  circle(0, 0, R, rgb(.78,.78,.82));
  circle(-1, 1, R - 1.8, '#fff');
  ctx.fillStyle = ink; pentagon(0, 0, R * .36, 90);
  for (let i = 0; i < 5; i++) {
    const a = (90 + 72 * i) * PI / 180, a2 = a + PI / 5, a3 = a - PI / 5;
    const px = R * .62 * Math.cos(a), py = R * .62 * Math.sin(a);
    line(R * .36 * Math.cos(a), R * .36 * Math.sin(a), px, py, 1.3, ink);
    line(px, py, R * .80 * Math.cos(a2), R * .80 * Math.sin(a2), 1.3, ink);
    line(px, py, R * .80 * Math.cos(a3), R * .80 * Math.sin(a3), 1.3, ink);
    ctx.fillStyle = ink;
    pentagon(R * .80 * Math.cos(a2), R * .80 * Math.sin(a2), R * .19, a2 * 180 / PI);
  }
  ring(0, 0, R, rgb(.25,.25,.28), 1.5);
  ctx.restore();
}
function drawFootball() {
  if (ballY < 430) ellipse(ballX, ballY - BALL_R * ballScale - 3, 14 * ballScale, 4 * ballScale, 'rgba(0,0,0,.3)');
  drawFootballAt(ballX, ballY, ballScale, ballRot);
}

/* ---------- aim indicator ---------- */
const DASH = [16, 16], NODASH = [];
function drawAimIndicator() {
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 8]);
  ctx.strokeRect(AIM.minX, AIM.minY, AIM.maxX - AIM.minX, AIM.maxY - AIM.minY); ctx.setLineDash(NODASH);
  const tx = aimX, ty = aimY;
  const pulse = 1 + .15 * Math.sin(frameCount * .2), red = rgb(1,.2,.1);
  circle(tx, ty, 22 * pulse, rgb(1,.85,.1,.35));
  ring(tx, ty, 22 * pulse, red, 3);
  line(tx - 32, ty, tx - 12, ty, 3, red); line(tx + 12, ty, tx + 32, ty, 3, red);
  line(tx, ty - 32, tx, ty - 12, 3, red); line(tx, ty + 12, tx, ty + 32, 3, red);

  const sx = BALL_START_X, sy = BALL_START_Y + 22;
  let dx = tx - sx, dy = ty - sy;
  const len = Math.hypot(dx, dy); dx /= len; dy /= len;
  const tipX = tx - dx * 28, tipY = ty - dy * 28, col = rgb(1,1,.2,.95);
  ctx.setLineDash(DASH); line(sx, sy, tipX, tipY, 2.5, col); ctx.setLineDash(NODASH);
  const bx = tipX - dx * 16, by = tipY - dy * 16;
  poly(col, tipX, tipY, bx - dy * 8, by + dx * 8, bx + dy * 8, by - dx * 8);
}

/* ---------- confetti ---------- */
const rand = n => Math.floor(Math.random() * n);
function spawnConfetti() {
  for (const c of confetti) {
    c.x = rand(1000); c.y = 700 + rand(300);
    c.vx = (rand(100) / 100 - .5) * 2; c.vy = -(2 + rand(100) / 100 * 3);
    c.rot = rand(360); c.vr = (rand(100) - 50) / 5;
    c.color = rgb(.4 + rand(60) / 100, .4 + rand(60) / 100, .4 + rand(60) / 100);
  }
  confettiActive = true;
}
function updateConfetti() {
  if (!confettiActive) return;
  let any = false;
  for (const c of confetti) {
    c.x += c.vx + .6 * Math.sin(c.rot * .05); c.y += c.vy; c.rot += c.vr;
    if (c.y > -10) any = true;
  }
  if (!any) confettiActive = false;
}
function drawConfetti() {
  if (!confettiActive) return;
  for (const c of confetti) {
    if (c.y < -10 || c.y > view.top + 20) continue;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot * PI / 180);
    rect(-4, -2, 4, 2, c.color);
    ctx.restore();
  }
}

/* ---------- frame ---------- */
const drag = { id: null, sx: 0, sy: 0, x: 0, y: 0, ax: 0, ay: 0, moved: false, onGoal: false };

function drawTouchFeedback() {
  if (drag.id === null) return;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ring(drag.x, drag.y, 30, 'rgba(255,255,255,.75)', 2);
  circle(drag.x, drag.y, 9, 'rgba(255,217,26,.7)');
  if (drag.moved) line(drag.sx, drag.sy, drag.x, drag.y, 2, 'rgba(255,255,255,.3)');
}

function render() {
  if (!view.w) return;
  if (renderer3d) { renderer3d.render(snapshot); return; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(bg, 0, 0);
  worldTransform();
  drawNet();
  drawGoalkeeper();
  drawGoal();
  if (state === 'aiming') drawAimIndicator();
  drawFootball();
  drawPlayer();
  drawConfetti();
  drawTouchFeedback();
}

// read-only view of the game for the 3D renderer
const snapshot = {
  get aimX() { return aimX; }, get aimY() { return aimY; }, get keeperOffX() { return keeperOffX; }, get keeperOffY() { return keeperOffY; },
  get turn() { return turn; }, get state() { return state; }, get frameCount() { return frameCount; }, get lastResult() { return lastResult; },
  get selectedTarget() { return selectedTarget; }, get keeperDive() { return keeperDive; }, get keeperT() { return keeperT; },
  get kickFrame() { return kickFrame; }, get resultTimer() { return resultTimer; },
  get ballX() { return ballX; }, get ballY() { return ballY; }, get ballRot() { return ballRot; }, get ballT() { return ballT; },
  get ballTX() { return ballTX; }, get ballTY() { return ballTY; }, get ballLaunched() { return ballLaunched; },
  get confettiActive() { return confettiActive; }, confetti, drag, targetX, targetY,
};

/* ---------- stroke lettering (the look of the GLUT stroke font) ---------- */
// glyphs on a 0..10 wide, 0..14 tall grid: [advance, path]
const GLYPHS = {
  A: [10, 'M0 14L5 0L10 14M2 9H8'],
  B: [9, 'M0 0V14H5C10 14 10 7 5 7H0M5 7C9 7 9 0 5 0H0'],
  C: [10, 'M10 3C8-1 0-1 0 7S8 15 10 11'],
  D: [10, 'M0 0V14H4C12 14 12 0 4 0Z'],
  E: [8, 'M8 0H0V14H8M0 7H6'],
  F: [8, 'M8 0H0V14M0 7H6'],
  G: [10, 'M10 3C8-1 0-1 0 7S8 15 10 11V8H6'],
  H: [10, 'M0 0V14M10 0V14M0 7H10'],
  I: [0, 'M0 0V14'],
  L: [8, 'M0 0V14H8'],
  M: [12, 'M0 14V0L6 14L12 0V14'],
  N: [10, 'M0 14V0L10 14V0'],
  O: [10, 'M5 0C-1.7 0-1.7 14 5 14S11.7 0 5 0Z'],
  P: [9, 'M0 14V0H5C10.5 0 10.5 8 5 8H0'],
  R: [9, 'M0 14V0H5C10 0 10 7 5 7H0M5 7L9 14'],
  S: [9, 'M9 2C7-1 0-1 0 3.5S9 6.5 9 10.5S2 15 0 12'],
  T: [10, 'M0 0H10M5 0V14'],
  U: [10, 'M0 0V9C0 16 10 16 10 9V0'],
  V: [10, 'M0 0L5 14L10 0'],
  W: [14, 'M0 0L3.5 14L7 0L10.5 14L14 0'],
  Y: [10, 'M0 0L5 7L10 0M5 7V14'],
  '!': [0, 'M0 0V9M0 13.5V14'],
  K: [9, 'M0 0V14M9 0L0 8M3 6L9 14'],
  '2': [9, 'M0 3C1-1 9-1 9 3.5C9 7 0 11 0 14H9'],
};
function strokeText(el, str) {
  let x = 0, paths = '';
  for (const ch of str) {
    if (ch === ' ') { x += 7; continue; }
    const [w, d] = GLYPHS[ch];
    paths += `<path transform="translate(${x} 0)" d="${d}"/>`;
    x += w + 3.5;
  }
  const g = (cls, extra) => `<g ${extra}>${paths.replace(/<path/g, `<path class="${cls}" stroke-width="1.3"`)}</g>`;
  el.innerHTML = `<svg viewBox="-1 -1 ${x - 1.5} 16.5" role="img" aria-label="${str}">` +
    g('shadow', 'transform="translate(.5 .5)"') + g('', '') + '</svg>';
}

/* ---------- HUD (updated only when something changes) ---------- */
const banner = $('banner');
function setBanner(title, sub, color, pulse) {
  strokeText($('bannerTitle'), title);
  $('bannerSub').textContent = sub;
  banner.style.setProperty('--c', color);
  banner.classList.toggle('pulse', pulse);
}
function updateHud() {
  app.dataset.state = state;
  const pct = shots > 0 ? Math.floor(goals * 100 / shots) : 0;
  $('goals').textContent = goals; $('saves').textContent = saves; $('misses').textContent = misses;
  $('shots').textContent = `${shots} / ${MAX_SHOTS}`; $('pct').textContent = pct + '%';

  $('pname').textContent = NAMES[turn];
  const match = `${NAMES[0]} ${players[0].goals} - ${players[1].goals} ${NAMES[1]}`;
  if (state === 'aiming') {
    setBanner('SELECT YOUR DIRECTION', twoPlayers
      ? `${NAMES[turn]}  -  SHOT ${shots + 1}/${MAX_SHOTS}  -  ${zoneName()}`
      : `SHOT ${shots + 1} OF ${MAX_SHOTS}  -  TARGET: ${zoneName()}`, '#fff', false);
    $('hint').textContent = hard ? 'Hold, aim, release in GREEN' : 'Drag to aim \u2022 release to shoot';
  } else if (state === 'shooting') {
    setBanner('SHOOT!', twoPlayers ? match : `SHOT ${shots + 1} OF ${MAX_SHOTS}`, '#ffff33', false);
  } else if (state === 'result') {
    const say = text => twoPlayers ? match : text;
    if (lastResult === 'goal') setBanner('GOAL!', say(hard && lastPower > .8 ? 'TOO HOT TO HANDLE!' : 'WHAT A STRIKE!'), '#33ff4d', true);
    else if (lastResult === 'save') setBanner('SAVED!', say('THE KEEPER GUESSED RIGHT!'), '#ff991a', true);
    else setBanner('MISS!', say('THE BALL WENT OFF TARGET!'), '#ff4040', true);
    $('hint').textContent = 'Tap to continue';
  } else if (state === 'gameover') {
    const v = $('verdict');
    $('result').classList.toggle('two', twoPlayers);
    if (twoPlayers) {
      const [one, two] = players;
      $('versus').textContent = match;
      $('detail').textContent = `Saves ${one.saves} - ${two.saves}   Misses ${one.misses} - ${two.misses}`;
      strokeText(v, one.goals === two.goals ? 'DRAW!' : `${NAMES[one.goals > two.goals ? 0 : 1]} WINS!`);
      v.style.color = one.goals === two.goals ? '#ffe64d' : '#4dff66';
    } else {
      $('fGoals').textContent = goals; $('fSaves').textContent = saves; $('fMisses').textContent = misses;
      $('fScore').textContent = `${goals} / ${MAX_SHOTS}  (${pct}%)`;
      strokeText(v, goals >= 4 ? 'YOU WIN!' : goals >= 2 ? 'GOOD PERFORMANCE' : 'TRY AGAIN');
      v.style.color = goals >= 4 ? '#4dff66' : goals >= 2 ? '#ffe64d' : '#ff4d4d';
    }
  }
}

/* ---------- game logic ---------- */
function resetBall() {
  ballX = BALL_START_X; ballY = BALL_START_Y;
  ballScale = 1; ballRot = 0; ballT = 0; ballVX = 0; ballVY = 0; ballLaunched = false;
}
function nextShot() {
  if (lastResult && twoPlayers) {                         // the other player steps up
    turn = 1 - turn;
    ({ goals, saves, misses, shots } = players[turn]);
    selectedTarget = T_TC; aimX = 500; aimY = 470;
  }
  powerStart = frameCount;
  resetBall();
  keeperOffX = keeperOffY = 0; keeperT = 0; keeperDiving = false; kickFrame = -1; lastResult = null; resultTimer = 0;
  state = shots >= MAX_SHOTS ? 'gameover' : 'aiming';
  if (state === 'gameover') sound.play('fulltime');
  drag.id = null;
  updateHud();
}
function resetGame() {
  goals = saves = misses = shots = 0;
  players = [newStats(), newStats()]; turn = 0; lastResult = null;
  selectedTarget = T_TC; aimX = 500; aimY = 470;
  confettiActive = false;
  nextShot();
  sound.play('whistle');
}
function shootBall() {
  if (state !== 'aiming') return;                         // cannot shoot twice
  ballTX = aimX;
  ballTY = aimY;
  const p = hard ? power() : 0;
  lastPower = p;
  const strong = hard && p > .8;
  const clamp01 = v => Math.min(1, Math.max(0, v));
  const edge = Math.max(clamp01((Math.abs(aimX - 500) - 140) / 48), clamp01((aimY - 485) / 32));   // 0 safe .. 1 by the post
  const missChance = !hard ? 7 + 18 * edge : strong ? 4 + 8 * edge + (p - .8) * 280 : 3 + 10 * edge;
  const missed = rand(100) < missChance;
  const seen = players[turn].history;
  keeperDive = hard && seen.length && rand(100) < 50 ? seen[rand(seen.length)] : rand(5);
  if (hard && p < .55 && rand(100) < 25) keeperDive = selectedTarget;   // a soft shot is easy to read
  blasted = strong && rand(100) < 35;                     // too hot to hold
  willSave = !missed && !blasted && keeperDive === selectedTarget && !(edge > .7 && rand(100) < 55);   // top corners often beat him
  if (missed) {
    if (strong || aimY > 470 || Math.abs(aimX - 500) < 90) ballTY = GOAL_T + 45;
    else ballTX = aimX < 500 ? 265 - rand(25) : 735 + rand(25);
  }
  keeperOffX = willSave ? (aimX - targetX[keeperDive]) * .8 : 0;
  keeperOffY = willSave ? Math.max(keeperDive === T_TC ? -22 : -12, (aimY - targetY[keeperDive]) * .8) : 0;
  flight = hard ? .016 + .012 * p : .022;
  seen.push(selectedTarget);
  keeperT = 0; keeperDiving = false; ballT = 0; ballLaunched = false;
  kickFrame = 0;
  state = 'shooting';
  updateHud();
}
function checkResult() {
  const inFrame = ballTX > GOAL_L + 5 && ballTX < GOAL_R - 5 && ballTY > GOAL_B + 5 && ballTY < GOAL_T - 5;
  const dx = (ballTX - BALL_START_X) * .022, dy = (ballTY - BALL_START_Y) * .022;
  if (!inFrame) {
    lastResult = 'miss'; misses++; ballVX = dx; ballVY = dy;
  } else if (willSave) {
    lastResult = 'save'; saves++;
    let dir = ballTX < 500 ? -1 : 1;
    if (selectedTarget === T_TC) dir = rand(2) ? 1 : -1;
    ballVX = dir * (2.5 + rand(100) / 100 * 1.5); ballVY = 3;
  } else {
    lastResult = 'goal'; goals++; ballVX = dx * .35; ballVY = dy * .35;
    spawnConfetti();
  }
  sound.play(lastResult === 'goal' ? 'goal' : lastResult === 'save' ? 'save' : 'miss');
  shots++; resultTimer = 0; state = 'result';
  Object.assign(players[turn], { goals, saves, misses, shots });
  updateHud();
}
function updateAnimation() {
  frameCount++;
  updateConfetti();
  if (kickFrame >= 0 && ++kickFrame >= KICK_FRAMES) kickFrame = -1;

  if (state === 'shooting') {
    if (!ballLaunched && kickFrame >= 14) { ballLaunched = true; keeperDiving = true; sound.play('kick'); }
    if (ballLaunched) {
      ballT = Math.min(1, ballT + flight);
      ballX = BALL_START_X + (ballTX - BALL_START_X) * ballT;
      ballY = BALL_START_Y + (ballTY - BALL_START_Y) * ballT + 35 * Math.sin(PI * ballT);
      ballScale = 1 - .45 * ballT;
      ballRot += 18;
      if (ballT >= 1) checkResult();
    }
    if (keeperDiving && keeperT < 1) keeperT = Math.min(1, keeperT + .025);
  } else if (state === 'result') {
    resultTimer++;
    if (resultTimer <= 70) { if (keeperDiving && keeperT < 1) keeperT = Math.min(1, keeperT + .025); }
    else if (keeperT > 0) keeperT = Math.max(0, keeperT - .03);

    if (lastResult === 'goal') {
      ballVX *= .94; ballVY = ballVY * .94 - .12; ballX += ballVX; ballY += ballVY;
      if (ballY < 420) ballY = 420;
      ballX = Math.min(BACK_R - 12, Math.max(BACK_L + 12, ballX));
      if (ballScale > .45) ballScale -= .002;
      ballRot += 4;
    } else if (lastResult === 'save') {
      ballVY -= .18; ballX += ballVX; ballY += ballVY;
      if (ballY < 405) { ballY = 405; ballVY = 0; ballVX *= .9; }
      ballRot += 10;
    } else {
      ballX += ballVX; ballY += ballVY;
      if (ballScale > .25) ballScale -= .004;
      ballRot += 12;
    }
    if (resultTimer >= 135) nextShot();
  }
}

/* ---------- touch / pointer input ---------- */
function zoneName() {
  const row = aimY > 478 ? 'TOP' : aimY < 443 ? 'BOTTOM' : 'MIDDLE';
  const column = aimX < 440 ? 'LEFT' : aimX > 560 ? 'RIGHT' : 'CENTER';
  return `${row} ${column}`;
}
function setAim(x, y) {
  if (state !== 'aiming') return;
  const before = zoneName();
  aimX = Math.min(AIM.maxX, Math.max(AIM.minX, x));
  aimY = Math.min(AIM.maxY, Math.max(AIM.minY, y));
  selectedTarget = nearestZone(aimX, aimY);
  if (zoneName() !== before) updateHud();
}
function nearestZone(wx, wy) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < 5; i++) {
    const d = (wx - targetX[i]) ** 2 + (wy - targetY[i]) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
const toWorldX = x => (x - view.ox) / view.s;
const toWorldY = y => (view.oy - y) / view.s;
const overGoal = (wx, wy) => wx > GOAL_L - 45 && wx < GOAL_R + 45 && wy > GOAL_B - 35 && wy < GOAL_T + 45;

function aimFrom(x, y) {
  drag.x = x; drag.y = y;
  if (Math.hypot(x - drag.sx, y - drag.sy) > 12) drag.moved = true;
  if (drag.onGoal) {                          // started on the goal: aim exactly under the finger
    const p = renderer3d ? renderer3d.pick(x, y) : null;
    setAim(p ? p.x : toWorldX(x), p ? p.y : toWorldY(y));
  } else if (drag.moved) {                    // started elsewhere: move the target like a trackpad
    setAim(drag.ax + (x - drag.sx) / view.s * 1.4, drag.ay - (y - drag.sy) / view.s * 1.1);
  }
}
function pressStart(id, x, y) {
  if (state === 'result') { if (resultTimer >= 105) nextShot(); return; }
  if (state !== 'aiming' || drag.id !== null) return;      // one finger only
  const p = renderer3d ? renderer3d.pick(x, y) : null;
  Object.assign(drag, { id, sx: x, sy: y, x, y, moved: false, ax: aimX, ay: aimY,
                        onGoal: overGoal(p ? p.x : toWorldX(x), p ? p.y : toWorldY(y)) });
  powerStart = frameCount;
  aimFrom(x, y);
}
function pressMove(id, x, y) { if (id === drag.id) aimFrom(x, y); }
function pressEnd(id, x, y) {
  if (id !== drag.id) return;
  aimFrom(x, y);
  drag.id = null;
  if (drag.moved || drag.onGoal) shootBall();              // a stray tap on the grass does nothing
}
function pressCancel(id) { if (id === drag.id) drag.id = null; }

if (window.PointerEvent) {
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* capture is optional */ }
    pressStart(e.pointerId, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', e => pressMove(e.pointerId, e.clientX, e.clientY));
  canvas.addEventListener('pointerup', e => pressEnd(e.pointerId, e.clientX, e.clientY));
  canvas.addEventListener('pointercancel', e => pressCancel(e.pointerId));
} else {                                                    // very old iOS
  const each = fn => e => { e.preventDefault(); for (const t of e.changedTouches) fn(t.identifier, t.clientX, t.clientY); };
  canvas.addEventListener('touchstart', each(pressStart), { passive: false });
  canvas.addEventListener('touchmove', each(pressMove), { passive: false });
  canvas.addEventListener('touchend', each(pressEnd), { passive: false });
  canvas.addEventListener('touchcancel', each(pressCancel), { passive: false });
}

// stop Safari from scrolling, pinch zooming or showing menus
document.addEventListener('touchmove', e => { if (!e.target.closest('.overlay')) e.preventDefault(); }, { passive: false });
for (const n of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu'])
  document.addEventListener(n, e => e.preventDefault(), { passive: false });

$('play').addEventListener('click', resetGame);
$('again').addEventListener('click', resetGame);
$('restart').addEventListener('click', resetGame);

for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])
  document.addEventListener(n, sound.unlock, true);
function showMute() {
  for (const b of document.querySelectorAll('.mute')) {
    b.textContent = sound.muted ? '\u{1F507} SOUND OFF' : '\u{1F50A} SOUND ON';
    b.setAttribute('aria-pressed', String(sound.muted));
  }
}
for (const b of document.querySelectorAll('.mute')) b.addEventListener('click', () => { sound.toggle(); showMute(); });
showMute();

function showModes() {
  for (const b of document.querySelectorAll('.players')) b.textContent = twoPlayers ? '2 PLAYERS' : '1 PLAYER';
  for (const b of document.querySelectorAll('.level')) b.textContent = hard ? 'HARD' : 'NORMAL';
}
function save(key, on) { try { localStorage.setItem(key, on ? '1' : '0'); } catch (_) { /* ignore */ } }
for (const b of document.querySelectorAll('.players')) b.addEventListener('click', () => { twoPlayers = !twoPlayers; save('sportstrike-two', twoPlayers); showModes(); });
for (const b of document.querySelectorAll('.level')) b.addEventListener('click', () => { hard = !hard; save('sportstrike-hard', hard); showModes(); });
showModes();

const meter = $('power'), needle = meter.firstElementChild;
function updateMeter() {
  const show = hard && state === 'aiming';
  if (meter.hidden === show) meter.hidden = !show;
  if (show) needle.style.left = (drag.id === null ? 0 : power() * 100) + '%';
}

/* ---------- keyboard (the original desktop controls) ---------- */
const arrows = { ArrowLeft: [-22, 0], ArrowRight: [22, 0], ArrowUp: [0, 14], ArrowDown: [0, -14] };
const letters = { q: T_TL, w: T_TC, e: T_TR, a: T_BL, d: T_BR };
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (e.key === 'Enter') {
    e.preventDefault();
    if (state === 'start' || state === 'gameover') resetGame();
    else if (state === 'result' && resultTimer >= 105) nextShot();
  } else if (k === 'r') resetGame();
  else if (k === ' ') { e.preventDefault(); shootBall(); }
  else if (k in letters) setAim(targetX[letters[k]], targetY[letters[k]]);
  else if (arrows[e.key]) { e.preventDefault(); setAim(aimX + arrows[e.key][0], aimY + arrows[e.key][1]); }
});

/* ---------- start up ---------- */
document.querySelectorAll('.stroke[data-text]').forEach(el => strokeText(el, el.dataset.text));
document.querySelectorAll('.deco').forEach(c => {
  const screen = ctx;
  ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, -1, 60, 60);
  drawFootballAt(0, 0, 4, 0);
  ctx = screen;
});

let resizePending = false;
function queueResize() {
  if (resizePending) return;
  resizePending = true;
  requestAnimationFrame(() => { resizePending = false; drag.id = null; resize(); });
}
window.addEventListener('resize', queueResize);
window.addEventListener('orientationchange', () => setTimeout(queueResize, 250));
if (window.visualViewport) window.visualViewport.addEventListener('resize', queueResize);

// fixed 16 ms logic steps, so the game runs at the same speed on 60 Hz and 120 Hz screens
let last = 0, acc = 0;
function loop(now) {
  acc += Math.min(100, last ? now - last : STEP_MS);
  last = now;
  while (acc >= STEP_MS) { updateAnimation(); acc -= STEP_MS; }
  updateMeter();
  render();
  requestAnimationFrame(loop);
}
updateHud();
resize();
requestAnimationFrame(loop);
})();
