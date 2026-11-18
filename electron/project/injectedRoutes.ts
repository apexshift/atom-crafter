// Pages that are not files in this project.
//
// A site's routes usually are its files: `src/pages/about.astro` is `/about`,
// and the editor opens the one to change the other. They don't have to be. An
// Astro integration can call injectRoute() for every page it ships, and then a
// site consists of a config file and nothing else — the pages live inside a
// dependency (third-party injectRoute integrations).
//
// Nothing on disk names those routes, so the dev server is asked instead: as
// Astro resolves its routes it hands the list to integrations, and the preview
// config writes it beside the other things it reports. This reads that list.
//
// Preview only, deliberately. Their source is in node_modules, where an edit
// is undone by the next install and renaming or deleting is not the editor's
// business — so these never join the page list the editor writes through.

import { CACHE_DIR, ROUTE } from '../../shared/canvasProtocol.ts';
import fs from 'node:fs';
import path from 'node:path';

export interface InjectedRoute {
  route: string;
  entrypoint: string | null;
  from: string | null;
  params: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The package an entrypoint belongs to, when it is inside one. */
export function packageOf(entrypoint: unknown): string | null {
  const m = String(entrypoint || '').match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
  return m?.[1] ?? null;
}

/**
 * Routes this project serves that it has no file for.
 *
 * `origin` is Astro's: 'project' is a file under src/pages (the editor already
 * knows those), 'internal' is Astro's own (a 404 page and friends), and what's
 * left came from an integration. An unreadable or missing list means none —
 * no server has run yet, or this Astro is too old to report them, and either
 * way the app carries on with the pages it can see.
 */
export function readInjectedRoutes(projectPath: string): InjectedRoute[] {
  let routes: unknown;
  try {
    routes = JSON.parse(
      fs.readFileSync(path.join(projectPath, 'node_modules', CACHE_DIR, 'routes.json'), 'utf8')
    );
  } catch {
    return [];
  }
  if (!Array.isArray(routes)) return [];
  return routes
    .filter((r): r is Record<string, unknown> & { pattern: string } => {
      if (!isRecord(r)) return false;
      const pattern = r['pattern'];
      return typeof pattern === 'string' && !pattern.startsWith(ROUTE.prefix);
    })
    .filter((r) => {
      const origin = r['origin'];
      return Boolean(origin) && origin !== 'project' && origin !== 'internal';
    })
    .map((r) => {
      const entrypointRaw = r['entrypoint'];
      const entrypoint =
        typeof entrypointRaw === 'string'
          ? entrypointRaw || null
          : entrypointRaw
            ? String(entrypointRaw)
            : null;
      const paramsRaw = r['params'];
      return {
        route: r.pattern,
        entrypoint,
        from: packageOf(entrypointRaw),
        params: Array.isArray(paramsRaw) ? paramsRaw : [],
      };
    });
}
