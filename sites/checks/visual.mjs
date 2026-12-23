/* eslint-disable no-await-in-loop -- Browser interactions and measurements must run in sequence. */
import { chromium, webkit } from "playwright";
import { PNG } from "pngjs";
import axe from "axe-core";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { ready, targets } from "./sites.mjs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const update = process.argv.includes("--update");
const sites = targets(process.argv.slice(2).filter((arg) => arg !== "--update"));
const sizes = [
  [1504, 862],
  [1280, 720],
  [820, 1024],
  [390, 844],
  [844, 390],
];
await mkdir("results", { recursive: true });
if (update) await mkdir("reference", { recursive: true });

// Compare average colour within 8 px tiles. This catches missing artwork and large
// layout shifts while tolerating font rasterization differences across machines.
function thumbnail(shot) {
  const src = PNG.sync.read(shot);
  const out = new PNG({ width: Math.floor(src.width / 8), height: Math.floor(src.height / 8) });
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const i = (y * out.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let dy = 0; dy < 8; dy++)
          for (let dx = 0; dx < 8; dx++)
            sum += src.data[((y * 8 + dy) * src.width + x * 8 + dx) * 4 + c];
        out.data[i + c] = Math.round(sum / 64);
      }
      out.data[i + 3] = 255;
    }
  return out;
}
async function compare(shot, key) {
  const file = "reference/" + key + ".png",
    candidate = thumbnail(shot);
  if (update) {
    await writeFile(file, PNG.sync.write(candidate));
    return;
  }
  const base = PNG.sync.read(await readFile(file));
  if (candidate.width !== base.width || candidate.height !== base.height)
    throw Error("reference size changed");
  let changed = 0;
  for (let i = 0; i < base.data.length; i += 4) {
    const diff = (c) => Math.abs(base.data[i + c] - candidate.data[i + c]);
    if (Math.max(diff(0), diff(1), diff(2)) > 56) {
      changed++;
      candidate.data.set([255, 0, 110], i);
    }
  }
  const fraction = changed / (base.width * base.height);
  if (fraction > 0.025) {
    await writeFile("results/" + key + "-diff.png", PNG.sync.write(candidate));
    throw Error((100 * fraction).toFixed(2) + "% tiles changed");
  }
}

async function audit(p) {
  await p.evaluate(axe.source);
  const findings = await p.evaluate(async () => {
    const { violations } = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return violations.map((v) => [v.id, v.nodes.map((n) => n.target), v.nodes[0].failureSummary]);
  });
  if (findings.length) throw Error(JSON.stringify(findings));
}
async function layout(p, site) {
  await p.locator(ready[site]).first().waitFor({ state: "visible" });
  const problems = await p.evaluate(async () => {
    await document.fonts.ready;
    const issues = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push("horizontal overflow");
    for (const el of document.querySelectorAll("button,input,a[href]")) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height || b.bottom <= 0 || b.top > innerHeight) continue;
      if (b.right > innerWidth + 2 || b.left < -2)
        issues.push("offscreen " + el.outerHTML.slice(0, 90));
    }
    await Promise.all(
      Array.from(document.images, async (img) => {
        const b = img.getBoundingClientRect();
        if (!b.width || b.top > innerHeight || b.bottom < 0) return;
        try {
          await img.decode();
        } catch {
          issues.push("broken " + img.src);
        }
      }),
    );
    if (!document.querySelector('meta[property="og:image"]')) issues.push("missing social preview");
    if (!document.querySelector('link[rel~="icon"]')) issues.push("missing icon");
    return issues;
  });
  if (problems.length) throw Error(problems.join("; "));
}

let passed = 0,
  failed = 0;
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({ headless: process.env.HEADED !== "1" });
  try {
    for (const [site, url] of sites) {
      const p = await browser.newPage({
        reducedMotion: "reduce",
        viewport: { width: sizes[0][0], height: sizes[0][1] },
      });
      // Desktop Linux reserves a scrollbar gutter. Match the content width of
      // headless Chromium and the macOS reference captures at every breakpoint.
      if (engine === chromium && process.env.HEADED === "1") {
        const session = await p.context().newCDPSession(p);
        await session.send("Emulation.setScrollbarsHidden", { hidden: true });
      }
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(8500);
      // The initial pattern and generative-art seeds must be repeatable.
      if (["hopfield", "lab"].includes(site))
        await p.addInitScript(() => {
          let seed = 38;
          Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        });
      try {
        const res = await p.goto(url, { timeout: 30000 });
        if (!res.ok()) throw Error("HTTP " + res.status());
        for (const [width, height] of sizes) {
          const key = site + "-" + width + "x" + height;
          const id = engine.name() + "-" + key;
          try {
            await p.setViewportSize({ width, height });
            await p.evaluate(() => window.scrollTo(0, 0));
            await p.waitForTimeout(320);
            await layout(p, site);
            const shot = await p.screenshot({
              path: "results/" + id + ".png",
              animations: "disabled",
            });
            if (errors.length) throw Error(errors.splice(0).join("; "));
            if (engine === chromium) {
              if (width === 1504 || width === 390) await audit(p);
              // Allonsy puts the host OS first and uses system fonts.
              const linuxDownload = site === "allonsy" && process.platform === "linux";
              await compare(shot, linuxDownload ? key + "-linux" : key);
            }
            passed++;
          } catch (e) {
            failed++;
            console.error(id, e.message);
          }
        }
      } catch (e) {
        failed++;
        console.error(engine.name(), site, e.message);
      } finally {
        await p.close();
      }
      console.log(engine.name(), site, passed, "passed,", failed, "failed");
    }
  } finally {
    await browser.close();
  }
}
if (failed) process.exitCode = 1;
