import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from "three";
import { TRIM_BATCHES } from "./assets/table-trim-data.ts";

// Generated source is part of the lazy view chunk (no new MIME, async loader or
// network requests). Decode explicitly little-endian, once per table runtime.
function dataView(base64:string) {
  return new DataView(Uint8Array.from(atob(base64), c=>c.charCodeAt(0)).buffer);
}
function float32(base64:string) {
  const data=dataView(base64),out=new Float32Array(data.byteLength/4);
  for(let i=0;i<out.length;i++)out[i]=data.getFloat32(i*4,true);
  return out;
}
function uint16(base64:string) {
  const data=dataView(base64),out=new Uint16Array(data.byteLength/2);
  for(let i=0;i<out.length;i++)out[i]=data.getUint16(i*2,true);
  return out;
}

/** Each call owns its CPU geometry and material; GPU context-loss cleanup keeps
 * attributes available for restoration; only teardown disposes materials. */
export function createTableTrim() {
  return TRIM_BATCHES.map(batch=>{
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new BufferAttribute(float32(batch.positionF32LE),3));
    geometry.setAttribute("normal",new BufferAttribute(float32(batch.normalF32LE),3));
    geometry.setIndex(new BufferAttribute(uint16(batch.indicesU16LE),1));
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
    const material=new MeshStandardMaterial({color:batch.color,roughness:batch.roughness,metalness:batch.metalness});
    const mesh=new Mesh(geometry,material);
    mesh.name=batch.name;mesh.castShadow=batch.castShadow;mesh.receiveShadow=batch.receiveShadow;
    return mesh;
  });
}
