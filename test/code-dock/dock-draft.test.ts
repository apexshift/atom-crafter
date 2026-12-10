import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  getDockDraft,
  registerDockDraftGate,
  releaseDockDraft,
  resetDockDraftForTests,
  saveDockDraft,
  setDockDraft,
} from '../../electron-renderer/features/code/dockDraft';

const DRAFT = {
  docKey: 'src/pages/index.astro',
  text: '<p>typed</p>\n',
  source: '<p></p>\n',
  canvasSeq: 0,
};

function gate(choice: 'apply' | 'discard' | 'cancel') {
  const apply = vi.fn(async () => {});
  const ask = vi.fn(async () => choice);
  registerDockDraftGate({
    ask,
    apply,
    liveSource: () => DRAFT.source,
    liveCanvasSeq: () => DRAFT.canvasSeq,
  });
  return { apply, ask };
}

describe('releaseDockDraft', () => {
  beforeEach(() => resetDockDraftForTests());

  test('a page change with nothing typed proceeds and does not ask', async () => {
    const { ask } = gate('cancel');
    await expect(releaseDockDraft('page', 'src/pages/about.astro')).resolves.toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  test('cancel on a page change keeps the typed text and stays', async () => {
    setDockDraft(DRAFT);
    gate('cancel');
    await expect(releaseDockDraft('page', 'src/pages/about.astro')).resolves.toBe(false);
    expect(getDockDraft()).toEqual(DRAFT);
  });

  test('discard on IDE entry clears the typed text and leaves', async () => {
    setDockDraft(DRAFT);
    const { apply } = gate('discard');
    await expect(releaseDockDraft('ide', null)).resolves.toBe(true);
    expect(apply).not.toHaveBeenCalled();
    expect(getDockDraft()).toBeNull();
  });

  test('apply writes the typed text, then clears it', async () => {
    setDockDraft(DRAFT);
    const { apply } = gate('apply');
    await expect(releaseDockDraft('ide', null)).resolves.toBe(true);
    expect(apply).toHaveBeenCalledWith(DRAFT.text);
    expect(getDockDraft()).toBeNull();
  });

  test('the same page does not ask', async () => {
    setDockDraft(DRAFT);
    const { ask } = gate('cancel');
    await expect(releaseDockDraft('page', DRAFT.docKey)).resolves.toBe(true);
    expect(ask).not.toHaveBeenCalled();
    expect(getDockDraft()).toEqual(DRAFT);
  });

  test('with no gate registered, a pending draft blocks the leave', async () => {
    setDockDraft(DRAFT);
    await expect(releaseDockDraft('page', 'src/pages/about.astro')).resolves.toBe(false);
    expect(getDockDraft()).toEqual(DRAFT);
  });
});

describe('saveDockDraft', () => {
  beforeEach(() => resetDockDraftForTests());

  test('applies the typed text without asking when the page has not moved', async () => {
    setDockDraft(DRAFT);
    const { apply, ask } = gate('cancel');
    await expect(saveDockDraft()).resolves.toBe(true);
    expect(ask).not.toHaveBeenCalled();
    expect(apply).toHaveBeenCalledWith(DRAFT.text);
    expect(getDockDraft()).toBeNull();
  });

  test('a page that moved underneath asks, and cancel keeps the text', async () => {
    setDockDraft(DRAFT);
    const apply = vi.fn(async () => {});
    const ask = vi.fn(async () => 'cancel' as const);
    registerDockDraftGate({
      ask,
      apply,
      liveSource: () => '<p>other</p>\n',
      liveCanvasSeq: () => 0,
    });
    await expect(saveDockDraft()).resolves.toBe(false);
    expect(ask).toHaveBeenCalledWith(true);
    expect(apply).not.toHaveBeenCalled();
    expect(getDockDraft()).toEqual(DRAFT);
  });
});
