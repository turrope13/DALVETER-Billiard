import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { MATERIAL_TILE_SIZE as size, materialTilePixels, NIGHT_LODGE, displayFeltColor } from "./night-lodge-materials.ts";

function stats(data: Uint8ClampedArray) {
  let min=255,max=0,sum=0,sum2=0,interiorJump=0,seamJump=0;
  const val=(x:number,y:number)=>data[(y*size+x)*4]!;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const n=val(x,y),i=(y*size+x)*4;
    assert.equal(data[i+1],n);assert.equal(data[i+2],n);assert.equal(data[i+3],255);
    min=Math.min(min,n);max=Math.max(max,n);sum+=n;sum2+=n*n;
    if(x+1<size)interiorJump=Math.max(interiorJump,Math.abs(n-val(x+1,y)));
    if(y+1<size)interiorJump=Math.max(interiorJump,Math.abs(n-val(x,y+1)));
    if(x===0)seamJump=Math.max(seamJump,Math.abs(n-val(size-1,y)));
    if(y===0)seamJump=Math.max(seamJump,Math.abs(n-val(x,size-1)));
  }
  const mean=sum/(size*size),sd=Math.sqrt(sum2/(size*size)-mean*mean);
  return {min,max,mean,sd,interiorJump,seamJump};
}
const sha=(data:Uint8ClampedArray)=>createHash("sha256").update(data).digest("hex");
test("tiles are bounded 256x256 opaque grayscale, deterministic, and independent of gameplay RNG", ()=>{
  const original=Math.random;Math.random=()=>{throw Error("No global RNG in materials")};
  try {
    for(const kind of ["cloth","floor"] as const){
      const a=materialTilePixels(kind),b=materialTilePixels(kind);
      assert.equal(a.length,256*256*4);assert.deepEqual(a,b);assert.notEqual(a,b);
      const s=stats(a);assert.ok(s.min>=195&&s.max<=235,JSON.stringify(s));
      assert.ok(s.sd>=1&&s.sd<6,JSON.stringify(s));
      assert.ok(s.seamJump<=s.interiorJump+3,JSON.stringify(s));
    }
  } finally {Math.random=original}
});
test("cloth removes the old high-contrast diagonal texture without becoming a uniform plane", ()=>{
  const s=stats(materialTilePixels("cloth"));
  assert.ok(s.mean>=213&&s.mean<=219);
  assert.ok(s.max-s.min>=7&&s.max-s.min<20);
  assert.ok(s.interiorJump<=9&&s.seamJump<=9);
});
test("floor map has its own subdued grain and plank edges, not the table weave", ()=>{
  const floor=materialTilePixels("floor"),cloth=materialTilePixels("cloth"),s=stats(floor);
  assert.notEqual(sha(floor),sha(cloth));
  assert.ok(s.mean>=214&&s.mean<=225);
  assert.ok(s.max-s.min>=12&&s.max-s.min<=32);
  assert.ok(s.interiorJump<=16&&s.seamJump<=16);
});
test("visual palette preserves chosen catalog felts and dielectric phenolic balls", ()=>{
  assert.equal(displayFeltColor("club","#0c6a45"),NIGHT_LODGE.clubFelt);
  assert.equal(displayFeltColor("tournament","#0d4f86"),"#0d4f86");
  assert.equal(displayFeltColor("burgundy","#722433"),"#722433");
  assert.equal(displayFeltColor("midnight","#143e38"),"#143e38");
  assert.equal(NIGHT_LODGE.ballMetalness,0);
  assert.ok(NIGHT_LODGE.cueBallRoughness>0.15&&NIGHT_LODGE.objectBallRoughness<0.3);
});


/** Input sRGB diagnostics only; actual ACES/WebGL visibility has a separate A/B gate. */
function relativeLuminance(color: string) {
  const rgb = [1,3,5].map(i => Number.parseInt(color.slice(i,i+2),16) / 255);
  return rgb.map(v => v <= .04045 ? v / 12.92 : ((v+.055)/1.055)**2.4)
    .reduce((sum,v,i) => sum + v * [.2126,.7152,.0722][i]!, 0);
}
function contrast(a: string, b: string) {
  const p=relativeLuminance(a),q=relativeLuminance(b);
  return (Math.max(p,q)+.05)/(Math.min(p,q)+.05);
}
test("Light Club raises surrounding and cloth input luminance without losing ivory/gold separation", () => {
  const base={background:"#0d1513",floor:"#261f19",cloth:"#0d5f43"};
  const background=relativeLuminance(NIGHT_LODGE.background),floor=relativeLuminance(NIGHT_LODGE.floor),felt=relativeLuminance(NIGHT_LODGE.clubFelt);
  assert.ok(background>=3*relativeLuminance(base.background)&&background<=.055,"brighter but subdued background");
  assert.ok(floor>=4*relativeLuminance(base.floor)&&floor<=.12,"warmer light neutral floor, not whitewashed wood");
  assert.ok(felt>=1.10*relativeLuminance(base.cloth)&&felt<=1.35*relativeLuminance(base.cloth),"moderately brighter emerald input; actual light gain checked in matched browser");
  assert.ok(contrast("#f3e6c8",NIGHT_LODGE.clubFelt)>=4.75,"ivory input contrast guard");
  assert.ok(contrast("#f3eee1",NIGHT_LODGE.clubFelt)>=5,"white input contrast guard");
  assert.ok(contrast("#d4b36a",NIGHT_LODGE.clubFelt)>=3,"restrained gold input distinction");
  assert.ok(contrast("#f3e6c8",NIGHT_LODGE.background)>=9,"readable ivory against lighter scene background");
});
test("Light Club uses only bounded existing-light parameters and preserves physical material inputs", () => {
  assert.ok(NIGHT_LODGE.environmentIntensity>=.24&&NIGHT_LODGE.environmentIntensity<=.32);
  assert.ok(NIGHT_LODGE.hemiIntensity>=.45&&NIGHT_LODGE.hemiIntensity<=.58);
  assert.ok(NIGHT_LODGE.keyIntensity>=19.2&&NIGHT_LODGE.keyIntensity<=20.2);
  assert.ok(NIGHT_LODGE.fillIntensity>=2.1&&NIGHT_LODGE.fillIntensity<=2.6);
  assert.ok(NIGHT_LODGE.rimIntensity>=1.9&&NIGHT_LODGE.rimIntensity<=2.4);
  assert.deepEqual([NIGHT_LODGE.floorRoughness,NIGHT_LODGE.clothRoughness,NIGHT_LODGE.cueBallRoughness,NIGHT_LODGE.objectBallRoughness,NIGHT_LODGE.ballMetalness],[.84,.90,.21,.24,0]);
  assert.equal(sha(materialTilePixels("cloth")),"6810d8ff0a3cc2ee7e5a4e773ec3b621e494f8ea51be2e7dc49f2288d50f4a7a");
  assert.equal(sha(materialTilePixels("floor")),"9522b96d9e511c40d49b8e0b79d9170973af5f9345236b7c6a90fda06b96981a");
});
