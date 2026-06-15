"use client";

import { memo, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  GitBranch,
  Layers3,
  LocateFixed,
  Network,
  Sparkles,
} from "lucide-react";

import type { GraphEdge, GraphNode } from "@/lib/langgraph/types";

type Props = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  focus: string;
  selectedNodeId?: string | null;
  tracePaths?: string[];
  onNodeSelect: (node: GraphNode) => void;
};

type GraphMode = "layers" | "topology";

type CodeNodeData = {
  graphNode: GraphNode;
  selected: boolean;
  neighbor: boolean;
  trace: boolean;
  showLabel: boolean;
};

type LaneNodeData = {
  label: string;
  color: string;
  count: number;
  traceCount: number;
  accentClass: string;
};

type TypeMeta = {
  label: string;
  color: string;
  bandClass: string;
  chipClass: string;
};

type TypeSummary = {
  type: string;
  label: string;
  color: string;
  count: number;
  traceCount: number;
  hidden: boolean;
  bandClass: string;
  chipClass: string;
};

const defaultTypeOrder = ["file", "function", "concept", "document", "config_key"];

const typeMeta: Record<string, TypeMeta> = {
  file: {
    label: "Files",
    color: "#0f766e",
    bandClass: "bg-emerald-50/80 border-emerald-200/80",
    chipClass: "border-emerald-200 bg-emerald-50 text-emerald-900",
  },
  function: {
    label: "Functions",
    color: "#2563eb",
    bandClass: "bg-blue-50/80 border-blue-200/80",
    chipClass: "border-blue-200 bg-blue-50 text-blue-900",
  },
  concept: {
    label: "Concepts",
    color: "#b45309",
    bandClass: "bg-amber-50/80 border-amber-200/80",
    chipClass: "border-amber-200 bg-amber-50 text-amber-900",
  },
  document: {
    label: "Documents",
    color: "#7c3aed",
    bandClass: "bg-violet-50/80 border-violet-200/80",
    chipClass: "border-violet-200 bg-violet-50 text-violet-900",
  },
  config_key: {
    label: "Config keys",
    color: "#be123c",
    bandClass: "bg-rose-50/80 border-rose-200/80",
    chipClass: "border-rose-200 bg-rose-50 text-rose-900",
  },
};

function normalizePath(path?: string): string | undefined {
  if (!path) return undefined;
  return path.replaceAll("\\", "/").replace(/^\/+/, "");
}

function metaForType(type: string): TypeMeta {
  return (
    typeMeta[type] ?? {
      label: type.replaceAll("_", " "),
      color: "#52525b",
      bandClass: "bg-zinc-100/80 border-zinc-200/80",
      chipClass: "border-zinc-200 bg-zinc-100 text-zinc-900",
    }
  );
}

function laneOrder(nodes: GraphNode[]): string[] {
  const seen = new Set(nodes.map((node) => node.type));
  return [
    ...defaultTypeOrder.filter((type) => seen.has(type)),
    ...[...seen].filter((type) => !defaultTypeOrder.includes(type)).sort(),
  ];
}

function sortWithinLane(
  items: GraphNode[],
  traceNodeIds: Set<string>,
  selectedNodeId?: string | null
): GraphNode[] {
  return [...items].sort((a, b) => {
    const aTrace = traceNodeIds.has(a.id) ? 1 : 0;
    const bTrace = traceNodeIds.has(b.id) ? 1 : 0;
    if (aTrace !== bTrace) return bTrace - aTrace;
    const aSelected = a.id === selectedNodeId ? 1 : 0;
    const bSelected = b.id === selectedNodeId ? 1 : 0;
    if (aSelected !== bSelected) return bSelected - aSelected;
    const aHighlight = a.highlight ? 1 : 0;
    const bHighlight = b.highlight ? 1 : 0;
    if (aHighlight !== bHighlight) return bHighlight - aHighlight;
    if (a.degree !== b.degree) return b.degree - a.degree;
    if (a.x !== b.x) return a.x - b.x;
    return a.name.localeCompare(b.name);
  });
}

