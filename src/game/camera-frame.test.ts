import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { overviewFrame, eyeShift, EYE_BACK, EYE_HEIGHT, EYE_FOV, type Rect } from "./camera-frame.ts";
import { BALL_R, TABLE_L, TABLE_W } from "./physics.ts";

const cases: [number,number,Rect[]][] = [
  [320,568,[[8,4,312,109],[248,144,312,440],[0,448,320,568]]],
  [390,844,[[8,4,382,109],[318,144,382,716],[0,724,390,844]]],
  [568,320,[[8,4,560,56],[496,80,560,248],[0,256,568,320]]],
  [844,390,[[8,4,836,56],[772,80,836,318],[0,326,844,390]]],
  [1280,720,[[24,8,183,52],[1180,8,1256,47],[24,56,388,177],[24,180,254,214],[998,180,1195,214],[1208,144,1272,608],[0,630,1280,720]]],
];
const viewport=(p:THREE.Vector3,w:number,h:number)=>[(1+p.x)*w/2,(1-p.y)*h/2];
for (const [w,h,blocks] of cases) {
  test(`overview envelope clears every HUD at ${w}x${h}; real Three raycasts round-trip`,()=>{
    const f=overviewFrame(w,h,blocks,TABLE_L,TABLE_W);assert.ok(f.usable);
    const c=new THREE.PerspectiveCamera(f.fov,w/h,.05,40);c.position.set(...f.position);c.lookAt(0,0,0);c.updateMatrixWorld();
    c.setViewOffset(w,h,-f.shiftX,-f.shiftY,w,h);
    const [l,t,r,b]=f.safe;
    assert.ok(blocks.every(q=>r<=q[0]||l>=q[2]||b<=q[1]||t>=q[3]));
    const pts:THREE.Vector3[]=[];
    for(const x of [-1.23,1.23])for(const y of [-.02,.08])for(const z of [-.67,.67]){
      const v=new THREE.Vector3(x,y,z),[u,s]=viewport(v.clone().project(c),w,h);pts.push(v);assert.ok(u>=l-.001&&u<=r+.001&&s>=t-.001&&s<=b+.001);
    }
    const far=Math.max(...pts.map(v=>-v.applyMatrix4(c.matrixWorldInverse).z));assert.ok((h/2)/Math.tan(f.fov*Math.PI/360)*2*BALL_R/far>=6);
    for(const x of [-1.12,0,1.12])for(const z of [-.56,0,.56]){
      const v=new THREE.Vector3(x,0,z),p=v.clone().project(c),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(p.x,p.y),c);
      assert.ok(ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0)),new THREE.Vector3())!.distanceTo(v)<1e-8);
    }
  });
  test(`eye keeps cue inside readable area over positions and directions at ${w}x${h}`,()=>{
    const f=overviewFrame(w,h,blocks,TABLE_L,TABLE_W);
    const [l,t,r,b]=f.safe, shift=eyeShift(w,h,f.safe,BALL_R);
    for(const x of [-1,1])for(const z of [-.45,.45])for(let i=0;i<8;i++){
      const a=i*Math.PI/4,dx=Math.cos(a),dz=Math.sin(a),c=new THREE.PerspectiveCamera(EYE_FOV,w/h,.05,40);c.position.set(x-dx*EYE_BACK,EYE_HEIGHT,z-dz*EYE_BACK);c.lookAt(x+1.45*dx,.025,z+1.45*dz);c.updateMatrixWorld();c.setViewOffset(w,h,-shift[0],-shift[1],w,h);
      const q=new THREE.Vector3(x,BALL_R,z),[u,v]=viewport(q.clone().project(c),w,h);
      const depth=-q.applyMatrix4(c.matrixWorldInverse).z, radius=BALL_R*(h/2)/Math.tan(Math.PI*EYE_FOV/360)/(depth-BALL_R);
      assert.ok(u-radius>=l&&u+radius<=r&&v-radius>=t&&v+radius<=b);
    }
  });
}
test("a full overlay has no usable safe rectangle and never produces NaN",()=>{
  const result=overviewFrame(320,568,[[0,0,320,568]],TABLE_L,TABLE_W);
  assert.equal(result.usable,false);assert.ok(result.position.every(Number.isFinite));
});
