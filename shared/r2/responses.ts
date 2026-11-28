export const getR2ObjectForRequest = (bucket: R2Bucket, key: string, request: Request) => {
  const options: R2GetOptions = {};

  if (request.headers.has("Range")) {
    options.range = request.headers;
  }

  if (request.headers.has("If-Match") || request.headers.has("If-None-Match")) {
    options.onlyIf = request.headers;
  }

  return bucket.get(key, Object.keys(options).length > 0 ? options : undefined);
};

const hasBody = (object: R2Object | R2ObjectBody): object is R2ObjectBody => "body" in object;

const contentRangeHeaderFor = (object: R2ObjectBody) => {
  const range = object.range;

  if (!range) {
    return undefined;
  }

  if ("offset" in range && range.offset !== undefined) {
    const length = range.length ?? object.size - range.offset;

    if (range.offset === 0 && length >= object.size) {
      return undefined;
    }

    return `bytes ${range.offset}-${range.offset + length - 1}/${object.size}`;
  }

  if ("suffix" in range) {
    const length = Math.min(range.suffix, object.size);

    if (length >= object.size) {
      return undefined;
    }

    const offset = object.size - length;
    return `bytes ${offset}-${object.size - 1}/${object.size}`;
  }

  return undefined;
};

export const r2ObjectResponse = ({
  cacheControl,
  contentType,
  object,
}: {
  cacheControl: string;
  contentType: string;
  object: R2Object | R2ObjectBody;
}) => {
  const headers = new Headers();

  object.writeHttpMetadata(headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", cacheControl);
  headers.set("ETag", object.httpEtag);

  if (!hasBody(object)) {
    return new Response(null, {
      headers,
      status: 304,
    });
  }

  const contentRange = contentRangeHeaderFor(object);

  if (contentRange) {
    headers.set("Content-Range", contentRange);
  }

  headers.set("Content-Type", contentType);

  return new Response(object.body, {
    headers,
    status: contentRange ? 206 : 200,
  });
};
