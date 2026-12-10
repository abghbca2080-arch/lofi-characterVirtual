'use strict';
// Self-contained WebGL2 glTF viewer (no libraries, no CDN). Skinned mesh + props + animation + crossfade.
const $ = id => document.getElementById(id), status = $('status');
const isBroadcastOutput = new URLSearchParams(location.search).get('broadcast') === '1';
if (isBroadcastOutput) document.body.classList.add('broadcast-mode');
const ICON = { Coding: '💻', Coffee_Drinking: '☕', Sleeping: '😴', Guitar_Playing: '🎸', Reading: '📖', Mobile_Gaming: '🎮', Scrolling_Reels: '📱', Walking: '🚶', Football_Kick: '⚽' };
const CAM = {
  Coding: [110, 12, 6.5, 0, 0.85, 0.3], Coffee_Drinking: [40, 12, 3.2, 0, 0.85, 0.3], Sleeping: [40, 10, 3.0, 0, 0.7, 0.2], Guitar_Playing: [35, 10, 2.8, 0, 0.85, 0.2],
  Reading: [35, 10, 2.8, 0, 0.9, 0.25], Mobile_Gaming: [30, 10, 2.5, 0, 0.9, 0.25], Scrolling_Reels: [30, 8, 2.8, 0, 0.95, 0.1], Walking: [55, 14, 7.5, 0, 1.05, 0], Football_Kick: [75, 8, 4.2, 0, 0.8, 0.3]
}; // yaw,pitch,dist,target. Coding is the named wide "Lofi state" composition.
const AUTO_CAMERA_CYCLE = 25 * 60;
const AUTO_CAMERA_SWEEP_START = 6 * 60, AUTO_CAMERA_SWEEP_DURATION = 2 * 60;
const AUTO_CAMERA_ALT_START = 17 * 60, AUTO_CAMERA_ALT_DURATION = 60;
const AUTO_CAMERA_SWEEP_DEGREES = 24;
const WALK_SPEED = 0.5 / (0.6 * 1.1), WORLD_RADIUS = 24, AUTO_WALK_RADIUS = 12, AUTO_WALK_WAYPOINT_STEP = 0.16, AUTO_WALK_ARRIVAL_DISTANCE = 0.55, FURNITURE_DROP = 0.05, FADE = 0.5, WALK_IDLE_TIME = 0.1, WALK_BLEND_SECONDS = 0.18;
const LOWERED_FURNITURE_NAMES = new Set(['Prop_Desk', 'Prop_Laptop', 'Prop_CoffeeCup']);
if (location.protocol === 'file:') { status.innerHTML = '<div id="err">Serve over HTTP (browsers block .glb from file://):\n  python3 serve.py\nthen open http://localhost:8000</div>'; throw new Error('file://'); }
const canvas = $('gl'); const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
if (!gl) { status.innerHTML = '<div id="err">WebGL2 is not available in this browser.</div>'; throw new Error('no webgl2'); }
// ---------- math (column-major)
const mat = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b, o = new Float32Array(16)) { for (let c = 0; c < 4; c++)for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++)s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s } return o },
  fromTQ(t, q, o = new Float32Array(16)) { const [x, y, z, w] = q; o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y + z * w); o[2] = 2 * (x * z - y * w); o[3] = 0; o[4] = 2 * (x * y - z * w); o[5] = 1 - 2 * (x * x + z * z); o[6] = 2 * (y * z + x * w); o[7] = 0; o[8] = 2 * (x * z + y * w); o[9] = 2 * (y * z - x * w); o[10] = 1 - 2 * (x * x + y * y); o[11] = 0; o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o },
  persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / a; o[5] = t; o[10] = (fa + n) / (n - fa); o[11] = -1; o[14] = 2 * fa * n / (n - fa); return o },
  lookAt(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l; let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l; const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1])
  }
};
function slerp(a, ao, b, bo, u, o, oo) {
  let ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3]; let d = ax * bx + ay * by + az * bz + aw * bw; if (d < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; d = -d }
  let s0, s1; if (d > 0.9995) { s0 = 1 - u; s1 = u } else { const th = Math.acos(d), sn = Math.sin(th); s0 = Math.sin((1 - u) * th) / sn; s1 = Math.sin(u * th) / sn }
  const x = s0 * ax + s1 * bx, y = s0 * ay + s1 * by, z = s0 * az + s1 * bz, w = s0 * aw + s1 * bw, l = Math.hypot(x, y, z, w); o[oo] = x / l; o[oo + 1] = y / l; o[oo + 2] = z / l; o[oo + 3] = w / l
}
// ---------- shaders
const NORMALS_GLSL = `
mat3 tbn(vec3 N,vec3 p,vec2 uv){vec3 dp1=dFdx(p),dp2=dFdy(p);vec2 du1=dFdx(uv),du2=dFdy(uv);vec3 dp2p=cross(dp2,N),dp1p=cross(N,dp1);vec3 T=dp2p*du1.x+dp1p*du2.x;vec3 B=dp2p*du1.y+dp1p*du2.y;float inv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12));return mat3(T*inv,B*inv,N);}
uniform float u_night;
vec3 light(vec3 base,vec3 N,vec3 P,float rough,float metal,vec3 emis){
 vec3 V=normalize(u_eye-P),L=normalize(vec3(0.45,0.8,0.55)),H=normalize(L+V);
 float nl=max(dot(N,L),0.0),hemi=N.y*0.5+0.5;
 vec3 ambDay=mix(vec3(0.20,0.18,0.17),vec3(0.55,0.62,0.78),hemi);
 vec3 ambNight=mix(vec3(0.045,0.055,0.10),vec3(0.16,0.20,0.34),hemi);
 vec3 amb=mix(ambDay,ambNight,u_night),direct=mix(vec3(1.0,0.96,0.9),vec3(0.40,0.50,0.78),u_night);
 float sp=pow(max(dot(N,H),0.0),mix(8.0,120.0,1.0-rough))*(1.0-rough*0.8);
 vec3 diff=base*(1.0-metal*0.8);vec3 c=diff*(amb*0.9+direct*nl*1.1*mix(1.0,0.16,u_night))+mix(vec3(0.04),base,metal)*sp*nl*0.8*mix(1.0,0.2,u_night)+emis;return c;}`;
const SKIN_VS = `#version 300 es
layout(location=0) in vec3 a_pos;layout(location=1) in vec3 a_nrm;layout(location=2) in vec2 a_uv;layout(location=3) in uvec4 a_j;layout(location=4) in vec4 a_w;
uniform mat4 u_vp;uniform mat4 u_bones[64];out vec3 v_p;out vec3 v_n;out vec2 v_uv;
void main(){mat4 s=a_w.x*u_bones[a_j.x]+a_w.y*u_bones[a_j.y]+a_w.z*u_bones[a_j.z]+a_w.w*u_bones[a_j.w];vec4 wp=s*vec4(a_pos,1.0);v_p=wp.xyz;v_n=mat3(s)*a_nrm;v_uv=a_uv;gl_Position=u_vp*wp;}`;
const SKIN_FS = `#version 300 es
precision highp float;in vec3 v_p;in vec3 v_n;in vec2 v_uv;uniform sampler2D t_base,t_norm,t_mr;uniform vec3 u_eye;out vec4 o;${NORMALS_GLSL}
void main(){vec3 N=normalize(v_n);if(!gl_FrontFacing)N=-N;mat3 TBN=tbn(N,v_p,v_uv);vec3 nm=texture(t_norm,v_uv).xyz*2.0-1.0;N=normalize(TBN*vec3(nm.xy,nm.z));
 vec3 base=texture(t_base,v_uv).rgb;vec2 mr=texture(t_mr,v_uv).gb;vec3 c=light(base,N,v_p,mr.x,mr.y,vec3(0));o=vec4(pow(c,vec3(1.0/2.2)),1.0);}`;
