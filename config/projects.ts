import { albumCovers, type AlbumSlug } from "./album-covers";
import { formatDateLabel, type DateDisplay } from "./dates";
import { youtubeCoverSrc } from "../shared/images/local";
import { getAlbumBySlug, getStaticAlbumPreview, listedAlbums, type AlbumConfig } from "./albums";

export type ProjectType = "gallery" | "media" | "software" | "blog" | "collection";

export type ProjectCover = {
  alt: string;
  height: number;
  src: string;
  width: number;
};

export type ProjectSummary = {
  slug: string;
  title: string;
  description: string;
  href: string;
  cover: string;
  coverAlt: string;
  coverHeight: number;
  coverWidth: number;
  type: ProjectType;
  location?: string;
  date: string;
  dateDisplay: DateDisplay;
  sortDate?: string;
  locked: boolean;
  source: "album" | "config";
};

export type GalleryProject = {
  slug: string;
  type: "gallery";
  source: "album";
  albumSlug: string;
};

type ProjectDetails = {
  slug: string;
  title: string;
  description: string;
  cover: ProjectCover;
  listed?: boolean;
  location?: string;
  date: string;
  dateDisplay?: DateDisplay;
  sortDate?: string;
};

export type SoftwareProject = ProjectDetails & {
  type: "software";
  repository: string;
  website: string;
};

export type MediaProject = ProjectDetails & {
  type: "media";
  media: {
    provider: "youtube";
    videoId: string;
    title: string;
    startSeconds?: number;
  };
};

export type BlogBlock =
  | {
      type: "heading";
      text: string;
    }
  | {
      type: "paragraph";
      text: string;
    }
  | {
      type: "list";
      items: string[];
    };

export type BlogProject = ProjectDetails & {
  type: "blog";
  body: BlogBlock[];
};

export type CollectionProject = ProjectDetails & {
  type: "collection";
  groups: {
    title?: string;
    projectSlugs: string[];
  }[];
};

export type ConfigProject = MediaProject | SoftwareProject | BlogProject | CollectionProject;
export type Project = GalleryProject | ConfigProject;

const coverFor = (slug: AlbumSlug): ProjectCover => albumCovers[slug].cover;

const saintChurchCover: ProjectCover = {
  alt: "Saint Church photograph",
  height: 6336,
  src: "/r2/albums/trust-your-hand/637d675b8f1fa3a465f51a2b.jpg",
  width: 9520,
};

const japanCollectionCover: ProjectCover = {
  ...albumCovers["japan-day-21"].cover,
  alt: "Japan photograph",
};

const youtubeCover = (videoId: string, alt: string): ProjectCover => ({
  alt,
  height: 720,
  src: youtubeCoverSrc(videoId),
  width: 1280,
});

const softwareCover = (name: string, alt: string): ProjectCover => ({
  src: `/project-covers/${name}.jpg`,
  width: 1280,
  height: 720,
  alt,
});

const softwareProjects: SoftwareProject[] = [
  {
    type: "software",
    slug: "airspace",
    title: "Airspace",
    date: "2026-12-21",
    description:
      "I revisited my university dissertation in Zig. Simulate drone deliveries across ten cities and see how dispatch decisions change flight times.",
    cover: softwareCover(
      "airspace",
      "Airspace simulating drone traffic over Tower Bridge. Map © OpenStreetMap contributors.",
    ),
    repository: "https://github.com/paulbalaji/airspace",
    website: "https://airspace.pbio.xyz/",
  },
  {
    type: "software",
    slug: "talos",
    title: "Talos",
    date: "2026-11-23",
    description:
      "A local review queue for GitHub pull requests. Talos watches for new commits, runs the reviewers you choose and lets you decide what to post.",
    cover: softwareCover("talos", "The Talos site with its red helmet and pull request queue."),
    repository: "https://github.com/paulbalaji/talos",
    website: "https://talos.pbio.xyz/",
  },
  {
    type: "software",
    slug: "skills",
    title: "Agent Skills",
    date: "2026-08-30",
    description:
      "The instructions I use with coding agents to review pull requests, track down build failures and check deployments.",
    cover: softwareCover("skills", "The searchable Agent Skills directory."),
    repository: "https://github.com/paulbalaji/skills",
    website: "https://skills.pbio.xyz/",
  },
  {
    type: "software",
    slug: "allonsy",
    title: "Allonsy",
    date: "2026-08-13",
    description:
      "A desktop app and Zig CLI for downloading video and audio. Start a download in the terminal and follow it in the same queue on your desktop.",
    cover: softwareCover("allonsy", "The Allonsy desktop download queue."),
    repository: "https://github.com/paulbalaji/allonsy",
    website: "https://allonsy.pbio.xyz/",
  },
  {
    type: "software",
    slug: "safu",
    title: "Safu",
    date: "2026-10-15",
    description:
      "I built Safu to coordinate Safe transactions without relying on the Safe Transaction Service. I’ve since retired the hosted app.",
    cover: softwareCover("safu", "A sleeping safe on Safu’s retirement page."),
    repository: "https://github.com/paulbalaji/safu.biz",
    website: "https://safu.pbio.xyz/",
  },
  {
    type: "software",
    slug: "pbio",
    title: "pbio.xyz",
    date: "2026-11-28",
    description:
      "You’re already here. I built this site with Astro, Cloudflare Workers and R2 to publish my photography and share private galleries.",
    cover: softwareCover("pbio", "Paul’s homepage with a collage of photographs."),
    repository: "https://github.com/paulbalaji/pbio.xyz",
    website: "https://pbio.xyz/",
  },
];

