import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, symlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash, webcrypto } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const builder = fileURLToPath(new URL('./build-sw.mjs', import.meta.url));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const original = {
  'index.html': '<!doctype html><script type="module" src="./assets/index-A.js"></script><link rel="stylesheet" href="./assets/index-B.css">',
  'assets/index-A.js': 'import("./view-C.js")',
  'assets/index-B.css': 'body { color: white; }',
  'assets/view-C.js': 'export const name = "test";',
};
function fixture(t) {
  const dist = mkdtempSync(join(tmpdir(), 'dalveter-pwa-test-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  mkdirSync(join(dist, 'assets'));
  for (const [path, content] of Object.entries(original)) writeFileSync(join(dist, path), content);
  return dist;
}
function generate(dist, success = true) {
  const result = spawnSync(process.execPath, [builder, dist], { encoding: 'utf8' });
  assert.equal(result.status === 0, success, result.stdout + result.stderr);
  if (!success) return result;
  return { manifest: JSON.parse(readFileSync(join(dist, 'offline-assets.json'), 'utf8')), sw: readFileSync(join(dist, 'sw.js'), 'utf8') };
}
const scope = 'https://test.invalid/billiard/';
function harness(files, stores = new Map(), scopeURL = scope) {
  const handlers = new Map();
  const calls = [];
  let offline = false;
  const network = new Map(Object.entries(files).map(([k, v]) => [new URL(k, scopeURL).href, v]));
  const caches = {
    has: async (name) => stores.has(name),
    keys: async () => [...stores.keys()],
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        match: async (url) => store.get(String(url))?.clone(),
        put: async (url, response) => { store.set(String(url), response.clone()); },
      };
    },
    delete: async (name) => stores.delete(name),
  };
  const ctx = {
    self: {
      registration: { scope: scopeURL },
      addEventListener: (name, fn) => handlers.set(name, fn),
      // Forced upgrade/reload paths intentionally absent.
    },
    caches, URL, Request, Response, crypto: webcrypto,
    fetch: async (request) => {
      calls.push(request.url);
      if (offline) throw new Error('simulated unavailable network');
      assert.equal(request.cache, 'reload');
      assert.equal(request.redirect, 'error');
      const value = network.get(request.url);
      if (value === undefined) return new Response('missing', { status: 404 });
      const type = request.url.endsWith('.html') ? 'text/html' : request.url.endsWith('.css') ? 'text/css' : 'text/javascript';
      return new Response(value, { headers: { 'Content-Type': type } });
    },
  };
  return {
    stores, calls, network, setOffline: (v) => { offline = v; },
    run: (source) => runInNewContext(source, ctx),
    dispatch: async (name) => {
      let result;
      handlers.get(name)({ waitUntil: (promise) => { result = promise; } });
      assert(result instanceof Promise || typeof result?.then === 'function', 'event must hold its lifetime');
      return await result;
    },
    request: async (url, method = 'GET', mode = 'same-origin') => {
      let result;
      handlers.get('fetch')({ request: { url, method, mode }, respondWith: (promise) => { result = promise; } });
      return await result;
    },
  };
}

test('complete sorted manifest includes lazy 3D chunk, exact hashes and stable repeatable worker', t => {
  const dir = fixture(t);
  const a = generate(dir);
  const expected = Object.keys(original).sort();
  assert.deepEqual(a.manifest.assets.map(a => a.path), expected);
  for (const asset of a.manifest.assets) {
    assert.equal(asset.sha256, sha(original[asset.path]));
    assert.equal(asset.bytes, Buffer.byteLength(original[asset.path]));
  }
  assert.deepEqual(generate(dir), a);
  writeFileSync(join(dir, 'assets/view-C.js'), 'export const name = "changed";');
  const b = generate(dir);
  assert.notEqual(a.manifest.version, b.manifest.version);
  assert.notEqual(a.sw, b.sw);
});

