#!/usr/bin/env python3
"""Independent, standard-library GLB geometry gate and optional Three.js data emitter.
No Blender or external packages required. Analytic expected C23 geometry, not generator imports.
"""
import argparse, base64, hashlib, json, math, struct
from pathlib import Path
from collections import Counter, defaultdict

def require(c,why):
 if not c:raise ValueError(why)
def sha(b):return hashlib.sha256(b).hexdigest()
def add(a,b):return tuple(x+y for x,y in zip(a,b))
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def mag(a):return math.sqrt(dot(a,a))
def size(p):return tuple(max(q[i] for q in p)-min(q[i] for q in p) for i in range(3))
def limits(p):return tuple(min(q[i] for q in p) for i in range(3))+tuple(max(q[i] for q in p) for i in range(3))
def bbox(c,s):return tuple(x-d/2 for x,d in zip(c,s))+tuple(x+d/2 for x,d in zip(c,s))
def approx(a,b,t=5e-7):return len(a)==len(b) and all(abs(x-y)<=t for x,y in zip(a,b))
# Independent C23 design constants sourced from src/game/view.ts (rails/holes/torus/diamonds) and physics.ts.
# Explicit numeric bounds are intentionally independent of the Blender builder's construction formula.
EXPECTED={
 'walnut':[bbox((x,.032,z),(1.035,.064,.085)) for x in (-.5925,.5925) for z in (-.6025,.6025)]+[bbox((x,.032,0),(.085,.064,.92)) for x in (-1.1625,1.1625)],
 'ebonized_wood':[bbox((0,-.07,0),(2.6,.08,1.48))],
 'satin_brass':[bbox((x,.008,z),(.16,.012,.16)) for x in (-1.132,1.132) for z in (-.572,.572)]+[bbox((0,.008,z),(.14,.012,.14)) for z in (-.58,.58)]+[bbox((x,.068,z),(.028,.0098,.028)) for x in (-.96,-.62,-.3,.3,.62,.96) for z in (-.60675,.60675)],
}
PBR={'walnut':('#4a2e1c',.55,.08),'ebonized_wood':('#2a1a12',.70,.05),'satin_brass':('#c6a15b',.32,.72)}
def lin(v):return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
def glb(path):
 b=path.read_bytes();require(len(b)<125000 and len(b)>100,'GLB budget');magic,ver,length=struct.unpack_from('<4sII',b);require((magic,ver,length)==(b'glTF',2,len(b)),'GLB header');i=12;chunks=[]
 while i<len(b):
  n,t=struct.unpack_from('<I4s',b,i);i+=8;require(n%4==0 and i+n<=len(b),'GLB chunk bounds');chunks.append((t,b[i:i+n]));i+=n
 require([x[0] for x in chunks]==[b'JSON',b'BIN\0'],'exactly JSON/BIN chunks');doc=json.loads(chunks[0][1]);blob=chunks[1][1]
 require(set(doc)=={'asset','scene','scenes','nodes','materials','meshes','accessors','bufferViews','buffers'},'unexpected glTF features or external resources');require(doc['asset']['version']=='2.0','glTF version');require(len(doc['buffers'])==1 and set(doc['buffers'][0])=={'byteLength'},'embedded geometry only');require(0<=len(blob)-doc['buffers'][0]['byteLength']<=3,'binary length');return b,doc,blob

