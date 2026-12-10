// consumer: editor session — interactive preview enter/exit (#706)
//
// Preview swaps the editing canvas for the live site in an iframe. Entering
// opens the URL the canvas is on; exiting follows wherever the user browsed
// to, selecting that page if the project has one for it.

import { MSG } from '../../shared/canvasProtocol.ts';
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { usePageStore, filePathOf, routeOf, type CurrentPage } from "../client/page/usePageStore";

type ScanPage = { path: string; name: string; route: string };

export type PreviewModeDeps = {
  /** The canvas's current URL path (resolved dynamic entry, trailing slash applied); the compositor keeps it current. */
  livePathRef: RefObject<string | null>;
  pageStateRef: RefObject<{ currentPage: CurrentPage | null }>;
  selectPage: (page: ScanPage) => unknown;
};

export function routeToPath(route: string | null | undefined, trailingSlash: string): string {
  if (!route || route === "/") return route || "/";
  if (trailingSlash === "always") return /\.[^/]+$/.test(route) ? route : route + "/";
  if (trailingSlash === "never") return route.replace(/\/$/, "");
  return route;
}

export function usePreviewMode({ livePathRef, pageStateRef, selectPage }: PreviewModeDeps) {
  const devUrl = useWorkspaceStore((s) => s.devUrl);
  const trailingSlash = useWorkspaceStore((s) => s.trailingSlash);
  const inPreview = useWorkspaceStore((s) => s.inPreview);
  const pages = usePageStore((s) => s.scan.pages);

  const inPreviewRef = useRef(false);
  inPreviewRef.current = inPreview;
  const previewPathRef = useRef<string | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  const enterPreview = useCallback(() => {
    if (!devUrl) return;
    const path =
      livePathRef.current ||
      routeToPath(routeOf(pageStateRef.current?.currentPage) || "/", trailingSlash);
    previewPathRef.current = path;
    useWorkspaceStore.getState().setPreviewSrc(devUrl + path);
    useWorkspaceStore.getState().setInPreview(true);
  }, [devUrl, trailingSlash, livePathRef, pageStateRef]);

  const exitPreview = useCallback(() => {
    useWorkspaceStore.getState().setInPreview(false);
    const raw = previewPathRef.current;
    if (!raw) return;
    let p: string = (raw.split("?")[0] ?? "").split("#")[0] ?? "";
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    const page = pages.find((pg) => pg.route === (p || "/"));
    if (page && page.path !== filePathOf(pageStateRef.current?.currentPage)) {
      selectPage(page);
    }
  }, [pages, selectPage, pageStateRef]);

  // The preview iframe reports where the user browsed to.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== MSG.navigated || !inPreviewRef.current) return;
      const ifr = previewIframeRef.current;
      if (ifr && e.source === ifr.contentWindow) {
        previewPathRef.current = e.data.path;
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  return { enterPreview, exitPreview, previewIframeRef };
}
