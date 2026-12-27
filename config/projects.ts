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
  website?: string;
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
  website: string;
} & ({ repository: string } | { sourceUrl: string });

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

const softwareCover = (file: string, alt: string, width = 1200, height = 630): ProjectCover => ({
  src: `/project-covers/${file}`,
  width,
  height,
  alt,
});

const airspaceCover = softwareCover(
  "github.jpg",
  "Drone routes across the Thames in Airspace. Map © OpenStreetMap contributors.",
  1100,
  585,
);

const softwareProjects: SoftwareProject[] = [
  {
    type: "software",
    slug: "code",
    title: "Code",
    date: "2026-12-22",
    description:
      "An interactive directory of my software projects. Filter by category or search for anything from my sixth form physics experiments to the tools I use at work.",
    cover: softwareCover("code.png", "A blue dotted wave beside the Code wordmark."),
    repository: "https://github.com/paulbalaji/pbio.xyz/tree/main/sites/code",
    website: "https://code.pbio.xyz/",
  },
  {
    type: "software",
    slug: "hyperlane",
    title: "Hyperlane",
    date: "2026-12-22",
    description:
      "Explore my work on governance reviews, cross-chain message pricing and relayer infrastructure. Browse the pull requests, reviews and issues by month or repository.",
    cover: softwareCover("hyperlane.png", "My work at Hyperlane, with the purple Hyperlane mark."),
    repository: "https://github.com/paulbalaji/pbio.xyz/tree/main/sites/hyperlane",
    website: "https://hyperlane.pbio.xyz/",
  },
  {
    type: "software",
    slug: "neuro",
    title: "Neuro",
    date: "2026-12-23",
    description:
      "Draw a memory, train a neural network or trace a search result. Nine machine learning experiments run in your browser with Zig and WebAssembly.",
    cover: softwareCover("neuro.png", "Neuro’s blue wireframe loss surface."),
    sourceUrl: "https://neuro.pbio.xyz/source/main.zig",
    website: "https://neuro.pbio.xyz/",
  },
  {
    type: "software",
    slug: "flowstate",
    title: "flowstate",
    date: "2026-12-23",
    description:
      "A local darkroom for Mac. Import a shoot, pick your favourite frames, make reversible edits and export JPEGs or original RAW files.",
    cover: softwareCover(
      "flowstate.jpg",
      "Sunrise in Glacier National Park above the flowstate wordmark.",
    ),
    repository: "https://github.com/paulbalaji/flowstate",
    website: "https://flowstate.rocks/",
  },
  {
    type: "software",
    slug: "loom",
    title: "Loom",
    date: "2026-12-23",
    description:
      "Search emails, notes, calendars and chat exports in one local archive. Follow a citation back to the exact record behind an answer.",
    cover: softwareCover("loom.svg", "Loom’s interwoven strands of coloured thread.", 784, 784),
    repository: "https://github.com/paulbalaji/loom",
    website: "https://loom.party/",
  },
  {
    type: "software",
    slug: "talos",
    title: "Talos",
    date: "2026-11-23",
    description:
      "A local review queue for GitHub pull requests. Talos watches for new commits, runs the reviewers you choose and lets you decide what to post.",
    cover: softwareCover(
      "talos.png",
      "Talos’s red helmet beside the words “Pull request reviews from your machine.”",
    ),
    repository: "https://github.com/paulbalaji/talos",
    website: "https://talos.pbio.xyz/",
  },
  {
    type: "software",
    slug: "allonsy",
    title: "Allonsy",
    date: "2026-08-13",
    description:
      "A desktop app and Zig CLI for downloading video and audio. Start a download in the terminal and follow it in the same queue on your desktop.",
    cover: softwareCover(
      "allonsy.png",
      "Allonsy’s mint chevrons beside the words “Video you can keep.”",
    ),
    repository: "https://github.com/paulbalaji/allonsy",
    website: "https://allonsy.pbio.xyz/",
  },
  {
    type: "software",
    slug: "skills",
    title: "Agent Skills",
    date: "2026-08-30",
    description:
      "The instructions I use with coding agents to review pull requests, track down build failures and check deployments.",
    cover: softwareCover("skills.png", "The Agent Skills directory and its stack of purple tiles."),
    repository: "https://github.com/paulbalaji/skills",
    website: "https://skills.pbio.xyz/",
  },
  {
    type: "software",
    slug: "airspace",
    title: "Airspace",
    date: "2026-12-21",
    description:
      "I revisited my university dissertation in Zig. Simulate drone deliveries across ten cities and see how dispatch decisions change flight times.",
    cover: airspaceCover,
    repository: "https://github.com/paulbalaji/airspace",
    website: "https://airspace.pbio.xyz/",
  },
  {
    type: "software",
    slug: "lab",
    title: "Lab",
    date: "2026-12-22",
    description:
      "Three generative art experiments. Bend a flow field, layer moiré patterns or draw with a harmonograph, then share the settings or save a print.",
    cover: softwareCover("lab.png", "A purple harmonograph curve beside the orange Lab wordmark."),
    repository: "https://github.com/paulbalaji/pbio.xyz/tree/main/sites/lab",
    website: "https://lab.pbio.xyz/",
  },
  {
    type: "software",
    slug: "hopfield",
    title: "Hopfield",
    date: "2017-03-06",
    description:
      "Draw a pattern, store it in a Hopfield network and scramble the pixels. Step through the recall process one neuron at a time.",
    cover: softwareCover("hopfield.png", "A blue pixel heart in the Hopfield memory grid."),
    repository: "https://github.com/paulbalaji/hopfield_networks",
    website: "https://hopfield.pbio.xyz/",
  },
  {
    type: "software",
    slug: "arm-snake",
    title: "ARM Snake",
    date: "2015-06-19",
    description:
      "A browser version of our Raspberry Pi game from 2015. Play Snake and step through the ARM instructions that move it across the screen.",
    cover: softwareCover(
      "arm-snake.png",
      "A green snake on a retro screen beside the ARM Snake controls.",
    ),
    repository: "https://github.com/paulbalaji/SnakeARMSummer2015",
    website: "https://arm-snake.pbio.xyz/",
  },
  {
    type: "software",
    slug: "wacc",
    title: "WACC",
    date: "2015-12-22",
    description:
      "We wrote a WACC compiler in TypeScript at Imperial. Try it in the browser, inspect the syntax tree and see the ARM assembly it produces.",
    cover: softwareCover(
      "wacc.png",
      "The WACC compiler playground with a syntax tree and ARM assembly.",
    ),
    repository: "https://github.com/paulbalaji/WACC",
    website: "https://wacc.pbio.xyz/",
  },
  {
    type: "software",
    slug: "6f-cosmicray",
    title: "Cosmic Rays",
    date: "2015-10-26",
    description:
      "I turned 76 hours of readings from three cosmic ray detectors into sound. Listen to the events and follow each detector on the graph.",
    cover: softwareCover(
      "6f-cosmicray.png",
      "Colourful traces of cosmic ray events from three detectors.",
    ),
    repository: "https://github.com/paulbalaji/cosmic_ray_project",
    website: "https://6f-cosmicray.pbio.xyz/",
  },
  {
    type: "software",
    slug: "6f-shm",
    title: "Simple harmonic motion",
    date: "2015-10-26",
    description:
      "My A-level computing project. Adjust a spring or pendulum and see how damping changes its displacement, velocity and acceleration.",
    cover: softwareCover(
      "6f-shm.png",
      "A pendulum above a sine wave illustrating simple harmonic motion.",
    ),
    repository: "https://github.com/paulbalaji/A2_Project_SHM",
    website: "https://6f-shm.pbio.xyz/",
  },
  {
    type: "software",
    slug: "votepaul2016",
    title: "Vote Paul 2016",
    date: "2016-02-26",
    description:
      "My campaign site for DoCSoc Vice President at Imperial. The 2016 manifesto and the jokes are still there.",
    cover: softwareCover(
      "votepaul2016.jpg",
      "Vote Paul for DoCSoc Vice President, with Paul wearing a VR headset.",
    ),
    repository: "https://github.com/paulbalaji/votepaul2016",
    website: "https://votepaul2016.pbio.xyz/",
  },
  {
    type: "software",
    slug: "safu",
    title: "Safu",
    date: "2026-10-15",
    description:
      "I built Safu to coordinate Safe transactions without relying on the Safe Transaction Service. I’ve since retired the hosted app.",
    cover: softwareCover("safu.png", "A sleeping safe on Safu’s retirement page."),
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
    cover: coverFor("singapore"),
    repository: "https://github.com/paulbalaji/pbio.xyz",
    website: "https://pbio.xyz/",
  },
];

