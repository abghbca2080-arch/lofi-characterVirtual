import bpy, math
from mathutils import Quaternion
from pathlib import Path

OUT = Path(__file__).resolve().parent / 'assets' / 'blot' / 'Blot.glb'
OUT_BED = OUT.with_name('BlotBed.glb')
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)

def material(name, color, metal=0.0, rough=.35, emission=0.0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Metallic'].default_value=metal; bs.inputs['Roughness'].default_value=rough
    if emission:
        bs.inputs['Emission Color'].default_value=(*color,1); bs.inputs['Emission Strength'].default_value=emission
    return m

silver=material('Pearl silver',(0.69,.79,.84),.55,.26)
white=material('Face ivory',(.92,.97,1),.2,.22)
dark=material('Face screen',(.015,.045,.075),.35,.2)
cyan=material('Glowing cyan',(.02,.78,1),.2,.2,2.0)
gold=material('Warm gold',(1,.55,.12),.5,.25,.25)
joint=material('Blue grey joints',(.19,.29,.36),.7,.3)
parts=[]
def finish(obj,name,mat):
    obj.name=name; obj.data.materials.append(mat); parts.append(obj); return obj
def ball(name,loc,scale,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, location=loc)
    o=bpy.context.object; o.scale=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for p in o.data.polygons:p.use_smooth=True
    return finish(o,name,mat)
def cyl(name,loc,radius,depth,mat,radius2=None):
    if radius2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=radius,depth=depth,location=loc)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=radius,radius2=radius2,depth=depth,location=loc)
    o=bpy.context.object
    for p in o.data.polygons:p.use_smooth=True
    return finish(o,name,mat)

# Blot faces the lofi character (local -Y).
ball('Body shell',(0,0,1.28),(.64,.42,.73),silver)
ball('Chest plate',(0,-.18,1.34),(.51,.29,.59),white)
ball('Chest core',(0,-.455,1.34),(.17,.055,.17),cyan)
ball('Belt',(0,-.39,1.01),(.24,.045,.035),gold)
for x in [-.12,0,.12]: ball('Belt light',(x,-.435,1.01),(.025,.018,.025),cyan)
cyl('Neck',(0,0,2.06),.20,.2,joint)
ball('Head shell',(0,0,2.42),(.68,.51,.56),silver)
ball('Face plate',(0,-.12,2.43),(.59,.43,.46),white)
ball('Face screen',(0,-.49,2.43),(.52,.09,.34),dark)
for side in [-1,1]:
    suffix='L' if side<0 else 'R'; x=side*.22
    ball('Eye glow.'+suffix,(x,-.575,2.49),(.115,.035,.13),cyan)
    ball('Eye pupil.'+suffix,(x,-.605,2.47),(.045,.025,.075),dark)
    ball('Eye shine.'+suffix,(x-.025,-.628,2.52),(.025,.014,.03),white)
ball('Smile',(0,-.58,2.27),(.095,.025,.022),cyan)
for x in [-.43,.43]: ball('Cheek',(x,-.47,2.30),(.045,.025,.03),gold)
for side in [-1,1]:
    suffix='L' if side<0 else 'R'
    ball('Ear joint.'+suffix,(side*.63,0,2.43),(.14,.15,.19),joint)
    ball('Ear cap.'+suffix,(side*.70,-.03,2.44),(.075,.1,.12),gold)
cyl('Antenna stem',(0,0,3.05),.035,.24,gold)
ball('Antenna light',(0,0,3.20),(.09,.09,.09),cyan)
for side in [-1,1]:
    suffix='L' if side<0 else 'R'
    x=side*.62
    ball('Shoulder.'+suffix,(x,0,1.77),(.19,.19,.19),joint)
    cyl('Upper arm.'+suffix,(x,-.02,1.47),.14,.42,silver)
    ball('Elbow.'+suffix,(x,-.02,1.24),(.14,.14,.14),gold)
    cyl('Forearm.'+suffix,(x,-.03,1.02),.115,.36,white)
    ball('Hand.'+suffix,(x,-.07,.82),(.15,.13,.13),silver)
    x=side*.25
    cyl('Leg.'+suffix,(x,0,.38),.16,.48,silver)
    ball('Foot.'+suffix,(x,-.12,.13),(.19,.30,.13),white)
    ball('Foot light.'+suffix,(x,-.39,.13),(.05,.018,.025),cyan)
