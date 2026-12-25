# bundle-bloat-detective

[![CI](https://github.com/AI-GrandFather/bundle-bloat-detective/actions/workflows/ci.yml/badge.svg)](https://github.com/AI-GrandFather/bundle-bloat-detective/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/dependencies-0-blue)](./package.json)
[![npm](https://img.shields.io/npm/v/bundle-bloat-detective)](https://www.npmjs.com/package/bundle-bloat-detective)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](./LICENSE)

Zero-dependency JS/TS/Node dependency graph analyzer, duplicate-package bloat detective, SPDX license policy auditor, supply-chain & typosquatting scanner, and **CycloneDX 1.5 SBOM** generator.

Runs on plain **Node.js 20+** with zero external npm packages, zero network calls, and zero SaaS keys.

---

![Terminal demo of bundle-bloat-detective](docs/demo.svg)

Run it without cloning or installing (Node.js 20 or newer):

```bash
npx bundle-bloat-detective audit
```

[What changed in the latest version](CHANGELOG.md)

## Why

Modern JavaScript lockfiles silently accumulate three classes of risk:

1. **Version bloat** — the same utility (`semver`, `debug`, `ms`, `chalk`) installed at 3–5 semver versions simultaneously, inflating bundles and cold starts.
2. **License drift** — a transitive dependency pulling in `GPL-3.0` or `AGPL-3.0` without anyone noticing until legal review.
3. **Supply-chain exposure** — typosquatted packages (`axois`, `cross_env`, `lodas`), `postinstall` hooks running `curl | sh`, missing SHA-512 integrity hashes, or non-HTTPS tarball URLs.

`bundle-bloat-detective` parses your lockfile locally in milliseconds, surfaces every issue, emits a standards-compliant **CycloneDX 1.5 JSON SBOM**, and generates an offline interactive HTML dashboard.

---

## Features

- **All 3 Major Lockfiles (Pure Node)**:
  - `package-lock.json` (lockfileVersion 2 & 3)
  - `yarn.lock` (v1 classic, including multi-selector headers & scoped packages)
  - `pnpm-lock.yaml` (v6 & v9, including `importers`, `snapshots`, and peer-dep suffixes)
  - Optional live `node_modules/` scanner for exact disk byte sizes, `package.json` scripts, licenses, and native `.node` binary detection
- **Duplicate-Version & Graph Topology Analyzer**:
  - Finds every package installed at multiple versions with estimated wasted size
  - Shortest dependency path from root via BFS (`why <pkg>`)
  - Heaviest direct subtrees (exclusive + transitive count & size)
  - Circular dependency detection using **Tarjan's Strongly Connected Components (SCC)**
- **SPDX License Compliance Auditor**:
  - Recursive-descent SPDX expression parser (`AND`, `OR`, `WITH`, parentheses)
  - Classifies `permissive`, `weak-copyleft`, `strong-copyleft`, `proprietary`, and `unknown`
  - Enforces `--deny-copyleft`, `--deny-unknown`, `--allow-license`, and `--deny-license` with CI exit codes
- **Supply-Chain Risk & Typosquatting Scanner**:
  - Flags `preinstall` / `install` / `postinstall` hooks and inspects commands for `curl`, `wget`, `| sh`, `eval`, `base64`, `child_process`, `bash -c`, etc.
  - Detects typosquats via **Damerau-Levenshtein distance (1–2)**, homoglyph normalization, and delimiter confusion against 220+ top npm packages
  - Flags deprecated packages, non-HTTPS/unusual registries, missing SHA-512 integrity hashes, and native `.node` binaries
- **CycloneDX 1.5 JSON SBOM**:
  - Valid `bomFormat: "CycloneDX"`, `specVersion: "1.5"` with `pkg:npm/...` PURLs, hex-encoded SHA-512 hashes, SPDX licenses, and full dependency graph
- **Self-Contained HTML Dashboard**:
  - Single-file offline report (zero CDNs) with inline SVG Health Score Gauge, Duplicate Bloat Bar Chart, License Breakdown Donut, filterable Findings Table, and Interactive Dependency Explorer

---

## Quick Start

```bash
# Run directly from a clone (Node 20+)
git clone https://github.com/AI-GrandFather/bundle-bloat-detective.git
cd bundle-bloat-detective

# Full audit with interactive HTML dashboard
node bin/bloat-detective.mjs audit /path/to/your-project --html report.html

# CI gate: fail on copyleft licenses or high/critical supply-chain risks
node bin/bloat-detective.mjs audit /path/to/your-project --deny-copyleft --fail-on high

# Explain shortest BFS path(s) to any package
node bin/bloat-detective.mjs why semver /path/to/your-project

# List duplicate package versions and wasted size
node bin/bloat-detective.mjs duplicates /path/to/your-project

# Audit SPDX licenses with custom policy
node bin/bloat-detective.mjs licenses /path/to/your-project --deny-copyleft

# Generate a CycloneDX 1.5 JSON SBOM
node bin/bloat-detective.mjs sbom /path/to/your-project --out sbom.cdx.json
```

---

## Programmatic API

```js
import {
  auditProject,
  loadDependencyGraph,
  generateCycloneDxSbom,
  generateHtmlReport,
} from "bundle-bloat-detective";

const report = auditProject("./my-app", {
  licensePolicy: { denyCopyleft: true },
});

console.log("Health Score:", report.healthScore);
console.log("Duplicates:", report.bloat.duplicatePackageNames);
console.log("Critical Risks:", report.supplyChain.counts.critical);

const graph = loadDependencyGraph("./my-app");
const sbom = generateCycloneDxSbom(graph);
```

---

## Architecture

```text
bin/
  bloat-detective.mjs    # Zero-dep CLI with CI exit codes
src/
  index.mjs              # Unified programmatic API
  lockfiles.mjs          # package-lock (v2/v3), yarn.lock (v1), pnpm-lock (v6/v9), node_modules scanner
  bloat.mjs              # Duplicate detector, BFS why(), heaviest subtrees, Tarjan SCC cycles
  licenses.mjs           # Recursive-descent SPDX expression parser & policy auditor
  supply-chain.mjs       # Lifecycle script inspector, Damerau-Levenshtein typosquatting, registry/integrity checks
  sbom.mjs               # CycloneDX 1.5 JSON SBOM generator (PURLs + SHA-512 hex)
  report-html.mjs        # Self-contained offline HTML + inline SVG dashboard
test/
  run.mjs                # End-to-end test suite with synthetic fixtures & inline JS syntax verification
```

---

## Testing

```bash
npm test
```

---

## License

MIT © 2026 [Mian Muhammad Athar](https://atharbuilds.com) ([@AI-GrandFather](https://github.com/AI-GrandFather))
