import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import config from "../flowstate/cloudflare.config.ts";

test("flowstate.pbio.xyz permanently redirects paths and queries to flowstate.rocks", async (t) => {
  assert.deepEqual(config.worker.domains, ["flowstate.pbio.xyz"]);
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      compatibilityDate: config.worker.compatibilityDate,
      assets: { directory: fileURLToPath(new URL("../flowstate/public/", import.meta.url)) },
      modules: true,
      script: "export default { fetch() { return new Response(null, { status: 404 }) } }",
    }),
  );
  t.after(() => mf.dispose());
  await Promise.all(
    ["/", "/preview.jpg?from=pbio&v=2", "/a%20b/?q=x%2Fy"].map(async (path) => {
      const response = await mf.dispatchFetch(`https://flowstate.pbio.xyz${path}`, {
        redirect: "manual",
      });
      assert.equal(response.status, 301);
      assert.equal(response.headers.get("location"), `https://flowstate.rocks${path}`);
    }),
  );
});
