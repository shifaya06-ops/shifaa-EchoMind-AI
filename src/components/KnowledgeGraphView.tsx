import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  KnowledgeGraphEdge,
  KnowledgeGraphNode,
  KnowledgeGraphResponse,
} from '../types/echomind.ts';

interface PositionedNode extends KnowledgeGraphNode {
  x: number;
  y: number;
}

const NODE_COLORS: Record<KnowledgeGraphNode['nodeType'], string> = {
  root: '#8B5CF6',
  category: '#6366F1',
  memory: '#3B82F6',
  entity: '#10B981',
  task: '#F59E0B',
  preference: '#EC4899',
};

function layoutGraph(
  nodes: KnowledgeGraphNode[],
  edges: KnowledgeGraphEdge[]
): PositionedNode[] {
  const width = 960;
  const height = 620;
  const cx = width / 2;
  const cy = height / 2;

  const posMap = new Map<string, { x: number; y: number }>();

  const root = nodes.find((n) => n.nodeType === 'root');
  if (root) posMap.set(root.id, { x: cx, y: cy });

  const categories = nodes.filter((n) => n.nodeType === 'category');
  categories.forEach((cat, i) => {
    const angle = (i / Math.max(1, categories.length)) * Math.PI * 2 - Math.PI / 4;
    posMap.set(cat.id, {
      x: cx + Math.cos(angle) * 145,
      y: cy + Math.sin(angle) * 120,
    });
  });

  const outerNodes = nodes.filter(
    (n) => n.nodeType !== 'root' && n.nodeType !== 'category'
  );
  outerNodes.forEach((node, i) => {
    // Anchor near first connected parent if present
    const parentEdge = edges.find((e) => e.target === node.id);
    const parentPos = parentEdge ? posMap.get(parentEdge.source) : null;
    const baseAngle = parentPos
      ? Math.atan2(parentPos.y - cy, parentPos.x - cx)
      : (i / Math.max(1, outerNodes.length)) * Math.PI * 2;
    const jitter = ((i % 7) - 3) * 0.24;
    const radius =
      node.nodeType === 'entity'
        ? 285
        : node.nodeType === 'task'
        ? 255
        : 225;
    posMap.set(node.id, {
      x: cx + Math.cos(baseAngle + jitter) * radius,
      y: cy + Math.sin(baseAngle + jitter) * (radius * 0.82),
    });
  });

  // Gentle repulsion pass so labels remain readable
  const positioned: PositionedNode[] = nodes.map((n) => {
    const p = posMap.get(n.id) || { x: cx, y: cy };
    return { ...n, x: p.x, y: p.y };
  });

  for (let step = 0; step < 32; step++) {
    for (let i = 0; i < positioned.length; i++) {
      if (positioned[i].nodeType === 'root') continue;
      for (let j = i + 1; j < positioned.length; j++) {
        const dx = positioned[i].x - positioned[j].x;
        const dy = positioned[i].y - positioned[j].y;
        const distSq = dx * dx + dy * dy;
        const minDist = 68;
        if (distSq > 0.1 && distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const push = (minDist - dist) * 0.25;
          const ux = dx / dist;
          const uy = dy / dist;
          positioned[i].x = Math.min(width - 70, Math.max(70, positioned[i].x + ux * push));
          positioned[i].y = Math.min(height - 50, Math.max(50, positioned[i].y + uy * push));
          if (positioned[j].nodeType !== 'root') {
            positioned[j].x = Math.min(width - 70, Math.max(70, positioned[j].x - ux * push));
            positioned[j].y = Math.min(height - 50, Math.max(50, positioned[j].y - uy * push));
          }
        }
      }
    }
  }

  return positioned;
}

