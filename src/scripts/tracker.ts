// Tracker page client. Reads the prerendered cards and the build-time JSON island only;
// imports nothing from @config/*.
import {
  esc,
  normalizeTrackerSearch,
  posterImgHtml,
  renderTrackerDetail,
  trackerDeckSizes,
  trackerDetailSizes,
  trackerIslandId,
  type TrackerIsland,
  type TrackerIslandEntry,
  type TrackerIslandPoster,
  type TrackerKind,
} from "../lib/tracker-render";

const island = JSON.parse(document.getElementById(trackerIslandId)!.textContent!) as TrackerIsland;
const page = document.querySelector<HTMLElement>(".tracker-page")!;
const grid = page.querySelector<HTMLElement>("#tracker-grid")!;
const dialog = page.querySelector<HTMLDialogElement>("#tracker-dialog")!;
const detail = dialog.querySelector<HTMLElement>("#tracker-detail")!;
const detailShell = dialog.querySelector<HTMLElement>(".detail-shell")!;
const search = page.querySelector<HTMLInputElement>("#tracker-search")!;
const results = page.querySelector<HTMLElement>("#tracker-results")!;
const empty = page.querySelector<HTMLElement>("#tracker-empty")!;

// Cards are prerendered with in-progress titles first, then recent activity. Filtering only
// toggles `hidden`, so a filter click or keystroke never re-sorts or re-appends the grid.
type Card = { card: HTMLButtonElement; entry: TrackerIslandEntry; search?: string };
const cardsById = new Map<string, Card>();
// The grid and island share the same build-time order.
grid.querySelectorAll<HTMLButtonElement>("[data-entry]").forEach((card, index) => {
  const entry = island.entries[index];
  cardsById.set(entry.id, { card, entry });
});

// Native lazy loading covers the first viewport. Once scrolling starts, look farther ahead
// because content-visibility can delay offscreen posters during a fast scroll.
const startPosterPrefetch = () => {
  const posterPrefetch = new IntersectionObserver(
    (observed) => {
      for (const { isIntersecting, target } of observed) {
        if (!isIntersecting) continue;
        posterPrefetch.unobserve(target);
        const image = target.querySelector("img");
        if (image?.loading === "lazy") image.loading = "eager";
      }
    },
    { rootMargin: "2500px 0px" },
  );
  for (const { card } of cardsById.values()) posterPrefetch.observe(card);
};
if (window.scrollY > 0) startPosterPrefetch();
else window.addEventListener("scroll", startPosterPrefetch, { once: true });

let kind: TrackerKind | "all" | "progress" = "all";
let highRated = false;
let favouritesOnly = false;

const searchKey = (card: Card) => (card.search ??= normalizeTrackerSearch(card.entry.title));

const matches = (card: Card, query: string) =>
  (kind === "all" || (kind === "progress" ? !!card.entry.inProgress : card.entry.kind === kind)) &&
  (!favouritesOnly || !!card.entry.favourite) &&
  (!highRated || (card.entry.rating ?? 0) >= 9) &&
  (!query || searchKey(card).includes(query));

const render = () => {
  const query = normalizeTrackerSearch(search.value);
  let count = 0;
  for (const card of cardsById.values()) {
    const visible = matches(card, query);
    if (card.card.hidden === visible) card.card.hidden = !visible;
    if (visible) count++;
  }
  const status = `${count} tracked`;
  if (results.textContent !== status) results.textContent = status;
  if (empty.hidden !== count > 0) empty.hidden = count > 0;
};

// Every favourite is also a grid card, so the card's <img> supplies deck and modal posters;
// only `sizes` changes with the context.
const cardPoster = (id: string, sizes: string): TrackerIslandPoster | undefined => {
  const image = cardsById.get(id)?.card.querySelector("img");
  if (!image) return undefined;
  return {
    src: image.getAttribute("src")!,
    srcset: image.getAttribute("srcset") ?? undefined,
    sizes,
    width: Number(image.getAttribute("width")),
    height: Number(image.getAttribute("height")),
  };
};

