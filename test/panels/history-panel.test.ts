// @vitest-environment node
// How the history panel says things.
// Ported from test/history-panel.js

import { relativeTime, dayGroup, summarize } from '../../electron-renderer/features/git/HistoryPanel.jsx';
describe('history-panel — how the history panel says things', () => {
  const now = new Date('2026-08-18T15:00:00Z').getTime();
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const MIN = 60000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  test('saying when', () => {
    expect(relativeTime(ago(10 * 1000), now) === 'just now', ['seconds ago is "just now"', relativeTime(ago(10 * 1000), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(relativeTime(ago(MIN), now) === '1 minute ago', ['one minute is singular', relativeTime(ago(MIN), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(relativeTime(ago(20 * MIN), now) === '20 minutes ago', ['several minutes are plural', relativeTime(ago(20 * MIN), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(relativeTime(ago(HOUR), now) === '1 hour ago', ['one hour is singular', relativeTime(ago(HOUR), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(relativeTime(ago(5 * HOUR), now) === '5 hours ago', ['several hours are plural', relativeTime(ago(5 * HOUR), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(relativeTime(ago(DAY), now) === 'yesterday', ['a day back is "yesterday"', relativeTime(ago(DAY), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(relativeTime(ago(3 * DAY), now) === '3 days ago', ['a few days back counts days', relativeTime(ago(3 * DAY), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/\w/.test(relativeTime(ago(30 * DAY), now)) && !/ago/.test(relativeTime(ago(30 * DAY), now)), ['past a week it becomes a date', relativeTime(ago(30 * DAY), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/2024/.test(relativeTime('2024-03-04T10:00:00Z', now)), ['a date from another year says the year', relativeTime('2024-03-04T10:00:00Z', now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(relativeTime('not a date', now) === '', ['an unparseable date says nothing rather than "Invalid Date"', relativeTime('not a date', now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('day headings', () => {
    expect(dayGroup(ago(2 * HOUR), now) === 'Today', ['today is Today', dayGroup(ago(2 * HOUR), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(dayGroup(ago(DAY), now) === 'Yesterday', ['yesterday is Yesterday', dayGroup(ago(DAY), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(dayGroup(ago(3 * DAY), now) === '3 days ago', ['older days say how many', dayGroup(ago(3 * DAY), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/ago|Today|Yesterday/.test(dayGroup(ago(20 * DAY), now)), ['past a week it is a date', dayGroup(ago(20 * DAY), now)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(dayGroup('nonsense', now) === '', 'an unparseable date groups as nothing').toBe(true);
  });

  test('saying what changed', () => {
    const f = (label: string, kind = 'page') => ({ label, kind });
    expect(summarize([]) === 'No files changed', ['nothing changed says so', summarize([])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(summarize(undefined) === 'No files changed', 'a missing list does not crash').toBe(true);
    expect(summarize([f('Home')]) === 'Home', ['one file is named', summarize([f('Home')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(summarize([f('Home'), f('About')]) === 'Home and About', ['two are both named', summarize([f('Home'), f('About')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(summarize([f('Home'), f('About'), f('Contact')]) === 'Home and 2 other pages', ['three are one name and a count', summarize([f('Home'), f('About'), f('Contact')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(summarize([f('Home'), f('About'), f('About')]) === 'Home and About', ['a repeated name collapses to the two-name form', summarize([f('Home'), f('About'), f('About')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(summarize([f('Home'), f('About'), f('Contact'), f('Blog')]) === 'Home and 3 other pages', ['four distinct names count three', summarize([f('Home'), f('About'), f('Contact'), f('Blog')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(summarize([f('Home'), f('Card', 'component'), f('styles.css', 'style')]) === 'Home and 2 other files', ['a mixed commit says files, not pages', summarize([f('Home'), f('Card', 'component'), f('styles.css', 'style')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(summarize([f('Home'), f('Home')]) === 'Home', ['the same label twice is counted once', summarize([f('Home'), f('Home')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
