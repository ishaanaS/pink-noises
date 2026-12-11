/* ---------- SETTINGS: ---------- */
const CONFIG = {
  // audio file not pakka yet so change later
  audioFile: null,
  keepSynthWithFile: false, // true = play the synth on top of your file

  maxVolume: 0.8,      // 0–1
  rampSeconds: 150,    // time until full chaos, even if the reader doesn't scroll
  swarmStartsAt: 0.25, // intensity at which the ants appear (0–1)
  popupsStartAt: 0.08,

  distractions: {
    glitch: true,  // text breaking
    popups: true,  // pop-up links
    swarm: true,   // bugs bruh
  },

  popupTexts: [
    "Print",
    "(copy to clipboard)",
    "Did you hear that?",
    "You have 1 new notification",
    "Download",
    "WIN 200 FREE SPINS",
    "JACKPOT x3",
    "Are you still listening?",
    "SAVE",
    "HOT DEALS",
    "Congratulations! YOU WON!"
  ],

  // keys 0–9 to force intensity (0 = calm, 9 = full).
  // r key to go back to normal.
  debugKeys: true,
};

/* -------- ---------- */
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* ---------- state ---------- */
let intensity = 0;
let override = null;
let startTime = 0;
let muted = false;

function targetIntensity() {
  if (override !== null) return override;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const scroll = maxScroll > 0 ? window.scrollY / maxScroll : 0;
  const time = (performance.now() - startTime) / 1000 / CONFIG.rampSeconds;
  return clamp01(Math.max(scroll, time));
}
// break text

const GLYPHS = "█▓▒░#%&$@*/\\|<>~=+";
let words = [];

function wrapWords(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  nodes.forEach((node) => {
    if (!node.textContent.trim()) return;
    const frag = document.createDocumentFragment();
    node.textContent.split(/(\s+)/).forEach((part) => {
      if (!part) return;
      if (/^\s+$/.test(part)) {
        frag.appendChild(document.createTextNode(part));
      } else {
        const span = document.createElement("span");
        span.className = "w";
        span.textContent = part;
        span.dataset.t = part;
        frag.appendChild(span);
      }
    });
    node.parentNode.replaceChild(frag, node);
  });

  return Array.from(root.querySelectorAll(".w"));
}

function randomVisibleWord() {
  for (let i = 0; i < 15; i++) {
    const w = pick(words);
    const r = w.getBoundingClientRect();
    if (r.bottom > 0 && r.top < window.innerHeight) return w;
  }
  return null;
}

function scramble(w) {
  const chance = 0.3 + intensity * 0.6;
  w.textContent = Array.from(w.dataset.t)
    .map((c) => (Math.random() < chance ? pick(GLYPHS) : c))
    .join("");
}

function restore(w) {
  w.classList.remove("shift", "stretch", "fade", "smear");
  w.textContent = w.dataset.t;
}

function glitchBurst(big) {
  if (!CONFIG.distractions.glitch || !words.length) return;

  const count = Math.round(1 + intensity * intensity * 30 + (big ? 40 : 0));
  const amount = 2 + intensity * 30; // how far words get thrown (px)

  for (let i = 0; i < count; i++) {
    const w = randomVisibleWord();
    if (!w) return;

    const r = Math.random();
    if (r < 0.45) {
      w.style.setProperty("--dx", rand(-amount, amount) + "px");
      w.style.setProperty("--dy", rand(-amount * 0.6, amount * 0.6) + "px");
      w.style.setProperty("--rot", rand(-intensity * 30, intensity * 30) + "deg");
      w.classList.add("shift");
    } else if (r < 0.7) {
      scramble(w);
    } else if (r < 0.82) {
      w.style.setProperty("--ls", rand(0.1, 0.3 + intensity) + "em");
      w.classList.add("stretch");
    } else if (r < 0.92) {
      w.classList.add("smear");
    } else {
      w.classList.add("fade");
    }

    // At high intensity some words never come back: the damage accumulates.
    if (Math.random() < intensity * intensity * 0.2) continue;

    const hold = 150 + Math.random() * 400 + intensity * 1500;
    setTimeout(() => restore(w), hold);
  }
}

/* pop up */
const popLayer = document.getElementById("popups");

function spawnPopup() {
  if (!CONFIG.distractions.popups) return;
  const maxPopups = 2 + Math.floor(intensity * 22);
  if (popLayer.children.length >= maxPopups) return;

  const el = document.createElement("div");
  el.className = "popup " + (Math.random() < 0.4 ? "link" : "box");

  const a = document.createElement("a");
  a.href = "#";
  a.textContent = pick(CONFIG.popupTexts);

  const x = document.createElement("button");
  x.className = "x";
  x.setAttribute("aria-label", "close");
  x.textContent = "×";

  el.append(a, x);
  popLayer.appendChild(el);

  const w = el.offsetWidth;
  const h = el.offsetHeight;
  el.style.left = rand(8, Math.max(8, window.innerWidth - w - 8)) + "px";
  el.style.top = rand(8, Math.max(8, window.innerHeight - h - 60)) + "px";
  el.style.setProperty("--rot", rand(-5, 5) + "deg");

  // close one makes another
  x.addEventListener("click", (e) => {
    e.preventDefault();
    closePopup(el, true);
  });

  // lead nowhere but to more links.
  a.addEventListener("click", (e) => {
    e.preventDefault();
    Sound.coin();
    spawnPopup();
    spawnPopup();
  });

  setTimeout(() => closePopup(el, false), 4000 + Math.random() * 6000 + intensity * 10000);
}

