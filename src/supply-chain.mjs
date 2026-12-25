import { POPULAR_PACKAGES } from "./popular-packages.mjs";

export const TOP_NPM_PACKAGES = [
  "lodash", "express", "axios", "react", "react-dom", "chalk", "commander", "typescript",
  "webpack", "vite", "esbuild", "next", "tailwindcss", "zod", "prisma", "mongoose",
  "sequelize", "cross-env", "dotenv", "semver", "debug", "yargs", "inquirer", "ora",
  "minimist", "uuid", "dayjs", "moment", "date-fns", "rxjs", "socket.io", "fastify",
  "koa", "hono", "jest", "vitest", "mocha", "chai", "sinon", "eslint", "prettier",
  "rollup", "parcel", "postcss", "autoprefixer", "sharp", "puppeteer", "playwright",
  "cheerio", "got", "node-fetch", "undici", "ws", "pg", "mysql2", "sqlite3", "better-sqlite3",
  "redis", "ioredis", "jsonwebtoken", "bcrypt", "bcryptjs", "helmet", "cors", "multer",
  "nodemailer", "winston", "pino", "ajv", "joi", "yup", "class-validator", "class-transformer",
  "ramda", "immer", "zustand", "redux", "react-redux", "react-router", "react-router-dom",
  "graphql", "apollo-server", "electron", "three", "d3", "chart.js", "storybook", "nx",
  "turbo", "lerna", "husky", "lint-staged", "rimraf", "glob", "fast-glob", "globby",
  "chokidar", "execa", "fs-extra", "mkdirp", "tar", "archiver", "jszip", "adm-zip",
  "yaml", "js-yaml", "toml", "marked", "markdown-it", "highlight.js", "prismjs",
  "dompurify", "sanitize-html", "he", "qs", "cookie", "cookie-parser", "body-parser",
  "compression", "morgan", "passport", "stripe", "openai", "picocolors", "kleur",
  "colorette", "colors", "ansi-styles", "strip-ansi", "wrap-ansi", "string-width",
  "boxen", "figlet", "prompts", "enquirer", "listr", "nanoid", "cuid", "ulid",
  "superagent", "supertest", "nock", "msw", "faker", "chance", "validator", "slugify",
  "camelcase", "kebabcase", "change-case", "pluralize", "ms", "bytes", "pretty-bytes",
  "pretty-ms", "p-limit", "p-queue", "p-retry", "async", "bluebird", "bottleneck",
  "lru-cache", "node-cache", "keyv", "dotenv-expand", "config", "convict", "envalid",
  "yargs-parser", "cac", "meow", "oclif", "nodemon", "ts-node", "tsx", "swc",
  "concurrently", "npm-run-all", "wait-on", "kill-port", "open", "clipboardy",
  "which", "cross-spawn", "shelljs", "zx", "simple-git", "isomorphic-git", "octokit",
  "aws-sdk", "firebase", "supabase", "mongodb", "typeorm", "drizzle-orm", "knex",
  "kysely", "bull", "bullmq", "agenda", "node-cron", "cron", "luxon", "handlebars",
  "ejs", "pug", "nunjucks", "mustache", "liquidjs", "sass", "less", "stylus",
  "styled-components", "emotion", "clsx", "classnames", "lucide-react", "framer-motion",
  "recharts", "swr", "tanstack", "formik", "react-hook-form", "vue", "nuxt", "svelte",
  "astro", "angular", "solid-js", "preact", "lit", "jquery", "bootstrap", "material-ui",
  "antd", "chakra-ui", "radix-ui", "headlessui", "webpack-cli", "babel-loader",
  "ts-loader", "css-loader", "style-loader", "html-webpack-plugin", "terser", "uglify-js",
  "acorn", "esprima", "recast", "jscodeshift", "magic-string", "source-map", "resolve",
  "enhanced-resolve", "micromatch", "minimatch", "picomatch", "ignore", "slash",
  "normalize-path", "path-to-regexp", "mime", "mime-types", "content-type", "etag",
  "fresh", "vary", "http-errors", "http-proxy", "http-proxy-middleware", "express-rate-limit",
  "express-session", "connect-redis", "csurf", "hpp", "xss", "crypto-js", "jose",
  "tweetnacl", "libsodium", "argon2", "scrypt", "otplib", "speakeasy", "qrcode",
  "pdfkit", "pdf-lib", "xlsx", "exceljs", "csv-parse", "papaparse", "fast-csv",
  "xml2js", "fast-xml-parser", "jsdom", "happy-dom", "linkedom", "canvas",
  "jimp", "gm", "fluent-ffmpeg", "formidable", "busboy", "form-data",
];

