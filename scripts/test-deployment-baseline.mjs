import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const directory = await mkdtemp(join(tmpdir(), "pbio-deploy-test-"));
const eventPath = join(directory, "event.json");
const envPath = join(directory, "env");
const scriptPath = fileURLToPath(new URL("./deployment-baseline.mjs", import.meta.url));
const fixtureEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
);
const git = (...args) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Deployment Baseline Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.hooksPath=/dev/null",
      ...args,
    ],
    { cwd: directory, encoding: "utf8", env: fixtureEnv },
  );
let revisions;
let checksBySha = {};
let failRequests = false;
const server = createServer((request, response) => {
  if (failRequests) {
    response.writeHead(403).end();
    return;
  }
  const sha = request.url.match(
    /\/commits\/([a-f0-9]{40})\/check-runs\?per_page=100&filter=all$/,
  )?.[1];
  assert.ok(sha, request.url);
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify({ check_runs: checksBySha[sha] ?? [] }));
});
const check = (id, conclusion, name = "CI / deploy", appId = 219785, status = "completed") => ({
  id,
  conclusion,
  name,
  app: { id: appId },
  status,
});
const run = async ({ event = { before: revisions[1] }, head = revisions[0] } = {}) => {
  await Promise.all([writeFile(envPath, ""), writeFile(eventPath, JSON.stringify(event))]);
  let stderr = "";
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: directory,
      env: {
        ...fixtureEnv,
        GITHUB_REPOSITORY: "test/site",
        GITHUB_TOKEN: "test-token",
        GITHUB_SHA: head,
        GITHUB_ENV: envPath,
        GITHUB_EVENT_PATH: eventPath,
        GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
      },
      stdio: ["ignore", "ignore", "pipe"],
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", resolve);
  });
  return { code, stderr, env: await readFile(envPath, "utf8") };
};
try {
  git("init", "--quiet", "--initial-branch=main");
  for (const message of [
    "First fixture revision",
    "Second fixture revision",
    "Third fixture revision",
  ]) {
    git("commit", "--quiet", "--allow-empty", "-m", message);
  }
  revisions = git("rev-list", "--first-parent", "HEAD").trim().split("\n");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  // GitHub sends an all-zero previous SHA on the first push.
  let result = await run({ event: { before: "0".repeat(40) }, head: revisions[2] });
  assert.equal(result.code, 0);
  assert.equal(result.env, "DEPLOY_BASE_SHA=\nFAILED_DEPLOY_SHAS=\n");

  // With no successful deployment, bootstrap from the push's previous revision if available.
  result = await run();
  assert.equal(result.code, 0);
  assert.equal(result.env, `DEPLOY_BASE_SHA=${revisions[1]}\nFAILED_DEPLOY_SHAS=\n`);

  // A manual dispatch with no production history leaves the baseline empty.
  result = await run({ event: {} });
  assert.equal(result.code, 0);
  assert.equal(result.env, "DEPLOY_BASE_SHA=\nFAILED_DEPLOY_SHAS=\n");

  // Current deployment is still running; record the intervening failed release before the baseline.
  checksBySha = {
    [revisions[0]]: [check(5, null, "CI / deploy", 219785, "in_progress")],
    [revisions[1]]: [check(4, "failure")],
    [revisions[2]]: [check(3, "success")],
  };
  result = await run();
  assert.equal(result.code, 0);
  assert.equal(result.env, `DEPLOY_BASE_SHA=${revisions[2]}\nFAILED_DEPLOY_SHAS=${revisions[1]}\n`);

  // A failed production build in verify skips deploy and leaves live curation untouched.
  checksBySha[revisions[1]] = [check(6, "failure", "CI / verify"), check(7, "skipped")];
  result = await run();
  assert.equal(result.env, `DEPLOY_BASE_SHA=${revisions[2]}\nFAILED_DEPLOY_SHAS=\n`);

  // Preview results and spoofed names from other apps cannot hide a failed release.
  checksBySha[revisions[1]] = [
    check(12, "skipped"),
    check(11, null, "CI / deploy", 219785, "in_progress"),
    check(9, "success", "CI / preview"),
    check(8, "success", "CI / deploy", 1),
    check(4, "failure"),
  ];
  checksBySha[revisions[2]] = [check(3, "success", "Deploy production", 15368)];
  result = await run();
  assert.equal(result.code, 0);
  assert.equal(result.env, `DEPLOY_BASE_SHA=${revisions[2]}\nFAILED_DEPLOY_SHAS=${revisions[1]}\n`);

  // A successful retry on the same commit supersedes an earlier failure.
  checksBySha[revisions[1]].push(check(13, "success"));
  result = await run();
  assert.equal(result.env, `DEPLOY_BASE_SHA=${revisions[1]}\nFAILED_DEPLOY_SHAS=\n`);

  failRequests = true;
  result = await run();
  assert.equal(result.code, 1);
  assert.match(result.stderr, /deployment baseline lookup failed \(403\)/);
  assert.equal(result.env, "");
  console.log(
    "Production baseline: Depot/Actions history, failed releases, retries, app isolation, and API failures: PASS",
  );
} finally {
  if (server.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  await rm(directory, { recursive: true, force: true });
}
