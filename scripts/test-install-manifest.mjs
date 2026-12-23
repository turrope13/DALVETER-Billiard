import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

const isDist = process.argv.includes('--dist');
const root = resolve(isDist ? 'dist' : 'public');
const read = p => readFileSync(join(root, p));
const manifest = () => JSON.parse(read('manifest.webmanifest'));
const svg = () => read('icons/icon.svg').toString('utf8');
const scopes = ['https://test.invalid/', 'https://test.invalid/games/billiard/'];
const pngSignature = '89504e470d0a1a0a';
const png = path => {
  const bytes = read(path);
  assert.equal(bytes.subarray(0,8).toString('hex'), pngSignature);
  assert.equal(bytes.toString('ascii', 12, 16), 'IHDR');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert.equal(bytes[24], 8, '8-bit channel');
  assert.equal(bytes[25], 2, 'opaque RGB PNG, no alpha channel');
  assert.equal(bytes[28], 0, 'not interlaced');
  let offset=8, chunks=[], foundIend=false;
  while(offset+12<=bytes.length) {
    const n=bytes.readUInt32BE(offset), type=bytes.toString('ascii',offset+4,offset+8);
    assert(offset+n+12<=bytes.length,'complete PNG chunk');
    if(type==='IDAT') chunks.push(bytes.subarray(offset+8,offset+8+n));
    assert.notEqual(type,'tRNS','no hidden transparency');
    if(type==='IEND') { foundIend=true; break; }
    offset+=n+12;
  }
  assert(foundIend&&chunks.length,'complete image');
  const pixels=inflateSync(Buffer.concat(chunks));
  assert.equal(pixels.length,height*(width*3+1),'decoded image row size');
  return {width,height};
};

test('manifest has localized metadata, portable start and scope, and same-scope identity',()=>{
  const m=manifest();
  assert.equal(m.lang,'ru');
  assert(m.name.includes('DALVETER'));
  assert(m.short_name && m.description);
  assert.equal(m.display,'standalone');
  assert.match(m.theme_color,/^#[0-9a-f]{6}$/i);
  assert.match(m.background_color,/^#[0-9a-f]{6}$/i);
  assert.equal(m.start_url,'./');
  assert.equal(m.scope,'./');
  // Relative id resolves against the origin, not manifest path. Omit it so
  // resolved start_url defines an installation's identity at each mount path.
  assert(!('id' in m),'identity must not collide with another same-origin subpath');
  assert(!m.prefer_related_applications && !m.related_applications);
  for (const scope of scopes) {
    const url=new URL('manifest.webmanifest',scope);
    assert.equal(new URL(m.start_url,url).href,scope);
    assert.equal(new URL(m.scope,url).href,scope);
    for(const icon of m.icons) {
      assert.match(icon.src,/^\.\/icons\/icon-[0-9]+\.png$/);
      assert(new URL(icon.src,url).href.startsWith(scope+'icons/'));
    }
  }
});

test('manifest icons are decoded opaque RGB 192 and 512; maskable declared',()=>{
  const m=manifest();
  for (const size of [192,512]) {
    const eligible=m.icons.find(i=>i.sizes===size+'x'+size&&i.type==='image/png'&&i.purpose.split(' ').includes('any'));
    assert(eligible,'required icon '+size);
    assert.deepEqual(png(eligible.src.slice(2)),{width:size,height:size});
  }
  const mask=m.icons.find(i=>i.sizes==='512x512'&&i.purpose.split(' ').includes('maskable'));
  assert(mask,'maskable icon');
  // Same full-bleed original design is safe for any/maskable uses.
  assert.deepEqual(png(mask.src.slice(2)),{width:512,height:512});
});

test('original icon SVG has self-contained vector drawing and fixed safe zone',()=>{
  const image=svg();
  assert.match(image, /viewBox="0 0 512 512"/);
  assert.match(image, /<rect\b[^>]*width="512"[^>]*height="512"/);
  assert.match(image, /<circle\b[^>]*cx="256"[^>]*cy="256"[^>]*r="17[0-9]"/);
  assert.doesNotMatch(image, /<(?:script|foreignObject|image|text)\b|\bhref\s*=|url\(/i);
});

test('HTML links to local Web App Manifest and vector favicon',()=>{
  const html=readFileSync(isDist?'dist/index.html':'index.html','utf8');
  assert.match(html, /<link\b[^>]*rel="manifest"[^>]*href="\.\/manifest\.webmanifest"/);
  assert.match(html, /<link\b[^>]*rel="icon"[^>]*href="\.\/icons\/icon\.svg"/);
});

if(isDist) test('production offline assets cover exactly all served files and preserve icon/manifest hashes',()=>{
  const offline=JSON.parse(read('offline-assets.json'));
  function walk(dir='') {
    return readdirSync(join(root,dir)).flatMap(name=>{
      const path=dir?dir+'/'+name:name;
      return statSync(join(root,path)).isDirectory()?walk(path):[path];
    });
  }
  const names=walk().filter(n=>!['sw.js','offline-assets.json'].includes(n)).sort();
  assert.deepEqual(offline.assets.map(a=>a.path),names);
  for(const a of offline.assets) {
    const bytes=read(a.path);
    assert.equal(a.bytes,bytes.length,a.path);
    assert.equal(a.sha256,createHash('sha256').update(bytes).digest('hex'),a.path);
  }
  for(const path of ['manifest.webmanifest','icons/icon.svg','icons/icon-192.png','icons/icon-512.png']) {
    assert(names.includes(path));
    assert.deepEqual(read(path),readFileSync(join('public',path)));
  }
});
