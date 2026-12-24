import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { stripTypeScriptTypes } from "node:module";
import { FrontSide, Mesh, MeshStandardMaterial, Texture } from "three";
import { BALL_R } from "./physics.ts";

// Independently audited original HERO_v2 GLB SHA256 21823a208574758247cec755aa4681edaacd6de521a156f9ef8b8e3c4f58d2b9.
// Expected hashes are exact exported accessors, not fingerprints of candidate runtime output.
const EXPECTED = [
  {
    "name": "night_walnut",
    "vertices": 672,
    "triangles": 360,
    "pos_sha256": "afc362e4fcea420172a830640d82c8ecf0656b0fbbcd6501b48ab2649e0919f4",
    "norm_sha256": "1d326177c3a13545bc282bae693a2ac4628648e9980f82049c3a67eee7ab9c12",
    "index_sha256": "56fc9050cbd744186b9b2b419f0a87ef4813bc5bb215666351114cac02ad38b0",
    "uv_sha256": null,
    "bounds": [
      -1.2050000429153442,
      0.0,
      -0.6449999809265137,
      1.2050000429153442,
      0.06400000303983688,
      0.6449999809265137
    ]
  },
  {
    "name": "ebonized_apron",
    "vertices": 896,
    "triangles": 480,
    "pos_sha256": "aa5def46bfc91c2b6403e92609253b0ad6e003209b6f257d16910ec890dbf8ad",
    "norm_sha256": "680586c250f062fea6fe9d16e9a1593bced431949d0b9b6a73d9ca24601f3bdf",
    "index_sha256": "0cc60d511eb5f0e2cd986c0738da4bb5ad417149484ab258bacf4e93525d6949",
    "uv_sha256": null,
    "bounds": [
      -1.2599999904632568,
      -0.10999999940395355,
      -0.6899999976158142,
      1.2599999904632568,
      -0.006000000052154064,
      0.6899999976158142
    ]
  },
  {
    "name": "club_felt_and_cushion",
    "vertices": 1044,
    "triangles": 604,
    "pos_sha256": "e2bd3bd49284a0254a057e17ba1de58cfe3943771b1504319fda03c0a32733ba",
    "norm_sha256": "9b9b3433e58daf5358189e53306abe6305d9d38fef17d74c197b5bf626de8386",
    "index_sha256": "df51e3a5dc4508a9582b0e910b08b177aa93e876bf867657bf4e3ed84681ab3a",
    "uv_sha256": "409f9dfff7f970a7a66b784ddbea84abf9bc7e8ddad3828d0f156dc984105421",
    "bounds": [
      -1.159000039100647,
      -0.05000000074505806,
      -0.5989999771118164,
      1.159000039100647,
      0.05900000035762787,
      0.5989999771118164
    ]
  },
  {
    "name": "pocket_leather",
    "vertices": 1338,
    "triangles": 1416,
    "pos_sha256": "a2873e1139e4eab6ff73f67e337763847353881d80c842d811ad4333116d2ea1",
    "norm_sha256": "4d4463d531115dafec988cdedb0e130248c182745713f43be028c33a61e125d1",
    "index_sha256": "79476f2cf34f0a1dca7571bd140e3e1a35892bce41ac215c3effd69b1e2e8f59",
    "uv_sha256": null,
    "bounds": [
      -1.1859999895095825,
      -0.06400000303983688,
      -0.6679995059967041,
      1.1859999895095825,
      -0.014000000432133675,
      0.6679995059967041
    ]
  },
  {
    "name": "satin_brass",
    "vertices": 960,
    "triangles": 456,
    "pos_sha256": "0852feff1e482d0508308f2383bd5158964dc6ba969d075f119ef322aca7472d",
    "norm_sha256": "783306ee42f393f7422790e1165b6e33f2e6536d091150870595dde68a0e7550",
    "index_sha256": "c7a31ca28b11b2e181e02b6e16178626dbdc319aeff4fe80ad0fcb6b0a3bda2e",
    "uv_sha256": null,
    "bounds": [
      -1.194599986076355,
      0.0632999986410141,
      -0.6345999836921692,
      1.194599986076355,
      0.06849999725818634,
      0.6345999836921692
    ]
  }
];
const bytes=(a:ArrayBufferView)=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
const hash=(a:ArrayBufferView)=>createHash("sha256").update(bytes(a)).digest("hex");
const sourceHash=(s:string)=>createHash("sha256").update(s).digest("hex");
const near=(a:number[],b:number[])=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i]!)<1e-6);

