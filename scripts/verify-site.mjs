import { probeFetch, previewCookie } from "./lib/probe-fetch.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { chromium } from "playwright";

/* eslint-disable no-await-in-loop, unicorn/consistent-function-scoping */

const origin = process.env.SITE_VERIFY_ORIGIN;
const shouldWriteScreenshots = process.env.SITE_VERIFY_SCREENSHOTS === "1";

if (!origin) {
  throw new Error("Set SITE_VERIFY_ORIGIN, for example https://pbio-xyz.pages.dev");
}

const viewports = [
  {
    height: 1100,
    name: "desktop",
    width: 1440,
  },
  {
    height: 1180,
    name: "tablet",
    width: 834,
  },
  {
    height: 844,
    isMobile: true,
    name: "mobile",
    width: 390,
  },
];

const getJson = async (path) => {
  const response = await probeFetch(new URL(path, origin));

  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }

  return response.json();
};

const getRoutes = async () => {
  const [projects, collections] = await Promise.all([
    getJson("/api/projects"),
    getJson("/api/collections"),
  ]);

  if (!Array.isArray(projects)) {
    throw new Error("/api/projects did not return an array");
  }

  if (!Array.isArray(collections)) {
    throw new Error("/api/collections did not return an array");
  }

  const softwareSites = projects.filter((p) => p.type === "software").map((p) => p.website);

  return [
    {
      path: "/",
      type: "page",
    },
    {
      path: "/projects",
      projects,
      type: "page",
    },
    {
      path: "/about",
      type: "page",
    },
    {
      path: "/tracker",
      type: "page",
    },
    ...projects.map((project) => ({
      locked: project.locked === true,
      path: project.href ?? `/project/${project.slug}`,
      projectType: project.type,
      website: project.website,
      type: "project",
    })),
    ...collections.map((collection) => ({
      locked: collection.locked === true,
      path: collection.href ?? `/project/${collection.slug}`,
      projectType: collection.type,
      slug: collection.slug,
      softwareSites,
      type: "project",
    })),
    ...(collections.some(({ slug }) => slug === "japan")
      ? [
          {
            contextCollection: "japan",
            path: "/project/japan-day-1?collection=japan",
            projectType: "gallery",
            type: "project",
          },
        ]
      : []),
  ];
};

const formatRect = (rect) =>
  rect
    ? `${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.width)}x${Math.round(rect.height)}`
    : "missing";

const rectsOverlap = (a, b) =>
  a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// A decoded preview can be visible while the slideshow still waits for the full image.
const waitForSlide = (page) =>
  page.waitForFunction(() => {
    const image = document.querySelector("[data-lightbox-image]");
    return (
      image instanceof HTMLImageElement &&
      image.getAttribute("aria-busy") === "false" &&
      image.complete &&
      image.naturalWidth > 1
    );
  });

