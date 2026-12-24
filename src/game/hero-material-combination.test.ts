import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MeshStandardMaterial, Texture } from "three";
import { createHeroTable, disposeHeroNonFeltMaterials } from "./hero-table.ts";
import { NIGHT_LODGE, displayFeltColor } from "./night-lodge-materials.ts";
import { FELTS } from "./store.ts";

test("Night Lodge catalog colour/map stay owned by view and shared HERO cloth/cushion",()=>{
  const tex=new Texture();tex.repeat.set(4,2);const felt=new MeshStandardMaterial({color:NIGHT_LODGE.clubFelt,map:tex,roughness:NIGHT_LODGE.clothRoughness,metalness:0});
  const meshes=createHeroTable(felt),cloth=meshes.find(x=>x.name==="club_felt_and_cushion")!;assert.equal(cloth.material,felt);assert.equal(cloth.material.map,tex);assert.ok(cloth.geometry.getAttribute("uv"));
  for(const item of FELTS){const expected=displayFeltColor(item.id,item.color);felt.color.set(expected);assert.equal(cloth.material.color.getHexString(),expected.slice(1));assert.equal(cloth.material.map,tex);assert.deepEqual(tex.repeat.toArray(),[4,2]);}
  let feltDisposes=0,texDisposes=0;felt.addEventListener("dispose",()=>feltDisposes++);tex.addEventListener("dispose",()=>texDisposes++);
  for(const mesh of meshes)mesh.geometry.dispose();disposeHeroNonFeltMaterials(meshes,felt);assert.equal(feltDisposes,0);assert.equal(texDisposes,0);
  tex.dispose();felt.dispose();assert.equal(feltDisposes,1);assert.equal(texDisposes,1);
});
test("semantic merge preserves the approved material/lighting and final teardown ownership",()=>{
  const s=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
  assert.match(s,/const clothTexture = materialMap\("cloth", 4, 2, 8\)/);assert.match(s,/map: clothTexture/);assert.match(s,/feltMat\.color\.set\(displayFeltColor\(id, item\?\.color\)\)/);
  assert.match(s,/const heroTable = createHeroTable\(feltMat\)/);assert.match(s,/const floorTexture = materialMap\("floor", 6, 6, 4\)/);
  const a=s.indexOf("  function disposeExplicitGeometries()"),b=s.indexOf("  function pauseGraphics()",a);assert.ok(a>=0&&b>a);const loss=s.slice(a,b);assert.match(loss,/for \(const mesh of heroTable\) mesh\.geometry\.dispose\(\)/);assert.doesNotMatch(loss,/material\.dispose|Texture\.dispose|feltMat\.dispose/);
  assert.equal((s.match(/clothTexture\.dispose\(\)/g)??[]).length,1);assert.equal((s.match(/feltMat\.dispose\(\)/g)??[]).length,1);assert.equal((s.match(/floorTexture\.dispose\(\)/g)??[]).length,1);assert.equal((s.match(/floor\.material\.dispose\(\)/g)??[]).length,1);assert.doesNotMatch(s,/feltMat\.map\?\.dispose/);assert.match(s,/disposeHeroNonFeltMaterials\(heroTable, feltMat\)/);
});
