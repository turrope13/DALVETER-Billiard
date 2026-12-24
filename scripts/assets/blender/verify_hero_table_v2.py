#!/usr/bin/env python3
"""Independent GLB audit of HERO v2 geometry and conservative solver-path envelope.
Python stdlib, no Blender, no generator import, no rendering, no game code edits.
"""
import argparse,collections,hashlib,json,math,random,struct
from pathlib import Path
# Exact independent values from C25 physics.ts, not imported from the generator.
X,Z,R=1.12,.56,.028575;SX=.064;CZ_START=Z-R*.28;CZ_BACK=Z+SX;CX,CZ=X-.018,Z-.018;CR=.066
EPS=9e-7
PBR={'night_walnut':('#352218',.52,.045),'ebonized_apron':('#201711',.66,.025),'club_felt_and_cushion':('#0c5a3b',.92,0.),'pocket_leather':('#10100e',.86,0.),'satin_brass':('#ad8a4b',.38,.68)}
COUNTS={'night_walnut':6,'ebonized_apron':8,'club_felt_and_cushion':7,'pocket_leather':6,'satin_brass':18}
def require(ok,msg):
 if not ok:raise ValueError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def mag(a):return math.sqrt(dot(a,a))
def bounds(p):return tuple(min(x[i] for x in p) for i in range(3))+tuple(max(x[i] for x in p) for i in range(3))
def near(a,b,t=EPS):return len(a)==len(b) and all(abs(x-y)<=t for x,y in zip(a,b))
def lin(v):return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
def glb(path):
 b=path.read_bytes();require(0<len(b)<=225000,'GLB budget');magic,version,size=struct.unpack_from('<4sII',b);require((magic,version,size)==(b'glTF',2,len(b)),'GLB header');i=12;chunks=[]
 while i<len(b):
  n,t=struct.unpack_from('<I4s',b,i);i+=8;require(n%4==0 and i+n<=len(b),'GLB chunk bounds');chunks.append((t,b[i:i+n]));i+=n
 require([x[0] for x in chunks]==[b'JSON',b'BIN\0'],'exactly embedded JSON/BIN');d=json.loads(chunks[0][1]);blob=chunks[1][1];require(set(d)=={'asset','scene','scenes','nodes','materials','meshes','accessors','bufferViews','buffers'},'unexpected glTF features or external resources');require(d['asset']['version']=='2.0','glTF version');require(len(d['buffers'])==1 and set(d['buffers'][0])=={'byteLength'},'one embedded geometry buffer only');require(0<=len(blob)-d['buffers'][0]['byteLength']<=3,'binary length');return b,d,blob

def point_in_poly(point,poly):
 x,y=point;inside=False
 for a,b in zip(poly,poly[1:]+poly[:1]):
  if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:inside=not inside
 return inside

def orient2(a,b,c):return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def is_cross(a,b,c,d):return orient2(a,b,c)*orient2(a,b,d)<-1e-18 and orient2(c,d,a)*orient2(c,d,b)<-1e-18

def capture(x,z):
 ax,az=abs(x),abs(z)
 return (ax>X-.1 and az>Z-.1 and (ax>X-R-.004 or az>Z-R-.004) and (ax-CX)**2+(az-CZ)**2<CR*CR) or (ax<SX and CZ_START<az<=CZ_BACK)

