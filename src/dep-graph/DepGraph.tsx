// consumer: dev-only Dependency Graph window (5D-5, #553).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ipc } from '../ipc/ipc.ts';

type Edge = { from: string; to: string; violation: boolean };
type GraphData = { nodes: string[]; edges: Edge[] };

function isGraphData(v: unknown): v is GraphData {
  return (
    typeof v === 'object' && v !== null &&
    'nodes' in v && Array.isArray(v.nodes) &&
    'edges' in v && Array.isArray(v.edges)
  );
}

// Layer colour-coding, matched to electron/depGraph.ts layerOf().
// Layers by prefix, first match wins. Colours are semantic tokens picked for
// distinct hues; SVG reads them through `style`, since presentation attributes
// don't resolve var().
const LAYERS: { prefix: string; label: string; color: string }[] = [
  { prefix: 'electron/', label: 'electron/', color: 'var(--color-prop-orange)' },
  { prefix: 'shared/', label: 'shared/', color: 'var(--color-binding)' },
  { prefix: 'src/ui/', label: 'src/ui/', color: 'var(--color-success)' },
  { prefix: 'src/panels/', label: 'src/panels/', color: 'var(--color-info)' },
  { prefix: 'src/style-panel/', label: 'src/style-panel/', color: 'var(--color-cx-function)' },
  { prefix: 'src/ipc/', label: 'src/ipc/', color: 'var(--color-warning)' },
  { prefix: 'src/shortcuts/', label: 'src/shortcuts/', color: 'var(--color-code-property)' },
];
const OTHER_LAYER_COLOR = 'var(--color-text-tertiary)';

function layerColor(path: string): string {
  return LAYERS.find((l) => path.startsWith(l.prefix))?.color ?? OTHER_LAYER_COLOR;
}

const LAYER_LEGEND: { label: string; color: string }[] = [
  ...LAYERS.map(({ label, color }) => ({ label, color })),
  { label: 'src/ (other)', color: OTHER_LAYER_COLOR },
];

// --- Force simulation -------------------------------------------------------

type NodeState = {
  x: number;
  y: number;
  vx: number;
  vy: number;
};

function initPositions(count: number, w: number, h: number): NodeState[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    const r = Math.min(w, h) * 0.35;
    return {
      x: w / 2 + r * Math.cos(angle) + (Math.random() - 0.5) * 20,
      y: h / 2 + r * Math.sin(angle) + (Math.random() - 0.5) * 20,
      vx: 0,
      vy: 0,
    };
  });
}

function tick(
  nodes: NodeState[],
  adjacency: Array<number[]>,
  W: number,
  H: number
): void {
  const N = nodes.length;
  const REPULSION = 1200;
  const SPRING_K = 0.04;
  const REST_LEN = 60;
  const GRAVITY = 0.008;
  const DAMPING = 0.85;
  const cx = W / 2;
  const cy = H / 2;

  // Per-node force accumulators — use objects to avoid noUncheckedIndexedAccess on typed arrays.
  const forces: { x: number; y: number }[] = Array.from({ length: N }, () => ({ x: 0, y: 0 }));

  // Repulsion between all pairs
  for (let i = 0; i < N; i++) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const ni = nodes[i]!;
    // eslint-disable-next-line local/no-unvalidated-assertion
    const fi = forces[i]!;
    for (let j = i + 1; j < N; j++) {
      // eslint-disable-next-line local/no-unvalidated-assertion
      const nj = nodes[j]!;
      // eslint-disable-next-line local/no-unvalidated-assertion
      const fj = forces[j]!;
      const dx = ni.x - nj.x;
      const dy = ni.y - nj.y;
      const d2 = dx * dx + dy * dy + 0.01;
      const f = REPULSION / d2;
      fi.x += f * dx;
      fi.y += f * dy;
      fj.x -= f * dx;
      fj.y -= f * dy;
    }
    // Gravity towards centre
    fi.x += (cx - ni.x) * GRAVITY;
    fi.y += (cy - ni.y) * GRAVITY;
  }

  // Spring attraction along edges
  for (let i = 0; i < N; i++) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const ni = nodes[i]!;
    // eslint-disable-next-line local/no-unvalidated-assertion
    const fi = forces[i]!;
    // eslint-disable-next-line local/no-unvalidated-assertion
    for (const j of adjacency[i]!) {
      if (j <= i) continue; // each edge once
      // eslint-disable-next-line local/no-unvalidated-assertion
      const nj = nodes[j]!;
      // eslint-disable-next-line local/no-unvalidated-assertion
      const fj = forces[j]!;
      const dx = nj.x - ni.x;
      const dy = nj.y - ni.y;
      const d = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const f = SPRING_K * (d - REST_LEN);
      fi.x += (f * dx) / d;
      fi.y += (f * dy) / d;
      fj.x -= (f * dx) / d;
      fj.y -= (f * dy) / d;
    }
  }

  // Integrate
  for (let i = 0; i < N; i++) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    const n = nodes[i]!;
    // eslint-disable-next-line local/no-unvalidated-assertion
    const f = forces[i]!;
    n.vx = (n.vx + f.x) * DAMPING;
    n.vy = (n.vy + f.y) * DAMPING;
    n.x += n.vx;
    n.y += n.vy;
  }
}

