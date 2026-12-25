import fs from "node:fs";
import path from "node:path";

const DEFAULT_ESTIMATED_SIZE = 48 * 1024;

export function extractPackageNameFromPath(pkgPath) {
  if (!pkgPath) return "";
  const idx = pkgPath.lastIndexOf("node_modules/");
  if (idx === -1) return pkgPath;
  return pkgPath.slice(idx + "node_modules/".length);
}

export function stripPnpmPeerSuffix(rawVersion) {
  if (!rawVersion) return "0.0.0";
  let v = String(rawVersion).trim();
  const parenIdx = v.indexOf("(");
  if (parenIdx !== -1) v = v.slice(0, parenIdx);
  const underIdx = v.indexOf("_");
  if (underIdx !== -1) v = v.slice(0, underIdx);
  return v.trim();
}

export function splitNameVersion(spec) {
  let clean = String(spec).trim().replace(/^['"]|['"]$/g, "");
  if (clean.startsWith("/")) clean = clean.slice(1);
  const atIdx = clean.indexOf("@", 1);
  if (atIdx === -1) return { name: clean, version: "0.0.0" };
  const name = clean.slice(0, atIdx);
  const version = stripPnpmPeerSuffix(clean.slice(atIdx + 1));
  return { name, version };
}

function createNode(name, version, overrides = {}) {
  const id = `${name}@${version}`;
  return {
    id,
    name,
    version,
    resolved: null,
    integrity: null,
    license: null,
    deprecated: null,
    dev: false,
    optional: false,
    hasInstallScript: false,
    scripts: {},
    estimatedSize: DEFAULT_ESTIMATED_SIZE,
    sizeSource: "estimated",
    nativeBinaries: [],
    paths: [],
    dependencies: {},
    optionalDependencies: {},
    peerDependencies: {},
    ...overrides,
  };
}

function buildReverseEdges(edges, nodes) {
  const reverseEdges = new Map();
  for (const id of nodes.keys()) {
    reverseEdges.set(id, new Set());
  }
  for (const [from, targets] of edges.entries()) {
    for (const to of targets) {
      if (!reverseEdges.has(to)) reverseEdges.set(to, new Set());
      reverseEdges.get(to).add(from);
    }
  }
  return reverseEdges;
}

function addEdge(edges, from, to) {
  if (!from || !to || from === to) return;
  if (!edges.has(from)) edges.set(from, new Set());
  edges.get(from).add(to);
}

function readProjectPackageJson(dir) {
  const p = path.join(dir, "package.json");
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function estimatePackageSize(node) {
  if (node.sizeSource === "disk") return node.estimatedSize;
  const depCount = Object.keys(node.dependencies || {}).length;
  const base = node.name.startsWith("@") ? 64 * 1024 : 44 * 1024;
  return base + depCount * 8 * 1024;
}

export function parsePackageLock(content, options = {}) {
  const data = typeof content === "string" ? JSON.parse(content) : content;
  const lockfileVersion = data.lockfileVersion ?? 3;
  const packages = data.packages;

  if (!packages || typeof packages !== "object") {
    throw new Error(
      `Unsupported package-lock.json format (lockfileVersion=${lockfileVersion}): missing "packages" map (v2/v3 required).`
    );
  }

  const rootPkg = packages[""] || {};
  const projectName = rootPkg.name || data.name || options.projectName || "unknown-project";
  const projectVersion = rootPkg.version || data.version || "0.0.0";

  const nodes = new Map();
  const pathToId = new Map();

  for (const [pkgPath, entry] of Object.entries(packages)) {
    if (pkgPath === "" || !entry || typeof entry !== "object") continue;
    if (entry.link) continue;

    const name = entry.name || extractPackageNameFromPath(pkgPath);
    const version = entry.version || "0.0.0";
    if (!name) continue;

    const id = `${name}@${version}`;
    pathToId.set(pkgPath, id);

    const scripts = {};
    if (entry.scripts && typeof entry.scripts === "object") {
      for (const [k, v] of Object.entries(entry.scripts)) {
        scripts[k] = String(v);
      }
    }

    const existing = nodes.get(id);
    if (existing) {
      existing.paths.push(pkgPath);
      if (!existing.resolved && entry.resolved) existing.resolved = entry.resolved;
      if (!existing.integrity && entry.integrity) existing.integrity = entry.integrity;
      if (!existing.license && entry.license) existing.license = normalizeLicenseField(entry.license);
      if (!existing.deprecated && entry.deprecated) existing.deprecated = entry.deprecated;
      if (entry.hasInstallScript) existing.hasInstallScript = true;
      if (!entry.dev) existing.dev = false;
      Object.assign(existing.scripts, scripts);
    } else {
      const node = createNode(name, version, {
        resolved: entry.resolved || null,
        integrity: entry.integrity || null,
        license: normalizeLicenseField(entry.license),
        deprecated: entry.deprecated ?? null,
        dev: Boolean(entry.dev),
        optional: Boolean(entry.optional),
        hasInstallScript: Boolean(
          entry.hasInstallScript ||
            scripts.preinstall ||
            scripts.install ||
            scripts.postinstall
        ),
        scripts,
        paths: [pkgPath],
        dependencies: { ...(entry.dependencies || {}) },
        optionalDependencies: { ...(entry.optionalDependencies || {}) },
        peerDependencies: { ...(entry.peerDependencies || {}) },
      });
      node.estimatedSize = estimatePackageSize(node);
      nodes.set(id, node);
    }
  }

  function resolveFromPath(parentPath, depName) {
    let cur = parentPath;
    while (true) {
      const candidate = cur ? `${cur}/node_modules/${depName}` : `node_modules/${depName}`;
      if (pathToId.has(candidate)) return pathToId.get(candidate);
      if (!cur) break;
      const lastNm = cur.lastIndexOf("/node_modules/");
      if (lastNm !== -1) {
        cur = cur.slice(0, lastNm);
      } else {
        cur = "";
      }
    }
    for (const node of nodes.values()) {
      if (node.name === depName) return node.id;
    }
    return null;
  }

  const edges = new Map();
  for (const id of nodes.keys()) edges.set(id, new Set());

  for (const [pkgPath, entry] of Object.entries(packages)) {
    if (pkgPath === "" || !entry || entry.link) continue;
    const fromId = pathToId.get(pkgPath);
    if (!fromId) continue;

    const allDeps = {
      ...(entry.dependencies || {}),
      ...(entry.optionalDependencies || {}),
    };
    for (const depName of Object.keys(allDeps)) {
      const toId = resolveFromPath(pkgPath, depName);
      if (toId) addEdge(edges, fromId, toId);
    }
  }

  const rootsSet = new Set();
  const devRootsSet = new Set();

  const directDeps = {
    ...(rootPkg.dependencies || {}),
    ...(rootPkg.optionalDependencies || {}),
  };
  for (const depName of Object.keys(directDeps)) {
    const id = resolveFromPath("", depName);
    if (id) rootsSet.add(id);
  }

  const directDevDeps = rootPkg.devDependencies || {};
  for (const depName of Object.keys(directDevDeps)) {
    const id = resolveFromPath("", depName);
    if (id) {
      devRootsSet.add(id);
      rootsSet.add(id);
    }
  }

  const reverseEdges = buildReverseEdges(edges, nodes);
  if (rootsSet.size === 0) {
    for (const [id, parents] of reverseEdges.entries()) {
      if (parents.size === 0) rootsSet.add(id);
    }
  }

  return {
    lockfileType: "package-lock",
    lockfilePath: options.lockfilePath || "package-lock.json",
    lockfileVersion,
    projectName,
    projectVersion,
    roots: [...rootsSet],
    devRoots: [...devRootsSet],
    nodes,
    edges,
    reverseEdges,
    hasNodeModules: false,
  };
}

function unquoteYarn(str) {
  const s = str.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function parseYarnHeaderSelectors(headerLine) {
  const rawStr = headerLine.replace(/:\s*$/, "").trim();
  const selectors = [];
  let current = "";
  let inQuotes = false;
  let quoteChar = "";

  for (let i = 0; i < rawStr.length; i++) {
    const ch = rawStr[i];
    if (inQuotes) {
      if (ch === quoteChar) {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      inQuotes = true;
      quoteChar = ch;
    } else if (ch === ",") {
      if (current.trim()) selectors.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) selectors.push(current.trim());
  return selectors;
}

export function parseYarnLock(content, options = {}) {
  const lines = content.split(/\r?\n/);
  const selectorToId = new Map();
  const nodes = new Map();

  let current = null;
  let currentBlock = null;

  const flushStanza = () => {
    if (!current || !current.selectors.length || !current.version) return;
    const firstSel = current.selectors[0];
    const atIdx = firstSel.lastIndexOf("@");
    const name = atIdx > 0 ? firstSel.slice(0, atIdx) : firstSel;
    const id = `${name}@${current.version}`;

    for (const sel of current.selectors) {
      selectorToId.set(sel, id);
    }

    if (!nodes.has(id)) {
      const node = createNode(name, current.version, {
        resolved: current.resolved || null,
        integrity: current.integrity || null,
        dependencies: { ...current.dependencies },
        optionalDependencies: { ...current.optionalDependencies },
      });
      node.estimatedSize = estimatePackageSize(node);
      nodes.set(id, node);
    } else {
      const existing = nodes.get(id);
      Object.assign(existing.dependencies, current.dependencies);
      Object.assign(existing.optionalDependencies, current.optionalDependencies);
      if (!existing.resolved && current.resolved) existing.resolved = current.resolved;
      if (!existing.integrity && current.integrity) existing.integrity = current.integrity;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const indent = rawLine.length - rawLine.trimStart().length;

    if (indent === 0 && trimmed.endsWith(":")) {
      flushStanza();
      current = {
        selectors: parseYarnHeaderSelectors(trimmed),
        version: null,
        resolved: null,
        integrity: null,
        dependencies: {},
        optionalDependencies: {},
      };
      currentBlock = null;
      continue;
    }

    if (!current) continue;

    if (indent === 2) {
      if (trimmed === "dependencies:") {
        currentBlock = "dependencies";
        continue;
      }
      if (trimmed === "optionalDependencies:") {
        currentBlock = "optionalDependencies";
        continue;
      }
      currentBlock = null;

      const spaceIdx = trimmed.indexOf(" ");
      if (spaceIdx !== -1) {
        const key = trimmed.slice(0, spaceIdx);
        const val = unquoteYarn(trimmed.slice(spaceIdx + 1));
        if (key === "version") current.version = val;
        else if (key === "resolved") current.resolved = val;
        else if (key === "integrity") current.integrity = val;
      }
    } else if (indent >= 4 && currentBlock) {
      const m = trimmed.match(/^("([^"]+)"|([^\s]+))\s+(.+)$/);
      if (m) {
        const depName = m[2] || m[3];
        const depRange = unquoteYarn(m[4]);
        current[currentBlock][depName] = depRange;
      }
    }
  }
  flushStanza();

  const edges = new Map();
  for (const id of nodes.keys()) edges.set(id, new Set());

  function resolveSelector(depName, depRange) {
    const exact = selectorToId.get(`${depName}@${depRange}`);
    if (exact) return exact;
    for (const node of nodes.values()) {
      if (node.name === depName) return node.id;
    }
    return null;
  }

  for (const node of nodes.values()) {
    const allDeps = { ...node.dependencies, ...node.optionalDependencies };
    for (const [depName, depRange] of Object.entries(allDeps)) {
      const targetId = resolveSelector(depName, depRange);
      if (targetId) addEdge(edges, node.id, targetId);
    }
  }

  const reverseEdges = buildReverseEdges(edges, nodes);
  const pkgJson = options.packageJson || null;
  const rootsSet = new Set();
  const devRootsSet = new Set();

  if (pkgJson) {
    for (const [depName, depRange] of Object.entries({
      ...(pkgJson.dependencies || {}),
      ...(pkgJson.optionalDependencies || {}),
    })) {
      const id = resolveSelector(depName, depRange);
      if (id) rootsSet.add(id);
    }
    for (const [depName, depRange] of Object.entries(pkgJson.devDependencies || {})) {
      const id = resolveSelector(depName, depRange);
      if (id) {
        devRootsSet.add(id);
        rootsSet.add(id);
      }
    }
  }

  if (rootsSet.size === 0) {
    for (const [id, parents] of reverseEdges.entries()) {
      if (parents.size === 0) rootsSet.add(id);
    }
  }

  return {
    lockfileType: "yarn-lock",
    lockfilePath: options.lockfilePath || "yarn.lock",
    lockfileVersion: 1,
    projectName: pkgJson?.name || options.projectName || "unknown-project",
    projectVersion: pkgJson?.version || "0.0.0",
    roots: [...rootsSet],
    devRoots: [...devRootsSet],
    nodes,
    edges,
    reverseEdges,
    hasNodeModules: false,
  };
}

function unquoteYaml(str) {
  const s = str.trim();
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1);
  }
  return s;
}

function parseInlineYamlMap(rawStr) {
  const inner = rawStr.trim().replace(/^\{/, "").replace(/\}$/, "").trim();
  const out = {};
  if (!inner) return out;
  for (const part of inner.split(",")) {
    const colon = part.indexOf(":");
    if (colon === -1) continue;
    const k = unquoteYaml(part.slice(0, colon));
    const v = unquoteYaml(part.slice(colon + 1));
    out[k] = v;
  }
  return out;
}

function splitYamlKeyVal(trimmed) {
  let inQuote = false;
  let quoteChar = "";
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inQuote) {
      if (ch === quoteChar) inQuote = false;
    } else if (ch === "'" || ch === '"') {
      inQuote = true;
      quoteChar = ch;
    } else if (ch === ":" && (i === trimmed.length - 1 || trimmed[i + 1] === " ")) {
      const key = unquoteYaml(trimmed.slice(0, i));
      const val = trimmed.slice(i + 1).trim();
      return { key, val };
    }
  }
  return null;
}

export function parsePnpmLock(content, options = {}) {
  const lines = content.split(/\r?\n/);
  let lockfileVersion = "9.0";

  const rootDeps = {};
  const rootDevDeps = {};
  const packagesMeta = new Map();
  const snapshotsDeps = new Map();

  let topSection = null;
  let importerKey = null;
  let importerSub = null;
  let importerDepName = null;

  let pkgKey = null;
  let pkgSub = null;

  let snapKey = null;
  let snapSub = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = rawLine.length - rawLine.trimStart().length;

    if (indent === 0) {
      const kv = splitYamlKeyVal(trimmed);
      if (!kv) continue;
      if (kv.key === "lockfileVersion") {
        lockfileVersion = unquoteYaml(kv.val);
        topSection = null;
      } else {
        topSection = kv.key;
      }
      importerKey = null;
      importerSub = null;
      importerDepName = null;
      pkgKey = null;
      pkgSub = null;
      snapKey = null;
      snapSub = null;
      continue;
    }

    if (
      topSection === "dependencies" ||
      topSection === "devDependencies" ||
      topSection === "optionalDependencies"
    ) {
      const target = topSection === "devDependencies" ? rootDevDeps : rootDeps;
      const kv = splitYamlKeyVal(trimmed);
      if (!kv) continue;
      if (indent === 2) {
        importerDepName = kv.key;
        if (kv.val) {
          target[kv.key] = stripPnpmPeerSuffix(unquoteYaml(kv.val));
        }
      } else if (indent === 4 && importerDepName && kv.key === "version") {
        target[importerDepName] = stripPnpmPeerSuffix(unquoteYaml(kv.val));
      }
      continue;
    }

    if (topSection === "importers") {
      const kv = splitYamlKeyVal(trimmed);
      if (!kv) continue;
      if (indent === 2) {
        importerKey = kv.key;
        importerSub = null;
        importerDepName = null;
      } else if (indent === 4 && (importerKey === "." || !importerKey)) {
        importerSub = kv.key;
        importerDepName = null;
      } else if (
        indent === 6 &&
        (importerKey === "." || !importerKey) &&
        (importerSub === "dependencies" ||
          importerSub === "devDependencies" ||
          importerSub === "optionalDependencies")
      ) {
        importerDepName = kv.key;
        const target = importerSub === "devDependencies" ? rootDevDeps : rootDeps;
        if (kv.val) {
          target[kv.key] = stripPnpmPeerSuffix(unquoteYaml(kv.val));
        }
      } else if (
        indent === 8 &&
        importerDepName &&
        kv.key === "version" &&
        (importerKey === "." || !importerKey)
      ) {
        const target = importerSub === "devDependencies" ? rootDevDeps : rootDeps;
        target[importerDepName] = stripPnpmPeerSuffix(unquoteYaml(kv.val));
      }
      continue;
    }

    if (topSection === "packages") {
      const kv = splitYamlKeyVal(trimmed);
      if (!kv) continue;
      if (indent === 2) {
        pkgKey = kv.key;
        pkgSub = null;
        if (!packagesMeta.has(pkgKey)) {
          packagesMeta.set(pkgKey, {
            integrity: null,
            resolved: null,
            deprecated: null,
            license: null,
            dev: false,
            optional: false,
            hasInstallScript: false,
            dependencies: {},
            optionalDependencies: {},
          });
        }
      } else if (indent === 4 && pkgKey) {
        const meta = packagesMeta.get(pkgKey);
        if (kv.key === "resolution") {
          if (kv.val.startsWith("{")) {
            const m = parseInlineYamlMap(kv.val);
            if (m.integrity) meta.integrity = m.integrity;
            if (m.tarball) meta.resolved = m.tarball;
            pkgSub = null;
          } else {
            pkgSub = "resolution";
          }
        } else if (kv.key === "dependencies") {
          pkgSub = "dependencies";
        } else if (kv.key === "optionalDependencies") {
          pkgSub = "optionalDependencies";
        } else if (kv.key === "deprecated") {
          meta.deprecated = unquoteYaml(kv.val);
          pkgSub = null;
        } else if (kv.key === "license") {
          meta.license = unquoteYaml(kv.val);
          pkgSub = null;
        } else if (kv.key === "dev") {
          meta.dev = unquoteYaml(kv.val) === "true";
          pkgSub = null;
        } else if (kv.key === "optional") {
          meta.optional = unquoteYaml(kv.val) === "true";
          pkgSub = null;
        } else if (kv.key === "requiresBuild") {
          meta.hasInstallScript = unquoteYaml(kv.val) === "true";
          pkgSub = null;
        } else {
          pkgSub = null;
        }
      } else if (indent === 6 && pkgKey && pkgSub) {
        const meta = packagesMeta.get(pkgKey);
        if (pkgSub === "resolution") {
          if (kv.key === "integrity") meta.integrity = unquoteYaml(kv.val);
          if (kv.key === "tarball") meta.resolved = unquoteYaml(kv.val);
        } else if (pkgSub === "dependencies") {
          meta.dependencies[kv.key] = stripPnpmPeerSuffix(unquoteYaml(kv.val));
        } else if (pkgSub === "optionalDependencies") {
          meta.optionalDependencies[kv.key] = stripPnpmPeerSuffix(unquoteYaml(kv.val));
        }
      }
      continue;
    }

    if (topSection === "snapshots") {
      const kv = splitYamlKeyVal(trimmed);
      if (!kv) continue;
      if (indent === 2) {
        snapKey = kv.key;
        snapSub = null;
        if (!snapshotsDeps.has(snapKey)) {
          snapshotsDeps.set(snapKey, { dependencies: {}, optionalDependencies: {} });
        }
      } else if (indent === 4 && snapKey) {
        if (kv.key === "dependencies" || kv.key === "optionalDependencies") {
          snapSub = kv.key;
        } else {
          snapSub = null;
        }
      } else if (indent === 6 && snapKey && snapSub) {
        snapshotsDeps.get(snapKey)[snapSub][kv.key] = stripPnpmPeerSuffix(unquoteYaml(kv.val));
      }
    }
  }

  const nodes = new Map();
  for (const [rawKey, meta] of packagesMeta.entries()) {
    const { name, version } = splitNameVersion(rawKey);
    if (!name) continue;
    const id = `${name}@${version}`;
    if (!nodes.has(id)) {
      const node = createNode(name, version, {
        resolved: meta.resolved || `https://registry.npmjs.org/${name}/-/${name.split("/").pop()}-${version}.tgz`,
        integrity: meta.integrity || null,
        license: normalizeLicenseField(meta.license),
        deprecated: meta.deprecated || null,
        dev: meta.dev,
        optional: meta.optional,
        hasInstallScript: meta.hasInstallScript,
        dependencies: { ...meta.dependencies },
        optionalDependencies: { ...meta.optionalDependencies },
      });
      node.estimatedSize = estimatePackageSize(node);
      nodes.set(id, node);
    } else {
      const existing = nodes.get(id);
      Object.assign(existing.dependencies, meta.dependencies);
      Object.assign(existing.optionalDependencies, meta.optionalDependencies);
      if (!existing.integrity && meta.integrity) existing.integrity = meta.integrity;
      if (!existing.deprecated && meta.deprecated) existing.deprecated = meta.deprecated;
    }
  }

  for (const [rawKey, snap] of snapshotsDeps.entries()) {
    const { name, version } = splitNameVersion(rawKey);
    const id = `${name}@${version}`;
    if (!nodes.has(id)) {
      const node = createNode(name, version, {
        dependencies: { ...snap.dependencies },
        optionalDependencies: { ...snap.optionalDependencies },
      });
      node.estimatedSize = estimatePackageSize(node);
      nodes.set(id, node);
    } else {
      const existing = nodes.get(id);
      Object.assign(existing.dependencies, snap.dependencies);
      Object.assign(existing.optionalDependencies, snap.optionalDependencies);
    }
  }

  const edges = new Map();
  for (const id of nodes.keys()) edges.set(id, new Set());

  function resolvePnpmDep(depName, depVersion) {
    const exactId = `${depName}@${depVersion}`;
    if (nodes.has(exactId)) return exactId;
    for (const node of nodes.values()) {
      if (node.name === depName) return node.id;
    }
    return null;
  }

  for (const node of nodes.values()) {
    const allDeps = { ...node.dependencies, ...node.optionalDependencies };
    for (const [depName, depVersion] of Object.entries(allDeps)) {
      const targetId = resolvePnpmDep(depName, depVersion);
      if (targetId) addEdge(edges, node.id, targetId);
    }
  }

  const reverseEdges = buildReverseEdges(edges, nodes);
  const rootsSet = new Set();
  const devRootsSet = new Set();

  for (const [depName, depVersion] of Object.entries(rootDeps)) {
    const id = resolvePnpmDep(depName, depVersion);
    if (id) rootsSet.add(id);
  }
  for (const [depName, depVersion] of Object.entries(rootDevDeps)) {
    const id = resolvePnpmDep(depName, depVersion);
    if (id) {
      devRootsSet.add(id);
      rootsSet.add(id);
    }
  }

  if (rootsSet.size === 0) {
    for (const [id, parents] of reverseEdges.entries()) {
      if (parents.size === 0) rootsSet.add(id);
    }
  }

  const pkgJson = options.packageJson || null;
  return {
    lockfileType: "pnpm-lock",
    lockfilePath: options.lockfilePath || "pnpm-lock.yaml",
    lockfileVersion,
    projectName: pkgJson?.name || options.projectName || "unknown-project",
    projectVersion: pkgJson?.version || "0.0.0",
    roots: [...rootsSet],
    devRoots: [...devRootsSet],
    nodes,
    edges,
    reverseEdges,
    hasNodeModules: false,
  };
}

export function normalizeLicenseField(rawVal) {
  if (!rawVal) return null;
  if (typeof rawVal === "string") return rawVal.trim() || null;
  if (typeof rawVal === "object" && !Array.isArray(rawVal)) {
    return rawVal.type ? String(rawVal.type).trim() : null;
  }
  if (Array.isArray(rawVal)) {
    const parts = rawVal
      .map((item) => (typeof item === "string" ? item : item?.type))
      .filter(Boolean);
    return parts.length ? `(${parts.join(" OR ")})` : null;
  }
  return null;
}

function measurePackageDir(pkgDir, relPrefix = "") {
  let bytes = 0;
  const nativeBinaries = [];

  let entries;
  try {
    entries = fs.readdirSync(pkgDir, { withFileTypes: true });
  } catch {
    return { bytes: 0, nativeBinaries: [] };
  }

  for (const entry of entries) {
    if (entry.name === "node_modules") continue;
    const fullPath = path.join(pkgDir, entry.name);
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

    try {
      const stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        const sub = measurePackageDir(fullPath, relPath);
        bytes += sub.bytes;
        nativeBinaries.push(...sub.nativeBinaries);
      } else if (stat.isFile()) {
        bytes += stat.size;
        if (entry.name.endsWith(".node")) {
          nativeBinaries.push(relPath);
        }
      }
    } catch {
      // Ignore unreadable files
    }
  }
  return { bytes, nativeBinaries };
}

export function scanNodeModules(projectDir) {
  const nmRoot = path.join(projectDir, "node_modules");
  if (!fs.existsSync(nmRoot)) return [];

  const found = [];

  function walkNm(nmDir, relNm) {
    let entries;
    try {
      entries = fs.readdirSync(nmDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(nmDir, entry.name);
      try {
        const stat = fs.lstatSync(full);
        if (stat.isSymbolicLink() || !stat.isDirectory()) continue;
      } catch {
        continue;
      }

      if (entry.name.startsWith("@")) {
        let scopedEntries;
        try {
          scopedEntries = fs.readdirSync(full, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const sub of scopedEntries) {
          const pkgFull = path.join(full, sub.name);
          const pkgRel = `${relNm}/${entry.name}/${sub.name}`;
          inspectPkg(pkgFull, pkgRel);
        }
      } else {
        inspectPkg(full, `${relNm}/${entry.name}`);
      }
    }
  }

  function inspectPkg(pkgDir, relPath) {
    const pkgJsonPath = path.join(pkgDir, "package.json");
    if (fs.existsSync(pkgJsonPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
        const name = pkg.name || extractPackageNameFromPath(relPath);
        const version = pkg.version || "0.0.0";
        const { bytes, nativeBinaries } = measurePackageDir(pkgDir);
        const scripts = {};
        if (pkg.scripts && typeof pkg.scripts === "object") {
          for (const k of ["preinstall", "install", "postinstall", "prepare"]) {
            if (pkg.scripts[k]) scripts[k] = String(pkg.scripts[k]);
          }
        }
        found.push({
          id: `${name}@${version}`,
          name,
          version,
          relPath,
          license: normalizeLicenseField(pkg.license || pkg.licenses),
          deprecated: pkg.deprecated ?? null,
          scripts,
          hasInstallScript: Boolean(scripts.preinstall || scripts.install || scripts.postinstall),
          bytes,
          nativeBinaries,
          dependencies: pkg.dependencies || {},
          optionalDependencies: pkg.optionalDependencies || {},
        });
      } catch {
        // Skip malformed package.json
      }
    }

    const nestedNm = path.join(pkgDir, "node_modules");
    if (fs.existsSync(nestedNm)) {
      walkNm(nestedNm, `${relPath}/node_modules`);
    }
  }

  walkNm(nmRoot, "node_modules");
  return found;
}

export function enrichGraphWithNodeModules(graph, projectDir) {
  const scanned = scanNodeModules(projectDir);
  if (scanned.length === 0) return graph;

  graph.hasNodeModules = true;
  for (const item of scanned) {
    const node = graph.nodes.get(item.id);
    if (!node) continue;

    node.estimatedSize = item.bytes;
    node.sizeSource = "disk";
    if (item.license && !node.license) node.license = item.license;
    if (item.deprecated && !node.deprecated) node.deprecated = item.deprecated;
    if (item.hasInstallScript) node.hasInstallScript = true;
    Object.assign(node.scripts, item.scripts);
    if (item.nativeBinaries.length) {
      node.nativeBinaries = [...new Set([...node.nativeBinaries, ...item.nativeBinaries])];
    }
    if (!node.paths.includes(item.relPath)) {
      node.paths.push(item.relPath);
    }
  }
  return graph;
}

export function loadDependencyGraph(projectDir) {
  const absDir = path.resolve(projectDir || ".");
  const pkgJson = readProjectPackageJson(absDir);

  const pkgLockPath = path.join(absDir, "package-lock.json");
  const yarnLockPath = path.join(absDir, "yarn.lock");
  const pnpmLockPath = path.join(absDir, "pnpm-lock.yaml");

  let graph = null;

  if (fs.existsSync(pkgLockPath)) {
    const rawStr = fs.readFileSync(pkgLockPath, "utf8");
    graph = parsePackageLock(rawStr, {
      lockfilePath: pkgLockPath,
      projectName: pkgJson?.name,
    });
  } else if (fs.existsSync(yarnLockPath)) {
    const rawStr = fs.readFileSync(yarnLockPath, "utf8");
    graph = parseYarnLock(rawStr, {
      lockfilePath: yarnLockPath,
      packageJson: pkgJson,
    });
  } else if (fs.existsSync(pnpmLockPath)) {
    const rawStr = fs.readFileSync(pnpmLockPath, "utf8");
    graph = parsePnpmLock(rawStr, {
      lockfilePath: pnpmLockPath,
      packageJson: pkgJson,
    });
  } else {
    const scanned = scanNodeModules(absDir);
    if (scanned.length === 0) {
      throw new Error(
        `No lockfile (package-lock.json, yarn.lock, pnpm-lock.yaml) or node_modules/ found in ${absDir}`
      );
    }
    const nodes = new Map();
    const edges = new Map();
    for (const item of scanned) {
      if (!nodes.has(item.id)) {
        nodes.set(
          item.id,
          createNode(item.name, item.version, {
            license: item.license,
            deprecated: item.deprecated,
            hasInstallScript: item.hasInstallScript,
            scripts: item.scripts,
            estimatedSize: item.bytes,
            sizeSource: "disk",
            nativeBinaries: item.nativeBinaries,
            paths: [item.relPath],
            dependencies: item.dependencies,
            optionalDependencies: item.optionalDependencies,
          })
        );
        edges.set(item.id, new Set());
      } else {
        nodes.get(item.id).paths.push(item.relPath);
      }
    }
    for (const node of nodes.values()) {
      for (const depName of Object.keys({ ...node.dependencies, ...node.optionalDependencies })) {
        for (const candidate of nodes.values()) {
          if (candidate.name === depName) {
            addEdge(edges, node.id, candidate.id);
            break;
          }
        }
      }
    }
    const reverseEdges = buildReverseEdges(edges, nodes);
    const roots = [];
    for (const [id, parents] of reverseEdges.entries()) {
      if (parents.size === 0) roots.push(id);
    }
    return {
      lockfileType: "node-modules",
      lockfilePath: path.join(absDir, "node_modules"),
      lockfileVersion: "disk",
      projectName: pkgJson?.name || path.basename(absDir),
      projectVersion: pkgJson?.version || "0.0.0",
      roots,
      devRoots: [],
      nodes,
      edges,
      reverseEdges,
      hasNodeModules: true,
    };
  }

  return enrichGraphWithNodeModules(graph, absDir);
}
