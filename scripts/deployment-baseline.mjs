import { execFileSync } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";

const repository = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN;
const githubEnv = process.env.GITHUB_ENV;
const apiOrigin = process.env.GITHUB_API_URL ?? "https://api.github.com";

if (!repository || !token || !githubEnv) {
  throw new Error("GitHub repository, token, and environment output are required.");
}

const request = async (path) => {
  const response = await fetch(`${apiOrigin}/repos/${repository}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(`GitHub deployment baseline lookup failed (${response.status}).`);
  }

  return response.json();
};

// Follow main's first-parent history so successful PR previews cannot become release baselines.
// The two exact app/name pairs cover Depot and the pre-migration Actions production job.
const revisions = execFileSync(
  "git",
  ["rev-list", "--first-parent", "--max-count=100", process.env.GITHUB_SHA ?? "HEAD"],
  { encoding: "utf8" },
)
  .trim()
  .split("\n");
const productionChecks = [
  { appId: 219785, name: "CI / deploy" },
  { appId: 15368, name: "Deploy production" },
];
let baseline;
const failedRevisions = [];

for (const sha of revisions) {
  // Ignore running/skipped jobs; retain earlier failed attempts during retries and preview resets.
  // The latest completed release wins when a retry has already succeeded.
  // eslint-disable-next-line no-await-in-loop
  const { check_runs: checks } = await request(
    `/commits/${sha}/check-runs?per_page=100&filter=all`,
  );
  const production = checks
    .filter(
      (check) =>
        check.status === "completed" &&
        [
          "success",
          "failure",
          "timed_out",
          "cancelled",
          "action_required",
          "startup_failure",
        ].includes(check.conclusion) &&
        productionChecks.some(({ appId, name }) => check.app?.id === appId && check.name === name),
    )
    .toSorted((left, right) => right.id - left.id)[0];

  if (!production) continue;
  if (production.conclusion === "success") {
    baseline = sha;
    break;
  }
  failedRevisions.push(sha);
}

// Bootstrap only when no successful production job is present in the bounded history.
// Manual dispatch preserves live curation unless explicitly asked to republish it.
if (!baseline) {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
  baseline = event.before;
  console.log("No successful production job found; using push baseline if available.");
}

const isSha = (value) =>
  typeof value === "string" && /^[a-f0-9]{40}$/.test(value) && value !== "0".repeat(40);
await appendFile(
  githubEnv,
  `DEPLOY_BASE_SHA=${isSha(baseline) ? baseline : ""}\nFAILED_DEPLOY_SHAS=${[...new Set(failedRevisions.filter(isSha))].join(" ")}\n`,
);
console.log(`Production baseline: ${isSha(baseline) ? baseline : "unknown"}`);
