/** Per-page renderer work budgets. These are engineering limits, not FPS predictions.
 * Only an explicit menu selection engages a budget; the standard path stays intact. */
export type GraphicsTier = "low" | "medium" | "high";
export type MenuQuality = "standard" | "adaptive" | GraphicsTier;
export const isMenuQuality = (value: unknown): value is MenuQuality =>
  value === "standard" || value === "adaptive" || value === "low" || value === "medium" || value === "high";
const valid = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const tiers = {
  low:    { dpr:1,    pixels:1_000_000, shadow:0 },
  medium: { dpr:1.25, pixels:2_500_000, shadow:512 },
  high:   { dpr:1.75, pixels:4_000_000, shadow:1024 },
} as const;
type GlProbe = Pick<WebGL2RenderingContext, "MAX_RENDERBUFFER_SIZE" | "MAX_TEXTURE_SIZE" | "MAX_VIEWPORT_DIMS" | "isContextLost" | "getParameter">;
export function readGlBudgetLimit(gl: GlProbe): number | null {
  if(gl.isContextLost())return null;
  try {
    const render=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), texture=gl.getParameter(gl.MAX_TEXTURE_SIZE), viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if(gl.isContextLost() || !valid(render) || !valid(texture) || !(viewport instanceof Int32Array) || !valid(viewport[0]) || !valid(viewport[1]))return null;
    return Math.min(render,texture,viewport[0],viewport[1]);
  } catch {return null;}
}
type Environment = {width:number;height:number;devicePixelRatio:number;logicalCores:number;limit:number|null};
export function createQualitySession(choice:Exclude<MenuQuality,"standard">, env:Environment) {
  const {width,height,limit,logicalCores}=env;
  if(!valid(width)||!valid(height)||!valid(limit))return null;
  const short=Math.min(width,height), known=valid(logicalCores);
  const tier:GraphicsTier=choice!=="adaptive"?choice:short<=360 || (known && logicalCores<4)?"low":short>=700 && known && logicalCores>=6?"high":"medium";
  const config=tiers[tier], shadowMapSize=limit>=config.shadow ? config.shadow : 0;
  let currentLimit=limit;
  function plan(w:number,h:number,dpr:number,restoredLimit:number|null=currentLimit) {
    if(!valid(w)||!valid(h)||!valid(restoredLimit)||restoredLimit<shadowMapSize)return null;
    const nativeDpr=Number.isFinite(dpr)&&dpr>0?dpr:1;
    let ratio=Math.min(nativeDpr,config.dpr,Math.sqrt(config.pixels/w/h),restoredLimit/w,restoredLimit/h);
    const fits=()=>Math.floor(w*ratio)*Math.floor(h*ratio)<=config.pixels && Math.floor(w*ratio)<=restoredLimit && Math.floor(h*ratio)<=restoredLimit;
    if(!fits())ratio*=1-4*Number.EPSILON;
    if(!fits() || Math.floor(w*ratio)<1 || Math.floor(h*ratio)<1)return null;
    currentLimit=restoredLimit;
    return ratio;
  }
  if(plan(width,height,env.devicePixelRatio)===null)return null;
  return {tier,shadowMapSize,plan} as const;
}

/** Restore only the in-memory radio/selector choice when a new idle runtime is
 * created in the same page. New context/canvas limits must be measured anew.
 * If no valid budget can be created, the effective selection is Standard. */
export function initializeMenuQuality(choice:unknown, env:Omit<Environment,"limit">, readLimit:()=>number|null) {
  if (!isMenuQuality(choice) || choice==="standard") return {choice:"standard" as const,session:null};
  const session=createQualitySession(choice,{...env,limit:readLimit()});
  return session ? {choice,session} : {choice:"standard" as const,session:null};
}

/** Three render targets retain disposal listeners from the GL generation that made
 * them. Drop them while that context is natively lost, never on a restored context.
 * Retain the LightShadow config/camera; Three allocates its own new texture on render. */
export function releaseLostShadow(shadow:{map:unknown;mapPass:unknown;dispose:()=>void}, nativeLost:boolean) {
  if (!nativeLost || (!shadow.map && !shadow.mapPass)) return;
  shadow.dispose();
  shadow.map=null;
  shadow.mapPass=null;
}