const icHackVideos: MediaProject[] = [
  { year: 2026, date: "2026-02-01", videoId: "aEXdJyf8ock", title: "IC Hack 26 Montage" },
  { year: 2025, date: "2025-09-22", videoId: "6W_FhufX6xk", title: "IC Hack 25 Director’s Cut" },
  { year: 2024, date: "2024-02-06", videoId: "CCASs8BVKGA", title: "IC Hack 24 Montage" },
  { year: 2023, date: "2023-02-05", videoId: "8x0cOVqUO64", title: "IC Hack 23 Montage" },
  { year: 2022, date: "2022-02-06", videoId: "i3KXeb08p3E", title: "IC Hack 22 Montage" },
  { year: 2020, date: "2020-02-09", videoId: "IeCLwKQXxX8", title: "IC Hack 20 Montage" },
].map(({ year, date, videoId, title }) => ({
  slug: `ic-hack-${year}`,
  type: "media",
  title,
  description: "",
  date,
  dateDisplay: "day",
  cover: youtubeCover(videoId, `${title} video still.`),
  media: { provider: "youtube", title, videoId },
}));

export const configProjects: ConfigProject[] = [
  {
    slug: "github",
    type: "collection",
    title: "GitHub Projects",
    description: "A selection of my open source work, including the code behind this site.",
    date: "2026-12-22",
    cover: {
      src: "/project-covers/github.jpg",
      width: 1100,
      height: 585,
      alt: "Drone routes across the Thames in Airspace. Map © OpenStreetMap contributors.",
    },
    groups: [{ projectSlugs: softwareProjects.map((project) => project.slug) }],
  },
  ...softwareProjects,
  {
    slug: "misc-youtube-edits",
    type: "collection",
    title: "Misc YouTube Edits",
    description: "",
    date: "2022-06-22",
    dateDisplay: "month",
    cover: youtubeCover("-Qwt-Pc96Sk", "Misc YouTube Edits collection still."),
    groups: [
      {
        projectSlugs: [
          "edc-las-vegas-2022",
          "thor-ragnarok-light-of-the-seven",
          "the-flash-powerful",
        ],
      },
    ],
  },
  {
    slug: "edc-las-vegas-2022",
    type: "media",
    title: "EDC Las Vegas 2022",
    description: "",
    date: "2022-06-22",
    dateDisplay: "day",
    cover: youtubeCover("-Qwt-Pc96Sk", "EDC Las Vegas 2022 video still."),
    media: {
      provider: "youtube",
      title: "EDC Las Vegas 2022",
      videoId: "-Qwt-Pc96Sk",
    },
  },
  {
    slug: "thor-ragnarok-light-of-the-seven",
    type: "media",
    title: "Thor Ragnarok | Light of the Seven",
    description: "",
    date: "2017-07-30",
    dateDisplay: "day",
    cover: youtubeCover("btCfBsfv7rk", "Thor Ragnarok | Light of the Seven video still."),
    media: {
      provider: "youtube",
      title: "Thor Ragnarok | Light of the Seven",
      videoId: "btCfBsfv7rk",
    },
  },
  {
    slug: "the-flash-powerful",
    type: "media",
    title: "The Flash | Powerful",
    description: "",
    date: "2015-07-22",
    dateDisplay: "day",
    cover: youtubeCover("hORU6C3R8sU", "The Flash | Powerful video still."),
    media: {
      provider: "youtube",
      title: "Powerful Music Video - Major Lazer - Flash Season 1 Spoilers",
      videoId: "hORU6C3R8sU",
    },
  },
  {
    slug: "the-undercover-im-blue",
    type: "media",
    title: "I'm Blue",
    description: "",
    date: "2021-08-07",
    dateDisplay: "day",
    cover: youtubeCover("_gq4Q0FTabs", "I'm Blue video still."),
    media: {
      provider: "youtube",
      title: "i'm blue // 2021 und3rc0v3r cover",
      videoId: "_gq4Q0FTabs",
    },
  },
  {
    slug: "the-undercover-stay-another-day",
    type: "media",
    title: "S.A.D (Stay Another Day)",
    description: "",
    date: "2024-12-20",
    dateDisplay: "day",
    cover: youtubeCover("75K1YbXWnGU", "S.A.D (Stay Another Day) video still."),
    media: {
      provider: "youtube",
      title: "S.A.D (Stay Another Day) // TH3 UND3RC0V3R",
      videoId: "75K1YbXWnGU",
    },
  },
  {
    slug: "the-undercover-keep-on-movin",
    type: "media",
    title: "Keep On Movin'",
    description: "",
    date: "2026-09-30",
    dateDisplay: "day",
    cover: youtubeCover("qj_gZkcAwIo", "Keep On Movin' video still."),
    media: {
      provider: "youtube",
      title: "keep on movin' (five cover) | the undercover 🕶️",
      videoId: "qj_gZkcAwIo",
    },
  },
  {
    slug: "the-undercover",
    type: "collection",
    title: "The Undercover",
    description: "",
    date: "2026-09-30",
    dateDisplay: "month",
    cover: youtubeCover("qj_gZkcAwIo", "The Undercover video collection still."),
    groups: [
      {
        projectSlugs: [
          "the-undercover-keep-on-movin",
          "the-undercover-stay-another-day",
          "the-undercover-im-blue",
        ],
      },
    ],
  },
  {
    slug: "cadent-001",
    type: "media",
    title: "Cadent 001",
    description: "",
    date: "2026-05-29",
    dateDisplay: "day",
    cover: youtubeCover("QrX6i4V8uxk", "Cadent 001 video still."),
    media: {
      provider: "youtube",
      title: "Cadent 001",
      videoId: "QrX6i4V8uxk",
    },
  },
  {
    slug: "cadent-002",
    type: "media",
    title: "Cadent 002",
    description: "",
    date: "2026-06-21",
    dateDisplay: "day",
    cover: youtubeCover("0n7NEgmRVcU", "Cadent 002 video still."),
    media: {
      provider: "youtube",
      title: "Cadent 002",
      videoId: "0n7NEgmRVcU",
    },
  },
  {
    slug: "cadent-004",
    type: "media",
    title: "Cadent 004",
    description: "",
    date: "2026-08-30",
    dateDisplay: "day",
    cover: youtubeCover("bafT1gjWhTY", "Cadent 004 video still."),
    media: {
      provider: "youtube",
      title: "Cadent 004",
      videoId: "bafT1gjWhTY",
    },
  },
  {
    slug: "cadent-006",
    type: "media",
    title: "Cadent 006",
    description: "Cadent Music’s live worship set at Renaissance Festival in London.",
    date: "2026-12-09",
    dateDisplay: "day",
    cover: youtubeCover("fetgt9RO_pk", "Cadent 006 video still."),
    media: {
      provider: "youtube",
      title: "CADENT LIVE / SPONTANEOUS WORSHIP SET / RENAISSANCE FESTIVAL | 006",
      videoId: "fetgt9RO_pk",
      startSeconds: 3,
    },
  },
  {
    slug: "kca-carol-service-2025",
    type: "media",
    title: "KCA Carol Service 2025",
    description: "",
    date: "2025-12-19",
    dateDisplay: "day",
    cover: youtubeCover("7tgMnP50-I8", "KCA Carol Service 2025 video still."),
    media: {
      provider: "youtube",
      title: "KCA Carol Service 2025",
      videoId: "7tgMnP50-I8",
    },
  },
  {
    slug: "ic-hack",
    type: "collection",
    title: "IC Hack",
    description: "Photos and video from IC Hack, Imperial College London’s student hackathon.",
    date: "2026-02-01",
    dateDisplay: "month",
    sortDate: "2026-02-01T00:00:00Z",
    cover: coverFor("p-57f5a069b92e"),
    groups: [
      { title: "Videos", projectSlugs: icHackVideos.map((video) => video.slug) },
      {
        title: "Photos",
        projectSlugs: ["ic-hack-23", "p-57f5a069b92e", "p-8c021157cfeb", "p-cc76cec8b837"],
      },
    ],
  },
  ...icHackVideos,
  {
    slug: "new-wine",
    type: "collection",
    title: "New Wine Festival",
    description: "",
    date: "2025-08-12",
    dateDisplay: "month",
    sortDate: "2025-08-12T00:00:00Z",
    cover: youtubeCover("sCAp4m0b9nM", "New Wine Festival 2025 video still."),
    groups: [{ projectSlugs: ["new-wine-2025", "new-wine-2024"] }],
  },
  {
    slug: "new-wine-2025",
    type: "media",
    title: "New Wine Festival 2025 Highlights",
    description: "",
    date: "2025-08-12",
    dateDisplay: "day",
    cover: youtubeCover("sCAp4m0b9nM", "New Wine Festival 2025 video still."),
    media: {
      provider: "youtube",
      title: "New Wine Festival 2025 Highlights",
      videoId: "sCAp4m0b9nM",
    },
  },
  {
    slug: "new-wine-2024",
    type: "media",
    title: "New Wine Festival 2024 Highlights",
    description: "",
    date: "2025-02-28",
    dateDisplay: "day",
    cover: youtubeCover("05_iCA3ydb8", "New Wine Festival 2024 video still."),
    media: {
      provider: "youtube",
      title: "New Wine Festival 2024 | Highlights",
      videoId: "05_iCA3ydb8",
    },
  },
  {
    slug: "japan",
    type: "collection",
    title: "Japan",
    description: "",
    date: "2026-07-11",
    dateDisplay: "month",
    sortDate: "2026-07-11T09:00:00Z",
    cover: japanCollectionCover,
    groups: [
      {
        projectSlugs: [
          "japan-day-1",
          "japan-day-2",
          "japan-day-3",
          "japan-day-4",
          "japan-day-5",
          "japan-day-6",
          "japan-day-7",
          "japan-day-8",
          "japan-day-9",
          "japan-day-10",
          "japan-day-11",
          "japan-day-12",
          "japan-day-13",
          "japan-day-14",
          "japan-day-15",
          "japan-day-16",
          "japan-day-17",
          "japan-day-18",
          "japan-day-19",
          "japan-day-20",
          "japan-day-21",
        ],
      },
    ],
  },
  {
    slug: "cadent",
    type: "collection",
    title: "Cadent Music",
    description: "",
    date: "2026-12-09",
    dateDisplay: "month",
    cover: youtubeCover("QrX6i4V8uxk", "Cadent video collection still."),
    groups: [
      {
        projectSlugs: ["cadent-001", "cadent-002", "cadent-004", "cadent-006"],
      },
    ],
  },
  {
    slug: "renaissance-london-2026",
    type: "media",
    title: "Renaissance 2026",
    description: "",
    date: "2026-11-20",
    dateDisplay: "day",
    cover: youtubeCover("Jw3CcOAF4Ro", "Renaissance London 2026 highlights video still."),
    media: {
      provider: "youtube",
      title: "RENAISSANCE LONDON 2026 - THE HIGHLIGHTS",
      videoId: "Jw3CcOAF4Ro",
    },
  },
  {
    slug: "saint-church",
    type: "collection",
    title: "Saint Church",
    description: "",
    date: "2026-12-06",
    dateDisplay: "month",
    cover: saintChurchCover,
    groups: [
      {
        projectSlugs: [
          "shoreditch-carols",
          "renaissance-london-2026",
          "jpg",
          "trust-your-hand",
          "vision-sunday",
          "renaissance",
        ],
      },
    ],
  },
  {
    slug: "project-notes-template",
    type: "blog",
    title: "Project Notes Template",
    description: "",
    listed: false,
    cover: coverFor("singapore"),
    date: "2026-06-01",
    dateDisplay: "month",
    body: [
      {
        type: "paragraph",
        text: "This private sample keeps the blog project renderer honest without adding a placeholder post to the public projects page.",
      },
      {
        type: "heading",
        text: "What the page supports",
      },
      {
        type: "list",
        items: ["Short paragraphs", "Section headings", "Compact lists"],
      },
    ],
  },
];

