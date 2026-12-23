/** Update the original non-indexed dashed line's fixed Float32 backing stores.
 * Retain all vertices, including unused zero-valued tail, and match Three's
 * cumulative double-precision distance arithmetic (not rounded intermediate sums).
 * Return false when the actual uploaded position bytes would be identical. */
export function updateGuideData(positions:Float32Array,distances:Float32Array,points:readonly number[]):boolean {
  let changed=false;
  for(let i=0;i<points.length;i++){
    const n=Math.fround(points[i]!);
    if(!Object.is(n,positions[i])){positions[i]=n;changed=true;}
  }
  if(!changed)return false;
  let total=0;distances[0]=0;
  for(let i=1;i<distances.length;i++){
    const j=i*3,dx=positions[j]!-positions[j-3]!,dy=positions[j+1]!-positions[j-2]!,dz=positions[j+2]!-positions[j-1]!;
    total+=Math.sqrt(dx*dx+dy*dy+dz*dz);
    distances[i]=total;
  }
  return true;
}
