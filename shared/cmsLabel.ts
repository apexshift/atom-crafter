export function labelize(raw: unknown): string {
  const base = String(raw).replace(/\.json$/i, '');
  const words = base
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words) return base;
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}