// Favourites fan. Drift is a CSS animation on translate/rotate/opacity (compositor only); the
// script runs once per 4 s step to move covers between slots, never per frame.
const deck = page.querySelector<HTMLElement>(".cover-stack")!;
const deckEmpty = deck.querySelector<HTMLElement>(".stack-empty")!;
const favouriteIds = island.favourites.filter((id) => cardsById.has(id));
const deckCount = Math.min(island.deckSize, favouriteIds.length);
const deckMidpoint = (deckCount - 1) / 2;
const deckMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const deckCards = new Map(
  Array.from(deck.querySelectorAll<HTMLButtonElement>("[data-featured-entry]")).map((card) => [
    card.dataset.featuredEntry!,
    card,
  ]),
);
let deckStart = 0;
let deckSlots: HTMLButtonElement[] = [];
let rovingId = deck.querySelector<HTMLElement>('[data-featured-entry][tabindex="0"]')?.dataset
  .featuredEntry;
let deckInView = false;
let deckHovered = false;
// WCAG 2.2.2 (Pause, Stop, Hide): any deliberate interaction with the fan (a swipe, a tap or
// click on a cover, an arrow/Home/End key) stops the drift for the rest of the visit.
let stoppedByUser = false;
let swipeStart: { x: number; y: number } | undefined;
let suppressDeckClick = false;

const canDrift = () => !deckMotion.matches && favouriteIds.length > deckCount;
const setData = (element: HTMLElement, key: string, value: string | undefined) => {
  if (element.dataset[key] === value) return;
  if (value === undefined) delete element.dataset[key];
  else element.dataset[key] = value;
};
const setStyle = (element: HTMLElement, property: string, value: string) => {
  if (element.style.getPropertyValue(property) !== value)
    element.style.setProperty(property, value);
};
const setTabIndex = (element: HTMLElement, value: number) => {
  if (element.tabIndex !== value) element.tabIndex = value;
};
const moveBefore = (node: Element, anchor: Element) => {
  const parent = anchor.parentElement as HTMLElement & {
    moveBefore?: (node: Node, child: Node | null) => void;
  };
  // moveBefore keeps focus and running animations; fall back to insertBefore.
  if (parent.moveBefore && node.isConnected) parent.moveBefore(node, anchor);
  else parent.insertBefore(node, anchor);
};

const getDeckCard = (id: string) => {
  let card = deckCards.get(id);
  if (!card) {
    const entry = cardsById.get(id)!.entry;
    card = document.createElement("button");
    card.type = "button";
    card.className = "stack-cover";
    card.dataset.featuredEntry = id;
    card.tabIndex = -1;
    card.hidden = true;
    card.setAttribute("aria-label", `Explore favourite: ${entry.title}`);
    const poster = cardPoster(id, trackerDeckSizes);
    // Created one step before it enters, so the eager load finishes while it is still hidden.
    card.innerHTML = poster
      ? posterImgHtml(poster).replace("<img ", '<img fetchpriority="low" ')
      : `<span class="cover-fallback">${esc(entry.title)}</span>`;
    deckCards.set(id, card);
    deck.insertBefore(card, deckEmpty);
  }
  return card;
};

// Covers a keyboard user can move between: every resting slot, not the one fading in.
const navigableCovers = () => deckSlots.slice(0, deckCount);
const updateRoving = () => {
  const covers = navigableCovers();
  if (!covers.some((card) => card.dataset.featuredEntry === rovingId))
    rovingId = covers[Math.floor(deckMidpoint)]?.dataset.featuredEntry;
  for (const [id, card] of deckCards) setTabIndex(card, id === rovingId ? 0 : -1);
};

