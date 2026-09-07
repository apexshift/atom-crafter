// Dropping a variable into a group.
// Ported from test/vars-drop.js — pure logic, no DOM or jsdom required.

import { movesForDrop, dropPlan, friendlyError } from '../src/panels/VariablesView.jsx';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

const cell = (name: string, column = '0', selector = ':root') => ({ name, file: 'src/styles/base.css', selector, column });
const row = (name: string) => ({ name, label: name.slice(2), cells: [cell(name)] });

const swatches = { title: 'Swatches', titleStart: 10, rows: [row('--light-100'), row('--light-200'), row('--dark-900')] };
const empty = { title: 'Palette', titleStart: 100, rows: [] as any[] };
const radius = { title: 'Radius', titleStart: 200, rows: [row('--radius-main')] };

const slotsOf = (blocks: any[]) => {
  const list: any[] = [];
  blocks.forEach((block, bi) => {
    if (block.title != null) list.push({ kind: 'heading', block, bi });
    block.rows.forEach((r: any) => list.push({ kind: 'row', block, row: r, bi }));
    list.push({ kind: 'end', block, bi });
  });
  return list;
};

const slots = slotsOf([swatches, empty, radius]);
// 0 head(Swatches) | 1 --light-100 | 2 --light-200 | 3 --dark-900 | 4 end
// 5 head(Palette)  | 6 end
// 7 head(Radius)   | 8 --radius-main | 9 end

