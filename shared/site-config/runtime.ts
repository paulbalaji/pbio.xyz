import { albumCovers, type AlbumImageReference } from "@config/album-covers";
import { albums, getAlbumBySlug, listedAlbums, type AlbumConfig } from "@config/albums";
import { carousels as staticCarousels, type CarouselConfig } from "@config/carousels";
import {
  configProjects,
  projectSummaryFromConfig,
  type CollectionProject,
  type ConfigProject,
  type Project,
  type ProjectCollectionContext,
  type ProjectCover,
  type ProjectSummary,
} from "@config/projects";
import type { DateDisplay } from "@config/dates";
import { resolveProjectCoverSrc } from "@shared/images/local";

export const siteConfigKeys = {
  albumPreviews: "manifests/site/v1/album-previews.json",
  carousels: "manifests/site/v1/carousels.json",
  collections: "manifests/site/v1/collections.json",
} as const;

type SiteConfigSource = "r2" | "static";

export type AlbumPreview = {
  cover: AlbumImageReference;
  featured: AlbumImageReference[];
};

export type AlbumPreviewMap = Record<string, AlbumPreview>;

type AlbumPreviewsDocument = {
  albums: AlbumPreviewMap;
  generatedAt: string;
  schemaVersion: 1;
};

type CarouselImageDocument =
  | {
      albumSlug: string;
      alt?: string;
      href?: string;
      label?: string;
      type: "album-cover";
    }
  | {
      albumSlug: string;
      alt?: string;
      featuredIndex?: number;
      href?: string;
      label?: string;
      type: "album-featured";
    }
  | {
      alt: string;
      href?: string;
      label: string;
      src: string;
      type: "image";
    };

type CarouselsDocument = {
  carousels: Record<
    string,
    {
      description: string;
      images: CarouselImageDocument[];
      prefix?: string;
      title: string;
    }
  >;
  generatedAt: string;
  schemaVersion: 1;
};

type CollectionCoverDocument =
  | {
      albumSlug: string;
      type: "album-cover";
    }
  | {
      projectSlug: string;
      type: "project-cover";
    }
  | ({
      type: "image";
    } & ProjectCover);

type CollectionDocument = {
  cover: CollectionCoverDocument;
  date: string;
  dateDisplay?: DateDisplay;
  description: string;
  groups: {
    projectSlugs: string[];
    title?: string;
  }[];
  listed?: boolean;
  location?: string;
  slug: string;
  sortDate?: string;
  title: string;
};

type CollectionsDocument = {
  collections: CollectionDocument[];
  generatedAt: string;
  schemaVersion: 1;
};

type ValidationResult<T> =
  | {
      issues?: string[];
      value: T;
    }
  | {
      issues: string[];
      value?: undefined;
    };

export type SiteProjectData = {
  getCollectionGalleryProjectSummaries: (project: CollectionProject) => ProjectSummary[];
  getCollectionProjectGroups: (
    project: CollectionProject,
  ) => { title?: string; projects: ProjectSummary[] }[];
  getPrimaryProjectCollectionContext: (
    projectSlug: string,
    preferredCollectionSlug?: string | null,
  ) => ProjectCollectionContext | undefined;
  getProjectBySlug: (slug: string) => Project | undefined;
  getProjectCollectionContexts: (projectSlug: string) => ProjectCollectionContext[];
  getProjectSummaryBySlug: (slug: string) => ProjectSummary | undefined;
  listedCollections: ProjectSummary[];
  listedProjects: ProjectSummary[];
  listedWorkProjects: ProjectSummary[];
  primaryCollectionTitleByProjectSlug: Record<string, string>;
};

const siteConfigPending = new Map<string, Promise<{ source: SiteConfigSource; value: unknown }>>();
const schemaVersion = 1;
const siteConfigEdgeCacheTtlSeconds = 300;

const siteConfigEdgeCacheKey = (key: string) =>
  new Request(new URL(`/__pbio-site-config-cache/${key}`, "https://pbio.xyz"));

