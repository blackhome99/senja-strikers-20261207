// SENJA STRIKERS — Merapi FC vs Samudra FC
// Derby matahari terbenam: 5 lawan 5, arcade, keyboard + mouse.
// Semua file di game/ ditulis dari nol untuk bounty ini; tanpa aset luar, tanpa network.
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;

// ---- Lapangan (koordinat internal 1280x720) ----
const PITCH = { x: 80, y: 132, w: 1120, h: 520 };
const GOAL = { depth: 26, mouth: 150 };           // mulut gawang (tinggi), di tengah sisi kiri/kanan
const CENTER = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };
const MATCH_LEN = 120;                            // 2 menit

const RED = { name: 'Merapi FC', short: 'MER', kit: '#e8492f', kitDark: '#a92c16', trim: '#ffd23e', gk: '#ffc93e' };
const BLU = { name: 'Samudra FC', short: 'SAM', kit: '#2f7fe8', kitDark: '#1a4f9e', trim: '#bfe6ff', gk: '#37e08a' };

// ---- Util ----
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const angTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Audio kecil (WebAudio, sintesis; tanpa file) ----
let audioCtx = null;
function beep(freq, dur, type, vol, when) {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime + (when || 0);
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(vol || 0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  } catch (e) { /* audio opsional */ }
}
const sfxKick = () => beep(160, 0.07, 'triangle', 0.10);
const sfxWhistle = () => { beep(2350, 0.16, 'square', 0.05); beep(2350, 0.28, 'square', 0.05, 0.22); };
const sfxGoal = () => { beep(523, 0.12, 'sine', 0.09); beep(659, 0.12, 'sine', 0.09, 0.12); beep(784, 0.3, 'sine', 0.10, 0.24); };

// ---- Input ----
const keys = {};
const mouse = { x: 0, y: 0, clicked: false, cx: 0, cy: 0 };
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ' || e.key.toLowerCase() === 'x' || e.key.toLowerCase() === 'k') handleAction(e.key.toLowerCase());
  if (e.key.toLowerCase() === 'r') restartMatch();
  if (e.key.toLowerCase() === 'p') togglePause();
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
});
canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.cx = (e.clientX - r.left) * (W / r.width);
  mouse.cy = (e.clientY - r.top) * (H / r.height);
  mouse.clicked = true;
  handleClickShot();
});
function moveVec() {
  let x = 0, y = 0;
  if (keys['a'] || keys['arrowleft']) x -= 1;
  if (keys['d'] || keys['arrowright']) x += 1;
  if (keys['w'] || keys['arrowup']) y -= 1;
  if (keys['s'] || keys['arrowdown']) y += 1;
  if (x && y) { x *= 0.7071; y *= 0.7071; }
  return { x, y };
}

// ---- Pemain & formasi ----
let uid = 0;
function makePlayer(team, num, role, hx, hy) {
  return {
    id: ++uid, team, num, role,
    home: { x: hx, y: hy }, x: hx, y: hy,
    vx: 0, vy: 0, face: team === RED ? 0 : Math.PI,
    speed: role === 'GK' ? 200 : 232,
    hasBall: false, shield: 0, dive: 0, diveX: 0, diveY: 0,
  };
}
function formation(team) {
  // 5v5: 1 GK, 2 DEF, 2 FWD. Merah menyerang ke kanan, biru ke kiri.
  const dir = team === RED ? 1 : -1;
  const gx = team === RED ? PITCH.x + 26 : PITCH.x + PITCH.w - 26;
  const f = [
    makePlayer(team, 1, 'GK', gx, CENTER.y),
    makePlayer(team, 2, 'DEF', CENTER.x - dir * 330, CENTER.y - 130),
    makePlayer(team, 3, 'DEF', CENTER.x - dir * 330, CENTER.y + 130),
    makePlayer(team, 9, 'FWD', CENTER.x - dir * 130, CENTER.y - 70),
    makePlayer(team, 10, 'FWD', CENTER.x - dir * 130, CENTER.y + 70),
  ];
  return f;
}

const state = {
  mode: 'title',            // title | play | goal | fulltime | paused
  clock: MATCH_LEN,
  score: { mer: 0, sam: 0 },
  goalTimer: 0, goalBy: null,
  scorers: [],              // {team, num, minute}
  shots: { mer: 0, sam: 0 },
  poss: { mer: 0, sam: 0 },
  possTick: 0,
  controlled: null,         // pemain merah yang dikendalikan
  kickoffTeam: RED,
  banner: '',
  flash: 0,
  time: 0,
};

let reds = formation(RED);
let blues = formation(BLU);
const ball = { x: CENTER.x, y: CENTER.y, vx: 0, vy: 0, z: 0, vz: 0, owner: null, lastTouch: null };

