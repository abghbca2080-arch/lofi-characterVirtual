'use strict';
// Self-contained WebGL2 glTF viewer (no libraries, no CDN). Skinned mesh + props + animation + crossfade.
const $ = id => document.getElementById(id), status = $('status');
const ICON = { Coding: '💻', Coffee_Drinking: '☕', Sleeping: '😴', Guitar_Playing: '🎸', Reading: '📖', Mobile_Gaming: '🎮', Scrolling_Reels: '📱', Walking: '🚶', Football_Kick: '⚽' };
const CAM = {
  Coding: [40, 12, 3.2, 0, 0.85, 0.3], Coffee_Drinking: [40, 12, 3.2, 0, 0.85, 0.3], Sleeping: [40, 10, 3.0, 0, 0.7, 0.2], Guitar_Playing: [35, 10, 2.8, 0, 0.85, 0.2],
  Reading: [35, 10, 2.8, 0, 0.9, 0.25], Mobile_Gaming: [30, 10, 2.5, 0, 0.9, 0.25], Scrolling_Reels: [30, 8, 2.8, 0, 0.95, 0.1], Walking: [55, 8, 4.0, 0, 0.9, 0], Football_Kick: [75, 8, 4.2, 0, 0.8, 0.3]
}; // yaw,pitch,dist,target
const WALK_SPEED = 0.5 / (0.6 * 1.1), FADE = 0.5;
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
vec3 light(vec3 base,vec3 N,vec3 P,float rough,float metal,vec3 emis){
 vec3 V=normalize(u_eye-P),L=normalize(vec3(0.45,0.8,0.55)),H=normalize(L+V);
 float nl=max(dot(N,L),0.0),hemi=N.y*0.5+0.5;vec3 amb=mix(vec3(0.20,0.18,0.17),vec3(0.55,0.62,0.78),hemi);
 float sp=pow(max(dot(N,H),0.0),mix(8.0,120.0,1.0-rough))*(1.0-rough*0.8);
 vec3 diff=base*(1.0-metal*0.8);vec3 c=diff*(amb*0.9+vec3(1.0,0.96,0.9)*nl*1.1)+mix(vec3(0.04),base,metal)*sp*nl*0.8+emis;return c;}`;
const SKIN_VS = `#version 300 es
layout(location=0) in vec3 a_pos;layout(location=1) in vec3 a_nrm;layout(location=2) in vec2 a_uv;layout(location=3) in uvec4 a_j;layout(location=4) in vec4 a_w;
uniform mat4 u_vp;uniform mat4 u_bones[64];out vec3 v_p;out vec3 v_n;out vec2 v_uv;
void main(){mat4 s=a_w.x*u_bones[a_j.x]+a_w.y*u_bones[a_j.y]+a_w.z*u_bones[a_j.z]+a_w.w*u_bones[a_j.w];vec4 wp=s*vec4(a_pos,1.0);v_p=wp.xyz;v_n=mat3(s)*a_nrm;v_uv=a_uv;gl_Position=u_vp*wp;}`;
const SKIN_FS = `#version 300 es
precision highp float;in vec3 v_p;in vec3 v_n;in vec2 v_uv;uniform sampler2D t_base,t_norm,t_mr;uniform vec3 u_eye;out vec4 o;${NORMALS_GLSL}
void main(){vec3 N=normalize(v_n);if(!gl_FrontFacing)N=-N;mat3 TBN=tbn(N,v_p,v_uv);vec3 nm=texture(t_norm,v_uv).xyz*2.0-1.0;N=normalize(TBN*vec3(nm.xy,nm.z));
 vec3 base=texture(t_base,v_uv).rgb;vec2 mr=texture(t_mr,v_uv).gb;vec3 c=light(base,N,v_p,mr.x,mr.y,vec3(0));o=vec4(pow(c,vec3(1.0/2.2)),1.0);}`;
const STAT_VS = `#version 300 es
layout(location=0) in vec3 a_pos;layout(location=1) in vec3 a_nrm;layout(location=5) in vec4 a_col;uniform mat4 u_vp,u_model;out vec3 v_p;out vec3 v_n;out vec4 v_c;
void main(){vec4 wp=u_model*vec4(a_pos,1.0);v_p=wp.xyz;v_n=mat3(u_model)*a_nrm;v_c=a_col;gl_Position=u_vp*wp;}`;
const STAT_FS = `#version 300 es
precision highp float;in vec3 v_p;in vec3 v_n;in vec4 v_c;uniform vec3 u_eye;uniform vec4 u_color;uniform vec3 u_emis;uniform float u_rough,u_metal;out vec4 o;${NORMALS_GLSL}
void main(){vec3 N=normalize(v_n);if(!gl_FrontFacing)N=-N;vec3 base=u_color.rgb*v_c.rgb;vec3 c=light(base,N,v_p,u_rough,u_metal,u_emis);o=vec4(pow(c,vec3(1.0/2.2)),1.0);}`;
const FLOOR_VS = `#version 300 es
layout(location=0) in vec2 a_p;uniform mat4 u_vp;out vec2 v_xz;void main(){v_xz=a_p;gl_Position=u_vp*vec4(a_p.x,0.0,a_p.y,1.0);}`;
const FLOOR_FS = `#version 300 es
precision highp float;in vec2 v_xz;uniform float u_off;uniform vec3 u_eye;uniform vec2 u_shadow;out vec4 o;
void main(){vec2 p=vec2(v_xz.x,v_xz.y+u_off);vec2 g=abs(fract(p-0.5)-0.5)/fwidth(p);float line=1.0-min(min(g.x,g.y),1.0);
 vec3 c=mix(vec3(0.115,0.135,0.19),vec3(0.22,0.27,0.40),line*0.8);float d=length(v_xz-u_eye.xz);c=mix(c,vec3(0.063,0.075,0.10),smoothstep(6.0,22.0,d));
 float sh=smoothstep(0.55,0.05,length((v_xz-u_shadow)*vec2(1.0,1.25)));c*=1.0-0.55*sh;o=vec4(pow(c,vec3(1.0/2.2)),1.0);}`;
const LINE_VS = `#version 300 es
layout(location=0) in vec3 a_pos;uniform mat4 u_vp;void main(){gl_Position=u_vp*vec4(a_pos,1.0);gl_PointSize=5.0;}`;
const LINE_FS = `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(0.3,1.0,0.5,1.0);}`;
function prog(vs, fs) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh) } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name) } return { p, u }
}
let P_SKIN, P_STAT, P_FLOOR, P_LINE;
// ---------- glTF parsing
const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
let G, BIN;
function acc(i) { const a = G.accessors[i], bv = G.bufferViews[a.bufferView], n = NC[a.type]; return new CT[a.componentType](BIN.buffer, BIN.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * n) }
function parseGLB(buf) { const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB'); let off = 12, json, bin; while (off < buf.byteLength) { const len = dv.getUint32(off, true), typ = dv.getUint32(off + 4, true); const data = new Uint8Array(buf, off + 8, len); if (typ === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(data)); else if (typ === 0x004E4942) bin = data; off += 8 + len } return { json, bin } }
// ---------- scene state
let nodes = [], parentOf = [], order = [], joints = [], ibm, skinMesh = null, statics = [], propNode = {}, anims = {}, acts = {}, tex = {}, NJ = 0;
let world = [], localT = [], localQ = [], restT = [], restQ = [], lidMeshes = [];
const bones = new Float32Array(64 * 16);
const cam = { yaw: 40, pitch: 12, dist: 3.2, tgt: [0, 0.85, 0.3], auto: false };
let cur = null, prev = null, fadeT = 0, paused = false, showSkel = false, floorOff = 0, propActive = null;
const act = (name) => ({ name, anim: anims[name], t: 0 });
function upload(arr, target = gl.ARRAY_BUFFER) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, arr, gl.STATIC_DRAW); return b }
function makeVAO(attrs, idx) { const v = gl.createVertexArray(); gl.bindVertexArray(v); for (const a of attrs) { gl.bindBuffer(gl.ARRAY_BUFFER, a.buf); gl.enableVertexAttribArray(a.loc); if (a.int) gl.vertexAttribIPointer(a.loc, a.n, a.type, 0, 0); else gl.vertexAttribPointer(a.loc, a.n, a.type, false, 0, 0) } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bindVertexArray(null); return v }
function makeLid(side, upper) {
  const cols = 12, rows = 4, pos = new Float32Array((cols + 1) * (rows + 1) * 3), nrm = new Float32Array(pos.length), ix = [];
  const cx = side < 0 ? -0.030 : 0.030, cy = 0.075, cz = 0.165, halfW = 0.023, halfH = 0.009;
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const u = c / cols, v = r / rows, x = cx + (u * 2 - 1) * halfW;
    const arch = Math.sin(Math.PI * u), edge = upper ? cy + halfH * arch : cy - halfH * arch;
    const meet = cy + (upper ? -1 : 1) * (upper ? 0.002 : 0.001) * blinkAmount * arch;
    const y = upper ? edge + (meet - edge) * v : edge + (meet - edge) * v;
    const z = cz + 0.004 * arch - 0.002 * (v * (1 - v));
    const k = (r * (cols + 1) + c) * 3; pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; nrm[k] = 0; nrm[k + 1] = 0; nrm[k + 2] = 1;
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + cols + 1; ix.push(a, b, a + 1, a + 1, b, b + 1) }
  const ib = upload(new Uint32Array(ix), gl.ELEMENT_ARRAY_BUFFER), pb = upload(pos), nb = upload(nrm), vao = makeVAO([{ loc: 0, buf: pb, n: 3, type: gl.FLOAT }, { loc: 1, buf: nb, n: 3, type: gl.FLOAT }], ib);
  return { vao, pb, count: ix.length, side, upper, cols, rows, cx, cy, cz, halfW, halfH, color: [0.62, 0.30, 0.18, 1], emis: [0,0,0], rough: 0.82, metal: 0 };
}
function updateLidGeometry(l) {
  const cols = l.cols, rows = l.rows, pos = new Float32Array((cols + 1) * (rows + 1) * 3);
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const u = c / cols, v = r / rows, arch = Math.sin(Math.PI * u), x = l.cx + (u * 2 - 1) * l.halfW;
    const edge = l.cy + (l.upper ? 1 : -1) * l.halfH * arch;
    const meet = l.cy + (l.upper ? -0.002 : 0.001) * blinkAmount * arch;
    const k = (r * (cols + 1) + c) * 3; pos[k] = x; pos[k + 1] = edge + (meet - edge) * v; pos[k + 2] = l.cz + 0.004 * arch - 0.002 * v * (1 - v);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, l.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
}
async function loadTexture(i, srgb) {
  const t = G.textures[i], im = G.images[t.source], bv = G.bufferViews[im.bufferView]; const blob = new Blob([BIN.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: im.mimeType });
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); bmp.close && bmp.close(); return tx
}
async function build() {
  nodes = G.nodes; const N = nodes.length; parentOf = new Array(N).fill(-1); nodes.forEach((n, i) => (n.children || []).forEach(c => parentOf[c] = i));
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
      const idx = upload(acc(pr.indices), gl.ELEMENT_ARRAY_BUFFER); const attrs = [{ loc: 0, buf: upload(acc(at.POSITION)), n: 3, type: gl.FLOAT }, { loc: 1, buf: upload(acc(at.NORMAL)), n: 3, type: gl.FLOAT }];
      const hasC = at.COLOR_0 !== undefined; if (hasC) attrs.push({ loc: 5, buf: upload(acc(at.COLOR_0)), n: 4, type: gl.FLOAT });
      const vao = makeVAO(attrs, idx); statics.push({ node: i, vao, hasC, count: G.accessors[pr.indices].count, color: pb.baseColorFactor || [1, 1, 1, 1], rough: pb.roughnessFactor ?? 0.7, metal: pb.metallicFactor ?? 0, emis: mt.emissiveFactor || [0, 0, 0] })
    }
    if (m.name && m.name.startsWith('Prop_')) propNode[m.name.slice(5)] = i;
  }
  for (const a of G.animations) { const ch = a.channels.map(c => { const s = a.samplers[c.sampler]; return { node: c.target.node, path: c.target.path, t: acc(s.input), v: acc(s.output) } }); anims[a.name] = { name: a.name, ch, dur: ch[0].t[ch[0].t.length - 1], propCh: ch.filter(c => joints.indexOf(c.node) < 0) } }
  world = nodes.map(() => mat.id()); localT = restT.map(t => Float32Array.from(t)); localQ = restQ.map(q => Float32Array.from(q));
  // Separate, curved upper/lower lid surfaces in Head-local space; the original GLB mesh remains untouched.
  for (const side of [-1, 1]) for (const upper of [true, false]) lidMeshes.push(makeLid(side, upper));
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
const jointSet = new Set();
function evalPose() {
  resetPose(tA, qA); if (cur) sample(cur.anim, cur.t, tA, qA, true);
  if (prev && fadeT < FADE) {
    resetPose(tB, qB); sample(prev.anim, prev.t, tB, qB, false); const w = fadeT / FADE, u = w * w * (3 - 2 * w);
    for (const j of joints) { slerp(qB, j * 4, qA, j * 4, u, qA, j * 4); for (let k = 0; k < 3; k++)tA[j * 3 + k] = tB[j * 3 + k] * (1 - u) + tA[j * 3 + k] * u }
  }
  for (let i = 0; i < nodes.length; i++) { localT[i][0] = tA[i * 3]; localT[i][1] = tA[i * 3 + 1]; localT[i][2] = tA[i * 3 + 2]; for (let k = 0; k < 4; k++)localQ[i][k] = qA[i * 4 + k] }
  const tmp = new Float32Array(16);
  for (const i of order) { mat.fromTQ(localT[i], localQ[i], tmp); if (parentOf[i] >= 0) mat.mul(world[parentOf[i]], tmp, world[i]); else world[i].set(tmp) }
  for (let k = 0; k < NJ; k++)mat.mul(world[joints[k]], ibm.subarray(k * 16, k * 16 + 16), bones.subarray(k * 16, k * 16 + 16));
}
function play(name, fade = true) {
  const a = anims[name]; if (!a) return; document.querySelectorAll('button.act').forEach(b => b.classList.toggle('on', b.dataset.name === name));
  prev = cur && fade ? cur : null; fadeT = 0; cur = act(name); propActive = new Set(acts[name].props);
  const c = CAM[name]; if (c) { cam.yaw = c[0]; cam.pitch = c[1]; cam.dist = c[2]; cam.tgt = [c[3], c[4], c[5]] }
}
// ---------- render
function resize() { const d = Math.min(devicePixelRatio || 1, 2), w = Math.floor(innerWidth * d), h = Math.floor(innerHeight * d); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h } }
const floorBuf = (() => { return null })(); let floorVAO, lineBuf, lineVAO;
function draw() {
  resize(); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0.063, 0.075, 0.10, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  const yaw = cam.yaw * Math.PI / 180, pit = cam.pitch * Math.PI / 180; const eye = [cam.tgt[0] + cam.dist * Math.sin(yaw) * Math.cos(pit), cam.tgt[1] + cam.dist * Math.sin(pit), cam.tgt[2] + cam.dist * Math.cos(yaw) * Math.cos(pit)];
  const vp = mat.mul(mat.persp(40 * Math.PI / 180, canvas.width / canvas.height, 0.05, 100), mat.lookAt(eye, cam.tgt, [0, 1, 0]));
  const rootW = world[0]; const sx = rootW[12], sz = rootW[14];
  gl.useProgram(P_FLOOR.p); gl.uniformMatrix4fv(P_FLOOR.u.u_vp, false, vp); gl.uniform1f(P_FLOOR.u.u_off, floorOff); gl.uniform3fv(P_FLOOR.u.u_eye, eye); gl.uniform2f(P_FLOOR.u.u_shadow, sx, sz); gl.bindVertexArray(floorVAO); gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.useProgram(P_STAT.p); gl.uniformMatrix4fv(P_STAT.u.u_vp, false, vp); gl.uniform3fv(P_STAT.u.u_eye, eye);
  for (const s of statics) {
    let p = parentOf[s.node], vis = false; while (p >= 0) { const nm = nodes[p].name; if (nm && nm.startsWith('Prop_')) { vis = propActive && propActive.has(nm.slice(5)); break } p = parentOf[p] } if (!vis) continue;
    gl.uniformMatrix4fv(P_STAT.u.u_model, false, world[s.node]); gl.uniform4fv(P_STAT.u.u_color, s.color); gl.uniform3fv(P_STAT.u.u_emis, s.emis); gl.uniform1f(P_STAT.u.u_rough, s.rough); gl.uniform1f(P_STAT.u.u_metal, s.metal);
    gl.bindVertexArray(s.vao); if (!s.hasC) { gl.disableVertexAttribArray(5); gl.vertexAttrib4f(5, 1, 1, 1, 1) } gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0)
  }
  gl.useProgram(P_SKIN.p); gl.uniformMatrix4fv(P_SKIN.u.u_vp, false, vp); gl.uniformMatrix4fv(P_SKIN.u.u_bones, false, bones); gl.uniform3fv(P_SKIN.u.u_eye, eye);
  [skinMesh.base, skinMesh.norm, skinMesh.mr].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t) }); gl.uniform1i(P_SKIN.u.t_base, 0); gl.uniform1i(P_SKIN.u.t_norm, 1); gl.uniform1i(P_SKIN.u.t_mr, 2);
  gl.bindVertexArray(skinMesh.vao); gl.drawElements(gl.TRIANGLES, skinMesh.count, gl.UNSIGNED_INT, 0);
  gl.useProgram(P_STAT.p);
  for (const l of lidMeshes) { updateLidGeometry(l); gl.uniformMatrix4fv(P_STAT.u.u_model, false, world[6]); gl.uniform4fv(P_STAT.u.u_color, l.color); gl.uniform3fv(P_STAT.u.u_emis, l.emis); gl.uniform1f(P_STAT.u.u_rough, l.rough); gl.uniform1f(P_STAT.u.u_metal, l.metal); gl.bindVertexArray(l.vao); gl.disableVertexAttribArray(5); gl.vertexAttrib4f(5,1,1,1,1); gl.drawElements(gl.TRIANGLES,l.count,gl.UNSIGNED_INT,0) }
  if (showSkel) {
    const pts = []; for (const j of joints) { const p = parentOf[j]; if (p >= 0 && joints.includes(p)) { pts.push(world[p][12], world[p][13], world[p][14], world[j][12], world[j][13], world[j][14]) } }
    gl.disable(gl.DEPTH_TEST); gl.useProgram(P_LINE.p); gl.uniformMatrix4fv(P_LINE.u.u_vp, false, vp); gl.bindVertexArray(lineVAO); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW); gl.drawArrays(gl.LINES, 0, pts.length / 3)
  }
  gl.bindVertexArray(null);
}
let last = performance.now(), replayTimer = null;
let blinkClock = 0, blinkNext = 2.5 + Math.random() * 3.5, blinkElapsed = 0, blinkAmount = 0, blinkActive = false;
function smoothBlink(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x) }
function updateBlink(dt) {
  blinkClock += dt;
  if (!blinkActive && blinkClock >= blinkNext) { blinkActive = true; blinkElapsed = 0 }
  if (!blinkActive) return;
  blinkElapsed += dt; const close = 0.08, hold = 0.025, open = 0.13;
  if (blinkElapsed < close) blinkAmount = smoothBlink(blinkElapsed / close);
  else if (blinkElapsed < close + hold) blinkAmount = 1;
  else if (blinkElapsed < close + hold + open) blinkAmount = 1 - smoothBlink((blinkElapsed - close - hold) / open);
  else { blinkAmount = 0; blinkActive = false; blinkClock = 0; blinkNext = 2.2 + Math.random() * 4.5 }
}
function step(dt) {
  updateBlink(dt);
  if (!paused && cur) {
    const sp = +$('spd').value * dt; cur.t += sp; if (prev) { prev.t += sp; fadeT += dt; if (fadeT >= FADE) prev = null }
    if (cur.name === 'Walking') floorOff += WALK_SPEED * sp;
    if (cur.name === 'Football_Kick' && cur.t >= cur.anim.dur && !replayTimer) { replayTimer = setTimeout(() => { const f = $('fade'); f.style.opacity = 1; setTimeout(() => { if (cur && cur.name === 'Football_Kick') { play('Football_Kick', false) } f.style.opacity = 0; replayTimer = null }, 300) }, 700) }
  }
  if (cam.auto) cam.yaw += 20 * dt;
  evalPose(); if (cur && cur.name === 'Football_Kick') { const z = world[0][14]; cam.tgt[2] += ((z + 0.6) - cam.tgt[2]) * Math.min(1, dt * 6) } else if (cur) {/*fixed target*/ }
}
let looping = true;
function frame(now) { const dt = Math.min((now - last) / 1000, 0.1); last = now; if (looping) { step(dt); draw() } requestAnimationFrame(frame) }
// ---------- input
let drag = null; canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; canvas.setPointerCapture(e.pointerId) });
canvas.addEventListener('pointermove', e => {
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (drag.pan) { const k = cam.dist * 0.0015, y = cam.yaw * Math.PI / 180; cam.tgt[0] -= (Math.cos(y) * dx) * k; cam.tgt[2] += (Math.sin(y) * dx) * k; cam.tgt[1] += dy * k } else { cam.yaw -= dx * 0.4; cam.pitch = Math.max(-5, Math.min(80, cam.pitch + dy * 0.3)) }
});
canvas.addEventListener('pointerup', () => drag = null); canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.max(0.8, Math.min(12, cam.dist * Math.exp(e.deltaY * 0.001))) }, { passive: false });
$('spd').oninput = e => $('spdv').textContent = (+e.target.value).toFixed(2) + '×'; $('skel').onchange = e => showSkel = e.target.checked; $('rot').onchange = e => cam.auto = e.target.checked;
// ---------- boot
(async () => {
  try {
    P_SKIN = prog(SKIN_VS, SKIN_FS); P_STAT = prog(STAT_VS, STAT_FS); P_FLOOR = prog(FLOOR_VS, FLOOR_FS); P_LINE = prog(LINE_VS, LINE_FS);
    floorVAO = gl.createVertexArray(); gl.bindVertexArray(floorVAO); gl.bindBuffer(gl.ARRAY_BUFFER, upload(new Float32Array([-60, -60, 60, -60, 60, 60, -60, -60, 60, 60, -60, 60]))); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    lineVAO = gl.createVertexArray(); gl.bindVertexArray(lineVAO); lineBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    acts = await (await fetch('activities.json')).json();
    const resp = await fetch('character_rigged.glb'); if (!resp.ok) throw new Error('character_rigged.glb: HTTP ' + resp.status); const total = +resp.headers.get('content-length') || 0; const rd = resp.body.getReader(); const chunks = []; let got = 0;
    for (; ;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; if (total) status.textContent = `Loading model… ${(100 * got / total).toFixed(0)}%` }
    const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length }
    const p = parseGLB(buf.buffer); G = p.json; BIN = p.bin; await build();
    const box = $('btns'); for (const name of Object.keys(acts)) { const b = document.createElement('button'); b.className = 'act'; b.dataset.name = name; b.innerHTML = `<span>${ICON[name] || '▶'}</span>${name.replace(/_/g, ' ')}`; b.onclick = () => play(name); box.appendChild(b) }
    status.textContent = `Loaded · ${Object.keys(anims).length} skeletal clips · ${NJ} bones`;
    play(Object.keys(acts)[0], false); evalPose(); requestAnimationFrame(frame);
    window.__viewer = {
      play: n => play(n, false), pause: b => { paused = b }, setTime: t => { cur.t = t; prev = null; evalPose() }, step: dt => { step(dt) }, joint: n => { const i = nodes.findIndex(x => x.name === n); return Array.from(world[i].slice(12, 15)) }, current: () => cur && cur.name, time: () => cur && cur.t,
      loop: b => { looping = b; last = performance.now() }, renderOnce: () => { evalPose(); if (cur && cur.name === 'Football_Kick') cam.tgt[2] = world[0][14] + 0.6; draw(); gl.finish() }, propVisible: () => Array.from(propActive || []), clips: () => Object.keys(anims), jointCount: () => NJ, fadeActive: () => !!prev, ready: true
    };
  } catch (e) { console.error(e); status.innerHTML = '<div id="err">' + e.message + '</div>' }
})();
