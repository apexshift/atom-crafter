// How the history panel says things.
// Ported from test/history-panel.js

import { relativeTime, dayGroup, summarize } from '../src/panels/HistoryPanel.jsx';

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('history-panel — how the history panel says things', () => {
  const now = new Date('2026-08-18T15:00:00Z').getTime();
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const MIN = 60000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  test('saying when', () => {
    check('seconds ago is "just now"', relativeTime(ago(10 * 1000), now) === 'just now', relativeTime(ago(10 * 1000), now));
    check('one minute is singular', relativeTime(ago(MIN), now) === '1 minute ago', relativeTime(ago(MIN), now));
    check('several minutes are plural', relativeTime(ago(20 * MIN), now) === '20 minutes ago', relativeTime(ago(20 * MIN), now));
    check('one hour is singular', relativeTime(ago(HOUR), now) === '1 hour ago', relativeTime(ago(HOUR), now));
    check('several hours are plural', relativeTime(ago(5 * HOUR), now) === '5 hours ago', relativeTime(ago(5 * HOUR), now));
    check('a day back is "yesterday"', relativeTime(ago(DAY), now) === 'yesterday', relativeTime(ago(DAY), now));
    check('a few days back counts days', relativeTime(ago(3 * DAY), now) === '3 days ago', relativeTime(ago(3 * DAY), now));
    check('past a week it becomes a date', /\w/.test(relativeTime(ago(30 * DAY), now)) && !/ago/.test(relativeTime(ago(30 * DAY), now)), relativeTime(ago(30 * DAY), now));
    check('a date from another year says the year', /2024/.test(relativeTime('2024-03-04T10:00:00Z', now)), relativeTime('2024-03-04T10:00:00Z', now));
    check('an unparseable date says nothing rather than "Invalid Date"', relativeTime('not a date', now) === '', relativeTime('not a date', now));
  });

  test('day headings', () => {
    check('today is Today', dayGroup(ago(2 * HOUR), now) === 'Today', dayGroup(ago(2 * HOUR), now));
    check('yesterday is Yesterday', dayGroup(ago(DAY), now) === 'Yesterday', dayGroup(ago(DAY), now));
    check('older days say how many', dayGroup(ago(3 * DAY), now) === '3 days ago', dayGroup(ago(3 * DAY), now));
    check('past a week it is a date', !/ago|Today|Yesterday/.test(dayGroup(ago(20 * DAY), now)), dayGroup(ago(20 * DAY), now));
    check('an unparseable date groups as nothing', dayGroup('nonsense', now) === '');
  });

  test('saying what changed', () => {
    const f = (label: string, kind = 'page') => ({ label, kind });
    check('nothing changed says so', summarize([]) === 'No files changed', summarize([]));
    check('a missing list does not crash', summarize(undefined as any) === 'No files changed');
    check('one file is named', summarize([f('Home')]) === 'Home', summarize([f('Home')]));
    check('two are both named', summarize([f('Home'), f('About')]) === 'Home and About', summarize([f('Home'), f('About')]));
    check(
      'three are one name and a count',
      summarize([f('Home'), f('About'), f('Contact')]) === 'Home and 2 other pages',
      summarize([f('Home'), f('About'), f('Contact')])
    );
    check(
      'a repeated name collapses to the two-name form',
      summarize([f('Home'), f('About'), f('About')]) === 'Home and About',
      summarize([f('Home'), f('About'), f('About')])
    );
    check(
      'four distinct names count three',
      summarize([f('Home'), f('About'), f('Contact'), f('Blog')]) === 'Home and 3 other pages',
      summarize([f('Home'), f('About'), f('Contact'), f('Blog')])
    );
    check(
      'a mixed commit says files, not pages',
      summarize([f('Home'), f('Card', 'component'), f('styles.css', 'style')]) === 'Home and 2 other files',
      summarize([f('Home'), f('Card', 'component'), f('styles.css', 'style')])
    );
    check(
      'the same label twice is counted once',
      summarize([f('Home'), f('Home')]) === 'Home',
      summarize([f('Home'), f('Home')])
    );
  });
});
