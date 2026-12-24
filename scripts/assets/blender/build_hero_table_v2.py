"""Original DALVETER Night Lodge hero table (geometry prototype; Blender 4.x).
Usage: blender -b --factory-startup --threads 1 --python-exit-code 1 --python build_hero_table_v2.py -- --out NEW_DIR
No rendering or external materials. All target coordinates are Three.js metres (X length, Y up, Z width).
"""
import argparse,hashlib,json,math,sys
from pathlib import Path
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

# Frozen current C25 physics and decorative outer limits. No game physics is modified.
L,W,R=2.24,1.12,.028575;X,Z=L/2,W/2
SIDE_HALF=.064;CORNER_R=.066;CX,CZ=X-.018,Z-.018
SIDE_START=Z-R*.28;SIDE_BACK=Z+SIDE_HALF
# A corner approach may legally exist anywhere past these inner corner thresholds.
RAIL_SIDE_GAP=.095;RAIL_LONG_END=.9895;RAIL_SHORT_END=.4295
# Cloth removal is a STRICT SUBSET of the current capture predicates, not an asserted new solver shape.
CUTOFF=X+Z-2*R-.008+.002;CUT_X,CUT_Z=CUTOFF-Z,CUTOFF-X
SIDE_DEPTH=R*.28-.0005
PALETTE={
 'night_walnut':('#352218',.52,.045),
 'ebonized_apron':('#201711',.66,.025),
 'club_felt_and_cushion':('#0c5a3b',.92,0.),
 'pocket_leather':('#10100e',.86,0.),
 'satin_brass':('#ad8a4b',.38,.68),
}

def srgb_to_lin(x):return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
def color(s):return tuple(srgb_to_lin(int(s[i:i+2],16)/255) for i in [1,3,5])+(1.,)
def point(p):return (p[0],-p[2],p[1]) # target -> Blender -> glTF Y-up roundtrip
class Batch:
 def __init__(self,name):self.name=name;self.v=[];self.f=[];self.uv=[];self.smooth=[]
 def vert(self,p):self.v.append(tuple(p));return len(self.v)-1
 def add(self,ids,reference=None,uv=None,smooth=False):
  ids=list(ids);p=[Vector(self.v[i]) for i in ids];normal=(p[1]-p[0]).cross(p[2]-p[0]);assert normal.length>1e-12,(self.name,ids)
  if reference is not None and normal.dot(sum(p,Vector((0,0,0)))/len(p)-Vector(reference))<0:
   ids.reverse();p.reverse();normal=-normal
   if uv is not None:uv=list(reversed(uv))
  if uv is None:
   u=(p[1]-p[0]).normalized();v=normal.normalized().cross(u);a=[x.dot(u) for x in p];b=[x.dot(v) for x in p];du=max(a)-min(a);dv=max(b)-min(b);assert du>1e-10 and dv>1e-10
   uv=[((x-min(a))/du,(y-min(b))/dv) for x,y in zip(a,b)]
  self.f.append(tuple(ids));self.uv.append(list(uv));self.smooth.append(smooth)
 def object(self):
  mesh=bpy.data.meshes.new(self.name+'Mesh');mesh.from_pydata([point(p) for p in self.v],[],self.f);mesh.update();assert not mesh.validate(verbose=True),self.name
  uv=mesh.uv_layers.new(name='SurfaceUV')
  for poly,coords,smooth in zip(mesh.polygons,self.uv,self.smooth):
   poly.use_smooth=smooth
   for i,(u,v) in zip(poly.loop_indices,coords):uv.data[i].uv=(u,v)
  obj=bpy.data.objects.new(self.name,mesh);bpy.context.scene.collection.objects.link(obj)
  rgb,r,m=PALETTE[self.name];mat=bpy.data.materials.new(self.name);mat.use_nodes=True;mat.use_backface_culling=True;mat.diffuse_color=color(rgb)
  bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=color(rgb);bs.inputs['Roughness'].default_value=r;bs.inputs['Metallic'].default_value=m;mesh.materials.append(mat)
  obj['original_asset']='DALVETER Night Lodge HERO v2 prototype';obj['cast_shadow']=self.name in ('night_walnut','ebonized_apron');obj['receive_shadow']=self.name in ('night_walnut','ebonized_apron','club_felt_and_cushion','pocket_leather')
  return obj