def check_top_boundary(poly,tri_area,bowls):
 # Reconstructed from actual GLB top-triangle boundary, not from a generator-side contour.
 require(len(poly)>=40,'felt top boundary too simple');require(all(abs(x)<=X+EPS and abs(z)<=Z+EPS for x,z in poly),'cloth exceeds field');edges=list(zip(poly,poly[1:]+poly[:1]));require(not any(is_cross(a,b,c,d) for i,(a,b) in enumerate(edges) for c,d in edges[i+1:]),'self-intersecting top boundary')
 area=abs(sum(a[0]*b[1]-a[1]*b[0] for a,b in edges)/2);require(abs(area-tri_area)<2e-6 and 2.45<area<4*X*Z,'felt top area/triangle area');
 def perimeter(p):return abs(abs(p[0])-X)<2e-6 or abs(abs(p[1])-Z)<2e-6
 start=next(i for i,p in enumerate(poly) if perimeter(p));cycle=poly[start:]+poly[:start]+[poly[start]];chains=[];i=0
 while i<len(cycle)-1:
  if perimeter(cycle[i]) and not perimeter(cycle[i+1]):
   j=i+1
   while j<len(cycle) and not perimeter(cycle[j]):j+=1
   require(j<len(cycle),'unclosed notch');chains.append(cycle[i:j+1]);i=j
  else:i+=1
 require(len(chains)==6,'exactly six pocket cutout chains');details=[];centers=[]
 for chain in chains:
  avg=(sum(p[0] for p in chain)/len(chain),sum(p[1] for p in chain)/len(chain))
  if abs(avg[0])<.2:
   s=1 if avg[1]>0 else -1;centre=(0,s*(CZ_START+CZ_BACK)/2);vertices=chain;kind='side'
   # Convex intersection: lane width and strictly behind physical capture threshold.
   require(all(abs(x)<=SX+EPS and abs(z)>=CZ_START+.0002 and z*s>0 for x,z in vertices),'side opening outside conservative capture lane')
   require(abs(abs(chain[0][0])-SX)<EPS and abs(abs(chain[-1][0])-SX)<EPS and all(abs(abs(p[1])-Z)<EPS for p in [chain[0],chain[-1]]),'side chain endpoints')
  else:
   sx=1 if avg[0]>0 else -1;sz=1 if avg[1]>0 else -1;centre=(sx*CX,sz*CZ);vertices=chain+[(sx*X,sz*Z)];kind='corner'
   # Convex safe subset of the OR near-rail predicate: u+v greater than sum of both thresholds
   # implies at least one hard near-rail constraint, while the origin disk is convex too.
   require(all(sx*x>X-.1 and sz*z>Z-.1 and sx*x+sz*z>=(X-R-.004)+(Z-R-.004)+.001 and math.hypot(x-centre[0],z-centre[1])<CR-.0003 for x,z in vertices),'corner opening outside conservative capture subset')
  matches=[z for z in bowls if near(z['center'],centre,2e-6)];require(len(matches)==1,'missing corresponding physical leather bowl');b=matches[0];require(all(math.hypot(x-centre[0],z-centre[1])<b['inner_radius']-0.0002 for x,z in vertices),'felt cutout extends beyond leather cavity');centers.append(centre);details.append({'kind':kind,'center':centre,'chain_vertices':len(chain),'convex_capture_subset_proved':True,'covered_by_actual_inner_bowl':True})
 require(len(set(centers))==6,'duplicate mouth chains')
 # Independent deterministic samples; check every omitted planar centre is truly captured.
 points=[];step=.0015
 for sx in (-1,1):
  for sz in (-1,1):
   for i in range(80):
    for j in range(80):points.append((sx*(X-.12+(i+.319)*step),sz*(Z-.12+(j+.613)*step)))
 for sz in (-1,1):
  for i in range(140):
   for j in range(20):points.append((-.105+(i+.437)*step,sz*(Z-.03+(j+.271)*step)))
 rand=random.Random(93814)
 points.extend(((2*rand.random()-1)*(X-1e-5),(2*rand.random()-1)*(Z-1e-5)) for _ in range(5000))
 missing=collections.Counter();
 for x,z in points:
  if point_in_poly((x,z),poly):continue
  require(capture(x,z),f'false felt opening at {x},{z}')
  kind=(round(math.copysign(CX,x),3),round(math.copysign(CZ,z),3)) if abs(x)>.2 else (0,round(math.copysign((CZ_START+CZ_BACK)/2,z),4));missing[kind]+=1
 require(len(missing)==6 and min(missing.values())>20,'insufficient cutout sample coverage');return {'top_area_m2':area,'field_rectangle_m2':4*X*Z,'removed_m2':4*X*Z-area,'boundary_vertices':len(poly),'actual_top_triangulation_area_m2':tri_area,'six_openings':details,'sampled_centres':len(points),'removed_centres':sum(missing.values()),'samples_per_pocket':[(str(k),v) for k,v in sorted(missing.items())],'false_opening_samples':0,'conservative_analytic_vertex_convexity_check':'PASS'}

