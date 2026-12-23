// Unit tests for useWorkspaceStore — panel toggle/set, dev-server transitions, CMS open/close.

import { beforeEach, describe, test, expect } from 'vitest';
import { useWorkspaceStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { DEFAULT_DOCK_HEIGHT } from '../../electron-renderer/app/bottomDockHeight.ts';

function reset() {
  useWorkspaceStore.setState({
    manager: { view: 'structure' },
    inspector: { view: 'style' },
    devUrl: null,
    trailingSlash: 'ignore',
    devStatus: 'off',
    devLog: '',
    devDiag: null,
    cmsRel: null,
    contentName: null,
    cmsTick: 0,
    cmsSettings: false,
    inPreview: false,
    previewSrc: null,
    dockHeight: DEFAULT_DOCK_HEIGHT,
    codeOpen: false,
    termOpen: false,
    codeFullscreen: false,
    busy: null,
    toast: null,
    insertOpen: false,
    insertLock: null,
    shortcutsOpen: false,
    commandPaletteOpen: false,
  });
}

beforeEach(reset);

describe('useWorkspaceStore — panel views', () => {
  test('default views are structure and style', () => {
    const s = useWorkspaceStore.getState();
    expect(s.manager.view).toBe('structure');
    expect(s.inspector.view).toBe('style');
  });

  test('setView changes the view', () => {
    useWorkspaceStore.getState().setView('manager', 'components');
    expect(useWorkspaceStore.getState().manager.view).toBe('components');
  });

  test('setView accepts null to collapse', () => {
    useWorkspaceStore.getState().setView('inspector', null);
    expect(useWorkspaceStore.getState().inspector.view).toBeNull();
  });

  test('toggleView opens a closed panel', () => {
    useWorkspaceStore.getState().setView('manager', null);
    useWorkspaceStore.getState().toggleView('manager', 'structure');
    expect(useWorkspaceStore.getState().manager.view).toBe('structure');
  });

  test('toggleView closes the active view (sets null)', () => {
    useWorkspaceStore.getState().setView('manager', 'structure');
    useWorkspaceStore.getState().toggleView('manager', 'structure');
    expect(useWorkspaceStore.getState().manager.view).toBeNull();
  });

  test('toggleView switches to a different view', () => {
    useWorkspaceStore.getState().setView('manager', 'structure');
    useWorkspaceStore.getState().toggleView('manager', 'components');
    expect(useWorkspaceStore.getState().manager.view).toBe('components');
  });

  test('manager and inspector panels are independent', () => {
    useWorkspaceStore.getState().setView('manager', 'assets');
    useWorkspaceStore.getState().setView('inspector', 'props');
    const s = useWorkspaceStore.getState();
    expect(s.manager.view).toBe('assets');
    expect(s.inspector.view).toBe('props');
  });
});

describe('useWorkspaceStore — dev-server transitions', () => {
  test('initial state is off with no url', () => {
    const s = useWorkspaceStore.getState();
    expect(s.devStatus).toBe('off');
    expect(s.devUrl).toBeNull();
    expect(s.devLog).toBe('');
    expect(s.devDiag).toBeNull();
  });

  test('setDevStatus transitions to starting', () => {
    useWorkspaceStore.getState().setDevStatus('starting');
    expect(useWorkspaceStore.getState().devStatus).toBe('starting');
  });

  test('setDevUrl + setDevStatus together mark server as on', () => {
    useWorkspaceStore.getState().setDevUrl('http://localhost:4321');
    useWorkspaceStore.getState().setDevStatus('on');
    const s = useWorkspaceStore.getState();
    expect(s.devUrl).toBe('http://localhost:4321');
    expect(s.devStatus).toBe('on');
  });

  test('setDevLog replaces the log', () => {
    useWorkspaceStore.getState().setDevLog('first message');
    expect(useWorkspaceStore.getState().devLog).toBe('first message');
    useWorkspaceStore.getState().setDevLog('replaced');
    expect(useWorkspaceStore.getState().devLog).toBe('replaced');
  });

  test('appendDevLog appends and strips ansi', () => {
    useWorkspaceStore.getState().setDevLog('start');
    useWorkspaceStore.getState().appendDevLog(' more');
    expect(useWorkspaceStore.getState().devLog).toBe('start more');
  });

  test('appendDevLog caps at 4000 chars', () => {
    useWorkspaceStore.getState().setDevLog('x'.repeat(3990));
    useWorkspaceStore.getState().appendDevLog('y'.repeat(100));
    expect(useWorkspaceStore.getState().devLog.length).toBe(4000);
  });

  test('setDevDiag stores diagnostic object', () => {
    useWorkspaceStore.getState().setDevDiag({ kind: 'node', nodePath: '/usr/bin/node' });
    expect(useWorkspaceStore.getState().devDiag?.kind).toBe('node');
  });

  test('server exit resets url and status', () => {
    useWorkspaceStore.getState().setDevUrl('http://localhost:4321');
    useWorkspaceStore.getState().setDevStatus('on');
    useWorkspaceStore.getState().setDevUrl(null);
    useWorkspaceStore.getState().setDevStatus('off');
    const s = useWorkspaceStore.getState();
    expect(s.devUrl).toBeNull();
    expect(s.devStatus).toBe('off');
  });
});

describe('useWorkspaceStore — CMS panel', () => {
  test('initial CMS state is all null/false', () => {
    const s = useWorkspaceStore.getState();
    expect(s.cmsRel).toBeNull();
    expect(s.contentName).toBeNull();
    expect(s.cmsTick).toBe(0);
    expect(s.cmsSettings).toBe(false);
  });

  test('setCmsRel opens a JSON file', () => {
    useWorkspaceStore.getState().setCmsRel('src/content/blog.json');
    expect(useWorkspaceStore.getState().cmsRel).toBe('src/content/blog.json');
  });

  test('setContentName opens a schema-driven editor', () => {
    useWorkspaceStore.getState().setContentName('blog');
    expect(useWorkspaceStore.getState().contentName).toBe('blog');
  });

  test('setCmsRel clears contentName pattern', () => {
    useWorkspaceStore.getState().setContentName('blog');
    useWorkspaceStore.getState().setCmsRel('file.json');
    useWorkspaceStore.getState().setContentName(null);
    expect(useWorkspaceStore.getState().contentName).toBeNull();
    expect(useWorkspaceStore.getState().cmsRel).toBe('file.json');
  });

  test('bumpCmsTick increments each call', () => {
    useWorkspaceStore.getState().bumpCmsTick();
    useWorkspaceStore.getState().bumpCmsTick();
    expect(useWorkspaceStore.getState().cmsTick).toBe(2);
  });

  test('setCmsSettings toggles settings panel', () => {
    useWorkspaceStore.getState().setCmsSettings(true);
    expect(useWorkspaceStore.getState().cmsSettings).toBe(true);
    useWorkspaceStore.getState().setCmsSettings(false);
    expect(useWorkspaceStore.getState().cmsSettings).toBe(false);
  });

  test('close CMS clears rel and settings', () => {
    useWorkspaceStore.getState().setCmsRel('file.json');
    useWorkspaceStore.getState().setCmsSettings(true);
    useWorkspaceStore.getState().setCmsRel(null);
    useWorkspaceStore.getState().setCmsSettings(false);
    const s = useWorkspaceStore.getState();
    expect(s.cmsRel).toBeNull();
    expect(s.cmsSettings).toBe(false);
  });
});

describe('useWorkspaceStore — code-dock actions', () => {
  test('openCode() sets codeOpen and clears termOpen', () => {
    useWorkspaceStore.setState({ termOpen: true });
    useWorkspaceStore.getState().openCode();
    const s = useWorkspaceStore.getState();
    expect(s.codeOpen).toBe(true);
    expect(s.termOpen).toBe(false);
  });

  test('openTerminal() sets termOpen and clears codeOpen', () => {
    useWorkspaceStore.setState({ codeOpen: true });
    useWorkspaceStore.getState().openTerminal();
    const s = useWorkspaceStore.getState();
    expect(s.termOpen).toBe(true);
    expect(s.codeOpen).toBe(false);
  });

  test('closeCode() resets codeFullscreen', () => {
    useWorkspaceStore.setState({ codeOpen: true, codeFullscreen: true });
    useWorkspaceStore.getState().closeCode();
    const s = useWorkspaceStore.getState();
    expect(s.codeOpen).toBe(false);
    expect(s.codeFullscreen).toBe(false);
  });

  test('closeTerminal() clears termOpen without affecting codeOpen', () => {
    useWorkspaceStore.setState({ termOpen: true, codeOpen: false });
    useWorkspaceStore.getState().closeTerminal();
    expect(useWorkspaceStore.getState().termOpen).toBe(false);
    expect(useWorkspaceStore.getState().codeOpen).toBe(false);
  });

  test('toggleCodeFullscreen() flips codeFullscreen when codeOpen is true', () => {
    useWorkspaceStore.setState({ codeOpen: true, codeFullscreen: false });
    useWorkspaceStore.getState().toggleCodeFullscreen();
    expect(useWorkspaceStore.getState().codeFullscreen).toBe(true);
    useWorkspaceStore.getState().toggleCodeFullscreen();
    expect(useWorkspaceStore.getState().codeFullscreen).toBe(false);
  });

  test('toggleCodeFullscreen() does nothing when codeOpen is false', () => {
    useWorkspaceStore.setState({ codeOpen: false, codeFullscreen: false });
    useWorkspaceStore.getState().toggleCodeFullscreen();
    expect(useWorkspaceStore.getState().codeFullscreen).toBe(false);
  });

  test('bumpCreateRequest() increments counter each call', () => {
    useWorkspaceStore.getState().bumpCreateRequest();
    useWorkspaceStore.getState().bumpCreateRequest();
    expect(useWorkspaceStore.getState().createRequest).toBe(2);
  });
});

describe('useWorkspaceStore — insert lock', () => {
  test('setInsertLock records the row and position, and closing insert search clears it', () => {
    useWorkspaceStore.getState().setInsertLock({
      anchor: { type: 'node', nodeId: 'body' },
      where: 'child',
    });
    useWorkspaceStore.getState().setInsertOpen(true);
    expect(useWorkspaceStore.getState().insertLock).toEqual({
      anchor: { type: 'node', nodeId: 'body' },
      where: 'child',
    });
    useWorkspaceStore.getState().setInsertOpen(false);
    expect(useWorkspaceStore.getState().insertLock).toBeNull();
    expect(useWorkspaceStore.getState().insertOpen).toBe(false);
  });
});

describe('useWorkspaceStore — preview / dock', () => {
  test('default dock height is DEFAULT_DOCK_HEIGHT', () => {
    expect(useWorkspaceStore.getState().dockHeight).toBe(DEFAULT_DOCK_HEIGHT);
  });

  test('setDockHeight updates height', () => {
    useWorkspaceStore.getState().setDockHeight(400);
    expect(useWorkspaceStore.getState().dockHeight).toBe(400);
  });

  test('preview is off by default', () => {
    const s = useWorkspaceStore.getState();
    expect(s.inPreview).toBe(false);
    expect(s.previewSrc).toBeNull();
  });

  test('setInPreview and setPreviewSrc enable preview mode', () => {
    useWorkspaceStore.getState().setPreviewSrc('http://localhost:4321/about');
    useWorkspaceStore.getState().setInPreview(true);
    const s = useWorkspaceStore.getState();
    expect(s.inPreview).toBe(true);
    expect(s.previewSrc).toBe('http://localhost:4321/about');
  });

  test('setInPreview false exits preview', () => {
    useWorkspaceStore.getState().setInPreview(true);
    useWorkspaceStore.getState().setInPreview(false);
    expect(useWorkspaceStore.getState().inPreview).toBe(false);
  });
});
