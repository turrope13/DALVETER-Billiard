"""Original DALVETER decorative rail trim; Blender 4.x, no dependencies/downloads.
Usage: blender -b --factory-startup --threads 1 --python build_table_trim.py -- --out NEW_DIR
Target coordinates are Three.js metres (X table length, Y up, Z table width).
Blender conversion (x,-z,y) exports glTF Y-up back to the same target coordinates.
"""
import argparse, math, sys, json, hashlib
from pathlib import Path
import bpy
from mathutils import Vector

L,W=2.24,1.12
RAIL_H,RAIL_T=.064,.085
MOUTH=.15
# Match C23 base materials; light catches actual geometric chamfers rather than painted noise.
PALETTE={'walnut':('#4a2e1c',.55,.08),'ebonized_wood':('#2a1a12',.70,.05),'satin_brass':('#c6a15b',.32,.72)}
def linear(c):return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4
def color(s):return tuple(linear(int(s[i:i+2],16)/255) for i in [1,3,5])+(1.,)
def point(v):return (v[0],-v[2],v[1])
class Batch:
    def __init__(self,name):self.name=name;self.v=[];self.f=[];self.uv=[];self.smooth=[]
    def vert(self,p):self.v.append(tuple(p));return len(self.v)-1
    def add(self,ids,reference=None,uv=None,smooth=False):
        ids=list(ids);p=[Vector(self.v[i]) for i in ids];n=(p[1]-p[0]).cross(p[2]-p[0]);assert n.length>1e-12
        if reference is not None and n.dot(sum(p,Vector((0,0,0)))/len(p)-Vector(reference))<0:
            ids.reverse();p.reverse();n=-n
            if uv:uv=list(reversed(uv))
        if uv is None:
            # Per-face planar UV tiles. No textures in this asset, UVs reserved for future variants.
            u=(p[1]-p[0]).normalized();v=n.normalized().cross(u);a=[x.dot(u) for x in p];b=[x.dot(v) for x in p]
            du=max(a)-min(a);dv=max(b)-min(b);assert du>1e-10 and dv>1e-10
            uv=[((x-min(a))/du,(y-min(b))/dv) for x,y in zip(a,b)]
        self.f.append(tuple(ids));self.uv.append(list(uv));self.smooth.append(smooth)
    def object(self):
        mesh=bpy.data.meshes.new(self.name+'Mesh');mesh.from_pydata([point(p) for p in self.v],[],self.f);mesh.update()
        assert not mesh.validate(verbose=True),self.name
        uv=mesh.uv_layers.new(name='SurfaceUV')
        for poly,coords,smooth in zip(mesh.polygons,self.uv,self.smooth):
            poly.use_smooth=smooth
            for i,(u,v) in zip(poly.loop_indices,coords):uv.data[i].uv=(u,v)
        obj=bpy.data.objects.new(self.name,mesh);bpy.context.scene.collection.objects.link(obj)
        rgb,rough,metal=PALETTE[self.name];m=bpy.data.materials.new(self.name);m.use_nodes=True;m.use_backface_culling=True;m.diffuse_color=color(rgb)
        bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=color(rgb);bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
        mesh.materials.append(m);obj['original_asset']='DALVETER rail trim v1';obj['casts_shadow']=self.name!='satin_brass';obj['receives_shadow']=self.name!='satin_brass'
        return obj

def box(batch,center,extent,bevel,axis='x'):
    # Four closed octagonal sections: end-cap inset and full body. All chamfers are subtractive.
    ax,ay,az=extent[0]/2,extent[1]/2,extent[2]/2
    if axis=='z':ax,az=az,ax
    rings=[]
    for x,inset in [(-ax,bevel*.55),(-ax+bevel,0),(ax-bevel,0),(ax,bevel*.55)]:
        y,z=ay-inset,az-inset;c=bevel*.75
        assert min(y,z)>c
        cross=[(-y,-z+c),(-y+c,-z),(y-c,-z),(y,-z+c),(y,z-c),(y-c,z),(-y+c,z),(-y,z-c)]
        r=[]
        for yy,zz in cross:
            local=(x,yy,zz) if axis=='x' else (zz,yy,x)
            r.append(batch.vert(tuple(a+b for a,b in zip(center,local))))
        rings.append(r)
    batch.add(rings[0],center);batch.add(rings[-1],center)
    for a,b in zip(rings,rings[1:]):
        for i in range(8):j=(i+1)%8;batch.add([a[i],a[j],b[j],b[i]],center)

