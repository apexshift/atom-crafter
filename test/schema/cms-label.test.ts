// @vitest-environment node

import { describe, expect, test } from 'vitest';
import { labelize } from '../../electron-renderer/features/cms/cmsSchema.js';

describe('labelize', () => {
  test('turns a file name and a camel-case key into a label', () => {
    expect(labelize('site-settings.json')).toBe('Site settings');
    expect(labelize('featuredImage')).toBe('Featured image');
    expect(labelize('')).toBe('');
  });
});
