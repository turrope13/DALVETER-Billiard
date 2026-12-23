// Pixel geometry only. All rectangles are relative to the canvas in CSS pixels;
// renderer DPR never changes projection or input coordinates.
export type Rect = readonly [left:number, top:number, right:number, bottom:number];
export const EYE_BACK = .46, EYE_HEIGHT = .145, EYE_FOV = 52;
const FOV = 56, pitch = 80*Math.PI/180, sin = Math.sin(pitch), cos = Math.cos(pitch);
const pad = 4;
export type Overview = { position:[number,number,number]; fov:number; safe:Rect; shiftX:number; shiftY:number; usable:boolean };

/** Maximize the size of the playable rails/pockets, NOT total empty rectangle area.
 * All maximal empty axis-aligned rectangles have top and bottom on a HUD or canvas edge.
 * For each such band, the complement of merged blocked X intervals gives its best candidates.
 * Stable orientation depends only on viewport shape, never cue position or direction. */
export function overviewFrame(w:number,h:number,occluders:readonly Rect[],length:number,width:number):Overview {
  const horizontal=w>=h, f=h*.5/Math.tan(FOV*Math.PI/360);
  const corners:{right:number;up:number;depth:number}[]=[];
  for(const x of [-(length+.22)/2,(length+.22)/2])for(const z of [-(width+.22)/2,(width+.22)/2])for(const y of [-.02,.08]){
    const near=horizontal?z:-x;
    corners.push({right:horizontal?x:z,up:cos*y-sin*near,depth:sin*y+cos*near});
  }
  const clipped=occluders.map(([l,t,r,b])=>[Math.max(0,l),Math.max(0,t),Math.min(w,r),Math.min(h,b)] as Rect)
    .filter(([l,t,r,b])=>l<r&&t<b).sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
  const ys=[...new Set([0,h,...clipped.flatMap(o=>[o[1],o[3]])])].sort((a,b)=>a-b);
  let best=Infinity, bestCenter=Infinity, safe:Rect=[0,0,w,h];
  function consider(l:number,t:number,r:number,b:number) {
    l+=pad;t+=pad;r-=pad;b-=pad;
    if(r-l<1||b-t<1)return;
    const d=Math.max(...corners.map(p=>p.depth+Math.max(Math.abs(p.right)*2*f/(r-l),Math.abs(p.up)*2*f/(b-t))));
    const center=Math.hypot((l+r-w)/2,(t+b-h)/2);
    if(d<best-1e-8||(Math.abs(d-best)<1e-8&&center<bestCenter)){
      best=d;bestCenter=center;safe=[l,t,r,b];
    }
  }
  for(let i=0;i<ys.length-1;i++)for(let j=i+1;j<ys.length;j++){
    const t=ys[i]!,b=ys[j]!;let l=0;
    for(const o of clipped){
      if(o[1]>=b||o[3]<=t)continue;
      if(o[0]>l)consider(l,t,o[0],b);
      l=Math.max(l,o[2]);
    }
    consider(l,t,w,b);
  }
  const usable=Number.isFinite(best);
  if(!usable){consider(0,0,w,h);if(!Number.isFinite(best))best=4;}
  return {position:horizontal?[0,sin*best,cos*best]:[-cos*best,sin*best,0],
    fov:FOV,safe,shiftX:(safe[0]+safe[2]-w)/2,shiftY:(safe[1]+safe[3]-h)/2,usable};
}

/** Lens shift only, no extra eye elevation or FOV change. The cue ball stays in
 * the lower part of the unoccluded area rather than under the power control or footer. */
export function eyeShift(w:number,h:number,[l,t,r,b]:Rect,ballR:number):[number,number]{
  const pitch=Math.atan2(EYE_HEIGHT-.025,EYE_BACK+1.45),f=(h/2)/Math.tan(EYE_FOV*Math.PI/360);
  const up=Math.sin(pitch)*EYE_BACK+Math.cos(pitch)*(ballR-EYE_HEIGHT);
  const depth=Math.cos(pitch)*EYE_BACK-Math.sin(pitch)*(ballR-EYE_HEIGHT);
  return [(l+r-w)/2,t+(b-t)*.64-(h/2-f*up/depth)];
}