const renderDeck = () => {
  const drifting = canDrift();
  const slots = deckCount + (drifting ? 1 : 0);
  deckEmpty.hidden = deckCount > 0;
  const next: HTMLButtonElement[] = [];
  for (let index = 0; index < slots; index++) {
    const card = getDeckCard(favouriteIds[(deckStart + index) % favouriteIds.length]);
    next.push(card);
    setStyle(card, "--deck-index", String(index));
    setStyle(card, "--deck-offset", String(index - deckMidpoint));
    setData(
      card,
      "edge",
      !drifting ? undefined : index === 0 ? "leave" : index === deckCount ? "enter" : undefined,
    );
    if (card.hidden) card.hidden = false;
  }
  const leaving = [...deckCards.values()].filter((card) => !next.includes(card) && !card.hidden);
  // A cover focused by a pointer tap can still leave on a later swipe; before it leaves, hand
  // focus to the roving cover so it does not drop to <body>. deckSlots must be current first,
  // because the focus move runs the deck's focusin handler synchronously.
  const active = document.activeElement;
  if (leaving.some((card) => card === active)) {
    deckSlots = next;
    const covers = navigableCovers();
    const target =
      covers.find((card) => card.dataset.featuredEntry === rovingId) ??
      covers[Math.floor(deckMidpoint)];
    if (target) {
      rovingId = target.dataset.featuredEntry;
      updateRoving();
      target.focus({ preventScroll: true, focusVisible: false });
    }
  }
  for (const card of leaving) card.hidden = true;
  // Keep DOM order equal to the visual left-to-right order after the fan wraps around.
  const domOrder = Array.from(deck.querySelectorAll<HTMLButtonElement>(".stack-cover")).filter(
    (card) => next.includes(card),
  );
  if (domOrder.some((card, index) => card !== next[index])) {
    const focused = document.activeElement as HTMLElement | null;
    for (const card of next) moveBefore(card, deckEmpty);
    if (focused && deck.contains(focused) && document.activeElement !== focused)
      focused.focus({ preventScroll: true });
  }
  deckSlots = next;
  // Preload the next cover to enter.
  if (drifting && favouriteIds.length > slots)
    getDeckCard(favouriteIds[(deckStart + slots) % favouriteIds.length]);
  updateRoving();
};

// Restart the step animation from its first frame (both phases share one keyframe path).
const restartStep = () => {
  setData(deck, "phase", deck.dataset.phase === "b" ? "a" : "b");
  renderDeck();
};
const advanceDeck = (direction: number) => {
  if (favouriteIds.length <= deckCount) return;
  deckStart = (deckStart + direction + favouriteIds.length) % favouriteIds.length;
  restartStep();
};
// Snap a mid-step fan to the nearest resting pose. `keep` is a cover that must stay visible (the one
// just clicked or focused): the leaving cover forces the current pose, the entering cover the next.
const settleDeck = (keep?: Element) => {
  if (deck.dataset.drifting !== "true") return;
  const animation = deckSlots[0]
    ?.getAnimations()
    .find((item) => (item as CSSAnimation).animationName?.startsWith("tracker-deck-drift"));
  const progress = Number(animation?.currentTime ?? 0) / 4000;
  if (progress <= 0) return;
  const advance =
    keep === deckSlots[0] ? false : keep === deckSlots[deckCount] ? true : progress >= 0.5;
  if (advance) deckStart = (deckStart + 1) % favouriteIds.length;
  restartStep();
};
deck.addEventListener("animationend", (event) => {
  if (event.animationName !== `tracker-deck-drift-${deck.dataset.phase ?? "a"}`) return;
  deckStart = (deckStart + 1) % favouriteIds.length;
  restartStep();
});

const updateMotion = () => {
  const drifting = canDrift();
  if (drifting !== (deck.dataset.drifting === "true")) {
    setData(deck, "drifting", drifting ? "true" : undefined);
    renderDeck();
  }
  const paused =
    stoppedByUser ||
    document.hidden ||
    !deckInView ||
    deckHovered ||
    !!swipeStart ||
    dialog.open ||
    // Keyboard focus only: a pointer click already stops the drift, and the focus it leaves on
    // the cover is not focus-visible.
    !!deck.querySelector(":focus-visible");
  setData(deck, "paused", paused ? "true" : undefined);
};
new IntersectionObserver(([entry]) => {
  deckInView = entry.isIntersecting;
  updateMotion();
}).observe(deck);
deck.addEventListener("pointerenter", (event) => {
  if (event.pointerType !== "mouse") return;
  deckHovered = true;
  updateMotion();
});
deck.addEventListener("pointerleave", () => {
  deckHovered = false;
  updateMotion();
});
deck.addEventListener("focusin", (event) => {
  const cover = (event.target as HTMLElement).closest<HTMLElement>("[data-featured-entry]");
  if (cover && navigableCovers().includes(cover as HTMLButtonElement)) {
    rovingId = cover.dataset.featuredEntry;
    updateRoving();
  }
  updateMotion();
});
deck.addEventListener("focusout", () => window.setTimeout(updateMotion, 0));
deckMotion.addEventListener("change", updateMotion);
document.addEventListener("visibilitychange", updateMotion);
window.addEventListener("pageshow", updateMotion);

