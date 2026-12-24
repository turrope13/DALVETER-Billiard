import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from "three";
import { BALL_R } from "./physics.ts";
import { HERO_BATCHES } from "./assets/hero-table-data.ts";

type EncodedVectors = { readonly paletteF32LE: string; readonly refsU16LE: string };
function dataView(base64:string) {
  return new DataView(Uint8Array.from(atob(base64), c=>c.charCodeAt(0)).buffer);
}
function uint16(base64:string) {
  const data=dataView(base64),out=new Uint16Array(data.byteLength/2);
  for(let i=0;i<out.length;i++)out[i]=data.getUint16(i*2,true);
  return out;
}
function vectors(data:EncodedVectors,size:number) {
  const palette=dataView(data.paletteF32LE),refs=uint16(data.refsU16LE),out=new Float32Array(refs.length*size);
  for(let i=0;i<refs.length;i++) {
    const offset=refs[i]!*size;
    for(let k=0;k<size;k++)out[i*size+k]=palette.getFloat32((offset+k)*4,true);
  }
  return out;
}

/** Original Night Lodge HERO geometry in world-space metres, 5 static batches.
 * No GLB fetch, MIME changes or lossy quantization. Reuse the table's existing
 * owned felt material (including catalog colour/map) on the cloth/cushion batch. */
export function createHeroTable(feltMat:MeshStandardMaterial) {
  return HERO_BATCHES.map(batch=>{
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new BufferAttribute(vectors(batch.position,3),3));
    geometry.setAttribute("normal",new BufferAttribute(vectors(batch.normal,3),3));
    if ("uv" in batch) geometry.setAttribute("uv",new BufferAttribute(vectors(batch.uv,2),2));
    geometry.setIndex(new BufferAttribute(uint16(batch.indexU16LE),1));
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
    const material=batch.name==="club_felt_and_cushion" ? feltMat : new MeshStandardMaterial({color:batch.color,roughness:batch.roughness,metalness:batch.metalness});
    const mesh=new Mesh(geometry,material);
    mesh.name=batch.name;mesh.castShadow=batch.castShadow;mesh.receiveShadow=batch.receiveShadow;
    return mesh;
  });
}

/** Cloth material and texture are owned by startTable; do not dispose them twice. */
export function disposeHeroNonFeltMaterials(meshes:ReturnType<typeof createHeroTable>,feltMat:MeshStandardMaterial) {
  for(const mesh of meshes) if(mesh.material!==feltMat)mesh.material.dispose();
}

// Only the visual effect anchors change. Keep the existing logical pockets,
// pocketNear, called pocket IDs/rules and shot state exactly as they were.
export const HERO_FLASH_CENTRES = [
  [-1.102,-.542],[1.102,-.542],[-1.102,.542],[1.102,.542],[0,-.5879995],[0,.5879995],
] as const;
// The centre of a corner bowl can lie under the deliberately conservative
// cloth cutout. These off-centre drop points fit a complete ball through the
// actual aperture (verified >R clearance to both exported cloth and bowl).
export const HERO_DROP_TARGETS = [
  [-1.132,-.572],[1.132,-.572],[-1.132,.572],[1.132,.572],[0,-.5879995],[0,.5879995],
] as const;
const SLIDE_DURATION=.18;
/** Render-only pose after the real solver has already marked the ball potted.
 * Horizontal approach remains on the ball-centre plane until inside a verified
 * open aperture, then follows the existing duration-scaled vertical drop. */
export function heroDropPose(x:number,z:number,pocketId:number,t:number) {
  const target=HERO_DROP_TARGETS[pocketId];
  if(!target) return {x,z,y:BALL_R-t*t*.42,shadow:t<.7};
  const a=Math.max(0,Math.min(1,t/SLIDE_DURATION));
  const ease=a*a*(3-2*a);
  const drop=Math.max(0,(t-SLIDE_DURATION)/(1-SLIDE_DURATION));
  return {x:x+(target[0]-x)*ease,z:z+(target[1]-z)*ease,y:BALL_R-drop*drop*.42,shadow:t<SLIDE_DURATION};
}
