// consumer: URL-bar navigation — typed URL or path selects the matching scanned page (#699)

export type GoToUrlPage = { route: string };

export type GoToUrlDeps<T extends GoToUrlPage> = {
  pages: readonly T[];
  selectPage: (page: T) => void;
  showToast: (msg: string, kind: 'error') => void;
  setUrlDraft: (draft: string | null) => void;
};

export function goToUrl<T extends GoToUrlPage>(deps: GoToUrlDeps<T>, typed: string): void {
  deps.setUrlDraft(null);
  const raw = String(typed || '').trim();
  if (!raw) return;
  // Accept a full URL or a bare path.
  let route = raw;
  const m = raw.match(/^https?:\/\/[^/]+(\/.*)?$/i);
  if (m) route = m[1] || '/';
  if (!route.startsWith('/')) route = '/' + route;
  route = route.replace(/\?.*$|#.*$/, '');
  const norm = (r: string) => (r !== '/' ? r.replace(/\/$/, '') : r);
  const page = deps.pages.find((p) => norm(p.route) === norm(route));
  if (page) {
    deps.selectPage(page);
    return;
  }
  deps.showToast(`No page matches ${route}`, 'error');
}
