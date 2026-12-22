import type { LayerUpgradeItem } from '../../../shared/layerUpgrade.ts';

export function layerUpgradeItemLabel(item: LayerUpgradeItem): string {
  switch (item.kind) {
    case 'stylesheet':
      return item.rel;
    case 'style-block':
      return `${item.rel} ${item.scoped ? 'scoped' : 'global'} style ${item.index + 1}`;
    case 'third-party':
      return `${item.spec} in ${item.rel}`;
    default: {
      const neverKind: never = item;
      return neverKind;
    }
  }
}