const ANIMAL_VS = `#version 300 es
layout(location=0) in vec3 a_pos;layout(location=1) in vec3 a_nrm;layout(location=3) in uvec4 a_j;layout(location=4) in vec4 a_w;layout(location=5) in vec4 a_col;
uniform mat4 u_vp;uniform mat4 u_bones[64];out vec3 v_p;out vec3 v_n;out vec4 v_c;
void main(){mat4 s=a_w.x*u_bones[a_j.x]+a_w.y*u_bones[a_j.y]+a_w.z*u_bones[a_j.z]+a_w.w*u_bones[a_j.w];vec4 wp=s*vec4(a_pos,1.0);v_p=wp.xyz;v_n=mat3(s)*a_nrm;v_c=a_col;gl_Position=u_vp*wp;}`;
const ANIMAL_FS = `#version 300 es
precision highp float;in vec3 v_p;in vec3 v_n;in vec4 v_c;uniform vec3 u_eye;uniform vec4 u_color;out vec4 o;${NORMALS_GLSL}
void main(){vec3 N=normalize(v_n);if(!gl_FrontFacing)N=-N;vec3 c=light(u_color.rgb*v_c.rgb,N,v_p,0.55,0.0,vec3(0));o=vec4(pow(c,vec3(1.0/2.2)),1.0);}`;
const STAT_VS = `#version 300 es
layout(location=0) in vec3 a_pos;layout(location=1) in vec3 a_nrm;layout(location=5) in vec4 a_col;uniform mat4 u_vp,u_model;out vec3 v_p;out vec3 v_n;out vec4 v_c;
void main(){vec4 wp=u_model*vec4(a_pos,1.0);v_p=wp.xyz;v_n=mat3(u_model)*a_nrm;v_c=a_col;gl_Position=u_vp*wp;}`;
const STAT_FS = `#version 300 es
precision highp float;in vec3 v_p;in vec3 v_n;in vec4 v_c;uniform vec3 u_eye;uniform vec4 u_color;uniform vec3 u_emis;uniform float u_rough,u_metal;out vec4 o;${NORMALS_GLSL}
void main(){vec3 N=normalize(v_n);if(!gl_FrontFacing)N=-N;vec3 base=u_color.rgb*v_c.rgb;vec3 c=light(base,N,v_p,u_rough,u_metal,u_emis);o=vec4(pow(c,vec3(1.0/2.2)),1.0);}`;
const SCREEN_VS = `#version 300 es
layout(location=0) in vec3 a_pos;layout(location=1) in vec2 a_uv;uniform mat4 u_vp,u_model;out vec2 v_uv;
void main(){v_uv=a_uv;gl_Position=u_vp*u_model*vec4(a_pos,1.0);}`;
const SCREEN_FS = `#version 300 es
precision highp float;in vec2 v_uv;uniform sampler2D u_code;out vec4 o;void main(){o=texture(u_code,v_uv);}`;
const FLOOR_VS = `#version 300 es
layout(location=0) in vec2 a_p;uniform mat4 u_vp;out vec2 v_xz;void main(){v_xz=a_p;gl_Position=u_vp*vec4(a_p.x,0.0,a_p.y,1.0);}`;
const FLOOR_FS = `#version 300 es
precision highp float;in vec2 v_xz;uniform float u_off,u_night,u_rain,u_time;uniform vec3 u_eye;uniform vec2 u_shadow;out vec4 o;
void main(){vec2 p=vec2(v_xz.x,v_xz.y+u_off);float n=sin(p.x*0.72+sin(p.y*0.41))*cos(p.y*0.63+sin(p.x*0.36));
 float variation=0.5+0.5*n;vec3 day=mix(vec3(0.09,0.20,0.07),vec3(0.19,0.35,0.12),variation);
 vec3 night=mix(vec3(0.025,0.045,0.10),vec3(0.075,0.12,0.22),variation);vec3 c=mix(day,night,u_night);
 float d=length(v_xz-u_eye.xz);vec3 fog=mix(vec3(0.46,0.64,0.59),vec3(0.025,0.04,0.10),u_night);c=mix(c,fog,smoothstep(8.0,28.0,d)*0.42);
 float puddleNoise=sin(p.x*0.48+sin(p.y*0.35))*cos(p.y*0.55+sin(p.x*0.31));
 float puddle=smoothstep(0.18,0.72,puddleNoise)*u_rain,ripple=0.5+0.5*sin((p.x+p.y*0.8)*11.0-u_time*2.7);
 c=mix(c,vec3(0.035,0.07,0.13),puddle*0.72);c+=vec3(0.12,0.17,0.24)*puddle*(0.12+0.2*ripple);
 float sh=smoothstep(0.55,0.05,length((v_xz-u_shadow)*vec2(1.0,1.25)));c*=1.0-0.55*sh;o=vec4(pow(c,vec3(1.0/2.2)),1.0);}`;
