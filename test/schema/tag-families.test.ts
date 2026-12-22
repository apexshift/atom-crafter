// @vitest-environment node
import { describe, expect, test } from 'vitest';
import {
  filterRelatedTags,
  relatedTags,
  TAG_FAMILIES,
  tagFamilyId,
} from '../../engine/schema/tagFamilies.ts';

describe('tag families', () => {
  test('each family is the list in the Structure spec', () => {
    expect([...TAG_FAMILIES.text]).toEqual([
      'p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'blockquote', 'label', 'strong', 'em', 'small', 'figcaption',
    ]);
    expect([...TAG_FAMILIES.containers]).toEqual([
      'div', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav', 'figure', 'address',
    ]);
    expect([...TAG_FAMILIES.lists]).toEqual(['ul', 'ol']);
    expect([...TAG_FAMILIES['list-items']]).toEqual(['li', 'dt', 'dd']);
    expect([...TAG_FAMILIES.actions]).toEqual(['a', 'button']);
  });

  test('relatedTags returns the family, or null when the tag has none', () => {
    expect(relatedTags('H2')).toEqual(TAG_FAMILIES.text);
    expect(relatedTags('section')).toEqual(TAG_FAMILIES.containers);
    expect(relatedTags('ul')).toEqual(TAG_FAMILIES.lists);
    expect(relatedTags('dd')).toEqual(TAG_FAMILIES['list-items']);
    expect(relatedTags('button')).toEqual(TAG_FAMILIES.actions);
    expect(relatedTags('img')).toBeNull();
    expect(relatedTags('html')).toBeNull();
    expect(tagFamilyId('body')).toBeNull();
  });

  test('typing filters the family and the first match is the prefix hit', () => {
    expect(filterRelatedTags('h2', '')).toEqual(TAG_FAMILIES.text);
    expect(filterRelatedTags('h2', 'h')).toEqual(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
    expect(filterRelatedTags('h2', 'H3')[0]).toBe('h3');
    expect(filterRelatedTags('div', 'art')[0]).toBe('article');
    expect(filterRelatedTags('img', 'h')).toEqual([]);
  });
});
