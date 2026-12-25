export const LICENSE_CATEGORIES = {
  PERMISSIVE: "permissive",
  WEAK_COPYLEFT: "weak-copyleft",
  STRONG_COPYLEFT: "strong-copyleft",
  PROPRIETARY: "proprietary",
  UNKNOWN: "unknown",
};

const STRICTNESS_RANK = {
  [LICENSE_CATEGORIES.PERMISSIVE]: 0,
  [LICENSE_CATEGORIES.WEAK_COPYLEFT]: 1,
  [LICENSE_CATEGORIES.STRONG_COPYLEFT]: 2,
  [LICENSE_CATEGORIES.PROPRIETARY]: 3,
  [LICENSE_CATEGORIES.UNKNOWN]: 4,
};

const PERMISSIVE_SET = new Set([
  "MIT", "MIT-0", "ISC", "Apache-2.0", "Apache-1.1", "BSD-2-Clause", "BSD-3-Clause",
  "BSD-2-Clause-Patent", "BSD-1-Clause", "BSD-4-Clause", "0BSD", "Unlicense", "CC0-1.0",
  "WTFPL", "Zlib", "BlueOak-1.0.0", "Artistic-2.0", "Python-2.0", "BSL-1.0", "PostgreSQL",
  "CC-BY-4.0", "CC-BY-3.0", "JSON", "AFL-2.1", "AFL-3.0", "UPL-1.0", "NCSA", "HPND", "X11",
  "Public-Domain",
]);

const WEAK_COPYLEFT_SET = new Set([
  "LGPL-2.0", "LGPL-2.0-only", "LGPL-2.0-or-later",
  "LGPL-2.1", "LGPL-2.1-only", "LGPL-2.1-or-later",
  "LGPL-3.0", "LGPL-3.0-only", "LGPL-3.0-or-later",
  "MPL-2.0", "MPL-1.1", "EPL-1.0", "EPL-2.0",
  "CDDL-1.0", "CDDL-1.1", "CPL-1.0", "OFL-1.1", "CC-BY-SA-3.0",
]);

const STRONG_COPYLEFT_SET = new Set([
  "GPL-1.0", "GPL-1.0-only", "GPL-1.0-or-later",
  "GPL-2.0", "GPL-2.0-only", "GPL-2.0-or-later",
  "GPL-3.0", "GPL-3.0-only", "GPL-3.0-or-later",
  "AGPL-3.0", "AGPL-3.0-only", "AGPL-3.0-or-later",
  "AGPL-1.0", "SSPL-1.0", "EUPL-1.2", "CC-BY-SA-4.0", "OSL-3.0",
]);

const PROPRIETARY_SET = new Set(["UNLICENSED", "PROPRIETARY", "COMMERCIAL", "BUSL-1.1"]);

const CANONICAL_MAP = new Map();
for (const id of PERMISSIVE_SET) CANONICAL_MAP.set(id.toLowerCase(), { id, category: LICENSE_CATEGORIES.PERMISSIVE });
for (const id of WEAK_COPYLEFT_SET) CANONICAL_MAP.set(id.toLowerCase(), { id, category: LICENSE_CATEGORIES.WEAK_COPYLEFT });
for (const id of STRONG_COPYLEFT_SET) CANONICAL_MAP.set(id.toLowerCase(), { id, category: LICENSE_CATEGORIES.STRONG_COPYLEFT });
for (const id of PROPRIETARY_SET) CANONICAL_MAP.set(id.toLowerCase(), { id, category: LICENSE_CATEGORIES.PROPRIETARY });

CANONICAL_MAP.set("apache 2.0", { id: "Apache-2.0", category: LICENSE_CATEGORIES.PERMISSIVE });
CANONICAL_MAP.set("apache2", { id: "Apache-2.0", category: LICENSE_CATEGORIES.PERMISSIVE });
CANONICAL_MAP.set("bsd", { id: "BSD-3-Clause", category: LICENSE_CATEGORIES.PERMISSIVE });
CANONICAL_MAP.set("bsd-3", { id: "BSD-3-Clause", category: LICENSE_CATEGORIES.PERMISSIVE });
CANONICAL_MAP.set("bsd-2", { id: "BSD-2-Clause", category: LICENSE_CATEGORIES.PERMISSIVE });
CANONICAL_MAP.set("gplv3", { id: "GPL-3.0", category: LICENSE_CATEGORIES.STRONG_COPYLEFT });
CANONICAL_MAP.set("gplv2", { id: "GPL-2.0", category: LICENSE_CATEGORIES.STRONG_COPYLEFT });
CANONICAL_MAP.set("agplv3", { id: "AGPL-3.0", category: LICENSE_CATEGORIES.STRONG_COPYLEFT });
CANONICAL_MAP.set("lgplv2.1", { id: "LGPL-2.1", category: LICENSE_CATEGORIES.WEAK_COPYLEFT });
CANONICAL_MAP.set("lgplv3", { id: "LGPL-3.0", category: LICENSE_CATEGORIES.WEAK_COPYLEFT });

