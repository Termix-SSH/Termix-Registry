/**
 * Checks every theme in themes/ and writes themes/index.json.
 *   node scripts/themes.mjs          check and write the index
 *   node scripts/themes.mjs --check  fail when the index is out of date
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { indexText, readThemes, THEMES_DIR } from "./themes/lib.mjs";

const { problems, index } = readThemes();
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
const file = path.join(THEMES_DIR, "index.json");
const text = indexText(index);
if (!process.argv.includes("--check")) {
  fs.writeFileSync(file, text);
  console.log(`themes/index.json lists ${index.themes.length} themes`);
} else if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) {
  console.error("themes/index.json is out of date. Run npm run themes");
  process.exit(1);
} else {
  console.log(`${index.themes.length} themes are fine`);
}