function allPlayers() { return reds.concat(blues); }
function teamOf(p) { return p.team; }
function oppGoalX(team) { return team === RED ? PITCH.x + PITCH.w : PITCH.x; }
function ownGoalX(team) { return team === RED ? PITCH.x : PITCH.x + PITCH.w; }
function goalMouth() { return { top: CENTER.y - GOAL.mouth / 2, bot: CENTER.y + GOAL.mouth / 2 }; }

function resetKickoff(kickTeam) {
  reds = formation(RED);
  blues = formation(BLU);
  ball.x = CENTER.x; ball.y = CENTER.y; ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.owner = null; ball.lastTouch = null;
  const kicker = (kickTeam === RED ? reds : blues).find((p) => p.num === 10);
  kicker.x = CENTER.x - (kickTeam === RED ? 26 : -26);
  kicker.y = CENTER.y + 14;
  kicker.hasBall = true; ball.owner = kicker;
  state.controlled = reds.find((p) => p.num === 10);
  state.kickoffTeam = kickTeam;
}

function restartMatch() {
  state.mode = 'play';
  state.clock = MATCH_LEN;
  state.score = { mer: 0, sam: 0 };
  state.scorers = [];
  state.shots = { mer: 0, sam: 0 };
  state.poss = { mer: 0, sam: 0 };
  state.goalTimer = 0; state.goalBy = null; state.banner = ''; state.flash = 0;
  resetKickoff(RED);
  sfxWhistle();
}
function togglePause() {
  if (state.mode === 'play') state.mode = 'paused';
  else if (state.mode === 'paused') state.mode = 'play';
}

// ---- Dekorasi deterministik (penonton + rumput) ----
const rng = mulberry32(20261208);
const crowd = [];
for (let i = 0; i < 520; i++) {
  crowd.push({
    x: 40 + rng() * 1200, y: 66 + rng() * 40,
    c: ['#ffd23e', '#ff8a5c', '#7fd4ff', '#ff5c8a', '#b8ff9e', '#f2f2f2', '#c9a7ff'][Math.floor(rng() * 7)],
    r: 2.2 + rng() * 2.4, bob: rng() * 6.28,
  });
}
const speckles = [];
for (let i = 0; i < 420; i++) {
  speckles.push({ x: PITCH.x + rng() * PITCH.w, y: PITCH.y + rng() * PITCH.h, a: 0.05 + rng() * 0.10 });
}
const AD_TOP = ['SENJA COLA', 'MERAPI FC', 'MAKE.FUN', 'SAMUDRA', 'KOPI SENJA', 'DERBY 2026'];
const AD_BOT = ['SENJA STRIKERS', 'USDC $100', 'MERAPI • SAMUDRA', 'MAKE.FUN', 'GOL! GOL! GOL!', 'DERBY SENJA'];

