/* eslint-disable no-await-in-loop -- Search pages are ordered and requests share a rate limit. */
import assert from "node:assert/strict";
import test from "node:test";
import { collect, project, searchURL, snapshot } from "./activity.mjs";

function result(number = 1, kind = "merged") {
  return {
    repository_url: "https://api.github.com/repos/hyperlane-xyz/hyperlane-monorepo",
    html_url: `https://github.com/hyperlane-xyz/hyperlane-monorepo/${kind === "issue" ? "issues" : "pull"}/${number}`,
    number,
    user: { login: kind === "reviewed" ? "another-user" : "paulbalaji" },
    created_at: "2025-10-13T11:24:01Z",
    title: "  feat: \nadd\u202esupport  ",
    body: "Excluded from output",
    pull_request: kind === "issue" ? undefined : { merged_at: "2025-10-21T10:20:30Z" },
  };
}

test("all searches target public items by or reviewed by Paul in the Hyperlane org", () => {
  for (const [kind, filters] of Object.entries({
    merged: "is:pr is:merged author:paulbalaji",
    issue: "is:issue author:paulbalaji",
    reviewed: "is:pr reviewed-by:paulbalaji -author:paulbalaji",
  })) {
    const url = searchURL(kind, "2025-01-01..2025-12-31", 3);
    assert.equal(url.origin + url.pathname, "https://api.github.com/search/issues");
    assert.equal(
      url.searchParams.get("q"),
      `org:hyperlane-xyz is:public ${filters} created:2025-01-01..2025-12-31`,
    );
    assert.equal(url.searchParams.get("sort"), "created");
    assert.equal(url.searchParams.get("order"), "asc");
    assert.equal(url.searchParams.get("page"), "3");
    assert.equal(url.searchParams.get("per_page"), "100");
  }
});

test("publish only the five display fields, using merge or creation dates", () => {
  for (const kind of ["merged", "issue", "reviewed"]) {
    assert.deepEqual(project(result(47, kind), kind), {
      kind,
      number: 47,
      repo: "hyperlane-monorepo",
      title: "feat: add support",
      date: kind === "merged" ? "2025-10-21" : "2025-10-13",
    });
  }
  assert.equal(project({ ...result(), title: "foundry@1.1.0" }, "merged").title, "foundry@1.1.0");
  assert.equal(
    project({ ...result(), title: "see https://example.org/thread" }, "merged").title,
    "see [link]",
  );
  assert.equal(
    project({ ...result(), title: "Message to alice@example.org" }, "merged").title,
    "Message to [email]",
  );
});

test("reject wrong provenance, authors, types or incomplete records", () => {
  for (const change of [
    { repository: { private: true } },
    { repository: { visibility: "internal" } },
    { repository_url: "https://api.github.com/repos/other/project" },
    { html_url: "https://example.com" },
    { number: 7 },
    { title: " " },
    { pull_request: { merged_at: null } },
    { user: { login: "another-user" } },
  ]) {
    assert.throws(() => project({ ...result(), ...change }, "merged"));
  }
  assert.throws(() => project(result(), "issue"));
  assert.throws(() => project(result(), "reviewed"));
});

test("split a range over GitHub’s search limit without dropping a day or a page", async () => {
  const pages = [];
  const records = await collect(
    "merged",
    async (kind, range, page) => {
      if (range === "2025-01-01..2025-01-02") return { total_count: 1001, items: [result()] };
      const first = range === "2025-01-01..2025-01-01";
      if (!first) assert.equal(range, "2025-01-02..2025-01-02");
      const total = first ? 1000 : 1;
      pages.push(page);
      return {
        total_count: total,
        items: Array.from({ length: first ? 100 : 1 }, (_, i) =>
          result(first ? 100 * (page - 1) + i + 1 : 1001),
        ),
      };
    },
    "2025-01-01..2025-01-02",
  );
  assert.deepEqual(pages, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1]);
  assert.equal(records.length, 1001);
});

test("reject missing, duplicated or shifting results", async () => {
  for (const data of [
    { total_count: 0, items: [] },
    { total_count: 2, items: [result()] },
    { total_count: 2, items: [result(), result()] },
  ]) {
    await assert.rejects(collect("merged", async () => data));
  }
  await assert.rejects(
    collect("merged", async (_, __, page) => ({
      total_count: 100 + page,
      items: [result()],
    })),
    /count changed/,
  );
});

test("a snapshot needs all three searches and orders activity by newest display date", async () => {
  const numbers = { merged: 1, issue: 2, reviewed: 3 };
  const data = (kind) => ({ total_count: 1, items: [result(numbers[kind], kind)] });
  const feed = await snapshot(data);
  assert.deepEqual(Object.keys(feed), ["updated", "items"]);
  assert.equal(feed.updated, new Date(feed.updated).toISOString());
  assert.deepEqual(
    feed.items.map((item) => item.kind),
    ["merged", "reviewed", "issue"],
  );
  await assert.rejects(
    snapshot((kind) => {
      if (kind === "reviewed") throw Error("Search unavailable");
      return data(kind);
    }),
    /Search unavailable/,
  );
});
