// Original palette: each numbered stripe shares its paired solid's hue.
const HUES = ["#e2b423","#2c62d6","#d04545","#7044b8","#e37a2e","#1f8f4c","#8a3a32","#141414"] as const;
export function ballTint(id:number):string {
  if(!Number.isInteger(id)||id<1||id>15)return "#ccc";
  const solid=id>8?id-8:id;
  return HUES[solid-1]??"#ccc";
}

// The number decals center on ±X in SphereGeometry's equatorial UVs.
// At rack reset, tilt one toward the upper/head-facing hemisphere. Ball meshes
// still roll normally on the visual quaternion; no physics state is changed.
// q = rotationZ(120°) * rotationX(-90°), with label text up along world -Z.
const sin60=Math.sin(Math.PI/3), cos60=Math.cos(Math.PI/3), sin45=Math.SQRT1_2, cos45=Math.SQRT1_2;
export const RACK_MARK_QUATERNION=Object.freeze([-cos60*sin45,-sin60*sin45,sin60*cos45,cos60*cos45] as const);
