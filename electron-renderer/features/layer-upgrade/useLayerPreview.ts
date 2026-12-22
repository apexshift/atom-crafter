import { useState } from 'react';
import { useCanvasMessage, useDelay, useExternalSync } from '../../framework/index.ts';
import { tellLayerPreview } from '../../app/canvas/canvasQuery.ts';
import {
  beginPreview,
  failPreview,
  idlePreview,
  parsePreviewResult,
  PREVIEW_TIMEOUT_MS,
  receivePreviewResult,
  setPreviewFace,
  stopPreview,
  type LayerPreviewWrap,
  type PreviewFace,
  type PreviewView,
} from '../../../shared/layerPreview.ts';

export function useLayerPreview(
  open: boolean,
  wraps: readonly LayerPreviewWrap[],
  pagePath: string | null,
): {
  view: PreviewView;
  setFace: (face: PreviewFace) => void;
  stop: () => void;
  releaseCanvas: () => void;
  restart: () => void;
} {
  const [view, setView] = useState<PreviewView>(idlePreview);
  const wrapsKey = JSON.stringify(wraps);
  const comparingId = view.status === 'comparing' ? view.requestId : 0;
  const face: PreviewFace = view.status === 'off' ? 'after' : view.face;
  const liveId = view.status === 'off' ? 0 : view.requestId;

  useExternalSync(() => {
    if (!open) {
      setView(stopPreview);
      return;
    }
    setView(beginPreview);
    return () => {
      tellLayerPreview({ face: 'clear' });
    };
  }, [open, wrapsKey, pagePath]);

  useExternalSync(() => {
    if (!open || liveId === 0) {
      tellLayerPreview({ face: 'clear' });
      return;
    }
    tellLayerPreview({ requestId: liveId, wraps, face });
  }, [open, liveId, wrapsKey, face]);

  useCanvasMessage((event) => {
    const parsed = parsePreviewResult(event.data);
    if (!parsed) return;
    setView((current) => receivePreviewResult(current, parsed.requestId, parsed.changes));
  });

  useDelay(
    () => {
      setView((current) => failPreview(current, current.status === 'comparing' ? current.requestId : -1));
    },
    PREVIEW_TIMEOUT_MS,
    [comparingId],
  );

  return {
    view,
    setFace: (next) => setView((current) => setPreviewFace(current, next)),
    stop: () => setView(stopPreview),
    releaseCanvas: () => {
      tellLayerPreview({ face: 'clear' });
    },
    restart: () => setView(beginPreview),
  };
}