const galleryProjectFromAlbum = (album: AlbumConfig): GalleryProject => ({
  albumSlug: album.slug,
  slug: album.slug,
  source: "album",
  type: "gallery",
});

const projectSummaryFromAlbum = (album: AlbumConfig): ProjectSummary => ({
  cover: album.cover,
  coverAlt: `${album.title} project cover`,
  coverHeight: getStaticAlbumPreview(album.imageSlug)?.cover.height ?? 720,
  coverWidth: getStaticAlbumPreview(album.imageSlug)?.cover.width ?? 1280,
  description: album.description,
  date: album.date,
  sortDate: album.sortDate,
  href: `/project/${album.slug}`,
  location: album.location,
  locked: album.visibility === "password",
  slug: album.slug,
  source: "album",
  title: album.title,
  type: "gallery",
  dateDisplay: album.dateDisplay ?? "month",
});

export const projectSummaryFromConfig = (project: ConfigProject): ProjectSummary => ({
  cover: project.cover.src,
  coverAlt: project.cover.alt,
  coverHeight: project.cover.height,
  coverWidth: project.cover.width,
  description: project.description,
  date: project.date,
  sortDate: project.sortDate,
  href: `/project/${project.slug}`,
  location: project.location,
  locked: false,
  slug: project.slug,
  source: "config",
  title: project.title,
  type: project.type,
  dateDisplay: project.dateDisplay ?? "month",
});