const TOP_NPM_SET = new Set(TOP_NPM_PACKAGES);

const TRUSTED_REGISTRIES = new Set([
  "registry.npmjs.org",
  "registry.yarnpkg.com",
  "npm.pkg.github.com",
]);

const SUSPICIOUS_SCRIPT_PATTERNS = [
  { regex: /\bcurl\b/i, label: "curl network fetch" },
  { regex: /\bwget\b/i, label: "wget network fetch" },
  { regex: /\|\s*(ba)?sh\b/i, label: "pipe-to-shell execution" },
  { regex: /\b(ba)?sh\s+-c\b/i, label: "inline shell execution" },
  { regex: /\beval\s*\(/i, label: "dynamic eval()" },
  { regex: /\bbase64\b/i, label: "base64 decoding/obfuscation" },
  { regex: /\bchild_process\b/i, label: "child_process spawning" },
  { regex: /\bpowershell\b/i, label: "PowerShell execution" },
  { regex: /\b(nc|netcat)\s+-/i, label: "netcat reverse shell" },
  { regex: /\/dev\/tcp\//i, label: "/dev/tcp socket exfiltration" },
  { regex: /http:\/\//i, label: "plaintext HTTP URL in install script" },
  { regex: /\bprocess\.env\b/i, label: "environment variable harvesting" },
];

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };

export function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

function normalizeHomoglyphs(name) {
  return name
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "l")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w")
    .replace(/[_\-.]/g, "");
}

export function detectTyposquat(pkgName) {
  if (!pkgName || pkgName.startsWith("@")) return null;
  const lower = pkgName.toLowerCase();
  if (TOP_NPM_SET.has(lower) || POPULAR_PACKAGES.has(lower)) return null;
  if (lower.length < 4) return null;

  const normCandidate = normalizeHomoglyphs(lower);
  let bestMatch = null;

  for (const popular of TOP_NPM_PACKAGES) {
    if (popular.length < 4) continue;

    const normPopular = normalizeHomoglyphs(popular);
    if (normCandidate === normPopular && lower !== popular) {
      return {
        target: popular,
        distance: 1,
        reason: "delimiter/homoglyph confusion",
      };
    }

    if (Math.abs(lower.length - popular.length) > 2) continue;

    const dist = damerauLevenshtein(lower, popular);
    const maxAllowed = popular.length >= 7 ? 2 : 1;
    if (dist >= 1 && dist <= maxAllowed) {
      if (!bestMatch || dist < bestMatch.distance) {
        bestMatch = {
          target: popular,
          distance: dist,
          reason: `edit distance ${dist}`,
        };
      }
    }
  }

  return bestMatch;
}

export function scanSupplyChain(graph) {
  const findings = [];

  for (const node of graph.nodes.values()) {
    const lifecycleKeys = ["preinstall", "install", "postinstall"].filter(
      (k) => node.scripts && node.scripts[k]
    );

    if (lifecycleKeys.length > 0) {
      for (const hook of lifecycleKeys) {
        const cmd = node.scripts[hook];
        const matchedPatterns = SUSPICIOUS_SCRIPT_PATTERNS.filter((p) =>
          p.regex.test(cmd)
        ).map((p) => p.label);

        if (matchedPatterns.length > 0) {
          findings.push({
            rule: "suspicious-install-script",
            severity: "critical",
            packageId: node.id,
            packageName: node.name,
            version: node.version,
            title: `Suspicious ${hook} script in ${node.id}`,
            detail: `Script "${cmd}" matched: ${matchedPatterns.join(", ")}`,
          });
        } else {
          findings.push({
            rule: "install-script",
            severity: POPULAR_PACKAGES.has(node.name) ? "low" : "medium",
            packageId: node.id,
            packageName: node.name,
            version: node.version,
            title: `Lifecycle ${hook} script in ${node.id}`,
            detail: `Executes during install: "${cmd}"`,
          });
        }
      }
    } else if (node.hasInstallScript) {
      findings.push({
        rule: "install-script",
        severity: POPULAR_PACKAGES.has(node.name) ? "low" : "medium",
        packageId: node.id,
        packageName: node.name,
        version: node.version,
        title: `Package ${node.id} declares an install script`,
        detail: "Lockfile indicates hasInstallScript=true (inspect package.json in node_modules).",
      });
    }

    const typo = detectTyposquat(node.name);
    if (typo) {
      findings.push({
        rule: "typosquatting",
        // A look-alike name is a reason to check, not proof of malware.
        severity: typo.distance === 1 ? "high" : "medium",
        packageId: node.id,
        packageName: node.name,
        version: node.version,
        title: `Potential typosquat: "${node.name}" resembles "${typo.target}"`,
        detail: `Detected via ${typo.reason} against top npm package "${typo.target}".`,
      });
    }

    if (node.deprecated) {
      findings.push({
        rule: "deprecated-package",
        severity: "medium",
        packageId: node.id,
        packageName: node.name,
        version: node.version,
        title: `Deprecated package: ${node.id}`,
        detail: typeof node.deprecated === "string" ? node.deprecated : "Marked deprecated in registry.",
      });
    }

    if (node.resolved) {
      if (/^(http|git|git\+http):\/\//i.test(node.resolved)) {
        findings.push({
          rule: "insecure-tarball-url",
          severity: "high",
          packageId: node.id,
          packageName: node.name,
          version: node.version,
          title: `Non-HTTPS tarball URL for ${node.id}`,
          detail: `Resolved from insecure URL: ${node.resolved}`,
        });
      } else {
        try {
          const url = new URL(node.resolved);
          if (!TRUSTED_REGISTRIES.has(url.hostname)) {
            findings.push({
              rule: "unusual-registry",
              severity: "medium",
              packageId: node.id,
              packageName: node.name,
              version: node.version,
              title: `Unusual registry host for ${node.id}`,
              detail: `Tarball hosted on "${url.hostname}" (${node.resolved})`,
            });
          }
        } catch {
          // Ignore relative/file paths
        }
      }
    }

    if (!node.integrity) {
      findings.push({
        rule: "missing-integrity",
        severity: "high",
        packageId: node.id,
        packageName: node.name,
        version: node.version,
        title: `Missing integrity hash for ${node.id}`,
        detail: "No Subresource Integrity (sha512) hash recorded in lockfile.",
      });
    } else if (!node.integrity.startsWith("sha512-")) {
      findings.push({
        rule: "weak-integrity",
        severity: "low",
        packageId: node.id,
        packageName: node.name,
        version: node.version,
        title: `Weak integrity algorithm for ${node.id}`,
        detail: `Expected sha512, found "${node.integrity.split("-")[0]}".`,
      });
    }

    if (node.nativeBinaries && node.nativeBinaries.length > 0) {
      findings.push({
        rule: "native-binary",
        severity: "low",
        packageId: node.id,
        packageName: node.name,
        version: node.version,
        title: `Native binary addon(s) in ${node.id}`,
        detail: `Contains ${node.nativeBinaries.length} native .node file(s): ${node.nativeBinaries.slice(0, 3).join(", ")}`,
      });
    }
  }

  findings.sort(
    (a, b) =>
      (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0) ||
      a.packageId.localeCompare(b.packageId)
  );

  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) {
    counts[f.severity] = (counts[f.severity] || 0) + 1;
  }

  return {
    totalFindings: findings.length,
    counts,
    findings,
  };
}

export function computeHealthScore(bloat, licenses, supplyChain) {
  let score = 100;
  // Low and medium findings are capped so a large but ordinary tree cannot score near zero.
  score -= supplyChain.counts.critical * 22;
  score -= supplyChain.counts.high * 10;
  score -= Math.min(20, supplyChain.counts.medium * 4);
  score -= Math.min(8, supplyChain.counts.low);
  score -= licenses.violations.length * 10;
  score -= Math.min(18, bloat.duplicatePackageNames * 3);
  score -= Math.min(15, bloat.circularDependencies.length * 5);
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function exceedsThreshold(supplyChain, licenses, failOn) {
  if (!failOn) return false;
  const threshold = SEVERITY_RANK[String(failOn).toLowerCase()];
  if (threshold === undefined) return false;

  for (const f of supplyChain.findings) {
    if ((SEVERITY_RANK[f.severity] || 0) >= threshold) return true;
  }
  for (const v of licenses.violations) {
    if ((SEVERITY_RANK[v.severity] || 0) >= threshold) return true;
  }
  return false;
}
