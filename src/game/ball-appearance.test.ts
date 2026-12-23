import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { ballTint, RACK_MARK_QUATERNION } from "./ball-appearance.ts";

test("standard solid/stripe pairs have the identical base hue; 8 is black",()=>{
  const colors=["#e2b423","#2c62d6","#d04545","#7044b8","#e37a2e","#1f8f4c","#8a3a32"];
  for(let n=1;n<8;n++){
    assert.equal(ballTint(n),colors[n-1]);
    assert.equal(ballTint(n+8),ballTint(n),`stripe ${n+8} must match solid ${n}`);
  }
  assert.equal(ballTint(8),"#141414");assert.equal(new Set(colors).size,7);
});
test("rack decal orientation uses a unit rotation, visible to overhead and initial cue side without altering geometry",()=>{
  const q=new THREE.Quaternion(...RACK_MARK_QUATERNION);assert.ok(Math.abs(q.length()-1)<1e-12);
  // Actual SphereGeometry vertex with equatorial UV .5/.5 is center of number disc.
  const sphere=new THREE.SphereGeometry(1,32,20);const uv=sphere.getAttribute("uv"),positions=sphere.getAttribute("position");
  const vertex=Array.from({length:uv.count},(_,i)=>i).find(i=>Math.abs(uv.getX(i)-.5)<1e-8&&Math.abs(uv.getY(i)-.5)<1e-8);
  assert.notEqual(vertex,undefined);
  const local=new THREE.Vector3().fromBufferAttribute(positions,vertex!);
  assert.ok(local.distanceTo(new THREE.Vector3(1,0,0))<1e-8);
  const oriented=local.clone().applyQuaternion(q);
  assert.ok(Math.abs(oriented.length()-1)<1e-12);
  assert.ok(oriented.y>=.85&&oriented.x<=-.49,"upper decal faces overhead and the cue on the head side");
  sphere.dispose();
});
