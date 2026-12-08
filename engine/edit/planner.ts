import { parsePage } from '../astro/parsePage.ts';
import { serializePage } from '../astro/print.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { applyIntent, type Intent, type IntentError } from './intent.ts';
import { applySplices, hunks, type Splice } from './splice.ts';

export type PlanError = IntentError | { code: 'not-editable'; message: string };

type Range = { start: number; end: number };
type Drift = Range & { growth: number };
type Group = Range & { edits: Splice[] };

const growth = (s: Splice) => s.bytes.length - (s.end - s.start);
const overlaps = (a: Range, b: Range) => a.start < b.end && b.start < a.end;
const total = (xs: readonly number[]) => xs.reduce((n, x) => n + x, 0);

function inBaseline(drift: readonly Splice[]): Drift[] {
  let shift = 0;
  return drift.map((d) => {
    const start = d.start + shift;
    shift += growth(d);
    return { start, end: start + d.bytes.length, growth: growth(d) };
  });
}

function grouped(edits: readonly Splice[], drift: readonly Drift[]): Group[] {
  let groups: Group[] = edits.map((e) => ({ start: e.start, end: e.end, edits: [e] }));
  for (let settled = false; !settled; ) {
    settled = true;
    const merged: Group[] = [];
    for (const g of groups) {
      for (const d of drift) {
        if (!overlaps(g, d) || (d.start >= g.start && d.end <= g.end)) continue;
        g.start = Math.min(g.start, d.start);
        g.end = Math.max(g.end, d.end);
        settled = false;
      }
      const into = merged.find((m) => overlaps(m, g));
      if (!into) {
        merged.push(g);
        continue;
      }
      into.start = Math.min(into.start, g.start);
      into.end = Math.max(into.end, g.end);
      into.edits.push(...g.edits);
      settled = false;
    }
    groups = merged;
  }
  return groups.sort((a, b) => a.start - b.start || a.end - b.end);
}

function onDisk(disk: string, baseline: string, edited: string): Splice[] {
  const drift = inBaseline(hunks(disk, baseline));
  let shift = 0;
  return grouped(hunks(baseline, edited), drift).map((g) => {
    const start = g.start - total(drift.filter((d) => d.end <= g.start).map((d) => d.growth));
    const shrink = total(drift.filter((d) => overlaps(d, g)).map((d) => d.growth));
    const grow = total(g.edits.map(growth));
    const from = g.start + shift;
    shift += grow;
    return { start, end: start + g.end - g.start - shrink, bytes: edited.slice(from, from + g.end - g.start + grow) };
  });
}

function means(saved: string, edited: string): boolean {
  if (saved === edited) return true;
  const parsed = parsePage(saved);
  return parsed.editable && serializePage(parsed.model) === edited;
}

export function plan(disk: string, intents: readonly Intent[]): Result<Splice[], PlanError> {
  const parsed = parsePage(disk);
  if (!parsed.editable) return err({ code: 'not-editable', message: parsed.reason });
  const baseline = serializePage(parsed.model);
  let model = parsed.model;
  for (const intent of intents) {
    const applied = applyIntent(model, intent);
    if (!applied.ok) return applied;
    model = applied.value;
  }
  const edited = serializePage(model);
  const splices = onDisk(disk, baseline, edited);
  return ok(means(applySplices(disk, splices), edited) ? splices : hunks(disk, edited));
}
