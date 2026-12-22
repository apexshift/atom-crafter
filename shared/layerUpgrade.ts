import type { CssLayersMarker, LooseLayer } from './cascadeLayers.ts';

export type LayerUpgradeItem =
  | { id: string; kind: 'stylesheet'; rel: string; css: string; layer: LooseLayer }
  | { id: string; kind: 'style-block'; rel: string; index: number; scoped: boolean; css: string }
  | { id: string; kind: 'third-party'; spec: string; rel: string; form: 'css-import' | 'js-import' };

export type LayerUpgradeSourceFile = { rel: string; text: string };

export type LayerUpgradeInventory = {
  cssLayers: CssLayersMarker | null;
  files: readonly LayerUpgradeSourceFile[];
  items: readonly LayerUpgradeItem[];
};
