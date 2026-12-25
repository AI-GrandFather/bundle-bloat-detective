#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  auditProject,
  loadDependencyGraph,
  explainWhy,
  findDuplicates,
  auditLicenses,
  generateCycloneDxSbom,
  generateHtmlReport,
  exceedsThreshold,
} from "../src/index.mjs";

const VERSION = "1.0.0";

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function printHelp() {
  console.log(`bundle-bloat-detective v${VERSION}
Zero-dependency JS/TS/Node dependency graph, bloat, SPDX license, supply-chain & CycloneDX 1.5 SBOM CLI.

USAGE:
  bloat-detective audit [dir] [options]
  bloat-detective why <pkg> [dir] [--json]
  bloat-detective duplicates [dir] [--json]
  bloat-detective licenses [dir] [policy-options] [--json]
  bloat-detective sbom [dir] [--out sbom.cdx.json]

OPTIONS:
  --deny-copyleft            Fail if any strong or weak copyleft license is found
  --deny-unknown             Fail if any package has an unknown/missing license
  --allow-license <list>     Comma-separated SPDX allowlist (e.g. MIT,Apache-2.0,ISC)
  --deny-license <list>      Comma-separated SPDX denylist (e.g. GPL-3.0,AGPL-3.0)
  --fail-on <level>          Exit non-zero if findings >= low|medium|high|critical
  --json                     Emit machine-readable JSON output
  --html <file>              Write self-contained interactive HTML dashboard
  --out <file>               Output file path for sbom command
  -h, --help                 Show this help message
  -v, --version              Show version
`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {
    denyCopyleft: false,
    denyUnknown: false,
    allowLicense: [],
    denyLicense: [],
    failOn: null,
    json: false,
    html: null,
    out: null,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") flags.help = true;
    else if (arg === "-v" || arg === "--version") flags.version = true;
    else if (arg === "--deny-copyleft") flags.denyCopyleft = true;
    else if (arg === "--deny-unknown") flags.denyUnknown = true;
    else if (arg === "--json") flags.json = true;
    else if (arg === "--fail-on" && argv[i + 1]) flags.failOn = argv[++i];
    else if (arg === "--html" && argv[i + 1]) flags.html = argv[++i];
    else if (arg === "--out" && argv[i + 1]) flags.out = argv[++i];
    else if (arg === "--allow-license" && argv[i + 1]) {
      flags.allowLicense.push(...argv[++i].split(",").map((s) => s.trim()).filter(Boolean));
    } else if (arg === "--deny-license" && argv[i + 1]) {
      flags.denyLicense.push(...argv[++i].split(",").map((s) => s.trim()).filter(Boolean));
    } else if (!arg.startsWith("-")) {
      positionals.push(arg);
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return { positionals, flags };
}

function buildLicensePolicy(flags) {
  return {
    denyCopyleft: flags.denyCopyleft,
    denyUnknown: flags.denyUnknown,
    allow: flags.allowLicense,
    deny: flags.denyLicense,
  };
}

function run() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));

  if (flags.version) {
    console.log(VERSION);
    return;
  }
  if (flags.help || positionals.length === 0) {
    printHelp();
    return;
  }

  const command = positionals[0];

  if (command === "audit") {
    const dir = positionals[1] || ".";
    const policy = buildLicensePolicy(flags);
    const report = auditProject(dir, { licensePolicy: policy });

    if (flags.html) {
      const html = generateHtmlReport(report);
      const outPath = path.resolve(flags.html);
      fs.writeFileSync(outPath, html, "utf8");
      if (!flags.json) {
        console.log(`HTML dashboard written to ${outPath}`);
      }
    }

    if (flags.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`\n=== bundle-bloat-detective: ${report.meta.projectName}@${report.meta.projectVersion} ===`);
      console.log(`Lockfile:     ${report.meta.lockfileType} (v${report.meta.lockfileVersion})`);
      console.log(`Health Score: ${report.healthScore}/100`);
      console.log(`Packages:     ${report.bloat.totalPackages} total (${report.bloat.directDependencies} direct)`);
      console.log(
        `Duplicates:   ${report.bloat.duplicatePackageNames} package names (${report.bloat.duplicateExtraCopies} extra copies, ~${formatBytes(report.bloat.totalWastedBytes)} wasted)`
      );
      console.log(`Cycles:       ${report.bloat.circularDependencies.length} circular dependency group(s)`);
      console.log(
        `Licenses:     ${report.licenses.summary.permissive} permissive, ${report.licenses.summary["weak-copyleft"]} weak-copyleft, ${report.licenses.summary["strong-copyleft"]} strong-copyleft, ${report.licenses.summary.unknown} unknown`
      );
      console.log(
        `Supply-Chain: ${report.supplyChain.totalFindings} finding(s) (${report.supplyChain.counts.critical} critical, ${report.supplyChain.counts.high} high, ${report.supplyChain.counts.medium} medium, ${report.supplyChain.counts.low} low)`
      );

      if (report.supplyChain.findings.length > 0) {
        console.log("\nTop Supply-Chain Findings:");
        for (const f of report.supplyChain.findings.slice(0, 10)) {
          console.log(`  [${f.severity.toUpperCase()}] ${f.rule} — ${f.title}`);
          console.log(`    ${f.detail}`);
        }
      }

      if (report.licenses.violations.length > 0) {
        console.log("\nLicense Policy Violations:");
        for (const v of report.licenses.violations) {
          console.log(`  [${v.severity.toUpperCase()}] ${v.id} (${v.expression}): ${v.reasons.join("; ")}`);
        }
      }
    }

    const failedPolicy = !report.licenses.compliant;
    const failedSeverity = exceedsThreshold(report.supplyChain, report.licenses, flags.failOn);
    if (failedPolicy || failedSeverity) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === "why") {
    const pkgQuery = positionals[1];
    if (!pkgQuery) {
      throw new Error("Usage: bloat-detective why <pkg> [dir]");
    }
    const dir = positionals[2] || ".";
    const graph = loadDependencyGraph(dir);
    const matches = explainWhy(graph, pkgQuery);

    if (flags.json) {
      console.log(JSON.stringify({ query: pkgQuery, matches }, null, 2));
      return;
    }
    if (matches.length === 0) {
      console.log(`Package "${pkgQuery}" not found in ${graph.lockfilePath}`);
      process.exitCode = 1;
      return;
    }
    for (const m of matches) {
      console.log(`${m.id} (depth ${m.depth}, ${formatBytes(m.estimatedSize)} ${m.sizeSource})`);
      console.log(`  Shortest path: ${m.shortestPath.join(" -> ")}`);
      if (m.directParents.length > 0) {
        console.log(`  Direct parents: ${m.directParents.join(", ")}`);
      }
    }
    return;
  }

  if (command === "duplicates") {
    const dir = positionals[1] || ".";
    const graph = loadDependencyGraph(dir);
    const duplicates = findDuplicates(graph);

    if (flags.json) {
      console.log(JSON.stringify({ count: duplicates.length, duplicates }, null, 2));
      return;
    }
    if (duplicates.length === 0) {
      console.log("No duplicate package versions found.");
      return;
    }
    for (const d of duplicates) {
      console.log(`${d.name} (${d.count} versions, ~${formatBytes(d.wastedBytes)} wasted):`);
      for (const v of d.versions) {
        console.log(`  - ${v.id}  via  ${v.shortestPath.join(" -> ")}`);
      }
    }
    return;
  }

  if (command === "licenses") {
    const dir = positionals[1] || ".";
    const graph = loadDependencyGraph(dir);
    const result = auditLicenses(graph, buildLicensePolicy(flags));

    if (flags.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`License Summary (${result.totalPackages} packages):`);
      for (const d of result.distribution) {
        console.log(`  ${String(d.count).padStart(4)}  ${d.expression} [${d.category}]`);
      }
      if (result.violations.length > 0) {
        console.log(`\nViolations (${result.violations.length}):`);
        for (const v of result.violations) {
          console.log(`  - ${v.id} (${v.expression}): ${v.reasons.join("; ")}`);
        }
      }
    }
    if (!result.compliant) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === "sbom") {
    const dir = positionals[1] || ".";
    const graph = loadDependencyGraph(dir);
    const sbom = generateCycloneDxSbom(graph, { toolVersion: VERSION });
    const json = JSON.stringify(sbom, null, 2);

    if (flags.out) {
      const outPath = path.resolve(flags.out);
      fs.writeFileSync(outPath, json, "utf8");
      console.log(`CycloneDX 1.5 SBOM written to ${outPath} (${sbom.components.length} components)`);
    } else {
      console.log(json);
    }
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

try {
  run();
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exitCode = 2;
}
