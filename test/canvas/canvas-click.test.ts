// What a click on the canvas means.
// Ported from test/canvas-click.js — no DOM or jsdom required.

import { canvasClickAction } from '../../electron-renderer/app/canvas/canvasClick.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');
const COMPONENT = 'src/components/Button.astro|';
const inside = { focusPath: '0.3.1', scope: COMPONENT };
const act = (p: string | null, where: { focusPath: string | null; scope: string; outside: boolean } = { ...inside, outside: false }) => canvasClickAction({ path: p, ...where }).kind;
const away = (p: string | null = null) => canvasClickAction({ path: p, outside: true, ...inside }).kind;

describe('canvas-click — what a click on the canvas means', () => {
  describe('inside a component', () => {
    test('a click on its own markup selects that node', () => {
      expect(act(`${COMPONENT}1.0.2`) === 'inner', ["a click on the component's own markup selects that node", act(`${COMPONENT}1.0.2`)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(act(`${COMPONENT}1.0.2.0.1.0`) === 'inner', 'however deep it is').toBe(true);
      expect(act(`${COMPONENT}0`) === 'inner', 'the component root included').toBe(true);
    });

    test('an unmapped click changes nothing', () => {
      expect(act(null) === 'nothing', ['a click it could not map changes nothing', act(null)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(act(null) !== 'close', 'and certainly does not close').toBe(true);
    });

    test('page-side paths inside the instance stay put', () => {
      expect(act('0.3.1.2') === 'nothing', ['a page-side path inside the instance stays put', act('0.3.1.2')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(act('0.3.1') === 'nothing', 'as does the instance itself').toBe(true);
    });
  });

  describe('leaving', () => {
    test('a click outside leaves', () => {
      expect(away() === 'close', ['a click on the page around it leaves', away()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(act(null) === 'nothing', 'and one it simply could not place still does not').toBe(true);
      expect(act('0.4') === 'close', ['a click elsewhere on the page leaves', act('0.4')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(act('0.3.2') === 'close', 'including another instance of the same component').toBe(true);
      expect(act('0') === 'close', 'and a node above it').toBe(true);
    });
  });

  describe('not in a component', () => {
    test('on a page, a mapped path selects', () => {
      const page: { focusPath: null; scope: string; outside: boolean } = { focusPath: null, scope: '', outside: false };
      expect(act('0.1', page) === 'select', ['on a page, a mapped path selects', act('0.1', page)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(act(null, page) === 'layout', ['and an unmapped click selects the layout that owns it', act(null, page)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('source checks', () => {
    test('the panel goes through canvasClickAction', () => {
      const handlers = fs.readFileSync(
        path.join(ROOT, 'electron-renderer', 'app', 'canvas', 'useCanvasActionHandlers.ts'),
        'utf8',
      );
      expect(/canvasClickAction\(\{/.test(handlers), 'the canvas handler goes through it').toBe(true);
      expect(/outside: !!info\?\.outside/.test(handlers), 'and passes what the canvas said about the click').toBe(true);
    });

    test('one run is enough to narrow to the instance', () => {
      const engine = fs.readFileSync(path.join(ROOT, 'frame', 'pageModel.ts'), 'utf8');
      const hitTest = fs.readFileSync(path.join(ROOT, 'frame', 'hitTest.ts'), 'utf8');
      expect(/if \(runs\.length\) focusCache = runs\[focusOcc\]/.test(engine), ['one run is enough to narrow to the instance', 'focusRoots still requires more than one run'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/if \(focusPath\) \{/.test(engine), 'and none still narrows to nothing').toBe(true);
      expect(/outside: !best && !!anyTag/.test(hitTest), 'the click carries whether it landed outside').toBe(true);
    });

    test('closing is the only thing that closes', () => {
      const handlers = fs.readFileSync(
        path.join(ROOT, 'electron-renderer', 'app', 'canvas', 'useCanvasActionHandlers.ts'),
        'utf8',
      );
      expect(
        (handlers.match(/kind === ['"]close['"]/g) || []).length === 1 &&
          /if \(kind === ['"]nothing['"]\) return;/.test(handlers),
        'and closing is the only thing that closes',
      ).toBe(true);
    });
  });
});
