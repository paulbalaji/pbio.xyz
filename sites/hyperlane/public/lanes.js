const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const motion = document.getElementById("motion");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let running = !reducedMotion.matches;
let t = 0,
  dx = 0,
  dy = 0,
  x = 0,
  y = 0,
  last = 0,
  frame;
let visible = true;
function draw(now = 0) {
  if (running && visible && !document.hidden) frame = requestAnimationFrame(draw);
  if (now && now - last < 32) return;
  if (now && last) t += Math.min(64, now - last) / 1000;
  last = now;
  x += (dx - x) * 0.06;
  y += (dy - y) * 0.06;
  const w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.scale(w / 680, h / 440);
  const cx = 340 + x * 90,
    cy = 220 + y * 60;
  // Parallel lanes of moving binary digits, with a pulse travelling along each lane.
  ctx.font = "11px Space,monospace";
  ctx.fillStyle = "#f6caff";
  for (let row = 0; row < 17; row++) {
    const v = 24 * row + 28;
    const speed = 32 + ((row * 43) % 76);
    const head = ((row * 137 + t * speed) % 860) - 50;
    for (let col = 0; col < 35; col++) {
      const u = col * 20;
      const depth = 1 - Math.min(1, Math.hypot((u - cx) / 350, (v - cy) / 260));
      if (depth <= 0) continue;
      const pulse = Math.max(0, 1 - Math.abs(head - u) / 100);
      ctx.globalAlpha = depth * (0.13 + 0.85 * pulse);
      ctx.fillText(
        Math.cos(row * 27 + col * 11 + Math.floor(t + (row * col) / 11)) > 0 ? "1" : "0",
        u,
        v,
      );
    }
  }
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 210; i++) {
    const u = (i * 193 + t * (18 + (i % 49))) % 680,
      v = (i * i * 1.38 + i * 13.3) % 440;
    const intensity = Math.sin((Math.PI * u) / 680) ** 2 * Math.sin((Math.PI * v) / 440);
    const size = i % 7 === 0 ? 2 : 1;
    ctx.fillStyle = "#fabeff";
    ctx.globalAlpha = intensity * (0.4 + 0.32 * Math.sin(t * 1.5 + i));
    ctx.fillRect(u, v, size, size);
    if (i % 8) continue;
    const light = ctx.createLinearGradient(u - 115, 0, u, 0);
    light.addColorStop(0, "#690dff00");
    light.addColorStop(1, "#e488ff");
    ctx.globalAlpha = intensity * 0.85;
    ctx.fillStyle = light;
    ctx.fillRect(u - 115, v, 115, 1.2);
    ctx.fillRect(u - 1, v - 1, 2, 3);
  }
  ctx.fillStyle = "#f4c5ff";
  for (const [u, v] of [
    [150, 100],
    [520, 340],
    [110, 292],
    [570, 148],
    [325, 45],
  ]) {
    ctx.globalAlpha = 0.7 + Math.sin(t * 1.7 + u) * 0.3;
    ctx.fillRect(u - 6, v, 13, 1);
    ctx.fillRect(u, v - 6, 1, 13);
  }
  ctx.restore();
}
new ResizeObserver(() => {
  const scale = Math.min(2, devicePixelRatio);
  canvas.width = Math.round(canvas.clientWidth * scale);
  canvas.height = Math.round(canvas.clientHeight * scale);
  cancelAnimationFrame(frame);
  draw();
}).observe(canvas);
canvas.addEventListener("pointermove", (e) => {
  dx = e.offsetX / canvas.clientWidth - 0.5;
  dy = e.offsetY / canvas.clientHeight - 0.5;
});
canvas.addEventListener("pointerleave", () => {
  dx = dy = 0;
});
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  cancelAnimationFrame(frame);
  draw();
}).observe(canvas);
function playback() {
  motion.textContent = running ? "Ⅱ" : "▶";
  motion.title = running ? "Pause animation" : "Play animation";
  motion.setAttribute("aria-label", motion.title);
  cancelAnimationFrame(frame);
  draw();
}
document.addEventListener("visibilitychange", () => {
  cancelAnimationFrame(frame);
  if (!document.hidden && running && visible) draw();
});
reducedMotion.addEventListener("change", () => {
  if (reducedMotion.matches) {
    running = false;
    playback();
  }
});
motion.addEventListener("click", () => {
  running = !running;
  playback();
});
playback();

// Play once on a visible tab. The unfragmented icon is the static fallback.
window.addEventListener(
  "load",
  () => {
    const icon = document.querySelector('link[rel="icon"]');
    const base = icon.href;
    const frames = "abcd";
    let next = 0;
    function advance() {
      if (document.hidden || reducedMotion.matches || next === frames.length) {
        icon.href = base;
        return;
      }
      icon.href = base + "#" + frames[next++];
      setTimeout(advance, 180);
    }
    if (!document.hidden && !reducedMotion.matches) advance();
  },
  { once: true },
);