def validate(path,emit=None):
 raw,d,blob=glb(path);require(d['scene']==0 and len(d['scenes'])==1 and set(d['scenes'][0]['nodes'])==set(range(5)),'exact scene roots');require(len(d['nodes'])==len(d['meshes'])==len(d['materials'])==5,'five material batches');require(len(d['accessors'])==20,'accessor count');used=set()
 def read(k,semantic):
  require(k not in used,'aliased accessor');used.add(k);a=d['accessors'][k];v=d['bufferViews'][a['bufferView']];require(set(a)<= {'bufferView','componentType','count','type','min','max','byteOffset'} and v['buffer']==0 and set(v)<= {'buffer','byteOffset','byteLength','byteStride','target'},'unknown buffers/features');c=a['componentType'];t=a['type'];expected={'POSITION':'VEC3','NORMAL':'VEC3','TEXCOORD_0':'VEC2','index':'SCALAR'}[semantic];require(t==expected and (c==5126 if semantic!='index' else c in (5123,5125)),'accessor shape');fmt={5126:'f',5123:'H',5125:'I'}[c];num={'SCALAR':1,'VEC2':2,'VEC3':3}[t];width=struct.calcsize('<'+fmt*num);stride=v.get('byteStride',width);offset=v.get('byteOffset',0)+a.get('byteOffset',0);end=offset+(a['count']-1)*stride+width;require(a['count']>0 and stride>=width and offset>=v.get('byteOffset',0) and end<=v.get('byteOffset',0)+v['byteLength']<=len(blob),'buffer bounds');rows=[struct.unpack_from('<'+fmt*num,blob,offset+i*stride) for i in range(a['count'])];require(all(math.isfinite(x) for r in rows for x in r),'finite data')
  if semantic=='POSITION':require(near(a['min']+a['max'],bounds(rows)),'position accessor bounds mismatch')
  return rows
 rows=[];allpoints=[];seen=set();bowl_facts=[];top_poly=None;top_area=None;safe_paths=[];buffers=[];nose_components=0
 for n in d['nodes']:
  require(set(n)=={'name','mesh'},'identity transforms required');name=n['name'];require(name in COUNTS and name not in seen,'unexpected batch');seen.add(name);mesh=d['meshes'][n['mesh']];require(len(mesh['primitives'])==1,'one primitive each batch');p=mesh['primitives'][0];require(p.get('mode',4)==4 and set(p['attributes'])=={'POSITION','NORMAL','TEXCOORD_0'},'unsupported triangle primitive');mat=d['materials'][p['material']];require(mat['name']==name and not mat.get('doubleSided',False) and mat.get('alphaMode','OPAQUE')=='OPAQUE' and set(mat)<= {'name','pbrMetallicRoughness','doubleSided','alphaMode'},'unexpected material');pp=mat['pbrMetallicRoughness'];require(set(pp)=={'baseColorFactor','roughnessFactor','metallicFactor'},'no texture/external PBR');rgb,r,m=PBR[name];color=[lin(int(rgb[i:i+2],16)/255) for i in (1,3,5)]+[1.];require(near(pp['baseColorFactor'],color,1e-6) and abs(pp['roughnessFactor']-r)<1e-6 and abs(pp['metallicFactor']-m)<1e-6,'Night Lodge PBR mismatch');pos,norm,uv=[read(p['attributes'][k],k) for k in ('POSITION','NORMAL','TEXCOORD_0')];idx=[r[0] for r in read(p['indices'],'index')];require(len(pos)==len(norm)==len(uv) and len(pos)<65536 and len(idx)%3==0 and set(idx)==set(range(len(pos))),'index/vertex limits');require(all(abs(mag(x)-1)<2e-5 for x in norm),'unit normals');require(all(-1e-7<=x<=1.0000001 for pair in uv for x in pair),'UV bounds');allpoints+=pos
  welded={};verts=[];ix=[]
  for x in pos:
   key=tuple(round(y,6) for y in x)
   if key not in welded:welded[key]=len(verts);verts.append(x)
   ix.append(welded[key])
  tris=[];adj=collections.defaultdict(set);edges=collections.Counter();dirs=collections.Counter();topfaces=[]
  for i in range(0,len(idx),3):
   a,b,c=idx[i:i+3];q=tuple(ix[k] for k in (a,b,c));require(len(set(q))==3,'welded zero area');negative=cross(sub(pos[b],pos[a]),sub(pos[c],pos[a]));require(mag(negative)>1e-10,'zero area');require(all(dot(negative,norm[k])>0 for k in (a,b,c)),'orientation or normals');s,t=sub(uv[b],uv[a]),sub(uv[c],uv[a]);require(abs(s[0]*t[1]-s[1]*t[0])>1e-8,'degenerate UV');tris.append(q)
   if name=='club_felt_and_cushion' and all(abs(pos[k][1])<1e-7 for k in (a,b,c)):
    require(negative[1]>0,'felt top faces downward');topfaces.append(q)
   for k,l in [(q[0],q[1]),(q[1],q[2]),(q[2],q[0])]:edges[tuple(sorted((k,l)))]+=1;dirs[(k,l)]+=1;adj[k].add(l);adj[l].add(k)
  require(all(n==2 for n in edges.values()) and all(n==1 and dirs[(y,x)]==1 for (x,y),n in dirs.items()),'non-manifold/winding in '+name)
  comp=[];remaining=set(range(len(verts)))
  while remaining:
   todo=[remaining.pop()];out=[]
   while todo:
    k=todo.pop();out.append(k);more=adj[k]&remaining;remaining-=more;todo.extend(more)
   ss=set(out);volume=sum(dot(verts[q[0]],cross(verts[q[1]],verts[q[2]]))/6 for q in tris if q[0] in ss);require(volume>1e-10,'non-positive component volume '+name);points=[verts[k] for k in out];bb=bounds(points);comp.append(bb)
   above=[v for v in points if v[1]>EPS]
   if above:
    # Each entire above-plane component lies in a fixed rail halfspace AND away from all accepted side/corner approach lanes.
    bx=bounds(points);xlo,ylo,zlo,xhi,yhi,zhi=bx
    long=(zlo>=Z-EPS or zhi<=-Z+EPS) and (xlo>=SX+R+.0005-EPS or xhi<=-(SX+R+.0005)+EPS) and max(abs(xlo),abs(xhi))<=X-.1-R-.0005+EPS
    short=(xlo>=X-EPS or xhi<=-X+EPS) and max(abs(zlo),abs(zhi))<=Z-.1-R-.0005+EPS
    require(long or short,'upper decorative geometry obstructs playable sphere/valid mouth approach '+name+str(bx));safe_paths.append({'material':name,'long':long,'short':short,'entire_component_bounds':bx})
    if name=='club_felt_and_cushion':
     axis=2 if long else 0;boundary=Z if long else X;nose=[v for v in above if abs(abs(v[axis])-boundary)<EPS];require(nose and min(v[1] for v in nose)<R<max(v[1] for v in nose),'missing exact physical cushion nose span');nose_components+=1
   if name=='pocket_leather':
    require(abs(bb[4]+.014)<EPS and bb[1]>=-.064-EPS,'leather rim must be exactly 14mm recessed below felt');centre=((bb[0]+bb[3])/2,(bb[2]+bb[5])/2);rim=[math.hypot(x-centre[0],z-centre[1]) for x,y,z in points if abs(y+.014)<EPS];require(len(rim)==48,'two 24-point bowl rim loops');inner=min(rim);outer=max(rim);require(inner>.07 and outer-inner>.004 and outer-inner<.012,'bowl radii');bowl_facts.append({'center':centre,'inner_radius':inner,'outer_radius':outer,'top_y':bb[4],'bottom_y':bb[1]})
  require(len(comp)==COUNTS[name],'component count '+name+str(len(comp)));rows.append({'name':name,'vertices':len(pos),'welded_vertices':len(verts),'triangles':len(idx)//3,'components':len(comp),'bounds':bounds(pos),'component_bounds':sorted(comp),'topology_normals_UV':'PASS','expected_shadow_caster':name in ('night_walnut','ebonized_apron')})
  if name=='club_felt_and_cushion':
   require(topfaces,'no top felt triangles');te=collections.Counter(tuple(sorted((q[i],q[(i+1)%3]))) for q in topfaces for i in range(3));require(all(k in (1,2) for k in te.values()),'felt top triangulation');boundary=collections.defaultdict(list)
   for (k,l),c in te.items():
    if c==1:boundary[k].append(l);boundary[l].append(k)
   require(all(len(v)==2 for v in boundary.values()),'felt top boundary not one loop');start=next(iter(boundary));last=None;curr=start;walk=[]
   while curr not in walk:
    walk.append(curr);nxt=next(x for x in boundary[curr] if x!=last);last,curr=curr,nxt
   require(curr==start and len(walk)==len(boundary),'multiple open boundaries in felt top');top_poly=[(verts[i][0],verts[i][2]) for i in walk];top_area=sum(mag(cross(sub(verts[b],verts[a]),sub(verts[c],verts[a])))/2 for a,b,c in topfaces)
  def packed(fmt,flat):return __import__('base64').b64encode(struct.pack('<'+fmt*len(flat),*flat)).decode('ascii')
  buffers.append({'name':name,'positions':packed('f',[v for a in pos for v in a]),'normals':packed('f',[v for a in norm for v in a]),'uv':packed('f',[v for a in uv for v in a]),'indices':packed('H',idx)})
 require(seen==set(COUNTS) and len(used)==20,'unreferenced data or missing batch');b=bounds(allpoints);require(near(b[:3],(-1.26,-.11,-.69)) and abs(b[3]-1.26)<EPS and abs(b[5]-.69)<EPS and b[4]<=.08+EPS,'fixed R4 table footprint/floor clearance');require(nose_components==6 and len(bowl_facts)==6,'cushion/pocket count');require(top_poly is not None,'missing top surface')
 cloth=check_top_boundary(top_poly,top_area,bowl_facts);total=sum(x['triangles'] for x in rows);require(total<=4500 and len(rows)<=5,'mesh budget')
 report={'status':'PASS','asset_sha256':sha(raw),'bytes':len(raw),'generator':d['asset']['generator'],'base_source_tree':'0ba0af49e0a1461b1ac5b1c258f9cd0b29bbc18b','batches':rows,'total_components':sum(x['components'] for x in rows),'total_triangles':total,'total_gpu_vertices':sum(x['vertices'] for x in rows),'bounds':b,'material_batches':len(rows),'expected_shadow_casters':sum(x['expected_shadow_caster'] for x in rows),'six_bowl_rims':bowl_facts,'six_cushion_noses_exact_contact_plane':nose_components,'all_above_plane_decorative_components_path_separated':len(safe_paths),'safe_upper_components':safe_paths,'side_corner_clearance_proof':'Fixed rail halfspace yields no sphere penetration for centre-legal field. Every above-plane component longitudinal span leaves ≥BALL_R+0.5mm clearance for all side valid lane centres |x|<.064 and all corner approaches |x|>1.02,|z|>.46. Other geometry is at/below y=0.','cloth_top_and_cutouts':cloth,'external_resources':0,'textures':0,'note':'Structural/analytic and sampled proof only. No app rendering, FPS, hardware/Android, full physics equivalence or final aesthetic acceptance. UV continuous on felt top, other surfaces local tiles; optional runtime data is diagnostic not production.'}
 if emit:
  require(not emit.exists(),'existing emit data');emit.write_text(json.dumps(buffers,separators=(',',':'))+'\n');report['optional_diagnostic_data']={'bytes':emit.stat().st_size,'sha256':sha(emit.read_bytes())}
 return report
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('glb',type=Path);p.add_argument('--receipt',type=Path,required=True);p.add_argument('--emit-data',type=Path);a=p.parse_args();require(not a.receipt.exists(),'existing receipt');r=validate(a.glb,a.emit_data);a.receipt.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({k:v for k,v in r.items() if k not in ('batches','safe_upper_components','six_bowl_rims','cloth_top_and_cutouts')},indent=2));print('cloth checks',r['cloth_top_and_cutouts']['sampled_centres'],'samples',r['cloth_top_and_cutouts']['removed_centres'],'true-capture omissions',flush=True)