def rim(batch,cx,cz,R,major=20,minor=8):
    # Local decorative bounds exactly match the procedural torus: radius R+0.006, centre Y=.008.
    rings=[]
    for i in range(major):
        t=math.tau*i/major;r=[]
        for j in range(minor):
            v=math.tau*j/minor;rad=R+.006*math.cos(v)
            r.append(batch.vert((cx+rad*math.cos(t),.008+.006*math.sin(v),cz+rad*math.sin(t))))
        rings.append(r)
    for i in range(major):
        for j in range(minor):
            ii=(i+1)%major;jj=(j+1)%minor
            batch.add([rings[i][j],rings[i][jj],rings[ii][jj],rings[ii][j]],uv=[(i/major,j/minor),(i/major,(j+1)/minor),((i+1)/major,(j+1)/minor),((i+1)/major,j/minor)],smooth=True)

def diamond(batch,cx,cy,cz):
    # Original beveled-height eight-faced inlay (4.9 mm half-height), not a floating add-on.
    r=.014;h=r*.35;center=(cx,cy,cz);ids=[batch.vert((cx+x,cy+y,cz+z)) for x,y,z in [(r,0,0),(0,0,r),(-r,0,0),(0,0,-r),(0,h,0),(0,-h,0)]]
    for i in range(4):j=(i+1)%4;batch.add([ids[i],ids[j],ids[4]],center);batch.add([ids[i],ids[5],ids[j]],center)

def build(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1.0
    batches={s:Batch(s) for s in PALETTE};wood,dark,brass=(batches[s] for s in PALETTE)
    seg=(L-MOUTH)/2-.01;cx=MOUTH/2+seg/2
    for s in (1,-1):
        for x in (-cx,cx):box(wood,(x,RAIL_H/2,s*(W/2+RAIL_T/2)),(seg,RAIL_H,RAIL_T),.003)
        box(wood,(s*(L/2+RAIL_T/2),RAIL_H/2,0),(RAIL_T,RAIL_H,W-.2),.003,'z')
    box(dark,(0,-.07,0),(L+.36,.08,W+.36),.005)
    for x in (-L/2-.012,L/2+.012):
        for z in (-W/2-.012,W/2+.012):rim(brass,x,z,.074)
    for z in (-W/2-.02,W/2+.02):rim(brass,0,z,.064)
    for s in (1,-1):
        for x in (-.96,-.62,-.3,.3,.62,.96):diamond(brass,x,RAIL_H+.004,s*(W/2+RAIL_T*.55))
    objs=[v.object() for v in batches.values()]
    for obj in bpy.context.selected_objects:obj.select_set(False)
    for obj in objs:obj.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    bpy.context.preferences.filepaths.save_version=0
    # No cameras, lights or images in master. All original geometry/materials editable in Blender.
    blend=out/'table_trim_v1.blend';glb=out/'table_trim_v1.glb'
    bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_draco_mesh_compression_enable=False,use_selection=True,export_yup=True,export_normals=True,export_texcoords=True,export_materials='EXPORT',export_extras=False,export_animations=False,export_cameras=False,export_lights=False)
    print('DV_TRIM_BUILD',json.dumps({'blender':bpy.app.version_string,'unit':'m','objects':len(objs),'bytes':glb.stat().st_size,'sha256':hashlib.sha256(glb.read_bytes()).hexdigest()}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--out',required=True,type=Path);args=p.parse_args(sys.argv[sys.argv.index('--')+1:]);o=args.out.resolve();o.mkdir(parents=True,exist_ok=False);build(o)
