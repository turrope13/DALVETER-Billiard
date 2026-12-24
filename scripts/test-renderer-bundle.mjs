import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename, join, posix } from "node:path";
import test from "node:test";
import ts from "typescript";

// Inspect actual built ESM imports (not strings inside shader source or Vite's
// dynamic-preload table). An HTML-entry static dependency is eager code.
const dist = process.env.BILLIARD_DIST || "dist";
const read = path => readFileSync(join(dist, path), "utf8");
const manifest = JSON.parse(read("offline-assets.json"));
const scripts = manifest.assets.filter(a => a.path.endsWith(".js"));
const exactlyOne = prefix => {
  const found = scripts.filter(a => basename(a.path).startsWith(prefix + "-"));
  assert.equal(found.length, 1, prefix + " chunk"); return found[0].path;
};
function graph(path, visited = new Set()) {
  if (visited.has(path)) return visited;
  visited.add(path);
  const ast = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  for (const st of ast.statements) {
    if (!(ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) || !st.moduleSpecifier) continue;
    assert.ok(st.moduleSpecifier.text.startsWith("./"), "non-local static import");
    graph(posix.join(posix.dirname(path), st.moduleSpecifier.text), visited);
  }
  return visited;
}

test("production JS chunks fit Vite's unchanged 500 kB budget", () => {
  assert.ok(scripts.length > 0);
  for (const {path, bytes} of scripts) assert.ok(bytes <= 500_000, path + ": " + bytes);
});
test("Three's lazy renderer chunks stay outside the static app shell and inside the offline manifest", () => {
  const view = exactlyOne("view"), core = exactlyOne("three-core"), webgl = exactlyOne("three-webgl");
  const entry = exactlyOne("index"), html = read("index.html");
  assert.ok(html.includes("./" + entry));
  const eager = graph(entry), renderer = graph(view);
  for (const path of [view, core, webgl]) {
    assert.ok(!eager.has(path), path + " eagerly imported by shell");
    assert.ok(!html.includes("./" + path), path + " eagerly linked in HTML");
    assert.ok(renderer.has(path), path + " missing from renderer graph");
  }
  for (const path of [core, webgl]) {
    for (const dep of graph(path)) assert.ok([core, webgl].includes(dep), path + " depends on app " + dep);
  }
});
