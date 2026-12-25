import {
  loadDependencyGraph,
  parsePackageLock,
  parseYarnLock,
  parsePnpmLock,
  scanNodeModules,
  enrichGraphWithNodeModules,
} from "./lockfiles.mjs";
import {
  analyzeBloat,
  findDuplicates,
  findShortestPath,
  explainWhy,
  findHeaviestSubtrees,
  findCircularDependencies,
} from "./bloat.mjs";
import {
  auditLicenses,
  evaluateSpdxExpression,
  parseSpdxExpression,
  classifySingleLicense,
  LICENSE_CATEGORIES,
} from "./licenses.mjs";
import {
  scanSupplyChain,
  detectTyposquat,
  damerauLevenshtein,
  computeHealthScore,
  exceedsThreshold,
  TOP_NPM_PACKAGES,
} from "./supply-chain.mjs";
import { generateCycloneDxSbom, buildNpmPurl, parseSriIntegrity } from "./sbom.mjs";
import { generateHtmlReport } from "./report-html.mjs";

/**
 * Run a complete end-to-end audit on a project directory or pre-parsed graph.
 */
export function auditProject(dirOrGraph, options = {}) {
  const graph =
    typeof dirOrGraph === "string" ? loadDependencyGraph(dirOrGraph) : dirOrGraph;

  const bloat = analyzeBloat(graph);
  const licenses = auditLicenses(graph, options.licensePolicy || {});
  const supplyChain = scanSupplyChain(graph);
  const healthScore = computeHealthScore(bloat, licenses, supplyChain);

  const licById = new Map(licenses.packages.map((p) => [p.id, p]));
  const explorerNodes = [...graph.nodes.values()]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((node) => {
      const lic = licById.get(node.id);
      return {
        id: node.id,
        name: node.name,
        version: node.version,
        license: lic?.expression || "UNKNOWN",
        licenseCategory: lic?.category || "unknown",
        estimatedSize: node.estimatedSize,
        sizeSource: node.sizeSource,
        hasInstallScript: node.hasInstallScript,
        shortestPath: findShortestPath(graph, node.id),
      };
    });

  return {
    meta: {
      projectName: graph.projectName,
      projectVersion: graph.projectVersion,
      lockfileType: graph.lockfileType,
      lockfileVersion: graph.lockfileVersion,
      lockfilePath: graph.lockfilePath,
      hasNodeModules: graph.hasNodeModules,
      generatedAt: new Date().toISOString(),
    },
    healthScore,
    bloat,
    licenses,
    supplyChain,
    explorerNodes,
  };
}

export {
  loadDependencyGraph,
  parsePackageLock,
  parseYarnLock,
  parsePnpmLock,
  scanNodeModules,
  enrichGraphWithNodeModules,
  analyzeBloat,
  findDuplicates,
  findShortestPath,
  explainWhy,
  findHeaviestSubtrees,
  findCircularDependencies,
  auditLicenses,
  evaluateSpdxExpression,
  parseSpdxExpression,
  classifySingleLicense,
  LICENSE_CATEGORIES,
  scanSupplyChain,
  detectTyposquat,
  damerauLevenshtein,
  computeHealthScore,
  exceedsThreshold,
  TOP_NPM_PACKAGES,
  generateCycloneDxSbom,
  buildNpmPurl,
  parseSriIntegrity,
  generateHtmlReport,
};
