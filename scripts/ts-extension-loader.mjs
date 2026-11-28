const repoRoot = new URL("../", import.meta.url);

const aliasTargets = {
  "@components/": "src/components/",
  "@config/": "config/",
  "@layouts/": "src/layouts/",
  "@shared/": "shared/",
  "@styles/": "src/styles/",
};

const hasKnownExtension = (specifier) => /\.[cm]?[jt]sx?$/.test(specifier);

export const resolve = async (specifier, context, nextResolve) => {
  for (const [alias, target] of Object.entries(aliasTargets)) {
    if (specifier.startsWith(alias)) {
      const resolved = new URL(`${target}${specifier.slice(alias.length)}.ts`, repoRoot);

      return nextResolve(resolved.href, context);
    }
  }

  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (
      error?.code !== "ERR_MODULE_NOT_FOUND" ||
      hasKnownExtension(specifier) ||
      !(specifier.startsWith("./") || specifier.startsWith("../")) ||
      !context.parentURL
    ) {
      throw error;
    }

    return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context);
  }
};
