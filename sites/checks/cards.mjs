/* eslint-disable no-await-in-loop -- Browser interactions and measurements must run in sequence. */
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const url = process.argv[2] ?? "http://127.0.0.1:8080/";
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (err) => errors.push(err.message));
    await p.goto(url);
    const projects = p.locator(".project");
    assert.equal(await projects.count(), 15);
    for (const [id, website, source] of [
      ["neuro", "https://neuro.pbio.xyz/", "https://neuro.pbio.xyz/source/main.zig"],
      ["silvergrain", "https://silvergrain.cc/", "https://github.com/paulbalaji/silvergrain"],
      ["loom", "https://loom.party/", "https://github.com/paulbalaji/loom"],
    ]) {
      assert.equal(await p.locator(`#${id} .project`).getAttribute("href"), website);
      assert.equal(await p.locator(`#${id} .source`).getAttribute("href"), source);
    }
    for (const link of await projects.all()) {
      const art = link.locator(".art");
      const id = await link.evaluate((e) => e.parentElement.id);
      const size = await art.boundingBox();
      const preview = art.locator("canvas");
      async function scrub(fraction) {
        await art.hover({ position: { x: size.width * fraction, y: size.height / 2 } });
        await p.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        return preview.evaluate((el) => el.toDataURL());
      }
      assert.notEqual(
        await scrub(0.18),
        await scrub(0.77),
        id + " should react to pointer position",
      );
      await p.mouse.move(1, 1);
      if (!(await art.evaluate((e) => e.hasAttribute("data-diagram"))))
        assert.equal(await preview.count(), 0, id);
    }
    await p.keyboard.press("/");
    await p.keyboard.type("wacc");
    assert.equal(await p.locator("article:visible").count(), 1);
    await p.keyboard.press("Escape");
    await p.locator("#list").click();
    await p.locator('[data-category="Tools"]').click();
    assert.equal(await p.locator(".list article:visible").count(), 6);
    await p.locator("#grid").click();
    await p.locator("#list").focus();
    await p.keyboard.press(engine === webkit ? "Alt+Tab" : "Tab");
    assert.equal(await p.evaluate(() => document.activeElement.closest("article")?.id), "talos");
    await p.locator("#talos .art canvas").waitFor();
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.locator("#talos .art canvas").waitFor({ state: "detached" });
    await p.locator("#talos .art").hover();
    assert.equal(await p.locator("#talos .art canvas").count(), 0);
    assert.deepEqual(errors, []);
    const fallback = await browser.newPage({ javaScriptEnabled: false });
    await fallback.goto(url);
    assert.equal(await fallback.locator(".art img").count(), 15);
    await fallback.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    console.log(
      engine.name(),
      "15 previews, filters, keyboard, reduced motion and static fallback passed",
    );
  } finally {
    await browser.close();
  }
}
