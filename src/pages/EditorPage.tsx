import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type ReactFlowInstance,
} from "@xyflow/react";
import {
  AlertCircle,
  ArrowLeft,
  Code2,
  Database,
  FileJson,
  FolderOpen,
  Globe,
  LayoutGrid,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import { AgentChatPanel } from "../components/AgentChatPanel";
import { ClockWidget } from "../components/ClockWidget";
import { GuardrailEdge } from "../components/GuardrailEdge";
import { NodeChatModal } from "../components/NodeChatModal";
import { SocketNode } from "../components/SocketNode";
import { SourcePanel } from "../components/SourcePanel";
import { WorkspacePanel } from "../components/WorkspacePanel";
import {
  acknowledgeGraphControl,
  getGraphControlState,
} from "../lib/graphControl";
import { getGraphProcessingState } from "../lib/graphRun";
import {
  loadProjectRuntime,
  normalizeProjectSlug,
  saveProjectSource,
} from "../lib/runtimeDb";
import { useGraphStore } from "../store/useGraphStore";
import { useNodeChatStore } from "../store/useNodeChatStore";
import type { GraphLayoutSizes } from "../syntax/graphSyntax";
import type { GraphEdge, GraphNode } from "../types/graph";

const SIDEBAR_DEFAULT_WIDTH = 440;
const SIDEBAR_MIN_WIDTH = 340;
const SIDEBAR_MAX_WIDTH = 900;
const SIDEBAR_WIDTH_STORAGE_KEY = "editor-sidebar-width";

const nodeTypes = {
  socketNode: SocketNode,
};

const edgeTypes = {
  guardrailEdge: GuardrailEdge,
};

function humanizeProjectId(projectId: string): string {
  return projectId
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export default function EditorPage() {
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const {
    nodes,
    edges,
    graphTitle,
    projectId,
    source,
    loadSource,
    setProjectId,
    isRunning,
    runStatus,
    lastError,
    executionWaves,
    guardrailEdgeIds,
    onNodesChange,
    onEdgesChange,
    onConnect,
    isValidConnection,
    relayout,
    exportManifest,
    applyProcessingState,
    runGraph,
    pauseGraph,
    resumeGraph,
    stopGraph,
  } = useGraphStore();

  const [sidebarTab, setSidebarTab] = useState<"source" | "workspace">(
    "source"
  );
  const [showSidebar, setShowSidebar] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    if (typeof window === "undefined") return SIDEBAR_DEFAULT_WIDTH;
    const saved = Number(
      window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY)
    );
    return Number.isFinite(saved) && saved >= SIDEBAR_MIN_WIDTH
      ? Math.min(saved, SIDEBAR_MAX_WIDTH)
      : SIDEBAR_DEFAULT_WIDTH;
  });
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [showManifest, setShowManifest] = useState(false);
  const [projectTitle, setProjectTitle] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SIDEBAR_WIDTH_STORAGE_KEY,
        String(sidebarWidth)
      );
    } catch {
      // Ignore storage failures (private mode, quota).
    }
  }, [sidebarWidth]);

  const startSidebarResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    setSidebarResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const handleMove = (moveEvent: PointerEvent) => {
      const maxWidth = Math.max(
        SIDEBAR_MIN_WIDTH,
        Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth - 560)
      );
      const nextWidth = Math.min(
        maxWidth,
        Math.max(SIDEBAR_MIN_WIDTH, startWidth + moveEvent.clientX - startX)
      );
      setSidebarWidth(nextWidth);
    };
    const handleUp = () => {
      setSidebarResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  };

  // Bind the editor to the project id in the URL and load its saved manifest.
  useEffect(() => {
    const normalized = normalizeProjectSlug(routeProjectId);
    if (!routeProjectId || normalized !== routeProjectId) {
      navigate(`/editor/${normalized}`, { replace: true });
      return;
    }

    let active = true;
    setHydrated(false);
    setProjectTitle(null);
    setProjectId(normalized);
    void useNodeChatStore.getState().loadChats(normalized);

    loadProjectRuntime(normalized)
      .then((stored) => {
        if (!active) return;
        setProjectTitle(stored.title ?? null);
        if (stored.source !== undefined) {
          loadSource(stored.source);
        } else {
          useGraphStore.getState().resetSource();
        }
        setHydrated(true);
      })
      .catch(() => {
        if (!active) return;
        setProjectTitle(null);
        useGraphStore.getState().resetSource();
        setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, [routeProjectId, navigate, setProjectId, loadSource]);

  // Autosave the manifest to data/<project>/json/manifest.json.
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      saveProjectSource(projectId, source, graphTitle).catch((error) => {
        console.warn("Could not save project manifest:", error);
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [hydrated, projectId, source, graphTitle]);

  // Restore and follow durable backend graph processing state across refresh.
  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    let inFlight = false;
    const controller = new AbortController();

    const sync = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const state = await getGraphProcessingState(
          projectId,
          controller.signal
        );
        if (active) applyProcessingState(state);
      } catch {
        // Ignore transient polling failures; the next tick retries.
      } finally {
        inFlight = false;
      }
    };

    void sync();
    const timer = window.setInterval(() => void sync(), 500);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [hydrated, projectId, applyProcessingState]);

  // Poll for graph run/stop commands issued by the Manifest Agent tools.
  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    let inFlight = false;
    const controller = new AbortController();

    const tick = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const state = await getGraphControlState(projectId, controller.signal);
        if (!active || !state.command) return;
        const command = state.command;
        const store = useGraphStore.getState();

        if (command.action === "run") {
          if (store.isRunning) {
            await acknowledgeGraphControl(
              projectId,
              command.id,
              "done",
              "Graph is already running.",
              controller.signal
            );
          } else {
            void store.runGraph();
            await acknowledgeGraphControl(
              projectId,
              command.id,
              "done",
              "Graph run started.",
              controller.signal
            );
          }
        } else if (command.action === "run_node") {
          if (store.isRunning) {
            await acknowledgeGraphControl(
              projectId,
              command.id,
              "done",
              "Graph is already running.",
              controller.signal
            );
          } else if (!command.nodeId) {
            await acknowledgeGraphControl(
              projectId,
              command.id,
              "error",
              "No node id was provided.",
              controller.signal
            );
          } else {
            void store.runNode(command.nodeId);
            await acknowledgeGraphControl(
              projectId,
              command.id,
              "done",
              `Node "${command.nodeId}" run started.`,
              controller.signal
            );
          }
        } else {
          store.stopGraph();
          await acknowledgeGraphControl(
            projectId,
            command.id,
            "done",
            "Graph stop requested.",
            controller.signal
          );
        }
      } catch {
        // Ignore transient polling failures; the next tick retries.
      } finally {
        inFlight = false;
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 600);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [hydrated, projectId]);
  const [flow, setFlow] = useState<ReactFlowInstance<
    GraphNode,
    GraphEdge
  > | null>(null);

  const displayEdges = edges.map((edge) => {
    if (!edge.data?.guardrail) return edge;
    return {
      ...edge,
      type: "guardrailEdge",
      data: {
        ...edge.data,
        guardrailRunning: Boolean(guardrailEdgeIds[edge.id]),
      },
    };
  });

  /** Arrange nodes by dependency layer using measured sizes, then center. */
  const handleAutoLayout = () => {
    const sizes: GraphLayoutSizes = {};
    if (flow) {
      for (const node of flow.getNodes()) {
        const width = node.measured?.width ?? node.width;
        const height = node.measured?.height ?? node.height;
        if (
          typeof width === "number" &&
          width > 0 &&
          typeof height === "number" &&
          height > 0
        ) {
          sizes[node.id] = { width, height };
        }
      }
    }
    relayout(sizes);
    if (!flow) return;

    // Wait for the re-laid-out nodes to render, then center the measured
    // layout bounds at 100% zoom.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const laidOut = useGraphStore.getState().nodes;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const node of laidOut) {
          const size = sizes[node.id];
          const width = size?.width ?? 320;
          const height = size?.height ?? 320;
          minX = Math.min(minX, node.position.x);
          minY = Math.min(minY, node.position.y);
          maxX = Math.max(maxX, node.position.x + width);
          maxY = Math.max(maxY, node.position.y + height);
        }
        if (!Number.isFinite(minX) || !Number.isFinite(minY)) return;

        const bounds = {
          x: minX,
          y: minY,
          width: Math.max(0, maxX - minX),
          height: Math.max(0, maxY - minY),
        };
        const rect = canvas.getBoundingClientRect();
        flow.setViewport(
          {
            x: rect.width / 2 - (bounds.x + bounds.width / 2),
            y: rect.height / 2 - (bounds.y + bounds.height / 2),
            zoom: 1,
          },
          { duration: 250 }
        );
      });
    });
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-100">
      {/* Top Toolbar */}
      <header className="relative z-50 mx-3 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/90 px-4 py-2.5 shadow-lg shadow-slate-900/5 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link
            to="/projects"
            title="Back to projects"
            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Projects
          </Link>
          <div className="h-2.5 w-2.5 rounded-full bg-sky-500" />
          <h1 className="text-sm font-semibold text-slate-900">
            {projectTitle ?? humanizeProjectId(projectId)}
          </h1>
          <span className="hidden rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-500 sm:inline">
            text → graph
          </span>
          <span
            className="hidden max-w-[240px] items-center gap-1 truncate rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] text-emerald-700 lg:inline-flex"
            title={`JSON runtime database: data/${projectId}/json`}
          >
            <Database className="h-3 w-3 shrink-0" />
            <span className="truncate">data/{projectId}/json</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setSidebarTab("source");
              setShowSidebar(true);
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              showSidebar && sidebarTab === "source"
                ? "border-sky-200 bg-sky-50 text-sky-700"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Source
          </button>

          <button
            onClick={() => {
              setSidebarTab("workspace");
              setShowSidebar(true);
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              showSidebar && sidebarTab === "workspace"
                ? "border-teal-200 bg-teal-50 text-teal-700"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Workspace
          </button>

          <button
            onClick={handleAutoLayout}
            title="Arrange nodes by dependency and keep 100% zoom"
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Auto Layout
          </button>

          <button
            onClick={() => setShowManifest((value) => !value)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <FileJson className="h-3.5 w-3.5" />
            {showManifest ? "Hide Manifest" : "Inspect Manifest"}
          </button>

          <ClockWidget />

          {isRunning ? (
            <>
              <button
                onClick={pauseGraph}
                title="Pause the running graph"
                className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
              >
                <Pause className="h-3.5 w-3.5 fill-current" />
                Pause Graph
              </button>
              <button
                onClick={stopGraph}
                title="Stop the running graph and cancel its generation tasks"
                className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-rose-600/20 transition hover:bg-rose-500"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop Graph
              </button>
            </>
          ) : (
            <>
              {runStatus === "paused" && (
                <button
                  onClick={resumeGraph}
                  title="Resume from the paused node"
                  className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-sky-600/20 transition hover:bg-sky-500"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Resume
                </button>
              )}
              <button
                onClick={runGraph}
                title="Clear previous run state and start from the beginning"
                className={
                  runStatus === "paused"
                    ? "flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    : "flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-sky-600/20 transition hover:bg-sky-500"
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Start from Scratch
              </button>
            </>
          )}

          <a
            href={`${typeof window !== "undefined" ? window.location.protocol : "http:"}//${
              typeof window !== "undefined" ? window.location.hostname : "localhost"
            }:3000/data/${projectId}/workspace/`}
            target="_blank"
            rel="noopener noreferrer"
            title={`Open workspace directory listing on the web server (port 3000)`}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Globe className="h-3.5 w-3.5" />
            Web
          </a>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-3">
        {showSidebar && (
          <div
            className="flex h-full shrink-0 flex-col gap-2"
            style={{ width: sidebarWidth }}
          >
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={() => setSidebarTab("source")}
                className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium transition ${
                  sidebarTab === "source"
                    ? "bg-sky-50 text-sky-700"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Manifest Source
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab("workspace")}
                className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[11px] font-medium transition ${
                  sidebarTab === "workspace"
                    ? "bg-teal-50 text-teal-700"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Workspace
              </button>
              <button
                type="button"
                title="Close sidebar"
                onClick={() => setShowSidebar(false)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="min-h-0 flex-1">
              {sidebarTab === "workspace" ? (
                <WorkspacePanel
                  projectId={projectId}
                  onClose={() => setShowSidebar(false)}
                />
              ) : (
                <SourcePanel onClose={() => setShowSidebar(false)} />
              )}
            </div>

            <div className="h-[45%] min-h-[240px] shrink-0">
              <AgentChatPanel onClose={() => setShowSidebar(false)} />
            </div>
          </div>
        )}

        {showSidebar && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            title="Drag to resize sidebar (double-click to reset)"
            onPointerDown={startSidebarResize}
            onDoubleClick={() => setSidebarWidth(SIDEBAR_DEFAULT_WIDTH)}
            className="group -mx-2 flex w-3 shrink-0 cursor-col-resize touch-none items-center justify-center"
          >
            <div
              className={`h-full w-1 rounded-full transition-colors ${
                sidebarResizing
                  ? "bg-sky-400"
                  : "bg-transparent group-hover:bg-slate-200 hover:bg-sky-300"
              }`}
            />
          </div>
        )}

        {/* Canvas */}
        <div
          ref={canvasRef}
          className="relative min-w-[520px] flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          {lastError && (
            <div className="absolute top-3 left-3 z-10 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 shadow-md">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
              <span>{lastError}</span>
            </div>
          )}

          {executionWaves.length > 0 && (
            <div className="absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/90 px-3.5 py-2 text-xs shadow-md backdrop-blur">
              <span className="flex items-center gap-1 font-medium text-slate-500">
                <Layers className="h-3.5 w-3.5 text-sky-600" />
                Waves:
              </span>
              {executionWaves.map((wave, idx) => (
                <span
                  key={idx}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                >
                  W{idx}: [{wave.join(", ")}]
                </span>
              ))}
            </div>
          )}

          <ReactFlow
            nodes={nodes}
            edges={displayEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            onInit={setFlow}
            colorMode="light"
            onBeforeDelete={async ({ edges: deletableEdges }) => ({
              // Nodes are removed by editing the source; edges can be cut on
              // the canvas and their wire is removed from the text.
              nodes: [],
              edges: deletableEdges,
            })}
            defaultEdgeOptions={{
              style: { stroke: "#94a3b8", strokeWidth: 1.6 },
            }}
            connectionLineStyle={{ stroke: "#0284c7", strokeWidth: 2 }}
            defaultViewport={{ x: 24, y: 24, zoom: 1 }}
            minZoom={0.25}
            maxZoom={2}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1}
              color="#cbd5e1"
            />
            <Controls />
            <MiniMap
              nodeColor="#cbd5e1"
              nodeStrokeColor="#94a3b8"
              maskColor="rgba(241, 245, 249, 0.75)"
              className="!bg-white !border-slate-200"
            />
          </ReactFlow>
        </div>
      </main>

      <NodeChatModal />

      {/* Manifest JSON Drawer */}
      {showManifest && (
        <aside className="absolute top-16 right-3 bottom-3 z-20 flex w-96 flex-col rounded-xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Compiled Graph Manifest
            </span>
            <button
              onClick={() => setShowManifest(false)}
              className="text-xs text-slate-400 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          <pre className="flex-1 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-emerald-700">
            {JSON.stringify(exportManifest(), null, 2)}
          </pre>
        </aside>
      )}

    </div>
  );
}
