/**
 * Self-contained interactive HTML Supply-Chain & Bloat Dashboard.
 * Zero external CDNs — all CSS, inline SVG charts, and interactive JS are embedded.
 */

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj).replace(/</g, "\u003c").replace(/>/g, "\u003e");
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildHealthGaugeSvg(score) {
  const clamped = Math.max(0, Math.min(100, score));
  const color = clamped >= 80 ? "#22c55e" : clamped >= 55 ? "#f59e0b" : "#ef4444";
  const r = 68;
  const cx = 90;
  const cy = 88;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - clamped / 100);

  return `<svg viewBox="0 0 180 112" class="gauge-svg" role="img" aria-label="Health Score ${clamped} out of 100">
    <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="#1e293b" stroke-width="14" stroke-linecap="round" />
    <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round"
      stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" />
    <text x="${cx}" y="${cy - 12}" text-anchor="middle" fill="#f8fafc" font-size="32" font-weight="700">${clamped}</text>
    <text x="${cx}" y="${cy + 10}" text-anchor="middle" fill="#94a3b8" font-size="11" letter-spacing="1">HEALTH SCORE</text>
  </svg>`;
}

function buildDuplicateBarChartSvg(duplicates) {
  const top = duplicates.slice(0, 8);
  if (top.length === 0) {
    return `<svg viewBox="0 0 520 120" class="chart-svg" role="img" aria-label="No duplicate packages found">
      <text x="260" y="65" text-anchor="middle" fill="#22c55e" font-size="14" font-weight="600">No duplicate package versions detected</text>
    </svg>`;
  }

  const maxWasted = Math.max(...top.map((d) => d.wastedBytes), 1);
  const rowH = 30;
  const padTop = 14;
  const height = padTop + top.length * rowH + 10;
  const labelW = 145;
  const barMaxW = 260;

  const rows = top
    .map((d, idx) => {
      const y = padTop + idx * rowH;
      const w = Math.max(8, Math.round((d.wastedBytes / maxWasted) * barMaxW));
      const label = d.name.length > 20 ? d.name.slice(0, 19) + "…" : d.name;
      return `<g>
        <text x="${labelW - 8}" y="${y + 15}" text-anchor="end" fill="#cbd5e1" font-size="12" font-family="monospace">${escapeHtml(label)}</text>
        <rect x="${labelW}" y="${y + 3}" width="${barMaxW}" height="16" rx="4" fill="#1e293b" />
        <rect x="${labelW}" y="${y + 3}" width="${w}" height="16" rx="4" fill="#f59e0b" />
        <text x="${labelW + barMaxW + 10}" y="${y + 15}" fill="#94a3b8" font-size="11">${d.count}x · ${escapeHtml(formatBytes(d.wastedBytes))}</text>
      </g>`;
    })
    .join("");

  return `<svg viewBox="0 0 520 ${height}" class="chart-svg" role="img" aria-label="Duplicate Package Bloat Chart">${rows}</svg>`;
}

function buildLicenseDonutSvg(summary) {
  const palette = [
    { key: "permissive", label: "Permissive", color: "#22c55e" },
    { key: "weak-copyleft", label: "Weak Copyleft", color: "#f59e0b" },
    { key: "strong-copyleft", label: "Strong Copyleft", color: "#ef4444" },
    { key: "proprietary", label: "Proprietary", color: "#a855f7" },
    { key: "unknown", label: "Unknown", color: "#64748b" },
  ];

  const total = palette.reduce((acc, p) => acc + (summary[p.key] || 0), 0) || 1;
  const r = 54;
  const cx = 74;
  const cy = 74;
  const circ = 2 * Math.PI * r;

  let offset = 0;
  const arcs = palette
    .filter((p) => (summary[p.key] || 0) > 0)
    .map((p) => {
      const count = summary[p.key] || 0;
      const len = (count / total) * circ;
      const arc = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${p.color}" stroke-width="20"
        stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += len;
      return arc;
    })
    .join("");

  const legend = palette
    .map((p, idx) => {
      const count = summary[p.key] || 0;
      const y = 26 + idx * 24;
      return `<g>
        <rect x="166" y="${y - 9}" width="10" height="10" rx="2" fill="${p.color}" />
        <text x="184" y="${y}" fill="#cbd5e1" font-size="12">${p.label}</text>
        <text x="310" y="${y}" text-anchor="end" fill="#f8fafc" font-size="12" font-weight="600">${count}</text>
      </g>`;
    })
    .join("");

  return `<svg viewBox="0 0 330 148" class="chart-svg" role="img" aria-label="License Breakdown Donut">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1e293b" stroke-width="20" />
    ${arcs}
    <text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#f8fafc" font-size="18" font-weight="700">${total}</text>
    ${legend}
  </svg>`;
}