const checkRoute = async ({ page, route, viewport }) => {
  const badResponses = [];
  const pageErrors = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    const url = response.url();

    if ((url.includes("/r2/") || url.includes("_astro")) && response.status() >= 400) {
      badResponses.push(`${response.status()} ${url}`);
    }
  });

  const navigation = await page.goto(new URL(route.path, origin).toString(), {
    timeout: 60_000,
    waitUntil: "networkidle",
  });

  if (shouldWriteScreenshots) {
    await mkdir(join("tmp", "site-verify"), {
      recursive: true,
    });
    await page.screenshot({
      fullPage: false,
      path: join(
        "tmp",
        "site-verify",
        `${route.path.replaceAll("/", "_").replace(/^_$/, "home")}-${viewport.name}.png`,
      ),
    });
  }

  const pageMetrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const brokenImages = Array.from(document.images)
      .filter((image) => image.complete && image.naturalWidth === 0)
      .map((image) => image.currentSrc || image.src || image.alt)
      .slice(0, 8);
    const mismatchedPhotoHeights = Array.from(document.querySelectorAll(".photo")).filter(
      (photo) => {
        const image = photo.querySelector("img");

        if (!image) {
          return false;
        }

        const photoRect = photo.getBoundingClientRect();
        const imageRect = image.getBoundingClientRect();

        return Math.abs(photoRect.height - imageRect.height) > 2;
      },
    ).length;

    return {
      brokenImages,
      mismatchedPhotoHeights,
      overflowX: doc.scrollWidth > doc.clientWidth + 1,
    };
  });

  const failures = [];
  if (!navigation?.ok()) failures.push(`page returned ${navigation?.status() ?? "no response"}`);

  if (badResponses.length > 0) {
    failures.push(`bad asset responses: ${badResponses.slice(0, 5).join(", ")}`);
  }

  if (pageErrors.length > 0) {
    failures.push(`uncaught page errors: ${pageErrors.slice(0, 3).join(" | ")}`);
  }

  if (pageMetrics.overflowX) {
    failures.push("page has horizontal overflow");
  }

  if (pageMetrics.brokenImages.length > 0) {
    failures.push(`broken images: ${pageMetrics.brokenImages.join(", ")}`);
  }

  if (pageMetrics.mismatchedPhotoHeights > 0) {
    failures.push(
      `${pageMetrics.mismatchedPhotoHeights} photo tiles have mismatched image heights`,
    );
  }

  if (route.path === "/tracker" && viewport.isMobile) {
    const dialog = page.locator("#tracker-dialog");
    await page.locator("#tracker-grid [data-entry]:visible").first().tap();
    await dialog.waitFor({ state: "visible" });
    await page.touchscreen.tap(viewport.width / 2, 6);
    if (await dialog.isVisible())
      failures.push("tapping the backdrop did not close Tracker details");
  }

  if (route.path === "/projects") {
    const cards = page.locator("#projects .project-card:visible");
    const visibleLinks = () =>
      cards.evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    const overview = await visibleLinks();
    const types = { albums: "gallery", videos: "media", github: "software", blog: "blog" };
    for (const [key, type] of Object.entries(types)) {
      const expected = route.projects
        .filter((p) => p.type === type)
        .map((p) => (type === "software" ? p.website : p.href));
      const link = page.locator(`.project-filters a[data-filter="${key}"]`);
      if ((await link.count()) !== (expected.length ? 1 : 0)) {
        failures.push(`unexpected filter availability for ${key}`);
        continue;
      }
      if (!expected.length) continue;
      await link.click();
      if (
        (await link.getAttribute("aria-current")) !== "true" ||
        !isDeepStrictEqual(await visibleLinks(), expected)
      ) {
        failures.push(`incorrect projects for ${key}`);
      }
    }
    await page.locator('.project-filters a[data-filter="overview"]').click();
    if (!overview.length || !isDeepStrictEqual(await visibleLinks(), overview)) {
      failures.push("project overview did not restore the original grid");
    }
  }

  if (route.type === "project") {
    if (route.locked) {
      const lockMetrics = await page.evaluate(() => ({
        hasAuthForm: Boolean(document.querySelector(".album-auth")),
        leaksR2Path: document.body.innerHTML.includes("/r2/"),
      }));

      if (!lockMetrics.hasAuthForm) {
        failures.push("locked project does not show an auth form");
      }

      if (lockMetrics.leaksR2Path) {
        failures.push("locked project leaks image paths before auth");
      }

      return {
        failures,
        metrics: pageMetrics,
        route: route.path,
        viewport: viewport.name,
      };
    }

    if (route.projectType === "gallery") {
      if (route.contextCollection) {
        const contextMetrics = await page.evaluate(() => {
          const link = document.querySelector(".kicker .kicker-link");

          return {
            hasCollectionLink: Boolean(link),
            href: link?.getAttribute("href") ?? "",
            text: link?.textContent ?? "",
          };
        });

        if (!contextMetrics.hasCollectionLink) {
          failures.push("collection context route has no clickable collection kicker");
        }

        if (!contextMetrics.href.includes(`/project/${route.contextCollection}`)) {
          failures.push("collection context kicker does not link to the collection");
        }

        if (!contextMetrics.text.trim()) {
          failures.push("collection context kicker has no label");
        }
      }

      const trigger = page.locator("[data-lightbox-trigger]").first();
      const triggerCount = await page.locator("[data-lightbox-trigger]").count();

      if (triggerCount === 0) {
        failures.push("album has no lightbox triggers");
      } else {
        await trigger.click();
        await page.locator("[data-lightbox-dialog][open]").waitFor({
          timeout: 10_000,
        });
        await waitForSlide(page);

        const viewerMetrics = await page.evaluate(() => {
          const image = document.querySelector("[data-lightbox-image]");
          const controls = document.querySelector(".lightbox-controls");
          return {
            controlsRect: controls?.getBoundingClientRect().toJSON(),
            imageRect: image?.getBoundingClientRect().toJSON(),
          };
        });

        if (rectsOverlap(viewerMetrics.imageRect, viewerMetrics.controlsRect)) {
          failures.push(
            `lightbox controls overlap image (${formatRect(viewerMetrics.controlsRect)} over ${formatRect(
              viewerMetrics.imageRect,
            )})`,
          );
        }

        const playButton = page.locator("[data-lightbox-play]");
        await playButton.click();
        const isProgressing = await playButton.evaluate(
          (button) =>
            button.classList.contains("is-playing") && button.classList.contains("is-progressing"),
        );

        if (!isProgressing && triggerCount > 1) {
          failures.push("slideshow play button did not enter progress state");
        }

        await page.keyboard.press("Escape");
        await page.waitForFunction(
          () => !document.querySelector("[data-lightbox-dialog]")?.hasAttribute("open"),
        );
      }
    } else if (route.projectType === "software") {
      const links = await page
        .locator(".software-actions a")
        .evaluateAll((anchors) => anchors.map((anchor) => anchor.href));
      const [website, source] = links;
      if (
        !source?.startsWith("https://github.com/paulbalaji/") &&
        !source?.startsWith(new URL("/source/", route.website).href)
      ) {
        failures.push("software project is missing its source link");
      }
      if (website !== route.website) {
        failures.push("software project is missing its live site");
      }
    } else if (route.projectType === "media") {
      const mediaMetrics = await page.evaluate(() => {
        const iframe = document.querySelector(".project-embed iframe");
        const src = iframe instanceof HTMLIFrameElement ? iframe.src : "";
        const allow = iframe instanceof HTMLIFrameElement ? iframe.allow : "";

        return {
          hasIframe: iframe instanceof HTMLIFrameElement,
          hasAutoplay: src.includes("autoplay=1") || allow.includes("autoplay"),
          usesYouTubeEmbed: src.includes("youtube-nocookie.com/embed/"),
        };
      });

      if (!mediaMetrics.hasIframe) {
        failures.push("media project has no embed");
      }

      if (!mediaMetrics.usesYouTubeEmbed) {
        failures.push("media project does not use the expected YouTube embed");
      }

      if (mediaMetrics.hasAutoplay) {
        failures.push("media project enables autoplay");
      }
    } else if (route.projectType === "collection") {
      const collectionMetrics = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll(".collection-grid .project-card"));
        const data = document.getElementById("collection-slideshow");
        const galleries = data ? JSON.parse(data.textContent) : [];

        return {
          childCount: cards.length,
          childHrefs: cards.map((card) => card.getAttribute("href") ?? ""),
          hasSlideshowButton: Boolean(document.querySelector("[data-slideshow-open]")),
          lightboxItemCount: galleries.reduce((count, gallery) => count + gallery.photos.length, 0),
          lightboxProjectSlugs: [...new Set(galleries.map((gallery) => gallery.projectSlug))],
        };
      });

      if (collectionMetrics.childCount === 0) {
        failures.push("collection project has no child project cards");
      }

      if (route.slug === "github") {
        if (
          !isDeepStrictEqual(
            collectionMetrics.childHrefs.toSorted(),
            route.softwareSites.toSorted(),
          )
        ) {
          failures.push("GitHub cards must link directly to the project websites");
        }
      } else if (
        collectionMetrics.childHrefs.some((href) => !href.includes(`collection=${route.slug}`))
      ) {
        failures.push("collection child cards do not preserve collection context");
      }

      if (collectionMetrics.lightboxItemCount > 0 && viewport.name !== "mobile") {
        if (!collectionMetrics.hasSlideshowButton) {
          failures.push("gallery collection has lightbox items but no slideshow button");
        } else {
          await page.locator("[data-slideshow-open]").click();
          await page.locator("[data-lightbox-dialog][open]").waitFor({
            timeout: 10_000,
          });
          await waitForSlide(page);

          const playButton = page.locator("[data-lightbox-play]");
          const isProgressing = await playButton.evaluate(
            (button) =>
              button.classList.contains("is-playing") &&
              button.classList.contains("is-progressing"),
          );

          if (!isProgressing && collectionMetrics.lightboxItemCount > 1) {
            failures.push("collection slideshow play button did not enter progress state");
          }

          await page.keyboard.press("Escape");
          await page.waitForFunction(
            () => !document.querySelector("[data-lightbox-dialog]")?.hasAttribute("open"),
          );
        }
      }

      if (route.slug === "japan" && collectionMetrics.lightboxProjectSlugs.length < 2) {
        failures.push("Japan collection slideshow does not include multiple day projects");
      }
    }
  }

  return {
    failures,
    metrics: pageMetrics,
    route: route.path,
    viewport: viewport.name,
  };
};

const routes = await getRoutes();
const browser = await chromium.launch({
  headless: true,
});
const results = [];

try {
  for (const route of routes) {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        isMobile: viewport.isMobile ?? false,
        hasTouch: route.path === "/tracker" && !!viewport.isMobile,
        viewport: {
          height: viewport.height,
          width: viewport.width,
        },
      });
      const cookie = previewCookie(new URL(origin).origin);
      if (cookie) await context.addCookies([cookie]);
      const page = await context.newPage();

      try {
        results.push(await checkRoute({ page, route, viewport }));
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}

const failures = results.filter((result) => result.failures.length > 0);

console.log(
  JSON.stringify(
    {
      failures,
      origin,
      routes: routes.map((route) => route.path),
      viewports: viewports.map((viewport) => viewport.name),
    },
    null,
    2,
  ),
);

if (failures.length > 0) {
  process.exitCode = 1;
}
