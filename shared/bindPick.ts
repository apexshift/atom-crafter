// A plain name — `overlap`, `post.data.title`. What a chip can show and a
// picker can choose; anything with an operator or a call in it can't be named
// that way and stays code.
export const BIND_PATH_RE =
  /^[A-Za-z_$][\w$]*(?:\[\d+\])*(?:\.[A-Za-z_$][\w$]*(?:\[\d+\])*)*$/;

/**
 * A pick can name data the page doesn't fetch yet. `query` says what has to be
 * written before the path means anything; the app answers with the name the
 * query ended up under — which may be one that was already there, since a page
 * asking for the same collection twice is the same query twice.
 */
export interface BindQuery {
  collection: string;
  name: string;
}

export interface BindContext {
  ensureQuery?: (collection: string) => string | null | undefined;
}

export function resolvePick(
  path: string,
  query: BindQuery | null | undefined,
  bindCtx: BindContext | null | undefined,
): string {
  if (!query || !bindCtx?.ensureQuery) return path;
  const actual = bindCtx.ensureQuery(query.collection);
  if (!actual || actual === query.name) return path;
  return actual + String(path).slice(query.name.length);
}