def box(batch,center,extent,bevel,axis='x'):
 # Subtractive 4-section chamfered box, no oversized modifier geometry.
 ax,ay,az=extent[0]/2,extent[1]/2,extent[2]/2
 if axis=='z':ax,az=az,ax
 rings=[]
 for x,inset in [(-ax,bevel*.55),(-ax+bevel,0),(ax-bevel,0),(ax,bevel*.55)]:
  y,z=ay-inset,az-inset;c=bevel*.75;assert min(y,z)>c
  cross=[(-y,-z+c),(-y+c,-z),(y-c,-z),(y,-z+c),(y,z-c),(y-c,z),(-y+c,z),(-y,z-c)];ring=[]
  for yy,zz in cross:
   local=(x,yy,zz) if axis=='x' else (zz,yy,x);ring.append(batch.vert(tuple(a+b for a,b in zip(center,local))))
  rings.append(ring)
 batch.add(rings[0],center);batch.add(rings[-1],center)
 for a,b in zip(rings,rings[1:]):
  for i in range(8):j=(i+1)%8;batch.add([a[i],a[j],b[j],b[i]],center)

def rail_position(axis,side,t,u,y):return (t,y,side*(Z+u)) if axis=='x' else (side*(X+u),y,t)
def cushion(batch,axis,side,a,b):
 # Narrow tapered cushion nose makes contact at the exact physical plane and spans ball centre height.
 # Ends are scarfed *outwards*: never create a new protrusion into the play plane.
 profile=[(0,.026),(0,.035),(.010,.046),(.024,.059),(.027,.059),(.027,.010),(.010,.010),(.002,.021)]
 rings=[];centre=rail_position(axis,side,(a+b)/2,.015,.033)
 for t,offset in [(a,.012),(a+.014,0),(b-.014,0),(b,.012)]:rings.append([batch.vert(rail_position(axis,side,t,u+offset,y)) for u,y in profile])
 batch.add(rings[0],centre);batch.add(rings[-1],centre)
 reverse=(axis=='x' and side<0) or (axis=='z' and side>0)
 for x,y in zip(rings,rings[1:]):
  for i in range(len(profile)):
   j=(i+1)%len(profile);face=[x[i],x[j],y[j],y[i]]
   batch.add(list(reversed(face)) if reverse else face)

def slab_boundary():
 # Counter-clockwise in X/Z (top viewed from below); top triangles later orient toward +Y.
 out=[]
 def add(p):
  if not out or math.hypot(out[-1][0]-p[0],out[-1][1]-p[1])>1e-10:out.append(tuple(p))
 def quad(a,c,b,n=8):
  for j in range(n+1):
   t=j/n;add(tuple((1-t)**2*a[i]+2*(1-t)*t*c[i]+t*t*b[i] for i in range(2)))
 def notch(side,reverse):
  for j in range(13):
   t=j/12;x=SIDE_HALF*(1-2*t)*(1 if reverse else -1);z=side*(Z-SIDE_DEPTH*math.sin(math.pi*t));add((x,z))
 add((X,-CUT_Z));add((X,CUT_Z));quad((X,CUT_Z),(X,Z),(CUT_X,Z));add((SIDE_HALF,Z));notch(1,True);add((-CUT_X,Z));quad((-CUT_X,Z),(-X,Z),(-X,CUT_Z));add((-X,-CUT_Z));quad((-X,-CUT_Z),(-X,-Z),(-CUT_X,-Z));add((-SIDE_HALF,-Z));notch(-1,False);add((CUT_X,-Z));quad((CUT_X,-Z),(X,-Z),(X,-CUT_Z));assert out[-1]==out[0];out.pop();return out

def cloth_slab(batch):
 xz=slab_boundary();top=[batch.vert((x,0,z)) for x,z in xz];bottom=[batch.vert((x,-.05,z)) for x,z in xz]
 vec=[Vector((x,z,0)) for x,z in xz];lookup={tuple(v):i for i,v in enumerate(vec)}
 tris=tessellate_polygon([vec]);assert len(tris)==len(xz)-2,(len(tris),len(xz));center=(0,-.025,0)
 for tri in tris:
  indices=[c if isinstance(c,int) else lookup[tuple(c)] for c in tri];uv=[(xz[i][0]/L+.5,xz[i][1]/W+.5) for i in indices]
  batch.add([top[i] for i in indices],center,uv=uv);batch.add([bottom[i] for i in indices],center,uv=uv)
 for i in range(len(xz)):
  j=(i+1)%len(xz);batch.add([top[i],top[j],bottom[j],bottom[i]])
 return xz