export function classifySingleLicense(rawId) {
  if (!rawId) return { id: "UNKNOWN", category: LICENSE_CATEGORIES.UNKNOWN };
  const clean = String(rawId).trim().replace(/\+$/, "");
  if (!clean || clean.toUpperCase() === "UNKNOWN") {
    return { id: "UNKNOWN", category: LICENSE_CATEGORIES.UNKNOWN };
  }
  if (/^SEE LICENSE IN\b/i.test(clean)) {
    return { id: clean, category: LICENSE_CATEGORIES.PROPRIETARY };
  }
  const hit = CANONICAL_MAP.get(clean.toLowerCase());
  if (hit) return hit;

  const upper = clean.toUpperCase();
  if (upper.startsWith("AGPL") || upper.startsWith("GPL") || upper.startsWith("SSPL")) {
    return { id: clean, category: LICENSE_CATEGORIES.STRONG_COPYLEFT };
  }
  if (upper.startsWith("LGPL") || upper.startsWith("MPL") || upper.startsWith("EPL")) {
    return { id: clean, category: LICENSE_CATEGORIES.WEAK_COPYLEFT };
  }
  if (upper.startsWith("MIT") || upper.startsWith("BSD") || upper.startsWith("APACHE")) {
    return { id: clean, category: LICENSE_CATEGORIES.PERMISSIVE };
  }
  return { id: clean, category: LICENSE_CATEGORIES.UNKNOWN };
}

function tokenizeSpdx(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ type: ch, value: ch });
      i++;
      continue;
    }
    let start = i;
    while (i < expr.length && !/[\s()]/.test(expr[i])) i++;
    const word = expr.slice(start, i);
    const upper = word.toUpperCase();
    if (upper === "AND" || upper === "OR" || upper === "WITH") {
      tokens.push({ type: upper, value: upper });
    } else {
      tokens.push({ type: "ID", value: word });
    }
  }
  return tokens;
}

export function parseSpdxExpression(rawExpr) {
  if (!rawExpr || typeof rawExpr !== "string" || !rawExpr.trim()) {
    return { type: "LICENSE", id: "UNKNOWN", exception: null };
  }
  const trimmed = rawExpr.trim();
  if (/^SEE LICENSE IN\b/i.test(trimmed)) {
    return { type: "LICENSE", id: trimmed, exception: null };
  }

  const tokens = tokenizeSpdx(trimmed);
  if (tokens.length === 0) {
    return { type: "LICENSE", id: "UNKNOWN", exception: null };
  }

  let pos = 0;

  function parseOr() {
    let left = parseAnd();
    while (pos < tokens.length && tokens[pos].type === "OR") {
      pos++;
      const right = parseAnd();
      left = { type: "OR", left, right };
    }
    return left;
  }

  function parseAnd() {
    let left = parseAtom();
    while (pos < tokens.length && tokens[pos].type === "AND") {
      pos++;
      const right = parseAtom();
      left = { type: "AND", left, right };
    }
    return left;
  }

  function parseAtom() {
    if (pos >= tokens.length) {
      return { type: "LICENSE", id: "UNKNOWN", exception: null };
    }
    if (tokens[pos].type === "(") {
      pos++;
      const inner = parseOr();
      if (pos < tokens.length && tokens[pos].type === ")") pos++;
      return inner;
    }
    if (tokens[pos].type === "ID") {
      const id = tokens[pos++].value;
      let exception = null;
      if (pos < tokens.length && tokens[pos].type === "WITH") {
        pos++;
        if (pos < tokens.length && tokens[pos].type === "ID") {
          exception = tokens[pos++].value;
        }
      }
      return { type: "LICENSE", id, exception };
    }
    pos++;
    return { type: "LICENSE", id: "UNKNOWN", exception: null };
  }

  return parseOr();
}

