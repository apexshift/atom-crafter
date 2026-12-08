import { decodePageModel } from '../shared/domain/pageModel.ts';
import type {
  ComponentFolderCreateRequest,
  ComponentFolderDeleteRequest,
  ComponentMoveRequest,
  CssAddSectionEdit,
  CssAddVariableEdit,
  CssAddVariablesRequest,
  CssMoveHeadingEdit,
  CssMoveSectionEdit,
  CssMoveVariableEdit,
  CssMoveVariablesRequest,
  CssRemoveSectionEdit,
  CssRenameVariablesPair,
  CssRenameVariablesRequest,
  CssSectionTitleEdit,
  CssSetVariableEdit,
  PageCreateRequest,
  PageDeleteRequest,
  PageFolderDirRequest,
  PageFolderRenameRequest,
  PageGetOrderRequest,
  PageMoveRequest,
  PageReadRequest,
  PageRenameRequest,
  PageReorderRequest,
  PageWriteRawRequest,
  PageWriteRequest,
} from '../shared/ipcContracts.ts';
import { requireBaseDigest } from './fs/writeBase.ts';
import { fields, finite, list, nullable, optional, projectPath, text } from './ipcParse.ts';

export function parsePageRead(raw: unknown): PageReadRequest {
  return text(raw, 'pagePath');
}

export function parsePageDelete(raw: unknown): PageDeleteRequest {
  return text(raw, 'pagePath');
}

export function parsePageWrite(raw: unknown): PageWriteRequest {
  const f = fields(raw);
  const baseDigest = requireBaseDigest(f);
  const { model, reason } = decodePageModel(f['model']);
  if (model === null) throw new Error(`Malformed page model: ${reason}.`);
  return { pagePath: text(f['pagePath'], 'pagePath'), model, baseDigest };
}

export function parsePageWriteRaw(raw: unknown): PageWriteRawRequest {
  const f = fields(raw);
  return {
    pagePath: text(f['pagePath'], 'pagePath'),
    source: text(f['source'], 'source'),
    baseDigest: requireBaseDigest(f),
  };
}

function parseLayout(raw: unknown, what: string): { name: string; path: string } {
  const f = fields(raw, what);
  return { name: text(f['name'], `${what}.name`), path: text(f['path'], `${what}.path`) };
}

export function parsePageCreate(raw: unknown): PageCreateRequest {
  const f = fields(raw);
  return { ...projectPath(f), name: text(f['name'], 'name'), ...optional(f, 'layout', nullable(parseLayout)) };
}

export function parsePageMove(raw: unknown): PageMoveRequest {
  const f = fields(raw);
  return { ...projectPath(f), from: text(f['from'], 'from'), to: text(f['to'], 'to') };
}

export function parsePageRename(raw: unknown): PageRenameRequest {
  const f = fields(raw);
  return { from: text(f['from'], 'from'), to: text(f['to'], 'to') };
}

export function parsePageReorder(raw: unknown): PageReorderRequest {
  const f = fields(raw);
  const order = list((item: unknown) => item)(f['order'], 'order');
  return { order: order.filter((item): item is string => typeof item === 'string') };
}

export function parsePageGetOrder(raw: unknown): PageGetOrderRequest {
  return projectPath(fields(raw));
}

export function parseFolderDir(raw: unknown): PageFolderDirRequest & ComponentFolderCreateRequest & ComponentFolderDeleteRequest {
  const f = fields(raw);
  return { ...projectPath(f), dir: text(f['dir'], 'dir') };
}

export function parsePageFolderRename(raw: unknown): PageFolderRenameRequest {
  const f = fields(raw);
  return { ...projectPath(f), from: text(f['from'], 'from'), to: text(f['to'], 'to') };
}

export function parseComponentMove(raw: unknown): ComponentMoveRequest {
  const f = fields(raw);
  return { ...projectPath(f), fromPath: text(f['fromPath'], 'fromPath'), folder: text(f['folder'], 'folder') };
}

export function parseCssSetVariable(raw: unknown): CssSetVariableEdit {
  const f = fields(raw);
  return {
    file: text(f['file'], 'file'),
    valueStart: finite(f['valueStart'], 'valueStart'),
    valueEnd: finite(f['valueEnd'], 'valueEnd'),
    value: text(f['value'], 'value'),
    ...optional(f, 'expect', text),
  };
}

function parseAddVariable(raw: unknown, what: string): CssAddVariableEdit {
  const f = fields(raw, what);
  return {
    file: text(f['file'], `${what}.file`),
    selector: text(f['selector'], `${what}.selector`),
    name: text(f['name'], `${what}.name`),
    ...optional(f, 'value', text),
    ...optional(f, 'after', text),
  };
}

export function parseCssAddVariables(raw: unknown): CssAddVariablesRequest {
  const f = fields(raw);
  return { projectPath: text(f['projectPath'], 'projectPath'), adds: list(parseAddVariable)(f['adds'], 'adds') };
}

function parseMove(raw: unknown, what: string): CssMoveVariableEdit | CssMoveSectionEdit {
  const f = fields(raw, what);
  const where = {
    file: text(f['file'], `${what}.file`),
    selector: text(f['selector'], `${what}.selector`),
    ...optional(f, 'target', nullable(text)),
  };
  if ('names' in f) return { ...where, names: list(text)(f['names'], `${what}.names`) };
  return { ...where, name: text(f['name'], `${what}.name`), ...optional(f, 'at', finite) };
}

export function parseCssMoveVariables(raw: unknown): CssMoveVariablesRequest {
  const f = fields(raw);
  return { projectPath: text(f['projectPath'], 'projectPath'), moves: list(parseMove)(f['moves'], 'moves') };
}

function parseRenamePair(raw: unknown, what: string): CssRenameVariablesPair {
  const f = fields(raw, what);
  return { from: text(f['from'], `${what}.from`), to: text(f['to'], `${what}.to`) };
}

export function parseCssRenameVariables(raw: unknown): CssRenameVariablesRequest {
  const f = fields(raw);
  return {
    projectPath: text(f['projectPath'], 'projectPath'),
    ...optional(f, 'renames', nullable(list(parseRenamePair))),
  };
}

export function parseCssSectionTitle(raw: unknown): CssSectionTitleEdit {
  const f = fields(raw);
  return {
    file: text(f['file'], 'file'),
    start: finite(f['start'], 'start'),
    end: finite(f['end'], 'end'),
    ...optional(f, 'expect', text),
    ...optional(f, 'title', text),
  };
}

export function parseCssRemoveSection(raw: unknown): CssRemoveSectionEdit {
  const f = fields(raw);
  return {
    file: text(f['file'], 'file'),
    start: finite(f['start'], 'start'),
    end: finite(f['end'], 'end'),
    ...optional(f, 'expect', text),
  };
}

export function parseCssMoveHeading(raw: unknown): CssMoveHeadingEdit {
  const f = fields(raw);
  return {
    file: text(f['file'], 'file'),
    selector: text(f['selector'], 'selector'),
    start: finite(f['start'], 'start'),
    end: finite(f['end'], 'end'),
    ...optional(f, 'expect', text),
    ...optional(f, 'before', nullable(text)),
  };
}

export function parseCssAddSection(raw: unknown): CssAddSectionEdit {
  const f = fields(raw);
  return {
    file: text(f['file'], 'file'),
    selector: text(f['selector'], 'selector'),
    ...optional(f, 'title', text),
    ...optional(f, 'before', text),
    ...optional(f, 'at', finite),
  };
}
