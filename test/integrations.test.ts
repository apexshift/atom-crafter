// @vitest-environment node
import { extractIntegrationNames } from '../electron/dev.ts';

describe('extractIntegrationNames', () => {
  test('returns names from standard Astro integration objects', () => {
    const integrations = [
      { name: '@astrojs/tailwind', hooks: {} },
      { name: '@astrojs/mdx', hooks: {} },
    ];
    expect(extractIntegrationNames(integrations)).toEqual(['@astrojs/tailwind', '@astrojs/mdx']);
  });

  test('skips entries with no name property', () => {
    const integrations = [
      { name: '@astrojs/tailwind', hooks: {} },
      { hooks: {} },
      null,
      42,
    ];
    expect(extractIntegrationNames(integrations)).toEqual(['@astrojs/tailwind']);
  });

  test('skips entries with non-string name', () => {
    const integrations = [{ name: 123 }, { name: null }, { name: '@astrojs/mdx' }];
    expect(extractIntegrationNames(integrations)).toEqual(['@astrojs/mdx']);
  });

  test('returns empty array for non-array input', () => {
    expect(extractIntegrationNames(null)).toEqual([]);
    expect(extractIntegrationNames(undefined)).toEqual([]);
    expect(extractIntegrationNames({})).toEqual([]);
    expect(extractIntegrationNames('tailwind')).toEqual([]);
  });

  test('returns empty array for empty integrations array', () => {
    expect(extractIntegrationNames([])).toEqual([]);
  });

  test('skips empty-string names', () => {
    const integrations = [{ name: '' }, { name: '@astrojs/sitemap' }];
    expect(extractIntegrationNames(integrations)).toEqual(['@astrojs/sitemap']);
  });
});
