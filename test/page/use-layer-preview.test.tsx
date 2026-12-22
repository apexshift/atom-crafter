// @vitest-environment jsdom
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import {
  noteCanvasReady,
  setCanvasFrame,
  type CanvasFrame,
} from '../../electron-renderer/app/canvas/canvasQuery.ts';
import { useLayerPreview } from '../../electron-renderer/features/layer-upgrade/useLayerPreview.ts';
import { MSG } from '../../shared/canvasProtocol.ts';

afterEach(() => {
  cleanup();
  setCanvasFrame(null);
});

function Probe() {
  useLayerPreview(true, [{ match: 'src/styles/site.css', layer: 'shared' }], '/site/src/pages/index.astro');
  return null;
}

describe('useLayerPreview', () => {
  test('clears the canvas preview when the host unmounts', () => {
    const posted: unknown[] = [];
    const stub: CanvasFrame = {
      postMessage: (message: unknown) => {
        posted.push(message);
      },
    };
    setCanvasFrame(stub);
    const view = render(<Probe />);
    expect(posted).toContainEqual({
      type: MSG.layerPreview,
      requestId: 1,
      wraps: [{ match: 'src/styles/site.css', layer: 'shared' }],
      face: 'after',
    });
    posted.length = 0;
    view.unmount();
    expect(posted).toEqual([{ type: MSG.layerPreview, face: 'clear' }]);
    posted.length = 0;
    noteCanvasReady();
    expect(posted).toEqual([]);
  });
});
