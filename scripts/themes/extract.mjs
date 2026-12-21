// Copies core's theme rules into scripts/themes/core/, so themes here are
// checked by the same code Termix runs. Run it when core's tokens or contrast
// rules change:
//
//   node scripts/themes/extract.mjs ../Termix

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [core] = process.argv.slice(2);
if (!core) throw new Error("usage: extract.mjs <core checkout>");

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "core");
fs.mkdirSync(out, { recursive: true });
for (const file of ["tokens.ts", "theme-file.ts", "contrast.ts"]) {
  const source = fs.readFileSync(path.join(core, "src/ui/theme", file), "utf8");
  fs.writeFileSync(
    path.join(out, file),
    `// Copied from Termix by scripts/themes/extract.mjs. Do not edit.\n${source.replaceAll('"./tokens.js"', '"./tokens.ts"')}`,
  );
}