def pocket(batch,cx,cz,ro,ri,n=24):
 # Closed leather shell and deep interior bowl, all geometry below the felt plane.
 # Constant horizontal opening retained; rim deliberately recessed 14mm below felt
 # for greater depth separation on low-precision WebGL contexts (visual-only).
 rings=[];sections=[(ro*.82,-.064),(ro,-.014),(ri,-.014),(ri*.93,-.026),(ri*.68,-.058)]
 for radius,y in sections:rings.append([batch.vert((cx+radius*math.cos(math.tau*i/n),y,cz+radius*math.sin(math.tau*i/n))) for i in range(n)])
 batch.add(rings[0]);batch.add(list(reversed(rings[-1])))
 for k,(a,b) in enumerate(zip(rings,rings[1:])):
  for i in range(n):j=(i+1)%n;batch.add([a[i],b[i],b[j],a[j]],uv=[(i/n,k/4),(i/n,(k+1)/4),((i+1)/n,(k+1)/4),((i+1)/n,k/4)],smooth=(k!=1))

def diamond(batch,cx,cz):
 # Recessed/low-profile lozenges replace bright wire rims as the only ornamental gold detail.
 cy,r,h=.066,.014,.0025;center=(cx,cy,cz);ids=[batch.vert((cx+x,cy+y,cz+z)) for x,y,z in [(r,0,0),(0,0,r),(-r,0,0),(0,0,-r),(0,h,0),(0,-h,0)]]
 for i in range(4):j=(i+1)%4;batch.add([ids[i],ids[j],ids[4]],center);batch.add([ids[i],ids[5],ids[j]],center)

def build(out):
 bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1.0
 batches={n:Batch(n) for n in PALETTE};wood,dark,cloth,leather,brass=batches.values();xz=cloth_slab(cloth)
 # Low stepped apron/plinth narrowed after actual portrait projection clipping. A deeper cabinet/legs would require later stage/floor approval.
 box(dark,(0,-.099,0),(2.52,.022,1.38),.005);box(dark,(0,-.077,0),(2.48,.022,1.35),.004)
 for side in (-1,1):
  for axis,a,b in [('x',-RAIL_LONG_END,-RAIL_SIDE_GAP),('x',RAIL_SIDE_GAP,RAIL_LONG_END),('z',-RAIL_SHORT_END,RAIL_SHORT_END)]:
   mid=(a+b)/2;length=b-a;extent=(length,.064,.065) if axis=='x' else (.065,.064,length)
   box(wood,rail_position(axis,side,mid,.0525,.032),extent,.0045,axis)
   skirt_extent=(length,.060,.058) if axis=='x' else (.058,.060,length)
   box(dark,rail_position(axis,side,mid,.056,-.036),skirt_extent,.004,axis)
   cushion(cloth,axis,side,a,b)
   bar_extent=(length-.10,.0024,.0032) if axis=='x' else (.0032,.0024,length-.10)
   box(brass,rail_position(axis,side,mid,.073,.0645),bar_extent,.00045,axis)
 for x in (-CX,CX):
  for z in (-CZ,CZ):pocket(leather,x,z,.084,.076)
 for side in (-1,1):
  pocket(leather,0,side*(SIDE_START+SIDE_BACK)/2,.080,.0735)
  for x in (-.96,-.62,-.3,.3,.62,.96):diamond(brass,x,side*.608)
 objects=[b.object() for b in batches.values()]
 for obj in bpy.context.selected_objects:obj.select_set(False)
 for obj in objects:obj.select_set(True)
 bpy.context.view_layer.objects.active=objects[0];bpy.context.preferences.filepaths.save_version=0
 blend=out/'hero_table_v2.blend';glb=out/'hero_table_v2.glb';bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
 bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_draco_mesh_compression_enable=False,use_selection=True,export_yup=True,export_normals=True,export_texcoords=True,export_materials='EXPORT',export_extras=False,export_animations=False,export_cameras=False,export_lights=False)
 print('DALVETER_HERO_V2',json.dumps({'blender':bpy.app.version_string,'unit':'m','batches':len(objects),'cloth_boundary_vertices':len(xz),'bytes':glb.stat().st_size,'sha256':hashlib.sha256(glb.read_bytes()).hexdigest()}),flush=True)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',required=True,type=Path);args=p.parse_args(sys.argv[sys.argv.index('--')+1:]);o=args.out.resolve();o.mkdir(parents=True,exist_ok=False);build(o)
