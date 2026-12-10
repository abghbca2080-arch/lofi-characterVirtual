import bpy, math
from mathutils import Vector
from pathlib import Path

OUT=Path(__file__).resolve().parent/'assets'/'blot'/'ThatchUmbrella.glb'
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)

def mat(name,color,rough=.9):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=(*color,1); bs.inputs['Roughness'].default_value=rough
    return m

wood=mat('Warm natural wood',(.24,.13,.065),.82)
straw=[mat('Dry straw '+str(i),c,.96) for i,c in enumerate([(.57,.38,.16),(.69,.48,.22),(.76,.57,.29),(.48,.31,.12)])]
objects=[]
def keep(obj,name,material):
    obj.name=name; obj.data.materials.append(material); objects.append(obj)
    for p in obj.data.polygons:p.use_smooth=True
    return obj
def cylinder_between(name,a,b,r,material,vertices=10):
    a,b=Vector(a),Vector(b); delta=b-a
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=r,depth=delta.length,location=(a+b)*.5)
    o=bpy.context.object; o.rotation_euler=delta.to_track_quat('Z','Y').to_euler(); return keep(o,name,material)

# Single sturdy pole and radial rafters keep the covered area open underneath.
bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.105,depth=4.25,location=(0,0,2.125))
keep(bpy.context.object,'Umbrella pole',wood)
bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12,location=(0,0,4.08))
keep(bpy.context.object,'Rafter hub',wood)
for i in range(20):
    a=2*math.pi*i/20
    cylinder_between('Roof rafter',(0,0,4.1),(2.72*math.cos(a),2.72*math.sin(a),3.02),.035,wood,8)

# Broad, low-pitched thatch roof with a raised crown and layered dry-grass edge.
bpy.ops.mesh.primitive_cone_add(vertices=64,radius1=2.82,radius2=.36,depth=1.24,location=(0,0,3.58))
roof=keep(bpy.context.object,'Thick thatch canopy',straw[1])
for p in roof.data.polygons:p.use_smooth=(len(p.vertices)==4)
bpy.ops.mesh.primitive_cone_add(vertices=64,radius1=2.76,radius2=.48,depth=.38,location=(0,0,3.16))
keep(bpy.context.object,'Lower thatch skirt',straw[0])

# Individual tapered reed bundles make the eaves read as dry grass instead of a smooth cone.
for i in range(96):
    a=2*math.pi*i/96
    jitter=((i*17)%11-5)*.012
    upper=(2.12*math.cos(a),2.12*math.sin(a),3.72+jitter)
    lower=(2.84*math.cos(a),2.84*math.sin(a),2.83+jitter)
    a0,a1=Vector(upper),Vector(lower); delta=a1-a0
    bpy.ops.mesh.primitive_cone_add(vertices=6,radius1=.052,radius2=.026,depth=delta.length,location=(a0+a1)*.5)
    reed=bpy.context.object; reed.rotation_euler=delta.to_track_quat('Z','Y').to_euler()
    keep(reed,'Dry grass fringe',straw[(i//4)%len(straw)])

# A small bound-grass ring finishes the crown around the pole.
bpy.ops.mesh.primitive_torus_add(major_radius=.39,minor_radius=.085,major_segments=32,minor_segments=10,location=(0,0,4.22))
keep(bpy.context.object,'Thatch crown',straw[2])

bpy.ops.object.select_all(action='DESELECT')
for obj in objects:obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]; bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',export_apply=True,export_yup=True)
print('Created',OUT)
