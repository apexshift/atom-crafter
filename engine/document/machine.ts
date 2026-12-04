import type { Digest } from '../../shared/domain/paths.ts';

export type Document<Edit> =
  | { readonly status: 'clean'; readonly digest: Digest }
  | { readonly status: 'editing'; readonly base: Digest; readonly intents: readonly Edit[] }
  | { readonly status: 'writing'; readonly base: Digest; readonly bytes: string }
  | { readonly status: 'conflict'; readonly base: Digest; readonly disk: Digest; readonly mine: readonly Edit[] }
  | { readonly status: 'failed'; readonly base: Digest; readonly bytes: string };

export type Event<Edit> =
  | { readonly type: 'Intent'; readonly edit: Edit }
  | { readonly type: 'DiskChanged'; readonly digest: Digest }
  | { readonly type: 'WriteOk'; readonly digest: Digest }
  | { readonly type: 'WriteFailed' }
  | { readonly type: 'Resolve' };

export function clean<Edit>(digest: Digest): Document<Edit> {
  return { status: 'clean', digest };
}

export function startWrite<Edit>(document: Document<Edit>, bytes: string): Document<Edit> {
  if (document.status !== 'editing') return document;
  return { status: 'writing', base: document.base, bytes };
}

export function step<Edit>(document: Document<Edit>, event: Event<Edit>): Document<Edit> {
  switch (event.type) {
    case 'Intent':
      return onIntent(document, event.edit);
    case 'DiskChanged':
      return onDisk(document, event.digest);
    case 'WriteOk':
      return onWriteOk(document, event.digest);
    case 'WriteFailed':
      return onWriteFailed(document);
    case 'Resolve':
      return onResolve(document);
  }
}

function onIntent<Edit>(document: Document<Edit>, edit: Edit): Document<Edit> {
  switch (document.status) {
    case 'clean':
      return { status: 'editing', base: document.digest, intents: [edit] };
    case 'editing':
      return { status: 'editing', base: document.base, intents: [...document.intents, edit] };
    case 'conflict':
      return {
        status: 'conflict',
        base: document.base,
        disk: document.disk,
        mine: [...document.mine, edit],
      };
    case 'writing':
    case 'failed':
      return document;
  }
}

function onDisk<Edit>(document: Document<Edit>, digest: Digest): Document<Edit> {
  switch (document.status) {
    case 'clean':
      if (digest === document.digest) return document;
      return { status: 'clean', digest };
    case 'editing':
      if (digest === document.base) return document;
      return { status: 'conflict', base: document.base, disk: digest, mine: document.intents };
    case 'conflict':
      if (digest === document.disk) return document;
      return { status: 'conflict', base: document.base, disk: digest, mine: document.mine };
    case 'writing':
    case 'failed':
      return document;
  }
}

function onWriteOk<Edit>(document: Document<Edit>, digest: Digest): Document<Edit> {
  if (document.status !== 'writing') return document;
  return { status: 'clean', digest };
}

function onWriteFailed<Edit>(document: Document<Edit>): Document<Edit> {
  if (document.status !== 'writing') return document;
  return { status: 'failed', base: document.base, bytes: document.bytes };
}

function onResolve<Edit>(document: Document<Edit>): Document<Edit> {
  switch (document.status) {
    case 'conflict':
      return { status: 'editing', base: document.disk, intents: document.mine };
    case 'failed':
      return { status: 'writing', base: document.base, bytes: document.bytes };
    case 'clean':
    case 'editing':
    case 'writing':
      return document;
  }
}
