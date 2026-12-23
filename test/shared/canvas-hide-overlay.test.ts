// @vitest-environment jsdom
import { ATTR, DOM_ID, EVENT, MSG } from '../../shared/canvasProtocol.ts';
import { paintCanvasHide } from '../../frame/canvasHideOverlay.ts';
import { designHash, loadPreload } from '../loadPreload.ts';

function page(): Document {
  const doc = document.implementation.createHTMLDocument('page');
  doc.documentElement.classList.add('atomcrafter-designer');
  return doc;
}

function tagged(doc: Document, path: string, hidden = false): HTMLElement {
  const el = doc.createElement('div');
  el.setAttribute(ATTR.path, path);
  if (hidden) el.hidden = true;
  doc.body.appendChild(el);
  return el;
}

describe('canvas hide overlay', () => {
  test('canvas-hidden paths get the session mark, and other paths do not', () => {
    const doc = page();
    const gone = tagged(doc, '0.1');
    const stay = tagged(doc, '0.2');
    paintCanvasHide(doc, { hiddenPaths: ['0.1'], showSiteHidden: false });
    expect(gone.hasAttribute(ATTR.canvasHidden)).toBe(true);
    expect(stay.hasAttribute(ATTR.canvasHidden)).toBe(false);
    expect(doc.getElementById(DOM_ID.canvasHideStyle)?.textContent ?? '').toContain(ATTR.canvasHidden);
    expect(doc.getElementById(DOM_ID.canvasHideStyle)?.textContent ?? '').not.toContain('[hidden]');
  });

  test('Show hidden reveals site-hidden elements with a hatched overlay', () => {
    const doc = page();
    tagged(doc, '0.1', true);
    paintCanvasHide(doc, { hiddenPaths: [], showSiteHidden: true });
    const css = doc.getElementById(DOM_ID.canvasHideStyle)?.textContent ?? '';
    expect(css).toContain('[hidden]');
    expect(css).toContain('repeating-linear-gradient');
    expect(css).toContain('display: revert !important');
  });

  test('a frame that is not the designer draws nothing', () => {
    const doc = document.implementation.createHTMLDocument('preview');
    const el = tagged(doc, '0.1');
    paintCanvasHide(doc, { hiddenPaths: ['0.1'], showSiteHidden: true });
    expect(el.hasAttribute(ATTR.canvasHidden)).toBe(false);
    expect(doc.getElementById(DOM_ID.canvasHideStyle)).toBeNull();
  });

  test('a morph that drops the mark puts it back', () => {
    const doc = page();
    const el = tagged(doc, 'src/pages/index.astro|0.1.0');
    paintCanvasHide(doc, { hiddenPaths: ['src/pages/index.astro|0.1.0'], showSiteHidden: false });
    el.removeAttribute(ATTR.canvasHidden);
    doc.dispatchEvent(new Event(EVENT.morphed));
    expect(el.hasAttribute(ATTR.canvasHidden)).toBe(true);
  });

  test('a canvas-hidden mark is not reported as an identity attribute', async () => {
    designHash();
    const marked = (p: string, html: string) => `<!--atom-start:${p}-->${html}<!--atom-end:${p}-->`;
    document.body.innerHTML = marked('0.1', '<div id="box" class="card">x</div>');
    const loaded = loadPreload(window);
    await new Promise((resolve) => setTimeout(resolve, 50));
    document.getElementById('box')?.setAttribute(ATTR.canvasHidden, '');
    loaded.post({ type: MSG.query, id: 7, path: '0.1' });
    const reply = loaded.sent.find((m) => m.type === MSG.queryResult && m.id === 7);
    const identity = reply?.identity;
    expect(identity && typeof identity === 'object' && 'tag' in identity && identity.tag === 'div').toBe(true);
    expect(identity && typeof identity === 'object' && 'classes' in identity && Array.isArray(identity.classes) && identity.classes.join() === 'card').toBe(true);
    const attrs = identity && typeof identity === 'object' && 'attributes' in identity ? identity.attributes : null;
    expect(attrs && typeof attrs === 'object' && ATTR.canvasHidden in attrs).toBe(false);
    expect(attrs && typeof attrs === 'object' && ATTR.path in attrs).toBe(false);
    loaded.restore();
  });
});
