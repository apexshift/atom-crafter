// consumer: which preview document the Structure reads generated ::before / ::after from.
// A project breakpoint and a custom width are the design iframe. While All is
// showing, that document is the base-width frame (the width of the editing
// breakpoint), not the breakpoint that was open before All and not the
// unmounted design iframe.

import { MSG } from '../../../shared/canvasProtocol.ts';
import { isAllView, type ActiveBreakpoint } from './activeBreakpoint.ts';

/** A preview document the app can ask. The design iframe and each All frame are one. */
export type GenerationFrame = {
  postMessage(message: unknown, targetOrigin: string): void;
};

export type GenerationQuestion = {
  paths: readonly string[];
  scope: string;
  focus: string;
  focusOcc: number;
};

/** The document whose computed boxes are the pseudo layers. */
export function generationDocument<T extends GenerationFrame>(
  active: ActiveBreakpoint,
  design: T | null,
  baseFrame: T | null,
): T | null {
  return isAllView(active) ? baseFrame : design;
}

/** Ask that document what it computed. The window returned is the one asked. */
export function askGeneration<T extends GenerationFrame>(
  active: ActiveBreakpoint,
  design: T | null,
  baseFrame: T | null,
  question: GenerationQuestion,
): T | null {
  const doc = generationDocument(active, design, baseFrame);
  if (!doc) return null;
  doc.postMessage(
    {
      type: MSG.track,
      paths: [...question.paths],
      scope: question.scope,
      focus: question.focus,
      focusOcc: question.focusOcc,
    },
    '*',
  );
  return doc;
}

/** A node-states message counts only when it came from the document just asked. */
export function acceptsGenerationReport(
  active: ActiveBreakpoint,
  source: unknown,
  design: GenerationFrame | null,
  baseFrame: GenerationFrame | null,
): boolean {
  const doc = generationDocument(active, design, baseFrame);
  return doc != null && source === doc;
}

/** The question string `addressFrame` records, so a report can be matched to the ask. */
export function generationQuestionKey(question: GenerationQuestion): string {
  return `${question.scope}|${question.focus}|${question.focusOcc}`;
}

/** True on the transition into All. The previous width's report is not this view's. */
export function isEnteringAll(prev: ActiveBreakpoint, next: ActiveBreakpoint): boolean {
  return isAllView(next) && !isAllView(prev);
}
