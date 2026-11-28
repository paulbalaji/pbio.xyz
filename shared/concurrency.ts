export const mapWithConcurrency = async <Input, Output>(
  items: Input[],
  concurrency: number,
  mapper: (item: Input) => Promise<Output>,
) => {
  const results: Output[] = [];
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;

      nextIndex += 1;
      // Each worker is sequential; the worker pool provides bounded parallelism.
      // eslint-disable-next-line no-await-in-loop
      results[index] = await mapper(items[index]);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));

  return results;
};
