const REST = /\.\.\.\s*\w+\s*\}\s*(?::[^=]+)?=\s*Astro\.props/;
const PROPS_DESTRUCTURE_END = /\}\s*(?::[^=]+)?=\s*Astro\.props/g;
const CLASS_KEY = /(?:^|,)\s*(['"]?)class\1\s*:/;
const NESTED = /\{[^{}]*\}/g;

function openingBrace(source: string, close: number): number {
  let depth = 0;
  for (let i = close; i >= 0; i -= 1) {
    if (source[i] === '}') depth += 1;
    else if (source[i] === '{' && --depth === 0) return i;
  }
  return -1;
}

function topLevel(body: string): string {
  let out = body;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(NESTED, '');
  }
  return out;
}

function propsDestructures(source: string): string[] {
  return [...source.matchAll(PROPS_DESTRUCTURE_END)].flatMap((match) => {
    const open = openingBrace(source, match.index);
    return open === -1 ? [] : [topLevel(source.slice(open + 1, match.index))];
  });
}

export function spreadsRest(source: string): boolean {
  return REST.test(source);
}

function destructuresClass(source: string): boolean {
  return propsDestructures(source).some((body) => CLASS_KEY.test(body));
}

export function acceptsClass(source: string): boolean {
  return destructuresClass(source) || spreadsRest(source);
}
