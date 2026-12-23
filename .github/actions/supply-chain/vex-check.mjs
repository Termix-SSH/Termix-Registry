// A vulnerability ignored in osv-scanner.toml has to say why in openvex.json.
// Only repos that keep an openvex.json are checked.
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export function ignoredIds(toml) {
  return toml
    .split("[[IgnoredVulns]]")
    .slice(1)
    .map((block) => /^\s*id\s*=\s*"([^"]+)"/m.exec(block)?.[1])
    .filter(Boolean);
}

export function missingStatements(toml, vex) {
  const stated = new Set(
    (vex.statements ?? [])
      .filter(
        (s) => s.status && (s.justification || s.status !== "not_affected"),
      )
      .map((s) => s.vulnerability?.name),
  );
  return ignoredIds(toml).filter((id) => !stated.has(id));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? ".";
  const tomlFile = path.join(dir, "osv-scanner.toml");
  const vexFile = path.join(dir, "openvex.json");
  if (fs.existsSync(tomlFile) && fs.existsSync(vexFile)) {
    const missing = missingStatements(
      fs.readFileSync(tomlFile, "utf8"),
      JSON.parse(fs.readFileSync(vexFile, "utf8")),
    );
    for (const id of missing) {
      console.log(
        `::error::${id.replace(/[^\w-]/g, "")} is ignored in osv-scanner.toml but has no statement in openvex.json`,
      );
    }
    if (missing.length) process.exit(1);
  }
}