// ---- Aksi pemain (oper / tembak / tekel) ----
function nearestTeammate(passer, dirX, dirY) {
  let best = null, bestScore = -1e9;
  for (const t of allPlayers()) {
    if (t.team !== passer.team || t === passer || t.role === 'GK') continue;
    const dx = t.x - passer.x, dy = t.y - passer.y;
    const d = Math.hypot(dx, dy) || 1;
    const align = (dx * dirX + dy * dirY) / d;
    const fwd = (t.team === RED ? dx : -dx) / d;
    const score = align * 2 + fwd * 1.2 - d / 900;
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return best;
}
function releaseBall(owner) {
  owner.hasBall = false;
  if (ball.owner === owner) ball.owner = null;
}
function doPass(p) {
  if (!p.hasBall || state.mode !== 'play') return;
  const mv = moveVec();
  const fx = mv.x || Math.cos(p.face), fy = mv.y || Math.sin(p.face);
  const mate = nearestTeammate(p, fx, fy);
  if (!mate) return;
  releaseBall(p);
  const tx = mate.x + mate.vx * 0.25, ty = mate.y + mate.vy * 0.25;
  const a = angTo(ball.x, ball.y, tx, ty);
  ball.vx = Math.cos(a) * 580; ball.vy = Math.sin(a) * 580; ball.vz = 60;
  ball.lastTouch = p;
  sfxKick();
}
function doShoot(p, tx, ty, power) {
  if (!p.hasBall || state.mode !== 'play') return;
  releaseBall(p);
  const a = angTo(ball.x, ball.y, tx, ty);
  const sp = power || 800;
  ball.vx = Math.cos(a) * sp; ball.vy = Math.sin(a) * sp; ball.vz = 130;
  ball.lastTouch = p;
  state.shots[p.team === RED ? 'mer' : 'sam']++;
  sfxKick();
}
function handleAction(key) {
  if (state.mode === 'title') { restartMatch(); return; }
  if (state.mode === 'fulltime') { restartMatch(); return; }
  if (state.mode !== 'play' || !state.controlled) return;
  const p = state.controlled;
  if (p.hasBall) {
    if (key === ' ') doPass(p);
    else {
      const mv = moveVec();
      const gx = oppGoalX(p.team);
      const aimY = CENTER.y + mv.y * 46 + (Math.random() - 0.5) * 26;
      doShoot(p, gx, aimY);
    }
  } else {
    // Tekel: lunge singkat ke arah bola
    p.lunge = 0.22;
  }
}
function handleClickShot() {
  if (state.mode === 'title' || state.mode === 'fulltime') { restartMatch(); return; }
  if (state.mode !== 'play' || !state.controlled) return;
  const p = state.controlled;
  if (!p.hasBall) return;
  const d = dist(ball.x, ball.y, mouse.cx, mouse.cy);
  doShoot(p, mouse.cx, mouse.cy, clamp(d * 2.4, 540, 880));
}

// ---- Update ----
function update(dt) {
  state.time += dt;
  if (state.mode === 'goal') {
    state.goalTimer -= dt;
    state.flash = Math.max(0, state.flash - dt * 1.6);
    updateBallLoose(dt);
    if (state.goalTimer <= 0) {
      resetKickoff(state.goalBy === RED ? BLU : RED);
      state.mode = 'play'; state.banner = ''; state.goalBy = null;
    }
    return;
  }
  if (state.mode !== 'play') return;
  state.clock -= dt;
  if (state.clock <= 0) {
    state.clock = 0; state.mode = 'fulltime'; state.banner = '';
    sfxWhistle(); return;
  }
  // Possession stat per detik
  state.possTick += dt;
  if (state.possTick >= 1) {
    state.possTick -= 1;
    if (ball.owner) state.poss[ball.owner.team === RED ? 'mer' : 'sam']++;
  }
  updatePlayers(dt);
  updateBall(dt);
  checkGoal();
}

function updatePlayers(dt) {
  const mv = moveVec();
  const sprint = keys['shift'] ? 1.28 : 1;
  for (const p of allPlayers()) {
    if (p.shield > 0) p.shield -= dt;
    if (p.dive > 0) p.dive -= dt;
    const isControlled = p === state.controlled;
    if (isControlled && p.team === RED) {
      const sp = p.speed * sprint * (p.lunge > 0 ? 1.7 : 1);
      if (p.lunge > 0) p.lunge -= dt;
      p.vx = mv.x * sp; p.vy = mv.y * sp;
      if (mv.x || mv.y) p.face = Math.atan2(mv.y, mv.x);
    } else {
      aiMove(p, dt);
    }
    p.x = clamp(p.x + p.vx * dt, PITCH.x + 14, PITCH.x + PITCH.w - 14);
    p.y = clamp(p.y + p.vy * dt, PITCH.y + 14, PITCH.y + PITCH.h - 14);
    // Bola menempel pada pemilik
    if (p.hasBall) {
      ball.x = p.x + Math.cos(p.face) * 21;
      ball.y = p.y + Math.sin(p.face) * 21;
      ball.vx = p.vx; ball.vy = p.vy; ball.z = 0; ball.vz = 0;
    }
  }
  // Ganti kontrol otomatis ke pemilik bola / pemain merah terdekat bola
  if (ball.owner && ball.owner.team === RED) state.controlled = ball.owner;
  else if (!ball.owner || ball.owner.team === BLU) {
    let best = null, bd = 1e9;
    for (const p of reds) {
      if (p.role === 'GK') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) state.controlled = best;
  }
}

function aiMove(p, dt) {
  const has = ball.owner === p;
  const myBall = ball.owner && ball.owner.team === p.team;
  const gx = oppGoalX(p.team);
  const ox = ownGoalX(p.team);
  if (p.role === 'GK') {
    // Kiper: jaga garis gawang, ikuti bola, menukik saat tembakan datang
    const tx = ox + (p.team === RED ? 22 : -22);
    const ty = clamp(ball.y, goalMouth().top - 46, goalMouth().bot + 46);
    const ballComing = (p.team === RED && ball.vx < -260) || (p.team === BLU && ball.vx > 260);
    const near = dist(ball.x, ball.y, p.x, p.y) < 170;
    if (ballComing && near && p.dive <= 0) { p.dive = 0.4; p.diveX = ball.x; p.diveY = ball.y; }
    if (p.dive > 0) {
      const a = angTo(p.x, p.y, p.diveX, p.diveY);
      p.vx = Math.cos(a) * 560; p.vy = Math.sin(a) * 560;
    } else {
      p.vx = (tx - p.x) * 6; p.vy = (ty - p.y) * 6;
      const s = Math.hypot(p.vx, p.vy), m = 210;
      if (s > m) { p.vx *= m / s; p.vy *= m / s; }
    }
    if (Math.hypot(p.vx, p.vy) > 20) p.face = Math.atan2(p.vy, p.vx);
    return;
  }
  if (has) {
    // Bawa bola ke gawang lawan, tembak kalau sudah dekat, oper kalau ditekan
    const dGoal = dist(p.x, p.y, gx, CENTER.y);
    const press = nearestOpp(p, 30);
    if (p.team === BLU && dGoal < 320 && Math.abs(p.y - CENTER.y) < 200) {
      const aimY = CENTER.y + (Math.random() - 0.5) * 60;
      doShoot(p, gx, aimY, 760);
      return;
    }
    if (p.team === RED && dGoal < 300 && Math.abs(p.y - CENTER.y) < 190) {
      const aimY = CENTER.y + (Math.random() - 0.5) * 60;
      doShoot(p, gx, aimY, 760);
      return;
    }
    if (press && Math.random() < 0.35) {
      const mate = nearestTeammate(p, p.team === RED ? 1 : -1, 0);
      if (mate) { doPass(p); return; }
    }
    const wob = Math.sin(state.time * 2.2 + p.id) * 60;
    const a = angTo(p.x, p.y, gx, CENTER.y + wob * 0.3);
    p.vx = Math.cos(a) * p.speed * 0.92;
    p.vy = Math.sin(a) * p.speed * 0.92;
    p.face = a;
    return;
  }
  if (myBall) {
    // Dukung: geser ke posisi formasi yang condong ke bola
    const tx = p.home.x + (ball.x - p.home.x) * 0.35;
    const ty = p.home.y + (ball.y - p.home.y) * 0.35;
    const a = angTo(p.x, p.y, tx, ty);
    const d = dist(p.x, p.y, tx, ty);
    const sp = clamp(d * 3, 0, p.speed * 0.8);
    p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
    if (d > 8) p.face = a;
    return;
  }
  // Bertahan: yang terdekat kejar bola, sisanya jaga zona
  let closest = null, bd = 1e9;
  for (const t of allPlayers()) {
    if (t.team !== p.team || t.role === 'GK') continue;
    const d = dist(t.x, t.y, ball.x, ball.y);
    if (d < bd) { bd = d; closest = t; }
  }
  if (closest === p) {
    const a = angTo(p.x, p.y, ball.x, ball.y);
    p.vx = Math.cos(a) * p.speed; p.vy = Math.sin(a) * p.speed;
    p.face = a;
  } else {
    const tx = p.home.x + (ball.x - p.home.x) * 0.3;
    const ty = p.home.y + (ball.y - p.home.y) * 0.3;
    const a = angTo(p.x, p.y, tx, ty);
    const d = dist(p.x, p.y, tx, ty);
    const sp = clamp(d * 3, 0, p.speed * 0.75);
    p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
    if (d > 8) p.face = a;
  }
}
function nearestOpp(p, range) {
  for (const t of allPlayers()) {
    if (t.team === p.team) continue;
    if (dist(t.x, t.y, p.x, p.y) < range) return t;
  }
  return null;
}

function updateBall(dt) {
  if (ball.owner) { trySteal(); return; }
  updateBallLoose(dt);
  // Ambil bola lepas
  const speed = Math.hypot(ball.vx, ball.vy);
  for (const p of allPlayers()) {
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < 24) {
      if (speed < 430) {
        p.hasBall = true; ball.owner = p; ball.lastTouch = p;
        ball.vx = 0; ball.vy = 0; ball.vz = 0;
        if (p.team === RED) state.controlled = p;
        return;
      } else if (p.role === 'GK' && d < 30) {
        // Tepis: bola memantul menjauh dari gawang
        const a = angTo(p.x, p.y, ball.x, ball.y) + (Math.random() - 0.5) * 0.7;
        ball.vx = Math.cos(a) * 420; ball.vy = Math.sin(a) * 420; ball.vz = 150;
        ball.lastTouch = p;
        sfxKick();
        return;
      } else {
        ball.vx *= -0.25; ball.vy *= 0.5;
      }
    }
  }
}
function updateBallLoose(dt) {
  const fr = Math.exp(-1.5 * dt);
  ball.vx *= fr; ball.vy *= fr;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz > 0) {
    ball.z += ball.vz * dt; ball.vz -= 950 * dt;
    if (ball.z <= 0) { ball.z = 0; ball.vz = Math.abs(ball.vz) > 120 ? -ball.vz * 0.35 : 0; }
  }
  const m = goalMouth();
  // Pantul atas/bawah
  if (ball.y < PITCH.y + 9) { ball.y = PITCH.y + 9; ball.vy = Math.abs(ball.vy) * 0.6; }
  if (ball.y > PITCH.y + PITCH.h - 9) { ball.y = PITCH.y + PITCH.h - 9; ball.vy = -Math.abs(ball.vy) * 0.6; }
  // Sisi kiri/kanan: gol hanya lewat mulut gawang, sisanya memantul
  if (ball.x < PITCH.x + 9) {
    if (ball.y > m.top && ball.y < m.bot) { /* lewat: dicek di checkGoal */ }
    else { ball.x = PITCH.x + 9; ball.vx = Math.abs(ball.vx) * 0.6; }
  }
  if (ball.x > PITCH.x + PITCH.w - 9) {
    if (ball.y > m.top && ball.y < m.bot) { /* lewat: dicek di checkGoal */ }
    else { ball.x = PITCH.x + PITCH.w - 9; ball.vx = -Math.abs(ball.vx) * 0.6; }
  }
}
function trySteal() {
  const owner = ball.owner;
  if (!owner || owner.shield > 0) return;
  for (const t of allPlayers()) {
    if (t.team === owner.team || t.shield > 0) continue;
    if (dist(t.x, t.y, owner.x, owner.y) < 17) {
      releaseBall(owner);
      const a = angTo(owner.x, owner.y, t.x, t.y);
      ball.vx = Math.cos(a) * 200; ball.vy = Math.sin(a) * 200;
      t.shield = 0.8;
      return;
    }
  }
}
function checkGoal() {
  if (ball.owner) return;
  const m = goalMouth();
  const inMouth = ball.y > m.top && ball.y < m.bot;
  if (!inMouth) return;
  let scorer = null;
  if (ball.x < PITCH.x - 2) scorer = BLU;
  else if (ball.x > PITCH.x + PITCH.w + 2) scorer = RED;
  if (!scorer) return;
  if (scorer === RED) state.score.mer++; else state.score.sam++;
  const minute = Math.max(1, Math.ceil((MATCH_LEN - state.clock) / 60 * 2));
  const who = ball.lastTouch && ball.lastTouch.team === scorer ? ball.lastTouch.num : (scorer === RED ? 10 : 10);
  state.scorers.push({ team: scorer === RED ? 'MER' : 'SAM', num: who, minute });
  state.goalBy = scorer;
  state.banner = scorer === RED ? 'GOOOL! MERAPI FC' : 'GOOOL! SAMUDRA FC';
  state.goalTimer = 2.4;
  state.flash = 1;
  state.mode = 'goal';
  sfxGoal();
}

