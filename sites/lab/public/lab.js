import { copyLink } from "./share.js";
const $ = (id) => document.getElementById(id);
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d", { alpha: false });
const { sin, cos, PI } = Math;
const modes = {
  flow: {
    title: "Flow field",
    text: "Thousands of particles follow a shifting current. Drag to bend their paths around a small vortex.",
    labels: ["Turbulence", "Trail length", "Speed"],
    defaults: [48, 71, 46],
    palette: 0,
    draw: flow,
  },
  moire: {
    title: "Moiré",
    text: "Two sets of rings overlap. Their spacing creates a third pattern that moves as you pull the centres apart.",
    labels: ["Ring density", "Ripple", "Speed"],
    defaults: [38, 24, 32],
    palette: 1,
    draw: moire,
  },
  harmonograph: {
    title: "Harmonograph",
    text: "Four pendulums draw a single line. Tune the frequencies and drag to shift the phase of the two axes.",
    labels: ["Frequency ratio", "Damping", "Speed"],
    defaults: [50, 22, 34],
    palette: 2,
    draw: harmonograph,
  },
};
const palettes = [
  ["Ember", "#ef4429", "#ff8263", "#ffd495"],
  ["Lagoon", "#1c86cf", "#2bdfa7", "#ccffee"],
  ["Orchid", "#7452ed", "#cf7dec", "#ffb4b9"],
  ["Ice", "#6c74bb", "#acc0ed", "#ffffff"],
];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let playing = false,
  mode,
  params,
  tone,
  seed,
  x,
  y,
  width,
  height,
  time = 0,
  particles = [],
  frame,
  lastFrame = 0,
  pending;
