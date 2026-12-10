# Rigged character – deliverables

## Run the website
```
cd <this folder>
python3 serve.py          # or: python3 -m http.server 8000   → open http://localhost:8000
```
Needs only a WebGL2 browser (Chrome, Edge, Firefox, Safari 15+). **No internet, CDN or libraries** – the viewer (`viewer.js`) is self-contained. Opening `index.html` by double-click will **not** work (browsers block .glb over file://), so use the server.
Pick an activity on the left. Hold WASD or the arrow keys to move the character relative to the camera; this switches to Walking automatically, the camera follows, and movement is bounded to the garden. Enable "Auto walk" to have the character roam around the garden; manual movement temporarily takes priority and automatic roaming resumes when you release the controls. Selecting Coding or Sleeping returns the character to the desk and stops auto-walk. The Fox and Deer continue roaming autonomously. "Lofi state view" restores the wide, steady composition of the character, table, shelter, and Blot. Auto-rotate keeps that view for most of a repeating 25-minute cycle, with a two-minute slow side-to-side sweep at minute 6 and a one-minute elevated cinematic view at minute 17. Choose left-to-right, right-to-left, or alternating sweep direction. The camera returns smoothly to Lofi state between and after these brief views. Speed slider and "Show skeleton" are also in the panel. Bones cross-fade (0.5 s) between activities; props switch instantly.

The desk, laptop, and coffee cup are lowered 5 cm in the viewer; the character and chair keep their original positions.

Blot is a small animated GLB pet in the same WebGL scene as the lofi character. Blot stays on the character's right, near the table, gently wandering within 1.1–2.15 scene units at a relaxed pace. Its walk clip swings its arms and legs, turns its head to glance around, and blinks; its idle clip keeps the head glances and blinks going while it waits. Blot lies down on its small fabric bed when the character sleeps or after one minute of continuous Coding, then stands back up when the character wakes or leaves Coding. A broad dry-grass umbrella canopy shelters the workstation and Blot's resting spot. Blot's model, animations, bed, and canopy are in `assets/blot/`; rebuild them with `blender --background --python build_blot_glb.py` and `blender --background --python build_thatch_umbrella.py`.

## OBS controls
Keep the local server running. In OBS, add a Browser Source for the clean scene using `http://localhost:8000/?broadcast=1`. Then open **View → Docks → Custom Browser Docks**, add a dock named `Character Controls` with URL `http://localhost:8000/obs-controls.html`, and drag that dock beside the Audio Mixer. The dock has activity, speed, view, hold-to-move, auto-walk, night/rain toggles, and automatic-cycle controls. Set a duration in minutes for Coding, Sleeping, and Walking, then select **Start cycle** to run them in that order repeatedly; selecting an activity manually or pressing **Stop** ends the cycle. Enable **Night scene** and **Rain + puddles** independently for a rainy night look. The scene sidebar and status are hidden from viewers. If your server uses a different port, use that same port for both URLs.

## Files
| File | What |
|---|---|
| `character_rigged_blink.glb` | The original character rig + 8 props + 9 activity clips, with fitted eyelids and a Blink morph animation |
| `character_rigged.glb` | Unchanged original rigged character GLB |
| `3d_character_blink.glb` | Source of the fitted eyelid mesh and Blink morph animation |
| `assets/kenney-nature-kit/` | Locally loaded garden models from Kenney Nature Kit |
| `assets/quaternius-animated-animal-pack/` | Locally loaded animated Fox and Deer models |
| `assets/blot/Blot.glb` | Blot's skinned robot model and looping Walk animation |
| `assets/blot/BlotBed.glb` | Small fabric pet bed beside the character |
| `assets/blot/ThatchUmbrella.glb` | Broad dry-grass shelter over the character and Blot |
| `animations/01..09_*.glb` | One animation-only GLB per clip (skeleton + that clip + its props, no mesh; ~50–300 KB each) |
| `activities.json` | Active clip → props/loop table used by the website (Coding, Sleeping, Walking) |
| `activities_later.json` | Preserved definitions for activities not currently shown in the viewer |
| `index.html`, `viewer.js`, `serve.py` | Interactive viewer (own WebGL2 renderer, no dependencies) |
| `obs-controls.html`, `obs-controls.js` | OBS dock controls, connected to the viewer with BroadcastChannel |
| `tests/` | Browser test scripts (Playwright) + the screenshots they captured |
| `build_blend.py` | Builds the .blend from the GLB (see below) |
| `build_blot_glb.py` | Rebuilds Blot's model, animations, and fabric bed |
| `build_thatch_umbrella.py` | Rebuilds the dry-grass canopy |
| `pipeline_source/` | Python source that produced everything (rig, weights, IK, clips, exporter, verifier) |
| `final_A.png`, `final_B.png` | Frames rendered *from the exported GLB* by an independent reader |

## Animation clips
The active viewer features are Coding, Sleeping, and Walking. The Coding view faces the laptop's inner display, where an animated JavaScript editor appears; the laptop lid's outer face remains unchanged. Coffee_Drinking, Guitar_Playing, Reading, Mobile_Gaming, Scrolling_Reels, and Football_Kick are preserved in `activities_later.json` for later use. The nine activity clips remain in the character GLB; the viewer loads only clips listed in `activities.json`. The clips are bone-driven and use their glTF animation names. All loop seamlessly (first key == last key) except Football_Kick (one-shot; the site replays it automatically when re-enabled). In Walking, the character holds a natural standing pose when idle; the full-body walk cycle and root movement run only while WASD or arrow keys are held, then blend back to standing when released. The camera follows while moving. `Blink` animates the two eyelid morph targets and loops automatically in the viewer.

## Making the .blend  (NOT produced – needs Blender)
Blender is not available where this was built, so **the .blend was not produced and `build_blend.py` has never been run**. On your machine:
```
blender --background --python build_blend.py -- character_rigged_blink.glb character_rigged_blink.blend
```
(or File → Import → glTF 2.0 and open `character_rigged_blink.glb`; activity clips import as bone Actions and `Blink` remains a shape-key Action).

## Skeleton
Root › Hips › Spine/Spine1/Spine2 › Neck › Head; Shoulder › Arm › ForeArm › Hand › 5 fingers × 3 joints (each side); UpLeg › Leg › Foot › ToeBase (each side). Mixamo-style names, +Z forward, Y up, 1.78 m tall (your node scale of 1.783 was baked into the mesh).

## Known limitations
* Fingers: the source mesh has fused, mitten-like fingers, so finger bones bend the hand as a soft group, not four independent fingers.
* Mesh quality: <0.2 % of edges stretch >3× in any pose (worst: hip fold when seated, fused fingers). Fixing this fully needs retopology or manual weight painting in Blender.
* Skin weights are automatic (surface heat diffusion), not hand-painted.
* The 9 clips that were in your original file only moved the whole object; they were replaced.

## Garden environment
The viewer adds a green outdoor setting with trees, bushes, grass, mushrooms, and purple/red/yellow flowers around the existing character, desk and laptop. Trees form three rings around the scene, with an outer ring up to 28 scene units; generated grass starts at least 3.8 units from the origin, leaving a clear zone around the character and desk. The Fox and Deer are skeletal GLB models from Quaternius' [Ultimate Animated Animal Pack](https://quaternius.com/), licensed CC0 1.0; see `assets/quaternius-animated-animal-pack/License.txt` for the glTF source folder and license link. Both animals play their Walk clips and patrol larger independent paths while the character is controlled with WASD or the arrow keys. The active character GLB retains all nine activity clips and adds the fitted Eyelids mesh plus its standard `Blink` morph-weight animation; the viewer loops that clip automatically. No external resources are fetched when running the viewer.

## Browser test (what was actually run)
Headless Chromium (software WebGL2): loaded the combined 35.7 MB GLB, built the three active activity buttons, verified the movement controls and animal roaming, and checked that Blink weights animate from open to closed while the eyelid mesh follows the Head node. **Zero console errors or failed requests.** Not tested: real GPU performance, Safari/Firefox, touch/pinch, mobile.