const staticAlbumPreviews: AlbumPreviewMap = Object.fromEntries(
  Object.entries(albumCovers).map(([slug, preview]) => [
    slug,
    {
      cover: preview.cover,
      featured: [...preview.featured],
    },
  ]),
);
const staticCollectionProjects = configProjects.filter(
  (project): project is CollectionProject => project.type === "collection",
);
const staticNonCollectionProjects = configProjects.filter(
  (project): project is Exclude<ConfigProject, CollectionProject> => project.type !== "collection",
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPositiveFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const optionalString = (value: unknown) => value === undefined || typeof value === "string";

const isValidDateString = (value: unknown) =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

const sortedByDate = (project: ProjectSummary) => project.sortDate ?? project.date;

const compareProjectsBySortDate = (left: ProjectSummary, right: ProjectSummary) =>
  sortedByDate(right).localeCompare(sortedByDate(left));

const allAlbums = () => Object.values(albums);

const albumBySlug = () => new Map(allAlbums().map((album) => [album.slug, album]));

const objectKeyAlbum = (objectKey: string) =>
  allAlbums().find((album) => objectKey.startsWith(album.prefix));

const isAllowedRawSiteImageSrc = (src: string) => {
  if (resolveProjectCoverSrc(src) !== src) {
    return true;
  }

  if (src.startsWith("/r2/albums/")) {
    return Boolean(objectKeyAlbum(src.slice("/r2/".length)));
  }

  try {
    const url = new URL(src);
    return url.protocol === "https:" && url.hostname === "i.ytimg.com";
  } catch {
    return false;
  }
};

const logSiteConfigFallback = (label: string, issues: string[]) => {
  console.warn(`[site-config] using static ${label} fallback: ${issues.join("; ")}`);
};

const readSiteConfig = async <T>({
  bucket,
  bypassCache = false,
  fallback,
  key,
  label,
  validate,
}: {
  bucket: R2Bucket | undefined;
  bypassCache?: boolean;
  fallback: T;
  key: string;
  label: string;
  validate: (value: unknown) => ValidationResult<T>;
}): Promise<{ source: SiteConfigSource; value: T }> => {
  if (!bucket) {
    return { source: "static", value: fallback };
  }

  const pendingKey = bypassCache ? `${key}:uncached` : key;
  const pending = siteConfigPending.get(pendingKey) as
    | Promise<{ source: SiteConfigSource; value: T }>
    | undefined;

  if (pending) {
    return pending;
  }

  const request = (async () => {
    const edgeCache =
      bypassCache || typeof caches === "undefined"
        ? undefined
        : await caches.open("pbio-site-config-v1");
    const edgeCacheKey = siteConfigEdgeCacheKey(key);

    if (edgeCache) {
      try {
        const cachedResponse = await edgeCache.match(edgeCacheKey);

        if (cachedResponse) {
          const result = validate(await cachedResponse.json());

          if (result.value) {
            return { source: "r2" as const, value: result.value };
          }
        }
      } catch {
        // Local and preview runtimes may not provide a functional zone cache.
      }
    }

    try {
      const object = await bucket.get(key);

      if (!object) {
        return { source: "static" as const, value: fallback };
      }

      const result = validate(await object.json());

      if (!result.value) {
        logSiteConfigFallback(label, result.issues ?? ["document is invalid"]);

        return { source: "static" as const, value: fallback };
      }

      if (edgeCache) {
        try {
          await edgeCache.put(
            edgeCacheKey,
            Response.json(result.value, {
              headers: {
                "Cache-Control": `public, max-age=${siteConfigEdgeCacheTtlSeconds}`,
                "Cache-Tag": "site-config",
              },
            }),
          );
        } catch {
          // R2 remains the source of truth when edge caching is unavailable.
        }
      }

      return { source: "r2" as const, value: result.value };
    } catch (error) {
      logSiteConfigFallback(label, [error instanceof Error ? error.message : String(error)]);

      return { source: "static" as const, value: fallback };
    }
  })();

  siteConfigPending.set(pendingKey, request);

  try {
    return await request;
  } finally {
    if (siteConfigPending.get(pendingKey) === request) {
      siteConfigPending.delete(pendingKey);
    }
  }
};

const imageReferenceFor = (
  value: unknown,
  album: Pick<AlbumConfig, "prefix" | "slug">,
): AlbumImageReference | string => {
  if (!isRecord(value)) {
    return "image reference is not an object";
  }

  const { alt, height, objectKey, src, width } = value;

  if (typeof objectKey !== "string" || !objectKey.startsWith(album.prefix)) {
    return `${album.slug}: image objectKey is outside the album prefix`;
  }

  if (typeof src !== "string" || src !== `/r2/${objectKey}`) {
    return `${album.slug}: image src does not match objectKey`;
  }

  if (typeof alt !== "string" || alt.length === 0) {
    return `${album.slug}: image alt is missing`;
  }

  if (!isPositiveFiniteNumber(width) || !isPositiveFiniteNumber(height)) {
    return `${album.slug}: image dimensions are invalid`;
  }

  return {
    alt,
    height,
    objectKey,
    src,
    width,
  };
};

const validateAlbumPreviews = (value: unknown): ValidationResult<AlbumPreviewsDocument> => {
  const issues: string[] = [];

  if (!isRecord(value)) {
    return { issues: ["album previews document is not an object"] };
  }

  if (value.schemaVersion !== schemaVersion) {
    issues.push("schemaVersion must be 1");
  }

  if (!isValidDateString(value.generatedAt)) {
    issues.push("generatedAt is invalid");
  }

  if (!isRecord(value.albums)) {
    issues.push("albums is not an object");
  }

  if (issues.length > 0 || !isRecord(value.albums)) {
    return { issues };
  }

  const knownAlbums = albumBySlug();
  const previewAlbums: AlbumPreviewMap = {};

  for (const [slug, preview] of Object.entries(value.albums)) {
    const album = knownAlbums.get(slug);

    if (!album) {
      // Older R2 documents may still carry previews now supplied privately at runtime.
      continue;
    }

    if (!isRecord(preview)) {
      issues.push(`${slug}: preview is not an object`);
      continue;
    }

    const cover = imageReferenceFor(preview.cover, album);

    if (typeof cover === "string") {
      issues.push(cover);
    }

    if (!Array.isArray(preview.featured)) {
      issues.push(`${slug}: featured is not an array`);
      continue;
    }

    const featured = preview.featured.map((image) => imageReferenceFor(image, album));
    const featuredIssues = featured.filter((image): image is string => typeof image === "string");

    issues.push(...featuredIssues);

    if (typeof cover !== "string" && featuredIssues.length === 0) {
      previewAlbums[slug] = {
        cover,
        featured: featured.filter(
          (image): image is AlbumImageReference => typeof image !== "string",
        ),
      };
    }
  }

  return issues.length > 0
    ? { issues }
    : {
        value: {
          albums: previewAlbums,
          generatedAt: value.generatedAt as string,
          schemaVersion,
        },
      };
};

export const loadAlbumPreviews = async (
  bucket: R2Bucket | undefined,
  { bypassCache = false }: { bypassCache?: boolean } = {},
): Promise<AlbumPreviewMap> => {
  const { source, value } = await readSiteConfig({
    bucket,
    bypassCache,
    fallback: {
      albums: staticAlbumPreviews,
      generatedAt: new Date(0).toISOString(),
      schemaVersion,
    },
    key: siteConfigKeys.albumPreviews,
    label: "album previews",
    validate: validateAlbumPreviews,
  });

  return source === "r2" ? { ...staticAlbumPreviews, ...value.albums } : value.albums;
};

const coverFromDocument = (
  cover: CollectionCoverDocument,
  previews: AlbumPreviewMap,
  projectSummaryBySlug: (slug: string) => ProjectSummary | undefined,
): ProjectCover | undefined => {
  if (cover.type === "album-cover") {
    return previews[cover.albumSlug]?.cover;
  }

  if (cover.type === "project-cover") {
    const project = projectSummaryBySlug(cover.projectSlug);

    return project
      ? {
          alt: project.coverAlt,
          height: project.coverHeight,
          src: project.cover,
          width: project.coverWidth,
        }
      : undefined;
  }

  return {
    alt: cover.alt,
    height: cover.height,
    src: resolveProjectCoverSrc(cover.src),
    width: cover.width,
  };
};

const validateCoverDocument = (
  cover: unknown,
  knownProjectSlugs: Set<string>,
  previews: AlbumPreviewMap,
) => {
  if (!isRecord(cover)) {
    return "cover is not an object";
  }

  if (cover.type === "album-cover") {
    if (typeof cover.albumSlug !== "string" || !previews[cover.albumSlug]) {
      return "cover albumSlug does not resolve";
    }

    return undefined;
  }

  if (cover.type === "project-cover") {
    if (typeof cover.projectSlug !== "string" || !knownProjectSlugs.has(cover.projectSlug)) {
      return "cover projectSlug does not resolve";
    }

    return undefined;
  }

  if (cover.type === "image") {
    if (
      typeof cover.src !== "string" ||
      !isAllowedRawSiteImageSrc(cover.src) ||
      typeof cover.alt !== "string" ||
      !isPositiveFiniteNumber(cover.width) ||
      !isPositiveFiniteNumber(cover.height)
    ) {
      return "cover image reference is invalid";
    }

    return undefined;
  }

  return "cover type is invalid";
};

const validateCollections = (
  value: unknown,
  previews: AlbumPreviewMap,
): ValidationResult<CollectionsDocument> => {
  const issues: string[] = [];

  if (!isRecord(value)) {
    return { issues: ["collections document is not an object"] };
  }

  if (value.schemaVersion !== schemaVersion) {
    issues.push("schemaVersion must be 1");
  }

  if (!isValidDateString(value.generatedAt)) {
    issues.push("generatedAt is invalid");
  }

  if (!Array.isArray(value.collections)) {
    issues.push("collections is not an array");
  }

  if (issues.length > 0 || !Array.isArray(value.collections)) {
    return { issues };
  }

  const knownProjectSlugs = new Set([
    ...listedAlbums.map((album) => album.slug),
    ...staticNonCollectionProjects.map((project) => project.slug),
  ]);
  const seenSlugs = new Set<string>();
  const collections: CollectionDocument[] = [];

  for (const collection of value.collections) {
    if (!isRecord(collection)) {
      issues.push("collection is not an object");
      continue;
    }

    const slug = collection.slug;

    if (typeof slug !== "string" || slug.length === 0) {
      issues.push("collection slug is missing");
      continue;
    }

    if (seenSlugs.has(slug)) {
      issues.push(`${slug}: duplicate collection slug`);
      continue;
    }

    seenSlugs.add(slug);

    if (knownProjectSlugs.has(slug)) {
      issues.push(`${slug}: collection slug conflicts with an existing project`);
    }

    if (
      typeof collection.title !== "string" ||
      typeof collection.description !== "string" ||
      !isValidDateString(collection.date) ||
      !optionalString(collection.dateDisplay) ||
      !optionalString(collection.sortDate) ||
      !optionalString(collection.location) ||
      (collection.listed !== undefined && typeof collection.listed !== "boolean")
    ) {
      issues.push(`${slug}: collection metadata is invalid`);
    }

    if (collection.sortDate !== undefined && !isValidDateString(collection.sortDate)) {
      issues.push(`${slug}: sortDate is invalid`);
    }

    const coverIssue = validateCoverDocument(collection.cover, knownProjectSlugs, previews);

    if (coverIssue) {
      issues.push(`${slug}: ${coverIssue}`);
    }

    if (!Array.isArray(collection.groups)) {
      issues.push(`${slug}: groups is not an array`);
      continue;
    }

    for (const group of collection.groups) {
      if (!isRecord(group) || !optionalString(group.title) || !Array.isArray(group.projectSlugs)) {
        issues.push(`${slug}: group is invalid`);
        continue;
      }

      for (const projectSlug of group.projectSlugs) {
        if (typeof projectSlug !== "string" || !knownProjectSlugs.has(projectSlug)) {
          issues.push(`${slug}: group projectSlug ${String(projectSlug)} does not resolve`);
        }
      }
    }

    collections.push(collection as CollectionDocument);
  }

  return issues.length > 0
    ? { issues }
    : {
        value: {
          collections,
          generatedAt: value.generatedAt as string,
          schemaVersion,
        },
      };
};

const projectSummaryFromAlbum = (album: AlbumConfig, previews: AlbumPreviewMap): ProjectSummary => {
  const preview = album.imageSlug ? previews[album.imageSlug]?.cover : undefined;

  return {
    cover: preview?.src ?? album.cover,
    coverAlt: preview?.alt ?? `${album.title} project cover`,
    coverHeight: preview?.height ?? 720,
    coverWidth: preview?.width ?? 1280,
    date: album.date,
    dateDisplay: album.dateDisplay ?? "month",
    description: album.description,
    href: `/project/${album.slug}`,
    location: album.location,
    locked: album.visibility === "password",
    slug: album.slug,
    sortDate: album.sortDate,
    source: "album",
    title: album.title,
    type: "gallery",
  };
};

const galleryProjectFromAlbum = (album: AlbumConfig): Project => ({
  albumSlug: album.slug,
  slug: album.slug,
  source: "album",
  type: "gallery",
});

const createSiteProjectData = (
  previews: AlbumPreviewMap,
  collectionProjects: CollectionProject[],
): SiteProjectData => {
  const projects = [...staticNonCollectionProjects, ...collectionProjects];
  const listedConfigProjectBySlug = new Map(
    projects
      .filter((project) => project.listed !== false)
      .map((project) => [project.slug, project]),
  );

  const getProjectBySlug = (slug: string): Project | undefined => {
    const configProject = listedConfigProjectBySlug.get(slug);

    if (configProject) {
      return configProject;
    }

    const album = getAlbumBySlug(slug);

    return album ? galleryProjectFromAlbum(album) : undefined;
  };

  const getProjectSummaryBySlug = (slug: string): ProjectSummary | undefined => {
    const configProject = listedConfigProjectBySlug.get(slug);

    if (configProject) {
      return projectSummaryFromConfig(configProject);
    }

    const album = getAlbumBySlug(slug);

    return album ? projectSummaryFromAlbum(album, previews) : undefined;
  };

  const listedProjects = [
    ...listedAlbums.map((album) => projectSummaryFromAlbum(album, previews)),
    ...projects
      .filter((project) => project.listed !== false)
      .map((project) => projectSummaryFromConfig(project)),
  ].toSorted(compareProjectsBySortDate);
  const listedWorkProjects = listedProjects.filter((project) => project.type !== "collection");
  const listedCollections = listedProjects.filter((project) => project.type === "collection");
  const collectionProjectBySlug = new Map(
    collectionProjects.map((project) => [project.slug, project]),
  );

  const getCollectionProjectSlugs = (collectionSlug: string) =>
    collectionProjectBySlug.get(collectionSlug)?.groups.flatMap((group) => group.projectSlugs);

  const getProjectCollectionContexts = (projectSlug: string): ProjectCollectionContext[] =>
    listedCollections.flatMap((collection) => {
      const projectSlugs = getCollectionProjectSlugs(collection.slug);

      if (!projectSlugs) {
        return [];
      }

      const index = projectSlugs.indexOf(projectSlug);

      if (index === -1) {
        return [];
      }

      return [
        {
          collection,
          index,
          next: projectSlugs[index + 1]
            ? getProjectSummaryBySlug(projectSlugs[index + 1])
            : undefined,
          previous: projectSlugs[index - 1]
            ? getProjectSummaryBySlug(projectSlugs[index - 1])
            : undefined,
          total: projectSlugs.length,
        },
      ];
    });

  const getPrimaryProjectCollectionContext = (
    projectSlug: string,
    preferredCollectionSlug?: string | null,
  ) => {
    const contexts = getProjectCollectionContexts(projectSlug);

    return (
      contexts.find((context) => context.collection.slug === preferredCollectionSlug) ?? contexts[0]
    );
  };

  const getCollectionProjectGroups = (project: CollectionProject) =>
    project.groups.map((group) => ({
      title: group.title,
      projects: group.projectSlugs
        .map((projectSlug) => getProjectSummaryBySlug(projectSlug))
        .filter((summary): summary is ProjectSummary => Boolean(summary)),
    }));

  const getCollectionGalleryProjectSummaries = (project: CollectionProject) =>
    project.groups
      .flatMap((group) => group.projectSlugs)
      .map((projectSlug) => getProjectSummaryBySlug(projectSlug))
      .filter((summary): summary is ProjectSummary => summary?.type === "gallery");

  const primaryCollectionTitleByProjectSlug = Object.fromEntries(
    listedWorkProjects.flatMap((project) => {
      const context = getPrimaryProjectCollectionContext(project.slug);

      return context ? [[project.slug, context.collection.title]] : [];
    }),
  );

  return {
    getCollectionGalleryProjectSummaries,
    getCollectionProjectGroups,
    getPrimaryProjectCollectionContext,
    getProjectBySlug,
    getProjectCollectionContexts,
    getProjectSummaryBySlug,
    listedCollections,
    listedProjects,
    listedWorkProjects,
    primaryCollectionTitleByProjectSlug,
  };
};

const collectionProjectsFromDocument = (
  collections: CollectionDocument[],
  previews: AlbumPreviewMap,
): CollectionProject[] => {
  const staticProjectData = createSiteProjectData(previews, staticCollectionProjects);

  return collections.flatMap((collection) => {
    const cover = coverFromDocument(
      collection.cover,
      previews,
      staticProjectData.getProjectSummaryBySlug,
    );

    if (!cover) {
      return [];
    }

    return [
      {
        cover,
        date: collection.date,
        dateDisplay: collection.dateDisplay,
        description: collection.description,
        groups: collection.groups,
        listed: collection.listed,
        location: collection.location,
        slug: collection.slug,
        sortDate: collection.sortDate,
        title: collection.title,
        type: "collection" as const,
      },
    ];
  });
};

const loadCollectionProjects = async (
  bucket: R2Bucket | undefined,
  previews: AlbumPreviewMap,
): Promise<CollectionProject[]> => {
  const { source, value } = await readSiteConfig({
    bucket,
    fallback: {
      collections: staticCollectionProjects.map((project) => ({
        cover: {
          alt: project.cover.alt,
          height: project.cover.height,
          src: project.cover.src,
          type: "image" as const,
          width: project.cover.width,
        },
        date: project.date,
        dateDisplay: project.dateDisplay,
        description: project.description,
        groups: project.groups,
        listed: project.listed,
        location: project.location,
        slug: project.slug,
        sortDate: project.sortDate,
        title: project.title,
      })),
      generatedAt: new Date(0).toISOString(),
      schemaVersion,
    },
    key: siteConfigKeys.collections,
    label: "collections",
    validate: (document) => validateCollections(document, previews),
  });

  return source === "r2"
    ? collectionProjectsFromDocument(value.collections, previews)
    : staticCollectionProjects;
};

export const loadSiteProjects = async (bucket: R2Bucket | undefined): Promise<SiteProjectData> => {
  const previews = await loadAlbumPreviews(bucket);
  const collections = await loadCollectionProjects(bucket, previews);

  return createSiteProjectData(previews, collections);
};

const validateCarousels = (value: unknown): ValidationResult<CarouselsDocument> => {
  const issues: string[] = [];

  if (!isRecord(value)) {
    return { issues: ["carousels document is not an object"] };
  }

  if (value.schemaVersion !== schemaVersion) {
    issues.push("schemaVersion must be 1");
  }

  if (!isValidDateString(value.generatedAt)) {
    issues.push("generatedAt is invalid");
  }

  if (!isRecord(value.carousels)) {
    issues.push("carousels is not an object");
  }

  if (issues.length > 0 || !isRecord(value.carousels)) {
    return { issues };
  }

  const carousels: CarouselsDocument["carousels"] = {};

  for (const [slug, carousel] of Object.entries(value.carousels)) {
    if (!isRecord(carousel)) {
      issues.push(`${slug}: carousel is not an object`);
      continue;
    }

    if (
      typeof carousel.title !== "string" ||
      typeof carousel.description !== "string" ||
      !optionalString(carousel.prefix) ||
      !Array.isArray(carousel.images)
    ) {
      issues.push(`${slug}: carousel metadata is invalid`);
      continue;
    }

    const images: CarouselImageDocument[] = [];

    for (const image of carousel.images) {
      if (!isRecord(image)) {
        issues.push(`${slug}: image is not an object`);
        continue;
      }

      if (image.type === "album-cover" || image.type === "album-featured") {
        if (
          typeof image.albumSlug !== "string" ||
          !getAlbumBySlug(image.albumSlug) ||
          !optionalString(image.alt) ||
          !optionalString(image.href) ||
          !optionalString(image.label)
        ) {
          issues.push(`${slug}: album image reference is invalid`);
          continue;
        }

        if (image.type === "album-featured" && image.featuredIndex !== undefined) {
          const featuredIndex = image.featuredIndex;

          if (
            typeof featuredIndex !== "number" ||
            !Number.isInteger(featuredIndex) ||
            featuredIndex < 0
          ) {
            issues.push(`${slug}: featuredIndex is invalid`);
            continue;
          }
        }

        images.push(image as CarouselImageDocument);
        continue;
      }

      if (image.type === "image") {
        if (
          typeof image.src !== "string" ||
          !isAllowedRawSiteImageSrc(image.src) ||
          typeof image.alt !== "string" ||
          typeof image.label !== "string" ||
          !optionalString(image.href)
        ) {
          issues.push(`${slug}: raw image reference is invalid`);
          continue;
        }

        images.push(image as CarouselImageDocument);
        continue;
      }

      issues.push(`${slug}: image type is invalid`);
    }

    carousels[slug] = {
      description: carousel.description,
      images,
      prefix: carousel.prefix,
      title: carousel.title,
    };
  }

  return issues.length > 0
    ? { issues }
    : {
        value: {
          carousels,
          generatedAt: value.generatedAt as string,
          schemaVersion,
        },
      };
};

const projectTarget = (slug: string, projects: SiteProjectData) => {
  const collection = projects.getPrimaryProjectCollectionContext(slug)?.collection;
  const project = projects.getProjectSummaryBySlug(slug);

  return {
    href: collection?.href ?? project?.href ?? `/project/${slug}`,
    label: collection?.title ?? project?.title ?? slug,
  };
};

const resolveCarouselImage = (
  image: CarouselImageDocument,
  previews: AlbumPreviewMap,
  projects: SiteProjectData,
): CarouselConfig["images"][number] | undefined => {
  if (image.type === "image") {
    return {
      alt: image.alt,
      label: image.label,
      src: resolveProjectCoverSrc(image.src),
      ...(image.href ? { href: image.href } : {}),
    };
  }

  const preview = previews[image.albumSlug];
  const reference =
    image.type === "album-cover" ? preview?.cover : preview?.featured[image.featuredIndex ?? 0];

  if (!reference) {
    return undefined;
  }

  const target = projectTarget(image.albumSlug, projects);

  return {
    alt: image.alt ?? reference.alt,
    ...target,
    href: image.href ?? target.href,
    label: image.label ?? target.label,
    src: reference.src,
  };
};

export const loadSiteCarousels = async (
  bucket: R2Bucket | undefined,
): Promise<Record<string, CarouselConfig>> => {
  const config = readSiteConfig<CarouselsDocument>({
    bucket,
    fallback: {
      carousels: {},
      generatedAt: new Date(0).toISOString(),
      schemaVersion,
    },
    key: siteConfigKeys.carousels,
    label: "carousels",
    validate: validateCarousels,
  });
  const [previews, projects, { source, value }] = await Promise.all([
    loadAlbumPreviews(bucket),
    loadSiteProjects(bucket),
    config,
  ]);

  if (source === "static") {
    return staticCarousels;
  }

  const resolved = Object.fromEntries(
    Object.entries(value.carousels).map(([slug, carousel]) => [
      slug,
      {
        description: carousel.description,
        images: carousel.images.flatMap((image) => {
          const resolvedImage = resolveCarouselImage(image, previews, projects);

          return resolvedImage ? [resolvedImage] : [];
        }),
        prefix: carousel.prefix ?? `carousels/${slug}/`,
        title: carousel.title,
      },
    ]),
  );

  if (Object.values(resolved).some((carousel) => carousel.images.length === 0)) {
    logSiteConfigFallback("carousels", ["resolved carousel has no images"]);
    return staticCarousels;
  }

  return resolved;
};