deck.addEventListener("keydown", (event) => {
  const cover = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-featured-entry]");
  if (!cover || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  stoppedByUser = true;
  settleDeck();
  let covers = navigableCovers();
  // The entering cover (clicked mid-fade) is not navigable yet; treat it as just past the end.
  const found = covers.indexOf(cover);
  const index = found >= 0 ? found : covers.length;
  let target: HTMLButtonElement | undefined;
  if (event.key === "Home") target = covers[0];
  else if (event.key === "End") target = covers.at(-1);
  else {
    const forward = event.key === "ArrowRight";
    const nextIndex = index + (forward ? 1 : -1);
    if (nextIndex >= 0 && nextIndex < covers.length) target = covers[nextIndex];
    else if (favouriteIds.length > deckCount) {
      advanceDeck(forward ? 1 : -1);
      covers = navigableCovers();
      target = forward ? covers.at(-1) : covers[0];
    } else target = covers[Math.min(index, covers.length - 1)];
  }
  if (!target) return;
  rovingId = target.dataset.featuredEntry;
  updateRoving();
  target.focus({ preventScroll: true });
  updateMotion();
});
deck.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "touch") return;
  swipeStart = { x: event.clientX, y: event.clientY };
  updateMotion();
});
deck.addEventListener("pointercancel", () => {
  swipeStart = undefined;
  updateMotion();
});
deck.addEventListener("pointerup", (event) => {
  const start = swipeStart;
  swipeStart = undefined;
  if (start && favouriteIds.length > deckCount) {
    const distance = event.clientX - start.x;
    if (Math.abs(distance) >= 40 && Math.abs(distance) > Math.abs(event.clientY - start.y)) {
      suppressDeckClick = true;
      stoppedByUser = true;
      advanceDeck(distance < 0 ? 1 : -1);
      window.setTimeout(() => {
        suppressDeckClick = false;
      }, 350);
    }
  }
  updateMotion();
});

// Filters.
const filterRail = page.querySelector<HTMLElement>(".kind-filters")!;
const kindButtons = Array.from(filterRail.querySelectorAll<HTMLButtonElement>("button[data-kind]"));
const favouritesButton = page.querySelector<HTMLButtonElement>("#favourites-only")!;
const highRatedButton = page.querySelector<HTMLButtonElement>("#high-rated")!;
const positionFilterIndicator = () => {
  const selected = filterRail.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
  if (!selected) return;
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = selected;
  filterRail.style.setProperty("--filter-x", `${offsetLeft}px`);
  filterRail.style.setProperty("--filter-y", `${offsetTop}px`);
  filterRail.style.setProperty("--filter-width", `${offsetWidth}px`);
  filterRail.style.setProperty("--filter-height", `${offsetHeight}px`);
};
positionFilterIndicator();
requestAnimationFrame(() => {
  filterRail.dataset.sliderReady = "true";
});
document.fonts.ready.then(positionFilterIndicator);
new ResizeObserver(positionFilterIndicator).observe(filterRail);
const selectKind = (next: typeof kind) => {
  kind = next;
  for (const button of kindButtons)
    button.setAttribute("aria-pressed", String(button.dataset.kind === next));
  positionFilterIndicator();
};
for (const button of kindButtons)
  button.addEventListener("click", () => {
    selectKind(button.dataset.kind as typeof kind);
    render();
  });
search.addEventListener("input", render);
favouritesButton.addEventListener("click", () => {
  favouritesOnly = !favouritesOnly;
  favouritesButton.setAttribute("aria-pressed", String(favouritesOnly));
  render();
});
highRatedButton.addEventListener("click", () => {
  highRated = !highRated;
  highRatedButton.setAttribute("aria-pressed", String(highRated));
  render();
});
page.querySelector("#clear-filters")!.addEventListener("click", () => {
  highRated = false;
  favouritesOnly = false;
  search.value = "";
  selectKind("all");
  highRatedButton.setAttribute("aria-pressed", "false");
  favouritesButton.setAttribute("aria-pressed", "false");
  render();
  // The button just hid itself with the empty state; keep keyboard focus in the toolbar.
  search.focus();
});