/**
 * Render the complete standalone HTML dashboard for an audit report.
 */
export function generateHtmlReport(report) {
  const { meta, healthScore, bloat, licenses, supplyChain, explorerNodes } = report;

  const gaugeSvg = buildHealthGaugeSvg(healthScore);
  const dupBarSvg = buildDuplicateBarChartSvg(bloat.duplicates);
  const licDonutSvg = buildLicenseDonutSvg(licenses.summary);

  const clientData = {
    findings: supplyChain.findings,
    licenseViolations: licenses.violations,
    duplicates: bloat.duplicates,
    cycles: bloat.circularDependencies,
    nodes: explorerNodes || [],
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>bundle-bloat-detective — ${escapeHtml(meta.projectName)}</title>
<style>
  :root {
    --bg: #0b1120;
    --card: #111827;
    --border: #1f2937;
    --text: #f1f5f9;
    --muted: #94a3b8;
    --accent: #38bdf8;
    --critical: #ef4444;
    --high: #f97316;
    --medium: #f59e0b;
    --low: #38bdf8;
    --ok: #22c55e;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.5;
  }
  .container { max-width: 1200px; margin: 0 auto; padding: 28px 20px 60px; }
  header {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
    gap: 16px; border-bottom: 1px solid var(--border); padding-bottom: 18px; margin-bottom: 24px;
  }
  h1 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.02em; }
  .subtitle { color: var(--muted); font-size: 13px; margin-top: 4px; }
  .kpi-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 14px; margin-bottom: 24px;
  }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 18px;
  }
  .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
  .kpi-value { font-size: 26px; font-weight: 700; margin-top: 6px; }
  .kpi-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 18px; margin-bottom: 24px; }
  .section-title { margin: 0 0 14px; font-size: 15px; font-weight: 600; color: #e2e8f0; }
  .gauge-wrap { display: flex; align-items: center; justify-content: center; }
  .gauge-svg { width: 170px; height: 106px; }
  .chart-svg { width: 100%; height: auto; display: block; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; align-items: center; }
  .chip {
    background: #1e293b; color: #cbd5e1; border: 1px solid #334155; border-radius: 999px;
    padding: 5px 12px; font-size: 12px; cursor: pointer;
  }
  .chip.active { background: #0284c7; color: #fff; border-color: #38bdf8; }
  .search-input {
    width: 100%; max-width: 380px; padding: 8px 12px; border-radius: 8px;
    border: 1px solid #334155; background: #0f172a; color: var(--text); font-size: 13px;
  }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
  th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
  .badge {
    display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; text-transform: uppercase;
  }
  .sev-critical { background: rgba(239,68,68,0.18); color: #fca5a5; }
  .sev-high { background: rgba(249,115,22,0.18); color: #fdba74; }
  .sev-medium { background: rgba(245,158,11,0.18); color: #fcd34d; }
  .sev-low { background: rgba(56,189,248,0.18); color: #7dd3fc; }
  .cat-permissive { background: rgba(34,197,94,0.15); color: #86efac; }
  .cat-weak-copyleft { background: rgba(245,158,11,0.15); color: #fcd34d; }
  .cat-strong-copyleft { background: rgba(239,68,68,0.18); color: #fca5a5; }
  .cat-proprietary { background: rgba(168,85,247,0.18); color: #d8b4fe; }
  .cat-unknown { background: rgba(100,116,139,0.2); color: #cbd5e1; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #7dd3fc; }
  .path-chain { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #94a3b8; word-break: break-word; }
  .empty { color: var(--muted); font-size: 13px; padding: 12px 0; }
  footer { margin-top: 32px; text-align: center; font-size: 12px; color: var(--muted); }
</style>
</head>
<body>
<div class="container">
  <header>
    <div>
      <h1>bundle-bloat-detective</h1>
      <div class="subtitle">
        Project: <strong>${escapeHtml(meta.projectName)}@${escapeHtml(meta.projectVersion)}</strong> ·
        Lockfile: <code>${escapeHtml(meta.lockfileType)}</code> (v${escapeHtml(meta.lockfileVersion)}) ·
        Generated: ${escapeHtml(meta.generatedAt)}
      </div>
    </div>
    <div class="gauge-wrap">${gaugeSvg}</div>
  </header>

  <section class="kpi-grid">
    <div class="card">
      <div class="kpi-label">Total Packages</div>
      <div class="kpi-value">${bloat.totalPackages}</div>
      <div class="kpi-sub">${bloat.directDependencies} direct dependencies</div>
    </div>
    <div class="card">
      <div class="kpi-label">Duplicate Packages</div>
      <div class="kpi-value" style="color: ${bloat.duplicatePackageNames ? "#f59e0b" : "#22c55e"}">${bloat.duplicatePackageNames}</div>
      <div class="kpi-sub">${bloat.duplicateExtraCopies} extra copies · ${escapeHtml(formatBytes(bloat.totalWastedBytes))} wasted</div>
    </div>
    <div class="card">
      <div class="kpi-label">Supply-Chain Risks</div>
      <div class="kpi-value" style="color: ${supplyChain.counts.critical + supplyChain.counts.high ? "#ef4444" : "#22c55e"}">${supplyChain.totalFindings}</div>
      <div class="kpi-sub">${supplyChain.counts.critical} critical · ${supplyChain.counts.high} high · ${supplyChain.counts.medium} medium</div>
    </div>
    <div class="card">
      <div class="kpi-label">License Violations</div>
      <div class="kpi-value" style="color: ${licenses.violations.length ? "#ef4444" : "#22c55e"}">${licenses.violations.length}</div>
      <div class="kpi-sub">${licenses.summary["strong-copyleft"]} strong-copyleft · ${bloat.circularDependencies.length} cycles</div>
    </div>
  </section>

  <section class="two-col">
    <div class="card">
      <h2 class="section-title">Duplicate Package Bloat (Estimated Wasted Size)</h2>
      ${dupBarSvg}
    </div>
    <div class="card">
      <h2 class="section-title">SPDX License Breakdown</h2>
      ${licDonutSvg}
    </div>
  </section>

  <section class="card" style="margin-bottom: 24px;">
    <h2 class="section-title">Supply-Chain Risk Findings</h2>
    <div class="controls" id="sev-filters">
      <button class="chip active" data-sev="all">All (${supplyChain.totalFindings})</button>
      <button class="chip" data-sev="critical">Critical (${supplyChain.counts.critical})</button>
      <button class="chip" data-sev="high">High (${supplyChain.counts.high})</button>
      <button class="chip" data-sev="medium">Medium (${supplyChain.counts.medium})</button>
      <button class="chip" data-sev="low">Low (${supplyChain.counts.low})</button>
    </div>
    <div style="overflow-x:auto;">
      <table>
        <thead>
          <tr><th>Severity</th><th>Rule</th><th>Package</th><th>Detail</th></tr>
        </thead>
        <tbody id="findings-tbody"></tbody>
      </table>
    </div>
  </section>

  <section class="two-col">
    <div class="card">
      <h2 class="section-title">Circular Dependencies (${bloat.circularDependencies.length})</h2>
      ${
        bloat.circularDependencies.length === 0
          ? '<div class="empty">No circular dependency cycles detected.</div>'
          : `<table><thead><tr><th>Length</th><th>Cycle Path</th></tr></thead><tbody>${bloat.circularDependencies
              .map(
                (c) =>
                  `<tr><td>${c.length}</td><td class="path-chain">${escapeHtml(c.cycle.join(" -> "))}</td></tr>`
              )
              .join("")}</tbody></table>`
      }
    </div>
    <div class="card">
      <h2 class="section-title">Heaviest Direct Subtrees</h2>
      ${
        bloat.heaviestSubtrees.length === 0
          ? '<div class="empty">No subtrees found.</div>'
          : `<table><thead><tr><th>Root Package</th><th>Transitive Deps</th><th>Total Size</th></tr></thead><tbody>${bloat.heaviestSubtrees
              .slice(0, 8)
              .map(
                (s) =>
                  `<tr><td><code>${escapeHtml(s.id)}</code></td><td>${s.transitiveCount}</td><td>${escapeHtml(formatBytes(s.transitiveBytes))}</td></tr>`
              )
              .join("")}</tbody></table>`
      }
    </div>
  </section>

  <section class="card">
    <h2 class="section-title">Interactive Dependency Explorer</h2>
    <div class="controls">
      <input type="search" id="pkg-search" class="search-input" placeholder="Search package name, version, license, or path..." />
      <span id="pkg-count" class="subtitle"></span>
    </div>
    <div style="overflow-x:auto;">
      <table>
        <thead>
          <tr><th>Package</th><th>License</th><th>Size</th><th>Shortest Path (why)</th></tr>
        </thead>
        <tbody id="explorer-tbody"></tbody>
      </table>
    </div>
  </section>

  <footer>Generated by bundle-bloat-detective · Zero external dependencies · Offline interactive report</footer>
</div>

<script>
(function () {
  var DATA = ${safeJsonForScript(clientData)};
  var activeSev = "all";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtBytes(b) {
    if (!b || b <= 0) return "0 B";
    if (b < 1024) return b + " B";
    if (b < 1048576) return (b / 1024).toFixed(1) + " KB";
    return (b / 1048576).toFixed(2) + " MB";
  }

  function renderFindings() {
    var tbody = document.getElementById("findings-tbody");
    var rows = DATA.findings.filter(function (f) {
      return activeSev === "all" || f.severity === activeSev;
    });
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty">No findings match this severity filter.</td></tr>';
      return;
    }
    tbody.innerHTML = rows
      .map(function (f) {
        return (
          "<tr>" +
          '<td><span class="badge sev-' + esc(f.severity) + '">' + esc(f.severity) + "</span></td>" +
          "<td><code>" + esc(f.rule) + "</code></td>" +
          "<td><code>" + esc(f.packageId) + "</code></td>" +
          "<td><strong>" + esc(f.title) + "</strong><br/><span class='path-chain'>" + esc(f.detail) + "</span></td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function renderExplorer(query) {
    var tbody = document.getElementById("explorer-tbody");
    var countEl = document.getElementById("pkg-count");
    var q = (query || "").trim().toLowerCase();
    var filtered = DATA.nodes.filter(function (n) {
      if (!q) return true;
      return (
        n.id.toLowerCase().indexOf(q) !== -1 ||
        (n.license || "").toLowerCase().indexOf(q) !== -1 ||
        (n.shortestPath || []).join(" ").toLowerCase().indexOf(q) !== -1
      );
    });
    countEl.textContent = "Showing " + Math.min(filtered.length, 200) + " of " + filtered.length + " packages";
    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty">No matching packages.</td></tr>';
      return;
    }
    tbody.innerHTML = filtered
      .slice(0, 200)
      .map(function (n) {
        return (
          "<tr>" +
          "<td><code>" + esc(n.id) + "</code></td>" +
          '<td><span class="badge cat-' + esc(n.licenseCategory) + '">' + esc(n.license || "UNKNOWN") + "</span></td>" +
          "<td>" + esc(fmtBytes(n.estimatedSize)) + "</td>" +
          '<td class="path-chain">' + esc((n.shortestPath || []).join(" -> ")) + "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  var filterWrap = document.getElementById("sev-filters");
  if (filterWrap) {
    filterWrap.addEventListener("click", function (ev) {
      var btn = ev.target.closest("button[data-sev]");
      if (!btn) return;
      activeSev = btn.getAttribute("data-sev");
      var allBtns = filterWrap.querySelectorAll("button[data-sev]");
      for (var i = 0; i < allBtns.length; i++) {
        allBtns[i].classList.toggle("active", allBtns[i] === btn);
      }
      renderFindings();
    });
  }

  var searchInput = document.getElementById("pkg-search");
  if (searchInput) {
    searchInput.addEventListener("input", function () {
      renderExplorer(searchInput.value);
    });
  }

  renderFindings();
  renderExplorer("");
})();
</script>
</body>
</html>`;
}
