const canonicalOrigin = "https://pbio.xyz";

export default {
  fetch(request: Request) {
    const incomingUrl = new URL(request.url);
    const canonicalUrl = new URL(canonicalOrigin);
    canonicalUrl.pathname = incomingUrl.pathname;
    canonicalUrl.search = incomingUrl.search;

    return new Response(null, {
      status: 308,
      headers: {
        "Cache-Control": "public, max-age=86400",
        Location: canonicalUrl.toString(),
      },
    });
  },
} satisfies ExportedHandler;
