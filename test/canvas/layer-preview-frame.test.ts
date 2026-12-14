// @vitest-environment jsdom

import { afterEach, describe, expect, test } from 'vitest';
import { DOM_ID, MSG } from '../../shared/canvasProtocol.ts';
import { applyLayerPreview } from '../../frame/layerPreview.ts';

const PLAN = { targets: [{ path: 'src/layouts/Base.astro', layer: 'ac.shared' }], designSystem: null, thirdParty: false };
const SCOPED = 'h1[data-astro-cid-x]{color:red}';
const SITE = '.site{color:blue}';

function styleTag(id: string, text: string): HTMLStyleElement {
  const tag = document.createElement('style');
  tag.setAttribute('data-vite-dev-id', id);
  tag.textContent = text;
  document.head.appendChild(tag);
  return tag;
}

function nextReport(): Promise<unknown> {
  return new Promise((resolve) => {
    const listen = (e: MessageEvent) => {
      if (e.data?.type !== MSG.layerPreviewReport) return;
      window.removeEventListener('message', listen);
      resolve(e.data);
    };
    window.addEventListener('message', listen);
  });
}

describe('frame layer preview', () => {
  afterEach(async () => {
    await applyLayerPreview(null, 'before');
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  test('a plan swaps only the matching tags, Before and After switch them, and clearing restores every tag', async () => {
    document.body.innerHTML = '<h1 data-astro-cid-x>Hi</h1>';
    const scoped = styleTag('/p/src/layouts/Base.astro?astro&type=style&index=0&lang.css', SCOPED);
    const site = styleTag('/p/src/styles/site.css', SITE);
    const report = nextReport();

    await applyLayerPreview(PLAN, 'after');
    expect(scoped.textContent).toContain('@layer ac.shared {');
    expect(site.textContent).toBe(SITE);
    expect(await report).toMatchObject({ type: MSG.layerPreviewReport, changed: expect.any(Array) });

    await applyLayerPreview(PLAN, 'before');
    expect(scoped.textContent).toBe(SCOPED);

    await applyLayerPreview(null, 'before');
    expect(scoped.textContent).toBe(SCOPED);
    expect(site.textContent).toBe(SITE);
    expect(document.getElementById(DOM_ID.layerPreviewOutlines)).toBeNull();
  });

  test('clearing keeps a tag the dev server rewrote during the preview', async () => {
    const scoped = styleTag('/p/src/layouts/Base.astro?astro&type=style&index=0&lang.css', SCOPED);
    await applyLayerPreview(PLAN, 'after');
    scoped.textContent = 'h1{color:green}';
    await applyLayerPreview(null, 'before');
    expect(scoped.textContent).toBe('h1{color:green}');
  });
});
