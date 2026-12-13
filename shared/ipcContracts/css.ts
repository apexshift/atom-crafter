// CSS variables channels (css:*): the variables read, and every edit envelope
// the css:* mutation handlers accept. Re-exported from ../ipcContracts.ts —
// import from there.

import type { ClassRenamePreview } from '../classRename.ts';

export type CssProjectPath = { projectPath: string };

export type CssVariablesResult = {
  files?: unknown[];
  values?: Record<string, unknown>;
  error?: string | null;
  [key: string]: unknown;
};

/** Domain result from css:* mutation handlers — promoted from electron/style/cssVars.ts (#688 D6b). */
export type CssMutationOk = {
  ok: true;
  /** The file no longer says what the panel was showing; offsets are void. */
  stale?: boolean;
  changed?: boolean;
  name?: string;
  title?: string;
  files?: number;
  occurrences?: number;
  error?: undefined;
};
export type CssMutationFail = {
  ok: false;
  stale?: boolean;
  error: string;
  changed?: undefined;
  name?: undefined;
  title?: undefined;
  files?: undefined;
  occurrences?: undefined;
};
export type CssMutationResult = CssMutationOk | CssMutationFail;
/** css:variables takes the project path for symmetry; the handler reads requireRoot(). */
export type CssVariablesRequest = string | undefined;

// CSS edit envelopes — the only declaration; electron/style/cssVars.ts imports these (#688 D6b).
export type CssSetVariableEdit = {
  file: string;
  valueStart: number;
  valueEnd: number;
  expect?: string;
  value: string;
};
export type CssAddVariableEdit = {
  file: string;
  selector: string;
  name: string;
  value?: string;
  after?: string;
};
export type CssMoveVariableEdit = {
  file: string;
  selector: string;
  name: string;
  target?: string | null;
  at?: number;
};
export type CssMoveSectionEdit = {
  file: string;
  selector: string;
  names: string[];
  target?: string | null;
};
export type CssSectionTitleEdit = {
  file: string;
  start: number;
  end: number;
  expect?: string;
  title?: string;
};
export type CssRemoveSectionEdit = {
  file: string;
  start: number;
  end: number;
  expect?: string;
};
export type CssMoveHeadingEdit = {
  file: string;
  selector: string;
  start: number;
  end: number;
  expect?: string;
  before?: string | null;
};
export type CssAddSectionEdit = {
  file: string;
  selector: string;
  title?: string;
  before?: string;
  at?: number;
};
export type CssRenameVariablesPair = { from: string; to: string };
export type CssMoveVariablesRequest = CssProjectPath & { moves: Array<CssMoveVariableEdit | CssMoveSectionEdit> };
export type CssAddVariablesRequest = CssProjectPath & { adds: CssAddVariableEdit[] };
export type CssRenameVariablesRequest = CssProjectPath & { renames?: CssRenameVariablesPair[] | null };
export type CssClassRenameRequest = { from: string; to: string };
export type CssRenameClassRequest = CssClassRenameRequest & { skip?: string[] };
export type CssClassRenamePreviewResult = { ok: true; preview: ClassRenamePreview } | { ok: false; error: string };

export type CssChannels = {
  'css:variables':       { req: CssVariablesRequest;       res: CssVariablesResult };
  'css:setVariable':     { req: CssSetVariableEdit;        res: CssMutationResult };
  'css:moveVariables':   { req: CssMoveVariablesRequest;   res: CssMutationResult };
  'css:addVariables':    { req: CssAddVariablesRequest;    res: CssMutationResult };
  'css:renameVariables': { req: CssRenameVariablesRequest; res: CssMutationResult };
  'css:setSectionTitle': { req: CssSectionTitleEdit;       res: CssMutationResult };
  'css:removeSection':   { req: CssRemoveSectionEdit;      res: CssMutationResult };
  'css:addSection':      { req: CssAddSectionEdit;         res: CssMutationResult };
  'css:moveHeading':     { req: CssMoveHeadingEdit;        res: CssMutationResult };
  'css:previewClassRename': { req: CssClassRenameRequest;  res: CssClassRenamePreviewResult };
  'css:renameClass':     { req: CssRenameClassRequest;     res: CssMutationResult };
};
