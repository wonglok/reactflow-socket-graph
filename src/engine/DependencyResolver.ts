import type { Connection } from "@xyflow/react";
import type {
  GraphEdge,
  GraphNode,
  ReactFlowGraphManifest,
} from "../types/graph";
import { SocketTypeSystem } from "./SocketTypeSystem";

export interface ResolvedWire {
  edgeId: string;
  sourceNodeId: string;
  sourceHandle: string;
  sourceKind: string;
  targetHandle: string;
  targetKind: string;
  isMulti: boolean;
  guardrail?: string;
}

export interface ExecutionPlan {
  waves: GraphNode[][];
  wiringByNode: Map<string, ResolvedWire[]>;
}

export class DependencyResolver {
  constructor(private typeSystem: SocketTypeSystem) {}

  /**
   * Drop-in validator for `<ReactFlow isValidConnection={...} />`
   */
  isValidConnection(
    connection: Connection | GraphEdge,
    nodes: GraphNode[],
    edges: GraphEdge[]
  ): boolean {
    const { source, sourceHandle, target, targetHandle } = connection;
    if (!source || !target || !sourceHandle || !targetHandle) return false;
    if (source === target) return false;

    const srcNode = nodes.find((n) => n.id === source);
    const dstNode = nodes.find((n) => n.id === target);
    if (!srcNode || !dstNode) return false;

    const srcSocket = srcNode.data.outputs.find((s) => s.id === sourceHandle);
    const dstSocket = dstNode.data.inputs.find((s) => s.id === targetHandle);
    if (!srcSocket || !dstSocket) return false;

    // 1. Socket kind compatibility
    if (!this.typeSystem.isCompatible(srcSocket.kind, dstSocket.kind)) {
      return false;
    }

    // 2. Cardinality check (single-wire vs multi-wire)
    if (!dstSocket.multi) {
      const alreadyConnected = edges.some(
        (e) => e.target === target && e.targetHandle === targetHandle
      );
      if (alreadyConnected) return false;
    }

    // 3. Cycle prevention via BFS from target -> source
    const visited = new Set<string>([target]);
    const queue = [target];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const edge of edges) {
        if (edge.source === current) {
          if (edge.target === source) return false;
          if (!visited.has(edge.target)) {
            visited.add(edge.target);
            queue.push(edge.target);
          }
        }
      }
    }

    return true;
  }

  resolve(manifest: ReactFlowGraphManifest): ExecutionPlan {
    const nodeMap = new Map<string, GraphNode>();
    const inDegree = new Map<string, number>();
    const adjacency = new Map<string, string[]>();
    const wiringByNode = new Map<string, ResolvedWire[]>();
    const incomingWireCount = new Map<string, number>();

    for (const node of manifest.nodes) {
      if (nodeMap.has(node.id)) {
        throw new Error(`Duplicate node ID: "${node.id}"`);
      }
      nodeMap.set(node.id, node);
      inDegree.set(node.id, 0);
      adjacency.set(node.id, []);
      wiringByNode.set(node.id, []);
    }

    for (const edge of manifest.edges) {
      const { source, sourceHandle, target, targetHandle } = edge;

      if (!sourceHandle || !targetHandle) {
        throw new Error(
          `Edge "${edge.id}" must specify both sourceHandle and targetHandle`
        );
      }

      const srcNode = nodeMap.get(source);
      const dstNode = nodeMap.get(target);
      if (!srcNode || !dstNode) {
        throw new Error(
          `Edge "${edge.id}" references missing node "${source}" or "${target}"`
        );
      }
      if (source === target) {
        throw new Error(`Edge "${edge.id}": self-loop on node "${source}"`);
      }

      const srcSocket = srcNode.data.outputs.find((s) => s.id === sourceHandle);
      const dstSocket = dstNode.data.inputs.find((s) => s.id === targetHandle);
      if (!srcSocket) {
        throw new Error(
          `Edge "${edge.id}": "${source}" has no output handle "${sourceHandle}"`
        );
      }
      if (!dstSocket) {
        throw new Error(
          `Edge "${edge.id}": "${target}" has no input handle "${targetHandle}"`
        );
      }

      const handleKey = `${target}:${targetHandle}`;
      const count = (incomingWireCount.get(handleKey) ?? 0) + 1;
      if (count > 1 && !dstSocket.multi) {
        throw new Error(
          `Edge "${edge.id}": input handle "${handleKey}" accepts only 1 wire`
        );
      }
      incomingWireCount.set(handleKey, count);

      if (!this.typeSystem.isCompatible(srcSocket.kind, dstSocket.kind)) {
        throw new Error(
          `Edge "${edge.id}": incompatible handles ("${srcSocket.kind}" -> "${dstSocket.kind}")`
        );
      }

      adjacency.get(source)!.push(target);
      inDegree.set(target, inDegree.get(target)! + 1);
      wiringByNode.get(target)!.push({
        edgeId: edge.id,
        sourceNodeId: source,
        sourceHandle,
        sourceKind: srcSocket.kind,
        targetHandle,
        targetKind: dstSocket.kind,
        isMulti: Boolean(dstSocket.multi),
        ...(edge.data?.guardrail ? { guardrail: edge.data.guardrail } : {}),
      });
    }

    for (const node of manifest.nodes) {
      for (const socket of node.data.inputs) {
        const count = incomingWireCount.get(`${node.id}:${socket.id}`) ?? 0;
        if (
          socket.required &&
          count === 0 &&
          socket.defaultValue === undefined
        ) {
          throw new Error(
            `Node "${node.id}": required input handle "${socket.id}" (${socket.kind}) is unconnected`
          );
        }
      }
    }

    // Levelized Kahn's algorithm
    const waves: GraphNode[][] = [];
    let frontier = Array.from(inDegree.entries())
      .filter(([, deg]) => deg === 0)
      .map(([id]) => id);

    let visited = 0;
    while (frontier.length > 0) {
      const wave = frontier.map((id) => nodeMap.get(id)!);
      waves.push(wave);
      visited += wave.length;

      const nextFrontier: string[] = [];
      for (const id of frontier) {
        for (const neighbor of adjacency.get(id)!) {
          const deg = inDegree.get(neighbor)! - 1;
          inDegree.set(neighbor, deg);
          if (deg === 0) nextFrontier.push(neighbor);
        }
      }
      frontier = nextFrontier;
    }

    if (visited !== manifest.nodes.length) {
      const cyclic = Array.from(inDegree.entries())
        .filter(([, deg]) => deg > 0)
        .map(([id]) => id);
      throw new Error(`Cycle detected involving nodes: ${cyclic.join(", ")}`);
    }

    return { waves, wiringByNode };
  }
}
