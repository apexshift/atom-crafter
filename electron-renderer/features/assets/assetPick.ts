// "Choose an asset" requests, from a field to the Assets panel.
//
// The fields that ask (src, poster, an attribute value) sit several levels
// down inside the props panel, and the panel that answers lives in a
// different branch of the tree entirely — so the request travels through a
// module rather than being threaded as props through every field in between.
// Only one request can be open at a time, which is what makes that safe.

import type { AssetEntry } from '../../../shared/ipcContracts.js';

export type AssetMediaKind = 'image' | 'video' | 'audio' | 'asset';

export interface AssetPickRequest {
  mediaKind: AssetMediaKind;
  current: string;
  // Entry carries the root ('public'|'src') and abs path, which decide whether
  // the value is a URL string or an ESM import.
  onPick: (rel: string, entry: AssetEntry) => void;
}

export type AssetRequestListener = (req: AssetPickRequest | null) => void;

let listener: AssetRequestListener | null = null;
let pending: AssetPickRequest | null = null;

// Called by App to receive requests. Returns an unsubscribe.
export function onAssetRequest(fn: AssetRequestListener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function requestAsset(req: AssetPickRequest): void {
  pending = req;
  listener?.(req);
}

export function getPendingAsset(): AssetPickRequest | null {
  return pending;
}

export function clearAssetRequest(): void {
  pending = null;
  listener?.(null);
}