const CodeNode = memo(function CodeNode({ data }: NodeProps<Node<CodeNodeData>>) {
  const node = data.graphNode;
  const color = metaForType(node.type).color;
  const size = data.selected
    ? 22
    : data.trace
      ? 18
      : data.neighbor
        ? 14
        : Math.min(13, 7 + Math.sqrt(node.degree + 1));

  return (
    <div className="relative flex size-9 items-center justify-center">
      <Handle className="opacity-0" position={Position.Top} type="target" />
      <div
        aria-label={`${node.name} ${node.type}`}
        className={[
          "rounded-full border-2 shadow-sm transition-all",
          data.selected
            ? "border-cyan-600 ring-4 ring-cyan-200"
            : data.trace
              ? "border-amber-500 ring-4 ring-amber-100"
              : data.neighbor
                ? "border-cyan-500"
                : "border-white",
        ].join(" ")}
        style={{
          backgroundColor: color,
          height: size,
          width: size,
        }}
        title={`${node.name}${node.path ? `\n${node.path}` : ""}`}
      />
      {data.showLabel ? (
        <div
          className={[
            "pointer-events-none absolute left-8 top-1/2 z-10 min-w-24 -translate-y-1/2 rounded-xl border px-2.5 py-2 text-[11px] shadow-sm backdrop-blur",
            data.trace ? "border-amber-200 bg-amber-50/95" : "border-zinc-200 bg-white/95",
          ].join(" ")}
        >
          {data.trace ? (
            <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-700">
              <Sparkles className="size-2.5" />
              Trace
            </div>
          ) : null}
          <div className="max-w-48 truncate font-semibold text-zinc-900">{node.name}</div>
          {(data.trace || data.selected) && node.path ? (
            <div className="mt-0.5 max-w-56 truncate text-[10px] text-zinc-600">{node.path}</div>
          ) : null}
        </div>
      ) : null}
      <Handle className="opacity-0" position={Position.Bottom} type="source" />
    </div>
  );
});

const LaneNode = memo(function LaneNode({ data }: NodeProps<Node<LaneNodeData>>) {
  return (
    <div className={`pointer-events-none relative h-full w-full rounded-[28px] border border-dashed ${data.accentClass}`}>
      <div className="absolute inset-0 rounded-[28px] bg-white/45" />
      <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full border border-white/70 bg-white/90 px-3 py-1.5 shadow-sm">
        <span className="size-2.5 rounded-full" style={{ background: data.color }} />
        <span className="text-xs font-semibold text-zinc-950">{data.label}</span>
        <span className="text-[11px] text-zinc-500">{data.count} nodes</span>
      </div>
      {data.traceCount ? (
        <div className="absolute right-4 top-4 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 shadow-sm">
          {data.traceCount} traced
        </div>
      ) : null}
    </div>
  );
});

const nodeTypes = { code: CodeNode, lane: LaneNode };

