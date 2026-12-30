/**
 * Lets a test load the server code in api/. It imports its neighbours as
 * "./kit.js" (what Vercel runs) while the files on disk are "./kit.ts", and
 * src/ files import theirs with no extension at all. Registered by a test with
 * `register('./support/jsToTs.mjs', import.meta.url)`; nothing else uses it.
 */
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context)
  } catch (error) {
    if (!specifier.startsWith('.')) throw error
    const asTs = specifier.endsWith('.js') ? `${specifier.slice(0, -3)}.ts` : `${specifier}.ts`
    return next(asTs, context)
  }
}
