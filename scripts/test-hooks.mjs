// Module resolve hook for `npm test`: lets Node load the game's TypeScript sources, which
// use extensionless relative imports (Vite style). If a relative import fails, retry it
// with ".ts". Node 24 strips the types itself; no test framework dependency needed.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (relative && !/\.[cm]?[jt]s$/.test(specifier)) return next(`${specifier}.ts`, context);
    throw err;
  }
}