export function KnowledgeGraphView() {
  const [graph, setGraph] = useState<KnowledgeGraphResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const loadGraph = () => {
    setLoading(true);
    setError(null);
    apiRequest<KnowledgeGraphResponse>('/api/knowledge-graph')
      .then((d) => {
        setGraph(d);
        if (d.nodes.length && !selectedNodeId) {
          setSelectedNodeId(d.nodes[0].id);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadGraph();
  }, []);

  const positionedNodes = useMemo(() => {
    if (!graph) return [];
    return layoutGraph(graph.nodes, graph.edges);
  }, [graph]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    for (const n of positionedNodes) map.set(n.id, n);
    return map;
  }, [positionedNodes]);

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) || null : null;
  const connectedEdges = useMemo(() => {
    if (!graph || !selectedNodeId) return [];
    return graph.edges.filter(
      (e) => e.source === selectedNodeId || e.target === selectedNodeId
    );
  }, [graph, selectedNodeId]);

  return (
    <div className="h-full overflow-y-auto px-6 py-6 md:px-10">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-slate-100">
              Memory Knowledge Graph
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Interactive network connecting your memory tiers, extracted entities, preferences, and automated tasks.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              className="p-2 rounded-lg bg-[#101421] border border-slate-800 text-slate-300 hover:text-white"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono tabular-nums text-xs text-slate-400 w-12 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className="p-2 rounded-lg bg-[#101421] border border-slate-800 text-slate-300 hover:text-white"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={loadGraph}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#101421] border border-slate-800 text-xs font-medium text-slate-200 hover:border-indigo-500/40 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Graph Viewport */}
          <div className="lg:col-span-8 rounded-xl bg-[#0C0F1A] border border-slate-800/90 overflow-hidden min-h-[500px] flex flex-col">
            {loading ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Mapping knowledge graph...
              </div>
            ) : !graph || graph.nodes.length <= 5 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <p className="text-sm font-medium text-slate-300">
                  Your knowledge graph grows automatically as you converse.
                </p>
                <p className="mt-1.5 text-xs text-slate-500 max-w-md">
                  Share goals, projects, preferences, or deadlines in chat to populate entities, semantic links, and task nodes.
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-auto">
                <svg
                  viewBox="0 0 960 620"
                  className="w-full h-full min-h-[480px] select-none"
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: 'center center',
                  }}
                >
                  {/* Edges */}
                  {graph.edges.map((edge, idx) => {
                    const src = nodeMap.get(edge.source);
                    const tgt = nodeMap.get(edge.target);
                    if (!src || !tgt) return null;
                    const highlighted =
                      selectedNodeId === edge.source ||
                      selectedNodeId === edge.target;
                    return (
                      <line
                        key={`${edge.source}-${edge.target}-${idx}`}
                        x1={src.x}
                        y1={src.y}
                        x2={tgt.x}
                        y2={tgt.y}
                        stroke={highlighted ? '#818CF8' : '#26304B'}
                        strokeWidth={highlighted ? 1.8 : 1}
                        strokeOpacity={highlighted ? 0.9 : 0.65}
                      />
                    );
                  })}

                  {/* Nodes */}
                  {positionedNodes.map((node) => {
                    const color = NODE_COLORS[node.nodeType] || '#64748B';
                    const isSelected = selectedNodeId === node.id;
                    const radius =
                      node.nodeType === 'root'
                        ? 18
                        : node.nodeType === 'category'
                        ? 13
                        : 8;

                    return (
                      <g
                        key={node.id}
                        transform={`translate(${node.x}, ${node.y})`}
                        onClick={() => setSelectedNodeId(node.id)}
                        className="cursor-pointer"
                      >
                        {isSelected && (
                          <circle
                            r={radius + 6}
                            fill="none"
                            stroke={color}
                            strokeOpacity={0.55}
                            strokeWidth={2}
                          />
                        )}
                        <circle
                          r={radius}
                          fill={color}
                          fillOpacity={node.nodeType === 'root' ? 0.95 : 0.85}
                          stroke="#090B12"
                          strokeWidth={1.5}
                        />
                        <text
                          y={radius + 14}
                          textAnchor="middle"
                          fill={isSelected ? '#F8FAFC' : '#94A3B8'}
                          fontSize={node.nodeType === 'root' ? 12 : 10}
                          fontWeight={
                            node.nodeType === 'root' || isSelected ? 600 : 400
                          }
                        >
                          {node.label.length > 22
                            ? `${node.label.slice(0, 20)}...`
                            : node.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            {/* Legend */}
            <div className="px-4 py-2.5 border-t border-slate-800/80 bg-[#101421] flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
              {(
                [
                  ['root', 'User Hub'],
                  ['category', 'Memory Tier'],
                  ['memory', 'Memory'],
                  ['entity', 'Entity'],
                  ['task', 'Task / Goal'],
                  ['preference', 'Preference'],
                ] as Array<[KnowledgeGraphNode['nodeType'], string]>
              ).map(([type, label]) => (
                <span key={type} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: NODE_COLORS[type] }}
                  />
                  <span>{label}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Inspector Panel */}
          <div className="lg:col-span-4 rounded-xl bg-[#101421] border border-slate-800/90 p-5 flex flex-col justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Node Inspector
              </h3>
              {selectedNode ? (
                <div className="mt-4 space-y-4">
                  <div>
                    <p className="text-xs text-slate-500 capitalize">
                      {selectedNode.nodeType}
                      {selectedNode.category ? ` · ${selectedNode.category}` : ''}
                    </p>
                    <p className="mt-1 font-display text-base font-semibold text-slate-100">
                      {selectedNode.label}
                    </p>
                    {selectedNode.detail && (
                      <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                        {selectedNode.detail}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-800/80">
                    <p className="text-xs font-medium text-slate-400">
                      Connected Relationships ({connectedEdges.length})
                    </p>
                    <div className="mt-2 space-y-1.5 max-h-64 overflow-y-auto">
                      {connectedEdges.map((edge, idx) => {
                        const otherId =
                          edge.source === selectedNode.id
                            ? edge.target
                            : edge.source;
                        const other = nodeMap.get(otherId);
                        if (!other) return null;
                        return (
                          <button
                            key={idx}
                            onClick={() => setSelectedNodeId(other.id)}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#090B12] hover:bg-slate-800/70 border border-slate-800/80 text-xs flex items-center justify-between gap-2"
                          >
                            <span className="truncate text-slate-200">
                              {other.label}
                            </span>
                            <span className="text-[11px] text-indigo-300 shrink-0">
                              {edge.relation}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500">
                  Click any node in the graph to inspect its details and links.
                </p>
              )}
            </div>

            {graph && (
              <div className="mt-6 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                <span>{graph.nodes.length} nodes</span>
                <span>{graph.edges.length} links</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
