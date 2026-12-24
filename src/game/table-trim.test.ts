import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { FrontSide, Mesh, MeshStandardMaterial } from "three";

// Expected values come from the independently parsed Blender GLB (SHA256 012306f2841b0779ddd95ed58f3de17842a534737d23b1ee862df926578e60cf),
// not from the runtime TS data module. CPU test only; real Chromium capture is a separate gate.
const EXPECTED = [
  { name: "walnut", vertices: 672, triangles: 360, shadow: true, hash: "82c23f742bb44deb0ab08dd44df3d4a0a00a6e4d7a9de69e6d2374c0d28c8f93", min:[-1.205,0,-.645], max:[1.205,.064,.645], color:"#4a2e1c", rough:.55, metal:.08 },
  { name: "ebonized_wood", vertices: 112, triangles: 60, shadow: true, hash: "5d88d58a109fb656cffde1cbce7c0ad0e16849c867b5dfccb4312768aea6d472", min:[-1.3,-.11,-.74], max:[1.3,-.03,.74], color:"#2a1a12", rough:.70, metal:.05 },
  { name: "satin_brass", vertices: 1422, triangles: 2016, shadow: false, hash: "cade24208ee91102817b7a94bbd820058c407f9e51af8799327f5298fb011304", min:[-1.212,.002,-.652], max:[1.212,.0729,.652], color:"#c6a15b", rough:.32, metal:.72 },
];
test("Blender trim creates three original bounded geometry batches with exact exported buffers", async()=>{
  assert.ok(existsSync(new URL("./table-trim.ts", import.meta.url)), "missing Blender trim mesh factory");
  const {createTableTrim} = await import("./table-trim.ts");
  const meshes = createTableTrim();
  assert.equal(meshes.length,3); const bytes = (a:ArrayBufferView)=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
  for(const [i,mesh] of meshes.entries()){
    const e=EXPECTED[i]!; assert.ok(mesh instanceof Mesh); assert.equal(mesh.name,e.name);
    const g=mesh.geometry,mat=mesh.material; assert.ok(mat instanceof MeshStandardMaterial);
    assert.equal(mat.side,FrontSide);assert.equal(mat.color.getHexString(),e.color.slice(1));assert.equal(mat.roughness,e.rough);assert.equal(mat.metalness,e.metal);
    assert.equal(mesh.castShadow,e.shadow);assert.equal(mesh.receiveShadow,e.shadow);
    assert.deepEqual(mesh.position.toArray(),[0,0,0]);assert.deepEqual(mesh.scale.toArray(),[1,1,1]);assert.deepEqual(mesh.quaternion.toArray(),[0,0,0,1]);
    const p=g.getAttribute("position"),n=g.getAttribute("normal"),index=g.getIndex();assert.ok(index);assert.equal(p.count,e.vertices);assert.equal(n.count,e.vertices);assert.equal(index.count,e.triangles*3);assert.ok(index.array instanceof Uint16Array);
    assert.equal(createHash("sha256").update(bytes(p.array)).update(bytes(n.array)).update(bytes(index.array)).digest("hex"), e.hash);
    assert.ok(g.boundingBox&&g.boundingSphere);assert.ok(g.boundingSphere.radius>0);
    for(const [dim,v] of g.boundingBox.min.toArray().entries())assert.ok(Math.abs(v-e.min[dim]!)<1e-6,`min ${e.name} ${dim} ${v}`);
    for(const [dim,v] of g.boundingBox.max.toArray().entries())assert.ok(Math.abs(v-e.max[dim]!)<1e-6,`max ${e.name} ${dim} ${v}`);
    g.dispose();mat.dispose();
  }
});
test("view installs the three Blender batches but preserves independent pocket holes and dynamic flashes",()=>{
  const s=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
  assert.match(s,/const tableTrim = createTableTrim\(\);\s*scene\.add\(\.\.\.tableTrim\);/);
  assert.doesNotMatch(s,/function addBox\(|new THREE\.TorusGeometry\(r! \+ 0\.004|new THREE\.OctahedronGeometry\(0\.014/);
  assert.match(s,/const hole = new THREE\.Mesh\(new THREE\.CylinderGeometry/);assert.match(s,/flashes\.push\(\{ mesh: flash, life: 0 \}\)/);
});