const projectSortDate = (project: ProjectSummary) => project.sortDate ?? project.date;

const compareProjectsBySortDate = (left: ProjectSummary, right: ProjectSummary) =>
  projectSortDate(right).localeCompare(projectSortDate(left));

export const listedProjects = [
  ...listedAlbums.map(projectSummaryFromAlbum),
  ...configProjects.filter((project) => project.listed !== false).map(projectSummaryFromConfig),
].toSorted(compareProjectsBySortDate);

export const listedCollections = listedProjects.filter((project) => project.type === "collection");

const listedConfigProjectBySlug = new Map(
  configProjects
    .filter((project) => project.listed !== false)
    .map((project) => [project.slug, project]),
);

export const getProjectBySlug = (slug: string): Project | undefined => {
  const configProject = listedConfigProjectBySlug.get(slug);

  if (configProject) {
    return configProject;
  }

  const album = getAlbumBySlug(slug);

  return album ? galleryProjectFromAlbum(album) : undefined;
};

export const getProjectSummaryBySlug = (slug: string): ProjectSummary | undefined => {
  const configProject = listedConfigProjectBySlug.get(slug);

  if (configProject) {
    return projectSummaryFromConfig(configProject);
  }

  const album = getAlbumBySlug(slug);

  return album ? projectSummaryFromAlbum(album) : undefined;
};

