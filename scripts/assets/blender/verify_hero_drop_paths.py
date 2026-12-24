#!/usr/bin/env python3
"""Independent actual GLB aperture + solver capture sample/nearest-ID proof for render-only drop targets."""
import argparse,collections,hashlib,json,math,struct
from pathlib import Path
from verify_hero_table_v2 import glb,validate,point_in_poly,capture,X,Z,R,SX,CZ_START,CZ_BACK,CX,CZ,CR

def verify(path):
 geom=validate(path);raw,d,blob=glb(path);node=next(n for n in d['nodes'] if n['name']=='club_felt_and_cushion');p=d['meshes'][node['mesh']]['primitives'][0]
 def read(k):
  a=d['accessors'][k];v=d['bufferViews'][a['bufferView']];fmt={5126:'f',5123:'H',5125:'I'}[a['componentType']];num={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']];width=struct.calcsize('<'+fmt*num);return [struct.unpack_from('<'+fmt*num,blob,v.get('byteOffset',0)+a.get('byteOffset',0)+i*v.get('byteStride',width)) for i in range(a['count'])]
 pos=read(p['attributes']['POSITION']);indices=[x[0] for x in read(p['indices'])];edges=collections.Counter();coords={}
 for i in range(0,len(indices),3):
  tri=[pos[k] for k in indices[i:i+3]]
  if not all(abs(y)<1e-7 for _,y,_ in tri):continue
  q=[(round(x,7),round(z,7)) for x,y,z in tri]
  for pt,xyz in zip(q,tri):coords[pt]=(xyz[0],xyz[2])
  for a,b in zip(q,q[1:]+q[:1]):edges[tuple(sorted((a,b)))]+=1
 adj=collections.defaultdict(list)
 for (a,b),c in edges.items():
  if c==1:adj[a].append(b);adj[b].append(a)
 assert all(len(v)==2 for v in adj.values());start=next(iter(adj));walk=[];last=None;current=start
 while current not in walk:
  walk.append(current);nxt=next(x for x in adj[current] if x!=last);last,current=current,nxt
 assert current==start and len(walk)==len(adj);poly=[coords[p] for p in walk]
 def dseg(pt,a,b):
  ax,ay=a;bx,by=b;dx,dy=bx-ax,by-ay;t=max(0,min(1,((pt[0]-ax)*dx+(pt[1]-ay)*dy)/(dx*dx+dy*dy)));return math.hypot(pt[0]-(ax+t*dx),pt[1]-(ay+t*dy))
 old=[(-X-.012,-Z-.012),(X+.012,-Z-.012),(-X-.012,Z+.012),(X+.012,Z+.012),(0,-Z-.02),(0,Z+.02)]
 side=(CZ_START+CZ_BACK)/2
 centres=[(-CX,-CZ),(CX,-CZ),(-CX,CZ),(CX,CZ),(0,-side),(0,side)]
 targets=old[:4]+centres[4:];rows=[]
 for i,(center,target) in enumerate(zip(centres,targets)):
  bowl=next(x for x in geom['six_bowl_rims'] if math.dist(x['center'],center)<2e-6);distance=min(dseg(target,a,b) for a,b in zip(poly,poly[1:]+poly[:1]));radial_clearance=bowl['inner_radius']-math.dist(center,target)
  assert not point_in_poly(target,poly) and distance>R+.002 and radial_clearance>R+.002,(i,target,distance,radial_clearance,R)
  rows.append({'legacy_id':i,'flash_position':center,'drop_target':target,'target_dist_to_actual_cloth':distance,'actual_bowl_aperture_radial_clearance':radial_clearance,'cloth_clearance_beyond_ball_R':distance-R,'aperture_clearance_beyond_ball_R':radial_clearance-R})
 def nearest(x,z):
  best=-1;d=.17**2
  for i,(a,b) in enumerate(old):
   dist=(x-a)**2+(z-b)**2
   if dist<d:best=i;d=dist
  return best
 points=[];step=.0015
 for sx in (-1,1):
  for sz in (-1,1):
   for i in range(100):
    for j in range(100):points.append((sx*(X-.1+(i+.319)*step),sz*(Z-.1+(j+.613)*step)))
 for sz in (-1,1):
  for i in range(86):
   for j in range(49):points.append((-SX+(i+.437)*step,sz*(CZ_START+(j+.271)*step)))
 counts=collections.Counter();max_slide=0.0
 for x,z in points:
  if not capture(x,z):continue
  canonical=(0 if x<0 else 1)+(2 if z>0 else 0) if abs(x)>X-.1 else (4 if z<0 else 5)
  actual=nearest(x,z);assert actual==canonical,(x,z,actual,canonical);target=targets[actual];max_slide=max(max_slide,math.dist((x,z),target));counts[actual]+=1
  # By convexity: horizontal interpolation remains inside the conservative proven open-lane region for whole slide.
  if actual<4:assert abs(x)>X-.1 and abs(z)>Z-.1 and x*target[0]>0 and z*target[1]>0 and abs(target[0])>X-.1 and abs(target[1])>Z-.1
  else:assert abs(x)<SX and abs(target[0])<SX and z*target[1]>0
 assert set(counts)==set(range(6))
 return {'status':'PASS','GLB_SHA256':hashlib.sha256(raw).hexdigest(),'actual_cloth_boundary_vertices':len(poly),'targets':rows,'sampled_solver_candidate_centres':len(points),'actual_capture_centres':sum(counts.values()),'capture_counts_by_legacy_id':dict(counts),'legacy_nearest_mismatches':0,'max_sampled_visual_slide_m':max_slide,'proof':'All endpoints of every slide lie in convex conservative side/corner lane whose above-plane geometry clearance independently exceeds BALL_R. During slide ball centre y=R. All actual targets outside cloth and minimum cloth/bowl aperture distance strictly >R+2mm. No solver state is modified. Not a visual animation/browser acceptance.'}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('glb',type=Path);p.add_argument('--receipt',type=Path,required=True);a=p.parse_args();r=verify(a.glb);f=a.receipt.open('x');json.dump(r,f,indent=2);f.write('\n');f.close();print(json.dumps(r,indent=2))