const bg = "#09090c";
const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
const rgb = (i) => palettes[tone][i + 1];
function getNumber(query, name, fallback, min, max) {
  const raw = query.get(name);
  if (!/^\d{1,6}(?:\.\d{1,6})?$/.test(raw)) return fallback;
  const value = Number(raw);
  return value >= min && value <= max ? value : fallback;
}
function setup() {
  playing = false;
  const [key, settings] = (location.hash.length <= 256 ? location.hash.slice(1) : "").split("?");
  mode = Object.hasOwn(modes, key) ? key : "flow";
  const spec = modes[mode];
  const query = new URLSearchParams(settings);
  seed = Math.round(getNumber(query, "seed", 314, 1, 9999));
  tone = Math.round(getNumber(query, "palette", spec.palette, 0, 3));
  x = getNumber(query, "x", 50, 0, 100) / 100;
  y = getNumber(query, "y", 50, 0, 100) / 100;
  params = spec.defaults.map((def, i) => Math.round(getNumber(query, "p" + i, def, 1, 100)));
  document.title = spec.title + " · Lab";
  document.querySelectorAll("nav a").forEach((a) => {
    if (a.hash === "#" + mode) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  $("title").textContent = spec.title;
  $("about").textContent = spec.text;
  $("sliders").replaceChildren();
  spec.labels.forEach((name, i) => {
    const wrap = document.createElement("div");
    wrap.innerHTML =
      '<label for="p' +
      i +
      '">' +
      name +
      '<output for="p' +
      i +
      '"></output></label><input min="1" max="100" type="range" id="p' +
      i +
      '">';
    const input = wrap.querySelector("input");
    input.value = params[i];
    function update() {
      params[i] = Number(input.value);
      input.style.setProperty("--pct", params[i] + "%");
      wrap.querySelector("output").textContent =
        mode === "harmonograph" && i === 0 ? (1 + params[i] / 50).toFixed(2) + " : 1" : params[i];
    }
    input.addEventListener("input", () => {
      update();
      change();
    });
    update();
    $("sliders").append(wrap);
  });
  paintPalette();
  showCentre();
  updatePlay();
  redraw(getNumber(query, "t", 0, 0, 86400));
}
function paintPalette() {
  Array.from($("palette").children).forEach((b, i) =>
    b.setAttribute("aria-pressed", String(i === tone)),
  );
}
palettes.forEach(([label, ...colors], i) => {
  const b = document.createElement("button");
  b.title = label;
  b.setAttribute("aria-label", label);
  for (const color of colors) {
    const stripe = document.createElement("span");
    stripe.style.background = color;
    b.append(stripe);
  }
  b.addEventListener("click", () => {
    tone = i;
    paintPalette();
    redraw();
  });
  $("palette").append(b);
});
function resize() {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const ratio = Math.min(2, devicePixelRatio, 2000 / Math.max(w, h));
  if (width === Math.round(w * ratio) && height === Math.round(h * ratio)) return;
  width = canvas.width = Math.round(w * ratio);
  height = canvas.height = Math.round(h * ratio);
  redraw(time);
}
function redraw(at = 0) {
  cancelAnimationFrame(pending);
  time = at;
  $("seed").textContent = "SEED " + String(seed).padStart(4, "0");
  if (!width || !height) return;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  if (mode === "flow") {
    let state = seed;
    const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
    particles = Array.from(
      { length: clamp(Math.round((width * height) / 440), 1300, 4400) },
      () => [random() * width, random() * height, Math.floor(random() * 120), random()],
    );
    for (let i = 0; i < 68; i++) flow();
  } else modes[mode].draw();
}
function change() {
  if (playing) return;
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => redraw(time));
}
function flow() {
  const scale = Math.min(width, height);
  const [a, b] = params;
  const scaleFactor = (1.5 + a / 16) / scale;
  const d = scale * 0.0035;
  const t = time * 0.32 + seed * 0.24;
  ctx.fillStyle = "rgba(9,9,12," + (0.075 - b * 0.00062) + ")";
  ctx.fillRect(0, 0, width, height);
  ctx.lineWidth = Math.max(1, scale / 1040);
  for (let group = 0; group < 3; group++) {
    ctx.beginPath();
    for (let i = group; i < particles.length; i += 3) {
      const p = particles[i];
      const dx = p[0] - x * width,
        dy = p[1] - y * height;
      const u = dx * scaleFactor,
        v = dy * scaleFactor;
      const theta =
        1.9 * sin(u + sin(1.2 * v + t)) + 1.4 * cos(v - u * 0.7 - t) + 0.4 * sin(2 * u + 2 * v + t);
      const vortex = 1.8 * Math.exp((-8 * (dx * dx + dy * dy)) / (scale * scale));
      const length = d * (0.55 + p[3]);
      ctx.moveTo(p[0], p[1]);
      p[0] += length * (cos(theta) - vortex * v);
      p[1] += length * (sin(theta) + vortex * u);
      ctx.lineTo(p[0], p[1]);
      if (++p[2] >= 120 || p[0] < 0 || p[0] > width || p[1] < 0 || p[1] > height) {
        p[0] = ((p[3] * 835.31 + i * 0.235 + time * 0.1) % 1) * width;
        p[1] = ((p[3] * 278.91 + i * 0.167 + time * 0.173) % 1) * height;
        p[2] = 0;
      }
    }
    ctx.strokeStyle = rgb(group) + (group === 2 ? "8c" : "c9");
    ctx.stroke();
  }
}
function moire() {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min(width, height);
  const step = scale / (30 + params[0] * 0.96);
  const t = time * 0.31 + seed;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let j = 0; j < 2; j++) {
    ctx.strokeStyle = rgb(j) + "bb";
    ctx.lineWidth = step * 0.31;
    const cx = j ? width * (x + 0.075 * cos(t)) : width * 0.43,
      cy = j ? height * (y + 0.09 * sin(t)) : height * 0.5;
    const max = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
    ctx.beginPath();
    for (let r = step; r <= max + step * 4; r += step) {
      const amp = params[1] * 0.00036 * scale * Math.min(1, (r / scale) * 5);
      const f = (r / scale) * 7 + t * (j ? 1 : -1);
      ctx.moveTo(cx + r + amp * sin(f), cy);
      for (let k = 1; k <= 220; k++) {
        const q = (k * 2 * PI) / 220;
        const rad = r + amp * sin(q * (j ? 4 : 5) + f);
        ctx.lineTo(cx + rad * cos(q), cy + rad * sin(q));
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}
function harmonograph() {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  const r = Math.min(width, height) * 0.225;
  const phase = time * 0.22 + seed * 0.14;
  const ratio = 1 + params[0] / 50;
  const fade = params[1] * 0.00003;
  const grad = ctx.createLinearGradient(width / 2 - r * 2, 0, width / 2 + r * 2, 0);
  grad.addColorStop(0, rgb(0));
  grad.addColorStop(0.5, rgb(1));
  grad.addColorStop(1, rgb(2));
  ctx.lineWidth = Math.max(0.8, r / 225);
  ctx.strokeStyle = grad;
  ctx.beginPath();
  for (let i = 0; i < 18000; i++) {
    const t = i * 0.024,
      amp = r * Math.exp(-t * fade);
    const a = sin(t + phase) + sin(t * (ratio + 0.007) + x * PI * 2);
    const b = cos(t * 1.009 + y * PI * 2) + sin(t * ratio - phase * 0.63);
    ctx.lineTo(width / 2 + a * amp, height / 2 + b * amp);
  }
  ctx.stroke();
}
function tick(now) {
  if (!playing) return;
  if (width && height && now - lastFrame >= 32) {
    const speed = params[2] * 0.024;
    time += Math.min(60, now - lastFrame) * 0.001 * speed;
    if (mode === "flow") {
      const n =
        Math.floor(time * 60) -
        Math.floor((time - Math.min(60, now - lastFrame) * 0.001 * speed) * 60);
      for (let i = 0; i < Math.min(4, n); i++) flow();
    } else modes[mode].draw();
    lastFrame = now;
  }
  frame = requestAnimationFrame(tick);
}
function updatePlay() {
  cancelAnimationFrame(frame);
  $("status").textContent = playing ? "LIVE" : "PAUSED";
  $("status").classList.toggle("paused", !playing);
  $("play").textContent = playing ? "Ⅱ  Pause" : "▶  Play";
  if (playing) {
    lastFrame = performance.now();
    frame = requestAnimationFrame(tick);
  }
}
$("play").addEventListener("click", () => {
  playing = !playing;
  updatePlay();
});
$("shuffle").addEventListener("click", () => {
  seed = ((seed + Math.floor(Math.random() * 9998)) % 9999) + 1;
  redraw();
});
$("save").addEventListener("click", () => {
  const a = document.createElement("a");
  a.download = mode + "-" + seed + ".png";
  a.href = canvas.toDataURL();
  a.click();
});
$("reset").addEventListener("click", () => {
  history.replaceState(null, "", "#" + mode);
  setup();
});
$("share").addEventListener("click", () => {
  playing = false;
  updatePlay();
  const query = new URLSearchParams({
    t: time.toFixed(6),
    seed,
    palette: tone,
    x: (x * 100).toFixed(4),
    y: (y * 100).toFixed(4),
  });
  params.forEach((p, i) => query.set("p" + i, p));
  copyLink(mode + "?" + query);
});
function showCentre() {
  $("coords").textContent = `X ${Math.round(x * 100)}%   Y ${Math.round(y * 100)}%`;
}
function drag(e) {
  const r = canvas.getBoundingClientRect();
  x = clamp((e.clientX - r.left) / r.width, 0, 1);
  y = clamp((e.clientY - r.top) / r.height, 0, 1);
  showCentre();
  change();
}
canvas.addEventListener("pointerdown", (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  drag(e);
});
canvas.addEventListener("pointermove", (e) => {
  if (canvas.hasPointerCapture(e.pointerId)) drag(e);
});
canvas.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    if (!e.repeat) $("play").click();
    return;
  }
  if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  x = clamp(x + 0.04 * ((e.key === "ArrowRight") - (e.key === "ArrowLeft")), 0, 1);
  y = clamp(y + 0.04 * ((e.key === "ArrowDown") - (e.key === "ArrowUp")), 0, 1);
  showCentre();
  change();
});
reduced.addEventListener("change", (e) => {
  if (e.matches) {
    playing = false;
    updatePlay();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    playing = false;
    updatePlay();
  }
});
window.addEventListener("hashchange", setup);
setup();
new ResizeObserver(resize).observe(canvas);
