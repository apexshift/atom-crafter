// Dropping a variable into a group.
// Ported from test/vars-drop.js — pure logic, no DOM or jsdom required.

import { movesForDrop, dropPlan, friendlyError, type DropSlot, type VarBlock, type VarRow } from '../../electron-renderer/features/variables/VariablesView.tsx';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const cell = (name: string, column = '0', selector = ':root') => ({ name, file: 'src/styles/base.css', selector, column });
const row = (name: string) => ({ name, label: name.slice(2), cells: [cell(name)] });

const swatches = { title: 'Swatches', titleStart: 10, rows: [row('--light-100'), row('--light-200'), row('--dark-900')] };
const empty: VarBlock = { title: 'Palette', titleStart: 100, rows: [] };
const radius = { title: 'Radius', titleStart: 200, rows: [row('--radius-main')] };

const slotsOf = (blocks: VarBlock[]): DropSlot[] => {
  const list: DropSlot[] = [];
  blocks.forEach((block, bi) => {
    if (block.title != null) list.push({ kind: 'heading', block, bi });
    block.rows.forEach((r: VarRow) => list.push({ kind: 'row', block, row: r, bi }));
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
      expect(moves.length === 1 && moves[0].name === '--dark-900' && moves[0].target === '--light-100', ['a row dropped above another lands in front of it', JSON.stringify(moves)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('dragging downwards lands in front of the one it stopped at', () => {
      const down = movesForDrop(slots, 1, 3);
      expect(down[0]?.target === '--dark-900', ['and dragging downwards lands in front of the one it stopped at', JSON.stringify(down)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('dropping a row where it already is does nothing', () => {
      expect(movesForDrop(slots, 2, 2).length === 0, ['dropping a row where it already is does nothing', JSON.stringify(movesForDrop(slots, 2, 2))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('into another group', () => {
    test('dropping into an empty group moves the line there', () => {
      const moves = movesForDrop(slots, 1, 6);
      expect(moves.length === 1 && moves[0].name === '--light-100', ['dropping into an empty group moves the line there', JSON.stringify(moves)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(moves[0].at === radius.titleStart, ['landing in front of the comment that ends that group', JSON.stringify(moves)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('dropping onto a row in another group lands in front of it', () => {
      const intoRadius = movesForDrop(slots, 1, 8);
      expect(intoRadius[0]?.target === '--radius-main', ['dropping onto a row in another group lands in front of it', JSON.stringify(intoRadius)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('dropping past everything goes to the end of the rule', () => {
      const toEnd = movesForDrop(slots, 1, 9);
      expect(toEnd.length === 1 && toEnd[0].target === null, ['dropping past everything goes to the end of the rule', JSON.stringify(toEnd)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test("a group's own end slot keeps the row in that group", () => {
      const afterSwatches = movesForDrop(slots, 1, 4);
      expect(afterSwatches[0]?.at === empty.titleStart, ["a group's own end slot keeps the row in that group", JSON.stringify(afterSwatches)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
      expect(moves.length === 2, ['a row in modes moves in every rule it is declared in', JSON.stringify(moves)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(moves.map((m) => m.selector).join('|') === ':root|.theme-dark', ['each in its own rule', JSON.stringify(moves.map((m) => m.selector))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(moves.every((m) => m.target === '--link'), ['and each in front of that rule\'s copy of the target', JSON.stringify(moves)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('rows a column does not have', () => {
    test('a column with no cell for that row is skipped', () => {
      const partial = { title: 'a', rows: [{ name: '--only-light', label: 'only-light', cells: [cell('--only-light'), null] }, { name: '--both', label: 'both', cells: [cell('--both', '0'), cell('--both', '1', '.theme-dark')] }] };
      const partialSlots = slotsOf([partial]);
      const moves = movesForDrop(partialSlots, 1, 3);
      expect(moves.length === 1 && moves[0].name === '--only-light', ['a column with no cell for that row is skipped', JSON.stringify(moves)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('nothing to do', () => {
    test('edge cases produce no moves', () => {
      expect(movesForDrop(slots, 4, 1).length === 0, 'dragging the end slot itself moves nothing').toBe(true);
      expect(movesForDrop(slots, 0, 8).length === 0, 'and dragging a heading is not a variable move').toBe(true);
      expect(movesForDrop(slots, 99, 1).length === 0, 'an out-of-range drag moves nothing').toBe(true);
      expect(movesForDrop([], 0, 0).length === 0, 'and no slots at all is not an error').toBe(true);
    });
  });

  describe('friendly errors', () => {
    test('a missing handler says to restart', () => {
      const missing = friendlyError(new Error("Error invoking remote method 'css:moveHeading': Error: No handler registered for 'css:moveHeading'"));
      expect(/restarted/i.test(missing), ['a missing handler says to restart', missing].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!/No handler registered/.test(missing), ['and does not say it in Electron\'s words', missing].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a real failure still says what happened', () => {
      const real = friendlyError(new Error("Error invoking remote method 'css:moveHeading': Error: EACCES: permission denied"));
      expect(real === 'EACCES: permission denied', ['a real failure still says what happened', real].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(typeof friendlyError('nope') === 'string', 'a plain string is handled').toBe(true);
    });
  });

  describe('dragging the heading itself', () => {
    test('dragging a heading is a heading move', () => {
      const plan = dropPlan(slots, 0, 3);
      expect(plan?.kind === 'heading', ['dragging a heading is a heading move', JSON.stringify(plan)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(plan?.kind === 'heading' && plan.before === '--dark-900', ['landing above the variable it was dropped on', JSON.stringify(plan)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(plan?.kind !== 'rows', ['and it carries no variables with it', JSON.stringify(plan)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('dropped past everything it heads nothing yet', () => {
      const toEnd = dropPlan(slots, 0, 9);
      expect(toEnd?.kind === 'heading' && toEnd.before === null, ['dropped past everything it heads nothing yet', JSON.stringify(toEnd)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a heading can be dropped into the middle of another group', () => {
      const intoOther = dropPlan(slots, 7, 2);
      expect(intoOther?.kind === 'heading' && intoOther.before === '--light-200', ['a heading can be dropped into the middle of another group', JSON.stringify(intoOther)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a heading dropped where it already is does nothing', () => {
      expect(dropPlan(slots, 0, 0) === null, ['a heading dropped where it already is does nothing', JSON.stringify(dropPlan(slots, 0, 0))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(dropPlan(slots, 0, 1) === null, ['and dropped just below itself does nothing either', JSON.stringify(dropPlan(slots, 0, 1))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a row still plans a row move', () => {
      const rowPlan = dropPlan(slots, 1, 8);
      expect(rowPlan?.kind === 'rows' && rowPlan.moves[0].name === '--light-100', ['a row still plans a row move', JSON.stringify(rowPlan)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });

  describe('file-system round-trip', () => {
    let dir: string;
    let sheet: string;
    let cssVars: {
      readVariables: (root: string) => {
        files: Array<{ groups: Array<{ blocks: VarBlock[] }> }>;
      };
      moveVariable: (root: string, move: unknown) => void;
    };

    beforeAll(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-drop-'));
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
      const { install: installTsLoader, restore: restoreTsLoader }: {
        install: () => void;
        restore: () => void;
      } = require('../loadElectronTs.cjs');
      installTsLoader();
      cssVars = require(path.join(__dirname, '..', '..', 'electron-main', 'style', 'cssVars.ts'));
      restoreTsLoader();
    });

    afterAll(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });

    test('a variable dropped into an empty group ends up in it', () => {
      const blocksNow = () => cssVars.readVariables(dir).files[0].groups[0].blocks;
      const groupsNow = () => blocksNow().map((b) => `${b.title}:${b.rows.map((r) => r.name).join(',')}`).join(' | ');
      const liveSlots = () => slotsOf(blocksNow());

      const live = liveSlots();
      const emptyEnd = live.findIndex((slot) => slot.kind === 'end' && slot.block.title === 'Swatches');
      const intoEmpty = movesForDrop(live, 0, emptyEnd);
      for (const m of intoEmpty) cssVars.moveVariable(dir, m);
      expect(groupsNow().includes('Swatches:--light-100'), ['a variable dropped into an empty group ends up in it', groupsNow()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(!groupsNow().includes('Typography:--light-100'), ['and not in the group after it', groupsNow()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a variable dropped onto another lands in front of it', () => {
      const blocksNow = () => cssVars.readVariables(dir).files[0].groups[0].blocks;
      const groupsNow = () => blocksNow().map((b) => `${b.title}:${b.rows.map((r) => r.name).join(',')}`).join(' | ');
      const liveSlots = () => slotsOf(blocksNow());

      const live = liveSlots();
      const onBold = live.findIndex((slot) => slot.kind === 'row' && slot.row.name === '--primary-bold');
      const light200 = live.findIndex((slot) => slot.kind === 'row' && slot.row.name === '--light-200');
      for (const m of movesForDrop(live, light200, onBold)) cssVars.moveVariable(dir, m);
      expect(/--light-200: #eee;\n\s*--primary-bold/.test(fs.readFileSync(sheet, 'utf8')), ['a variable dropped onto another lands in front of it', fs.readFileSync(sheet, 'utf8')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(groupsNow().includes('Typography:--primary-family,--light-200,--primary-bold'), ['which puts it in that group', groupsNow()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });

    test('a variable dropped past everything goes to the last group', () => {
      const blocksNow = () => cssVars.readVariables(dir).files[0].groups[0].blocks;
      const groupsNow = () => blocksNow().map((b) => `${b.title}:${b.rows.map((r) => r.name).join(',')}`).join(' | ');
      const liveSlots = () => slotsOf(blocksNow());

      const live = liveSlots();
      const first = live.findIndex((slot) => slot.kind === 'row');
      for (const m of movesForDrop(live, first, live.length)) cssVars.moveVariable(dir, m);
      expect(groupsNow().endsWith('--primary-bold,--light-100') || groupsNow().includes('--primary-bold,--light-100'), ['a variable dropped past everything goes to the last group', groupsNow()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    });
  });
});
