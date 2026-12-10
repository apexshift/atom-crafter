import { afterEach, describe, expect, test } from 'vitest';
import {
  assetRelCandidates,
  assetRelOf,
  assetValueFor,
  isExternalAsset,
  relativeAssetPath,
} from '../../electron-renderer/features/assets/assetPath.ts';
import {
  clearAssetRequest,
  getPendingAsset,
  onAssetRequest,
  requestAsset,
} from '../../electron-renderer/features/assets/assetPick.ts';

afterEach(() => {
  clearAssetRequest();
});

describe('asset paths', () => {
  test('a hosted value is external and names no project file', () => {
    expect(isExternalAsset('https://cdn.example/a.png')).toBe(true);
    expect(isExternalAsset('//cdn.example/a.png')).toBe(true);
    expect(isExternalAsset('data:image/svg+xml,x')).toBe(true);
    expect(assetRelCandidates('https://cdn.example/a.png', 'src/pages')).toEqual([]);
    expect(isExternalAsset('public/logo.svg')).toBe(false);
  });

  test('aliases, rooted urls, and relative paths become project rels', () => {
    expect(assetRelCandidates('~/assets/hero.png')).toEqual(['src/assets/hero.png']);
    expect(assetRelCandidates('@/assets/hero.png')).toEqual(['src/assets/hero.png']);
    expect(assetRelCandidates('/logo.svg')).toEqual(['public/logo.svg']);
    expect(assetRelCandidates('/src/assets/hero.png')).toEqual(['src/assets/hero.png']);
    expect(assetRelCandidates('./hero.png', 'src/data')).toEqual(['src/data/hero.png']);
    expect(assetRelCandidates('hero.png', 'src/data')).toEqual(['src/data/hero.png', 'public/hero.png']);
    expect(assetRelCandidates('../../outside.png', 'src')).toEqual([]);
    expect(assetRelOf('/logo.svg')).toBe('public/logo.svg');
  });

  test('a picked file is written the way the file that names it can resolve', () => {
    expect(assetValueFor('public/logo.svg', 'src/pages')).toBe('/logo.svg');
    expect(assetValueFor('src/assets/hero.png', 'src/data')).toBe('../assets/hero.png');
    expect(assetValueFor('src/assets/hero.png', null)).toBe('/src/assets/hero.png');
    expect(relativeAssetPath('src/pages', 'src/styles/styles.css')).toBe('../styles/styles.css');
  });
});

describe('asset pick', () => {
  test('one request is delivered, stored, and cleared', () => {
    const seen: Array<string | null> = [];
    const off = onAssetRequest((req) => {
      seen.push(req ? req.current : null);
    });
    requestAsset({
      mediaKind: 'image',
      current: 'public/a.png',
      onPick: () => {},
    });
    expect(getPendingAsset()?.mediaKind).toBe('image');
    expect(getPendingAsset()?.current).toBe('public/a.png');
    clearAssetRequest();
    expect(getPendingAsset()).toBeNull();
    expect(seen).toEqual(['public/a.png', null]);
    off();
    requestAsset({
      mediaKind: 'audio',
      current: 'public/b.mp3',
      onPick: () => {},
    });
    expect(seen).toEqual(['public/a.png', null]);
    expect(getPendingAsset()?.current).toBe('public/b.mp3');
  });
});
