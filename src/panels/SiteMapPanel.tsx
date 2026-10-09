// consumer: Manager rail panel — visualises src/pages routes as a hierarchical tree
import React, { useState, type KeyboardEvent } from 'react';
import { usePanelViewHead } from '../ui/Panel.tsx';
import { FolderIcon, FolderOpenIcon, FileIcon, CollectionIcon } from '../icons/index.ts';
import type { ScanPage, PagesScan, InjectedRoute } from './PagesPanel.tsx';

export interface SiteMapPanelProps {
  scan: PagesScan;
  currentPage?: ScanPage | null;
  injectedRoutes?: InjectedRoute[];
  onSelect: (page: ScanPage) => void;
  onSelectRoute: (route: InjectedRoute) => void;
}

interface RouteNode {
  segment: string;
  isDynamic: boolean;
  /** Full route path up to and including this segment (for keys). */
  fullPath: string;
  page: ScanPage | null;
  children: RouteNode[];
}

function buildRouteTree(pages: ScanPage[]): RouteNode {
  const root: RouteNode = {
    segment: '/',
    isDynamic: false,
    fullPath: '/',
    page: null,
    children: [],
  };

  for (const page of pages) {
    const route = page.route.replace(/\/$/, '') || '/';
    const parts = route === '/' ? [] : route.split('/').filter(Boolean);
    let node = root;
    let current = '';
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i]!;
      current += '/' + seg;
      let child = node.children.find((c) => c.segment === seg);
      if (!child) {
        child = {
          segment: seg,
          isDynamic: seg.startsWith('[') && seg.endsWith(']'),
          fullPath: current,
          page: null,
          children: [],
        };
        node.children.push(child);
      }
      node = child;
    }
    if (route === '/') {
      root.page = page;
    } else {
      node.page = page;
    }
  }

  return root;
}

const INDENT_BASE_PX = 8; // aligns first-level rows with the icon gutter
const INDENT_STEP_PX = 14; // one level of nesting indent

function RouteRow({
  node,
  depth,
  currentPage,
  onSelect,
}: {
  node: RouteNode;
  depth: number;
  currentPage?: ScanPage | null;
  onSelect: (page: ScanPage) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const hasChildren = node.children.length > 0;
  const isActive = node.page != null && currentPage?.path === node.page.path;

  const segLabel = node.segment === '/' ? '/' : node.segment;

  const handleActivate = () => {
    if (node.page) {
      onSelect(node.page);
    } else if (hasChildren) {
      setCollapsed((c) => !c);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleActivate();
    }
  };

  return (
    <>
      <div
        className={`list-item sitemap-row${isActive ? ' active' : ''}${node.page ? ' sitemap-leaf' : ' sitemap-branch'}`}
        style={{ paddingLeft: INDENT_BASE_PX + depth * INDENT_STEP_PX }}
        role={node.page ? 'button' : undefined}
        tabIndex={node.page ? 0 : undefined}
        aria-current={isActive ? 'page' : undefined}
        title={node.fullPath}
        onClick={handleActivate}
        onKeyDown={handleKeyDown}
      >
        <span className="icon" aria-hidden="true">
          {hasChildren ? (
            collapsed ? (
              <FolderIcon size={13} />
            ) : (
              <FolderOpenIcon size={13} />
            )
          ) : node.isDynamic ? (
            <CollectionIcon size={13} />
          ) : (
            <FileIcon size={13} />
          )}
        </span>
        <span
          className={`label${node.isDynamic ? ' sitemap-dynamic' : ''}`}
          aria-label={
            node.isDynamic
              ? `dynamic route parameter: ${segLabel}`
              : segLabel
          }
        >
          {segLabel}
        </span>
        {hasChildren && (
          <button
            className="row-action sitemap-toggle"
            aria-label={collapsed ? 'Expand' : 'Collapse'}
            aria-expanded={!collapsed}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed((c) => !c);
            }}
          >
            <span aria-hidden="true">{collapsed ? '›' : '‹'}</span>
          </button>
        )}
      </div>
      {!collapsed &&
        node.children
          .slice()
          .sort((a, b) => a.segment.localeCompare(b.segment))
          .map((child) => (
            <RouteRow
              key={child.fullPath}
              node={child}
              depth={depth + 1}
              currentPage={currentPage}
              onSelect={onSelect}
            />
          ))}
    </>
  );
}

export default function SiteMapPanel({
  scan,
  currentPage,
  injectedRoutes = [],
  onSelect,
  onSelectRoute,
}: SiteMapPanelProps) {
  const [injectedOpen, setInjectedOpen] = useState(false);

  const tree = buildRouteTree(scan.pages);

  usePanelViewHead(<h2>Site Map</h2>);

  if (scan.pages.length === 0 && injectedRoutes.length === 0) {
    return (
      <div className="panel__body__view props-empty">
        No pages yet.
      </div>
    );
  }

  return (
    <div className="panel__body__view">
      {/* Root node */}
      <RouteRow
        node={tree}
        depth={0}
        currentPage={currentPage}
        onSelect={onSelect}
      />

      {/* Integration-injected routes */}
      {injectedRoutes.length > 0 && (
        <div className="vars-table pages-injected">
          <div
            className="list-item folder pages-injected-head"
            role="button"
            tabIndex={0}
            aria-expanded={injectedOpen}
            onClick={() => setInjectedOpen((o) => !o)}
            onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setInjectedOpen((o) => !o);
              }
            }}
          >
            <span className="icon" aria-hidden="true">
              {injectedOpen ? (
                <FolderOpenIcon size={13} />
              ) : (
                <FolderIcon size={13} />
              )}
            </span>
            <span className="label">
              {/* Labels the group by the first source only — all injected routes currently share one integration */}
              From {injectedRoutes[0]?.from ?? 'integrations'}
            </span>
            <span className="sub">preview only</span>
          </div>
          {injectedOpen &&
            injectedRoutes.map((r) => (
              <div
                key={r.route}
                className={`list-item${currentPage?.route === r.route ? ' active' : ''}`}
                style={{ paddingLeft: 22 }}
                role="button"
                tabIndex={0}
                aria-current={currentPage?.route === r.route ? 'page' : undefined}
                title={`${r.route}${r.entrypoint ? `\n${r.entrypoint}` : ''}`}
                onClick={() => onSelectRoute(r)}
                onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectRoute(r);
                  }
                }}
              >
                <span className="icon" aria-hidden="true">
                  <FileIcon size={13} />
                </span>
                <span className="label">{r.route}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
