/** Original, deterministic visual-only materials. No network, physics state,
 * user profile, random values, geometry or per-frame work. Light Club art direction:
 * brighter natural emerald and warm neutral surroundings; actual ACES/WebGL
 * screenshots remain the real visual gate, not these input colours alone. */
export const NIGHT_LODGE = Object.freeze({
  background: "#283932",
  floor: "#5c5144",
  clubFelt: "#116647",
  environmentIntensity: 0.27,
  sky: 0xe9f1eb,
  ground: 0x57534a,
  hemiIntensity: 0.46,
  key: 0xffefd8,
  keyIntensity: 19.4,
  fill: 0xf1d6b8,
  fillIntensity: 2.2,
  rim: 0xc9e0db,
  rimIntensity: 2.15,
  floorRoughness: 0.84,
  clothRoughness: 0.90,
  cueBallRoughness: 0.21,
  objectBallRoughness: 0.24,
  ballMetalness: 0,
});
/** Preserve every purchased felt hue; change only the default club look. */
export function displayFeltColor(id: string, catalogColor?: string): string {
  return id === "club" ? NIGHT_LODGE.clubFelt : catalogColor ?? NIGHT_LODGE.clubFelt;
}
export const MATERIAL_TILE_SIZE = 256;
export type MaterialTile = "cloth" | "floor";

function hash01(x: number, y: number, seed: number): number {
  let n = (Math.imul(x+seed,0x45d9f3b) ^ Math.imul(y+seed,0x119de1f3))|0;
  n = Math.imul(n^(n>>>16),0x7feb352d);
  n = Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/0xffffffff;
}
const wrap = (value: number, period: number) => ((value % period)+period)%period;
const smooth = (t: number) => t*t*(3-2*t);
const mix = (a: number,b: number,t: number) => a+(b-a)*t;

/** Periodic smooth noise; all cells are sampled in a wrapped grid so opposite
 * texture edge gradients follow the same design as the interior. */
function periodicNoise(x:number,y:number,nx:number,ny:number,seed:number):number {
  const size=MATERIAL_TILE_SIZE;
  const u=x*nx/size,v=y*ny/size;
  const ix=Math.floor(u),iy=Math.floor(v),fx=smooth(u-ix),fy=smooth(v-iy);
  const a=hash01(wrap(ix,nx),wrap(iy,ny),seed),b=hash01(wrap(ix+1,nx),wrap(iy,ny),seed);
  const c=hash01(wrap(ix,nx),wrap(iy+1,ny),seed),d=hash01(wrap(ix+1,nx),wrap(iy+1,ny),seed);
  return mix(mix(a,b,fx),mix(c,d,fx),fy);
}

const weave = [-1,-0.4,1,0.4] as const;
function clothValue(x:number,y:number):number {
  // Subtle alternating weave and short nap, not a bright diagonal screen pattern.
  const thread=(((x>>>2)+(y>>>2))&1) ? weave[x&3]! : weave[y&3]!;
  const nap=(periodicNoise(x,y,8,8,41)-0.5)*7+(periodicNoise(x,y,32,16,19)-0.5)*3;
  const micro=(hash01(x,y,94)-0.5)*2.8;
  return 216+nap+1.6*thread+micro;
}
function floorValue(x:number,y:number):number {
  // Smoked-oak tonal map: eight subtle plank lanes, elongated grain, staggered ends.
  // The actual warm hue comes from the material; the map stays neutral.
  const lane=x>>>5, across=x&31;
  const offset=Math.floor(hash01(lane,1,67)*MATERIAL_TILE_SIZE);
  const along=wrap(y+offset,MATERIAL_TILE_SIZE);
  const side=Math.min(across,32-across),end=Math.min(along,MATERIAL_TILE_SIZE-along);
  const seam=(side===0?8:side===1?3:0)+(end===0?5:end===1?2:0);
  const laneTone=(hash01(lane,0,85)-0.5)*6;
  const grain=(periodicNoise(x,y,64,4,91)-0.5)*7+(periodicNoise(x,y,8,4,37)-0.5)*4;
  return 221+laneTone+grain+(hash01(x,y,5)-0.5)*2-seam;
}

export function materialTilePixels(kind: MaterialTile): Uint8ClampedArray {
  const size=MATERIAL_TILE_SIZE,pixels=new Uint8ClampedArray(size*size*4);
  const value=kind==="cloth"?clothValue:floorValue;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,v=Math.round(value(x,y));
    pixels[i]=v;pixels[i+1]=v;pixels[i+2]=v;pixels[i+3]=255;
  }
  return pixels;
}