test("HERO runtime reconstructs five exact original GLB buffers and retains shared felt material/UV", async()=>{
  assert.ok(existsSync(new URL("./hero-table.ts",import.meta.url)),"missing original HERO factory");
  const {createHeroTable,disposeHeroNonFeltMaterials}=await import("./hero-table.ts");
  const tex=new Texture(),felt=new MeshStandardMaterial({color:"#143e38",map:tex,roughness:.83,metalness:0});
  const meshes=createHeroTable(felt);assert.equal(meshes.length,5);
  let feltCount=0;const disposed=new Map<string,number>();
  for(const [i,mesh] of meshes.entries()){
    const e=EXPECTED[i]!;assert.ok(mesh instanceof Mesh);assert.equal(mesh.name,e.name);
    const g=mesh.geometry,mat=mesh.material;assert.ok(mat instanceof MeshStandardMaterial);assert.equal(mat.side,FrontSide);
    assert.deepEqual(mesh.position.toArray(),[0,0,0]);assert.deepEqual(mesh.scale.toArray(),[1,1,1]);assert.deepEqual(mesh.quaternion.toArray(),[0,0,0,1]);
    const pos=g.getAttribute("position"),normal=g.getAttribute("normal"),index=g.getIndex();assert.ok(index);assert.equal(pos.count,e.vertices);assert.equal(normal.count,e.vertices);assert.equal(index.count,e.triangles*3);assert.ok(index.array instanceof Uint16Array);assert.equal(hash(pos.array),e.pos_sha256);assert.equal(hash(normal.array),e.norm_sha256);assert.equal(hash(index.array),e.index_sha256);
    assert.ok(g.boundingBox&&g.boundingSphere);assert.ok(near([...g.boundingBox.min.toArray(),...g.boundingBox.max.toArray()],e.bounds));
    if(e.uv_sha256){const uv=g.getAttribute("uv");assert.ok(uv);assert.equal(hash(uv.array),e.uv_sha256);assert.equal(mat,felt);assert.equal(mat.map,tex);assert.equal(mat.color.getHexString(),"143e38");assert.equal(mat.roughness,.83);feltCount++;}
    else{assert.equal(g.getAttribute("uv"),undefined);assert.notEqual(mat,felt);}
    assert.equal(mesh.castShadow,e.name==="night_walnut"||e.name==="ebonized_apron");assert.equal(mesh.receiveShadow,e.name!=="satin_brass");
    mat.addEventListener("dispose",()=>disposed.set(e.name,(disposed.get(e.name)??0)+1));g.dispose();
  }
  assert.equal(feltCount,1);disposeHeroNonFeltMaterials(meshes,felt);
  assert.equal(disposed.size,4);assert.ok([...disposed.values()].every(v=>v===1));assert.equal(disposed.get("club_felt_and_cushion"),undefined);
  felt.dispose();tex.dispose();assert.equal(disposed.get("club_felt_and_cushion"),1);
});
test("visual pot animation never begins below felt before reaching original HERO safe cavity target",async()=>{
  assert.ok(existsSync(new URL("./hero-table.ts",import.meta.url)),"missing HERO drop pose");
  const {heroDropPose,HERO_FLASH_CENTRES,HERO_DROP_TARGETS}=await import("./hero-table.ts");
  assert.equal(HERO_FLASH_CENTRES.length,6);assert.equal(HERO_DROP_TARGETS.length,6);
  const c=[[-1.102,-.542],[1.102,-.542],[-1.102,.542],[1.102,.542],[0,-.5879995],[0,.5879995]];
  for(let i=0;i<6;i++){
    const start=c[i]!;assert.ok(near([...HERO_FLASH_CENTRES[i]!],start));
    const p0=heroDropPose(start[0]!,start[1]!,i,0);assert.deepEqual([p0.x,p0.y,p0.z],[start[0],BALL_R,start[1]]);
    const approach=heroDropPose(start[0]!,start[1]!,i,.09);assert.equal(approach.y,BALL_R);assert.equal(approach.shadow,true);
    const p1=heroDropPose(start[0]!,start[1]!,i,.18);assert.ok(near([p1.x,p1.z],[...HERO_DROP_TARGETS[i]!]));assert.equal(p1.y,BALL_R);assert.equal(p1.shadow,false);
    const p2=heroDropPose(start[0]!,start[1]!,i,.5);assert.ok(near([p2.x,p2.z],[...HERO_DROP_TARGETS[i]!]));assert.ok(p2.y<BALL_R);assert.equal(p2.shadow,false);
  }
  const unknown=heroDropPose(.4,.1,-1,.3);assert.deepEqual([unknown.x,unknown.z],[.4,.1]);assert.ok(unknown.y<BALL_R);
});
test("player-facing HERO install replaces old slabs, trim, holes and preserves legacy pocket logic",()=>{
  const s=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
  assert.match(s,/const heroTable = createHeroTable\(feltMat\);\s*scene\.add\(\.\.\.heroTable\);/);
  assert.doesNotMatch(s,/createTableTrim\(|new THREE\.BoxGeometry\(TABLE_L, 0\.05, TABLE_W\)|const hole = new THREE\.Mesh\(new THREE\.CylinderGeometry/);
  const points=s.slice(s.indexOf("  const pockets = ["),s.indexOf("  const flashes:",s.indexOf("  const pockets = [")));
  const lookup=s.slice(s.indexOf("  function pocketNear("),s.indexOf("  function clearTrails(",s.indexOf("  function pocketNear(")));
  assert.equal(sourceHash(points),"b30edf1def330d0dc4324a80ca755ae000592f70c963ee25b6432f167c3425cd");assert.equal(sourceHash(lookup),"f6ba578f4d346e0be2642dd81cb4e1563f89908c43119eca599a20aad30464ef");
  assert.match(s,/flashes\.push\(\{ mesh: flash, life: 0 \}\)/);assert.match(s,/const drop = heroDropPose\(b\.x, b\.z, pocketNear\(b\.x, b\.z\), t\)/);
});

// Exercise actual production visual sync callback on a real position ledger;
// no WebGL claim. Verify potted physics snapshot/replay bookkeeping is untouched.
test("real syncBalls potted render moves only visual meshes; replay hides them without advancing drop",async()=>{
  const {heroDropPose,HERO_FLASH_CENTRES,HERO_DROP_TARGETS}=await import("./hero-table.ts");
  const source=readFileSync(new URL("./view.ts",import.meta.url),"utf8"),a=source.indexOf("  function syncBalls("),b=source.indexOf("  function juiceFromShot(",a);assert.ok(a>=0&&b>a);
  const code=stripTypeScriptTypes(source.slice(a,b));
  const make=new Function("heroDropPose","BALL_R","id","x","z",`
    let phase="aim";const dropping=new Map(),balls=[{id:0,x,z,vx:0,vz:0,spin:0,follow:0,potted:true}];
    const pocketNear=()=>id,quad=()=>({visible:true,position:{xyz:null,set(...v){this.xyz=v}},quaternion:{premultiply(){}}});
    const ballMeshes=[quad()],shadowMeshes=[quad()];
    ${code}
    return {tick:syncBalls,mode:p=>{phase=p;},snapshot:()=>({ball:{...balls[0]},drop:dropping.get(0),py:ballMeshes[0].position.xyz,shadow:shadowMeshes[0].visible,show:ballMeshes[0].visible,phase})};
  `);
  for(let id=0;id<6;id++){
    const start=HERO_FLASH_CENTRES[id]!,f=make(heroDropPose,BALL_R,id,...start),original=f.snapshot().ball;
    f.tick(.09);let q=f.snapshot();assert.equal(q.py[1],BALL_R);assert.equal(q.shadow,true);assert.deepEqual(q.ball,original);
    f.mode("replay");f.tick(.55);q=f.snapshot();assert.equal(q.drop,.09);assert.equal(q.show,false);assert.equal(q.shadow,false);assert.deepEqual(q.ball,original);
    f.mode("aim");f.tick(.09);q=f.snapshot();assert.ok(near([q.py[0],q.py[2]],[...HERO_DROP_TARGETS[id]!]));assert.equal(q.py[1],BALL_R);assert.equal(q.shadow,false);assert.deepEqual(q.ball,original);
    f.tick(.82);q=f.snapshot();assert.equal(q.show,false);assert.equal(q.drop,1);assert.deepEqual(q.ball,original);
  }
});

// Flush branding deliberately lies on the upper head rail, outside the physical playing field.
test("HERO marking is a fitted head-rail plane, not a freestanding side sign",()=>{
  const s=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
  assert.match(s,/new THREE\.PlaneGeometry\(0\.28, 0\.042\)/);
  assert.match(s,/plaque\.position\.set\(-1\.165, 0\.0652, 0\)/);
  assert.doesNotMatch(s,/new THREE\.BoxGeometry\(0\.62, 0\.01, 0\.16\)/);
  assert.ok(1.165-.042/2>1.12+.016 && 1.165+.042/2<1.193-.0016);
  assert.equal((s.match(/plaqueMap\.dispose\(\)/g)??[]).length,1);
  assert.equal((s.match(/plaque\.material\.dispose\(\)/g)??[]).length,1);
  assert.match(s,/plaque\.geometry\.dispose\(\)/);
});