describe('vars-drop — what a drop on the variable list means', () => {
  describe('within a group', () => {
    test('a row dropped above another lands in front of it', () => {
      const moves = movesForDrop(slots, 3, 1);
      check('a row dropped above another lands in front of it', moves.length === 1 && moves[0].name === '--dark-900' && moves[0].target === '--light-100', JSON.stringify(moves));
    });

    test('dragging downwards lands in front of the one it stopped at', () => {
      const down = movesForDrop(slots, 1, 3);
      check('and dragging downwards lands in front of the one it stopped at', down[0]?.target === '--dark-900', JSON.stringify(down));
    });

    test('dropping a row where it already is does nothing', () => {
      check('dropping a row where it already is does nothing', movesForDrop(slots, 2, 2).length === 0, JSON.stringify(movesForDrop(slots, 2, 2)));
    });
  });

  describe('into another group', () => {
    test('dropping into an empty group moves the line there', () => {
      const moves = movesForDrop(slots, 1, 6);
      check('dropping into an empty group moves the line there', moves.length === 1 && moves[0].name === '--light-100', JSON.stringify(moves));
      check('landing in front of the comment that ends that group', moves[0].at === radius.titleStart, JSON.stringify(moves));
    });

    test('dropping onto a row in another group lands in front of it', () => {
      const intoRadius = movesForDrop(slots, 1, 8);
      check('dropping onto a row in another group lands in front of it', intoRadius[0]?.target === '--radius-main', JSON.stringify(intoRadius));
    });

    test('dropping past everything goes to the end of the rule', () => {
      const toEnd = movesForDrop(slots, 1, 9);
      check('dropping past everything goes to the end of the rule', toEnd.length === 1 && toEnd[0].target === null, JSON.stringify(toEnd));
    });

    test("a group's own end slot keeps the row in that group", () => {
      const afterSwatches = movesForDrop(slots, 1, 4);
      check("a group's own end slot keeps the row in that group", afterSwatches[0]?.at === empty.titleStart, JSON.stringify(afterSwatches));
    });
  });

  describe('a row declared in several rules', () => {
    const modeRow = (name: string) => ({
      name,
      label: name.slice(2),
      cells: [cell(name, '0', ':root'), cell(name, '1', '.theme-dark')],
    });
    const a = { title: 'a', rows: [modeRow('--background'), modeRow('--text')] };
    const b = { title: 'b', rows: [modeRow('--link')] };
    const modeSlots = slotsOf([a, b]);

    test('a row in modes moves in every rule it is declared in', () => {
      const moves = movesForDrop(modeSlots, 1, 4);
      check('a row in modes moves in every rule it is declared in', moves.length === 2, JSON.stringify(moves));
      check('each in its own rule', moves.map((m: any) => m.selector).join('|') === ':root|.theme-dark', JSON.stringify(moves.map((m: any) => m.selector)));
      check('and each in front of that rule\'s copy of the target', moves.every((m: any) => m.target === '--link'), JSON.stringify(moves));
    });
  });

  describe('rows a column does not have', () => {
    test('a column with no cell for that row is skipped', () => {
      const partial = { title: 'a', rows: [{ name: '--only-light', label: 'only-light', cells: [cell('--only-light'), null] }, { name: '--both', label: 'both', cells: [cell('--both', '0'), cell('--both', '1', '.theme-dark')] }] };
      const partialSlots = slotsOf([partial]);
      const moves = movesForDrop(partialSlots, 1, 3);
      check('a column with no cell for that row is skipped', moves.length === 1 && moves[0].name === '--only-light', JSON.stringify(moves));
    });
  });

  describe('nothing to do', () => {
    test('edge cases produce no moves', () => {
      check('dragging the end slot itself moves nothing', movesForDrop(slots, 4, 1).length === 0);
      check('and dragging a heading is not a variable move', movesForDrop(slots, 0, 8).length === 0);
      check('an out-of-range drag moves nothing', movesForDrop(slots, 99, 1).length === 0);
      check('and no slots at all is not an error', movesForDrop([], 0, 0).length === 0);
    });
  });

  describe('friendly errors', () => {
    test('a missing handler says to restart', () => {
      const missing = friendlyError(new Error("Error invoking remote method 'css:moveHeading': Error: No handler registered for 'css:moveHeading'"));
      check('a missing handler says to restart', /restarted/i.test(missing), missing);
      check('and does not say it in Electron\'s words', !/No handler registered/.test(missing), missing);
    });

    test('a real failure still says what happened', () => {
      const real = friendlyError(new Error("Error invoking remote method 'css:moveHeading': Error: EACCES: permission denied"));
      check('a real failure still says what happened', real === 'EACCES: permission denied', real);
      check('a plain string is handled', typeof friendlyError('nope') === 'string');
    });
  });

  describe('dragging the heading itself', () => {
    test('dragging a heading is a heading move', () => {
      const plan = dropPlan(slots, 0, 3);
      check('dragging a heading is a heading move', plan?.kind === 'heading', JSON.stringify(plan));
      check('landing above the variable it was dropped on', plan?.before === '--dark-900', JSON.stringify(plan));
      check('and it carries no variables with it', plan?.moves === undefined, JSON.stringify(plan));
    });

    test('dropped past everything it heads nothing yet', () => {
      const toEnd = dropPlan(slots, 0, 9);
      check('dropped past everything it heads nothing yet', toEnd?.kind === 'heading' && toEnd.before === null, JSON.stringify(toEnd));
    });

    test('a heading can be dropped into the middle of another group', () => {
      const intoOther = dropPlan(slots, 7, 2);
      check('a heading can be dropped into the middle of another group', intoOther?.kind === 'heading' && intoOther.before === '--light-200', JSON.stringify(intoOther));
    });

    test('a heading dropped where it already is does nothing', () => {
      check('a heading dropped where it already is does nothing', dropPlan(slots, 0, 0) === null, JSON.stringify(dropPlan(slots, 0, 0)));
      check('and dropped just below itself does nothing either', dropPlan(slots, 0, 1) === null, JSON.stringify(dropPlan(slots, 0, 1)));
    });

    test('a row still plans a row move', () => {
      const rowPlan = dropPlan(slots, 1, 8);
      check('a row still plans a row move', rowPlan?.kind === 'rows' && rowPlan.moves[0].name === '--light-100', JSON.stringify(rowPlan));
    });
  });

  describe('file-system round-trip', () => {
    let dir: string;
    let sheet: string;

    beforeAll(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-drop-'));
      fs.mkdirSync(path.join(dir, 'src', 'styles'), { recursive: true });
      sheet = path.join(dir, 'src', 'styles', 't.css');
      fs.writeFileSync(sheet, `:root {
  --light-100: #fff;
  --light-200: #eee;

  /* Swatches */

  /* Typography */
  --primary-family: system-ui;
  --primary-bold: 700;
}
`);
    });

    afterAll(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });

    test('a variable dropped into an empty group ends up in it', () => {
      const cssVars = require(path.join(__dirname, '..', 'electron', 'cssVars.js'));
      const blocksNow = () => cssVars.readVariables(dir).files[0].groups[0].blocks;
      const groupsNow = () => blocksNow().map((b: any) => `${b.title}:${b.rows.map((r: any) => r.name).join(',')}`).join(' | ');
      const liveSlots = () => slotsOf(blocksNow());

      const live = liveSlots();
      const emptyEnd = live.findIndex((slot: any) => slot.kind === 'end' && slot.block.title === 'Swatches');
      const intoEmpty = movesForDrop(live, 0, emptyEnd);
      for (const m of intoEmpty) cssVars.moveVariable(dir, m);
      check('a variable dropped into an empty group ends up in it', groupsNow().includes('Swatches:--light-100'), groupsNow());
      check('and not in the group after it', !groupsNow().includes('Typography:--light-100'), groupsNow());
    });

    test('a variable dropped onto another lands in front of it', () => {
      const cssVars = require(path.join(__dirname, '..', 'electron', 'cssVars.js'));
      const blocksNow = () => cssVars.readVariables(dir).files[0].groups[0].blocks;
      const groupsNow = () => blocksNow().map((b: any) => `${b.title}:${b.rows.map((r: any) => r.name).join(',')}`).join(' | ');
      const liveSlots = () => slotsOf(blocksNow());

      const live = liveSlots();
      const onBold = live.findIndex((slot: any) => slot.kind === 'row' && slot.row.name === '--primary-bold');
      const light200 = live.findIndex((slot: any) => slot.kind === 'row' && slot.row.name === '--light-200');
      for (const m of movesForDrop(live, light200, onBold)) cssVars.moveVariable(dir, m);
      check('a variable dropped onto another lands in front of it', /--light-200: #eee;\n\s*--primary-bold/.test(fs.readFileSync(sheet, 'utf8')), fs.readFileSync(sheet, 'utf8'));
      check('which puts it in that group', groupsNow().includes('Typography:--primary-family,--light-200,--primary-bold'), groupsNow());
    });

    test('a variable dropped past everything goes to the last group', () => {
      const cssVars = require(path.join(__dirname, '..', 'electron', 'cssVars.js'));
      const blocksNow = () => cssVars.readVariables(dir).files[0].groups[0].blocks;
      const groupsNow = () => blocksNow().map((b: any) => `${b.title}:${b.rows.map((r: any) => r.name).join(',')}`).join(' | ');
      const liveSlots = () => slotsOf(blocksNow());

      const live = liveSlots();
      const first = live.findIndex((slot: any) => slot.kind === 'row');
      for (const m of movesForDrop(live, first, live.length)) cssVars.moveVariable(dir, m);
      check('a variable dropped past everything goes to the last group', groupsNow().endsWith('--primary-bold,--light-100') || groupsNow().includes('--primary-bold,--light-100'), groupsNow());
    });
  });
});