export function KnowledgeGraph({ nodes, edges, focus, selectedNodeId, tracePaths = [], onNodeSelect }: Props) {
  const [showLabels, setShowLabels] = useState(false);
  const [neighborhoodOnly, setNeighborhoodOnly] = useState(false);
  const [graphMode, setGraphMode] = useState<GraphMode>("layers");
  const [traceSpotlight, setTraceSpotlight] = useState(false);
  const [hiddenTypes, setHiddenTypes] = useState<Set<string>>(new Set());
  const [typePanelOpen, setTypePanelOpen] = useState(true);

  const normalizedTracePaths = useMemo(
    () =>
      [...new Set(tracePaths.map((path) => normalizePath(path)).filter((path): path is string => Boolean(path)))],
    [tracePaths]
  );
  const tracePathSet = useMemo(() => new Set(normalizedTracePaths), [normalizedTracePaths]);
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);

  const selectedNeighborIds = useMemo(() => {
    const ids = new Set<string>();
    if (!selectedNodeId) return ids;
    ids.add(selectedNodeId);
    for (const edge of edges) {
      if (edge.source === selectedNodeId) ids.add(edge.target);
      if (edge.target === selectedNodeId) ids.add(edge.source);
    }
    return ids;
  }, [edges, selectedNodeId]);

  const traceNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of nodes) {
      const path = normalizePath(node.path);
      if (path && tracePathSet.has(path)) ids.add(node.id);
    }
    return ids;
  }, [nodes, tracePathSet]);

  const traceContextIds = useMemo(() => {
    const ids = new Set<string>(traceNodeIds);
    if (!traceNodeIds.size) return ids;
    for (const edge of edges) {
      if (traceNodeIds.has(edge.source) || traceNodeIds.has(edge.target)) {
        ids.add(edge.source);
        ids.add(edge.target);
      }
    }
    return ids;
  }, [edges, traceNodeIds]);

  const typeSummaries = useMemo<TypeSummary[]>(() => {
    const counts = new Map<string, { count: number; traceCount: number }>();
    for (const node of nodes) {
      const current = counts.get(node.type) ?? { count: 0, traceCount: 0 };
      current.count += 1;
      if (traceNodeIds.has(node.id)) current.traceCount += 1;
      counts.set(node.type, current);
    }
    return laneOrder(nodes).map((type) => {
      const meta = metaForType(type);
      const summary = counts.get(type) ?? { count: 0, traceCount: 0 };
      return {
        type,
        label: meta.label,
        color: meta.color,
        count: summary.count,
        traceCount: summary.traceCount,
        hidden: hiddenTypes.has(type),
        bandClass: meta.bandClass,
        chipClass: meta.chipClass,
      };
    });
  }, [hiddenTypes, nodes, traceNodeIds]);

  const visibleNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of nodes) {
      if (hiddenTypes.has(node.type)) continue;
      if (neighborhoodOnly && selectedNodeId && !selectedNeighborIds.has(node.id)) continue;
      if (traceSpotlight && traceContextIds.size && !traceContextIds.has(node.id)) continue;
      ids.add(node.id);
    }
    return ids;
  }, [hiddenTypes, neighborhoodOnly, nodes, selectedNeighborIds, selectedNodeId, traceContextIds, traceSpotlight]);

  const visibleGraphNodes = useMemo(
    () => nodes.filter((node) => visibleNodeIds.has(node.id)),
    [nodes, visibleNodeIds]
  );
  const visibleTypeOrder = useMemo(() => laneOrder(visibleGraphNodes), [visibleGraphNodes]);

  const layeredLayout = useMemo(() => {
    if (graphMode !== "layers") return null;
    const groups = new Map<string, GraphNode[]>();
    for (const type of visibleTypeOrder) groups.set(type, []);
    for (const node of visibleGraphNodes) {
      const bucket = groups.get(node.type);
      if (bucket) bucket.push(node);
    }

    const maxLaneSize = Math.max(1, ...[...groups.values()].map((items) => items.length));
    const columns = Math.max(4, Math.min(14, Math.ceil(Math.sqrt(maxLaneSize * 1.9))));
    const columnGap = 128;
    const rowGap = 82;
    const lanePaddingLeft = 148;
    const lanePaddingTop = 74;
    const lanePaddingRight = 88;
    const laneGap = 42;
    const laneWidth = lanePaddingLeft + columns * columnGap + lanePaddingRight;

    const positionById = new Map<string, { x: number; y: number }>();
    const laneNodes: Node<LaneNodeData>[] = [];
    let nextY = 0;

    for (const type of visibleTypeOrder) {
      const items = sortWithinLane(groups.get(type) ?? [], traceNodeIds, selectedNodeId);
      const rows = Math.max(1, Math.ceil(items.length / columns));
      const laneHeight = Math.max(156, lanePaddingTop + rows * rowGap + 30);
      const meta = metaForType(type);
      const traceCount = items.filter((item) => traceNodeIds.has(item.id)).length;

      laneNodes.push({
        id: `lane:${type}`,
        type: "lane",
        position: { x: 0, y: nextY },
        zIndex: 0,
        data: {
          label: meta.label,
          color: meta.color,
          count: items.length,
          traceCount,
          accentClass: meta.bandClass,
        },
        draggable: false,
        selectable: false,
        focusable: false,
        style: {
          width: laneWidth,
          height: laneHeight,
          border: "none",
          background: "transparent",
        },
      });

      for (const [index, node] of items.entries()) {
        const row = Math.floor(index / columns);
        const column = index % columns;
        const offset = row % 2 === 0 ? 0 : 18;
        positionById.set(node.id, {
          x: lanePaddingLeft + column * columnGap + offset,
          y: nextY + lanePaddingTop + row * rowGap,
        });
      }

      nextY += laneHeight + laneGap;
    }

    return { laneNodes, positionById };
  }, [graphMode, selectedNodeId, traceNodeIds, visibleGraphNodes, visibleTypeOrder]);

  const highDegreeNodeIds = useMemo(
    () =>
      new Set(
        [...visibleGraphNodes]
          .sort((a, b) => b.degree - a.degree)
          .slice(0, 12)
          .map((node) => node.id)
      ),
    [visibleGraphNodes]
  );

  const traceSpotlightEntries = useMemo(() => {
    const byPath = new Map<string, GraphNode>();
    for (const node of nodes) {
      const path = normalizePath(node.path);
      if (!path || !tracePathSet.has(path)) continue;
      const current = byPath.get(path);
      if (!current || (current.type !== "file" && node.type === "file") || node.degree > current.degree) {
        byPath.set(path, node);
      }
    }
    return [...byPath.entries()].map(([path, node]) => ({
      path,
      label: path.split("/").at(-1) ?? path,
      node,
    }));
  }, [nodes, tracePathSet]);

  const flowNodes = useMemo<Node<CodeNodeData | LaneNodeData>[]>(() => {
    const baseNodes: Node<CodeNodeData>[] = visibleGraphNodes.map((node) => ({
      id: node.id,
      type: "code",
      position:
        graphMode === "layers"
          ? layeredLayout?.positionById.get(node.id) ?? { x: node.x, y: node.y }
          : { x: node.x, y: node.y },
      draggable: graphMode === "topology",
      zIndex: node.id === selectedNodeId ? 4 : traceNodeIds.has(node.id) ? 3 : 2,
      data: {
        graphNode: node,
        selected: node.id === selectedNodeId,
        neighbor: selectedNeighborIds.has(node.id),
        trace: traceNodeIds.has(node.id),
        showLabel:
          showLabels ||
          traceNodeIds.has(node.id) ||
          node.id === selectedNodeId ||
          (selectedNodeId
            ? selectedNeighborIds.has(node.id)
            : node.highlight || highDegreeNodeIds.has(node.id)),
      },
    }));

    if (graphMode !== "layers" || !layeredLayout) return baseNodes;
    return [...layeredLayout.laneNodes, ...baseNodes];
  }, [
    graphMode,
    highDegreeNodeIds,
    layeredLayout,
    selectedNeighborIds,
    selectedNodeId,
    showLabels,
    traceNodeIds,
    visibleGraphNodes,
  ]);

  const flowEdges = useMemo<Edge[]>(() => {
    return edges
      .filter(
        (edge) =>
          nodeById.has(edge.source) &&
          nodeById.has(edge.target) &&
          visibleNodeIds.has(edge.source) &&
          visibleNodeIds.has(edge.target)
      )
      .map((edge) => {
        const selectedEdge = Boolean(
          selectedNodeId && (edge.source === selectedNodeId || edge.target === selectedNodeId)
        );
        const traceEdge = traceContextIds.has(edge.source) && traceContextIds.has(edge.target);
        return {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          animated: selectedEdge || traceEdge,
          zIndex: 1,
          label: (selectedEdge || traceEdge) && visibleGraphNodes.length < 90 ? edge.type : undefined,
          type: "straight",
          style: {
            stroke: selectedEdge ? "#0891b2" : traceEdge ? "#d97706" : edge.highlight ? "#db2777" : "#94a3b8",
            strokeWidth: selectedEdge ? 2.5 : traceEdge ? 2 : edge.highlight ? 1.7 : 0.8,
            opacity: selectedEdge || traceEdge || edge.highlight ? 0.92 : 0.18,
          },
        };
      });
  }, [edges, nodeById, selectedNodeId, traceContextIds, visibleGraphNodes.length, visibleNodeIds]);

  function toggleType(type: string) {
    setHiddenTypes((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  return (
    <section className="flex min-h-[30rem] flex-1 flex-col border-y border-zinc-200 bg-zinc-50 lg:min-h-0 lg:border-x lg:border-y-0">
      <div className="flex h-14 items-center justify-between border-b border-zinc-200 bg-white px-4">
        <div className="flex items-center gap-2">
          <GitBranch className="size-4 text-zinc-600" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">Knowledge graph</h2>
            <p className="text-xs text-zinc-500">
              {visibleGraphNodes.length} visible of {nodes.length} nodes, {flowEdges.length} edges
            </p>
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-3 text-xs text-zinc-500">
          {traceSpotlightEntries.length ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-1 font-medium text-amber-900">
              <Sparkles className="size-3" />
              {traceSpotlightEntries.length} traced files
            </span>
          ) : null}
          <div className="flex min-w-0 items-center gap-2">
            <LocateFixed className="size-3.5 shrink-0" />
            <span className="max-w-56 truncate">{focus || "No focus"}</span>
          </div>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <ReactFlow
          colorMode="light"
          edges={flowEdges}
          fitView
          fitViewOptions={{ padding: 0.16 }}
          maxZoom={1.8}
          minZoom={0.2}
          nodeTypes={nodeTypes}
          nodes={flowNodes}
          nodesDraggable={graphMode === "topology"}
          nodesFocusable
          onNodeClick={(_, node) => {
            if (node.type !== "code") return;
            onNodeSelect((node.data as CodeNodeData).graphNode);
          }}
          onlyRenderVisibleElements
          proOptions={{ hideAttribution: false }}
          selectNodesOnDrag={false}
        >
          <Background color="#d4d4d8" gap={22} size={1} variant={BackgroundVariant.Dots} />
          <Controls position="bottom-left" />
          <Panel className="flex flex-wrap gap-2" position="top-left">
            <button
              className={[
                "flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium shadow-sm",
                graphMode === "layers"
                  ? "border-cyan-300 bg-cyan-50 text-cyan-900"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
              ].join(" ")}
              onClick={() => setGraphMode((current) => (current === "layers" ? "topology" : "layers"))}
              type="button"
            >
              <Layers3 className="size-3.5" />
              {graphMode === "layers" ? "Layered view" : "Topology view"}
            </button>
            <button
              className="flex h-8 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-700 shadow-sm hover:bg-zinc-50"
              onClick={() => setShowLabels((value) => !value)}
              type="button"
            >
              {showLabels ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              {showLabels ? "Hide labels" : "Show labels"}
            </button>
            <button
              className={[
                "flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium shadow-sm",
                neighborhoodOnly
                  ? "border-cyan-300 bg-cyan-50 text-cyan-800"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
              ].join(" ")}
              disabled={!selectedNodeId}
              onClick={() => setNeighborhoodOnly((value) => !value)}
              type="button"
            >
              <Network className="size-3.5" />
              Neighborhood
            </button>
            {traceSpotlightEntries.length ? (
              <button
                className={[
                  "flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium shadow-sm",
                  traceSpotlight
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
                ].join(" ")}
                onClick={() => setTraceSpotlight((value) => !value)}
                type="button"
              >
                <Sparkles className="size-3.5" />
                Trace spotlight
              </button>
            ) : null}
          </Panel>
          <Panel className="w-64" position="top-right">
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white/95 shadow-sm backdrop-blur">
              <button
                className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-semibold text-zinc-900"
                onClick={() => setTypePanelOpen((value) => !value)}
                type="button"
              >
                <span className="flex items-center gap-2">
                  <Layers3 className="size-3.5 text-zinc-500" />
                  Type layers
                </span>
                {typePanelOpen ? <ChevronDown className="size-4 text-zinc-500" /> : <ChevronRight className="size-4 text-zinc-500" />}
              </button>
              {typePanelOpen ? (
                <div className="border-t border-zinc-200 p-2">
                  {typeSummaries.map((summary) => (
                    <button
                      className={[
                        "mb-1 flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-left transition-colors",
                        summary.hidden ? "border-zinc-200 bg-zinc-50 text-zinc-500" : summary.chipClass,
                      ].join(" ")}
                      key={summary.type}
                      onClick={() => toggleType(summary.type)}
                      type="button"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: summary.color }} />
                        <span className="truncate text-xs font-semibold">{summary.label}</span>
                      </span>
                      <span className="flex items-center gap-2 text-[11px]">
                        {summary.traceCount ? (
                          <span className="rounded-full border border-amber-200 bg-white/80 px-1.5 py-0.5 text-amber-800">
                            {summary.traceCount} trace
                          </span>
                        ) : null}
                        <span>{summary.count}</span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </Panel>
          {traceSpotlightEntries.length ? (
            <Panel className="max-w-[24rem]" position="bottom-center">
              <div className="rounded-2xl border border-zinc-200 bg-white/95 p-2 shadow-sm backdrop-blur">
                <div className="mb-2 flex items-center gap-2 px-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
                  <Sparkles className="size-3 text-amber-600" />
                  Trace spotlight
                </div>
                <div className="flex flex-wrap gap-2">
                  {traceSpotlightEntries.slice(0, 6).map((entry) => (
                    <button
                      className="max-w-56 truncate rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:border-amber-300 hover:bg-amber-100"
                      key={entry.path}
                      onClick={() => onNodeSelect(entry.node)}
                      type="button"
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
              </div>
            </Panel>
          ) : null}
          <MiniMap
            className="!h-24 !w-36"
            maskColor="rgba(244,244,245,0.72)"
            nodeColor={(node) => {
              if (node.type === "lane") return "transparent";
              return metaForType((node.data as CodeNodeData).graphNode.type).color;
            }}
            nodeStrokeWidth={3}
            pannable
            position="bottom-right"
            zoomable
          />
        </ReactFlow>
        {!visibleGraphNodes.length ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-2xl border border-zinc-200 bg-white/95 px-4 py-3 text-sm text-zinc-600 shadow-sm">
              All visible layers are hidden. Re-enable a type or relax the spotlight filters.
            </div>
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-600">
        {typeSummaries.map((summary) => (
          <div
            className={[
              "flex min-w-0 items-center gap-2 rounded-full border px-2.5 py-1",
              summary.hidden ? "border-zinc-200 bg-zinc-50 text-zinc-400" : summary.chipClass,
            ].join(" ")}
            key={summary.type}
          >
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: summary.color }} />
            <span className="truncate">{summary.label}</span>
            <span className="text-[11px] opacity-80">{summary.count}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