test('rejects symlinks, unknown secret-like assets, and missing index references', t => {
  const dir = fixture(t);
  symlinkSync(join(dir, 'index.html'), join(dir, 'assets/alias.js'));
  assert.match(generate(dir, false).stderr, /symlink/i);
  rmSync(join(dir, 'assets/alias.js'));
  writeFileSync(join(dir, '.env'), 'TOKEN=synthetic');
  assert.match(generate(dir, false).stderr, /unsupported|unsafe/i);
  rmSync(join(dir, '.env'));
  rmSync(join(dir, 'assets/index-A.js'));
  assert.match(generate(dir, false).stderr, /missing/i);
  assert.equal(existsSync(join(dir, 'sw.js')), false);
});

test('worker pre-caches all files, resolves scope navigation and lazy import without network, ignores unrelated requests', async t => {
  const dir = fixture(t);
  const a = generate(dir);
  const h = harness(original);
  h.run(a.sw);
  await h.dispatch('install');
  assert.equal(h.calls.length, Object.keys(original).length);
  assert.deepEqual([...h.stores.values()][0].size, Object.keys(original).length);
  await h.dispatch('activate');
  h.setOffline(true);
  const before = h.calls.length;
  assert.equal(await (await h.request(scope, 'GET', 'navigate')).text(), original['index.html']);
  const lazy = await h.request(scope + 'assets/view-C.js');
  assert.equal(await lazy.text(), original['assets/view-C.js']);
  assert.equal(h.calls.length, before);
  for (const [url, method] of [[scope+'assets/view-C.js','POST'], ['https://outside.invalid/assets/view-C.js','GET'], [scope+'assets/unknown.js','GET'], ['https://test.invalid/other/index.html','GET'], [scope+'assets/view-C.js?other','GET']]) {
    assert.equal(await h.request(url, method), undefined);
  }
  await h.request(scope+'index.html');
  assert.equal(h.calls.length, before);
});

test('failed changed-version install cannot remove active version or cache outside own scope', async t => {
  const dir = fixture(t);
  const old = generate(dir);
  const stores = new Map([['unrelated-cache', new Map()]]);
  const first = harness(original, stores);
  first.run(old.sw);
  await first.dispatch('install');
  await first.dispatch('activate');
  const oldName = [...stores.keys()].find(k => k !== 'unrelated-cache');
  const other = harness(original, stores, 'https://test.invalid/other/');
  other.run(old.sw);
  await other.dispatch('install');
  await other.dispatch('activate');
  const otherName = [...stores.keys()].find(k => !['unrelated-cache', oldName].includes(k));
  assert(otherName);
  writeFileSync(join(dir,'assets/view-C.js'), 'different');
  const changed = generate(dir);
  const broken = harness(original, stores); // old file bytes at same URL: integrity mismatch
  broken.run(changed.sw);
  await assert.rejects(broken.dispatch('install'), /integrity/i);
  assert.deepEqual([...stores.keys()].sort(), ['unrelated-cache', oldName, otherName].sort());
  first.setOffline(true);
  assert.equal(await (await first.request(scope+'assets/view-C.js')).text(), original['assets/view-C.js']);
  const valid = harness({ ...original, 'assets/view-C.js': 'different' }, stores);
  valid.run(changed.sw);
  await valid.dispatch('install');
  assert(stores.has(oldName), 'install must not delete active cache');
  await valid.dispatch('activate');
  assert(!stores.has(oldName));
  assert(stores.has(otherName));
  assert(stores.has('unrelated-cache'));
  valid.setOffline(true);
  assert.equal(await (await valid.request(scope+'assets/view-C.js')).text(), 'different');
});

test('worker refuses HTML fallback masquerading as script, and unknown cache miss is fail-closed', async t => {
  const dir = fixture(t);
  const a = generate(dir);
  const h = harness({ ...original, 'assets/view-C.js': '<html>fallback</html>' });
  h.run(a.sw);
  await assert.rejects(h.dispatch('install'), /integrity|mime/i);
  assert.equal(h.stores.size, 0);
  const ok = harness(original);
  ok.run(a.sw);
  await ok.dispatch('install');
  const store = [...ok.stores.values()][0];
  store.delete(scope + 'assets/view-C.js');
  ok.setOffline(true);
  const unavailable = await ok.request(scope+'assets/view-C.js');
  assert.equal(unavailable.type, 'error');
});
