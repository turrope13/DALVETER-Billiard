/** Test-only host replay of actual byte-pinned C16 bundled module worker.
 * This VM executes the exact worker message handler, NOT Android WebView or
 * actual browser/game-owned Worker transport. No production fixture injection.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dist=resolve(process.argv[2]||resolve(root,'web-work/dist-android'));
const pin=JSON.parse(readFileSync(resolve(root,'native-dist-pin.json'),'utf8'));
const probe=readFileSync(resolve(root,'android/app/src/androidTest/assets/runtime-probe.js'),'utf8');
const manifestRaw=readFileSync(resolve(dist,'offline-assets.json'));
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(hash(manifestRaw),pin.manifest_sha256);
const manifest=JSON.parse(manifestRaw);assert.equal(manifest.version,pin.version);assert.equal(manifest.assets.length,pin.native_asset_count);
const entry=manifest.assets.find(a=>a.path===pin.ai_worker_path);assert.ok(entry&&probe.includes('./'+entry.path));
const worker=readFileSync(resolve(dist,entry.path));assert.equal(hash(worker),entry.sha256);assert.equal(entry.sha256,pin.ai_worker_sha256);
for(const a of manifest.assets)assert.ok(a.path==='index.html'?probe.includes('/index.html'):probe.includes(`'${a.path}'`),`stale test route ${a.path}`);
const declarations=['known','directPositions','directBalls','directOriginal'].map(name=>{const line=probe.split('\n').find(x=>x.startsWith('  const '+name+'='));assert.ok(line);return line;});
const fixture=runInNewContext(declarations.join('\n')+'\n({known,directBalls,directOriginal})',{}, {timeout:1000});
let handler;const output=[];
runInNewContext(worker.toString('utf8'),{self:{addEventListener:(type,fn)=>{assert.equal(type,'message');handler=fn;},postMessage:x=>output.push(x)}},{timeout:2000});assert.equal(typeof handler,'function');
handler({data:{type:'search',id:7001,level:'soft',balls:fixture.known}});
const legacy=output[0];assert.equal(legacy.type,'result');assert.equal(legacy.id,7001);assert.equal(legacy.result.status,'found');assert.equal(legacy.result.attempts,8);assert.equal(legacy.result.ticks,1054);assert.equal(legacy.result.plan.place,null);assert.ok(Math.abs(legacy.result.plan.angle-0.6493495609228631)<1e-10);assert.ok(Math.abs(legacy.result.plan.power-.5249999999999999)<1e-10);
handler({data:{type:'verify-direct',id:7003,level:'sharp',balls:fixture.directBalls,original:fixture.directOriginal}});
const direct=output[1];assert.equal(direct.type,'verified-direct-result');assert.equal(direct.id,7003);assert.equal(direct.result.status,'found');assert.equal(direct.result.attempts,4);assert.equal(direct.result.ticks,434);assert.equal(direct.result.plan.place,null);assert.ok(Math.abs(direct.result.plan.angle+3.0791283767502464)<1e-10);assert.ok(Math.abs(direct.result.plan.power-.5830000000000001)<1e-10);
handler({data:{type:'search',id:7002,balls:[],level:'invalid'}});assert.equal(output[2].id,7002);assert.equal(output[2].type,'error');
handler({data:{type:'verify-direct',id:7004,level:'club',balls:fixture.directBalls,original:fixture.directOriginal}});assert.equal(output[3].id,7004);assert.equal(output[3].type,'error');assert.equal(output.length,4);
console.log(JSON.stringify({kind:'HOST_VM_ACTUAL_C16_BUNDLE_NOT_WEBVIEW',worker_sha256:entry.sha256,legacy:legacy.result,direct:direct.result,malformed_rejected:2,route_pins:manifest.assets.length},null,2));
