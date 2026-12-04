interface OpenHunk {
  start: number;
  from: number;
}

interface Hunk {
  start: number;
  end: number;
  lines: string[];
}

function align(a: string[], b: string[]): Map<number, number> {
  const n = a.length;
  const m = b.length;

  const table = new Int32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * (m + 1) + j] =
        a[i] === b[j]
          ? (table[(i + 1) * (m + 1) + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * (m + 1) + j] ?? 0, table[i * (m + 1) + j + 1] ?? 0);
    }
  }
  const map = new Map<number, number>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      map.set(i, j);
      i++;
      j++;
    } else if ((table[(i + 1) * (m + 1) + j] ?? 0) >= (table[i * (m + 1) + j + 1] ?? 0)) i++;
    else j++;
  }
  return map;
}

function hunks(a: string[], b: string[]): Hunk[] {
  const map = align(a, b);
  const out: Hunk[] = [];
  let open: OpenHunk | null = null;
  let prevB = -1;
  for (let i = 0; i <= a.length; i++) {
    const j = i < a.length ? map.get(i) : b.length;
    if (j === undefined) {
      if (!open) open = { start: i, from: prevB + 1 };
      continue;
    }
    if (open || j > prevB + 1) {
      const start = open ? open.start : i;
      const from = open ? open.from : prevB + 1;
      out.push({ start, end: i, lines: b.slice(from, j) });
      open = null;
    }
    prevB = j;
  }
  return out;
}

export function transplant(original: string, before: string, after: string): string {
  if (before === after) return original;
  const O = original.split('\n');
  const A = before.split('\n');
  const B = after.split('\n');
  const toOriginal = align(A, O);
  const changes = hunks(A, B);
  if (!changes.length) return original;

  const out = O.slice();
  for (const hunk of changes.reverse()) {

    const mapped: (number | undefined)[] = [];
    for (let i = hunk.start; i < hunk.end; i++) mapped.push(toOriginal.get(i));
    if (mapped.length && mapped.every((at): at is number => at !== undefined)) {
      const first = mapped[0];
      const last = mapped[mapped.length - 1];
      if (first !== undefined && last !== undefined) {
        out.splice(first, last - first + 1, ...hunk.lines);
      }
      continue;
    }

    let start = hunk.start;
    while (start > 0 && !toOriginal.has(start - 1)) start--;
    let end = hunk.end;
    while (end < A.length && !toOriginal.has(end)) end++;

    const from = start === 0 ? 0 : (toOriginal.get(start - 1) ?? -1) + 1;
    const to = end === A.length ? O.length : toOriginal.get(end);
    if (to === undefined || to < from) return after;

    const lines = [...A.slice(start, hunk.start), ...hunk.lines, ...A.slice(hunk.end, end)];
    out.splice(from, to - from, ...lines);
  }
  return out.join('\n');
}
