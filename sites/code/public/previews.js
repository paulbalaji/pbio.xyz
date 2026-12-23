// The five diagrams share a 480 × 270 drawing space. The other previews
// composite over the project's own artwork. No games or live frames load here.
function paint(ctx, id, t) {
  const tau = 2 * Math.PI;
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const dot = (x, y, r, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  };
  function stroke(color, width = 2) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function line(x, y, a, b, color, width) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(a, b);
    stroke(color, width);
  }
  ctx.clearRect(0, 0, 480, 270);
  switch (id) {
    case "lab": {
      rect(0, 0, 480, 270, "#0b0a0e");
      const gradient = ctx.createLinearGradient(70, 0, 405, 260);
      gradient.addColorStop(0, "#8154ff");
      gradient.addColorStop(0.56, "#e980ff");
      gradient.addColorStop(1, "#ff995f");
      ctx.globalAlpha = 0.54;
      for (let i = 0; i < 68; i++) {
        const p = i * 0.017;
        ctx.beginPath();
        for (let n = 0; n <= 240; n++) {
          const a = (tau * n) / 240;
          ctx.lineTo(
            240 + 147 * Math.sin(2 * a + p) + 33 * Math.cos(a + t * 5),
            135 + 102 * Math.sin(3 * a + t * 3 - p * 0.68) + 17 * Math.sin(a + p),
          );
        }
        stroke(gradient, 0.85);
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "6f-cosmicray": {
      rect(0, 0, 480, 270, "#151322");
      for (let i = 0; i < 23; i++) {
        ctx.beginPath();
        for (let x = 0; x <= 480; x += 2) {
          const phase = x * 0.07 + i * 0.4;
          const spike = Math.pow(
            Math.abs(Math.sin(x * 0.032 + i * 0.13) * Math.cos(x * 0.013 - i * 0.17)),
            10,
          );
          const y =
            78 +
            6.25 * i -
            46 * spike -
            14 * Math.sin(phase) -
            6 * Math.cos(phase * 3 + i) -
            23 * Math.sin(x * 0.017 - i * 0.035);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(480, 270);
        ctx.lineTo(0, 270);
        ctx.fillStyle = "#151322";
        ctx.fill();
        stroke("hsl(" + (270 - i * 4.8) + " 64% " + (34 + i * 1.95) + "%)", 1.7);
      }
      for (let j = 0; j < 160; j++) {
        const h = 5 + 19 * Math.abs(Math.cos(j * 17) * Math.sin(j * 0.16));
        rect(j * 3, 248 - h * 0.5, 2, h, j < t * 160 ? "#b2f6fb" : "#555069");
      }
      line(t * 480, 12, t * 480, 262, "#d5f5ff90", 1.5);
      break;
    }
    case "hopfield": {
      rect(0, 0, 480, 270, "white");
      const heart = [0, 0, 0x39c, 0x7fe, 0x7fe, 0x7fe, 0x3fc, 0x1f8, 0xf0, 0x60, 0, 0];
      heart.forEach((row, y) => {
        for (let x = 0; x < 12; x++) {
          const on = (row >> x) & 1;
          const noisy = (x * 31 + y * 47 + x * y * 5) % 101 > 67 + 34 * t;
          rect(138 + 17 * x, 33 + 17 * y, 15, 15, on ^ noisy ? "#3344ef" : "#e7e9f6");
        }
      });
      break;
    }
    case "arm-snake": {
      rect(0, 0, 480, 270, "#101b17");
      for (let y = 0; y < 22; y++)
        for (let x = 0; x < 40; x++)
          rect(
            12 * x,
            3 + y * 12,
            10,
            10,
            !y || !x || y === 21 || x === 39 ? "#1f382c" : "#15201b",
          );
      const head = 16 + Math.round(t * 26);
      for (let i = 0; i < 14; i++) {
        const n = head - i;
        const x = n < 9 ? 8 : n < 18 ? n : n < 25 ? 17 : n - 7;
        const y = n < 9 ? 19 - n : n < 18 ? 11 : n < 25 ? 28 - n : 4;
        rect(x * 12, y * 12 + 3, 11, 11, !i ? "#efffb5" : "#b1df52");
      }
      dot(head < 42 ? 425 : 295, head < 42 ? 56 : 200, 7, "#ff7757");
      break;
    }
    case "6f-shm": {
      rect(0, 0, 480, 270, "#faf9f2");
      for (let i = 0; i < 480; i += 12) for (let j = 0; j < 270; j += 12) dot(i, j, 0.9, "#cbd3cc");
      const a = 0.65 * Math.cos(t * tau),
        x = 240 + 191 * Math.sin(a),
        y = 29 + 191 * Math.cos(a);
      rect(162, 19, 156, 10, "#ccd7d1");
      ctx.beginPath();
      ctx.arc(240, 29, 191, Math.PI / 2 - 0.65, Math.PI / 2 + 0.65);
      ctx.setLineDash([5, 6]);
      stroke("#89a399");
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(240, 29, 191, Math.PI / 2, Math.PI / 2 - a, a > 0);
      stroke("#eb4a1d", 3);
      line(240, 29, x, y, "#1a443b", 4);
      dot(240, 29, 6, "#14352e");
      const ball = ctx.createRadialGradient(x - 7, y - 8, 2, x, y, 19);
      ball.addColorStop(0, "#ff9367");
      ball.addColorStop(1, "#ce310a");
      dot(x, y, 18, ball);
      break;
    }
    case "airspace": {
      for (let j = 0; j < 4; j++) {
        const x = 15 + 450 * ((t + j * 0.27) % 1);
        const y = 38 + j * 44 + Math.sin(x * 0.014 + j) * 27;
        line(x - 24, y + 2, x, y, "#e0feff90", 2);
        dot(x, y, 10, "#70eeff48");
        dot(x, y, 4, "white");
      }
      break;
    }
    case "talos": {
      const y = 22 + t * 226;
      ctx.shadowColor = "#ff3966";
      ctx.shadowBlur = 16;
      line(84, y, 396, y, "#ff98ac", 3);
      ctx.shadowBlur = 0;
      break;
    }
    case "neuro": {
      const x = 274 + 170 * t;
      const y = 158 - 0.006 * (x - 357) ** 2;
      dot(x, y, 10, "#4941ff44");
      dot(x, y, 5, "#231faa");
      dot(x, y, 2, "white");
      break;
    }
    case "silvergrain": {
      const x = t * 480;
      rect(0, 0, x, 270, "#ff923a35");
      line(x, 0, x, 270, "#fffc", 2);
      dot(x, 135, 7, "white");
      break;
    }
    case "loom": {
      ctx.translate(240, 135);
      ctx.rotate(-Math.PI / 6);
      const x = 168 * t - 84;
      ctx.beginPath();
      ctx.moveTo(x - 92, 26);
      ctx.bezierCurveTo(x - 54, -24, x - 22, 24, x, -16);
      stroke("#b84725", 2);
      dot(x, -16, 4, "#b84725");
      break;
    }
    case "allonsy": {
      rect(62, 184, 356, 52, "#101516");
      rect(80, 207, 320, 5, "#365652");
      rect(80, 207, t * 320, 5, "#9cf7d6");
      dot(80 + t * 320, 209, 6, "#9cf7d6");
      break;
    }
    case "skills": {
      const x = 100 + t * 280;
      ctx.beginPath();
      ctx.moveTo(103, 103);
      ctx.lineTo(240, 49);
      ctx.lineTo(376, 103);
      ctx.lineTo(240, 165);
      ctx.closePath();
      ctx.clip();
      const sheen = ctx.createLinearGradient(x - 50, 0, x + 50, 0);
      sheen.addColorStop(0, "#fff0");
      sheen.addColorStop(0.5, "#fff9");
      sheen.addColorStop(1, "#fff0");
      rect(0, 0, 480, 270, sheen);
      break;
    }
    case "wacc": {
      const x = 48 + 384 * t;
      rect(0, 0, 480, 270, "#f3f2eb33");
      rect(x - 27, 64, 54, 146, "#ff5d2324");
      line(x, 64, x, 210, "#fa5320");
      break;
    }
    case "votepaul2016": {
      ctx.translate(372, 76);
      ctx.rotate(-0.18);
      ctx.strokeStyle = "#a00";
      ctx.lineWidth = 4;
      ctx.strokeRect(-69, -29, 138, 58);
      ctx.font = "bold 26px monospace";
      ctx.fillStyle = "#a00";
      ctx.fillText("VOTED", -55, 9);
      line(29, 0, 37, 8, "#a00", 4);
      line(37, 8, 47 + 10 * t, -4 - 9 * t, "#a00", 4);
      break;
    }
    case "safu": {
      ctx.fillStyle = "#245747";
      ctx.font = "bold 24px monospace";
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 1 - i * 0.22;
        ctx.fillText("z", 362 + 16 * i, 117 - i * 23 - t * 38);
      }
    }
  }
}

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
for (const art of document.querySelectorAll(".art")) {
  const link = art.parentElement;
  const id = link.parentElement.id;
  const diagram = art.hasAttribute("data-diagram");
  let ctx, frame;
  function show(t) {
    if (!ctx) {
      const canvas = document.createElement("canvas");
      const scale = Math.min(2, Math.ceil(devicePixelRatio));
      canvas.width = 480 * scale;
      canvas.height = 270 * scale;
      canvas.setAttribute("aria-hidden", "true");
      ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      art.append(canvas);
    }
    ctx.save();
    paint(ctx, id, t);
    ctx.restore();
  }
  function reset() {
    cancelAnimationFrame(frame);
    if (diagram) show(id === "arm-snake" ? 0.55 : 1);
    else if (ctx) {
      ctx.canvas.remove();
      ctx = null;
    }
  }
  function play() {
    if (reduced.matches || art.closest(".list")) return;
    cancelAnimationFrame(frame);
    const start = performance.now();
    let last = -Infinity;
    function tick(now) {
      if (!art.offsetWidth || document.hidden) return reset();
      const t = Math.min(1, Math.max(0, now - start) / 1450);
      if (now - last >= 1000 / 30 || t === 1) {
        show(t);
        last = now;
      }
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function scrub(event) {
    if (reduced.matches || event.pointerType === "touch" || art.closest(".list")) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const { left, width } = art.getBoundingClientRect();
      if (width) show(Math.max(0, Math.min(1, (event.clientX - left) / width)));
    });
  }
  link.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch") play();
  });
  art.addEventListener("pointermove", scrub);
  link.addEventListener("pointerleave", reset);
  link.addEventListener("focus", () => {
    if (link.matches(":focus-visible")) play();
  });
  link.addEventListener("blur", reset);
  reduced.addEventListener("change", reset);
  reset();
}
