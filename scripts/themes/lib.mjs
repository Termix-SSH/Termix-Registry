import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import {
  contrastRatio,
  lowContrastPairs,
  TEXT_PAIRS,
} from "./core/contrast.ts";
import {
  parseThemeFile,
  resolveTokens,
  THEME_FILE_MAX_BYTES,
} from "./core/theme-file.ts";
import { TOKENS_BY_NAME } from "./core/tokens.ts";
import { root } from "../lib.mjs";

export const THEMES_DIR = path.join(root, "themes");
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,39}$/;
const PREVIEW = {
  background: "content",
  panel: "frame",
  text: "fg",
  accent: "accent",
};

const validateSchema = new Ajv2020({ allErrors: true }).compile(
  JSON.parse(
    fs.readFileSync(path.join(root, "theme-submission-schema.json"), "utf8"),
  ),
);

/** Colors that carry text or sit under it, which can't be see through. */
const SOLID = new Set(TEXT_PAIRS.flat());

/**
 * What is wrong with one theme file, and the theme when nothing is.
 * @param {string} id the file name without .json
 * @param {Buffer} bytes
 */
export function checkTheme(id, bytes) {
  const problems = [];
  if (!ID_PATTERN.test(id) || id === "index") {
    problems.push("the file name must be lowercase letters, digits and dashes");
  }
  if (bytes.length > THEME_FILE_MAX_BYTES) {
    return { problems: [...problems, "larger than 32 KB"] };
  }
  let data;
  try {
    data = JSON.parse(bytes.toString("utf8"));
  } catch {
    return { problems: [...problems, "not valid JSON"] };
  }
  if (!validateSchema(data)) {
    return {
      problems: [
        ...problems,
        ...validateSchema.errors.map(
          (e) => `${e.instancePath || "/"} ${e.message}`,
        ),
      ],
    };
  }
  const parsed = parseThemeFile(data);
  if (!parsed.ok) return { problems: [...problems, parsed.error] };
  for (const name of parsed.dropped) {
    problems.push(
      TOKENS_BY_NAME.has(name)
        ? `${name} has a value of the wrong kind`
        : `${name} is not a token`,
    );
  }
  const { theme } = parsed;
  for (const [name, value] of Object.entries(theme.tokens)) {
    const def = TOKENS_BY_NAME.get(name);
    const given = data.tokens[name];
    if (def.min !== undefined && Number(given) !== value) {
      problems.push(`${name} must be from ${def.min} to ${def.max}`);
    }
    if (SOLID.has(name) && String(value).length > 7) {
      problems.push(`${name} can't be see through`);
    }
  }
  const tokens = resolveTokens(theme.base, "normal", theme.tokens);
  for (const { fg, bg, ratio } of lowContrastPairs(tokens)) {
    // Rounded down, so 4.497 never reads as passing.
    const shown = Math.floor(ratio * 100) / 100;
    problems.push(`${fg} on ${bg} is ${shown} to 1, needs 4.5`);
  }
  for (const under of ["content", "frame"]) {
    if (
      contrastRatio(
        String(tokens.field).slice(0, 7),
        String(tokens[under]).slice(0, 7),
      ) === 1
    ) {
      problems.push(`field must differ from ${under}`);
    }
  }
  return { problems, theme };
}

function themeFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json") && name !== "index.json")
    .sort();
}

/** Checks every theme in a folder and builds its index. */
export function readThemes(dir = THEMES_DIR) {
  const problems = [];
  const themes = [];
  for (const file of themeFiles(dir)) {
    const id = file.slice(0, -5);
    const bytes = fs.readFileSync(path.join(dir, file));
    const result = checkTheme(id, bytes);
    problems.push(...result.problems.map((p) => `themes/${file}: ${p}`));
    if (result.problems.length > 0) continue;
    const { theme } = result;
    const tokens = resolveTokens(theme.base, "normal", theme.tokens);
    themes.push({
      id,
      name: theme.name,
      author: theme.author,
      base: theme.base,
      preview: Object.fromEntries(
        Object.entries(PREVIEW).map(([key, name]) => [key, tokens[name]]),
      ),
      sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    });
  }
  return { problems, index: { themes } };
}

export function indexText(index) {
  return `${JSON.stringify(index, null, 2)}\n`;
}
