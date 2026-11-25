import { DND } from '../../shared/canvasProtocol.ts';
import type { PageRenameResult } from '../../shared/ipcContracts.ts';
import React, { useEffect, useRef, useState, type DragEvent, type MouseEvent, type KeyboardEvent } from 'react';
import { usePanelViewHead } from '../ui/Panel.tsx';
import { applyPageOrder, comparePageNames, isCollectionRoute, leadsFolders, splicePageOrder } from '../page/pageOrder.js';
import Select from '../ui/Select.jsx';
import {
  FileIcon,
  CollectionIcon,
  PlusIcon,
  RefreshIcon,
  CloseIcon,
  TrashIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
} from '../icons/index.ts';

/** One page from `project:scan`. */
export interface ScanPage {
  path: string;
  name: string;
  route: string;
}

/** Layout entry from `project:scan` (name used by the new-page picker). */
export interface ScanLayout {
  path: string;
  name: string;
  folder?: string;
}

/** Subset of the project scan the Pages panel reads. */
export interface PagesScan {
  pages: ScanPage[];
  layouts: ScanLayout[];
  pageFolders?: string[];
}

/** Route the dev server serves that is not a file in this project. */
export interface InjectedRoute {
  route: string;
  entrypoint?: string | null;
  from?: string | null;
  params?: string[];
}

export interface PagesPanelProps {
  'data-tour'?: string;
  scan: PagesScan;
  currentPage?: ScanPage | null;
  injectedRoutes?: InjectedRoute[];
  onSelectRoute?: (route: InjectedRoute) => void;
  onSelect: (page: ScanPage) => void;
  onCreate: (name: string, layout: string | null) => void;
  onDelete: (page: ScanPage) => void;
  onRescan: () => void;
  onMovePage: (page: { path: string; name: string }, to: string) => void;
  onRenamePage: (page: { path: string; name: string }, to: string) => Promise<PageRenameResult>;
  /** Stored page names. An empty list keeps today's sort. */
  pageOrder?: string[];
  onReorder?: (order: string[]) => void;
  onCreateFolder: () => Promise<string | null | undefined> | string | null | undefined;
  onRenameFolder: (from: string, to: string) => void;
  onDeleteFolder: (rel: string, count: number) => void;
}

interface PageTreeEntry extends ScanPage {
  base: string;
}

interface TreeNode {
  dirs: Map<string, TreeNode>;
  pages: PageTreeEntry[];
}

type Editing =
  | { type: 'page'; key: string }
  | { type: 'folder'; key: string };

interface PageDragPayload {
  path: string;
  name: string;
}

function isPageDragPayload(value: unknown): value is PageDragPayload {
  if (!value || typeof value !== 'object') return false;
  const name = Reflect.get(value, 'name');
  const path = Reflect.get(value, 'path');
  return typeof name === 'string' && !!name && (path === undefined || typeof path === 'string');
}

/** Index stays above child folders until a stored name puts a normal page ahead of it. */
function indexStaysAboveFolders(
  pages: readonly { name: string; base: string }[],
  order: readonly string[],
): boolean {
  const byName = new Map(pages.map((page) => [page.name, page]));
  let seenRest = false;
  for (const name of order) {
    const page = byName.get(name);
    if (!page) continue;
    if (leadsFolders(page.base)) {
      if (seenRest) return false;
    } else {
      seenRest = true;
    }
  }
  return true;
}

function parsePageDragPayload(raw: string): PageDragPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPageDragPayload(parsed)) return null;
  return {
    name: parsed.name,
    path: typeof parsed.path === 'string' ? parsed.path : '',
  };
}

// Builds a nested tree from the flat page list + folder list.
// node = { dirs: Map<name, node>, pages: [{...page, base}] }
function buildTree(pages: ScanPage[], folders: string[]): TreeNode {
  const root: TreeNode = { dirs: new Map(), pages: [] };
  const dirNode = (rel: string): TreeNode => {
    if (!rel) return root;
    let node = root;
    for (const part of rel.split('/')) {
      let child = node.dirs.get(part);
      if (!child) {
        child = { dirs: new Map(), pages: [] };
        node.dirs.set(part, child);
      }
      node = child;
    }
    return node;
  };
  for (const f of folders) dirNode(f);
  for (const p of pages) {
    const parts = p.name.split('/');
    dirNode(parts.slice(0, -1).join('/')).pages.push({ ...p, base: parts[parts.length - 1] ?? '' });
  }
  return root;
}

