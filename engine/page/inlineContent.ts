const INLINE_TAGS = new Set([
  'strong', 'em', 'b', 'i', 'sup', 'sub', 'code', 'a', 'span', 'br',
  'small', 'mark', 'u', 's',
]);

export { INLINE_TAGS };

type InlineNode = {
  kind?: string;
  value?: string;
  name?: string;
  props?: Record<string, { type?: string } | null | undefined>;
  children?: unknown;
};

function isInlineNode(v: unknown): v is InlineNode {
  return !!v && typeof v === 'object';
}

export const isSimpleExpr = (n: { kind?: string; value?: string }): boolean =>
  n.kind === 'expr' && typeof n.value === 'string' && /^\{[^{}]*\}$/.test(n.value) && !n.value.includes('<');

export function isInlineOnly(children: unknown): boolean {
  if (!Array.isArray(children) || children.length === 0) return false;
  return children.every((c) => {
    if (!isInlineNode(c)) return false;
    if (c.kind === 'text' || isSimpleExpr(c)) return true;
    if (c.kind !== 'element' || typeof c.name !== 'string' || !INLINE_TAGS.has(String(c.name).toLowerCase())) {
      return false;
    }
    const props = c.props;
    const propsOk =
      props == null ||
      Object.values(props).every((v) => {
        if (v == null) return true;
        return v.type === 'string' || v.type === 'bare';
      });
    if (!propsOk) return false;
    const kids = c.children;
    return (
      kids === null ||
      kids === undefined ||
      (Array.isArray(kids) && (kids.length === 0 || isInlineOnly(kids)))
    );
  });
}
