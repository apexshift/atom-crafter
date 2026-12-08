import type { PageImport, PageModel } from '../../shared/domain/pageModel.ts';
import { childrenOf, type Node } from '../../shared/domain/pageNode.ts';
import { parseTemplate } from './parseTemplate.ts';

export type ParsePageOpts = {
  locs?: boolean;
};

export type ParsePageResult =
  | {
      editable: true;
      model: PageModel;
    }
  | {
      editable: false;
      reason: string;
      bail: { what: string; near: string } | null;
    };

const IMPORT_RE = /import\s+(\w+)\s+from\s+(['"])([^'"]+)\2;?/g;
const NAMED_IMPORT_RE = /import\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2;?/g;

export function parsePage(source: string, opts: ParsePageOpts = {}): ParsePageResult {
  const fm = source.match(/^---\r?\n(?:([\s\S]*?)\r?\n)?---\r?\n?/);
  const frontmatter = fm ? fm[1] || '' : '';
  const hadFrontmatter = !!fm;
  const bodyStart = fm ? fm[0].length : 0;
  const body = source.slice(bodyStart);

  const imports: PageImport[] = [];
  const cuts: Array<[number, number]> = [];
  let m: RegExpExecArray | null;
  IMPORT_RE.lastIndex = 0;
  while ((m = IMPORT_RE.exec(frontmatter)) !== null) {
    const impName = m[1];
    const impPath = m[3];
    const impQuote = m[2];
    if (!impName || !impPath || !impQuote) continue;
    imports.push({ name: impName, path: impPath, quote: impQuote, at: m.index });
    cuts.push([m.index, m.index + m[0].length]);
  }
  NAMED_IMPORT_RE.lastIndex = 0;
  while ((m = NAMED_IMPORT_RE.exec(frontmatter)) !== null) {
    if (/import\s+type\s*\{/.test(m[0])) continue;
    const namedBody = m[1];
    const namedPath = m[3];
    const namedQuote = m[2];
    if (!namedBody || !namedPath || !namedQuote) continue;
    const specs = namedBody
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const spec of specs) {
      const typeOnly = /^type\s/.test(spec);
      const parts = spec
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .map((s) => s.trim());
      const imported = parts[0];
      const local = parts[1];
      if (!imported) continue;
      imports.push({
        name: local || imported,
        imported,
        path: namedPath,
        quote: namedQuote,
        named: true,
        at: m.index,
        ...(typeOnly ? { typeOnly: true } : {}),
      });
    }
    cuts.push([m.index, m.index + m[0].length]);
  }
  imports.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  cuts.sort((a, b) => a[0] - b[0]);

  const firstCut = cuts[0];
  const firstImport = firstCut ? firstCut[0] : -1;
  const frontmatterLead = firstImport === -1 ? '' : frontmatter.slice(0, firstImport).trim();
  let rest = firstImport === -1 ? frontmatter : frontmatter.slice(firstImport);
  for (let i = cuts.length - 1; i >= 0; i--) {
    const cut = cuts[i];
    if (!cut) continue;
    const from = cut[0] - firstImport;
    const to = cut[1] - firstImport;
    const eol = rest.slice(to).match(/^[ \t]*\r?\n/);
    const eolLen = eol && eol[0] !== undefined ? eol[0].length : 0;
    rest = rest.slice(0, from) + rest.slice(eol ? to + eolLen : to);
  }
  const extraFrontmatterSpaced = /^[ \t]*\r?\n/.test(rest);
  const extraFrontmatter = rest.trim();

  const { nodes: topNodes, clean, trailingBlank, bail: bailInfo } = parseTemplate(
    body,
    opts.locs ? bodyStart : null,
    { origin: bodyStart },
  );
  if (topNodes.length) {
    const lead = (body.match(/^(?:[ \t]*\r?\n)+/) || [''])[0] ?? '';
    const blanks = (lead.match(/\n/g) || []).length;
    const first = topNodes[0];
    if (first) {
      if (blanks) first.blankBefore = blanks;
      else delete first.blankBefore;
    }
  }
  if (!clean) {
    let where = '';
    if (bailInfo) {
      const at = source.indexOf(bailInfo.near);
      const line = at === -1 ? 0 : source.slice(0, at).split('\n').length;
      where = ` Found ${bailInfo.what}${line ? ` on line ${line}` : ''}.`;
    }
    return {
      editable: false,
      reason: `Page contains markup the visual editor cannot represent.${where}`,
      bail: bailInfo ? { what: bailInfo.what, near: bailInfo.near } : null,
    };
  }

  const importsByName: Record<string, PageImport> = Object.fromEntries(
    imports.filter((i) => !i.typeOnly).map((i) => [i.name, i])
  );

  const significant = topNodes.filter((n) => n.kind !== 'comment');
  let wrapper: Node | null = null;
  const only = significant[0];
  if (significant.length === 1 && only && only.kind === 'component' && only.children !== null) {
    wrapper = only;
  } else if (significant.length > 1) {
    const layoutish = significant.filter(
      (n) =>
        n.kind === 'component' &&
        n.children !== null &&
        /layout/i.test((n.name ? importsByName[n.name]?.path : undefined) || '')
    );
    if (layoutish.length === 1) wrapper = layoutish[0] ?? null;
  }
  if (wrapper) wrapper.id = 'layout';

  const markDynamic = (list: Node[]): void => {
    for (const n of list) {
      if (n.kind === 'component') {
        const imp = n.name ? importsByName[n.name] : undefined;
        if (!imp) n.dynamicTag = true;
        else if (imp.path === 'astro:assets') n.astroAsset = true;
      }
      const kids = childrenOf(n);
      if (Array.isArray(kids)) markDynamic(kids);
    }
  };
  markDynamic(topNodes);

  return {
    editable: true,
    model: {
      imports,
      frontmatterLead,
      extraFrontmatter,
      extraFrontmatterSpaced,
      hadFrontmatter,
      trailingBlank,
      nodes: topNodes,
      ...(opts.locs ? { bodyStart } : {}),
    },
  };
}
