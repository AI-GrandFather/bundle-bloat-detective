import crypto from "node:crypto";

export function buildNpmPurl(name, version) {
  const encodedName = name.startsWith("@")
    ? `%40${name.slice(1)}`
    : name;
  return `pkg:npm/${encodedName}@${version}`;
}

export function parseSriIntegrity(integrity) {
  if (!integrity || typeof integrity !== "string") return [];
  const hashes = [];
  for (const token of integrity.trim().split(/\s+/)) {
    const dash = token.indexOf("-");
    if (dash === -1) continue;
    const rawAlg = token.slice(0, dash).toLowerCase();
    const b64 = token.slice(dash + 1);
    const algMap = {
      sha512: "SHA-512",
      sha384: "SHA-384",
      sha256: "SHA-256",
      sha1: "SHA-1",
    };
    const alg = algMap[rawAlg];
    if (!alg) continue;
    try {
      const hex = Buffer.from(b64, "base64").toString("hex");
      if (hex.length > 0) {
        hashes.push({ alg, content: hex });
      }
    } catch {
      // Skip malformed base64
    }
  }
  return hashes;
}

export function generateCycloneDxSbom(graph, options = {}) {
  const rootPurl = buildNpmPurl(graph.projectName, graph.projectVersion);
  const components = [];
  const dependencies = [];

  const sortedNodes = [...graph.nodes.values()].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  for (const node of sortedNodes) {
    const purl = buildNpmPurl(node.name, node.version);
    const hashes = parseSriIntegrity(node.integrity);

    const component = {
      type: "library",
      "bom-ref": purl,
      name: node.name,
      version: node.version,
      purl,
      scope: node.optional ? "optional" : "required",
    };

    if (hashes.length > 0) component.hashes = hashes;
    if (node.license) component.licenses = [{ expression: node.license }];
    if (node.resolved) {
      component.externalReferences = [{ type: "distribution", url: node.resolved }];
    }

    const properties = [];
    if (node.dev) properties.push({ name: "bloat-detective:dev", value: "true" });
    if (node.hasInstallScript) {
      properties.push({ name: "bloat-detective:hasInstallScript", value: "true" });
    }
    if (properties.length > 0) component.properties = properties;

    components.push(component);

    const childIds = [...(graph.edges.get(node.id) || [])].sort();
    dependencies.push({
      ref: purl,
      dependsOn: childIds
        .map((cid) => graph.nodes.get(cid))
        .filter(Boolean)
        .map((c) => buildNpmPurl(c.name, c.version)),
    });
  }

  dependencies.unshift({
    ref: rootPurl,
    dependsOn: graph.roots
      .map((rid) => graph.nodes.get(rid))
      .filter(Boolean)
      .map((r) => buildNpmPurl(r.name, r.version))
      .sort(),
  });

  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    serialNumber: `urn:uuid:${crypto.randomUUID()}`,
    version: 1,
    metadata: {
      timestamp: options.timestamp || new Date().toISOString(),
      tools: {
        components: [
          {
            type: "application",
            name: "bundle-bloat-detective",
            version: options.toolVersion || "1.1.0",
            author: "Mian Muhammad Athar",
          },
        ],
      },
      component: {
        type: "application",
        "bom-ref": rootPurl,
        name: graph.projectName,
        version: graph.projectVersion,
        purl: rootPurl,
      },
    },
    components,
    dependencies,
  };
}
