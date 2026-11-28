export const readRequestBody = async (request: Request, limit: number) => {
  if (Number(request.headers.get("Content-Length")) > limit) {
    return undefined;
  }

  const reader = request.body?.getReader();
  const body = new Uint8Array(limit);
  let length = 0;

  if (reader) {
    try {
      while (true) {
        // Stream chunks in order to enforce the cap before copying them.
        // eslint-disable-next-line no-await-in-loop
        const { done, value } = await reader.read();

        if (done) {
          break;
        }
        if (length + value.byteLength > limit) {
          void reader.cancel().catch(() => undefined);
          return undefined;
        }

        body.set(value, length);
        length += value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
  }

  return body.subarray(0, length);
};