function countPages(node: TreeNode): number {
  let n = node.pages.length;
  for (const child of node.dirs.values()) n += countPages(child);
  return n;
}

const stripExt = (base: string) => base.replace(/\.(astro|mdx?)$/i, '');
const extOf = (base: string) => (base.match(/\.(astro|mdx?)$/i) || ['.astro'])[0];
const dirOf = (rel: string) => rel.split('/').slice(0, -1).join('/');

function sanitizedBase(text: string): string {
  return text.trim().replace(/\.(astro|mdx?)$/i, '').replace(/[^\w-]+/g, '-');
}

function renamedTarget(pageName: string, text: string): string {
  const base = sanitizedBase(text);
  const dir = dirOf(pageName);
  const file = pageName.split('/').pop() ?? '';
  return `${dir ? `${dir}/` : ''}${base}${extOf(file)}`;
}

/** True when another page in the same directory already uses this name. */
function pageNameTaken(
  page: { path: string; name: string },
  text: string,
  pages: readonly { path: string; name: string }[],
): boolean {
  const base = sanitizedBase(text);
  const current = stripExt(page.name.split('/').pop() ?? '');
  if (!base || base === current) return false;
  const target = renamedTarget(page.name, text);
  return pages.some((other) => other.name === target && other.path !== page.path);
}