// ---- Preset adegan untuk screenshot (?shot=start|play|goal|end) ----
function applyShotPreset() {
  const q = new URLSearchParams(window.location.search);
  const shot = q.get('shot');
  if (!shot) return;
  resetKickoff(RED);
  if (shot === 'start') {
    state.mode = 'title'; state.clock = MATCH_LEN;
  } else if (shot === 'play') {
    state.mode = 'play'; state.clock = 84;
    state.score = { mer: 1, sam: 0 };
    state.scorers = [{ team: 'MER', num: 10, minute: 1 }];
    const set = (p, x, y, face) => { p.x = x; p.y = y; p.face = face || 0; p.vx = 0; p.vy = 0; };
    set(reds[0], 108, 392); set(reds[1], 430, 250); set(reds[2], 430, 540);
    set(reds[3], 905, 300, 0); set(reds[4], 762, 382, 0);
    set(blues[0], 1172, 392, Math.PI); set(blues[1], 1005, 305, Math.PI); set(blues[2], 1015, 490, Math.PI);
    set(blues[3], 500, 320, Math.PI); set(blues[4], 742, 424, Math.PI);
    reds[4].hasBall = true; ball.owner = reds[4];
    ball.x = reds[4].x + 21; ball.y = reds[4].y;
    state.controlled = reds[4];
    state.shots = { mer: 4, sam: 2 }; state.poss = { mer: 34, sam: 22 };
  } else if (shot === 'goal') {
    state.mode = 'goal'; state.goalTimer = 2.4; state.goalBy = RED;
    state.banner = 'GOOOL! MERAPI FC'; state.flash = 0.5;
    state.score = { mer: 2, sam: 0 }; state.clock = 61;
    state.scorers = [{ team: 'MER', num: 10, minute: 1 }, { team: 'MER', num: 9, minute: 2 }];
    const set = (p, x, y, face) => { p.x = x; p.y = y; p.face = face || 0; p.vx = 0; p.vy = 0; };
    set(reds[0], 108, 392); set(reds[1], 430, 250); set(reds[2], 430, 540);
    set(reds[3], 1150, 380, 0); set(reds[4], 1085, 430, -0.6);
    set(blues[0], 1180, 432, Math.PI); blues[0].dive = 0.3; blues[0].diveX = 1210; blues[0].diveY = 392;
    set(blues[1], 1005, 305, Math.PI); set(blues[2], 1015, 490, Math.PI);
    set(blues[3], 500, 320, Math.PI); set(blues[4], 742, 424, Math.PI);
    ball.x = 1212; ball.y = 392; ball.z = 6; ball.vx = 0; ball.vy = 0;
    state.controlled = reds[3];
    state.shots = { mer: 6, sam: 3 }; state.poss = { mer: 41, sam: 28 };
  } else if (shot === 'end') {
    state.mode = 'fulltime'; state.clock = 0;
    state.score = { mer: 2, sam: 1 };
    state.scorers = [
      { team: 'MER', num: 10, minute: 1 },
      { team: 'SAM', num: 9, minute: 2 },
      { team: 'MER', num: 9, minute: 2 },
    ];
    const set = (p, x, y, face) => { p.x = x; p.y = y; p.face = face || 0; p.vx = 0; p.vy = 0; };
    set(reds[0], 108, 392); set(reds[1], 430, 250); set(reds[2], 430, 540);
    set(reds[3], 700, 340, 0); set(reds[4], 760, 440, 0.4);
    set(blues[0], 1172, 392, Math.PI); set(blues[1], 1005, 305, Math.PI); set(blues[2], 1015, 490, Math.PI);
    set(blues[3], 500, 320, Math.PI); set(blues[4], 520, 470, Math.PI);
    ball.x = CENTER.x; ball.y = CENTER.y;
    state.controlled = reds[4];
    state.shots = { mer: 9, sam: 7 }; state.poss = { mer: 68, sam: 52 };
  }
}

