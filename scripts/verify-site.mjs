import { mkdir } from "node:fs/promises";
import { join } from "node:path";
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
  const response = await fetch(new URL(path, origin));

  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }

  return response.json();
};

const getRoutes = async () => {
  const projects = await getJson("/api/projects");
  const collections = await getJson("/api/collections");

  if (!Array.isArray(projects)) {
    throw new Error("/api/projects did not return an array");
  }

  if (!Array.isArray(collections)) {
    throw new Error("/api/collections did not return an array");
  }

  const contextRoutes = collections.flatMap((collection) => {
    if (collection.slug !== "japan") {
      return [];
    }

    return ["japan-day-1", "japan-day-2", "japan-day-3"].map((slug, index) => ({
      contextCollection: "japan",
      contextIndex: index,
      contextTotal: 3,
      path: `/project/${slug}?collection=japan`,
      projectType: "gallery",
      type: "project",
    }));
  });

  return [
    {
      path: "/",
      type: "page",
    },
    {
      path: "/projects",
      type: "page",
    },
    {
      path: "/projects#collections",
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
      type: "project",
    })),
    ...collections.map((collection) => ({
      locked: collection.locked === true,
      path: collection.href ?? `/project/${collection.slug}`,
      projectType: collection.type,
      slug: collection.slug,
      type: "project",
    })),
    ...contextRoutes,
  ];
};

const formatRect = (rect) =>
  rect
    ? `${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.width)}x${Math.round(rect.height)}`
    : "missing";

const rectsOverlap = (a, b) =>
  a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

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

  await page.goto(new URL(route.path, origin).toString(), {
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
        await page.waitForFunction(() => {
          const image = document.querySelector("[data-lightbox-image]");

          return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 1;
        });

        const viewerMetrics = await page.evaluate(() => {
          const image = document.querySelector("[data-lightbox-image]");
          const controls = document.querySelector(".lightbox-controls");
          const close = document.querySelector("[data-lightbox-close]");
          const toPlainRect = (rect) =>
            rect
              ? {
                  bottom: rect.bottom,
                  height: rect.height,
                  left: rect.left,
                  right: rect.right,
                  top: rect.top,
                  width: rect.width,
                  x: rect.x,
                  y: rect.y,
                }
              : undefined;

          return {
            closeRect: toPlainRect(close?.getBoundingClientRect()),
            controlsRect: toPlainRect(controls?.getBoundingClientRect()),
            imageNaturalWidth: image instanceof HTMLImageElement ? image.naturalWidth : 0,
            imageRect: toPlainRect(image?.getBoundingClientRect()),
          };
        });

        if (rectsOverlap(viewerMetrics.imageRect, viewerMetrics.controlsRect)) {
          failures.push(
            `lightbox controls overlap image (${formatRect(viewerMetrics.controlsRect)} over ${formatRect(
              viewerMetrics.imageRect,
            )})`,
          );
        }

        if (rectsOverlap(viewerMetrics.imageRect, viewerMetrics.closeRect)) {
          failures.push(
            `lightbox close overlaps image (${formatRect(viewerMetrics.closeRect)} over ${formatRect(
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
      const collectionMetrics = await page.evaluate((routeSlug) => {
        const cards = Array.from(document.querySelectorAll(".collection-grid .project-card"));
        const lightboxItems = Array.from(document.querySelectorAll("[data-lightbox-item]"));

        return {
          childCount: cards.length,
          childHrefs: cards.map((card) => card.getAttribute("href") ?? ""),
          hasSlideshowButton: Boolean(document.querySelector("[data-slideshow-open]")),
          lightboxItemCount: lightboxItems.length,
          lightboxProjectSlugs: [
            ...new Set(
              lightboxItems
                .map((item) => item.getAttribute("data-lightbox-project-slug"))
                .filter(Boolean),
            ),
          ],
          routeSlug,
        };
      }, route.slug);

      if (collectionMetrics.childCount === 0) {
        failures.push("collection project has no child project cards");
      }

      if (
        collectionMetrics.childHrefs.some(
          (href) => !href.includes(`collection=${collectionMetrics.routeSlug}`),
        )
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
          await page.waitForFunction(() => {
            const image = document.querySelector("[data-lightbox-image]");

            return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 1;
          });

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

const browser = await chromium.launch({
  headless: true,
});
const routes = await getRoutes();
const results = [];

try {
  for (const route of routes) {
    for (const viewport of viewports) {
      const context = await browser.newContext({
        isMobile: viewport.isMobile ?? false,
        viewport: {
          height: viewport.height,
          width: viewport.width,
        },
      });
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
