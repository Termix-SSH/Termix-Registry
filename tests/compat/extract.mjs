// Copies the index parser of released Termix cores into this folder, word
// for word, so a test can run the exact code old servers run on the index
// this repo publishes. Run it by hand when a new core line must be covered:
//
//   node tests/compat/extract.mjs ../Termix v26.11.0 v26.12.1
//
// Each core-<tag>.ts holds the top level pieces parseRegistryIndex uses, with
// the imports left out (types are only erased, so their names don't matter).

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [core, ...tags] = process.argv.slice(2);
if (!core || tags.length === 0) {
  throw new Error("usage: extract.mjs <core checkout> <tag>...");
}

function show(tag, file) {
  return execFileSync("git", ["-C", core, "show", `${tag}:${file}`], {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
}

/** One top level declaration, from its first line to its closing line. */
function take(source, name, file) {
  const lines = source.split("\n");
  const start = lines.findIndex((line) =>
    new RegExp(`^(export )?(async )?(function|const) ${name}\\b`).test(line),
  );
  if (start < 0) throw new Error(`${name} is not in ${file}`);
  if (/;\s*$/.test(lines[start])) return lines[start];
  let end = start + 1;
  while (end < lines.length && !/^[}\]]/.test(lines[end])) end++;
  // A const whose value goes on to the next line ends with a semicolon.
  if (
    lines[start].startsWith("const") ||
    lines[start].startsWith("export const")
  ) {
    while (end < lines.length && !/;\s*$/.test(lines[end])) end++;
  }
  return lines.slice(start, end + 1).join("\n");
}

const INDEX = "src/backend/plugins/registry-index.ts";
const TRUST = "src/backend/plugins/trust.ts";
const MANIFEST = "packages/plugin-sdk/src/manifest.ts";
const DOCS = "packages/plugin-sdk/src/docs.ts";

for (const tag of tags) {
  const index = show(tag, INDEX);
  const trust = show(tag, TRUST);
  const manifest = show(tag, MANIFEST);
  const docs = show(tag, DOCS);
  const fromIndex = [
    "OFFICIAL_REGISTRY_ID",
    "MAX_NOTES_LENGTH",
    "ID_PATTERN",
    "asString",
    ...(index.includes("const MAX_CHAIN_SIGNATURES")
      ? ["MAX_CHAIN_SIGNATURES", "parseChain", "parseCerts"]
      : []),
    "parseVersion",
    "parseRegistryIndex",
  ].map((name) => take(index, name, INDEX));
  const fromTrust = ["SPKI_PREFIX", "toPublicKey", "isPluginPublicKey"].map(
    (name) => take(trust, name, TRUST),
  );
  const fromManifest = [
    "YOUTUBE_ID",
    "YOUTUBE_HOSTS",
    "MAX_FEATURES",
    "MAX_FEATURE_LENGTH",
    "pluginFeatures",
    "youtubeVideoId",
  ].map((name) => take(manifest, name, MANIFEST));
  fromManifest.push(take(docs, "pluginDocsUrl", DOCS));
  const out = [
    `// Copied from Termix ${tag} by tests/compat/extract.mjs. Do not edit.`,
    "// prettier-ignore",
    'import crypto from "node:crypto";',
    'import semver from "semver";',
    "",
    ...fromManifest,
    "",
    ...fromTrust,
    "",
    ...fromIndex,
    "",
  ].join("\n");
  const file = path.join(import.meta.dirname, `core-${tag}.ts`);
  fs.writeFileSync(file, out);
  console.log(`wrote ${path.basename(file)}`);
}