// ---- Rendering ----
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, 132);
  g.addColorStop(0, '#2b1b4d');
  g.addColorStop(0.55, '#7a3b6e');
  g.addColorStop(0.85, '#e8734a');
  g.addColorStop(1, '#ffb347');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 132);
  // Matahari rendah di ufuk
  const sun = ctx.createRadialGradient(980, 118, 4, 980, 118, 120);
  sun.addColorStop(0, 'rgba(255,236,170,0.95)');
  sun.addColorStop(0.35, 'rgba(255,178,92,0.55)');
  sun.addColorStop(1, 'rgba(255,178,92,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(830, 0, 300, 132);
  ctx.fillStyle = '#ffedb0';
  ctx.beginPath(); ctx.arc(980, 116, 17, 0, 6.29); ctx.fill();
  // Tribun + penonton
  ctx.fillStyle = '#241a33';
  ctx.fillRect(0, 62, W, 48);
  ctx.fillStyle = '#31244a';
  ctx.fillRect(0, 62, W, 5);
  for (const c of crowd) {
    const bob = Math.sin(state.time * 2 + c.bob) * 1.1;
    ctx.fillStyle = c.c;
    ctx.beginPath(); ctx.arc(c.x, c.y + bob, c.r, 0, 6.29); ctx.fill();
  }
  // Menara lampu sorot
  for (const tx of [150, 1130]) {
    ctx.strokeStyle = '#1c1426'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(tx, 66); ctx.lineTo(tx, 8); ctx.stroke();
    ctx.fillStyle = '#ffd23e';
    rr(tx - 26, 2, 52, 12, 4); ctx.fill();
    const glow = ctx.createRadialGradient(tx, 14, 2, tx, 14, 170);
    glow.addColorStop(0, 'rgba(255,214,130,0.34)');
    glow.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.moveTo(tx - 24, 14);
    ctx.lineTo(tx + 24, 14); ctx.lineTo(tx + 92, 132); ctx.lineTo(tx - 92, 132);
    ctx.closePath(); ctx.fill();
  }
}
function drawBoards() {
  const lists = [AD_TOP, AD_BOT];
  const ys = [110, 658];
  for (let row = 0; row < 2; row++) {
    const ads = lists[row], y = ys[row];
    const bw = W / ads.length;
    for (let i = 0; i < ads.length; i++) {
      ctx.fillStyle = i % 2 ? '#f5e6c8' : '#1d5c2e';
      ctx.fillRect(i * bw + 2, y, bw - 4, 20);
      ctx.fillStyle = i % 2 ? '#1d5c2e' : '#ffd23e';
      ctx.font = 'bold 12px "Trebuchet MS", Verdana, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ads[i], i * bw + bw / 2, y + 11);
    }
  }
}
function drawPitch() {
  // Rumput belang
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i % 2 ? '#2f8f3e' : '#2a7d36';
    ctx.fillRect(PITCH.x + (PITCH.w / 14) * i, PITCH.y, PITCH.w / 14 + 1, PITCH.h);
  }
  for (const s of speckles) {
    ctx.fillStyle = `rgba(0,0,0,${s.a})`;
    ctx.fillRect(s.x, s.y, 2, 2);
  }
  // Garis putih
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  ctx.beginPath(); ctx.moveTo(CENTER.x, PITCH.y); ctx.lineTo(CENTER.x, PITCH.y + PITCH.h); ctx.stroke();
  ctx.beginPath(); ctx.arc(CENTER.x, CENTER.y, 74, 0, 6.29); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath(); ctx.arc(CENTER.x, CENTER.y, 4, 0, 6.29); ctx.fill();
  // Kotak penalti + area gawang + busur
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + dir * 150), CENTER.y - 150, 150, 300);
    ctx.strokeRect(Math.min(x0, x0 + dir * 62), CENTER.y - 92, 62, 184);
    ctx.beginPath();
    ctx.arc(x0 + dir * 150, CENTER.y, 62, side === 0 ? -0.9 : Math.PI - 0.9, side === 0 ? 0.9 : Math.PI + 0.9);
    ctx.stroke();
    // Busur sudut
    for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 14, side === 0 ? (cy === PITCH.y ? 0 : -Math.PI / 2) : (cy === PITCH.y ? Math.PI / 2 : Math.PI), side === 0 ? (cy === PITCH.y ? Math.PI / 2 : 0) : (cy === PITCH.y ? Math.PI : Math.PI / 2));
      ctx.stroke();
    }
  }
  // Vignette lapangan
  const v = ctx.createRadialGradient(CENTER.x, CENTER.y, 320, CENTER.x, CENTER.y, 780);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = v;
  ctx.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
}
function drawGoals() {
  const m = goalMouth();
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.w;
    // Jaring
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(Math.min(x0, x0 + GOAL.depth), m.top, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= GOAL.depth; gx += 8) {
      ctx.beginPath(); ctx.moveTo(x0 + (side === 0 ? gx : -gx), m.top); ctx.lineTo(x0 + (side === 0 ? gx : -gx), m.bot); ctx.stroke();
    }
    for (let gy = m.top; gy <= m.bot; gy += 10) {
      ctx.beginPath(); ctx.moveTo(Math.min(x0, x0 + GOAL.depth), gy); ctx.lineTo(Math.max(x0, x0 + GOAL.depth), gy); ctx.stroke();
    }
    // Tiang + mistar
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5;
    const px = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    ctx.beginPath(); ctx.moveTo(px, m.top); ctx.lineTo(px, m.bot); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px, m.top); ctx.lineTo(x0, m.top); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px, m.bot); ctx.lineTo(x0, m.bot); ctx.stroke();
  }
}
function drawPlayer(p) {
  const team = p.team;
  const kit = p.role === 'GK' ? team.gk : team.kit;
  const dark = p.role === 'GK' ? '#8a6d1f' : team.kitDark;
  // Bayangan
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 13, 13, 5, 0, 0, 6.29); ctx.fill();
  // Cincin pemain yang dikendalikan
  if (p === state.controlled && state.mode === 'play') {
    const pulse = 3 + Math.sin(state.time * 6) * 1.2;
    ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 19 + pulse, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 30); ctx.lineTo(p.x - 6, p.y - 40); ctx.lineTo(p.x + 6, p.y - 40); ctx.closePath(); ctx.fill();
  }
  // Badan
  const g = ctx.createRadialGradient(p.x - 4, p.y - 5, 2, p.x, p.y, 15);
  g.addColorStop(0, kit); g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, 6.29); ctx.fill();
  ctx.strokeStyle = team.trim; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, 6.29); ctx.stroke();
  // Arah hadap
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + Math.cos(p.face) * 15, p.y + Math.sin(p.face) * 15); ctx.stroke();
  // Nomor
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 0.5);
}
function drawBall() {
  const shScale = clamp(1 - ball.z / 260, 0.55, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(ball.x, ball.y + 9, 9 * shScale, 3.6 * shScale, 0, 0, 6.29); ctx.fill();
  const by = ball.y - ball.z * 0.55;
  const g = ctx.createRadialGradient(ball.x - 3, by - 3, 1, ball.x, by, 9);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#c9c9c9');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(ball.x, by, 8, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(ball.x, by, 2.6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x - 5, by - 3, 1.6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x + 5, by + 2, 1.6, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(ball.x, by, 8, 0, 6.29); ctx.stroke();
}
function fmtClock(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}
function drawScoreboard() {
  const bw = 430, bh = 52, bx = (W - bw) / 2, by = 6;
  ctx.fillStyle = 'rgba(12,10,24,0.88)';
  rr(bx, by, bw, bh, 10); ctx.fill();
  ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
  rr(bx, by, bw, bh, 10); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // MER
  ctx.fillStyle = RED.kit;
  rr(bx + 10, by + 10, 64, 32, 6); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 17px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('MER', bx + 42, by + 27);
  // SAM
  ctx.fillStyle = BLU.kit;
  rr(bx + bw - 74, by + 10, 64, 32, 6); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText('SAM', bx + bw - 42, by + 27);
  // Skor + jam
  ctx.fillStyle = '#fff'; ctx.font = 'bold 26px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(`${state.score.mer} - ${state.score.sam}`, W / 2, by + 22);
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 13px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(`${fmtClock(state.clock)}  ·  SENJA DERBY`, W / 2, by + 43);
}
function drawAimGuide() {
  if (state.mode !== 'play' || !state.controlled || !state.controlled.hasBall) return;
  if (mouse.y < PITCH.y || mouse.y > PITCH.y + PITCH.h) return;
  ctx.strokeStyle = 'rgba(255,210,62,0.75)';
  ctx.lineWidth = 1.5; ctx.setLineDash([4, 6]);
  ctx.beginPath(); ctx.moveTo(ball.x, ball.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 9, 0, 6.29); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mouse.x - 13, mouse.y); ctx.lineTo(mouse.x + 13, mouse.y);
  ctx.moveTo(mouse.x, mouse.y - 13); ctx.lineTo(mouse.x, mouse.y + 13); ctx.stroke();
}
function drawBanner() {
  if (!state.banner) return;
  const pop = state.mode === 'goal' ? clamp(1.15 - state.goalTimer * 0.25, 0.9, 1.15) : 1;
  ctx.save();
  ctx.translate(W / 2, 300);
  ctx.scale(pop, pop);
  ctx.font = 'bold 74px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(20,10,5,0.85)';
  ctx.strokeText(state.banner, 0, 0);
  ctx.fillStyle = state.goalBy === RED ? '#ffb347' : '#7fd4ff';
  ctx.fillText(state.banner, 0, 0);
  ctx.restore();
}
function drawTitle() {
  ctx.fillStyle = 'rgba(10,6,20,0.60)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffb347';
  ctx.font = 'bold 84px "Trebuchet MS", Verdana, sans-serif';
  ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(20,10,5,0.9)';
  ctx.strokeText('SENJA STRIKERS', W / 2, 250);
  ctx.fillText('SENJA STRIKERS', W / 2, 250);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('Merapi FC  vs  Samudra FC', W / 2, 330);
  ctx.fillStyle = '#e8d9b0'; ctx.font = '20px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('Derby matahari terbenam · 2 menit · 5 lawan 5', W / 2, 372);
  ctx.fillStyle = '#9fd3ff'; ctx.font = '18px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('WASD / Panah gerak · Spasi oper · X tembak · Klik mouse tembak ke titik itu · Shift sprint', W / 2, 420);
  const blink = Math.sin(state.time * 4) > 0 ? 1 : 0.25;
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('— KLIK ATAU TEKAN SPASI UNTUK MULAI —', W / 2, 480);
  ctx.globalAlpha = 1;
}
function drawFulltime() {
  ctx.fillStyle = 'rgba(10,6,20,0.78)';
  ctx.fillRect(0, 0, W, H);
  const pw = 620, ph = 420, px = (W - pw) / 2, py = (H - ph) / 2;
  ctx.fillStyle = 'rgba(20,14,34,0.96)';
  rr(px, py, pw, ph, 16); ctx.fill();
  ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3;
  rr(px, py, pw, ph, 16); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffb347'; ctx.font = 'bold 44px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('FULL-TIME', W / 2, py + 52);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 58px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(`${state.score.mer}  -  ${state.score.sam}`, W / 2, py + 122);
  ctx.font = 'bold 20px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillStyle = RED.kit; ctx.fillText('MERAPI FC', W / 2 - 190, py + 122);
  ctx.fillStyle = BLU.kit; ctx.fillText('SAMUDRA FC', W / 2 + 190, py + 122);
  const winner = state.score.mer > state.score.sam ? 'Merapi FC menang derby senja!'
    : state.score.sam > state.score.mer ? 'Samudra FC menang derby senja!'
    : 'Imbang — derby senja tanpa pemenang!';
  ctx.fillStyle = '#e8d9b0'; ctx.font = '20px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(winner, W / 2, py + 172);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 17px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('PENCETAK GOL', W / 2, py + 212);
  ctx.font = '17px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillStyle = '#d8d8d8';
  const lines = state.scorers.length
    ? state.scorers.map((s) => `${s.team} #${s.num}  —  menit ${s.minute}`)
    : ['Tidak ada gol — pertahanan terlalu rapat!'];
  lines.forEach((ln, i) => ctx.fillText(ln, W / 2, py + 240 + i * 24));
  const tot = Math.max(1, state.poss.mer + state.poss.sam);
  const pm = Math.round((state.poss.mer / tot) * 100);
  ctx.fillStyle = '#9fd3ff'; ctx.font = '16px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(`Tembakan  MER ${state.shots.mer} - ${state.shots.sam} SAM    ·    Penguasaan bola  MER ${pm}% - ${100 - pm}% SAM`, W / 2, py + 330);
  const blink = Math.sin(state.time * 4) > 0 ? 1 : 0.3;
  ctx.globalAlpha = blink;
  ctx.fillStyle = '#ffd23e'; ctx.font = 'bold 20px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('Tekan R untuk main lagi', W / 2, py + 378);
  ctx.globalAlpha = 1;
}
function drawPaused() {
  ctx.fillStyle = 'rgba(10,6,20,0.6)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 44px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('JEDA — tekan P untuk lanjut', W / 2, H / 2);
}
function render() {
  ctx.clearRect(0, 0, W, H);
  drawSky();
  drawPitch();
  drawGoals();
  drawBoards();
  for (const p of allPlayers()) drawPlayer(p);
  drawBall();
  drawAimGuide();
  drawScoreboard();
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${state.flash * 0.12})`;
    ctx.fillRect(0, 0, W, H);
  }
  drawBanner();
  if (state.mode === 'title') drawTitle();
  else if (state.mode === 'fulltime') drawFulltime();
  else if (state.mode === 'paused') drawPaused();
}

// ---- Loop utama ----
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}
resetKickoff(RED);
applyShotPreset();
requestAnimationFrame(loop);
