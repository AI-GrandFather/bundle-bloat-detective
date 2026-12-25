/**
 * Duplicate-Version & Bloat Analyzer:
 * - Duplicate package version detection with estimated wasted bytes
 * - Shortest dependency path from root via BFS (`why <pkg>`)
 * - Heaviest subtrees (exclusive + transitive count & size)
 * - Circular dependency detection via Tarjan's Strongly Connected Components (SCC) + cycle extraction
 */

/**
 * Find the shortest dependency path from any project root to a target node ID using BFS.
 * Returns an array of node IDs starting at a direct root and ending at targetId, or [] if unreachable.
 */
export function findShortestPath(graph, targetId) {
  if (!graph.nodes.has(targetId)) return [];
  if (graph.roots.includes(targetId)) return [targetId];

  const visited = new Set();
  const parent = new Map();
  const queue = [];

  for (const rootId of graph.roots) {
    if (graph.nodes.has(rootId) && !visited.has(rootId)) {
      visited.add(rootId);
      parent.set(rootId, null);
      queue.push(rootId);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    const children = graph.edges.get(current);
    if (!children) continue;

    for (const next of children) {
      if (visited.has(next)) continue;
      visited.add(next);
      parent.set(next, current);
      if (next === targetId) {
        // Reconstruct path
        const path = [];
        let cursor = targetId;
        while (cursor !== null) {
          path.push(cursor);
          cursor = parent.get(cursor) ?? null;
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }

  // Fallback if node is disconnected from declared roots
  return [targetId];
}

/**
 * Explain why a package (by name or exact "name@version") is in the dependency graph.
 * Returns all matching installed versions along with their shortest path from root and direct parents.
 */
export function explainWhy(graph, pkgQuery) {
  const matches = [];
  for (const node of graph.nodes.values()) {
    if (node.id === pkgQuery || node.name === pkgQuery) {
      const shortestPath = findShortestPath(graph, node.id);
      const directParents = [...(graph.reverseEdges.get(node.id) || [])].sort();
      matches.push({
        id: node.id,
        name: node.name,
        version: node.version,
        isDirectRoot: graph.roots.includes(node.id),
        depth: Math.max(0, shortestPath.length - 1),
        shortestPath,
        directParents,
        estimatedSize: node.estimatedSize,
        sizeSource: node.sizeSource,
      });
    }
  }
  matches.sort((a, b) => a.version.localeCompare(b.version));
  return matches;
}

/**
 * Detect every package installed at multiple semver versions simultaneously.
 * Computes duplicate count, wasted bytes (sum of all copies minus largest single copy),
 * and shortest BFS path from root for each version.
 */
export function findDuplicates(graph) {
  const byName = new Map();
  for (const node of graph.nodes.values()) {
    if (!byName.has(node.name)) byName.set(node.name, []);
    byName.get(node.name).push(node);
  }

  const duplicates = [];
  for (const [name, versions] of byName.entries()) {
    if (versions.length < 2) continue;

    const sorted = [...versions].sort((a, b) => a.version.localeCompare(b.version));
    const totalBytes = sorted.reduce((acc, n) => acc + n.estimatedSize, 0);
    const maxSingle = Math.max(...sorted.map((n) => n.estimatedSize));
    const wastedBytes = Math.max(0, totalBytes - maxSingle);

    duplicates.push({
      name,
      count: sorted.length,
      wastedBytes,
      totalBytes,
      versions: sorted.map((n) => ({
        id: n.id,
        version: n.version,
        estimatedSize: n.estimatedSize,
        sizeSource: n.sizeSource,
        shortestPath: findShortestPath(graph, n.id),
        directParents: [...(graph.reverseEdges.get(n.id) || [])].sort(),
      })),
    });
  }

  duplicates.sort((a, b) => b.wastedBytes - a.wastedBytes || b.count - a.count || a.name.localeCompare(b.name));
  return duplicates;
}

/**
 * Compute exclusive + transitive dependency count and byte size for each root (or all nodes).
 */
export function findHeaviestSubtrees(graph, limit = 15) {
  const candidates = graph.roots.length > 0 ? graph.roots : [...graph.nodes.keys()];
  const subtrees = [];

  for (const rootId of candidates) {
    const rootNode = graph.nodes.get(rootId);
    if (!rootNode) continue;

    const reachable = new Set();
    const stack = [rootId];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (reachable.has(cur)) continue;
      reachable.add(cur);
      const children = graph.edges.get(cur);
      if (!children) continue;
      for (const next of children) {
        if (!reachable.has(next)) stack.push(next);
      }
    }

    let transitiveBytes = 0;
    for (const id of reachable) {
      transitiveBytes += graph.nodes.get(id)?.estimatedSize || 0;
    }

    subtrees.push({
      id: rootNode.id,
      name: rootNode.name,
      version: rootNode.version,
      dev: graph.devRoots.includes(rootId),
      exclusiveBytes: rootNode.estimatedSize,
      transitiveBytes,
      transitiveCount: Math.max(0, reachable.size - 1),
      totalNodes: reachable.size,
    });
  }

  subtrees.sort((a, b) => b.transitiveBytes - a.transitiveBytes || b.transitiveCount - a.transitiveCount);
  return subtrees.slice(0, limit);
}

/**
 * Detect circular dependency cycles using Tarjan's Strongly Connected Components (SCC)
 * algorithm, then extract a concrete representative cycle path for each SCC of size >= 2.
 */
export function findCircularDependencies(graph) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const sccs = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    const neighbors = graph.edges.get(v) || [];
    for (const w of neighbors) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        component.push(w);
      } while (w !== v);

      if (component.length >= 2) {
        sccs.push(component.sort());
      }
    }
  }

  for (const id of graph.nodes.keys()) {
    if (!indices.has(id)) {
      strongConnect(id);
    }
  }

  // Extract a concrete minimal cycle within each SCC via BFS
  const cycles = sccs.map((scc) => {
    const sccSet = new Set(scc);
    const start = scc[0];
    const queue = [[start]];
    const visited = new Set();

    while (queue.length > 0) {
      const path = queue.shift();
      const last = path[path.length - 1];
      const neighbors = graph.edges.get(last) || [];
      for (const next of neighbors) {
        if (!sccSet.has(next)) continue;
        if (next === start && path.length >= 2) {
          return {
            members: scc,
            cycle: [...path, start],
            length: path.length,
          };
        }
        if (!visited.has(next)) {
          visited.add(next);
          queue.push([...path, next]);
        }
      }
    }
    return {
      members: scc,
      cycle: [...scc, scc[0]],
      length: scc.length,
    };
  });

  cycles.sort((a, b) => b.members.length - a.members.length || a.members[0].localeCompare(b.members[0]));
  return cycles;
}

/**
 * Run the full bloat & graph topology analysis.
 */
export function analyzeBloat(graph) {
  const duplicates = findDuplicates(graph);
  const heaviestSubtrees = findHeaviestSubtrees(graph, 15);
  const circularDependencies = findCircularDependencies(graph);

  let totalEstimatedBytes = 0;
  for (const node of graph.nodes.values()) {
    totalEstimatedBytes += node.estimatedSize;
  }
  const totalWastedBytes = duplicates.reduce((acc, d) => acc + d.wastedBytes, 0);
  const duplicateExtraCopies = duplicates.reduce((acc, d) => acc + (d.count - 1), 0);

  return {
    totalPackages: graph.nodes.size,
    directDependencies: graph.roots.length,
    totalEstimatedBytes,
    totalWastedBytes,
    duplicatePackageNames: duplicates.length,
    duplicateExtraCopies,
    duplicates,
    heaviestSubtrees,
    circularDependencies,
  };
}