function closePopup(el, byUser) {
  if (!el.isConnected || el.classList.contains("out")) return;
  el.classList.add("out");
  setTimeout(() => el.remove(), 200);
  if (byUser && intensity > 0.5 && Math.random() < intensity) {
    setTimeout(spawnPopup, 300);
  }
}

/* ant  */
const canvas = document.getElementById("swarm");
const ctx = canvas.getContext("2d");
let W = 0, H = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
window.addEventListener("pointermove", (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
});

const blot = { x: W / 2, y: H / 2, r: 0, kick: 0 };
const ants = [];
const INK = "#15110d";

function makeAnt() {
  const side = Math.floor(Math.random() * 4);
  let x, y;
  if (side === 0) { x = Math.random() * W; y = -10; }
  else if (side === 1) { x = W + 10; y = Math.random() * H; }
  else if (side === 2) { x = Math.random() * W; y = H + 10; }
  else { x = -10; y = Math.random() * H; }

  return {
    x, y,
    a: Math.random() * Math.PI * 2,   // heading
    sp: rand(0.6, 1.6),               // speed
    orbit: rand(-8, 30),              // distance from blot edge
    theta: Math.random() * Math.PI * 2, // position around the blot
    dir: Math.random() < 0.5 ? -1 : 1,
    phase: Math.random() * 10,        // leg animation
    size: rand(0.8, 1.35),
  };
}

function drawAnt(ant) {
  ctx.save();
  ctx.translate(ant.x, ant.y);
  ctx.rotate(ant.a);
  ctx.scale(ant.size, ant.size);

  const s = Math.sin(ant.phase) * 2;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    const lx = i * 2.2;
    const swing = i === 0 ? s : -s;
    ctx.moveTo(lx, 0); ctx.lineTo(lx + swing - 1, -5);
    ctx.moveTo(lx, 0); ctx.lineTo(lx - swing - 1, 5);
  }
  ctx.moveTo(4, 0); ctx.lineTo(7, -2.2);
  ctx.moveTo(4, 0); ctx.lineTo(7, 2.2);
  ctx.stroke();

  ctx.beginPath(); ctx.ellipse(-4.5, 0, 3.3, 2.1, 0, 0, Math.PI * 2); ctx.fill(); // abdomen
  ctx.beginPath(); ctx.ellipse(0, 0, 1.9, 1.2, 0, 0, Math.PI * 2); ctx.fill();    // mid part keeps it from separating 
  ctx.beginPath(); ctx.ellipse(3, 0, 1.6, 1.4, 0, 0, Math.PI * 2); ctx.fill();    // head- possibly change shape 
  ctx.restore();
}

function drawBlot(t) {
  const n = 80;
  const r0 = blot.r * (1 + blot.kick * 0.04);
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const wobble =
      Math.sin(ang * 3 + t * 0.3) * 0.04 +
      Math.sin(ang * 7 + t * 0.6) * 0.035 +
      Math.sin(ang * 13 - t * 0.9) * 0.025;
    const r = r0 * (1 + wobble);
    const x = blot.x + Math.cos(ang) * r;
    const y = blot.y + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.fill();
}

function updateSwarm(dt, t) {
  const f = dt * 60; // frame-rate independent factor
  const start = CONFIG.swarmStartsAt;
  const level = intensity > start ? (intensity - start) / (1 - start) : 0;

  // the blot grows and lazily follows the cursor
  const targetR = level * 60;
  blot.r += (targetR - blot.r) * 0.01 * f;
  blot.x += (pointer.x - blot.x) * 0.012 * f;
  blot.y += (pointer.y - blot.y) * 0.012 * f;
  blot.kick *= 0.9;

  // ants arrive from the edges of the screen
  const wanted = Math.floor(level * 700);
  if (ants.length < wanted && Math.random() < 0.6) ants.push(makeAnt());
  if (ants.length > wanted) ants.pop();

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;

  // if (blot.r > 1) drawBlot(t);

  for (const ant of ants) {
    ant.theta += 0.01 * ant.dir * f;
    const tx = blot.x + Math.cos(ant.theta) * (blot.r + ant.orbit);
    const ty = blot.y + Math.sin(ant.theta) * (blot.r + ant.orbit);

    let diff = Math.atan2(ty - ant.y, tx - ant.x) - ant.a;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    ant.a += diff * 0.08 * f + rand(-0.25, 0.25) * f; // jittery, ant-like

    const dist = Math.hypot(tx - ant.x, ty - ant.y);
    const speed = ant.sp * (1.2 + intensity * 2) * (dist < 6 ? 0.3 : 1);
    ant.x += Math.cos(ant.a) * speed * f;
    ant.y += Math.sin(ant.a) * speed * f;
    ant.phase += 0.4 * speed * f;

    drawAnt(ant);
  }
}

