"""Build the .blend (rig + activity and blink actions) from the exported GLB.
Run:  blender --background --python build_blend.py -- character_rigged_blink.glb character_rigged_blink.blend
Requires Blender 3.6+ (glTF importer is built in)."""
import bpy, sys
argv=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
glb=argv[0] if argv else 'character_rigged_blink.glb'; out=argv[1] if len(argv)>1 else 'character_rigged_blink.blend'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE'); arm.name='CharacterRig'
print('bones:',len(arm.data.bones))
ad=arm.animation_data_create()
acts=[a for a in bpy.data.actions]
for a in acts: a.use_fake_user=True; a.use_frame_range=True
# Keep the Blink shape-key action on the eyelid mesh; only bone clips belong on the armature NLA.
arm_acts=[a for a in acts if any(f.data_path.startswith('pose.bones[') for f in a.fcurves)]
for a in acts: a.name=a.name.split('|')[-1]
for a in arm_acts:
    name=a.name
    tr=ad.nla_tracks.new(); tr.name=name; st=tr.strips.new(name,int(a.frame_range[0]),a); st.name=name; tr.mute=True
ad.action=arm_acts[0] if arm_acts else None
bpy.ops.wm.save_as_mainfile(filepath=out); print('saved',out,'actions:',[a.name for a in bpy.data.actions])
