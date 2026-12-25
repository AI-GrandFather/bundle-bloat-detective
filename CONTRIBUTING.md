# Contributing to bundle-bloat-detective

Contributions are welcome. This project follows a strict **zero external dependencies** policy—everything runs on built-in Node.js 20+ modules (`node:fs`, `node:path`, `node:crypto`, etc.).

## Local Development

```bash
git clone https://github.com/AI-GrandFather/bundle-bloat-detective.git
cd bundle-bloat-detective
npm test
```

## Guidelines

1. **Zero npm dependencies**: Do not add runtime or dev dependencies to `package.json`.
2. **Real fixtures**: Any new lockfile syntax, SPDX edge case, or supply-chain rule must include a synthetic fixture and assertion in `test/run.mjs`.
3. **Offline HTML reports**: Never reference external CDNs or fonts in `src/report-html.mjs`. Any inline `<script>` changes must pass the `new Function` syntax check in `test/run.mjs`.
4. **Small, clear modules**: Keep parsers, analyzers, and formatters separated under `src/`.