ball('Backpack',(0,.38,1.4),(.40,.23,.43),joint)
for x in [-.22,.22]: ball('Backpack trim',(x,.51,1.4),(.08,.12,.25),gold)
bpy.ops.mesh.primitive_torus_add(major_radius=.72,minor_radius=.018,major_segments=48,minor_segments=8,location=(0,0,.035))
ring=finish(bpy.context.object,'Pet halo',cyan); ring.rotation_euler[0]=0

# A compact armature gives Blot a real alternating arm and leg walk cycle.
arm_data=bpy.data.armatures.new('Blot rig'); arm=bpy.data.objects.new('Blot rig',arm_data); bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm; arm.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
root=arm_data.edit_bones.new('Root'); root.head=(0,0,0); root.tail=(0,0,.72)
spine=arm_data.edit_bones.new('Spine'); spine.head=(0,0,.65); spine.tail=(0,0,1.9); spine.parent=root
head=arm_data.edit_bones.new('Head'); head.head=(0,0,1.85); head.tail=(0,0,2.75); head.parent=spine
for side in [-1,1]:
    suffix='L' if side<0 else 'R'
    arm_bone=arm_data.edit_bones.new('Arm.'+suffix); arm_bone.head=(side*.62,0,1.77); arm_bone.tail=(side*.62,0,.82); arm_bone.parent=spine
    leg_bone=arm_data.edit_bones.new('Leg.'+suffix); leg_bone.head=(side*.25,0,.68); leg_bone.tail=(side*.25,-.08,.12); leg_bone.parent=root
    eye_bone=arm_data.edit_bones.new('Eye.'+suffix); eye_bone.head=(side*.22,-.57,2.43); eye_bone.tail=(side*.22,-.57,2.68); eye_bone.parent=head
bpy.ops.object.mode_set(mode='OBJECT')
for obj in parts:
    name=obj.name; x,y,z=obj.location
    if name.startswith('Eye') and name.endswith('.L'): bone_name='Eye.L'
    elif name.startswith('Eye') and name.endswith('.R'): bone_name='Eye.R'
    elif name.endswith('.L'): bone_name='Arm.L' if z<1.9 and abs(x)>.45 else ('Leg.L' if z<.72 else 'Head')
    elif name.endswith('.R'): bone_name='Arm.R' if z<1.9 and abs(x)>.45 else ('Leg.R' if z<.72 else 'Head')
    elif name=='Pet halo': bone_name='Root'
    elif name.startswith(('Face','Eye','Smile','Cheek','Antenna','Ear')) or z>2.0: bone_name='Head'
    elif z<.72 and abs(x)>.12: bone_name='Leg.L' if x<0 else 'Leg.R'
    elif z<1.9 and abs(x)>.45: bone_name='Arm.L' if x<0 else 'Arm.R'
    else: bone_name='Spine'
    group=obj.vertex_groups.new(name=bone_name); group.add(list(range(len(obj.data.vertices))),1.0,'REPLACE')
    mod=obj.modifiers.new('Blot skin','ARMATURE'); mod.object=arm; obj.parent=arm
