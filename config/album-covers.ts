export type AlbumImageReference = {
  src: string;
  objectKey: string;
  alt: string;
  width: number;
  height: number;
};

export type AlbumSlug =
  | "jerub"
  | "mulimba"
  | "copenhagen"
  | "thisisyourlife"
  | "singapore"
  | "pub-crawl"
  | "costa-rica"
  | "vision-sunday"
  | "trust-your-hand"
  | "club-mission"
  | "silverstone-2021"
  | "summer-bbq"
  | "japan-day-1"
  | "japan-day-2"
  | "japan-day-3"
  | "japan-day-4"
  | "japan-day-5"
  | "japan-day-6"
  | "japan-day-7"
  | "japan-day-8"
  | "japan-day-9"
  | "japan-day-10"
  | "japan-day-11"
  | "japan-day-12"
  | "japan-day-13"
  | "japan-day-14"
  | "japan-day-15"
  | "japan-day-16"
  | "japan-day-17"
  | "japan-day-18"
  | "japan-day-19"
  | "japan-day-20"
  | "japan-day-21"
  | "cannes"
  | "jpg"
  | "renaissance"
  | "imperial-snowy-day"
  | "manchester"
  | "munich"
  | "new-york"
  | "washington"
  | "shoreditch-carols";

export const albumCovers = {
  jerub: {
    cover: {
      src: "/r2/albums/jerub/c8e151f709f8b07c92fe33ac.jpg",
      objectKey: "albums/jerub/c8e151f709f8b07c92fe33ac.jpg",
      alt: "JERUB photograph",
      width: 7008,
      height: 4672,
    },
    featured: [],
  },
  mulimba: {
    cover: {
      src: "/r2/albums/mulimba/11f0853e2e42a47781882ed0.jpg",
      objectKey: "albums/mulimba/11f0853e2e42a47781882ed0.jpg",
      alt: "Mulimba photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/mulimba/11f0853e2e42a47781882ed0.jpg",
        objectKey: "albums/mulimba/11f0853e2e42a47781882ed0.jpg",
        alt: "Mulimba photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/mulimba/22217c30847ae1021ba3cf8c.jpg",
        objectKey: "albums/mulimba/22217c30847ae1021ba3cf8c.jpg",
        alt: "Mulimba photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/mulimba/73a61dda0a05a5b518396224.jpg",
        objectKey: "albums/mulimba/73a61dda0a05a5b518396224.jpg",
        alt: "Mulimba photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/mulimba/67acda9d9a4a2805cb5e9f9f.jpg",
        objectKey: "albums/mulimba/67acda9d9a4a2805cb5e9f9f.jpg",
        alt: "Mulimba photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  copenhagen: {
    cover: {
      src: "/r2/albums/copenhagen/200792f49df737da614798fb.jpg",
      objectKey: "albums/copenhagen/200792f49df737da614798fb.jpg",
      alt: "Copenhagen photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/copenhagen/200792f49df737da614798fb.jpg",
        objectKey: "albums/copenhagen/200792f49df737da614798fb.jpg",
        alt: "Copenhagen photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/copenhagen/c798f9614ea7bb48b17cecad.jpg",
        objectKey: "albums/copenhagen/c798f9614ea7bb48b17cecad.jpg",
        alt: "Copenhagen photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/copenhagen/15eb3bbc1c1180305ae8cec9.jpg",
        objectKey: "albums/copenhagen/15eb3bbc1c1180305ae8cec9.jpg",
        alt: "Copenhagen photograph",
        width: 6336,
        height: 9520,
      },
      {
        src: "/r2/albums/copenhagen/8e744668a8ca572a679f1c12.jpg",
        objectKey: "albums/copenhagen/8e744668a8ca572a679f1c12.jpg",
        alt: "Copenhagen photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  thisisyourlife: {
    cover: {
      src: "/r2/albums/thisisyourlife/3e2684596dfe9cae15930bb5.jpg",
      objectKey: "albums/thisisyourlife/3e2684596dfe9cae15930bb5.jpg",
      alt: "The Vision. 'thisisyourlife' Release Show photograph",
      width: 8641,
      height: 5751,
    },
    featured: [
      {
        src: "/r2/albums/thisisyourlife/3e2684596dfe9cae15930bb5.jpg",
        objectKey: "albums/thisisyourlife/3e2684596dfe9cae15930bb5.jpg",
        alt: "The Vision. 'thisisyourlife' Release Show photograph",
        width: 8641,
        height: 5751,
      },
      {
        src: "/r2/albums/thisisyourlife/d618249bd40dcd517630e35a.jpg",
        objectKey: "albums/thisisyourlife/d618249bd40dcd517630e35a.jpg",
        alt: "The Vision. 'thisisyourlife' Release Show photograph",
        width: 7488,
        height: 4984,
      },
    ],
  },
  singapore: {
    cover: {
      src: "/r2/albums/singapore/df9648ef76df39cc9cc95915.jpg",
      objectKey: "albums/singapore/df9648ef76df39cc9cc95915.jpg",
      alt: "Singapore photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/singapore/df9648ef76df39cc9cc95915.jpg",
        objectKey: "albums/singapore/df9648ef76df39cc9cc95915.jpg",
        alt: "Singapore photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "pub-crawl": {
    cover: {
      src: "/r2/albums/pub-crawl/b76b0e4fd495a61755f8279f.jpg",
      objectKey: "albums/pub-crawl/b76b0e4fd495a61755f8279f.jpg",
      alt: "Pub Crawl photograph",
      width: 9029,
      height: 6009,
    },
    featured: [
      {
        src: "/r2/albums/pub-crawl/b76b0e4fd495a61755f8279f.jpg",
        objectKey: "albums/pub-crawl/b76b0e4fd495a61755f8279f.jpg",
        alt: "Pub Crawl photograph",
        width: 9029,
        height: 6009,
      },
    ],
  },
  "costa-rica": {
    cover: {
      src: "/r2/albums/costa-rica/6038ce70e80c0bc768c40828.jpg",
      objectKey: "albums/costa-rica/6038ce70e80c0bc768c40828.jpg",
      alt: "Costa Rica photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/costa-rica/6038ce70e80c0bc768c40828.jpg",
        objectKey: "albums/costa-rica/6038ce70e80c0bc768c40828.jpg",
        alt: "Costa Rica photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "vision-sunday": {
    cover: {
      src: "/r2/albums/vision-sunday/0863532d130a2cdb6a5bbbaf.jpg",
      objectKey: "albums/vision-sunday/0863532d130a2cdb6a5bbbaf.jpg",
      alt: "Vision Sunday photograph",
      width: 8739,
      height: 5816,
    },
    featured: [
      {
        src: "/r2/albums/vision-sunday/0863532d130a2cdb6a5bbbaf.jpg",
        objectKey: "albums/vision-sunday/0863532d130a2cdb6a5bbbaf.jpg",
        alt: "Vision Sunday photograph",
        width: 8739,
        height: 5816,
      },
    ],
  },
  "trust-your-hand": {
    cover: {
      src: "/r2/albums/trust-your-hand/0f65e40a034f3d1ca01f16c9.jpg",
      objectKey: "albums/trust-your-hand/0f65e40a034f3d1ca01f16c9.jpg",
      alt: "Trust Your Hand photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/trust-your-hand/0f65e40a034f3d1ca01f16c9.jpg",
        objectKey: "albums/trust-your-hand/0f65e40a034f3d1ca01f16c9.jpg",
        alt: "Trust Your Hand photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/trust-your-hand/2b5a1478081e39cc14f2bd4e.jpg",
        objectKey: "albums/trust-your-hand/2b5a1478081e39cc14f2bd4e.jpg",
        alt: "Trust Your Hand photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "club-mission": {
    cover: {
      src: "/r2/albums/club-mission/c5e801ddf5316a2a95774f46.jpg",
      objectKey: "albums/club-mission/c5e801ddf5316a2a95774f46.jpg",
      alt: "Club Mission photograph",
      width: 7952,
      height: 5304,
    },
    featured: [
      {
        src: "/r2/albums/club-mission/c5e801ddf5316a2a95774f46.jpg",
        objectKey: "albums/club-mission/c5e801ddf5316a2a95774f46.jpg",
        alt: "Club Mission photograph",
        width: 7952,
        height: 5304,
      },
    ],
  },
  "silverstone-2021": {
    cover: {
      src: "/r2/albums/silverstone-2021/578228efdad1ef828af7d07f.jpg",
      objectKey: "albums/silverstone-2021/578228efdad1ef828af7d07f.jpg",
      alt: "Silverstone 2021 photograph",
      width: 4577,
      height: 2575,
    },
    featured: [
      {
        src: "/r2/albums/silverstone-2021/578228efdad1ef828af7d07f.jpg",
        objectKey: "albums/silverstone-2021/578228efdad1ef828af7d07f.jpg",
        alt: "Silverstone 2021 photograph",
        width: 4577,
        height: 2575,
      },
    ],
  },
  "summer-bbq": {
    cover: {
      src: "/r2/albums/summer-bbq/982344169b1660d29239c421.jpg",
      objectKey: "albums/summer-bbq/982344169b1660d29239c421.jpg",
      alt: "Summer BBQ photograph",
      width: 4752,
      height: 3168,
    },
    featured: [
      {
        src: "/r2/albums/summer-bbq/982344169b1660d29239c421.jpg",
        objectKey: "albums/summer-bbq/982344169b1660d29239c421.jpg",
        alt: "Summer BBQ photograph",
        width: 4752,
        height: 3168,
      },
    ],
  },
  "japan-day-1": {
    cover: {
      src: "/r2/albums/japan-day-1/c4e38c3a49005d7b1e7f96ab.jpg",
      objectKey: "albums/japan-day-1/c4e38c3a49005d7b1e7f96ab.jpg",
      alt: "Japan Day 1 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-1/c4e38c3a49005d7b1e7f96ab.jpg",
        objectKey: "albums/japan-day-1/c4e38c3a49005d7b1e7f96ab.jpg",
        alt: "Japan Day 1 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-2": {
    cover: {
      src: "/r2/albums/japan-day-2/7adb541167054b1d64845925.jpg",
      objectKey: "albums/japan-day-2/7adb541167054b1d64845925.jpg",
      alt: "Japan Day 2 photograph",
      width: 7288,
      height: 4850,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-2/7adb541167054b1d64845925.jpg",
        objectKey: "albums/japan-day-2/7adb541167054b1d64845925.jpg",
        alt: "Japan Day 2 photograph",
        width: 7288,
        height: 4850,
      },
    ],
  },
  "japan-day-3": {
    cover: {
      src: "/r2/albums/japan-day-3/cf755af995f4225ed38f6ba8.jpg",
      objectKey: "albums/japan-day-3/cf755af995f4225ed38f6ba8.jpg",
      alt: "Japan Day 3 photograph",
      width: 5903,
      height: 3929,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-3/cf755af995f4225ed38f6ba8.jpg",
        objectKey: "albums/japan-day-3/cf755af995f4225ed38f6ba8.jpg",
        alt: "Japan Day 3 photograph",
        width: 5903,
        height: 3929,
      },
    ],
  },
  "japan-day-4": {
    cover: {
      src: "/r2/albums/japan-day-4/fd83413af87d5f7bcf638d2f.jpg",
      objectKey: "albums/japan-day-4/fd83413af87d5f7bcf638d2f.jpg",
      alt: "Japan Day 4 photograph",
      width: 6148,
      height: 4092,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-4/fd83413af87d5f7bcf638d2f.jpg",
        objectKey: "albums/japan-day-4/fd83413af87d5f7bcf638d2f.jpg",
        alt: "Japan Day 4 photograph",
        width: 6148,
        height: 4092,
      },
    ],
  },
  "japan-day-5": {
    cover: {
      src: "/r2/albums/japan-day-5/54b909489443797e4faef8d0.jpg",
      objectKey: "albums/japan-day-5/54b909489443797e4faef8d0.jpg",
      alt: "Japan Day 5 photograph",
      width: 8367,
      height: 5569,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-5/54b909489443797e4faef8d0.jpg",
        objectKey: "albums/japan-day-5/54b909489443797e4faef8d0.jpg",
        alt: "Japan Day 5 photograph",
        width: 8367,
        height: 5569,
      },
    ],
  },
  "japan-day-6": {
    cover: {
      src: "/r2/albums/japan-day-6/23c2ae4004b38886c1c425e4.jpg",
      objectKey: "albums/japan-day-6/23c2ae4004b38886c1c425e4.jpg",
      alt: "Japan Day 6 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-6/23c2ae4004b38886c1c425e4.jpg",
        objectKey: "albums/japan-day-6/23c2ae4004b38886c1c425e4.jpg",
        alt: "Japan Day 6 photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/japan-day-6/a4a29653e514491557fc291e.jpg",
        objectKey: "albums/japan-day-6/a4a29653e514491557fc291e.jpg",
        alt: "Japan Day 6 photograph",
        width: 7726,
        height: 5142,
      },
    ],
  },
  "japan-day-7": {
    cover: {
      src: "/r2/albums/japan-day-7/52db15284465b952e06d8255.jpg",
      objectKey: "albums/japan-day-7/52db15284465b952e06d8255.jpg",
      alt: "Japan Day 7 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-7/52db15284465b952e06d8255.jpg",
        objectKey: "albums/japan-day-7/52db15284465b952e06d8255.jpg",
        alt: "Japan Day 7 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-8": {
    cover: {
      src: "/r2/albums/japan-day-8/c8a018b3c5a13536d5f32078.jpg",
      objectKey: "albums/japan-day-8/c8a018b3c5a13536d5f32078.jpg",
      alt: "Japan Day 8 photograph",
      width: 7662,
      height: 5099,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-8/c8a018b3c5a13536d5f32078.jpg",
        objectKey: "albums/japan-day-8/c8a018b3c5a13536d5f32078.jpg",
        alt: "Japan Day 8 photograph",
        width: 7662,
        height: 5099,
      },
      {
        src: "/r2/albums/japan-day-8/c47bd55a0e6d6fe6527da90b.jpg",
        objectKey: "albums/japan-day-8/c47bd55a0e6d6fe6527da90b.jpg",
        alt: "Japan Day 8 photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/japan-day-8/bf619949a1ed4f9b350b3324.jpg",
        objectKey: "albums/japan-day-8/bf619949a1ed4f9b350b3324.jpg",
        alt: "Japan Day 8 photograph",
        width: 9419,
        height: 6269,
      },
      {
        src: "/r2/albums/japan-day-8/24aa455c2cb69dcc2be25d9a.jpg",
        objectKey: "albums/japan-day-8/24aa455c2cb69dcc2be25d9a.jpg",
        alt: "Japan Day 8 photograph",
        width: 6683,
        height: 4448,
      },
    ],
  },
  "japan-day-9": {
    cover: {
      src: "/r2/albums/japan-day-9/7d1afdac4fda4041c7602d13.jpg",
      objectKey: "albums/japan-day-9/7d1afdac4fda4041c7602d13.jpg",
      alt: "Japan Day 9 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-9/7d1afdac4fda4041c7602d13.jpg",
        objectKey: "albums/japan-day-9/7d1afdac4fda4041c7602d13.jpg",
        alt: "Japan Day 9 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-10": {
    cover: {
      src: "/r2/albums/japan-day-10/7900b2c98cbc874874f281d6.jpg",
      objectKey: "albums/japan-day-10/7900b2c98cbc874874f281d6.jpg",
      alt: "Japan Day 10 photograph",
      width: 7709,
      height: 5131,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-10/7900b2c98cbc874874f281d6.jpg",
        objectKey: "albums/japan-day-10/7900b2c98cbc874874f281d6.jpg",
        alt: "Japan Day 10 photograph",
        width: 7709,
        height: 5131,
      },
      {
        src: "/r2/albums/japan-day-10/0f750cbec01fe53aa78adea0.jpg",
        objectKey: "albums/japan-day-10/0f750cbec01fe53aa78adea0.jpg",
        alt: "Japan Day 10 photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/japan-day-10/95bc2919ce6bd8b752e2a578.jpg",
        objectKey: "albums/japan-day-10/95bc2919ce6bd8b752e2a578.jpg",
        alt: "Japan Day 10 photograph",
        width: 3487,
        height: 2321,
      },
      {
        src: "/r2/albums/japan-day-10/a000c3cc12ee5cf0a79d8991.jpg",
        objectKey: "albums/japan-day-10/a000c3cc12ee5cf0a79d8991.jpg",
        alt: "Japan Day 10 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-11": {
    cover: {
      src: "/r2/albums/japan-day-11/63c183e960d969c5f6fa51f0.jpg",
      objectKey: "albums/japan-day-11/63c183e960d969c5f6fa51f0.jpg",
      alt: "Japan Day 11 photograph",
      width: 8744,
      height: 5820,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-11/63c183e960d969c5f6fa51f0.jpg",
        objectKey: "albums/japan-day-11/63c183e960d969c5f6fa51f0.jpg",
        alt: "Japan Day 11 photograph",
        width: 8744,
        height: 5820,
      },
      {
        src: "/r2/albums/japan-day-11/0f6c5724a886912f3b86773e.jpg",
        objectKey: "albums/japan-day-11/0f6c5724a886912f3b86773e.jpg",
        alt: "Japan Day 11 photograph",
        width: 8054,
        height: 5360,
      },
      {
        src: "/r2/albums/japan-day-11/3d765193b9958dc8a53f2940.jpg",
        objectKey: "albums/japan-day-11/3d765193b9958dc8a53f2940.jpg",
        alt: "Japan Day 11 photograph",
        width: 3549,
        height: 2362,
      },
      {
        src: "/r2/albums/japan-day-11/337a40204b1619b52b781353.jpg",
        objectKey: "albums/japan-day-11/337a40204b1619b52b781353.jpg",
        alt: "Japan Day 11 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-12": {
    cover: {
      src: "/r2/albums/japan-day-12/9151e3b1fab71c7f91815b6f.jpg",
      objectKey: "albums/japan-day-12/9151e3b1fab71c7f91815b6f.jpg",
      alt: "Japan Day 12 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-12/c7e5ac105535b044d2a9a1ff.jpg",
        objectKey: "albums/japan-day-12/c7e5ac105535b044d2a9a1ff.jpg",
        alt: "Japan Day 12 photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/japan-day-12/b63fc423ef7f0dc551e66dac.jpg",
        objectKey: "albums/japan-day-12/b63fc423ef7f0dc551e66dac.jpg",
        alt: "Japan Day 12 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-13": {
    cover: {
      src: "/r2/albums/japan-day-13/1bc611ff17e725ba5143cf87.jpg",
      objectKey: "albums/japan-day-13/1bc611ff17e725ba5143cf87.jpg",
      alt: "Japan Day 13 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-13/1bc611ff17e725ba5143cf87.jpg",
        objectKey: "albums/japan-day-13/1bc611ff17e725ba5143cf87.jpg",
        alt: "Japan Day 13 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-14": {
    cover: {
      src: "/r2/albums/japan-day-14/7576c2e430bfbc74b138bdef.jpg",
      objectKey: "albums/japan-day-14/7576c2e430bfbc74b138bdef.jpg",
      alt: "Japan Day 14 photograph",
      width: 5984,
      height: 3983,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-14/7576c2e430bfbc74b138bdef.jpg",
        objectKey: "albums/japan-day-14/7576c2e430bfbc74b138bdef.jpg",
        alt: "Japan Day 14 photograph",
        width: 5984,
        height: 3983,
      },
      {
        src: "/r2/albums/japan-day-14/4645a67cbe549e85a450d589.jpg",
        objectKey: "albums/japan-day-14/4645a67cbe549e85a450d589.jpg",
        alt: "Japan Day 14 photograph",
        width: 9520,
        height: 6336,
      },
      {
        src: "/r2/albums/japan-day-14/19188f1651ce3fc0b21779cb.jpg",
        objectKey: "albums/japan-day-14/19188f1651ce3fc0b21779cb.jpg",
        alt: "Japan Day 14 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-15": {
    cover: {
      src: "/r2/albums/japan-day-15/b68ec80036f818de7f0f36a9.jpg",
      objectKey: "albums/japan-day-15/b68ec80036f818de7f0f36a9.jpg",
      alt: "Japan Day 15 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-15/b68ec80036f818de7f0f36a9.jpg",
        objectKey: "albums/japan-day-15/b68ec80036f818de7f0f36a9.jpg",
        alt: "Japan Day 15 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-16": {
    cover: {
      src: "/r2/albums/japan-day-16/0cba074412f67f0bce041e7a.jpg",
      objectKey: "albums/japan-day-16/0cba074412f67f0bce041e7a.jpg",
      alt: "Japan Day 16 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-16/0cba074412f67f0bce041e7a.jpg",
        objectKey: "albums/japan-day-16/0cba074412f67f0bce041e7a.jpg",
        alt: "Japan Day 16 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-17": {
    cover: {
      src: "/r2/albums/japan-day-17/ff37ef80e0030fa864f29b76.jpg",
      objectKey: "albums/japan-day-17/ff37ef80e0030fa864f29b76.jpg",
      alt: "Japan Day 17 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-17/ff37ef80e0030fa864f29b76.jpg",
        objectKey: "albums/japan-day-17/ff37ef80e0030fa864f29b76.jpg",
        alt: "Japan Day 17 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-18": {
    cover: {
      src: "/r2/albums/japan-day-18/d7748abd5a445cd371a61341.jpg",
      objectKey: "albums/japan-day-18/d7748abd5a445cd371a61341.jpg",
      alt: "Japan Day 18 photograph",
      width: 1931,
      height: 1285,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-18/d7748abd5a445cd371a61341.jpg",
        objectKey: "albums/japan-day-18/d7748abd5a445cd371a61341.jpg",
        alt: "Japan Day 18 photograph",
        width: 1931,
        height: 1285,
      },
    ],
  },
  "japan-day-19": {
    cover: {
      src: "/r2/albums/japan-day-19/f50e846e4426d2bb4137e244.jpg",
      objectKey: "albums/japan-day-19/f50e846e4426d2bb4137e244.jpg",
      alt: "Japan Day 19 photograph",
      width: 9429,
      height: 6275,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-19/f50e846e4426d2bb4137e244.jpg",
        objectKey: "albums/japan-day-19/f50e846e4426d2bb4137e244.jpg",
        alt: "Japan Day 19 photograph",
        width: 9429,
        height: 6275,
      },
    ],
  },
  "japan-day-20": {
    cover: {
      src: "/r2/albums/japan-day-20/70b61cd165785ef43e2d72df.jpg",
      objectKey: "albums/japan-day-20/70b61cd165785ef43e2d72df.jpg",
      alt: "Japan Day 20 photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-20/70b61cd165785ef43e2d72df.jpg",
        objectKey: "albums/japan-day-20/70b61cd165785ef43e2d72df.jpg",
        alt: "Japan Day 20 photograph",
        width: 9520,
        height: 6336,
      },
    ],
  },
  "japan-day-21": {
    cover: {
      src: "/r2/albums/japan-day-21/9a6cfa667054486e8657a221.jpg",
      objectKey: "albums/japan-day-21/9a6cfa667054486e8657a221.jpg",
      alt: "Japan Day 21 photograph",
      width: 5021,
      height: 3342,
    },
    featured: [
      {
        src: "/r2/albums/japan-day-21/9a6cfa667054486e8657a221.jpg",
        objectKey: "albums/japan-day-21/9a6cfa667054486e8657a221.jpg",
        alt: "Japan Day 21 photograph",
        width: 5021,
        height: 3342,
      },
    ],
  },
  cannes: {
    cover: {
      src: "/r2/albums/cannes/dcd60eb72831f9890decbdb2.jpg",
      objectKey: "albums/cannes/dcd60eb72831f9890decbdb2.jpg",
      alt: "Cannes photograph",
      width: 2308,
      height: 1536,
    },
    featured: [
      {
        src: "/r2/albums/cannes/be9e1d2b19dbe6f681246ca5.jpg",
        objectKey: "albums/cannes/be9e1d2b19dbe6f681246ca5.jpg",
        alt: "Cannes photograph",
        width: 2308,
        height: 1536,
      },
    ],
  },
  jpg: {
    cover: {
      src: "/r2/albums/jpg/481e5311c47f53b8a38a190f.jpg",
      objectKey: "albums/jpg/481e5311c47f53b8a38a190f.jpg",
      alt: "Joint Prayer Gathering photograph",
      width: 9520,
      height: 6336,
    },
    featured: [
      {
        src: "/r2/albums/jpg/c57d67ac0d59fe95dac9152c.jpg",
        objectKey: "albums/jpg/c57d67ac0d59fe95dac9152c.jpg",
        alt: "Joint Prayer Gathering photograph",
        width: 6048,
        height: 4032,
      },
    ],
  },
  renaissance: {
    cover: {
      src: "/r2/albums/renaissance/09f3d272f49acd8d7ef58a86.jpg",
      objectKey: "albums/renaissance/09f3d272f49acd8d7ef58a86.jpg",
      alt: "Renaissance photograph",
      width: 6720,
      height: 4480,
    },
    featured: [
      {
        src: "/r2/albums/renaissance/9ccac9257f72f73966c43f7d.jpg",
        objectKey: "albums/renaissance/9ccac9257f72f73966c43f7d.jpg",
        alt: "Renaissance photograph",
        width: 4480,
        height: 6720,
      },
    ],
  },
  "imperial-snowy-day": {
    cover: {
      src: "/r2/albums/imperial-snowy-day/b3e38245c3d83dad934fc21f.jpg",
      objectKey: "albums/imperial-snowy-day/b3e38245c3d83dad934fc21f.jpg",
      alt: "Snowy Imperial photograph",
      width: 4752,
      height: 3168,
    },
    featured: [
      {
        src: "/r2/albums/imperial-snowy-day/b3e38245c3d83dad934fc21f.jpg",
        objectKey: "albums/imperial-snowy-day/b3e38245c3d83dad934fc21f.jpg",
        alt: "Snowy Imperial photograph",
        width: 4752,
        height: 3168,
      },
      {
        src: "/r2/albums/imperial-snowy-day/5b25a35df8051e4125c1a6d1.jpg",
        objectKey: "albums/imperial-snowy-day/5b25a35df8051e4125c1a6d1.jpg",
        alt: "Snowy Imperial photograph",
        width: 4752,
        height: 3168,
      },
      {
        src: "/r2/albums/imperial-snowy-day/5b9530f3557d55bff16fd0da.jpg",
        objectKey: "albums/imperial-snowy-day/5b9530f3557d55bff16fd0da.jpg",
        alt: "Snowy Imperial photograph",
        width: 4752,
        height: 3168,
      },
      {
        src: "/r2/albums/imperial-snowy-day/6722888bf7cf2888634490c9.jpg",
        objectKey: "albums/imperial-snowy-day/6722888bf7cf2888634490c9.jpg",
        alt: "Snowy Imperial photograph",
        width: 4752,
        height: 3168,
      },
    ],
  },
  manchester: {
    cover: {
      src: "/r2/albums/manchester/9302afc3b5cd265faf596ad2.jpg",
      objectKey: "albums/manchester/9302afc3b5cd265faf596ad2.jpg",
      alt: "Manchester photograph",
      width: 4752,
      height: 3168,
    },
    featured: [
      {
        src: "/r2/albums/manchester/9302afc3b5cd265faf596ad2.jpg",
        objectKey: "albums/manchester/9302afc3b5cd265faf596ad2.jpg",
        alt: "Manchester photograph",
        width: 4752,
        height: 3168,
      },
      {
        src: "/r2/albums/manchester/c4533ec988b658b33396cc70.jpg",
        objectKey: "albums/manchester/c4533ec988b658b33396cc70.jpg",
        alt: "Manchester photograph",
        width: 4752,
        height: 3168,
      },
      {
        src: "/r2/albums/manchester/dc9326d617a47752bc83d796.jpg",
        objectKey: "albums/manchester/dc9326d617a47752bc83d796.jpg",
        alt: "Manchester photograph",
        width: 4752,
        height: 3168,
      },
      {
        src: "/r2/albums/manchester/419199609efdb3a3a445517f.jpg",
        objectKey: "albums/manchester/419199609efdb3a3a445517f.jpg",
        alt: "Manchester photograph",
        width: 4752,
        height: 3168,
      },
    ],
  },
  munich: {
    cover: {
      src: "/r2/albums/munich/8fbcc1d53f17706fa523ff6e.jpg",
      objectKey: "albums/munich/8fbcc1d53f17706fa523ff6e.jpg",
      alt: "Munich photograph",
      width: 4711,
      height: 3141,
    },
    featured: [
      {
        src: "/r2/albums/munich/8fbcc1d53f17706fa523ff6e.jpg",
        objectKey: "albums/munich/8fbcc1d53f17706fa523ff6e.jpg",
        alt: "Munich photograph",
        width: 4711,
        height: 3141,
      },
      {
        src: "/r2/albums/munich/c7fc34d1164b2ac2b2af2ffa.jpg",
        objectKey: "albums/munich/c7fc34d1164b2ac2b2af2ffa.jpg",
        alt: "Munich photograph",
        width: 4711,
        height: 3141,
      },
      {
        src: "/r2/albums/munich/3dd7bf258cf7f84bdc520a5b.jpg",
        objectKey: "albums/munich/3dd7bf258cf7f84bdc520a5b.jpg",
        alt: "Munich photograph",
        width: 4711,
        height: 3141,
      },
      {
        src: "/r2/albums/munich/38ec27a1a638142b9ee8d408.jpg",
        objectKey: "albums/munich/38ec27a1a638142b9ee8d408.jpg",
        alt: "Munich photograph",
        width: 4711,
        height: 3141,
      },
    ],
  },
  "new-york": {
    cover: {
      src: "/r2/albums/new-york/1c53ec7787ec6da053654b38.jpg",
      objectKey: "albums/new-york/1c53ec7787ec6da053654b38.jpg",
      alt: "New Year? New York! photograph",
      width: 3950,
      height: 1082,
    },
    featured: [
      {
        src: "/r2/albums/new-york/1c53ec7787ec6da053654b38.jpg",
        objectKey: "albums/new-york/1c53ec7787ec6da053654b38.jpg",
        alt: "New Year? New York! photograph",
        width: 3950,
        height: 1082,
      },
      {
        src: "/r2/albums/new-york/8263e33c7b335ef4cb99d3c1.jpg",
        objectKey: "albums/new-york/8263e33c7b335ef4cb99d3c1.jpg",
        alt: "New Year? New York! photograph",
        width: 4716,
        height: 3144,
      },
      {
        src: "/r2/albums/new-york/fc5a49d96ad2baea83609b64.jpg",
        objectKey: "albums/new-york/fc5a49d96ad2baea83609b64.jpg",
        alt: "New Year? New York! photograph",
        width: 4600,
        height: 3067,
      },
      {
        src: "/r2/albums/new-york/8e9554e7ab38b1009ae35411.jpg",
        objectKey: "albums/new-york/8e9554e7ab38b1009ae35411.jpg",
        alt: "New Year? New York! photograph",
        width: 4665,
        height: 3110,
      },
    ],
  },
  washington: {
    cover: {
      src: "/r2/albums/washington/0118e8a897870857dafde008.jpg",
      objectKey: "albums/washington/0118e8a897870857dafde008.jpg",
      alt: "Washington photograph",
      width: 4188,
      height: 2792,
    },
    featured: [
      {
        src: "/r2/albums/washington/0118e8a897870857dafde008.jpg",
        objectKey: "albums/washington/0118e8a897870857dafde008.jpg",
        alt: "Washington photograph",
        width: 4188,
        height: 2792,
      },
      {
        src: "/r2/albums/washington/37ed823a9ca054c069f7e92d.jpg",
        objectKey: "albums/washington/37ed823a9ca054c069f7e92d.jpg",
        alt: "Washington photograph",
        width: 4716,
        height: 3144,
      },
      {
        src: "/r2/albums/washington/cc7fb97ea20dc1ec3706074b.jpg",
        objectKey: "albums/washington/cc7fb97ea20dc1ec3706074b.jpg",
        alt: "Washington photograph",
        width: 4716,
        height: 3144,
      },
      {
        src: "/r2/albums/washington/6064db6205acef5f14905c9b.jpg",
        objectKey: "albums/washington/6064db6205acef5f14905c9b.jpg",
        alt: "Washington photograph",
        width: 4716,
        height: 3144,
      },
    ],
  },
  "shoreditch-carols": {
    cover: {
      src: "/r2/albums/shoreditch-carols/6be5ea8e6b1e47290e697a0a.jpg",
      objectKey: "albums/shoreditch-carols/6be5ea8e6b1e47290e697a0a.jpg",
      alt: "Shoreditch Carols photograph",
      width: 6881,
      height: 4587,
    },
    featured: [
      {
        src: "/r2/albums/shoreditch-carols/5957284b52aa406a55d8e025.jpg",
        objectKey: "albums/shoreditch-carols/5957284b52aa406a55d8e025.jpg",
        alt: "Shoreditch Carols photograph",
        width: 7499,
        height: 4991,
      },
      {
        src: "/r2/albums/shoreditch-carols/5cbd1bf30630135e71074ebf.jpg",
        objectKey: "albums/shoreditch-carols/5cbd1bf30630135e71074ebf.jpg",
        alt: "Shoreditch Carols photograph",
        width: 6960,
        height: 4640,
      },
      {
        src: "/r2/albums/shoreditch-carols/7d3260a1e8de1bc9fda41787.jpg",
        objectKey: "albums/shoreditch-carols/7d3260a1e8de1bc9fda41787.jpg",
        alt: "Shoreditch Carols photograph",
        width: 6960,
        height: 4640,
      },
      {
        src: "/r2/albums/shoreditch-carols/52c0f82270bd730bc6e5dbfa.jpg",
        objectKey: "albums/shoreditch-carols/52c0f82270bd730bc6e5dbfa.jpg",
        alt: "Shoreditch Carols photograph",
        width: 6960,
        height: 4640,
      },
    ],
  },
} as const satisfies Record<
  AlbumSlug,
  { cover: AlbumImageReference; featured: readonly AlbumImageReference[] }
>;
