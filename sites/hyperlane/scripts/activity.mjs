/* eslint-disable no-await-in-loop -- Search pages are ordered and requests share a rate limit. */
import { rename, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const account = "paulbalaji";
const org = "hyperlane-xyz";
const day = 86_400_000;
const filters = {
  issue: `is:issue author:${account}`,
  merged: `is:pr is:merged author:${account}`,
  reviewed: `is:pr reviewed-by:${account} -author:${account}`,
};

function dateOnly(value) {
  return new Date(value).toISOString().slice(0, 10);
}

export function project(item, kind) {
  const repo = item.repository_url?.split("/").at(-1);
  const { number, pull_request: pr, title } = item;
  const resource = pr ? "pull" : "issues";
  if (
    !/^[a-zA-Z0-9_.-]+$/.test(repo) ||
    repo === "." ||
    repo === ".." ||
    item.repository_url !== `https://api.github.com/repos/${org}/${repo}` ||
    !Number.isSafeInteger(number) ||
    number <= 0 ||
    item.html_url !== `https://github.com/${org}/${repo}/${resource}/${number}` ||
    !item.user?.login ||
    (item.user.login.toLowerCase() === account) !== (kind !== "reviewed") ||
    Boolean(pr) !== (kind !== "issue") ||
    item.repository?.private ||
    (item.repository?.visibility && item.repository.visibility !== "public") ||
    typeof title !== "string" ||
    !item.created_at ||
    (kind === "merged" && !pr.merged_at)
  ) {
    throw Error("Unexpected GitHub result for " + kind);
  }
  const clean = title
    .replace(/[\p{Cc}\p{Bidi_Control}]/gu, " ")
    .replace(/https?:\/\/\S+/gi, "[link]")
    .replace(/\S+@\S+\.[a-z]{2,}\b/gi, "[email]")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) throw Error("Empty title");
  return {
    repo,
    number,
    title: clean,
    date: dateOnly(kind === "merged" ? pr.merged_at : item.created_at),
    kind,
  };
}

export function searchURL(kind, range, page) {
  const url = new URL("https://api.github.com/search/issues");
  const q = [`org:${org} is:public`, filters[kind], range && "created:" + range]
    .filter(Boolean)
    .join(" ");
  url.search = new URLSearchParams({ q, page, per_page: 100, sort: "created", order: "asc" });
  return url;
}

// Local runs are always anonymous. Only the public project workflow gets
// the higher search quota of its own short-lived repository token.
const token =
  process.env.GITHUB_ACTIONS === "true" &&
  process.env.GITHUB_REPOSITORY === "paulbalaji/pbio.xyz" &&
  process.env.PUBLIC_SEARCH_TOKEN;
let nextRequest = 0;
async function search(kind, range, page) {
  const url = searchURL(kind, range, page);
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(Math.max(0, nextRequest - Date.now()));
    nextRequest = Date.now() + (token ? 2100 : 6100);
    let response;
    try {
      response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      continue;
    }
    const retry = Number(response.headers.get("retry-after"));
    if (
      response.headers.get("x-ratelimit-remaining") === "0" ||
      response.status === 403 ||
      response.status === 429
    ) {
      const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
      nextRequest = Math.max(nextRequest, reset + 1500, Date.now() + retry * 1000);
    }
    if (response.ok) {
      const result = await response.json();
      if (result.incomplete_results === false) {
        console.log(
          kind,
          range || "all",
          "page",
          page,
          "of",
          Math.ceil(result.total_count / 100),
          "total",
          result.total_count,
        );
        return result;
      }
    } else if (response.status < 500 && ![403, 429].includes(response.status)) {
      throw Error("GitHub search failed with HTTP " + response.status);
    }
    nextRequest = Math.max(nextRequest, Date.now() + 2000 * 2 ** attempt);
  }
  throw Error("GitHub search did not complete for " + kind);
}

export async function collect(kind, request = search, range = "") {
  const first = await request(kind, range, 1);
  const total = first.total_count;
  if (!Number.isSafeInteger(total) || total < 0 || (!range && total === 0))
    throw Error("Invalid result count");
  const items = [];
  if (total > 1000) {
    const [start, end] = range
      ? range.split("..")
      : [dateOnly(first.items[0].created_at), dateOnly(Date.now())];
    if (start >= end) throw Error("Cannot split the search further");
    // GitHub only pages through 1,000 hits. Split inclusive UTC dates,
    // then check the combined count against the unsplit query.
    const mid = Math.floor((Date.parse(start) + Date.parse(end)) / (2 * day)) * day;
    items.push(...(await collect(kind, request, start + ".." + dateOnly(mid))));
    items.push(...(await collect(kind, request, dateOnly(mid + day) + ".." + end)));
  } else {
    for (let page = 1; page <= Math.ceil(total / 100); page++) {
      const result = page === 1 ? first : await request(kind, range, page);
      if (result.total_count !== total) throw Error("GitHub result count changed");
      items.push(...result.items.map((item) => project(item, kind)));
    }
  }
  if (items.length !== total || new Set(items.map((x) => x.repo + "/" + x.number)).size !== total) {
    throw Error("Missing or duplicate results for " + kind);
  }
  return items;
}

export async function snapshot(request = search) {
  const items = [];
  for (const kind of Object.keys(filters)) items.push(...(await collect(kind, request)));
  items.sort(
    (a, b) => b.date.localeCompare(a.date) || a.repo.localeCompare(b.repo) || b.number - a.number,
  );
  return { updated: new Date().toISOString(), items };
}

if (import.meta.main) {
  const result = await snapshot();
  const output = new URL("../data/activity.json", import.meta.url);
  const temp = new URL("activity.json.tmp", output);
  await writeFile(temp, JSON.stringify(result, null, 2) + "\n");
  await rename(temp, output);
  console.log("Published", result.items.length, "activities");
}
