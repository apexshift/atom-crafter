import { installIframeDismissBridge } from '../../electron-renderer/primitives/ui/iframeDismissBridge.js';

describe('iframe dismiss bridge', () => {
  let off: () => void;
  let downs: string[];
  const onDown = (e: Event) => downs.push(`${e.type}:${e.target instanceof Element ? e.target.tagName : 'unknown'}`);

  beforeEach(() => {
    downs = [];
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('mousedown', onDown);
    off = installIframeDismissBridge();
  });
  afterEach(() => {
    off();
    document.removeEventListener('pointerdown', onDown);
    document.removeEventListener('mousedown', onDown);
  });

  const post = (type: string) =>
    window.dispatchEvent(new MessageEvent('message', { data: { type } }));

  test('a canvas click replays an outside press on the app document', () => {
    post('atom:click-node');
    expect(downs).toEqual(['pointerdown:BODY', 'mousedown:BODY']);
  });

  test('other messages do not', () => {
    post('atom:navigated');
    expect(downs).toEqual([]);
  });

  test('stops replaying once uninstalled', () => {
    off();
    post('atom:click-node');
    expect(downs).toEqual([]);
    off = installIframeDismissBridge();
  });
});
