// What a click on the canvas means.
// Ported from test/canvas-click.js — no DOM or jsdom required.

import { canvasClickAction } from '../src/canvasClick.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const COMPONENT = 'src/components/Button.astro|';
const inside = { focusPath: '0.3.1', scope: COMPONENT };
const act = (p: string | null, where = inside) => (canvasClickAction({ path: p, ...where }) as any).kind;
const away = (p: string | null = null) => (canvasClickAction({ path: p, outside: true, ...inside }) as any).kind;

describe('canvas-click — what a click on the canvas means', () => {
  describe('inside a component', () => {
    test('a click on its own markup selects that node', () => {
      check("a click on the component's own markup selects that node", act(`${COMPONENT}1.0.2`) === 'inner', act(`${COMPONENT}1.0.2`));
      check('however deep it is', act(`${COMPONENT}1.0.2.0.1.0`) === 'inner');
      check('the component root included', act(`${COMPONENT}0`) === 'inner');
    });

    test('an unmapped click changes nothing', () => {
      check('a click it could not map changes nothing', act(null) === 'nothing', act(null));
      check('and certainly does not close', act(null) !== 'close');
    });

    test('page-side paths inside the instance stay put', () => {
      check('a page-side path inside the instance stays put', act('0.3.1.2') === 'nothing', act('0.3.1.2'));
      check('as does the instance itself', act('0.3.1') === 'nothing');
    });
  });

  describe('leaving', () => {
    test('a click outside leaves', () => {
      check('a click on the page around it leaves', away() === 'close', away());
      check('and one it simply could not place still does not', act(null) === 'nothing');
      check('a click elsewhere on the page leaves', act('0.4') === 'close', act('0.4'));
      check('including another instance of the same component', act('0.3.2') === 'close');
      check('and a node above it', act('0') === 'close');
    });
  });

  describe('not in a component', () => {
    test('on a page, a mapped path selects', () => {
      const page = { focusPath: null, scope: '' };
      check('on a page, a mapped path selects', act('0.1', page) === 'select', act('0.1', page));
      check('and an unmapped click selects the layout that owns it', act(null, page) === 'layout', act(null, page));
    });
  });

  describe('source checks', () => {
    test('the panel goes through canvasClickAction', () => {
      const app = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
      check('the canvas handler goes through it', /canvasClickAction\(\{/.test(app));
      check('and passes what the canvas said about the click', /outside: !!info\?\.outside/.test(app));
    });

    test('one run is enough to narrow to the instance', () => {
      const preload = fs.readFileSync(path.join(ROOT, 'electron', 'preload.js'), 'utf8');
      check('one run is enough to narrow to the instance', /if \(runs\.length\) focusCache = runs\[focusOcc\]/.test(preload), 'focusRoots still requires more than one run');
      check('and none still narrows to nothing', /if \(focusPath\) \{/.test(preload));
      check('the click carries whether it landed outside', /outside: !best && !!anyTag/.test(preload));
    });

    test('closing is the only thing that closes', () => {
      const app = fs.readFileSync(path.join(ROOT, 'src', 'App.jsx'), 'utf8');
      check(
        'and closing is the only thing that closes',
        (app.match(/kind === 'close'/g) || []).length === 1 && /if \(kind === 'nothing'\) return;/.test(app)
      );
    });
  });
});