/* sound */
const Sound = {
  ctx: null,
  master: null,
  synthBus: null,
  noiseGain: null,
  noiseFilter: null,
  file: null,
  step: 0,

  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);

    this.synthBus = this.ctx.createGain();
    this.synthBus.connect(this.master);

    // background noise bed: casino air, static, crowd
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    this.noiseFilter = this.ctx.createBiquadFilter();
    this.noiseFilter.type = "bandpass";
    this.noiseFilter.frequency.value = 400;
    this.noiseFilter.Q.value = 0.8;

    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0;

    noise.connect(this.noiseFilter).connect(this.noiseGain).connect(this.synthBus);
    noise.start();

    // personal audio file badd me 
    if (CONFIG.audioFile) {
      this.file = new Audio(CONFIG.audioFile);
      this.file.loop = true;
      this.file.volume = 0;
      this.file.play().catch(() => console.warn("Could not play", CONFIG.audioFile));
      if (!CONFIG.keepSynthWithFile) this.synthBus.gain.value = 0;
    }

    this.schedule();
  },

  setLevel(i) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const v = muted ? 0 : CONFIG.maxVolume * Math.pow(i, 1.3);
    this.master.gain.setTargetAtTime(v, now, 0.3);
    this.noiseGain.gain.setTargetAtTime(0.04 + i * i * 0.25, now, 0.5);
    this.noiseFilter.frequency.setTargetAtTime(300 + i * 3500, now, 0.5);
    if (this.file) {
      this.file.volume = Math.min(1, v);
      this.file.playbackRate = 1 + i * 0.25; // speeds up as it gets louder
    }
  },

  // the "beat": gets faster as intensity rises; each beat also breaks the text
  schedule() {
    const gap = 650 - intensity * 560 + Math.random() * 60;
    setTimeout(() => {
      this.beat();
      this.schedule();
    }, gap);
  },

  beat() {
    const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
    const octave = Math.random() < intensity * 0.3 ? 2 : 1;
    this.blip(scale[this.step++ % scale.length] * octave, "square", 0.09);
    if (Math.random() < 0.15 + intensity * 0.4) this.coin();
    if (intensity > 0.65 && Math.random() < 0.05) {
      this.jackpot();
      onBeat(true);
    } else {
      onBeat(false);
    }
  },

  blip(freq, type, dur, delay = 0, vol = 0.12) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.synthBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  },

  coin() {
    const base = rand(1800, 2600);
    this.blip(base, "triangle", 0.12, 0, 0.08);
    this.blip(base * 1.5, "triangle", 0.18, 0.06, 0.07);
  },

  jackpot() {
    const notes = [784, 988, 1175, 1568];
    for (let i = 0; i < 12; i++) {
      this.blip(notes[i % 4] * (i > 7 ? 2 : 1), "square", 0.07, i * 0.055, 0.1);
    }
  },
};

function onBeat(big) {
  glitchBurst(big);
  blot.kick = big ? 3 : 1;
}

/* meter */
const meterText = document.getElementById("meter-text");
const muteBtn = document.getElementById("mute");

function updateMeter() {
  const n = Math.round(intensity * 20);
  meterText.textContent = "VOL [" + "#".repeat(n) + ".".repeat(20 - n) + "]";
}

muteBtn.addEventListener("click", () => {
  muted = !muted;
  muteBtn.textContent = muted ? "unmute" : "mute";
});

if (CONFIG.debugKeys) {
  window.addEventListener("keydown", (e) => {
    if (/^[0-9]$/.test(e.key)) override = Number(e.key) / 9;
    if (e.key === "r" || e.key === "R") override = null;
  });
}

/* lopp */
let last = performance.now();
let levelTimer = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  intensity += (targetIntensity() - intensity) * Math.min(1, dt * 0.8);

  levelTimer += dt;
  if (levelTimer > 0.1) {
    Sound.setLevel(intensity);
    levelTimer = 0;
  }

  if (intensity > CONFIG.popupsStartAt && Math.random() < Math.pow(intensity, 1.6) * 2.5 * dt) {
    spawnPopup();
  }

  if (CONFIG.distractions.swarm) updateSwarm(dt, now / 1000);

  updateMeter();
  requestAnimationFrame(frame);
}

/* start */
words = wrapWords(document.getElementById("text"));

document.getElementById("start").addEventListener("click", () => {
  document.getElementById("intro").classList.add("hidden");
  document.body.classList.remove("locked");
  startTime = performance.now();
  Sound.init();
  if (Sound.ctx.state === "suspended") Sound.ctx.resume();
  requestAnimationFrame(frame);
});