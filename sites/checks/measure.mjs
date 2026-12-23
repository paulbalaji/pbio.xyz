/* eslint-disable no-await-in-loop -- Browser interactions and measurements must run in sequence. */
import { chromium } from "playwright";
import { targets } from "./sites.mjs";
const sites = targets(process.argv.slice(2));
const browser = await chromium.launch();
console.log("Chromium", browser.version());
try {
  for (let cycle = 0; cycle < 3; cycle++)
    for (const [name, url] of sites) {
      const p = await browser.newPage({
        viewport: { width: 1366, height: 768 },
        reducedMotion: "no-preference",
      });
      const session = await p.context().newCDPSession(p);
      await session.send("Performance.enable");
      async function metrics() {
        return Object.fromEntries(
          (await session.send("Performance.getMetrics")).metrics.map(({ name: key, value }) => [
            key,
            value,
          ]),
        );
      }
      // TaskDuration covers renderer main-thread tasks only, not OS or GPU utilization.
      async function sample() {
        const before = await metrics();
        const [fps, slowFrames] = await p.evaluate(
          () =>
            new Promise((done) => {
              const start = performance.now();
              let prev = start,
                n = 0,
                slow = 0;
              requestAnimationFrame(function count(now) {
                if (now - prev > 32) slow++;
                prev = now;
                if (now - start < 1600) {
                  n++;
                  requestAnimationFrame(count);
                } else done([(n * 1000) / (now - start), slow]);
              });
            }),
        );
        const last = await metrics();
        return {
          fps,
          slow: slowFrames,
          cpu:
            (100 * (last.TaskDuration - before.TaskDuration)) / (last.Timestamp - before.Timestamp),
        };
      }
      try {
        const r = await p.goto(url, { waitUntil: "load", timeout: 18000 });
        if (!r.ok()) throw Error(r.status());
        await p.waitForTimeout(850);
        const perf = await p.evaluate(() => {
          const timing = performance.getEntriesByType("navigation")[0];
          const all = [timing, ...performance.getEntriesByType("resource")];
          return {
            load: timing.loadEventEnd,
            fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
            bytes: all.reduce((s, x) => s + x.transferSize, 0),
            js: all
              .filter((e) => /\.m?js$/.test(e.name))
              .reduce((s, x) => s + x.encodedBodySize, 0),
            files: all.length,
          };
        });
        Object.assign(perf, await sample());
        await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await p.waitForTimeout(450);
        perf.bottom = (await sample()).cpu;
        console.log(JSON.stringify({ name, cycle, ...perf }));
      } catch (e) {
        console.error(name, e.message);
        process.exitCode = 1;
      } finally {
        await p.close();
      }
    }
} finally {
  await browser.close();
}