export function evaluateSpdxExpression(rawExpr) {
  const ast = parseSpdxExpression(rawExpr);
  const licenses = new Set();

  function evalNode(node) {
    if (node.type === "LICENSE") {
      const info = classifySingleLicense(node.id);
      licenses.add(info.id);
      return info.category;
    }
    if (node.type === "OR") {
      const l = evalNode(node.left);
      const r = evalNode(node.right);
      return STRICTNESS_RANK[l] <= STRICTNESS_RANK[r] ? l : r;
    }
    if (node.type === "AND") {
      const l = evalNode(node.left);
      const r = evalNode(node.right);
      return STRICTNESS_RANK[l] >= STRICTNESS_RANK[r] ? l : r;
    }
    return LICENSE_CATEGORIES.UNKNOWN;
  }

  const category = evalNode(ast);
  return {
    expression: rawExpr && String(rawExpr).trim() ? String(rawExpr).trim() : "UNKNOWN",
    category,
    licenses: [...licenses],
  };
}

export function auditLicenses(graph, policy = {}) {
  const allowSet = new Set((policy.allow || []).map((s) => s.toLowerCase()));
  const denySet = new Set((policy.deny || []).map((s) => s.toLowerCase()));
  const denyCopyleft = Boolean(policy.denyCopyleft);
  const denyStrongCopyleft = Boolean(policy.denyStrongCopyleft || denyCopyleft);
  const denyWeakCopyleft = Boolean(policy.denyCopyleft);
  const denyUnknown = Boolean(policy.denyUnknown);

  const summary = {
    [LICENSE_CATEGORIES.PERMISSIVE]: 0,
    [LICENSE_CATEGORIES.WEAK_COPYLEFT]: 0,
    [LICENSE_CATEGORIES.STRONG_COPYLEFT]: 0,
    [LICENSE_CATEGORIES.PROPRIETARY]: 0,
    [LICENSE_CATEGORIES.UNKNOWN]: 0,
  };

  const byExpression = new Map();
  const packages = [];
  const violations = [];

  for (const node of graph.nodes.values()) {
    const evalResult = evaluateSpdxExpression(node.license);
    summary[evalResult.category] = (summary[evalResult.category] || 0) + 1;
    byExpression.set(
      evalResult.expression,
      (byExpression.get(evalResult.expression) || 0) + 1
    );

    const reasons = [];

    for (const lic of evalResult.licenses) {
      if (denySet.has(lic.toLowerCase())) {
        reasons.push(`License "${lic}" is explicitly denied by policy`);
      }
    }

    if (allowSet.size > 0) {
      const anyAllowed = evalResult.licenses.some((lic) => allowSet.has(lic.toLowerCase()));
      if (!anyAllowed) {
        reasons.push(`License "${evalResult.expression}" is not in the allowlist`);
      }
    }

    if (denyStrongCopyleft && evalResult.category === LICENSE_CATEGORIES.STRONG_COPYLEFT) {
      reasons.push(`Strong-copyleft license "${evalResult.expression}" violates --deny-copyleft policy`);
    }
    if (denyWeakCopyleft && evalResult.category === LICENSE_CATEGORIES.WEAK_COPYLEFT) {
      reasons.push(`Weak-copyleft license "${evalResult.expression}" violates --deny-copyleft policy`);
    }
    if (denyUnknown && evalResult.category === LICENSE_CATEGORIES.UNKNOWN) {
      reasons.push("Unknown/missing license violates --deny-unknown policy");
    }

    const entry = {
      id: node.id,
      name: node.name,
      version: node.version,
      expression: evalResult.expression,
      category: evalResult.category,
      licenses: evalResult.licenses,
      compliant: reasons.length === 0,
      reasons,
    };
    packages.push(entry);

    if (reasons.length > 0) {
      violations.push({
        id: node.id,
        name: node.name,
        version: node.version,
        expression: evalResult.expression,
        category: evalResult.category,
        severity:
          evalResult.category === LICENSE_CATEGORIES.STRONG_COPYLEFT ? "high" : "medium",
        reasons,
      });
    }
  }

  const distribution = [...byExpression.entries()]
    .map(([expression, count]) => ({
      expression,
      count,
      category: evaluateSpdxExpression(expression).category,
    }))
    .sort((a, b) => b.count - a.count || a.expression.localeCompare(b.expression));

  return {
    totalPackages: graph.nodes.size,
    summary,
    distribution,
    packages,
    violations,
    compliant: violations.length === 0,
  };
}
