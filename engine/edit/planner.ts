import { parsePage } from '../astro/parsePage.ts';
import { serializePage } from '../astro/print.ts';
import { err, ok, type Result } from '../../shared/result.ts';
import { applyIntent, type Intent, type IntentError } from './intent.ts';
import { spliceBetween, type Splice } from './splice.ts';

export type PlanError = IntentError | { code: 'not-editable'; message: string };

function onDisk(disk: string, baseline: string, edited: string, edit: Splice): Splice | null {
  const drift = spliceBetween(disk, baseline);
  if (!drift || edit.end <= drift.start) return edit;
  if (edit.start >= drift.start + drift.bytes.length) {
    const shift = disk.length - baseline.length;
    return { start: edit.start + shift, end: edit.end + shift, bytes: edit.bytes };
  }
  return spliceBetween(disk, edited);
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
  const edit = spliceBetween(baseline, edited);
  const splice = edit && onDisk(disk, baseline, edited, edit);
  return ok(splice ? [splice] : []);
}