// Build undirected adjacency list for the spring forces.
function buildAdjacency(nodeCount: number, edges: Edge[], indexMap: Map<string, number>): Array<number[]> {
  const adj: Array<number[]> = Array.from({ length: nodeCount }, () => []);
  for (const e of edges) {
    const fi = indexMap.get(e.from);
    const ti = indexMap.get(e.to);
    if (fi === undefined || ti === undefined) continue;
    // eslint-disable-next-line local/no-unvalidated-assertion
    adj[fi]!.push(ti);
    // eslint-disable-next-line local/no-unvalidated-assertion
    adj[ti]!.push(fi);
  }
  return adj;
}

// ---------------------------------------------------------------------------

const NODE_R = 6;

export default function DepGraph() {
  const [data, setData] = useState<GraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);  // clicked node id
  const [hovered, setHovered] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const posRef = useRef<NodeState[]>([]);
  const rafRef = useRef<number>(0);
  const [tick_n, setTickN] = useState(0);

  // Pan/zoom state
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const dragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null);

  const W = 1400;
  const H = 900;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await ipc.dev.depGraph();
      if (!r.ok) throw new Error(r.error.message);
      if (!isGraphData(r.value)) throw new Error('Unexpected dependency graph shape');
      const result = r.value;
      setData(result);
      posRef.current = initPositions(result.nodes.length, W, H);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // Run simulation
  useEffect(() => {
    if (!data || loading) return;
    const indexMap = new Map(data.nodes.map((n, i) => [n, i]));
    const adj = buildAdjacency(data.nodes.length, data.edges, indexMap);
    let iter = 0;
    const MAX_ITER = 300;

    const step = () => {
      tick(posRef.current, adj, W, H);
      iter++;
      setTickN((n) => n + 1);
      if (iter < MAX_ITER) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [data, loading]);

  if (loading) return <div className="dg-status">Analysing imports…</div>;
  if (error) return <div className="dg-status dg-error">{error}</div>;
  if (!data) return null;

  const indexMap = new Map(data.nodes.map((n, i) => [n, i]));
  const pos = posRef.current;

  // Determine visible set when a node is focused.
  const neighborSet = focused
    ? new Set([
        focused,
        ...data.edges.filter((e) => e.from === focused || e.to === focused).flatMap((e) => [e.from, e.to]),
      ])
    : null;

  const visibleNode = (id: string) => neighborSet === null || neighborSet.has(id);
  const visibleEdge = (e: Edge) => neighborSet === null || (neighborSet.has(e.from) && neighborSet.has(e.to));

  // Counts for hovered node
  const outCount = hovered ? data.edges.filter((e) => e.from === hovered).length : 0;
  const inCount  = hovered ? data.edges.filter((e) => e.to   === hovered).length : 0;

  const violationCount = data.edges.filter((e) => e.violation).length;

  return (
    <div className="dg-root">
      <header className="dg-header">
        <span className="dg-title">Dependency Graph</span>
        <span className="dg-stats">
          {data.nodes.length} nodes · {data.edges.length} edges
          {violationCount > 0 && (
            <span className="dg-violations"> · {violationCount} violation{violationCount !== 1 ? 's' : ''}</span>
          )}
        </span>
        <button type="button" className="dg-btn" onClick={() => void load()}>
          Refresh
        </button>
        {focused && (
          <button type="button" className="dg-btn" onClick={() => setFocused(null)}>
            Show all
          </button>
        )}
        <div className="dg-legend" aria-label="Layer colours">
          {LAYER_LEGEND.map((l) => (
            <span key={l.label} className="dg-legend-item">
              <span className="dg-legend-dot" style={{ background: l.color }} aria-hidden="true" />
              {l.label}
            </span>
          ))}
        </div>
      </header>

      {hovered && (
        <div className="dg-tooltip" role="status" aria-live="polite">
          <strong>{hovered}</strong>
          <span className="dg-tooltip-stat">imports: {outCount}</span>
          <span className="dg-tooltip-stat">imported by: {inCount}</span>
        </div>
      )}

      <div
        className="dg-canvas"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          // Only drag on background
          if (e.target instanceof Element && e.target.closest('.dg-node')) return;
          dragRef.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y };
          e.preventDefault();
        }}
        onMouseMove={(e) => {
          if (!dragRef.current) return;
          setPan({
            x: dragRef.current.panX + e.clientX - dragRef.current.startX,
            y: dragRef.current.panY + e.clientY - dragRef.current.startY,
          });
        }}
        onMouseUp={() => { dragRef.current = null; }}
        onMouseLeave={() => { dragRef.current = null; }}
        onWheel={(e) => {
          e.preventDefault();
          setZoom((z) => Math.max(0.1, Math.min(3, z * (1 - e.deltaY * 0.001))));
        }}
      >
        <svg
          ref={svgRef}
          className="dg-svg"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          aria-label="Module dependency graph"
        >
          <g className="dg-edges">
            {data.edges.map((e, i) => {
              if (!visibleEdge(e)) return null;
              const fi = indexMap.get(e.from);
              const ti = indexMap.get(e.to);
              if (fi === undefined || ti === undefined) return null;
              const fp = pos[fi];
              const tp = pos[ti];
              if (!fp || !tp) return null;
              return (
                <line
                  key={i}
                  x1={fp.x} y1={fp.y}
                  x2={tp.x} y2={tp.y}
                  className={e.violation ? 'dg-edge-violation' : 'dg-edge'}
                  strokeWidth={e.violation ? 1.5 : 0.5}
                  markerEnd={e.violation ? 'url(#arrow-red)' : 'url(#arrow)'}
                />
              );
            })}
          </g>
          <g className="dg-nodes">
            {data.nodes.map((id, i) => {
              const p = pos[i];
              if (!p) return null;
              if (!visibleNode(id)) return null;
              const color = layerColor(id);
              const isFocused = id === focused;
              return (
                <g
                  key={id}
                  className="dg-node"
                  transform={`translate(${p.x},${p.y})`}
                  role="button"
                  aria-label={id}
                  aria-pressed={isFocused}
                  tabIndex={0}
                  onClick={() => setFocused(isFocused ? null : id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFocused(isFocused ? null : id); } }}
                  onMouseEnter={() => setHovered(id)}
                  onMouseLeave={() => setHovered(null)}
                >
                  <circle
                    r={NODE_R + (isFocused ? 2 : 0)}
                    style={{
                      fill: color,
                      stroke: isFocused ? 'var(--color-text-primary)' : 'none',
                    }}
                    opacity={neighborSet && !neighborSet.has(id) ? 0.2 : 0.85}
                    strokeWidth={isFocused ? 1.5 : 0}
                  />
                </g>
              );
            })}
          </g>
          <defs>
            <marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" style={{ fill: 'var(--color-border-strong)' }} />
            </marker>
            <marker id="arrow-red" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L0,6 L6,3 z" style={{ fill: 'var(--color-danger)' }} />
            </marker>
          </defs>
        </svg>
      </div>

      <div className="dg-hint" aria-hidden="true">
        Scroll to zoom · drag to pan · click a node to focus its neighbours
      </div>
    </div>
  );
}