bpy.ops.object.select_all(action='DESELECT')
for p in parts:p.select_set(True)
bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join(); body=bpy.context.object; body.name='Blot body'
scene=bpy.context.scene
scene.frame_start=1; scene.frame_end=73; scene.render.fps=24
arm.animation_data_create(); action=bpy.data.actions.new('Walk'); arm.animation_data.action=action
frames=[(1,0),(7,1),(13,0),(19,-1),(25,0),(31,1),(37,0),(43,-1),(49,0),(55,1),(61,0),(67,-1),(73,0)]
for frame,swing in frames:
    root_pose=arm.pose.bones['Root']; root_pose.rotation_mode='XYZ'; root_pose.location=(0,0,.035 if frame%12==7 else 0)
    root_pose.keyframe_insert(data_path='location',frame=frame,group='Root')
    for suffix,side in [('L',-1),('R',1)]:
        leg=arm.pose.bones['Leg.'+suffix]; leg.rotation_mode='XYZ'; leg.rotation_euler[0]=swing*.48*side
        leg.keyframe_insert(data_path='rotation_euler',frame=frame,group='Leg.'+suffix)
        arm_pose=arm.pose.bones['Arm.'+suffix]; arm_pose.rotation_mode='XYZ'; arm_pose.rotation_euler[0]=-swing*.32*side
        arm_pose.keyframe_insert(data_path='rotation_euler',frame=frame,group='Arm.'+suffix)
    head_pose=arm.pose.bones['Head']; head_pose.rotation_mode='XYZ'; head_pose.rotation_euler[2]=math.sin((frame-1)*2*math.pi/48)*.14
    head_pose.keyframe_insert(data_path='rotation_euler',frame=frame,group='Head')
for frame,closed in [(1,False),(34,False),(35,True),(36,True),(37,False),(73,False)]:
    for suffix in ['L','R']:
        eye=arm.pose.bones['Eye.'+suffix]; eye.scale=(1,.08 if closed else 1,1)
        eye.keyframe_insert(data_path='scale',frame=frame,group='Eye.'+suffix)
walk_track=arm.animation_data.nla_tracks.new(); walk_track.name='Walk'
walk_track.strips.new('Walk',1,action)
arm.animation_data.action=None
idle=bpy.data.actions.new('Idle'); arm.animation_data.action=idle
for frame,angle in [(1,0),(19,.16),(37,0),(55,-.16),(73,0)]:
    head_pose=arm.pose.bones['Head']; head_pose.rotation_mode='XYZ'; head_pose.rotation_euler[2]=angle
    head_pose.keyframe_insert(data_path='rotation_euler',frame=frame,group='Head')
for frame,closed in [(1,False),(34,False),(35,True),(36,True),(37,False),(73,False)]:
    for suffix in ['L','R']:
        eye=arm.pose.bones['Eye.'+suffix]; eye.scale=(1,.08 if closed else 1,1)
        eye.keyframe_insert(data_path='scale',frame=frame,group='Eye.'+suffix)
idle_track=arm.animation_data.nla_tracks.new(); idle_track.name='Idle'
idle_track.strips.new('Idle',1,idle)
arm.animation_data.action=None
scene.frame_start=1; scene.frame_end=73; scene.frame_set(1)
bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active=arm
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',export_animations=True,export_nla_strips=True,export_skins=True,export_apply=True,export_yup=True)
print('Created',OUT)

# A separate, unrigged cushion stays at Blot's resting place in the garden.
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bed_outer=material('Bed fabric - deep teal',(.12,.28,.32),0,.92)
bed_inner=material('Bed fabric - soft linen',(.64,.57,.43),0,.96)
bed_trim=material('Bed piping - muted gold',(.55,.34,.16),0,.8)
parts=[]
ball('Soft padded base',(0,0,.11),(.48,.36,.10),bed_outer)
ball('Soft sleeping cloth',(0,-.01,.16),(.36,.25,.08),bed_inner)
bpy.ops.mesh.primitive_torus_add(major_radius=.38,minor_radius=.055,major_segments=48,minor_segments=12,location=(0,0,.12))
rim=bpy.context.object; rim.scale=(1.2,.85,.82); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
for face in rim.data.polygons: face.use_smooth=True
finish(rim,'Raised padded rim',bed_outer)
bpy.ops.mesh.primitive_torus_add(major_radius=.41,minor_radius=.009,major_segments=48,minor_segments=8,location=(0,0,.165))
finish(bpy.context.object,'Decorative bed piping',bed_trim)
bpy.ops.object.select_all(action='DESELECT')
for obj in parts: obj.select_set(True)
bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=str(OUT_BED),export_format='GLB',export_apply=True,export_yup=True)
print('Created',OUT_BED)