export type ProjectCollectionContext = {
  collection: ProjectSummary;
  index: number;
  total: number;
  previous?: ProjectSummary;
  next?: ProjectSummary;
};

const collectionProjects = configProjects.filter(
  (project): project is CollectionProject => project.type === "collection",
);

const getCollectionProjectSlugs = (collectionSlug: string) =>
  collectionProjects
    .find((project) => project.slug === collectionSlug)
    ?.groups.flatMap((group) => group.projectSlugs);

export const getProjectCollectionContexts = (projectSlug: string): ProjectCollectionContext[] =>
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

export const getPrimaryProjectCollectionContext = (
  projectSlug: string,
  preferredCollectionSlug?: string | null,
) => {
  const contexts = getProjectCollectionContexts(projectSlug);

  return (
    contexts.find((context) => context.collection.slug === preferredCollectionSlug) ?? contexts[0]
  );
};

export const projectMeta = (
  project: Pick<ProjectSummary, "date" | "dateDisplay" | "location" | "title">,
  options: {
    collectionTitle?: string;
    dateStyle?: "exact" | "preview";
    includeLocation?: boolean;
  } = {},
) =>
  [
    options.collectionTitle,
    options.includeLocation && !options.collectionTitle && project.location !== project.title
      ? project.location
      : undefined,
    formatDateLabel(project.date, options.dateStyle === "exact" ? project.dateDisplay : "month"),
  ]
    .filter(Boolean)
    .join(" / ");