def validate(path,emit=None):
 b,d,blob=glb(path);require(d['scene']==0 and len(d['scenes'])==1 and set(d['scenes'][0]['nodes'])=={0,1,2},'scene roots');require(len(d['nodes'])==len(d['meshes'])==len(d['materials'])==3,'exact 3 mesh batches');require(len(d['accessors'])==12,'accessor count')
 used=set()
 def read(k,semantic):
  require(k not in used,'aliased accessor');used.add(k);a=d['accessors'][k];v=d['bufferViews'][a['bufferView']];require(set(a)<= {'bufferView','componentType','count','type','min','max','byteOffset'},'unexpected accessor fields');require(v['buffer']==0 and set(v)<= {'buffer','byteOffset','byteLength','byteStride','target'},'unknown view');c=a['componentType'];t=a['type'];expected={'POSITION':'VEC3','NORMAL':'VEC3','TEXCOORD_0':'VEC2','index':'SCALAR'}[semantic];require(t==expected,'type mismatch '+semantic);require(c==5126 if semantic!='index' else c in (5123,5125),'component type');fmt={5126:'f',5123:'H',5125:'I'}[c];num={'SCALAR':1,'VEC2':2,'VEC3':3}[t];width=struct.calcsize('<'+fmt*num);stride=v.get('byteStride',width);offset=v.get('byteOffset',0)+a.get('byteOffset',0);end=offset+(a['count']-1)*stride+width;require(a['count']>0 and stride>=width and offset>=v.get('byteOffset',0) and end<=v.get('byteOffset',0)+v['byteLength']<=len(blob),'buffer bounds');data=[struct.unpack_from('<'+fmt*num,blob,offset+i*stride) for i in range(a['count'])];require(all(math.isfinite(x) for r in data for x in r),'finite attributes')
  if semantic=='POSITION':require(approx(a['min']+a['max'],limits(data)),'position accessor bounds incorrect')
  return data
 receipt={'status':'PASS','asset_sha256':sha(b),'bytes':len(b),'generator':d['asset']['generator'],'glTF_version':'2.0','original_C23_geometry':{'commit':'01ae4580b881e67e6456161d6a553ce0e6a751d2','decorative_meshes':25,'triangles':2868,'shadow_casters':7},'mesh_batches':[]}
 batches=[];seen=set()
 for n in d['nodes']:
  require(set(n)=={'name','mesh'},'transforms/import scale must be identity');name=n['name'];require(name in EXPECTED and name not in seen,'unexpected node name');seen.add(name);m=d['meshes'][n['mesh']];require(len(m['primitives'])==1,'one primitive each mesh');p=m['primitives'][0];require(p.get('mode',4)==4 and set(p['attributes'])=={'POSITION','NORMAL','TEXCOORD_0'},'unsupported triangle primitive');mat=d['materials'][p['material']];require(mat['name']==name and not mat.get('doubleSided',False) and mat.get('alphaMode','OPAQUE')=='OPAQUE' and set(mat)<= {'name','pbrMetallicRoughness','doubleSided','alphaMode'},'unexpected material');pp=mat['pbrMetallicRoughness'];require(set(pp)=={'baseColorFactor','roughnessFactor','metallicFactor'},'no texture material');color,r,metal=PBR[name];color3=[lin(int(color[i:i+2],16)/255) for i in (1,3,5)];require(approx(pp['baseColorFactor'],tuple(color3)+(1,)) and abs(pp['roughnessFactor']-r)<1e-6 and abs(pp['metallicFactor']-metal)<1e-6,'PBR factors differ from current C23')
  pos,norm,uv=[read(p['attributes'][k],k) for k in ('POSITION','NORMAL','TEXCOORD_0')];idx=[x[0] for x in read(p['indices'],'index')];require(len(pos)==len(norm)==len(uv) and len(pos)<65536,'attribute counts/16-bit budget');require(len(idx)%3==0 and set(idx)==set(range(len(pos))),'index bounds and unused vertices');require(all(abs(mag(x)-1)<2e-5 for x in norm),'unit normals');require(all(-1e-7<=x<=1.0000001 for pair in uv for x in pair),'UV bounds')
  # Weld glTF split corners only for topology checking, not for rendering/export.
  weld={};verts=[];ix=[]
  for x in pos:
   key=tuple(round(y,6) for y in x)
   if key not in weld:weld[key]=len(verts);verts.append(x)
   ix.append(weld[key])
  adj=defaultdict(set);edges=Counter();directed=Counter();volume=0.;tri=[]
  for j in range(0,len(idx),3):
   x,y,z=idx[j:j+3];q=tuple(ix[k] for k in (x,y,z));require(len(set(q))==3,'welded zero area');a,c,e=pos[x],pos[y],pos[z];normal=cross(sub(c,a),sub(e,a));require(mag(normal)>1e-10,'zero-area triangle');require(all(dot(normal,norm[k])>0 for k in (x,y,z)),'normals face inward or invalid');u,v,w=uv[x],uv[y],uv[z];s=sub(v,u);t=sub(w,u);require(abs(s[0]*t[1]-s[1]*t[0])>1e-8,'degenerate UV triangle')
   tri.append(q);volume+=dot(a,cross(c,e))/6
   for k,l in [(q[0],q[1]),(q[1],q[2]),(q[2],q[0])]:edges[tuple(sorted((k,l)))]+=1;directed[(k,l)]+=1;adj[k].add(l);adj[l].add(k)
  require(all(n==2 for n in edges.values()) and all(n==1 and directed[(y,x)]==1 for (x,y),n in directed.items()),'non-manifold or inconsistent winding')
  components=[];remaining=set(range(len(verts)))
  while remaining:
   todo=[remaining.pop()];out=[]
   while todo:
    k=todo.pop();out.append(k);more=adj[k]&remaining;remaining-=more;todo.extend(more)
   val=0.;ss=set(out)
   for q in tri:
    if q[0] in ss:val+=dot(verts[q[0]],cross(verts[q[1]],verts[q[2]]))/6
   require(val>1e-10,'component not closed outward volume');components.append(limits([verts[i] for i in out]))
  expected=EXPECTED[name].copy();require(len(components)==len(expected),'component count');
  for c in components:
   opt=[e for e in expected if approx(c,e,9e-7)];require(len(opt)==1,'decorative enclosure differs from C23: '+str(c));expected.remove(opt[0])
  require(not expected,'missing expected components')
  row={'name':name,'vertices':len(pos),'welded_vertices':len(verts),'triangles':len(idx)//3,'components':len(components),'bounds':limits(pos),'component_bounds':sorted(components),'normal_uv_checks':'PASS','watertight_oriented_components':'PASS','casts_shadow':name!='satin_brass','receives_shadow':name!='satin_brass'};receipt['mesh_batches'].append(row)
  # Optional runtime import uses no new PWA format, async loader or texture; UVs retained in master GLB.
  def packed(fmt,flat):return base64.b64encode(struct.pack('<'+fmt*len(flat),*flat)).decode('ascii')
  batches.append({'name':name,'color':color,'roughness':r,'metalness':metal,'castShadow':row['casts_shadow'],'receiveShadow':row['receives_shadow'],'positionF32LE':packed('f',[x for v in pos for x in v]),'normalF32LE':packed('f',[x for v in norm for x in v]),'indicesU16LE':packed('H',idx)})
 require(seen==set(EXPECTED) and len(used)==12,'unreferenced data or missing mesh');total=sum(x['triangles'] for x in receipt['mesh_batches']);require(total<=2500,'triangle budget');receipt['total_triangles']=total;receipt['triangle_reduction_percent']=100*(2868-total)/2868;receipt['expected_main_render_mesh_calls']=3;receipt['expected_shadow_casters']=2;receipt['textures']=0;receipt['network_resources']=0;receipt['notes']='Three mesh draws vs 25 and two shadow-casting objects vs seven are topology-derived expectations, not measured hardware FPS/call counts. UVs are independent per-face tiles without atlas; not intended for unique baked AO.'
 if emit:
  require(not emit.exists(),'data output exists');s='// Generated from original verified DALVETER Blender trim; SHA256 '+sha(b)+'\n// No new resources required at runtime; decode little-endian arrays on initialization.\nexport const TRIM_BATCHES = '+json.dumps(batches,indent=2)+' as const;\n';emit.write_text(s,encoding='utf-8');receipt['optional_runtime_data']={'bytes':emit.stat().st_size,'sha256':sha(emit.read_bytes())}
 return receipt
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('glb',type=Path);p.add_argument('--receipt',required=True,type=Path);p.add_argument('--emit-data',type=Path);a=p.parse_args();require(not a.receipt.exists(),'receipt exists');r=validate(a.glb,a.emit_data);a.receipt.write_text(json.dumps(r,indent=2)+'\n',encoding='utf-8');print(json.dumps({k:v for k,v in r.items() if k!='mesh_batches'},indent=2))
