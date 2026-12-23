import test from "node:test";
import assert from "node:assert/strict";
import { BALL_R, TABLE_L, TABLE_W, canPlace, createBall, makeTrack, step, strike } from "./physics.ts";
function shotToFirstEvent(x:number,z:number,angle:number){
  const ball=createBall(0,x,z),track=makeTrack();assert.ok(canPlace([ball],ball.x,ball.z,false));
  strike(ball,angle,1,0,0);let ticks=0;
  while(!ball.potted&&track.cushion===0&&ticks<40){step([ball],1/240,track);ticks++;}
  assert.ok(ticks<40,"a rail or pocket event must resolve");return {ball,track};
}
function assertRail(result:ReturnType<typeof shotToFirstEvent>,axis:"x"|"z",side:number){
  assert.equal(result.ball.potted,false,"ball outside the capture mouth must not be pocketed");
  assert.deepEqual(result.track.potted,[]);assert.equal(result.track.cuePotted,false);assert.ok(result.track.cushion>0,"solid rail must register contact");
  assert.ok(side*(axis==="x"?result.ball.vx:result.ball.vz)<0,"rail must reflect normal velocity");
  const limit=(axis==="x"?TABLE_L:TABLE_W)/2-BALL_R;
  assert.ok(Math.abs((axis==="x"?result.ball.x:result.ball.z))<=limit+1e-12);
}
function assertPocket(result:ReturnType<typeof shotToFirstEvent>){
  assert.ok(result.ball.potted);assert.ok(result.track.cuePotted);assert.deepEqual(result.track.potted,[0]);assert.equal(result.track.cushion,0);
}
for(const sx of [-1,1])for(const sz of [-1,1]){
  test(`side lip ${sx}/${sz} outside capture width reflects at max power`,()=>{
    assertRail(shotToFirstEvent(sx*.07,sz*.35,sz*Math.PI/2),"z",sz);
  });
  test(`corner end rail ${sx}/${sz} outside capture circle reflects at max power`,()=>{
    assert.ok(TABLE_W/2-.018-.465>.066);assertRail(shotToFirstEvent(sx*.8,sz*.465,sx===1?0:Math.PI),"x",sx);
  });
  test(`corner long rail ${sx}/${sz} outside capture circle reflects at max power`,()=>{
    assert.ok(TABLE_L/2-.018-1.025>.066);assertRail(shotToFirstEvent(sx*1.025,sz*.35,sz*Math.PI/2),"z",sz);
  });
}
test("valid side-mouth pots and adjacent main rail reflections are retained",()=>{
  for(const sx of [-1,1])for(const sz of [-1,1]){
    assertPocket(shotToFirstEvent(sx*.05,sz*.35,sz*Math.PI/2));assertRail(shotToFirstEvent(sx*.08,sz*.35,sz*Math.PI/2),"z",sz);
  }
});
test("valid corner-directed pots and adjacent main rail reflections are retained",()=>{
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=sx*.9,z=sz*.35,cx=sx*(TABLE_L/2-.018),cz=sz*(TABLE_W/2-.018);
    assertPocket(shotToFirstEvent(x,z,Math.atan2(cz-z,cx-x)));
    assertRail(shotToFirstEvent(sx*.8,sz*.45,sx===1?0:Math.PI),"x",sx);
    assertRail(shotToFirstEvent(sx*1.01,sz*.35,sz*Math.PI/2),"z",sz);
  }
});