const LINE_VS = `#version 300 es
layout(location=0) in vec3 a_pos;uniform mat4 u_vp;void main(){gl_Position=u_vp*vec4(a_pos,1.0);gl_PointSize=5.0;}`;
const LINE_FS = `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(0.3,1.0,0.5,1.0);}`;
const RAIN_VS = `#version 300 es
layout(location=0) in vec3 a_pos;uniform mat4 u_vp;void main(){gl_Position=u_vp*vec4(a_pos,1.0);}`;
const RAIN_FS = `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(0.68,0.79,0.96,0.58);}`;
function prog(vs, fs) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh) } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name) } return { p, u }
}
let P_SKIN, P_STAT, P_ANIMAL, P_FLOOR, P_LINE, P_SCREEN, P_RAIN;
let codeCanvas, codeContext, codeTexture, codeVAO, screenNodeIndex = -1, codeElapsed = 0, codeUploadTimer = 0;
// ---------- glTF parsing
const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
let G, BIN;
function acc(i) { const a = G.accessors[i], bv = G.bufferViews[a.bufferView], n = NC[a.type]; return new CT[a.componentType](BIN.buffer, BIN.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * n) }
function assetAcc(g, bin, i) { const a = g.accessors[i], bv = g.bufferViews[a.bufferView], n = NC[a.type]; return new CT[a.componentType](bin.buffer, bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * n) }
function parseGLB(buf) { const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB'); let off = 12, json, bin; while (off < buf.byteLength) { const len = dv.getUint32(off, true), typ = dv.getUint32(off + 4, true); const data = new Uint8Array(buf, off + 8, len); if (typ === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(data)); else if (typ === 0x004E4942) bin = data; off += 8 + len } return { json, bin } }
// ---------- scene state
let nodes = [], parentOf = [], order = [], joints = [], ibm, skinMesh = null, blinkMesh = null, blinkAnim = null, blinkTime = 0, blinkWeights = new Float32Array(2), statics = [], environmentStatics = [], animals = [], propNode = {}, anims = {}, acts = {}, tex = {}, NJ = 0;
let loweredFurnitureNodes = [];
let world = [], localT = [], localQ = [], restT = [], restQ = [];
const bones = new Float32Array(64 * 16);
const walkIdleT = new Float32Array(2000), walkIdleQ = new Float32Array(8000);
const WALK_STAND_NODES = ['Root', 'Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
let walkWeight = 0, walkIdleReady = false;
const cam = { yaw: 40, pitch: 12, dist: 3.2, tgt: [0, 0.85, 0.3], auto: false };
let cameraAutoTime = 0, cameraAutoBase = null;
function captureAutoCameraBase() { cameraAutoTime = 0; cameraAutoBase = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, tgt: [...cam.tgt] } }
function setLofiCamera() {
  const c = CAM.Coding;
  cam.yaw = c[0]; cam.pitch = c[1]; cam.dist = c[2]; cam.tgt = [player.x + c[3], c[4], player.z + c[5]];
  if (cam.auto) captureAutoCameraBase();
  $('camera-mode').textContent = cam.auto ? 'Lofi state · holding, then occasional cinematic views' : 'Stable Lofi state';
}
function setAutoCamera(enabled) {
  cam.auto = !!enabled;
  if (cam.auto) { setLofiCamera(); captureAutoCameraBase() }
  else { cameraAutoBase = null; $('camera-mode').textContent = 'Stable Lofi state'; setLofiCamera() }
  publishObsState();
}
function autoCameraDirection(cycleIndex) {
  const choice = $('rot-dir').value;
  return choice === 'right-to-left' || (choice === 'alternate' && cycleIndex % 2 === 1) ? -1 : 1;
}
function ease01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x) }
function updateAutoCamera(t, base) {
  const cycleIndex = Math.floor(t / AUTO_CAMERA_CYCLE), phase = t % AUTO_CAMERA_CYCLE;
  const direction = autoCameraDirection(cycleIndex);
  let yawOffset = 0, pitchOffset = 0, zoom = 1, targetYOffset = 0, mode = 'Lofi state · holding';
  if (phase >= AUTO_CAMERA_SWEEP_START && phase < AUTO_CAMERA_SWEEP_START + AUTO_CAMERA_SWEEP_DURATION) {
    const p = (phase - AUTO_CAMERA_SWEEP_START) / AUTO_CAMERA_SWEEP_DURATION;
    // A slow side-to-side sweep that eases back to the stable composition at each end.
    yawOffset = direction * AUTO_CAMERA_SWEEP_DEGREES * Math.sin(2 * Math.PI * p);
    pitchOffset = 1.5 * Math.sin(Math.PI * p);
    zoom = 1 + 0.035 * Math.sin(Math.PI * p);
    mode = direction > 0 ? 'Lofi state · slow left/right sweep' : 'Lofi state · slow right/left sweep';
  } else if (phase >= AUTO_CAMERA_ALT_START && phase < AUTO_CAMERA_ALT_START + AUTO_CAMERA_ALT_DURATION) {
    const p = (phase - AUTO_CAMERA_ALT_START) / AUTO_CAMERA_ALT_DURATION;
    const lift = Math.sin(Math.PI * p);
    yawOffset = direction * 10 * lift;
    pitchOffset = 8 * lift;
    zoom = 1 + 0.08 * lift;
    targetYOffset = 0.12 * lift;
    mode = 'Lofi state · brief elevated cinematic view';
  }
  cam.yaw = base.yaw + yawOffset;
  cam.pitch = Math.max(4, Math.min(28, base.pitch + pitchOffset));
  cam.dist = Math.max(0.8, Math.min(12, base.dist * zoom));
  cam.tgt[0] = base.tgt[0]; cam.tgt[1] = base.tgt[1] + targetYOffset; cam.tgt[2] = base.tgt[2];
  $('camera-mode').textContent = mode;
}
const player = { x: 0, z: 0, yaw: 0 }, movementKeys = new Set();
const petFollowPosition = { x: 1.18, z: -0.84 };
let previousPlayerX = player.x, previousPlayerZ = player.z, petMoving = false, petWanderCountdown = 0, petWanderAngle = -0.95, petWanderRadius = 1.5;
let blotCodingElapsed = 0, blotAsleep = false, blotWakeElapsed = 0;
let autoWalk = false, autoWalkAngle = 0;
let cur = null, prev = null, fadeT = 0, paused = false, showSkel = false, floorOff = 0, propActive = null;
let nightMode = false, rainEnabled = false, weatherTime = 0;
const RAIN_SEEDS = Array.from({ length: 320 }, (_, i) => {
  const fract = value => value - Math.floor(value);
  return [fract(Math.sin((i + 1) * 127.1) * 43758.5453) * 18 - 9, fract(Math.sin((i + 1) * 269.5) * 24634.6345) * 18 - 9, fract(Math.sin((i + 1) * 91.7) * 12414.873)];
});
const rainPositions = new Float32Array(RAIN_SEEDS.length * 6);
const obsControlChannel = isBroadcastOutput && typeof BroadcastChannel === 'function' ? new BroadcastChannel('rigged-character-obs-control') : null;
const PET_MIN_DISTANCE = 1.1, PET_MAX_DISTANCE = 2.15;
function publishObsState() {
  if (!obsControlChannel) return;
  obsControlChannel.postMessage({ type: 'state', ready: !!cur && !!anims.Walking, activity: cur ? cur.name : '', speed: +$('spd').value, skeleton: showSkel, autoRotate: cam.auto, autoWalk, night: nightMode, rain: rainEnabled, moving: movementKeys.size > 0 || autoWalk });
}
function updatePetFollow(dt) {
  const playerMoved = Math.hypot(player.x - previousPlayerX, player.z - previousPlayerZ) > 0.001;
  const now = performance.now() / 1000;
  if (blotAsleep) {
    petWanderAngle = player.yaw - 0.95;
    petWanderRadius = 1.45;
  } else if (playerMoved) {
    petWanderAngle = player.yaw - 0.95 + Math.sin(now * 0.7) * 0.28;
    petWanderRadius = 1.45 + Math.sin(now * 0.9) * 0.2;
    petWanderCountdown = 0;
  } else {
    petWanderCountdown -= dt;
    if (petWanderCountdown <= 0) {
      petWanderAngle = player.yaw - 0.95 + (Math.random() - 0.5) * 0.75;
      petWanderRadius = 1.25 + Math.random() * 0.65;
      petWanderCountdown = 2.2 + Math.random() * 2.4;
    }
  }
  const targetX = player.x - Math.sin(petWanderAngle) * petWanderRadius;
  const targetZ = player.z - Math.cos(petWanderAngle) * petWanderRadius;
  const dx = targetX - petFollowPosition.x, dz = targetZ - petFollowPosition.z, distance = Math.hypot(dx, dz);
  if (distance > 8) { petFollowPosition.x = targetX; petFollowPosition.z = targetZ }
  else if (distance > 1e-6) {
    const travel = Math.min(distance, (playerMoved ? 1.35 : 0.55) * dt);
    petFollowPosition.x += dx / distance * travel;
    petFollowPosition.z += dz / distance * travel;
  }
  const fromPlayerX = petFollowPosition.x - player.x, fromPlayerZ = petFollowPosition.z - player.z;
  const separation = Math.hypot(fromPlayerX, fromPlayerZ);
  const clampedDistance = Math.max(PET_MIN_DISTANCE, Math.min(PET_MAX_DISTANCE, separation));
  if (separation > 1e-6 && clampedDistance !== separation) {
    petFollowPosition.x = player.x + fromPlayerX / separation * clampedDistance;
    petFollowPosition.z = player.z + fromPlayerZ / separation * clampedDistance;
  }
  petMoving = !blotAsleep && (playerMoved || Math.hypot(dx, dz) > 0.035);
  previousPlayerX = player.x; previousPlayerZ = player.z;
}
const act = (name) => ({ name, anim: anims[name], t: 0 });
function upload(arr, target = gl.ARRAY_BUFFER) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, arr, gl.STATIC_DRAW); return b }
function makeVAO(attrs, idx) { const v = gl.createVertexArray(); gl.bindVertexArray(v); for (const a of attrs) { gl.bindBuffer(gl.ARRAY_BUFFER, a.buf); gl.enableVertexAttribArray(a.loc); if (a.int) gl.vertexAttribIPointer(a.loc, a.n, a.type, 0, 0); else gl.vertexAttribPointer(a.loc, a.n, a.type, !!a.normalized, 0, 0) } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bindVertexArray(null); return v }
const CODE_LINES = [
  'const speed = 0.76;',
  'function move(player, keys) {',
  '  const direction = normalize(keys);',
  '  player.position.add(direction * speed);',
  '  if (direction.length) player.walk();',
  '}',
  '',
  'for (const animal of wildlife) {',
  '  animal.roam({ radius: 7 });',
  '  animal.play("Walk");',
  '}',
  '',
  'render(garden);'
];
function initCodeScreen() {
  codeCanvas = document.createElement('canvas'); codeCanvas.width = 512; codeCanvas.height = 320; codeContext = codeCanvas.getContext('2d');
  if (!codeContext) throw new Error('2D canvas is unavailable for the laptop display');
  codeTexture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, codeTexture); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const y0 = 0.03160969 + (0.09372626 - 0.03160969) * 0.06 + 0.0004, z0 = -0.15741834 + (-0.38924053 + 0.15741834) * 0.06 + 0.0001;
  const y1 = 0.03160969 + (0.09372626 - 0.03160969) * 0.94 + 0.0004, z1 = -0.15741834 + (-0.38924053 + 0.15741834) * 0.94 + 0.0001;
  const vertices = new Float32Array([
    -0.178, y0, z0, 0, 1, 0.178, y0, z0, 1, 1,
    0.178, y1, z1, 1, 0, -0.178, y1, z1, 0, 0
  ]);
  codeVAO = gl.createVertexArray(); gl.bindVertexArray(codeVAO); gl.bindBuffer(gl.ARRAY_BUFFER, upload(vertices)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, upload(new Uint16Array([0, 1, 2, 0, 2, 3]), gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null);
  renderCodeScreen();
}
function renderCodeScreen() {
  const ctx = codeContext, width = codeCanvas.width, height = codeCanvas.height, rowHeight = 22;
  ctx.fillStyle = '#0b111c'; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#182333'; ctx.fillRect(0, 0, width, 32);
  for (let i = 0; i < 3; i++) { ctx.fillStyle = ['#ff6b68', '#ffc857', '#53d769'][i]; ctx.beginPath(); ctx.arc(14 + i * 16, 16, 4, 0, Math.PI * 2); ctx.fill() }
  ctx.fillStyle = '#d6deeb'; ctx.font = '12px Consolas, monospace'; ctx.fillText('garden.js', 68, 20);
  ctx.fillStyle = '#55df9b'; ctx.beginPath(); ctx.arc(439, 16, 4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#9fb3c8'; ctx.fillText('RUNNING', 449, 20);
  ctx.fillStyle = '#101a28'; ctx.fillRect(0, 32, 42, height - 32); ctx.fillStyle = '#1f2c3c'; ctx.fillRect(42, 32, 1, height - 32);
  ctx.font = '15px Consolas, monospace'; ctx.textBaseline = 'alphabetic';
  const scroll = codeElapsed * 0.42, first = Math.floor(scroll), offset = (scroll - first) * rowHeight;
  const active = Math.floor(codeElapsed * 0.9) % CODE_LINES.length, tokenPattern = /(\/\/.*|"(?:[^"]*)"|'[^']*'|\b(?:const|let|function|return|if|for|of|new|true|false)\b|\b\d+(?:\.\d+)?\b)/g;
  for (let row = 0; row < 12; row++) {
    const index = (first + row) % CODE_LINES.length, y = 55 + row * rowHeight - offset, text = CODE_LINES[index];
    if (y < 43 || y > height - 3) continue;
    if (index === active) { ctx.fillStyle = '#132431'; ctx.fillRect(43, y - 17, width - 43, rowHeight) }
    ctx.fillStyle = '#526477'; ctx.fillText(String(index + 1).padStart(2, '0'), 8, y);
    let x = 54;
    for (const token of text.split(tokenPattern).filter(Boolean)) {
      ctx.fillStyle = token.startsWith('//') ? '#718096' : /^["']/.test(token) ? '#a8d88d' : /^\d/.test(token) ? '#f5ae72' : /^(const|let|function|return|if|for|of|new|true|false)$/.test(token) ? '#c792ea' : '#d6deeb';
      ctx.fillText(token, x, y); x += ctx.measureText(token).width;
    }
    if (index === active && Math.floor(codeElapsed * 2) % 2 === 0) { ctx.fillStyle = '#62e6a4'; ctx.fillRect(x + 2, y - 14, 2, 15) }
  }
  ctx.fillStyle = '#718096'; ctx.font = '10px Consolas, monospace'; ctx.fillText(`garden.js  ·  Ln ${active + 1}  ·  JavaScript`, 54, height - 7);
  gl.bindTexture(gl.TEXTURE_2D, codeTexture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, codeCanvas);
}
// Keep generated foliage outside a clear zone around the character and desk.
function ringInstances(count, inner, outer, scale, phase = 0) {
  return Array.from({ length: count }, (_, i) => {
    const angle = phase + 2 * Math.PI * i / count, radius = inner + (outer - inner) * ((i * 5) % count) / (count - 1);
    return [Math.cos(angle) * radius, Math.sin(angle) * radius, angle + (i % 3 - 1) * 0.35, scale * (0.9 + (i % 4) * 0.06)];
  });
}
const GREENERY = [
  { file: 'tree_default.glb', instances: [[-6.8, -3.94, 0.2, 1.5], [-10.96, -9.18, 1.0, 1.65], ...ringInstances(8, 8, 12.5, 2.0, 0), ...ringInstances(4, 15, 19, 3.0, 0), ...ringInstances(6, 21, 28, 3.5, 0)] },
  { file: 'tree_oak.glb', instances: [[-3.51, -9.47, 0.9, 1.65], [-7.0, -12.78, -0.5, 1.8], ...ringInstances(8, 8, 12.5, 2.2, Math.PI / 16), ...ringInstances(4, 15, 19, 3.2, Math.PI / 8), ...ringInstances(6, 21, 28, 3.6, Math.PI / 12)] },
  { file: 'tree_cone.glb', instances: [[-9.49, -5.09, 0.3, 1.7], ...ringInstances(8, 8, 12.5, 2.2, Math.PI / 8), ...ringInstances(4, 15, 19, 3.2, Math.PI / 4), ...ringInstances(6, 21, 28, 3.5, Math.PI / 6)] },
  { file: 'tree_pineSmallA.glb', instances: [[-3.87, -11.77, 0.7, 1.8], ...ringInstances(8, 8, 12.5, 2.6, 3 * Math.PI / 16), ...ringInstances(4, 15, 19, 3.6, 3 * Math.PI / 8), ...ringInstances(6, 21, 28, 3.8, Math.PI / 4)] },
  { file: 'plant_bushLarge.glb', instances: [[-3.7, -1.65, 0.2, 2.1], [-0.74, -5.25, 0.5, 2.1], [-4.2, -1.64, 0.8, 2.0], [-0.48, -6.78, -0.6, 2.0], ...ringInstances(6, 4.4, 8.5, 2.1, Math.PI / 12)] },
  { file: 'grass_large.glb', instances: [[-2.8, -0.47, 0.1, 1.7], [-0.12, -3.3, -0.3, 1.7], [-3.6, -1.14, 0.8, 1.7], [-0.29, -5.0, -0.5, 1.7], ...ringInstances(12, 3.8, 8.2, 2.0, 0)] },
  { file: 'flower_redA.glb', instances: [[-3.0, -0.82, 0.3, 1.6], [-0.34, -4.29, -0.4, 1.6], [-4.18, -1.49, -0.5, 1.6], [-0.16, -5.72, 0.6, 1.6]] },
  { file: 'flower_yellowA.glb', instances: [[-3.2, -1.0, -0.5, 1.6], [-0.2, -4.7, 0.4, 1.6], [-4.4, -1.8, 0.5, 1.6], [-0.3, -6.0, -0.7, 1.6]] },
  { file: 'flower_purpleA.glb', instances: [[-2.7, -2.5, 0.2, 1.6], [-4.8, -3.2, -0.4, 1.6], [-1.3, -4.0, 0.5, 1.6], [1.2, -4.8, -0.3, 1.6]] },
  { file: 'flower_redB.glb', instances: [[-3.4, -3.0, 0.5, 1.6], [0.2, -4.7, -0.2, 1.6], [-5.2, -5.0, 0.4, 1.6]] },
  { file: 'flower_yellowB.glb', instances: [[-2.4, -4.0, -0.4, 1.6], [1.8, -5.2, 0.3, 1.6], [-4.5, -2.6, 0.6, 1.6]] },
  { file: 'grass_leafsLarge.glb', instances: [[-1.6, -2.8, 0.2, 1.7], [-4.8, -2.3, -0.5, 1.7], [1.0, -3.6, 0.4, 1.7], [-3.0, -5.1, -0.3, 1.7], [2.5, -5.5, 0.6, 1.7], ...ringInstances(12, 3.9, 8.5, 2.2, Math.PI / 12)] },
  { file: 'mushroom_redGroup.glb', instances: [[-4.0, -3.0, 0.4, 1.8], [-1.3, -4.3, -0.4, 1.8], [2.0, -4.0, 0.2, 1.8]] },
  { file: 'mushroom_tanGroup.glb', instances: [[-3.4, -4.5, -0.2, 1.8], [1.2, -5.7, 0.5, 1.8]] },
  { file: 'plant_bushSmall.glb', instances: [[-5.0, -2.5, 0.2, 2.0], [-3.7, -4.6, -0.4, 2.0], [2.4, -4.2, 0.3, 2.0], ...ringInstances(6, 4.2, 8.3, 2.1, Math.PI / 6)] },
  { file: 'plant_bushDetailed.glb', instances: [[-4.4, -6.2, -0.2, 1.5], [1.7, -6.4, 0.5, 1.5], ...ringInstances(6, 4.6, 8.8, 1.8, Math.PI / 6)] },
  { file: 'plant_flatTall.glb', instances: [[-1.8, -4.7, 0.4, 1.8], [3.3, -5.1, -0.4, 1.8]] },
  { file: 'BlotBed.glb', folder: 'blot', instances: [[1.18, -0.84, 0, 1]] },
  { file: 'ThatchUmbrella.glb', folder: 'blot', instances: [[0, -0.5, 0, 1]] }
];
const ANIMAL_PATHS = [
  { name: 'Fox', file: 'Fox.glb', center: [-12, 0], radius: [6, 7], scale: 0.22, speed: 0.11, phase: 0.4, clip: 'Walk' },
  { name: 'Deer', file: 'Deer.glb', center: [12, 0], radius: [6, 7], scale: 0.18, speed: -0.1, phase: 2.2, clip: 'Walk' },
  { name: 'Blot', file: 'Blot.glb', center: [0, 0], radius: [0, 0], scale: 0.24, speed: 0, phase: 0, clip: 'Walk', follow: true }
];
function assetNodeMatrix(node) {
  if (node.matrix) return Float32Array.from(node.matrix);
  const m = mat.fromTQ(node.translation || [0, 0, 0], node.rotation || [0, 0, 0, 1]), s = node.scale || [1, 1, 1];
  for (let r = 0; r < 3; r++) { m[r] *= s[0]; m[4 + r] *= s[1]; m[8 + r] *= s[2] }
  return m
}
async function buildEnvironment() {
  const models = await Promise.all(GREENERY.map(async item => {
    const url = `assets/${item.folder || 'kenney-nature-kit'}/${item.file}`, response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const parsed = parseGLB(await response.arrayBuffer()), doc = parsed.json, bin = parsed.bin;
    if (doc.images && doc.images.length) throw new Error(`${url}: textured nature assets are not supported`);
    const parents = new Array(doc.nodes.length).fill(-1), order = [], seen = new Set();
    doc.nodes.forEach((node, i) => (node.children || []).forEach(child => { parents[child] = i }));
    const visit = i => { if (seen.has(i)) return; seen.add(i); order.push(i); (doc.nodes[i].children || []).forEach(visit) };
    (doc.scenes[doc.scene || 0].nodes || []).forEach(visit);
    const worlds = doc.nodes.map(() => mat.id());
    for (const i of order) { const local = assetNodeMatrix(doc.nodes[i]); if (parents[i] >= 0) mat.mul(worlds[parents[i]], local, worlds[i]); else worlds[i].set(local) }
    const meshes = [];
    for (const i of order) {
      const node = doc.nodes[i]; if (node.mesh === undefined) continue;
      for (const primitive of doc.meshes[node.mesh].primitives) {
        if (primitive.mode !== undefined && primitive.mode !== 4) throw new Error(`${url}: only triangle geometry is supported`);
        const at = primitive.attributes, index = assetAcc(doc, bin, primitive.indices), indices = index instanceof Uint32Array ? index : Uint32Array.from(index);
        const attrs = [{ loc: 0, buf: upload(assetAcc(doc, bin, at.POSITION)), n: 3, type: gl.FLOAT }, { loc: 1, buf: upload(assetAcc(doc, bin, at.NORMAL)), n: 3, type: gl.FLOAT }];
        const hasC = at.COLOR_0 !== undefined;
        if (hasC) attrs.push({ loc: 5, buf: upload(assetAcc(doc, bin, at.COLOR_0)), n: NC[doc.accessors[at.COLOR_0].type], type: gl.FLOAT });
        const material = doc.materials && doc.materials[primitive.material] || {}, pbr = material.pbrMetallicRoughness || {};
        const color = (pbr.baseColorFactor || [1, 1, 1, 1]).slice();
        if (/leaf|grass/i.test(material.name || '')) { color[0] *= 0.55; color[1] *= 0.78; color[2] *= 0.42 }
        meshes.push({ node: i, vao: makeVAO(attrs, upload(indices, gl.ELEMENT_ARRAY_BUFFER)), hasC, count: indices.length, color, rough: pbr.roughnessFactor ?? 0.8, metal: pbr.metallicFactor ?? 0, emis: material.emissiveFactor || [0, 0, 0] })
      }
    }
    return { item, worlds, meshes }
  }));
  for (const { item, worlds, meshes } of models) {
    for (const [x, z, yaw, scale] of item.instances) {
      const q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], instance = mat.fromTQ([x, 0, z], q);
      for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) instance[i] *= scale;
      for (const mesh of meshes) environmentStatics.push({ ...mesh, model: mat.mul(instance, worlds[mesh.node]) })
    }
  }
}
function glComponentType(type) {
  return ({ 5120: gl.BYTE, 5121: gl.UNSIGNED_BYTE, 5122: gl.SHORT, 5123: gl.UNSIGNED_SHORT, 5125: gl.UNSIGNED_INT, 5126: gl.FLOAT })[type];
}
async function buildAnimals() {
  const loaded = await Promise.all(ANIMAL_PATHS.map(async path => {
    const url = path.follow ? `assets/blot/${path.file}` : `assets/quaternius-animated-animal-pack/${path.file}`, response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const parsed = parseGLB(await response.arrayBuffer()), doc = parsed.json, bin = parsed.bin;
    if (doc.images && doc.images.length) throw new Error(`${url}: textured animal assets are not supported`);
    const parents = new Array(doc.nodes.length).fill(-1), order = [], seen = new Set();
    doc.nodes.forEach((node, i) => (node.children || []).forEach(child => { parents[child] = i }));
    const visit = i => { if (seen.has(i)) return; seen.add(i); order.push(i); (doc.nodes[i].children || []).forEach(visit) };
    (doc.scenes[doc.scene || 0].nodes || []).forEach(visit);
    const skinNode = doc.nodes.find(node => node.skin !== undefined);
    if (!skinNode || !doc.skins || !doc.skins[skinNode.skin]) throw new Error(`${url}: expected one skinned mesh`);
    const skin = doc.skins[skinNode.skin], jointNodes = skin.joints;
    if (jointNodes.length > 64) throw new Error(`${url}: ${jointNodes.length} joints exceed the shader limit`);
    const inverseBindMatrices = assetAcc(doc, bin, skin.inverseBindMatrices);
    const primitives = doc.meshes[skinNode.mesh].primitives.map(primitive => {
      if (primitive.mode !== undefined && primitive.mode !== 4) throw new Error(`${url}: only triangle geometry is supported`);
      const at = primitive.attributes, index = assetAcc(doc, bin, primitive.indices), indices = Uint32Array.from(index);
      const attrs = [
        { loc: 0, buf: upload(assetAcc(doc, bin, at.POSITION)), n: 3, type: gl.FLOAT },
        { loc: 1, buf: upload(assetAcc(doc, bin, at.NORMAL)), n: 3, type: gl.FLOAT },
        { loc: 3, buf: upload(assetAcc(doc, bin, at.JOINTS_0)), n: 4, type: glComponentType(doc.accessors[at.JOINTS_0].componentType), int: true },
        { loc: 4, buf: upload(assetAcc(doc, bin, at.WEIGHTS_0)), n: 4, type: gl.FLOAT }
      ];
      const hasColor = at.COLOR_0 !== undefined;
      if (hasColor) {
        const color = doc.accessors[at.COLOR_0];
        attrs.push({ loc: 5, buf: upload(assetAcc(doc, bin, at.COLOR_0)), n: NC[color.type], type: glComponentType(color.componentType), normalized: color.normalized });
      }
      const material = doc.materials && doc.materials[primitive.material] || {}, pbr = material.pbrMetallicRoughness || {};
      return { vao: makeVAO(attrs, upload(indices, gl.ELEMENT_ARRAY_BUFFER)), count: indices.length, hasColor, color: pbr.baseColorFactor || [1, 1, 1, 1] };
    });
    const clips = {};
    for (const clip of doc.animations || []) {
      const channels = clip.channels.map(channel => {
        const sampler = clip.samplers[channel.sampler];
        return { node: channel.target.node, path: channel.target.path, t: assetAcc(doc, bin, sampler.input), v: assetAcc(doc, bin, sampler.output) };
      });
      clips[clip.name] = { name: clip.name, channels, duration: Math.max(...channels.map(channel => channel.t[channel.t.length - 1])) };
    }
    if (!clips[path.clip]) throw new Error(`${url}: missing requested ${path.clip} animation`);
    const minY = Math.min(...doc.meshes[skinNode.mesh].primitives.map(primitive => doc.accessors[primitive.attributes.POSITION].min[1]));
    const restT = doc.nodes.map(node => Float32Array.from(node.translation || [0, 0, 0]));
    const restQ = doc.nodes.map(node => Float32Array.from(node.rotation || [0, 0, 0, 1]));
    const restS = doc.nodes.map(node => Float32Array.from(node.scale || [1, 1, 1]));
    return {
      ...path, nodes: doc.nodes, parents, order, jointNodes, inverseBindMatrices, primitives, clips, anim: clips[path.clip],
      walkAnim: clips.Walk || clips[path.clip], idleAnim: clips.Idle || clips[path.clip],
      restT, restQ, restS, world: doc.nodes.map(() => mat.id()),
      T: new Float32Array(doc.nodes.length * 3), Q: new Float32Array(doc.nodes.length * 4), S: new Float32Array(doc.nodes.length * 3),
      bones: new Float32Array(64 * 16), time: 0, position: [path.center[0], 0, path.center[1]], minY
    };
  }));
  animals = loaded;
}
function evalAnimal(animal) {
  const T = animal.T, Q = animal.Q, S = animal.S;
  for (let i = 0; i < animal.nodes.length; i++) {
    T.set(animal.restT[i], i * 3); Q.set(animal.restQ[i], i * 4); S.set(animal.restS[i], i * 3);
  }
  const t = ((animal.time % animal.anim.duration) + animal.anim.duration) % animal.anim.duration;
  for (const channel of animal.anim.channels) {
    const times = channel.t; let lo = 0, hi = times.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= t) lo = mid; else hi = mid }
    const u = times[hi] > times[lo] ? Math.min(Math.max((t - times[lo]) / (times[hi] - times[lo]), 0), 1) : 0;
    if (channel.path === 'rotation') slerp(channel.v, lo * 4, channel.v, hi * 4, u, Q, channel.node * 4);
    else {
      const out = channel.path === 'translation' ? T : S, offset = channel.node * 3, a = lo * 3, b = hi * 3;
      for (let k = 0; k < 3; k++) out[offset + k] = channel.v[a + k] * (1 - u) + channel.v[b + k] * u;
    }
  }
  if (animal.follow && blotAsleep) {
    for (const name of ['Eye.L', 'Eye.R']) {
      const i = animal.nodes.findIndex(node => node.name === name);
      if (i >= 0) S[i * 3 + 1] = Math.min(S[i * 3 + 1], .08);
    }
  }
  const local = new Float32Array(16);
  for (const i of animal.order) {
    const node = animal.nodes[i];
    if (node.matrix) local.set(node.matrix);
    else {
      mat.fromTQ(T.subarray(i * 3, i * 3 + 3), Q.subarray(i * 4, i * 4 + 4), local);
      local[0] *= S[i * 3]; local[1] *= S[i * 3]; local[2] *= S[i * 3];
      local[4] *= S[i * 3 + 1]; local[5] *= S[i * 3 + 1]; local[6] *= S[i * 3 + 1];
      local[8] *= S[i * 3 + 2]; local[9] *= S[i * 3 + 2]; local[10] *= S[i * 3 + 2];
    }
    if (animal.parents[i] >= 0) mat.mul(animal.world[animal.parents[i]], local, animal.world[i]); else animal.world[i].set(local);
  }
  const angle = animal.phase + animal.time * animal.speed, [rx, rz] = animal.radius;
  const x = animal.follow ? petFollowPosition.x : animal.center[0] + rx * Math.cos(angle);
  const z = animal.follow ? petFollowPosition.z : animal.center[1] + rz * Math.sin(angle);
  const dx = animal.follow ? player.x - x : -rx * animal.speed * Math.sin(angle);
  const dz = animal.follow ? player.z - z : rz * animal.speed * Math.cos(angle);
  const yaw = Math.atan2(dx, dz);
  const wakeProgress = Math.max(0, Math.min(1, blotWakeElapsed / .9));
  const sleepWeight = animal.follow ? (blotAsleep ? 1 : wakeProgress * wakeProgress * (3 - 2 * wakeProgress)) : 0;
  const roll = sleepWeight * (Math.PI / 2), halfRoll = roll / 2, halfYaw = yaw / 2;
  const yawQ = [0, Math.sin(halfYaw), 0, Math.cos(halfYaw)], rollQ = [0, 0, Math.sin(halfRoll), Math.cos(halfRoll)];
  const q = [
    yawQ[3]*rollQ[0] + yawQ[0]*rollQ[3] + yawQ[1]*rollQ[2] - yawQ[2]*rollQ[1],
    yawQ[3]*rollQ[1] - yawQ[0]*rollQ[2] + yawQ[1]*rollQ[3] + yawQ[2]*rollQ[0],
    yawQ[3]*rollQ[2] + yawQ[0]*rollQ[1] - yawQ[1]*rollQ[0] + yawQ[2]*rollQ[3],
    yawQ[3]*rollQ[3] - yawQ[0]*rollQ[0] - yawQ[1]*rollQ[1] - yawQ[2]*rollQ[2]
  ];
  const lieCentering = sleepWeight * animal.scale * 1.55;
  animal.position[0] = x + Math.cos(yaw) * lieCentering;
  animal.position[1] = -animal.minY * animal.scale + sleepWeight * .36;
  animal.position[2] = z - Math.sin(yaw) * lieCentering;
  const placement = mat.fromTQ(animal.position, q);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) placement[c * 4 + r] *= animal.scale;
  const placedJoint = new Float32Array(16);
  for (let k = 0; k < animal.jointNodes.length; k++) {
    mat.mul(placement, animal.world[animal.jointNodes[k]], placedJoint);
    mat.mul(placedJoint, animal.inverseBindMatrices.subarray(k * 16, k * 16 + 16), animal.bones.subarray(k * 16, k * 16 + 16));
  }
}
function updateBlotSleep(dt) {
  if (cur && cur.name === 'Coding') { if (!paused) blotCodingElapsed += dt }
  else blotCodingElapsed = 0;
  const shouldSleep = !!cur && (cur.name === 'Sleeping' || (cur.name === 'Coding' && blotCodingElapsed >= 60));
  if (shouldSleep && !blotAsleep) { blotAsleep = true; blotWakeElapsed = 0 }
  else if (!shouldSleep && blotAsleep) { blotAsleep = false; blotWakeElapsed = .9 }
  else if (!blotAsleep && blotWakeElapsed > 0) blotWakeElapsed = Math.max(0, blotWakeElapsed - dt);
}
async function loadTexture(i, srgb) {
  const t = G.textures[i], im = G.images[t.source], bv = G.bufferViews[im.bufferView]; const blob = new Blob([BIN.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: im.mimeType });
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); bmp.close && bmp.close(); return tx
}
async function build() {
  nodes = G.nodes; loweredFurnitureNodes = []; nodes.forEach((node, i) => { if (LOWERED_FURNITURE_NAMES.has(node.name)) loweredFurnitureNodes.push(i) }); const N = nodes.length; parentOf = new Array(N).fill(-1); nodes.forEach((n, i) => (n.children || []).forEach(c => parentOf[c] = i));
  screenNodeIndex = nodes.findIndex(n => n.name === 'Laptop_Screen'); if (screenNodeIndex < 0) throw new Error('Laptop_Screen node is missing');
  restT = nodes.map(n => n.translation || [0, 0, 0]); restQ = nodes.map(n => n.rotation || [0, 0, 0, 1]);
  const seen = new Set(); const dfs = i => { order.push(i); (nodes[i].children || []).forEach(dfs) }; G.scenes[G.scene].nodes.forEach(dfs);
  const skin = G.skins[0]; joints = skin.joints; NJ = joints.length; ibm = acc(skin.inverseBindMatrices);
  for (const i of order) {
    const m = nodes[i]; if (m.skin !== undefined) {
      const pr = G.meshes[m.mesh].primitives[0], at = pr.attributes, mat0 = G.materials[pr.material].pbrMetallicRoughness;
      const idx = upload(acc(pr.indices), gl.ELEMENT_ARRAY_BUFFER); const vao = makeVAO([{ loc: 0, buf: upload(acc(at.POSITION)), n: 3, type: gl.FLOAT }, { loc: 1, buf: upload(acc(at.NORMAL)), n: 3, type: gl.FLOAT }, { loc: 2, buf: upload(acc(at.TEXCOORD_0)), n: 2, type: gl.FLOAT },
      { loc: 3, buf: upload(acc(at.JOINTS_0)), n: 4, type: gl.UNSIGNED_SHORT, int: true }, { loc: 4, buf: upload(acc(at.WEIGHTS_0)), n: 4, type: gl.FLOAT }], idx);
      status.textContent = 'Decoding textures…';
      const mt = G.materials[pr.material];
      skinMesh = { vao, count: G.accessors[pr.indices].count, base: await loadTexture(mt.pbrMetallicRoughness.baseColorTexture.index, true), norm: await loadTexture(mt.normalTexture.index, false), mr: await loadTexture(mt.pbrMetallicRoughness.metallicRoughnessTexture.index, false) };
    }
    else if (m.mesh !== undefined) {
      const pr = G.meshes[m.mesh].primitives[0], at = pr.attributes, mt = G.materials[pr.material], pb = mt.pbrMetallicRoughness || {};
      const positions = acc(at.POSITION), positionBuffer = upload(positions), idx = upload(acc(pr.indices), gl.ELEMENT_ARRAY_BUFFER);
      const attrs = [{ loc: 0, buf: positionBuffer, n: 3, type: gl.FLOAT }, { loc: 1, buf: upload(acc(at.NORMAL)), n: 3, type: gl.FLOAT }];
      const hasC = at.COLOR_0 !== undefined; if (hasC) attrs.push({ loc: 5, buf: upload(acc(at.COLOR_0)), n: NC[G.accessors[at.COLOR_0].type], type: gl.FLOAT });
      const vao = makeVAO(attrs, idx), item = { node: i, vao, hasC, count: G.accessors[pr.indices].count, color: pb.baseColorFactor || [1, 1, 1, 1], rough: pb.roughnessFactor ?? 0.7, metal: pb.metallicFactor ?? 0, emis: mt.emissiveFactor || [0, 0, 0] };
      if (pr.targets && pr.targets.length) {
        item.morphBase = Float32Array.from(positions); item.morphPositions = Float32Array.from(positions); item.morphDeltas = pr.targets.map(target => acc(target.POSITION)); item.positionBuffer = positionBuffer;
        if (m.name === 'Eyelids') blinkMesh = item;
      }
      statics.push(item)
    }
    if (m.name && m.name.startsWith('Prop_')) propNode[m.name.slice(5)] = i;
  }
  for (const a of G.animations) {
    if (a.name === 'Blink') {
      const channel = a.channels.find(c => c.target.path === 'weights'), sampler = channel && a.samplers[channel.sampler];
      if (!blinkMesh || !sampler || blinkMesh.morphDeltas.length !== blinkWeights.length) throw new Error('Blink animation is missing its eyelid morph targets');
      const times = acc(sampler.input); blinkAnim = { times, values: acc(sampler.output), duration: times[times.length - 1] };
      continue;
    }
    if (!acts[a.name]) continue;
    const ch = a.channels.map(c => { const s = a.samplers[c.sampler]; return { node: c.target.node, path: c.target.path, t: acc(s.input), v: acc(s.output) } }); anims[a.name] = { name: a.name, ch, dur: ch[0].t[ch[0].t.length - 1], propCh: ch.filter(c => joints.indexOf(c.node) < 0) }
  }
  world = nodes.map(() => mat.id()); localT = restT.map(t => Float32Array.from(t)); localQ = restQ.map(q => Float32Array.from(q));
  prepareWalkIdlePose();
}
// ---------- animation
function sample(anim, t, T, Q, propsToo) { // writes into T/Q (node-indexed flat arrays), starting from rest
  const loop = acts[anim.name].loop; t = loop ? ((t % anim.dur) + anim.dur) % anim.dur : Math.min(t, anim.dur);
  for (const c of anim.ch) {
    const isJoint = joints.includes(c.node); if (!isJoint && !propsToo) continue; const ts = c.t; let lo = 0, hi = ts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m }
    const u = ts[hi] > ts[lo] ? Math.min(Math.max((t - ts[lo]) / (ts[hi] - ts[lo]), 0), 1) : 0;
    if (c.path === 'rotation') slerp(c.v, lo * 4, c.v, hi * 4, u, Q, c.node * 4); else { const a = lo * 3, b = hi * 3, o = c.node * 3; for (let k = 0; k < 3; k++)T[o + k] = c.v[a + k] * (1 - u) + c.v[b + k] * u }
  }
}
const tA = new Float32Array(2000), qA = new Float32Array(8000), tB = new Float32Array(2000), qB = new Float32Array(8000);
function resetPose(T, Q) { for (let i = 0; i < nodes.length; i++) { T[i * 3] = restT[i][0]; T[i * 3 + 1] = restT[i][1]; T[i * 3 + 2] = restT[i][2]; Q.set(restQ[i], i * 4) } }
function prepareWalkIdlePose() {
  const anim = anims.Walking; if (!anim) throw new Error('Walking animation is missing');
  resetPose(walkIdleT, walkIdleQ); sample(anim, WALK_IDLE_TIME, walkIdleT, walkIdleQ, true);
  for (const name of WALK_STAND_NODES) {
    const i = nodes.findIndex(n => n.name === name); if (i < 0) throw new Error(`Walking stand pose node is missing: ${name}`);
    walkIdleT.set(restT[i], i * 3); walkIdleQ.set(restQ[i], i * 4);
  }
  walkIdleReady = true;
}
const jointSet = new Set();
function evalPose() {
  resetPose(tA, qA); if (cur) sample(cur.anim, cur.t, tA, qA, true);
  if (prev && fadeT < FADE) {
    resetPose(tB, qB); sample(prev.anim, prev.t, tB, qB, false); const w = fadeT / FADE, u = w * w * (3 - 2 * w);
    for (const j of joints) { slerp(qB, j * 4, qA, j * 4, u, qA, j * 4); for (let k = 0; k < 3; k++)tA[j * 3 + k] = tB[j * 3 + k] * (1 - u) + tA[j * 3 + k] * u }
  }
  if (cur && cur.name === 'Walking' && walkIdleReady) {
    for (let i = 0; i < nodes.length; i++) {
      slerp(walkIdleQ, i * 4, qA, i * 4, walkWeight, qA, i * 4);
      for (let k = 0; k < 3; k++)tA[i * 3 + k] = walkIdleT[i * 3 + k] * (1 - walkWeight) + tA[i * 3 + k] * walkWeight;
    }
  }
  for (const i of loweredFurnitureNodes) tA[i * 3 + 1] -= FURNITURE_DROP;
  for (let i = 0; i < nodes.length; i++) { localT[i][0] = tA[i * 3]; localT[i][1] = tA[i * 3 + 1]; localT[i][2] = tA[i * 3 + 2]; for (let k = 0; k < 4; k++)localQ[i][k] = qA[i * 4 + k] }
  const tmp = new Float32Array(16);
  const playerTransform = mat.fromTQ([player.x, 0, player.z], [0, Math.sin(player.yaw / 2), 0, Math.cos(player.yaw / 2)]);
  for (const i of order) { mat.fromTQ(localT[i], localQ[i], tmp); if (parentOf[i] >= 0) mat.mul(world[parentOf[i]], tmp, world[i]); else if (nodes[i].name === 'Root') mat.mul(playerTransform, tmp, world[i]); else world[i].set(tmp) }
  for (let k = 0; k < NJ; k++)mat.mul(world[joints[k]], ibm.subarray(k * 16, k * 16 + 16), bones.subarray(k * 16, k * 16 + 16));
}
function play(name, fade = true) {
  const a = anims[name]; if (!a) return; document.querySelectorAll('button.act').forEach(b => b.classList.toggle('on', b.dataset.name === name));
  if (name === 'Coding' || name === 'Sleeping') { player.x = 0; player.z = 0; player.yaw = 0 }
  if (name !== 'Walking') {
    movementKeys.clear();
    autoWalk = false;
    $('auto-walk').checked = false;
  }
  if (name === 'Walking') walkWeight = 0;
  if (name === 'Coding') { codeElapsed = 0; codeUploadTimer = 0; renderCodeScreen() }
  prev = cur && fade ? cur : null; fadeT = 0; cur = act(name); if (name === 'Walking') cur.t = WALK_IDLE_TIME; propActive = new Set(acts[name].props);
  if (name === 'Sleeping') blinkWeights.fill(1);
  const c = cam.auto ? CAM.Coding : CAM[name]; if (c) { cam.yaw = c[0]; cam.pitch = c[1]; cam.dist = c[2]; cam.tgt = [player.x + c[3], c[4], player.z + c[5]]; if (cam.auto) captureAutoCameraBase() }
  publishObsState();
}
function setAutoWalk(enabled) {
  autoWalk = enabled;
  $('auto-walk').checked = enabled;
  if (enabled) {
    const angle = Math.hypot(player.x, player.z) > 0.1 ? Math.atan2(player.z, player.x) : 0;
    autoWalkAngle = angle + AUTO_WALK_WAYPOINT_STEP;
    if (!cur || cur.name !== 'Walking') play('Walking');
  }
  publishObsState();
}
// ---------- render
function resize() { const d = Math.min(devicePixelRatio || 1, 2), w = Math.floor(innerWidth * d), h = Math.floor(innerHeight * d); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h } }
const floorBuf = (() => { return null })(); let floorVAO, lineBuf, lineVAO, rainBuf, rainVAO;
function updateRainGeometry() {
  const drift = (weatherTime * 0.45) % 18 - 9;
  for (let i = 0; i < RAIN_SEEDS.length; i++) {
    const [offsetX, offsetZ, phase] = RAIN_SEEDS[i], x = cam.tgt[0] + offsetX + drift, z = cam.tgt[2] + offsetZ;
    const y = 12 - ((weatherTime * 18 + phase * 12) % 12), offset = i * 6;
    rainPositions[offset] = x; rainPositions[offset + 1] = y; rainPositions[offset + 2] = z;
    rainPositions[offset + 3] = x + 0.1; rainPositions[offset + 4] = y - 0.42; rainPositions[offset + 5] = z + 0.04;
  }
  return rainPositions;
}
function draw() {
  resize(); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(nightMode ? 0.025 : 0.16, nightMode ? 0.035 : 0.29, nightMode ? 0.10 : 0.35, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  const yaw = cam.yaw * Math.PI / 180, pit = cam.pitch * Math.PI / 180; const eye = [cam.tgt[0] + cam.dist * Math.sin(yaw) * Math.cos(pit), cam.tgt[1] + cam.dist * Math.sin(pit), cam.tgt[2] + cam.dist * Math.cos(yaw) * Math.cos(pit)];
  const vp = mat.mul(mat.persp(40 * Math.PI / 180, canvas.width / canvas.height, 0.05, 100), mat.lookAt(eye, cam.tgt, [0, 1, 0]));
  const rootW = world[0]; const sx = rootW[12], sz = rootW[14];
  gl.useProgram(P_FLOOR.p); gl.uniformMatrix4fv(P_FLOOR.u.u_vp, false, vp); gl.uniform1f(P_FLOOR.u.u_off, floorOff); gl.uniform1f(P_FLOOR.u.u_night, Number(nightMode)); gl.uniform1f(P_FLOOR.u.u_rain, Number(rainEnabled)); gl.uniform1f(P_FLOOR.u.u_time, weatherTime); gl.uniform3fv(P_FLOOR.u.u_eye, eye); gl.uniform2f(P_FLOOR.u.u_shadow, sx, sz); gl.bindVertexArray(floorVAO); gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.useProgram(P_STAT.p); gl.uniformMatrix4fv(P_STAT.u.u_vp, false, vp); gl.uniform3fv(P_STAT.u.u_eye, eye); gl.uniform1f(P_STAT.u.u_night, Number(nightMode));
  for (const s of statics) {
    if (s === blinkMesh) continue;
    let p = parentOf[s.node], vis = false; while (p >= 0) { const nm = nodes[p].name; if (nm && nm.startsWith('Prop_')) { vis = propActive && propActive.has(nm.slice(5)); break } p = parentOf[p] } if (!vis) continue;
    gl.uniformMatrix4fv(P_STAT.u.u_model, false, world[s.node]); gl.uniform4fv(P_STAT.u.u_color, s.color); gl.uniform3fv(P_STAT.u.u_emis, s.emis); gl.uniform1f(P_STAT.u.u_rough, s.rough); gl.uniform1f(P_STAT.u.u_metal, s.metal);
    gl.bindVertexArray(s.vao); if (!s.hasC) { gl.disableVertexAttribArray(5); gl.vertexAttrib4f(5, 1, 1, 1, 1) } gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0)
  }
  if (cur && cur.name === 'Coding' && propActive && propActive.has('Laptop')) {
    gl.depthMask(false);
    gl.useProgram(P_SCREEN.p); gl.uniformMatrix4fv(P_SCREEN.u.u_vp, false, vp); gl.uniformMatrix4fv(P_SCREEN.u.u_model, false, world[screenNodeIndex]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, codeTexture); gl.uniform1i(P_SCREEN.u.u_code, 0);
    gl.bindVertexArray(codeVAO); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true);
    gl.useProgram(P_STAT.p); gl.uniformMatrix4fv(P_STAT.u.u_vp, false, vp); gl.uniform3fv(P_STAT.u.u_eye, eye);
  }
  for (const s of environmentStatics) {
    gl.uniformMatrix4fv(P_STAT.u.u_model, false, s.model); gl.uniform4fv(P_STAT.u.u_color, s.color); gl.uniform3fv(P_STAT.u.u_emis, s.emis); gl.uniform1f(P_STAT.u.u_rough, s.rough); gl.uniform1f(P_STAT.u.u_metal, s.metal);
    gl.bindVertexArray(s.vao); if (!s.hasC) { gl.disableVertexAttribArray(5); gl.vertexAttrib4f(5, 1, 1, 1, 1) } gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0)
  }
  gl.useProgram(P_ANIMAL.p); gl.uniformMatrix4fv(P_ANIMAL.u.u_vp, false, vp); gl.uniform3fv(P_ANIMAL.u.u_eye, eye); gl.uniform1f(P_ANIMAL.u.u_night, Number(nightMode));
  for (const animal of animals) {
    evalAnimal(animal); gl.uniformMatrix4fv(P_ANIMAL.u.u_bones, false, animal.bones);
    for (const primitive of animal.primitives) {
      gl.uniform4fv(P_ANIMAL.u.u_color, primitive.color); gl.bindVertexArray(primitive.vao);
      if (!primitive.hasColor) { gl.disableVertexAttribArray(5); gl.vertexAttrib4f(5, 1, 1, 1, 1) }
      gl.drawElements(gl.TRIANGLES, primitive.count, gl.UNSIGNED_INT, 0);
    }
  }
  gl.useProgram(P_SKIN.p); gl.uniformMatrix4fv(P_SKIN.u.u_vp, false, vp); gl.uniformMatrix4fv(P_SKIN.u.u_bones, false, bones); gl.uniform3fv(P_SKIN.u.u_eye, eye); gl.uniform1f(P_SKIN.u.u_night, Number(nightMode));
  [skinMesh.base, skinMesh.norm, skinMesh.mr].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t) }); gl.uniform1i(P_SKIN.u.t_base, 0); gl.uniform1i(P_SKIN.u.t_norm, 1); gl.uniform1i(P_SKIN.u.t_mr, 2);
  gl.bindVertexArray(skinMesh.vao); gl.drawElements(gl.TRIANGLES, skinMesh.count, gl.UNSIGNED_INT, 0);
  if (blinkMesh) {
    const positions = blinkMesh.morphPositions; positions.set(blinkMesh.morphBase);
    for (let target = 0; target < blinkWeights.length; target++) {
      const delta = blinkMesh.morphDeltas[target], weight = blinkWeights[target];
      for (let i = 0; i < positions.length; i++) positions[i] += delta[i] * weight;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, blinkMesh.positionBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.useProgram(P_STAT.p); gl.uniformMatrix4fv(P_STAT.u.u_vp, false, vp); gl.uniform3fv(P_STAT.u.u_eye, eye);
    gl.uniformMatrix4fv(P_STAT.u.u_model, false, world[blinkMesh.node]); gl.uniform4fv(P_STAT.u.u_color, blinkMesh.color);
    gl.uniform3fv(P_STAT.u.u_emis, blinkMesh.emis); gl.uniform1f(P_STAT.u.u_rough, blinkMesh.rough); gl.uniform1f(P_STAT.u.u_metal, blinkMesh.metal);
    gl.bindVertexArray(blinkMesh.vao); gl.drawElements(gl.TRIANGLES, blinkMesh.count, gl.UNSIGNED_INT, 0);
  }
  if (rainEnabled) {
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(P_RAIN.p); gl.uniformMatrix4fv(P_RAIN.u.u_vp, false, vp); gl.bindVertexArray(rainVAO); gl.bindBuffer(gl.ARRAY_BUFFER, rainBuf); gl.bufferData(gl.ARRAY_BUFFER, updateRainGeometry(), gl.DYNAMIC_DRAW); gl.drawArrays(gl.LINES, 0, RAIN_SEEDS.length * 2);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  if (showSkel) {
    const pts = []; for (const j of joints) { const p = parentOf[j]; if (p >= 0 && joints.includes(p)) { pts.push(world[p][12], world[p][13], world[p][14], world[j][12], world[j][13], world[j][14]) } }
    gl.disable(gl.DEPTH_TEST); gl.useProgram(P_LINE.p); gl.uniformMatrix4fv(P_LINE.u.u_vp, false, vp); gl.bindVertexArray(lineVAO); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); gl.drawArrays(gl.LINES, 0, pts.length / 3)
  }
  gl.bindVertexArray(null);
}
let last = performance.now(), replayTimer = null;
function movePlayer(dt) {
  const forward = Number(movementKeys.has('w') || movementKeys.has('arrowup')) - Number(movementKeys.has('s') || movementKeys.has('arrowdown'));
  const strafe = Number(movementKeys.has('d') || movementKeys.has('arrowright')) - Number(movementKeys.has('a') || movementKeys.has('arrowleft'));
  if (movementKeys.size && !forward && !strafe) return;
  if (!movementKeys.size && !autoWalk) return;
  if (cur && cur.name !== 'Walking') play('Walking');
  let dx, dz;
  if (movementKeys.size) {
    const length = Math.hypot(forward, strafe), yaw = cam.yaw * Math.PI / 180;
    dx = (strafe * Math.cos(yaw) - forward * Math.sin(yaw)) / length;
    dz = (-strafe * Math.sin(yaw) - forward * Math.cos(yaw)) / length;
  } else {
    let targetX = AUTO_WALK_RADIUS * Math.cos(autoWalkAngle), targetZ = AUTO_WALK_RADIUS * Math.sin(autoWalkAngle);
    let targetXDelta = targetX - player.x, targetZDelta = targetZ - player.z;
    if (Math.hypot(targetXDelta, targetZDelta) < AUTO_WALK_ARRIVAL_DISTANCE) {
      autoWalkAngle += AUTO_WALK_WAYPOINT_STEP;
      targetX = AUTO_WALK_RADIUS * Math.cos(autoWalkAngle); targetZ = AUTO_WALK_RADIUS * Math.sin(autoWalkAngle);
      targetXDelta = targetX - player.x; targetZDelta = targetZ - player.z;
    }
    const length = Math.hypot(targetXDelta, targetZDelta);
    dx = targetXDelta / length; dz = targetZDelta / length;
  }
  let x = player.x + dx * WALK_SPEED * +$('spd').value * dt;
  let z = player.z + dz * WALK_SPEED * +$('spd').value * dt;
  const radius = Math.hypot(x, z);
  if (radius > WORLD_RADIUS) { x *= WORLD_RADIUS / radius; z *= WORLD_RADIUS / radius }
  const movedX = x - player.x, movedZ = z - player.z;
  if (Math.hypot(movedX, movedZ) < 1e-8) return;
  player.x = x; player.z = z; player.yaw = Math.atan2(movedX, movedZ);
  if (cam.auto && cameraAutoBase) { cameraAutoBase.tgt[0] += movedX; cameraAutoBase.tgt[2] += movedZ }
  if (autoWalk && movementKeys.size) autoWalkAngle = Math.atan2(player.z, player.x) + AUTO_WALK_WAYPOINT_STEP;
  cam.tgt[0] += movedX; cam.tgt[2] += movedZ;
}
function updateBlink(dt) {
  if (!blinkAnim) return;
  blinkTime = (blinkTime + dt) % blinkAnim.duration;
  if (cur && cur.name === 'Sleeping') { blinkWeights.fill(1); return }
  const times = blinkAnim.times; let lo = 0, hi = times.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= blinkTime) lo = mid; else hi = mid }
  const u = times[hi] > times[lo] ? Math.min(Math.max((blinkTime - times[lo]) / (times[hi] - times[lo]), 0), 1) : 0;
  for (let i = 0; i < blinkWeights.length; i++) blinkWeights[i] = blinkAnim.values[lo * blinkWeights.length + i] * (1 - u) + blinkAnim.values[hi * blinkWeights.length + i] * u;
}
function step(dt) {
  if (rainEnabled) weatherTime += dt;
  updateBlink(dt);
  if (!paused) movePlayer(dt);
  updateBlotSleep(dt);
  updatePetFollow(dt);
  for (const animal of animals) {
    if (animal.follow) {
      const desired = blotAsleep ? animal.idleAnim : (petMoving || blotWakeElapsed > 0 ? animal.walkAnim : animal.idleAnim);
      if (animal.anim !== desired) { animal.anim = desired; animal.time = 0 }
      if (blotAsleep) animal.time = 0;
      else animal.time += dt * (petMoving || blotWakeElapsed > 0 ? .68 : 1);
    } else animal.time += dt;
  }
  if (!paused && cur) {
    if (cur.name === 'Coding') { codeElapsed += dt; codeUploadTimer += dt; if (codeUploadTimer >= 0.08) { codeUploadTimer = 0; renderCodeScreen() } }
    const sp = +$('spd').value * dt;
    if (cur.name === 'Walking') {
      const moving = movementKeys.size > 0 || autoWalk;
      const target = moving ? 1 : 0, blend = dt / WALK_BLEND_SECONDS;
      walkWeight += Math.max(-blend, Math.min(blend, target - walkWeight));
      if (moving) cur.t += sp; else if (walkWeight === 0) cur.t = WALK_IDLE_TIME;
    } else cur.t += sp;
    if (prev) { prev.t += sp; fadeT += dt; if (fadeT >= FADE) prev = null }
    if (cur.name === 'Football_Kick' && cur.t >= cur.anim.dur && !replayTimer) { replayTimer = setTimeout(() => { const f = $('fade'); f.style.opacity = 1; setTimeout(() => { if (cur && cur.name === 'Football_Kick') { play('Football_Kick', false) } f.style.opacity = 0; replayTimer = null }, 300) }, 700) }
  }
  if (cam.auto && cameraAutoBase) {
    cameraAutoTime += dt;
    updateAutoCamera(cameraAutoTime, cameraAutoBase);
  }
  evalPose(); if (cur && cur.name === 'Football_Kick') { const z = world[0][14]; cam.tgt[2] += ((z + 0.6) - cam.tgt[2]) * Math.min(1, dt * 6) } else if (cur) {/*fixed target*/ }
}
let looping = true;
function frame(now) { const dt = Math.min((now - last) / 1000, 0.1); last = now; if (looping) { step(dt); draw() } requestAnimationFrame(frame) }
// ---------- input
let drag = null; canvas.addEventListener('pointerdown', e => { canvas.focus(); drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; canvas.setPointerCapture(e.pointerId) });
canvas.addEventListener('pointermove', e => {
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (drag.pan) { const k = cam.dist * 0.0015, y = cam.yaw * Math.PI / 180; cam.tgt[0] -= (Math.cos(y) * dx) * k; cam.tgt[2] += (Math.sin(y) * dx) * k; cam.tgt[1] += dy * k; if (cameraAutoBase) cameraAutoBase.tgt = [...cam.tgt] } else { cam.yaw -= dx * 0.4; cam.pitch = Math.max(-5, Math.min(80, cam.pitch + dy * 0.3)); if (cameraAutoBase) { cameraAutoBase.yaw = cam.yaw; cameraAutoBase.pitch = cam.pitch; cameraAutoTime = 0 } }
});
canvas.addEventListener('pointerup', () => drag = null); canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.max(0.8, Math.min(12, cam.dist * Math.exp(e.deltaY * 0.001))); if (cameraAutoBase) { cameraAutoBase.dist = cam.dist; cameraAutoTime = 0 } }, { passive: false });
$('spd').oninput = e => { $('spdv').textContent = (+e.target.value).toFixed(2) + '×'; publishObsState() };
$('skel').onchange = e => { showSkel = e.target.checked; publishObsState() };
 $('rot').onchange = e => setAutoCamera(e.target.checked);
