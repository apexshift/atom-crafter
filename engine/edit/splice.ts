export type Splice = { start: number; end: number; bytes: string };

export function applySplices(text: string, splices: readonly Splice[]): string {
  let out = '';
  let at = 0;
  for (const s of [...splices].sort((a, b) => a.start - b.start || a.end - b.end)) {
    out += text.slice(at, s.start) + s.bytes;
    at = s.end;
  }
  return out + text.slice(at);
}

function linesOf(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function offsetsOf(lines: readonly string[]): number[] {
  const out = [0];
  for (const line of lines) out.push((out[out.length - 1] ?? 0) + line.length);
  return out;
}

const MAX_DEPTH = 256;

function edgeLines(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < head; i++) pairs.push([i, i]);
  for (let t = tail; t > 0; t--) pairs.push([a.length - t, b.length - t]);
  return pairs;
}

function matchedLines(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  const reach = new Map<number, number>([[1, 0]]);
  const trace: Array<Map<number, number>> = [];
  const fromK = (v: Map<number, number>, k: number, d: number) =>
    k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? k + 1 : k - 1;
  search: for (let d = 0; d <= n + m; d++) {
    if (d > MAX_DEPTH) return edgeLines(a, b);
    for (let k = -d; k <= d; k += 2) {
      const prevK = fromK(reach, k, d);
      let x = (reach.get(prevK) ?? 0) + (prevK === k + 1 ? 0 : 1);
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      reach.set(k, x);
      if (x >= n && y >= m) break search;
    }
    trace.push(new Map(reach));
  }
  const pairs: Array<[number, number]> = [];
  let x = n;
  let y = m;
  for (let d = trace.length; d > 0; d--) {
    const prev = trace[d - 1] ?? new Map<number, number>();
    const prevK = fromK(prev, x - y, d);
    const prevX = prev.get(prevK) ?? 0;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) pairs.push([--x, --y]);
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0) pairs.push([--x, --y]);
  return pairs.reverse();
}

function syncCuts(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  const cuts: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  let li = 0;
  let lj = 0;
  let sa = '';
  let sb = '';
  while (i < a.length && j < b.length) {
    let diverged: boolean;
    if (sa.length <= sb.length) {
      const line = (a[i++] ?? '').replace(/\s+/g, '');
      diverged = !sb.startsWith(line.slice(0, sb.length - sa.length), sa.length);
      sa += line;
    } else {
      const line = (b[j++] ?? '').replace(/\s+/g, '');
      diverged = !sa.startsWith(line.slice(0, sa.length - sb.length), sb.length);
      sb += line;
    }
    const oneLineEach = i === li + 1 && j === lj + 1;
    if (!(i > li && j > lj && (sa === sb || (diverged && oneLineEach)))) continue;
    if (i < a.length && j < b.length) cuts.push([i, j]);
    [li, lj, sa, sb] = [i, j, '', ''];
  }
  return cuts;
}

function trimmed(before: string, after: string, start: number, end: number, from: number, to: number): Splice | null {
  while (start < end && from < to && before[start] === after[from]) {
    start++;
    from++;
  }
  while (start < end && from < to && before[end - 1] === after[to - 1]) {
    end--;
    to--;
  }
  return start === end && from === to ? null : { start, end, bytes: after.slice(from, to) };
}

export function hunks(before: string, after: string): Splice[] {
  const a = linesOf(before);
  const b = linesOf(after);
  const ao = offsetsOf(a);
  const bo = offsetsOf(b);
  const out: Splice[] = [];
  let i = 0;
  let j = 0;
  const end: [number, number] = [a.length, b.length];
  for (const [mi, mj] of [...matchedLines(a, b), end]) {
    let [pi, pj] = [i, j];
    const cuts = syncCuts(a.slice(i, mi), b.slice(j, mj)).map(([ri, rj]): [number, number] => [i + ri, j + rj]);
    cuts.push([mi, mj]);
    for (const [ci, cj] of cuts) {
      const hunk = trimmed(before, after, ao[pi] ?? 0, ao[ci] ?? 0, bo[pj] ?? 0, bo[cj] ?? 0);
      if (hunk) out.push(hunk);
      [pi, pj] = [ci, cj];
    }
    i = mi + 1;
    j = mj + 1;
  }
  return out;
}
