const $ = (sel) => document.querySelector(sel);
const articles = [...document.querySelectorAll("article")];
const buttons = document.querySelectorAll(".filters button");
const input = $("input");
let category = "All";
function filter() {
  const term = input.value.trim().toLowerCase();
  let shown = 0;
  for (const card of articles) {
    const matches = category === "All" || category === card.dataset.kind;
    const keywords = [
      card.id,
      card.textContent,
      card.dataset.kind,
      card.querySelector(".source").href,
    ]
      .join(" ")
      .toLowerCase();
    card.hidden = !(matches && keywords.includes(term));
    if (!card.hidden) shown++;
  }
  for (const button of buttons)
    button.setAttribute("aria-pressed", String(button.dataset.category === category));
  $("#result").textContent = shown + " project" + (shown === 1 ? "" : "s");
  $("#empty").hidden = shown !== 0;
}
$(".toolbar").hidden = false;
input.addEventListener("input", filter);
for (const button of buttons)
  button.addEventListener("click", () => {
    category = button.dataset.category;
    filter();
    draw();
  });
$("#empty button").addEventListener("click", () => {
  category = "All";
  input.value = "";
  filter();
  draw();
  input.focus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && e.target !== input) {
    e.preventDefault();
    input.focus();
  }
  if (e.key === "Escape" && e.target === input) {
    input.value = "";
    filter();
    input.blur();
  }
});
for (const button of document.querySelectorAll(".layout button")) {
  button.addEventListener("click", () => {
    const list = button.id === "list";
    $(".gallery").classList.toggle("list", list);
    $("#list").setAttribute("aria-pressed", String(list));
    $("#grid").setAttribute("aria-pressed", String(!list));
  });
}
filter();

// Sample a travelling wave at a grid of fixed character positions.
const canvas = $(".intro canvas");
const ctx = canvas.getContext("2d");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const glyphs = {
  All: " .:+*x%#@",
  Simulations: " .·~-≈+∿∞",
  Experiments: " .:°o+*OX",
  Tools: " .:/<>[]#",
  Archive: " .:012016",
};
let w,
  h,
  pointer,
  phase = 0,
  frame,
  previous = 0,
  visible = true;
function draw() {
  const symbols = glyphs[category] ?? glyphs.All;
  ctx.clearRect(0, 0, w, h);
  const gap = Math.min(10, Math.max(w / 62, 5));
  ctx.font = "bold " + Math.round(gap * 1.28) + "px monospace";
  ctx.fillStyle = "#3045fc";
  for (let col = gap / 2; col < w; col += gap) {
    const x = col / w;
    const a = Math.sin(7 * x - phase);
    const b = Math.cos(14 * x + phase * 0.7);
    const envelope = Math.pow(Math.sin(Math.PI * x), 0.5);
    const bend = pointer
      ? 0.16 * Math.exp(-Math.pow((x - pointer.x) * 6, 2)) * (pointer.y - 0.5) * 3
      : 0;
    for (let row = gap; row < h; row += gap) {
      const y = row / h - 0.5;
      const line = y - (0.2 * a + 0.07 * b) * envelope - bend;
      const intensity =
        (0.57 + 0.39 * Math.sin(27 * line + x * 6 + phase)) *
        Math.exp(-Math.pow(line / (0.1 + 0.16 * envelope), 2)) *
        envelope;
      const index = Math.min(symbols.length - 1, Math.round(intensity * 10));
      if (index) {
        ctx.globalAlpha = 0.33 + index * 0.083;
        ctx.fillText(symbols[index], col, row);
      }
    }
  }
}
function tick(t) {
  if (!visible || reduced.matches || document.hidden) return;
  if (t - previous > 52) {
    phase += Math.min((t - previous) / 1000, 0.08) * 0.75;
    draw();
    previous = t;
  }
  frame = requestAnimationFrame(tick);
}
function restart() {
  cancelAnimationFrame(frame);
  const ratio = Math.min(devicePixelRatio, 2);
  w = canvas.clientWidth;
  h = canvas.clientHeight;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  if (visible) draw();
  if (visible && !reduced.matches && !document.hidden) frame = requestAnimationFrame(tick);
}
canvas.addEventListener("pointermove", (e) => {
  pointer = { x: e.offsetX / w, y: e.offsetY / h };
});
canvas.addEventListener("pointerleave", () => {
  pointer = null;
});
new ResizeObserver(restart).observe(canvas);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  restart();
}).observe(canvas);
reduced.addEventListener("change", restart);

document.addEventListener("visibilitychange", restart);
