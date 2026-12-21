import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  checkTheme,
  indexText,
  readThemes,
  THEMES_DIR,
} from "../../scripts/themes/lib.mjs";

const good = {
  format: 1,
  name: "Test",
  author: "tester",
  base: "dark",
  tokens: { content: "#101010" },
};
const check = (theme, id = "test") =>
  checkTheme(
    id,
    Buffer.from(typeof theme === "string" ? theme : JSON.stringify(theme)),
  ).problems;
const withTokens = (tokens) => check({ ...good, tokens });

test("every listed theme passes and the index is current", () => {
  const { problems, index } = readThemes();
  assert.deepEqual(problems, []);
  assert.ok(index.themes.length >= 3);
  assert.equal(
    fs.readFileSync(path.join(THEMES_DIR, "index.json"), "utf8"),
    indexText(index),
  );
});

test("a small theme passes", () => {
  assert.deepEqual(check(good), []);
});

test("refuses bad files", () => {
  assert.match(check("{")[0], /not valid JSON/);
  assert.match(check(`"${"a".repeat(33 * 1024)}"`)[0], /32 KB/);
  assert.match(check(good, "Bad_Id")[0], /file name/);
  assert.match(check(good, "index")[0], /file name/);
  assert.ok(check({ ...good, extra: 1 }).length);
  assert.ok(check({ ...good, author: undefined }).length);
  assert.ok(check({ ...good, format: 2 }).length);
});

test("refuses unknown tokens and values of the wrong kind", () => {
  assert.match(withTokens({ nope: "#000000" })[0], /not a token/);
  assert.match(
    withTokens({ content: "url(https://example.com/a)" })[0],
    /wrong kind/,
  );
  assert.match(withTokens({ "font-ui": "url(x)" })[0], /wrong kind/);
  assert.match(withTokens({ "radius-control": 99 })[0], /from 0 to 12/);
});

test("refuses text that is hard to read", () => {
  assert.match(withTokens({ fg: "#1e1f22" })[0], /needs 4\.5/);
  assert.match(withTokens({ fg: "#ffffff00" }).join("\n"), /see through/);
  assert.match(
    withTokens({ field: "#1e1f22" }).join("\n"),
    /field must differ from content/,
  );
});

test("leaves broken themes out of the index", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "themes-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "ok.json"), JSON.stringify(good));
  fs.writeFileSync(path.join(dir, "broken.json"), "{");
  fs.writeFileSync(path.join(dir, "index.json"), "{}");
  const { problems, index } = readThemes(dir);
  assert.equal(problems.length, 1);
  assert.deepEqual(
    index.themes.map((theme) => theme.id),
    ["ok"],
  );
});
