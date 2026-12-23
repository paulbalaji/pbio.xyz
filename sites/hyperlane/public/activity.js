const $ = (id) => document.getElementById(id);
const expand = $("expand-work");
const more = $("more-work");
function showMore(visible) {
  more.hidden = !visible;
  expand.setAttribute("aria-expanded", String(visible));
  expand.textContent = visible
    ? "Show fewer projects"
    : "Show " + more.childElementCount + " more projects";
}
function revealProject() {
  const target = document.getElementById(location.hash.slice(1));
  if (target && more.contains(target)) {
    showMore(true);
    target.scrollIntoView();
  }
}
expand.hidden = false;
expand.addEventListener("click", () => showMore(more.hidden));
showMore(false);
revealProject();
window.addEventListener("hashchange", revealProject);

const categories = { merged: "PRs merged", reviewed: "PRs reviewed", issue: "Issues opened" };
const badges = { merged: "Merged", reviewed: "Reviewed", issue: "Issue" };
const fmt = (n) => n.toLocaleString("en-US");
const monthName = (value) =>
  new Date(value + "-01T00:00:00Z").toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const dateName = (value) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const state = { year: "", kind: "", month: "", repo: "", query: "", page: 0 };
const pageSize = 12;
let items = [],
  snapshot;
function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, fn, pressed) {
  const b = element("button", text);
  b.addEventListener("click", fn);
  if (typeof pressed === "boolean") b.setAttribute("aria-pressed", String(pressed));
  return b;
}
function update(patch) {
  Object.assign(state, { page: 0 }, patch);
  render();
}
function counts(rows) {
  const result = { merged: 0, reviewed: 0, issue: 0 };
  for (const row of rows) result[row.kind]++;
  return result;
}
function scrollToList() {
  $("archive").scrollIntoView({ block: "start" });
}
// Keep the monthly bars a single Tab stop even as the history grows.
$("chart").addEventListener("keydown", (event) => {
  const bar = event.target;
  const target = {
    ArrowLeft: bar.previousElementSibling,
    ArrowRight: bar.nextElementSibling,
    Home: $("chart").firstElementChild,
    End: $("chart").lastElementChild,
  }[event.key];
  if (!target) return;
  event.preventDefault();
  target.focus();
});
const sum = (values) => values.merged + values.reviewed + values.issue;
function chart(data) {
  const start = state.year ? state.year + "-01" : items.at(-1).date.slice(0, 7);
  const lastMonth = snapshot.slice(0, 7);
  const end = state.year && state.year < lastMonth.slice(0, 4) ? state.year + "-12" : lastMonth;
  const dates = new Map();
  for (
    let d = new Date(start + "-01");
    d.toISOString().slice(0, 7) <= end;
    d.setUTCMonth(d.getUTCMonth() + 1)
  ) {
    dates.set(d.toISOString().slice(0, 7), { merged: 0, reviewed: 0, issue: 0 });
  }
  for (const row of data) dates.get(row.date.slice(0, 7))[row.kind]++;
  const max = Math.max(1, ...Array.from(dates.values(), sum));
  const readout = (m) => {
    const c = dates.get(m);
    return !c
      ? "Pick a month to see the work below"
      : monthName(m) +
          " · " +
          (state.kind
            ? fmt(c[state.kind]) + " " + categories[state.kind]
            : fmt(c.merged) +
              " merged · " +
              fmt(c.reviewed) +
              " reviewed · " +
              fmt(c.issue) +
              " issues");
  };
  const reset = () => {
    $("readout").textContent = readout(state.month);
  };
  reset();
  $("chart").replaceChildren();
  $("axis").replaceChildren();
  let index = 0;
  for (const [month, c] of dates) {
    const b = button(
      "",
      () => {
        update({ month: state.month === month ? "" : month });
        scrollToList();
      },
      state.month === month,
    );
    b.setAttribute("aria-label", readout(month));
    b.tabIndex = (state.month ? state.month === month : index === 0) ? 0 : -1;
    b.addEventListener("mouseenter", () => {
      $("readout").textContent = readout(month);
    });
    b.addEventListener("focus", () => {
      $("chart").querySelector('[tabindex="0"]').tabIndex = -1;
      b.tabIndex = 0;
      $("readout").textContent = readout(month);
    });
    b.addEventListener("mouseleave", reset);
    b.addEventListener("blur", reset);
    for (const [kind, n] of Object.entries(c)) {
      if (!n) continue;
      const bar = element("i", "", kind);
      bar.style.height = (100 * n) / max + "%";
      b.append(bar);
    }
    $("chart").append(b);
    const tick = element(
      "span",
      state.year
        ? index % 2 === 0
          ? monthName(month).slice(0, 3)
          : ""
        : month.endsWith("-06")
          ? month.slice(0, 4)
          : "",
    );
    $("axis").append(tick);
    index++;
  }
}
function render() {
  if (!items.length) return;
  const active = document.activeElement;
  const group = active?.parentNode;
  const index = group ? Array.from(group.children).indexOf(active) : -1;
  const years = [...new Set(items.map((i) => i.date.slice(0, 4)))].toSorted();
  $("years").replaceChildren(
    ...["", ...years].map((y) =>
      button(y || "All time", () => update({ year: y, month: "" }), state.year === y),
    ),
  );
  const period = items.filter((i) => i.date.startsWith(state.year));
  const total = counts(period);
  $("stats").replaceChildren(
    ...Object.entries({ "": "All contributions", ...categories }).map(([kind, text]) => {
      const b = button(
        "",
        () => update({ kind: kind === state.kind ? "" : kind }),
        state.kind === kind,
      );
      b.className = kind || "all";
      b.append(element("b", fmt(kind ? total[kind] : period.length)), element("span", text));
      return b;
    }),
  );
  chart(period.filter((i) => !state.kind || state.kind === i.kind));
  if (group === $("stats") || group === $("years"))
    group.children[index]?.focus({ preventScroll: true });
  const repos = [...new Set(items.map((i) => i.repo))].toSorted();
  $("repos").replaceChildren(
    ...["", ...repos].map((repo) =>
      button(
        repo || "All repositories",
        () => {
          menu(false);
          $("repo").focus();
          update({ repo });
        },
        state.repo === repo,
      ),
    ),
  );
  $("repo").textContent = state.repo || "All repositories";
  results();
}
function results() {
  const { year, kind, month, repo, query } = state;
  const terms = query.trim().toLowerCase().split(/\s+/);
  const rows = items.filter(
    (i) =>
      (!kind || kind === i.kind) &&
      (!repo || repo === i.repo) &&
      i.date.startsWith(month || year) &&
      terms.every((term) =>
        (i.repo + " #" + i.number + " " + i.title + " " + i.date).toLowerCase().includes(term),
      ),
  );
  const pages = Math.ceil(rows.length / pageSize);
  state.page = Math.max(0, Math.min(state.page, pages - 1));
  const start = state.page * pageSize;
  $("total").textContent = fmt(rows.length);
  $("filters").replaceChildren();
  if (kind) $("filters").append(button(categories[kind] + " ×", () => update({ kind: "" })));
  if (year || month)
    $("filters").append(
      button((month ? monthName(month) : year) + " ×", () => update({ year: "", month: "" })),
    );
  if (query || repo || kind || year || month)
    $("filters").append(
      button("Reset all", () => {
        $("query").value = "";
        update({ year: "", month: "", kind: "", query: "", repo: "" });
      }),
    );
  $("results").replaceChildren(
    ...rows.slice(start, start + pageSize).map((i) => {
      const a = element("a", "", "row");
      a.href =
        "https://github.com/hyperlane-xyz/" +
        i.repo +
        (i.kind === "issue" ? "/issues/" : "/pull/") +
        i.number;
      const title = element("span", i.title);
      title.append(element("small", i.repo + " #" + i.number));
      const time = element("time", dateName(i.date));
      time.dateTime = i.date;
      a.append(
        element("span", badges[i.kind], "badge " + i.kind),
        title,
        time,
        element("span", "↗"),
      );
      return a;
    }),
  );
  if (!rows.length)
    $("results").append(element("p", "Nothing matched. Try another search or reset the filters."));
  $("page").textContent = pages ? fmt(state.page + 1) + " of " + fmt(pages) : "";
  $("prev").disabled = !state.page;
  $("next").disabled = state.page + 1 >= pages;
}
function menu(open) {
  $("repo").setAttribute("aria-expanded", String(open));
  $("repos").hidden = !open;
}
$("repo").addEventListener("click", () => menu($("repos").hidden));
document.addEventListener("click", (e) => {
  if (!e.target.closest(".repo")) menu(false);
});
document.addEventListener("focusin", (e) => {
  if (!e.target.closest(".repo")) menu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("repos").hidden) {
    menu(false);
    $("repo").focus();
  }
  if (e.target.closest(".repo") && ["ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    menu(true);
    const choices = Array.from($("repos").children);
    const i = choices.indexOf(document.activeElement);
    choices[
      i === -1 ? 0 : (i + choices.length + (e.key === "ArrowDown" ? 1 : -1)) % choices.length
    ].focus();
  }
});
$("query").addEventListener("input", (e) => {
  state.page = 0;
  state.query = e.target.value;
  results();
});
for (const [id, step] of [
  ["prev", -1],
  ["next", 1],
]) {
  $(id).addEventListener("click", () => {
    state.page += step;
    results();
    scrollToList();
  });
}
async function load(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), credentials: "omit" });
  if (!r.ok) throw Error("Activity unavailable");
  const { items: rows, updated } = await r.json();
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    !Number.isFinite(Date.parse(updated)) ||
    !rows.every(
      (i) =>
        /^[a-zA-Z0-9_.-]+$/.test(i.repo) &&
        ![".", ".."].includes(i.repo) &&
        Number.isSafeInteger(i.number) &&
        i.number > 0 &&
        typeof i.title === "string" &&
        Object.hasOwn(categories, i.kind) &&
        /^20\d\d-\d\d-\d\d$/.test(i.date) &&
        i.date <= updated,
    )
  )
    throw Error("Invalid data");
  snapshot = updated;
  items = rows;
  render();
  $("fresh").textContent = "Public GitHub data · " + dateName(updated);
}
const bundled = "/activity.json";
const source =
  "https://raw.githubusercontent.com/paulbalaji/pbio.xyz/hyperlane-activity/activity.json";
const current =
  location.hostname === "hyperlane.pbio.xyz"
    ? load(source).catch(() => load(bundled))
    : load(bundled);
current.catch(() => {
  $("fresh").textContent = "Couldn’t load GitHub data. Reload to try again.";
});
