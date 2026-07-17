// Import sequencing (prompt-new.md §6.3, docs/mvp_source.md risk list: "multi-level BOMs fail import
// sequence"). Components and sub-assembly BOMs must import before the parent MBOMs that reference
// them. Real Bronze hierarchy data contains actual cycles (120 occurrences across 8 roots, per
// docs/serva_2bb_bronze_delta_analysis_guide.md) — a cyclic structure must never be silently dropped
// into an import queue, but the other thousands of unaffected parts shouldn't be blocked by it either.
// Kahn's algorithm topological sort naturally detects cycles: any node left with nonzero in-degree
// after the queue empties is part of one.
export interface BomEdge {
  parent: string;
  component: string;
}

export interface DetectedCycle {
  root: string;
  path: string[];
}

export interface SequencingResult {
  order: string[]; // components before the parents that depend on them
  cycles: DetectedCycle[];
  quarantined: Set<string>;
}

export function computeImportOrder(bomEdges: BomEdge[]): SequencingResult {
  const nodes = new Set<string>();
  const dependents = new Map<string, Set<string>>(); // component -> parents that depend on it
  const inDegree = new Map<string, number>();

  for (const { parent, component } of bomEdges) {
    nodes.add(parent);
    nodes.add(component);
    if (!dependents.has(component)) dependents.set(component, new Set());
    if (!dependents.get(component)!.has(parent)) {
      dependents.get(component)!.add(parent);
      inDegree.set(parent, (inDegree.get(parent) ?? 0) + 1);
    }
    if (!inDegree.has(component)) inDegree.set(component, inDegree.get(component) ?? 0);
  }

  const working = new Map(inDegree);
  const queue: string[] = [...nodes].filter((n) => (working.get(n) ?? 0) === 0);
  const order: string[] = [];

  while (queue.length > 0) {
    const n = queue.shift()!;
    order.push(n);
    for (const dependent of dependents.get(n) ?? []) {
      const next = (working.get(dependent) ?? 0) - 1;
      working.set(dependent, next);
      if (next === 0) queue.push(dependent);
    }
  }

  const blocked = [...nodes].filter((n) => (working.get(n) ?? 0) > 0);
  const cycles = findCycles(blocked, dependents);
  const quarantined = new Set(cycles.flatMap((c) => c.path));

  return { order, cycles, quarantined };
}

// DFS over the subgraph induced by the blocked nodes only — these are exactly the nodes stuck in
// circular dependencies once the acyclic portion has been fully resolved by Kahn's algorithm above.
function findCycles(blockedNodes: string[], dependents: Map<string, Set<string>>): DetectedCycle[] {
  const blockedSet = new Set(blockedNodes);
  const cycles: DetectedCycle[] = [];
  const visited = new Set<string>();

  for (const start of blockedNodes) {
    if (visited.has(start)) continue;
    const stack: string[] = [start];
    const stackSet = new Set(stack);
    const path: string[] = [start];

    const dfs = (node: string): boolean => {
      visited.add(node);
      for (const next of dependents.get(node) ?? []) {
        if (!blockedSet.has(next)) continue;
        if (stackSet.has(next)) {
          const cycleStart = path.indexOf(next);
          cycles.push({ root: next, path: path.slice(cycleStart) });
          return true;
        }
        if (!visited.has(next)) {
          path.push(next);
          stackSet.add(next);
          if (dfs(next)) return true;
          path.pop();
          stackSet.delete(next);
        }
      }
      return false;
    };

    dfs(start);
  }

  return cycles;
}
