export type Env = {
  PHOTO_BUCKET: R2Bucket;
};

export default {
  async fetch() {
    return new Response(JSON.stringify({ status: "ok" }), {
      headers: {
        "Content-Type": "application/json",
      },
    });
  },
};