// classic pages tree: folders (create, rename, delete, collapse with
// page counts), pages (select, rename, delete), drag pages between folders,
// and a search field over names and routes.
export default function PagesPanel({
  'data-tour': dataTour,
  scan,
  currentPage,
  injectedRoutes = [],
  onSelectRoute,
  onSelect,
  onCreate,
  onDelete,
  onRescan,
  onMovePage,
  onRenamePage = async () => ({ ok: false, error: { code: 'INVALID', message: 'Rename is not available.' } }),
  pageOrder = [],
  onReorder = () => {},
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: PagesPanelProps) {
  const [showNew, setShowNew] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(() => new Set<string>());
  const [editing, setEditing] = useState<Editing | null>(null); // {type:'page'|'folder', key}
  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const [renameInvalid, setRenameInvalid] = useState(false);
  const [dropDir, setDropDir] = useState<string | null>(null); // folder rel path or '' (root)

  const tree = buildTree(scan.pages, scan.pageFolders || []);
  const q = query.trim().toLowerCase();

  const isPagePayload = (e: DragEvent) => e.dataTransfer.types.includes(DND.page);

  const dropInto = (e: DragEvent, dirRel: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropDir(null);
    const payload = parsePageDragPayload(e.dataTransfer.getData(DND.page));
    if (!payload?.name) return;
    if (dirOf(payload.name) === dirRel) return; // already there
    const base = payload.name.split('/').pop() ?? '';
    onMovePage(payload, dirRel ? `${dirRel}/${base}` : base);
  };

  const dragProps = (dirRel: string) => ({
    onDragOver: (e: DragEvent) => {
      if (isPagePayload(e)) {
        e.preventDefault();
        e.stopPropagation();
        setDropDir(dirRel);
      }
    },
    onDrop: (e: DragEvent) => dropInto(e, dirRel),
  });

  useEffect(() => {
    if (editing?.type !== 'page') return;
    const page = scan.pages.find((p) => p.path === editing.key);
    if (!page) return;
    const text = renameDraft ?? stripExt(page.name.split('/').pop() ?? '');
    const timer = window.setTimeout(() => {
      setRenameInvalid(pageNameTaken(page, text, scan.pages));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [editing, renameDraft, scan.pages]);

  const commitPageRename = async (page: PageTreeEntry, text: string) => {
    const base = sanitizedBase(text);
    if (!base || base === stripExt(page.base)) {
      setEditing(null);
      return;
    }
    if (pageNameTaken(page, text, scan.pages)) {
      setRenameInvalid(true);
      return;
    }
    const result = await onRenamePage(page, renamedTarget(page.name, text));
    if (!result.ok) {
      if (result.error.code === 'CONFLICT') setRenameInvalid(true);
      else setEditing(null);
      return;
    }
    setEditing(null);
  };

  const commitFolderRename = (rel: string, text: string) => {
    setEditing(null);
    const name = text.trim().replace(/[^\w-]+/g, '-');
    const parts = rel.split('/');
    if (!name || name === parts[parts.length - 1]) return;
    onRenameFolder(rel, [...parts.slice(0, -1), name].join('/'));
  };

  const dropOnPage = (e: DragEvent<HTMLDivElement>, page: PageTreeEntry, siblings: PageTreeEntry[]) => {
    if (!isPagePayload(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setDropDir(null);
    const payload = parsePageDragPayload(e.dataTransfer.getData(DND.page));
    if (!payload?.name || payload.name === page.name) return;
    const targetDir = dirOf(page.name);
    if (dirOf(payload.name) !== targetDir) {
      const base = payload.name.split('/').pop() ?? '';
      onMovePage(payload, targetDir ? `${targetDir}/${base}` : base);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const before = e.clientY < rect.top + rect.height / 2;
    const names = siblings.map((sibling) => sibling.name).filter((name) => name !== payload.name);
    const index = names.indexOf(page.name);
    if (index < 0) return;
    names.splice(before ? index : index + 1, 0, payload.name);
    onReorder(splicePageOrder(pageOrder, names));
  };

  const renderPage = (page: PageTreeEntry, depth: number, siblings: PageTreeEntry[]) => {
    const isEditing = editing?.type === 'page' && editing.key === page.path;
    // A bracketed route is one Astro renders per collection entry, so it gets
    // the collection glyph rather than the page one.
    const collection = isCollectionRoute(page.name);
    return (
      <div
        key={page.path}
        className={`list-item ${collection ? 'collection' : ''} ${
          currentPage?.path === page.path ? 'active' : ''
        }`}
        style={{ paddingLeft: 8 + depth * 14 }}
        title={page.route}
        draggable={!isEditing}
        onDragOver={(e) => {
          if (!isPagePayload(e)) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => dropOnPage(e, page, siblings)}
        onDragStart={(e) => {
          e.dataTransfer.setData(
            DND.page,
            JSON.stringify({ path: page.path, name: page.name })
          );
          e.dataTransfer.effectAllowed = 'move';
        }}
        onClick={() => !isEditing && onSelect(page)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setRenameDraft(null);
          setRenameInvalid(false);
          setEditing({ type: 'page', key: page.path });
        }}
      >
        <span className="icon">
          {collection ? <CollectionIcon size={13} /> : <FileIcon size={13} />}
        </span>
        {isEditing ? (
          <>
            <RenameInput
              initial={stripExt(page.base)}
              invalid={renameInvalid}
              onDraft={setRenameDraft}
              onCommit={(t) => void commitPageRename(page, t)}
            />
            {renameInvalid && <span className="rename-error">name already in use</span>}
          </>
        ) : (
          <span className="label">{stripExt(page.base)}</span>
        )}
        <button
          type="button"
          className="row-action"
          title="Delete page"
          aria-label={`Delete ${stripExt(page.base)}`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(page);
          }}
        >
          <CloseIcon size={11} />
        </button>
      </div>
    );
  };

  const renderFolder = (name: string, node: TreeNode, rel: string, depth: number) => {
    const isCollapsed = collapsed.has(rel);
    const isEditing = editing?.type === 'folder' && editing.key === rel;
    const count = countPages(node);
    return (
      <React.Fragment key={`dir:${rel}`}>
        <div
          className={`list-item folder ${dropDir === rel ? 'drop' : ''}`}
          style={{ paddingLeft: 8 + depth * 14 }}
          role="button"
          tabIndex={0}
          aria-expanded={!isCollapsed}
          aria-label={`${name} folder, ${count} ${count === 1 ? 'page' : 'pages'}`}
          onClick={() =>
            !isEditing &&
            setCollapsed((prev) => {
              const next = new Set(prev);
              if (next.has(rel)) next.delete(rel);
              else next.add(rel);
              return next;
            })
          }
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            if (isEditing) return;
            setCollapsed((prev) => {
              const next = new Set(prev);
              if (next.has(rel)) next.delete(rel);
              else next.add(rel);
              return next;
            });
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setEditing({ type: 'folder', key: rel });
          }}
          {...dragProps(rel)}
        >
          <span className="icon">
            {isCollapsed ? <FolderIcon size={13} /> : <FolderOpenIcon size={13} />}
          </span>
          {isEditing ? (
            <RenameInput
              initial={name}
              onCommit={(t) => commitFolderRename(rel, t)}
            />
          ) : (
            <span className="label">{name}</span>
          )}
          {isCollapsed && count > 0 && (
            <span className="sub folder-count">
              {count} page{count === 1 ? '' : 's'}
            </span>
          )}
          <button
            type="button"
            className="row-action"
            title="Delete folder"
            aria-label={`Delete folder ${name}`}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteFolder(rel, count);
            }}
          >
            <TrashIcon size={12} />
          </button>
        </div>
        {!isCollapsed && renderChildren(node, rel, depth + 1)}
      </React.Fragment>
    );
  };

  const renderChildren = (node: TreeNode, rel: string, depth: number) => {
    const split = indexStaysAboveFolders(node.pages, pageOrder);
    const leadPages = node.pages.filter((p) => leadsFolders(p.base));
    const restPages = node.pages.filter((p) => !leadsFolders(p.base));
    const lead = applyPageOrder(leadPages, pageOrder);
    const rest = applyPageOrder(restPages, pageOrder);
    const flat = applyPageOrder(node.pages, pageOrder);
    const folders = [...node.dirs.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, child]) => renderFolder(name, child, rel ? `${rel}/${name}` : name, depth));
    if (!split) {
      const first = flat.find((p) => pageOrder.includes(p.name)) ?? flat[0];
      const rows = flat.map((p) => renderPage(p, depth, flat));
      return first && leadsFolders(first.base) ? (
        <>
          {rows}
          {folders}
        </>
      ) : (
        <>
          {folders}
          {rows}
        </>
      );
    }
    return (
      <>
        {lead.map((p) => renderPage(p, depth, lead))}
        {folders}
        {rest.map((p) => renderPage(p, depth, rest))}
      </>
    );
  };

  const searchResults = q
    ? scan.pages
        .filter((p) => p.name.toLowerCase().includes(q) || p.route.toLowerCase().includes(q))
        .sort((a, b) => comparePageNames(a.name, b.name))
    : null;

  usePanelViewHead(
    <h2>Pages</h2>,
    <>
      <button className="ghost" title="Rescan project files" onClick={onRescan}>
        <RefreshIcon size={13} />
      </button>
      <button
        className="ghost"
        title="New folder"
        onClick={async () => {
          const name = await onCreateFolder();
          if (name) setEditing({ type: 'folder', key: name });
        }}
      >
        <FolderPlusIcon size={13} />
      </button>
      <button className="ghost" title="New page" onClick={() => setShowNew(true)}>
        <PlusIcon size={13} />
      </button>
    </>,
  );

  return (
    <>
      <div className={`panel__body__search`}>
        <input
          value={query}
          placeholder="Search pages and folders"
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div
        className={`panel__body__view ${dropDir === '' ? 'pages-root-drop' : ''}`}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDropDir(null);
        }}
        {...(searchResults ? {} : dragProps(''))}
      >
        {searchResults ? (
          <>
            {searchResults.map((p) => (
              <div
                key={p.path}
                className={`list-item ${isCollectionRoute(p.name) ? 'collection' : ''} ${
                  currentPage?.path === p.path ? 'active' : ''
                }`}
                onClick={() => onSelect(p)}
              >
                <span className="icon">
                  {isCollectionRoute(p.name) ? (
                    <CollectionIcon size={13} />
                  ) : (
                    <FileIcon size={13} />
                  )}
                </span>
                <span className="label">
                  {stripExt(p.name.split('/').pop() ?? '')}
                  <div className="sub">{p.route}</div>
                </span>
              </div>
            ))}
            {searchResults.length === 0 && (
              <div className="props-empty">No pages match “{query.trim()}”.</div>
            )}
          </>
        ) : (
          <>
            {renderChildren(tree, '', 0)}
            {scan.pages.length === 0 && (scan.pageFolders || []).length === 0 && !injectedRoutes.length && (
              <div className="props-empty">No pages yet. Create one with +.</div>
            )}
            {/* Routes the dev server serves that this project has no file for:
                an integration injected them, and their source lives inside a
                dependency. They can be previewed, and deliberately nothing
                else — renaming or deleting a page you do not own is not a
                thing the editor should offer. */}
            {injectedRoutes.length > 0 && (
              <div className="vars-table pages-injected">
                <h3 className="list-item folder pages-injected-head">
                  <span className="icon">
                    <FolderIcon size={13} />
                  </span>
                  <span className="label">
                    From {injectedRoutes[0].from ? injectedRoutes[0].from : 'integrations'}
                  </span>
                  <span className="sub">preview only</span>
                </h3>
                {injectedRoutes.map((r) => (
                  <div
                    key={r.route}
                    className={`list-item ${currentPage?.route === r.route ? 'active' : ''}`}
                    style={{ paddingLeft: 22 }}
                    title={`${r.route}${r.entrypoint ? `\n${r.entrypoint}` : ''}`}
                    onClick={() => onSelectRoute?.(r)}
                  >
                    <span className="icon">
                      <FileIcon size={13} />
                    </span>
                    <span className="label">{r.route}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {showNew && (
        <NewPageModal
          layouts={scan.layouts}
          onClose={() => setShowNew(false)}
          onCreate={(name, layout) => {
            setShowNew(false);
            onCreate(name, layout);
          }}
        />
      )}
    </>
  );
}

interface RenameInputProps {
  initial: string;
  onCommit: (text: string) => void;
  onDraft?: (text: string) => void;
  invalid?: boolean;
}

// Inline rename input: commits on Enter/blur, cancels on Escape.
// Escape sets a flag first so the blur that follows it does not commit.
function RenameInput({ initial, onCommit, onDraft, invalid }: RenameInputProps) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);
  const commitRef = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const commit = (value: string) => {
    if (cancelRef.current || commitRef.current) return;
    commitRef.current = true;
    onCommit(value);
  };
  return (
    <input
      ref={ref}
      className={`rename-input${invalid ? ' invalid' : ''}`}
      aria-invalid={invalid ? true : undefined}
      value={text}
      spellCheck={false}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        commitRef.current = false;
        setText(e.target.value);
        onDraft?.(e.target.value);
      }}
      onBlur={() => {
        if (cancelRef.current) return;
        commit(text);
      }}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitRef.current = false;
          commit(text);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelRef.current = true;
          onCommit(initial);
        }
      }}
    />
  );
}

interface NewPageModalProps {
  layouts: ScanLayout[];
  onClose: () => void;
  onCreate: (name: string, layout: string | null) => void;
}

function NewPageModal({ layouts, onClose, onCreate }: NewPageModalProps) {
  const [name, setName] = useState('');
  const [layout, setLayout] = useState(layouts[0]?.name || '');

  const submit = () => {
    if (!name.trim()) return;
    onCreate(name.trim(), layout || null);
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e: MouseEvent<HTMLDivElement>) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="New Page">
        <div className="modal-header">New Page</div>
        <div className="modal-body">
          <div>
            <label>Page name (e.g. "about" or "blog/post-1")</label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="about"
            />
          </div>
          <div>
            <label>Layout</label>
            <Select
              value={layout}
              options={[
                { value: '', label: '(no layout)', dim: true },
                ...layouts.map((l) => ({ value: l.name, label: l.name })),
              ]}
              onChange={setLayout}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!name.trim()} onClick={submit}>
            Create Page
          </button>
        </div>
      </div>
    </div>
  );
}