$('rot-dir').onchange = () => { cameraAutoTime = 0; if (cam.auto && cameraAutoBase) updateAutoCamera(0, cameraAutoBase) };
$('lofi-view').onclick = () => setLofiCamera();
$('night').onchange = e => { nightMode = e.target.checked; publishObsState() };
$('rain').onchange = e => { rainEnabled = e.target.checked; publishObsState() };
$('auto-walk').onchange = e => setAutoWalk(e.target.checked);
const MOVEMENT_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright']);
function setMovementKey(key, pressed) {
  if (!MOVEMENT_KEYS.has(key)) { console.warn('Ignored unsupported movement key from OBS controls:', key); return }
  if (pressed) {
    if (cur && cur.name !== 'Walking') play('Walking');
    movementKeys.add(key);
  } else movementKeys.delete(key);
  publishObsState();
}
if (obsControlChannel) {
  obsControlChannel.onmessage = event => {
    const data = event.data;
    if (!data || typeof data.type !== 'string') { console.warn('Ignored invalid OBS control message:', data); return }
    if (data.type === 'hello') { publishObsState(); return }
    if (data.type === 'activity') {
      if (typeof data.name !== 'string' || !anims[data.name]) { console.warn('Ignored unsupported OBS activity:', data.name); return }
      play(data.name); return;
    }
    if (data.type === 'speed') {
      const speed = Number(data.value), min = +$('spd').min, max = +$('spd').max;
      if (!Number.isFinite(speed) || speed < min || speed > max) { console.warn('Ignored invalid OBS speed:', data.value); return }
      $('spd').value = String(speed); $('spd').dispatchEvent(new Event('input', { bubbles: true })); return;
    }
    if (data.type === 'skeleton' && typeof data.enabled === 'boolean') { $('skel').checked = data.enabled; showSkel = data.enabled; publishObsState(); return }
    if (data.type === 'autoRotate' && typeof data.enabled === 'boolean') { $('rot').checked = data.enabled; setAutoCamera(data.enabled); return }
    if (data.type === 'autoWalk' && typeof data.enabled === 'boolean') { setAutoWalk(data.enabled); return }
    if (data.type === 'night' && typeof data.enabled === 'boolean') { $('night').checked = data.enabled; nightMode = data.enabled; publishObsState(); return }
    if (data.type === 'rain' && typeof data.enabled === 'boolean') { $('rain').checked = data.enabled; rainEnabled = data.enabled; publishObsState(); return }
    if (data.type === 'moveKey' && typeof data.key === 'string' && typeof data.pressed === 'boolean') { setMovementKey(data.key, data.pressed); return }
    if (data.type === 'releaseKeys') { movementKeys.clear(); publishObsState(); return }
    console.warn('Ignored unknown OBS control message:', data.type);
  };
}
window.addEventListener('keydown', e => {
  const key = e.key.toLowerCase();
  if (!MOVEMENT_KEYS.has(key) || (e.target instanceof HTMLInputElement && e.target.type === 'range')) return;
  e.preventDefault();
  setMovementKey(key, true);
});
window.addEventListener('keyup', e => {
  const key = e.key.toLowerCase();
  if (MOVEMENT_KEYS.has(key) && movementKeys.has(key)) { e.preventDefault(); setMovementKey(key, false) }
});
window.addEventListener('blur', () => { movementKeys.clear(); publishObsState() });
// ---------- boot
(async () => {
  try {
    P_SKIN = prog(SKIN_VS, SKIN_FS); P_STAT = prog(STAT_VS, STAT_FS); P_ANIMAL = prog(ANIMAL_VS, ANIMAL_FS); P_FLOOR = prog(FLOOR_VS, FLOOR_FS); P_LINE = prog(LINE_VS, LINE_FS); P_SCREEN = prog(SCREEN_VS, SCREEN_FS); P_RAIN = prog(RAIN_VS, RAIN_FS); initCodeScreen();
    floorVAO = gl.createVertexArray(); gl.bindVertexArray(floorVAO); gl.bindBuffer(gl.ARRAY_BUFFER, upload(new Float32Array([-60, -60, 60, -60, 60, 60, -60, -60, 60, 60, -60, 60]))); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    lineVAO = gl.createVertexArray(); gl.bindVertexArray(lineVAO); lineBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    rainVAO = gl.createVertexArray(); gl.bindVertexArray(rainVAO); rainBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, rainBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    acts = await (await fetch('activities.json?v=2')).json();
    const resp = await fetch('character_rigged_blink.glb'); if (!resp.ok) throw new Error('character_rigged_blink.glb: HTTP ' + resp.status); const total = +resp.headers.get('content-length') || 0; const rd = resp.body.getReader(); const chunks = []; let got = 0;
    for (; ;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; if (total) status.textContent = `Loading model… ${(100 * got / total).toFixed(0)}%` }
    const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length }
    const p = parseGLB(buf.buffer); G = p.json; BIN = p.bin; await build(); status.textContent = 'Loading garden and wildlife…'; await buildEnvironment(); await buildAnimals();
    const box = $('btns'); for (const name of Object.keys(acts)) { const b = document.createElement('button'); b.className = 'act'; b.dataset.name = name; b.innerHTML = `<span>${ICON[name] || '▶'}</span>${name.replace(/_/g, ' ')}`; b.onclick = () => play(name); box.appendChild(b) }
    status.textContent = `Loaded · ${Object.keys(anims).length} activity clips · ${NJ} bones · auto blink · ${animals.length} animated animals`;
    play(Object.keys(acts)[0], false); evalPose(); requestAnimationFrame(frame);
    window.__viewer = {
      play: n => play(n, false), pause: b => { paused = b }, setTime: t => { cur.t = t; prev = null; evalPose() }, step: dt => { step(dt) }, joint: n => { const i = nodes.findIndex(x => x.name === n); return Array.from(world[i].slice(12, 15)) }, current: () => cur && cur.name, time: () => cur && cur.t,
      loop: b => { looping = b; last = performance.now() }, renderOnce: () => { evalPose(); if (cur && cur.name === 'Football_Kick') cam.tgt[2] = world[0][14] + 0.6; draw(); gl.finish() }, propVisible: () => Array.from(propActive || []), clips: () => Object.keys(anims), jointCount: () => NJ, fadeActive: () => !!prev, animals: () => animals.map(a => ({ name: a.name, clip: a.anim.name, time: a.time, position: Array.from(a.position) })), autoWalk: () => autoWalk, playerPosition: () => ({ x: player.x, z: player.z }), petPosition: () => ({ x: petFollowPosition.x, z: petFollowPosition.z }), setAutoWalk, blinkTime: () => blinkTime, blinkWeights: () => Array.from(blinkWeights), setBlinkTime: t => { blinkTime = t; updateBlink(0) }, ready: true
    };
  } catch (e) { console.error(e); status.innerHTML = '<div id="err">' + e.message + '</div>' }
})();
