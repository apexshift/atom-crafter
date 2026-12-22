export const TAG_FAMILIES = {
  text: [
    'p',
    'span',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'blockquote',
    'label',
    'strong',
    'em',
    'small',
    'figcaption',
  ],
  containers: [
    'div',
    'section',
    'article',
    'aside',
    'header',
    'footer',
    'main',
    'nav',
    'figure',
    'address',
  ],
  lists: ['ul', 'ol'],
  'list-items': ['li', 'dt', 'dd'],
  actions: ['a', 'button'],
} as const;

export type TagFamilyId = keyof typeof TAG_FAMILIES;

const BY_TAG = new Map<string, TagFamilyId>();

function indexFamily(id: TagFamilyId): void {
  TAG_FAMILIES[id].forEach((tag) => {
    BY_TAG.set(tag, id);
  });
}

indexFamily('text');
indexFamily('containers');
indexFamily('lists');
indexFamily('list-items');
indexFamily('actions');

export function tagFamilyId(tag: string): TagFamilyId | null {
  return BY_TAG.get(String(tag).trim().toLowerCase()) ?? null;
}

export function relatedTags(tag: string): readonly string[] | null {
  const id = tagFamilyId(tag);
  return id ? TAG_FAMILIES[id] : null;
}

export function filterRelatedTags(tag: string, query: string): readonly string[] {
  const family = relatedTags(tag);
  if (!family) return [];
  const q = query.trim().toLowerCase();
  if (!q) return family;
  const prefix = family.filter((name) => name.startsWith(q));
  if (prefix.length) return prefix;
  return family.filter((name) => name.includes(q));
}
