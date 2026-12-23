import type { Ball } from "./physics.ts";
import type { Phase } from "./store.ts";
export function canReplayFrom(phase: Phase | "stroke", turn: "you" | "rival"): boolean { return phase === "aim" && turn === "you"; }
export type ReplaySample={id:number;x:number;z:number;potted:boolean};
export type ReplayFrame={tick:number;samples:ReplaySample[];key:boolean};
export type ReplayTape=ReplayFrame[];
const MAX_FRAMES=200,SAMPLE_EVERY_TICKS=16;
export function capture(balls:readonly Ball[]):ReplaySample[]{return balls.map(({id,x,z,potted})=>({id,x,z,potted}));}
export function recordFrame(tape:ReplayTape,balls:readonly Ball[],tick:number,terminal=false):void{
 const last=tape[tape.length-1];
 if(!Number.isSafeInteger(tick)||tick<0||(last&&tick<last.tick))throw new RangeError('Replay ticks must be nondecreasing nonnegative integers');
 const changed=!!last&&balls.some(ball=>{const prev=last.samples.find(s=>s.id===ball.id);return !prev||prev.potted!==ball.potted});
 const key=!last||changed||terminal;
 if(!key&&tick%SAMPLE_EVERY_TICKS!==0)return;
 const frame={tick,samples:capture(balls),key};
 if(last&&tick===last.tick){tape[tape.length-1]={...frame,key:key||last.key};return;}
 tape.push(frame);if(tape.length<=MAX_FRAMES)return;
 let remove=-1,smallestSpan=Infinity;
 for(let i=1;i<tape.length-1;i++){if(tape[i]!.key)continue;const span=tape[i+1]!.tick-tape[i-1]!.tick;if(span<smallestSpan){smallestSpan=span;remove=i;}}
 // Pathological all-key input is outside physical shot; always preserve endpoints.
 tape.splice(remove===-1?1:remove,1);
}
function bracket(tape:ReplayTape,t:number){
 const first=tape[0],last=tape[tape.length-1];if(!first||!last)return null;
 const target=first.tick+Math.min(1,Math.max(0,t))*(last.tick-first.tick);
 let i=tape.findIndex(f=>f.tick>=target);if(i===-1)i=tape.length-1;
 const right=tape[i]!;if(right.tick===target||i===0)return {left:right,right,alpha:0};
 const left=tape[i-1]!;return {left,right,alpha:(target-left.tick)/(right.tick-left.tick)};
}
export function frameAt(tape:ReplayTape,t:number):ReplaySample[]|null{const pair=bracket(tape,t);return pair?(pair.alpha>=.5?pair.right:pair.left).samples:null;}
export function frameLerp(tape:ReplayTape,t:number):ReplaySample[]|null{
 const pair=bracket(tape,t);if(!pair)return null;const {left,right,alpha}=pair;if(left===right)return left.samples;
 const rightById=new Map(right.samples.map(s=>[s.id,s]));
 return left.samples.map(s=>{const next=rightById.get(s.id)??s;return {id:s.id,x:s.x+(next.x-s.x)*alpha,z:s.z+(next.z-s.z)*alpha,potted:s.potted}});
}
