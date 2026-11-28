import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { albumCovers } from "../config/album-covers.ts";
import { carousels } from "../config/carousels.ts";
import { configProjects } from "../config/projects.ts";

const outputDir = join("tmp", "site-config");
const generatedAt = process.env.SITE_CONFIG_GENERATED_AT ?? new Date().toISOString();

const albumCoverBySrc = new Map(
  Object.entries(albumCovers).map(([albumSlug, preview]) => [preview.cover.src, albumSlug]),
);
const albumFeaturedBySrc = new Map(
  Object.entries(albumCovers).flatMap(([albumSlug, preview]) =>
    preview.featured.map((image, featuredIndex) => [
      image.src,
      {
        albumSlug,
        featuredIndex,
      },
    ]),
  ),
);

const writeJson = async (fileName, value) => {
  await writeFile(join(outputDir, fileName), `${JSON.stringify(value, null, 2)}\n`);
};

const optionalOverrides = (image, reference) => ({
  ...(image.alt && image.alt !== reference.alt ? { alt: image.alt } : {}),
  ...(image.href ? { href: image.href } : {}),
  ...(image.label ? { label: image.label } : {}),
});

const carouselImageDocument = (image) => {
  const coverAlbumSlug = albumCoverBySrc.get(image.src);

  if (coverAlbumSlug) {
    return {
      type: "album-cover",
      albumSlug: coverAlbumSlug,
      ...optionalOverrides(image, albumCovers[coverAlbumSlug].cover),
    };
  }

  const featured = albumFeaturedBySrc.get(image.src);

  if (featured) {
    const reference = albumCovers[featured.albumSlug].featured[featured.featuredIndex];

    return {
      type: "album-featured",
      albumSlug: featured.albumSlug,
      featuredIndex: featured.featuredIndex,
      ...optionalOverrides(image, reference),
    };
  }

  return {
    type: "image",
    src: image.src,
    alt: image.alt,
    label: image.label,
    ...(image.href ? { href: image.href } : {}),
  };
};

const collectionCoverDocument = (cover) => {
  const coverAlbumSlug = albumCoverBySrc.get(cover.src);

  if (coverAlbumSlug) {
    return {
      type: "album-cover",
      albumSlug: coverAlbumSlug,
    };
  }

  return {
    type: "image",
    src: cover.src,
    alt: cover.alt,
    width: cover.width,
    height: cover.height,
  };
};

const main = async () => {
  await mkdir(outputDir, { recursive: true });

  await writeJson("album-previews.json", {
    schemaVersion: 1,
    generatedAt,
    albums: albumCovers,
  });

  await writeJson("carousels.json", {
    schemaVersion: 1,
    generatedAt,
    carousels: Object.fromEntries(
      Object.entries(carousels).map(([slug, carousel]) => [
        slug,
        {
          title: carousel.title,
          description: carousel.description,
          prefix: carousel.prefix,
          images: carousel.images.map(carouselImageDocument),
        },
      ]),
    ),
  });

  await writeJson("collections.json", {
    schemaVersion: 1,
    generatedAt,
    collections: configProjects
      .filter((project) => project.type === "collection")
      .map((project) => {
        const collection = {
          slug: project.slug,
          title: project.title,
          description: project.description,
          date: project.date,
          cover: collectionCoverDocument(project.cover),
          groups: project.groups,
        };

        if (project.listed === false) {
          collection.listed = false;
        }

        if (project.location) {
          collection.location = project.location;
        }

        if (project.dateDisplay) {
          collection.dateDisplay = project.dateDisplay;
        }

        if (project.sortDate) {
          collection.sortDate = project.sortDate;
        }

        return collection;
      }),
  });

  console.log(`Wrote site config JSON to ${outputDir}`);
};

await main();