// Detail modal.
let modalTrigger: HTMLElement | undefined;
let modalScroll = { x: 0, y: 0 };
let previousOverflow = "";
let openingClick: MouseEvent | undefined;
let backdropPress: PointerEvent | undefined;
const openEntry = (id: string | undefined, trigger: HTMLElement, event: MouseEvent) => {
  // Opening is synchronous, but guard anyway: showModal() on an open dialog throws.
  const entry = id ? cardsById.get(id)?.entry : undefined;
  if (!entry || dialog.open) return;
  modalTrigger = trigger;
  modalScroll = { x: window.scrollX, y: window.scrollY };
  previousOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";
  dialog.dataset.favourite = String(!!entry.favourite);
  detail.innerHTML = renderTrackerDetail(entry, cardPoster(entry.id, trackerDetailSizes));
  dialog.showModal();
  openingClick = event.detail ? event : undefined;
  detailShell.scrollTop = 0;
  updateMotion();
  detail.querySelector<HTMLElement>("#detail-title")?.focus({ preventScroll: true });
  window.scrollTo({ left: modalScroll.x, top: modalScroll.y, behavior: "instant" });
};
grid.addEventListener("click", (event) => {
  const card = (event.target as HTMLElement).closest<HTMLElement>("[data-entry]");
  if (card) openEntry(card.dataset.entry, card, event);
});
deck.addEventListener("click", (event) => {
  if (suppressDeckClick) {
    event.preventDefault();
    return;
  }
  const cover = (event.target as HTMLElement).closest<HTMLElement>("[data-featured-entry]");
  if (!cover) return;
  stoppedByUser = true;
  // The drift stops for good, so don't leave it frozen mid-step behind the modal.
  settleDeck(cover);
  openEntry(cover.dataset.featuredEntry, cover, event);
});
const outsideDialog = (event: MouseEvent | Touch) => {
  const bounds = dialog.getBoundingClientRect();
  return (
    event.clientX < bounds.left ||
    event.clientX > bounds.right ||
    event.clientY < bounds.top ||
    event.clientY > bounds.bottom
  );
};
// Ignore a double-tap on the opener, but allow an immediate tap elsewhere.
dialog.addEventListener("pointerdown", (event) => {
  backdropPress = undefined;
  if (!event.isPrimary || event.target !== dialog || !outsideDialog(event)) return;
  if (
    openingClick &&
    event.timeStamp - openingClick.timeStamp < 400 &&
    Math.hypot(event.clientX - openingClick.clientX, event.clientY - openingClick.clientY) < 24
  )
    return;
  backdropPress = event;
});
dialog.addEventListener("pointercancel", () => {
  backdropPress = undefined;
});
// Handle a touch directly, even if the browser never synthesizes a backdrop click.
// Consume the tap so it cannot activate a card underneath the closing dialog.
dialog.addEventListener("touchend", (event) => {
  const start = backdropPress;
  backdropPress = undefined;
  const end = event.changedTouches[0];
  if (!start || !end || event.touches.length || !outsideDialog(end)) return;
  if (Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > 12) return;
  event.preventDefault();
  dialog.close();
});
// A press on the backdrop would otherwise move focus from the dialog's content to the dialog.
dialog.addEventListener("mousedown", (event) => {
  if (event.target === dialog) event.preventDefault();
});
dialog.addEventListener("click", (event) => {
  if (backdropPress && event.target === dialog && outsideDialog(event)) dialog.close();
  backdropPress = undefined;
});
dialog.addEventListener("close", () => {
  openingClick = undefined;
  backdropPress = undefined;
  document.documentElement.style.overflow = previousOverflow;
  if (modalTrigger?.isConnected && !modalTrigger.hidden)
    modalTrigger.focus({ preventScroll: true });
  else search.focus({ preventScroll: true });
  window.scrollTo({ left: modalScroll.x, top: modalScroll.y, behavior: "instant" });
  updateMotion();
});

renderDeck();
updateMotion();
render();
