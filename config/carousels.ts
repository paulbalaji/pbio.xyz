import { albumCovers } from "./album-covers";
import { getPrimaryProjectCollectionContext, getProjectSummaryBySlug } from "./projects";

export type CarouselConfig = {
  title: string;
  description: string;
  prefix: string;
  images: {
    src: string;
    alt: string;
    label: string;
    href?: string;
  }[];
};

const projectTarget = (slug: string) => {
  const collection = getPrimaryProjectCollectionContext(slug)?.collection;
  const project = getProjectSummaryBySlug(slug);

  return {
    href: collection?.href ?? project?.href ?? `/project/${slug}`,
    label: collection?.title ?? project?.title ?? slug,
  };
};

export const carousels = {
  featured: {
    title: "Featured",
    description: "",
    prefix: "carousels/featured/",
    images: [
      {
        src: albumCovers.jerub.cover.src,
        alt: "JERUB beside a microphone, backlit by orange and blue stage lights.",
        ...projectTarget("jerub"),
      },
      {
        src: albumCovers.mulimba.cover.src,
        alt: "Mulimba concert photograph.",
        ...projectTarget("mulimba"),
      },
      {
        src: albumCovers.thisisyourlife.cover.src,
        alt: "The Vision release show photograph.",
        ...projectTarget("thisisyourlife"),
      },
      {
        src: albumCovers["pub-crawl"].cover.src,
        alt: "Pub crawl photograph.",
        ...projectTarget("pub-crawl"),
      },
      {
        src: albumCovers["trust-your-hand"].cover.src,
        alt: "Trust Your Hand photograph.",
        ...projectTarget("trust-your-hand"),
      },
      {
        src: albumCovers["silverstone-2021"].cover.src,
        alt: "Silverstone 2021 photograph.",
        ...projectTarget("silverstone-2021"),
      },
      {
        src: albumCovers["club-mission"].cover.src,
        alt: "Club Mission photograph.",
        ...projectTarget("club-mission"),
      },
      {
        src: albumCovers["summer-bbq"].cover.src,
        alt: "Summer BBQ photograph.",
        ...projectTarget("summer-bbq"),
      },
      {
        src: albumCovers["japan-day-1"].cover.src,
        alt: "Japan Day 1 photograph.",
        ...projectTarget("japan-day-1"),
      },
      {
        src: albumCovers.singapore.cover.src,
        alt: "Singapore photograph.",
        ...projectTarget("singapore"),
      },
      {
        src: "/r2/albums/trust-your-hand/637d675b8f1fa3a465f51a2b.jpg",
        alt: "Saint Church photograph.",
        label: "Saint Church",
        href: "/project/saint-church",
      },
      {
        src: albumCovers["japan-day-2"].cover.src,
        alt: "Japan Day 2 photograph.",
        ...projectTarget("japan-day-2"),
      },
      {
        src: albumCovers["costa-rica"].cover.src,
        alt: "Costa Rica photograph.",
        ...projectTarget("costa-rica"),
      },
      {
        src: albumCovers["vision-sunday"].cover.src,
        alt: "Vision Sunday photograph.",
        ...projectTarget("vision-sunday"),
      },
      {
        src: albumCovers["japan-day-3"].cover.src,
        alt: "Japan Day 3 photograph.",
        ...projectTarget("japan-day-3"),
      },
      {
        src: albumCovers["japan-day-4"].cover.src,
        alt: "Japan Day 4 photograph.",
        ...projectTarget("japan-day-4"),
      },
      {
        src: albumCovers["japan-day-5"].cover.src,
        alt: "Japan Day 5 photograph.",
        ...projectTarget("japan-day-5"),
      },
      {
        src: albumCovers["japan-day-6"].cover.src,
        alt: "Japan Day 6 photograph.",
        ...projectTarget("japan-day-6"),
      },
      {
        src: albumCovers["japan-day-7"].cover.src,
        alt: "Japan Day 7 photograph.",
        ...projectTarget("japan-day-7"),
      },
      {
        src: albumCovers["japan-day-8"].cover.src,
        alt: "Japan Day 8 photograph.",
        ...projectTarget("japan-day-8"),
      },
      {
        src: albumCovers["japan-day-9"].cover.src,
        alt: "Japan Day 9 photograph.",
        ...projectTarget("japan-day-9"),
      },
      {
        src: albumCovers["japan-day-10"].cover.src,
        alt: "Japan Day 10 photograph.",
        ...projectTarget("japan-day-10"),
      },
      {
        src: albumCovers["japan-day-11"].cover.src,
        alt: "Japan Day 11 photograph.",
        ...projectTarget("japan-day-11"),
      },
      {
        src: albumCovers["japan-day-12"].cover.src,
        alt: "Japan Day 12 photograph.",
        ...projectTarget("japan-day-12"),
      },
      {
        src: albumCovers["japan-day-13"].cover.src,
        alt: "Japan Day 13 photograph.",
        ...projectTarget("japan-day-13"),
      },
      {
        src: albumCovers["japan-day-14"].cover.src,
        alt: "Japan Day 14 photograph.",
        ...projectTarget("japan-day-14"),
      },
      {
        src: albumCovers["japan-day-15"].cover.src,
        alt: "Japan Day 15 photograph.",
        ...projectTarget("japan-day-15"),
      },
      {
        src: albumCovers["japan-day-16"].cover.src,
        alt: "Japan Day 16 photograph.",
        ...projectTarget("japan-day-16"),
      },
      {
        src: albumCovers["japan-day-17"].cover.src,
        alt: "Japan Day 17 photograph.",
        ...projectTarget("japan-day-17"),
      },
      {
        src: albumCovers["japan-day-18"].cover.src,
        alt: "Japan Day 18 photograph.",
        ...projectTarget("japan-day-18"),
      },
      {
        src: albumCovers["japan-day-19"].cover.src,
        alt: "Japan Day 19 photograph.",
        ...projectTarget("japan-day-19"),
      },
      {
        src: albumCovers["japan-day-20"].cover.src,
        alt: "Japan Day 20 photograph.",
        ...projectTarget("japan-day-20"),
      },
      {
        src: albumCovers["japan-day-21"].cover.src,
        alt: "Japan Day 21 photograph.",
        ...projectTarget("japan-day-21"),
      },
      {
        src: albumCovers["new-york"].cover.src,
        alt: "New Year? New York! photograph.",
        ...projectTarget("new-york"),
      },
      {
        src: albumCovers.washington.cover.src,
        alt: "Washington photograph.",
        ...projectTarget("washington"),
      },
      {
        src: albumCovers["imperial-snowy-day"].cover.src,
        alt: "Snowy Imperial photograph.",
        ...projectTarget("imperial-snowy-day"),
      },
      {
        src: albumCovers.munich.cover.src,
        alt: "Munich photograph.",
        ...projectTarget("munich"),
      },
      {
        src: albumCovers.manchester.cover.src,
        alt: "Manchester photograph.",
        ...projectTarget("manchester"),
      },
    ],
  },
} satisfies Record<string, CarouselConfig>;