const youtubeProject = (
  slug: string,
  title: string,
  date: string,
  videoId: string,
): MediaProject => ({
  slug,
  type: "media",
  title,
  description: "",
  date,
  dateDisplay: "day",
  cover: youtubeCover(videoId, `${title} video still.`),
  media: { provider: "youtube", title, videoId },
});

export const configProjects: ConfigProject[] = [
  {
    slug: "github",
    type: "collection",
    title: "GitHub Projects",
    description: "My software projects and experiments, including the code behind this site.",
    date: "2026-12-23",
    cover: airspaceCover,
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
    slug: "kca-carols",
    type: "collection",
    title: "KCA Carols",
    description: "Carol services at King’s Church Amersham.",
    date: "2026-12-18",
    dateDisplay: "month",
    sortDate: "2026-12-18T00:00:00Z",
    cover: youtubeCover("WxfV_4Urwi0", "KCA Carol Service 2026 video still."),
    groups: [
      {
        projectSlugs: [
          "kca-carol-service-2026",
          "kca-carol-service-2025",
          "kca-carol-service-2024",
          "kca-carol-service-2023",
        ],
      },
    ],
  },
  youtubeProject("kca-carol-service-2026", "KCA Carol Service 2026", "2026-12-18", "WxfV_4Urwi0"),
  youtubeProject("kca-carol-service-2025", "KCA Carol Service 2025", "2025-12-19", "7tgMnP50-I8"),
  youtubeProject("kca-carol-service-2024", "KCA Carol Service 2024", "2024-12-15", "_X9o6dGYDGc"),
  youtubeProject("kca-carol-service-2023", "KCA Carol Service 2023", "2023-12-22", "IlcNC53Lqp8"),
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
      {
        projectSlugs: [
          "ic-hack-2026",
          "ic-hack-2025",
          "ic-hack-2024",
          "ic-hack-2023",
          "ic-hack-23",
          "ic-hack-2022",
          "p-57f5a069b92e",
          "ic-hack-2020",
          "p-8c021157cfeb",
          "p-cc76cec8b837",
        ],
      },
    ],
  },
  youtubeProject("ic-hack-2026", "IC Hack 26 Montage", "2026-02-01", "aEXdJyf8ock"),
  youtubeProject("ic-hack-2025", "IC Hack 25 Director’s Cut", "2025-09-22", "6W_FhufX6xk"),
  youtubeProject("ic-hack-2024", "IC Hack 24 Montage", "2024-02-06", "CCASs8BVKGA"),
  youtubeProject("ic-hack-2023", "IC Hack 23 Montage", "2023-02-05", "8x0cOVqUO64"),
  youtubeProject("ic-hack-2022", "IC Hack 22 Montage", "2022-02-06", "i3KXeb08p3E"),
  youtubeProject("ic-hack-2020", "IC Hack 20 Montage", "2020-02-09", "IeCLwKQXxX8"),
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
  youtubeProject("new-wine-2025", "New Wine Festival 2025 Highlights", "2025-08-12", "sCAp4m0b9nM"),
  youtubeProject("new-wine-2024", "New Wine Festival 2024 Highlights", "2025-02-28", "05_iCA3ydb8"),
  {
    slug: "docsoc",
    type: "collection",
    title: "DoCSoc",
    description: "Bar nights, BBQs and other DoCSoc events at Imperial from 2017 to 2019.",
    date: "2019-11-25",
    dateDisplay: "month",
    sortDate: "2019-11-25T00:00:00Z",
    cover: coverFor("summer-bbq"),
    groups: [
      {
        projectSlugs: [
          "p-257118e7a96b",
          "summer-bbq",
          "p-98d18f29ac2b",
          "p-f0db593244a1",
          "p-4e428a4f2df3",
          "p-34f110245e78",
          "p-2f2076a09402",
          "p-c7b3d6a504f7",
          "p-bd2a2bf4fd49",
          "p-63b563245b33",
          "p-ea6603ef21e9",
          "p-497a95758fb7",
        ],
      },
    ],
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
  coverAlt: album.coverAlt ?? `${album.title} project cover`,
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
  website: project.type === "software" ? project.website : undefined,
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
