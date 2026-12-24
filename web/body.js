// 人物的头、颈、手臂、手：读取 body.bin.gz，搭骨架，蒙皮、表情形变、眼睛，以及点选
import * as THREE from 'three';
import { COMMON, SKIN } from './stocking.js';

export async function loadPack(stem) {
  const [meta, res] = await Promise.all([fetch(`data/${stem}.json`).then((r) => r.json()), fetch(`data/${stem}.bin.gz`)]);
  // 有的服务器会自动解开 gzip，先看文件头再决定要不要解
  const raw = await res.arrayBuffer(), u8 = new Uint8Array(raw), buffer = u8[0] === 31 && u8[1] === 139 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  const T = { f: Float32Array, H: Uint16Array, h: Int16Array, B: Uint8Array, I: Uint32Array }, part = {};
  for (const [k, [o, n, t]] of Object.entries(meta.parts)) part[k] = new T[t](buffer, o, n);
  return { meta, part };
}

export const POKES = 6;
/** 蒙皮 + 指尖按压 / 拉扯的局部位移。衣服和皮肤用同一段 */
export const SKINNED = `
#include <skinning_pars_vertex>
uniform vec4 uPoke[${POKES}]; uniform vec3 uPokeD[${POKES}];
mat4 gBone; mat3 gRot;
void skinInit(){ mat4 a = getBoneMatrix(skinIndex.x), b = getBoneMatrix(skinIndex.y), c = getBoneMatrix(skinIndex.z), d = getBoneMatrix(skinIndex.w); gBone = a * skinWeight.x + b * skinWeight.y + c * skinWeight.z + d * skinWeight.w; gRot = mat3(gBone); }
void soften(inout vec3 p, inout vec3 n){ vec3 q = p; for (int i = 0; i < ${POKES}; i++) { float r = uPoke[i].w; if (r <= 0.) continue; vec3 e = (q - uPoke[i].xyz) / r; float w = exp(-dot(e, e)); p += uPokeD[i] * w; n = normalize(n + 2. * w / r * e * dot(uPokeD[i], n)); } }
`;
const VERT = `
#include <common>
#include <shadowmap_pars_vertex>
${SKINNED}
attribute vec2 aUv; attribute vec3 aNail; attribute vec4 aInfo;            // aInfo：贴图占比, 是否手, 血色, 沿手臂的弧长
attribute float aAo, aCover;
varying vec3 vN, vU, vW, vViewPosition, vObj; varying vec4 vMask0, vInfo; varying vec2 vUvS, vFold0, vTx; varying float vCover; varying float vLu, vLv, vAo, vLift, vRu, vH, vHide;
void main(){
  skinInit(); vec3 p = position, n = normal; soften(p, n); vCover = aCover;
  vMask0 = vec4(aAo, 0., aInfo.z, aNail.z); vFold0 = aNail.xy; vInfo = aInfo; vTx = aUv; vUvS = vec2(0.); vLu = vLv = vRu = 1.; vAo = aAo; vLift = 0.; vHide = 0.; vU = vW = vec3(0.); vObj = position;
  vec3 P = (gBone * vec4(p, 1.)).xyz; vN = normalize(normalMatrix * gRot * n); vH = P.y;
  vec4 mv = modelViewMatrix * vec4(P, 1.); vViewPosition = -mv.xyz; gl_Position = projectionMatrix * mv; vec3 transformedNormal = vN; vec4 worldPosition = modelMatrix * vec4(P, 1.);
  #include <shadowmap_vertex>
}`;
export const DEPTH = `#include <common>
${SKINNED}
void main(){ skinInit(); vec3 p = position, n = normal; soften(p, n); gl_Position = projectionMatrix * modelViewMatrix * vec4((gBone * vec4(p, 1.)).xyz, 1.); }`;
export const DEPTH_FRAG = '#include <packing>\nvoid main(){ gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }';

const BODY_FRAG = SKIN.replace('varying vec4 vMask;', 'varying vec4 vMask0, vInfo; varying float vCover, vBrow; vec4 vMask;').replace('varying vec2 vUvS, vFold;', 'varying vec2 vUvS, vFold0, vTx; vec2 vFold;').replace('void main(){', `
uniform sampler2D uHeadTex, uHandTex, uHeadNrm; uniform vec3 uLip, uHair, uMouth, uSkinMean; uniform float uLipOn, uBlush, uShadow, uGloveHide, uScalp; uniform float uLine[26]; uniform vec3 uHeadC; uniform vec3 uEyeP;
float gSpec = 1., gBack = 0.;
void bodyMask(){
  if (!gl_FrontFacing && vInfo.x > .5) { gBack = 1.; }
  if (vCover > .5 || (vInfo.w > -.5 && vInfo.w > uGloveHide)) discard;      // 衣服和不透明手套底下的皮肤不画，免得穿出来
  float a = vFold0.x, b = vFold0.y, on = step(.25, vMask0.w), e = pow(abs(b), 2.4) + pow(abs((a - .54) / .50), mix(2.6, 3.2, step(.54, a))), w = max(fwidth(e), .02);
  float nail = on * smoothstep(1. + w, 1. - w, e) * .5 + on * .5 * smoothstep(1.16, 1., e); vMask = vec4(vMask0.x, nail, vMask0.z, 0.); vFold = nail > .001 ? vec2(clamp(a, 0., 1.), clamp(b, -1., 1.)) : vec2(0.); }
void bodyTone(inout vec3 alb, inout float lip){
  if (vInfo.y > 1.5) { vec3 q = texture2D(uHeadTex, vTx).rgb; float l = dot(q, vec3(.333)); alb = mix(q * 1.2, vec3(.86, .82, .76) * smoothstep(.0, .42, l), smoothstep(.14, .30, l)); return; }                      // 口腔和牙齿直接用贴图
  if (vInfo.x > .001) {
    vec3 t; vec3 mean;
    if (vInfo.y > .5) { t = texture2D(uHandTex, vTx).rgb; mean = vec3(.715, .485, .365); } else { t = texture2D(uHeadTex, vTx).rgb; mean = uSkinMean; }
    vec3 r = t / mean; if (vInfo.y < .5) gSpec = mix(1., smoothstep(.10, .55, dot(r, vec3(.333))), vInfo.x); if (vInfo.y < .5) r = pow(max(r, 1e-4), vec3(.92)); else r = mix(vec3(dot(r, vec3(.33))), r, .85); alb = uSkin * mix(vec3(1.), clamp(r, .02, 1.5), vInfo.x) * mix(vec3(1.), alb / uSkin, .55);
    if (vInfo.y < .5) {
      // 唇：贴图里的唇色和位置一起定出唇形，再上口红
      vec3 q = vObj - uMouth; float zone = smoothstep(1.35, .85, length(q.xy / vec2(.0285, .0125))) * step(.05, vObj.z), rr = (t.r - t.g) / max(t.r, .05); lip = zone * smoothstep(.55, .66, rr);
      alb = mix(alb, mix(alb, uLip * (.72 + .5 * dot(t, vec3(.4))), .62), lip * uLipOn);
      vec2 c = (vec2(abs(vObj.x), vObj.y) - vec2(.043, uMouth.y + .043)) / vec2(.022, .013); alb *= mix(vec3(1.), vec3(1.02, .80, .79), uBlush * exp(-dot(c, c)));                       // 腮红
      vec2 s = (vec2(abs(vObj.x), vObj.y) - uEyeP.xy - vec2(.003, .0095)) / vec2(.019, .0075); alb *= mix(vec3(1.), vec3(.80, .62, .58), uShadow * exp(-dot(s, s)) * step(.04, vObj.z));     // 眼影
      { vec2 k = vec2(abs(vObj.x) - uEyeP.x - .0005, vObj.y - uEyeP.y); float arc = k.y + .0098 - 7.5 * k.x * k.x, on = smoothstep(.0165, .009, abs(k.x)) * step(.05, vObj.z); alb *= 1. + .10 * on * exp(-pow(arc / .0021, 2.)); alb *= mix(vec3(1.), vec3(.90, .83, .81), .55 * on * exp(-pow((arc + .0042) / .0016, 2.))); }                    // 卧蚕：一道亮、一道淡影
      { float in_ = exp(-pow((vObj.y - uMouth.y) / .0036, 2.)) * smoothstep(.024, .008, abs(vObj.x)); alb = mix(alb, uLip * vec3(1.05, .78, .80), lip * uLipOn * in_ * .55); }        // 咬唇妆：里深外浅
      vec3 d = vObj - uHeadC; float az = degrees(atan(abs(d.x), d.z)), line = 9.; for (int i = 0; i < 12; i++) if (az <= uLine[i + 1]) { line = mix(uLine[i + 13], uLine[i + 14], (az - uLine[i]) / (uLine[i + 1] - uLine[i])); break; }
      float h = vObj.y - line + .004 * (n31(vObj * vec3(700., 160., 700.)) - .5), earOut = smoothstep(.0765, .074, abs(vObj.x)) + step(1.606, vObj.y); alb = mix(alb, uHair * .30 + alb * .03, (gSpec *= 1. - .85 * smoothstep(-.004, .008, h), smoothstep(-.004, .008, h) * .97) * uScalp * clamp(earOut, 0., 1.) * step(1.49, vObj.y));      // 发根
    }
  }
}
vec3 mapNormal(vec3 N){
  if (vInfo.y > .5 && vInfo.y < 1.5 || vInfo.x < .01) return N; vec3 m = texture2D(uHeadNrm, vTx).xyz * 2. - 1.; m.y = -m.y; vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vTx), s1 = dFdy(vTx); vec3 a = cross(q1, N), b = cross(N, q0), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)); if (d <= 0.) return N; float k = inversesqrt(d);
  float hairZone = smoothstep(-.004, .012, vObj.y - uMouth.y - .125); return normalize(T * (m.x * k) + B * (m.y * k) + N * m.z * mix(1.35, 8., hairZone)); }
void main(){`).replace('N0 = normalize(vN), N = N0;', 'N0 = mapNormal(normalize(vN)), N = N0;');

// 眼球：巩膜、角膜隆起、虹膜纤维和瞳孔都按方向算，虹膜在角膜后面有视差
const EYE_VERT = `#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vN, vU, vW, vViewPosition, vObj, vDir, vEyeV; varying vec4 vMask; varying vec2 vUvS, vFold; varying float vLu, vLv, vAo, vLift, vRu, vH, vHide; uniform vec3 uCam;
void main(){ vDir = normalize(position); vObj = position; vMask = vec4(1.); vFold = vUvS = vec2(0.); vU = vW = vec3(0.); vLu = vLv = vAo = vRu = 1.; vLift = vHide = 0.; vH = 1.6;
  vec4 mv = modelViewMatrix * vec4(position, 1.); vViewPosition = -mv.xyz; vN = normalize(normalMatrix * normal); vEyeV = transpose(mat3(modelViewMatrix)) * normalize(-mv.xyz); gl_Position = projectionMatrix * mv; vec3 transformedNormal = vN; vec4 worldPosition = modelMatrix * vec4(position, 1.);
  #include <shadowmap_vertex>
}`;
const EYE_FRAG = COMMON + `
varying vec3 vDir, vEyeV; uniform vec3 uIris; uniform float uR, uPupil, uLidY;
void main(){
  vec3 d = normalize(vDir), V = normalize(vViewPosition), N = normalize(vN); float ang = acos(clamp(d.z, -1., 1.)), IR = .512;
  // 视线折进角膜，落到虹膜平面
  vec3 ev = normalize(vEyeV), rf = refract(-ev, normalize(mix(d, vec3(0., 0., 1.), .15)), .75); vec3 o = vObj; float zp = uR * .885, t = (zp - o.z) / min(rf.z, -.05); vec2 ip = (o + rf * max(t, 0.)).xy / (uR * .478); float r = length(ip), a = atan(ip.y, ip.x);
  float cor = smoothstep(IR + .035, IR - .03, ang), px = fwidth(r);
  vec3 scl = vec3(.66, .625, .60); float ve = smoothstep(.10, .0, abs(n31(d * vec3(9., 14., 6.) + 3.) - .5)) * smoothstep(.55, 1.2, ang) * .35; scl = mix(scl, vec3(.70, .34, .29), ve * .5); scl = mix(scl, vec3(.76, .55, .48), smoothstep(.75, 1.35, ang) * .55);
  float fib = n21(vec2(a * 22., r * 3.)) * .5 + n21(vec2(a * 55. + 9., r * 6.)) * .35 + n21(vec2(a * 9., r * 9.)) * .3, crypt = smoothstep(.35, .75, n21(vec2(a * 7. + 2., r * 5.)));
  vec3 iris = uIris * (.55 + 1.05 * fib) * (1. - .22 * crypt); iris = mix(iris, uIris * vec3(1.9, 1.45, .95) + .02, smoothstep(.62, .36, r) * smoothstep(uPupil, uPupil + .10, r) * .55 * (.6 + .8 * fib));
  iris *= mix(1., .16, smoothstep(.74, 1.02, r)); float caust = smoothstep(-.2, 1.1, dot(ip, normalize(vec2(.62, -.70)))) * smoothstep(1.05, .75, r); iris *= .85 + 1.1 * caust;
  iris *= smoothstep(uPupil - .02 - px, uPupil + .05 + px, r); vec3 alb = mix(scl, iris, cor * smoothstep(1.06, .94, r + .0)); alb = mix(alb, scl * vec3(.42, .36, .34), cor * smoothstep(.94, 1.04, r) * .8);
  float sh = softShadow(); vec3 world = normalize(d); float lid = smoothstep(uLidY + .04, uLidY - .42, d.y), corner = smoothstep(1.02, .52, length(d.xy * vec2(.82, 1.05))), ao = mix(.22, 1., lid) * mix(.30, 1., corner) * mix(.7, 1., smoothstep(-.62, -.35, d.y));
  vec3 dif = ambient(N) * ao, spec = vec3(0.); for (int i = 0; i < NUM_DIR_LIGHTS; i++) { vec3 L = directionalLights[i].direction; float nl = dot(N, L); dif += directionalLights[i].color * clamp((nl + .25) / 1.25, 0., 1.) * (i == 0 ? sh : 1.) * ao * RECIPROCAL_PI; }
  vec3 Ne = normalize(mix(N, N, .5)), R = reflect(-V, Ne); float F = .025 + .97 * pow(1. - clamp(dot(N, V), 0., 1.), 5.); spec = studio(R, .025) * (F * 2. + .10) * mix(.35, 1., lid) * mix(.45, 1., corner);
  { vec2 q = d.xy - vec2(-.20, .235); float dot1 = smoothstep(.075, .045, length(q)), dot2 = smoothstep(.040, .022, length(d.xy - vec2(.17, -.20))); spec += (dot1 * 1.5 + dot2 * .35) * lid; }                                  // 眼神光
  gl_FragColor = vec4(alb * dif * 1.06 + spec, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const EXTRA_VERT = `#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vN, vU, vW, vViewPosition, vObj; varying vec4 vMask; varying vec2 vUvS, vFold; varying float vLu, vLv, vAo, vLift, vRu, vH, vHide;
void main(){ vObj = position; vMask = vec4(1.); vFold = vUvS = vec2(0.); vU = vW = vec3(0.); vLu = vLv = vAo = vRu = 1.; vLift = vHide = 0.; vH = 1.6; vec4 mv = modelViewMatrix * vec4(position, 1.); vViewPosition = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; vec3 transformedNormal = vN; vec4 worldPosition = modelMatrix * vec4(position, 1.);
  #include <shadowmap_vertex>
}`;
const EXTRA_FRAG = COMMON + `
uniform vec3 uTint; uniform float uWet, uDepth;
void main(){ vec3 V = normalize(vViewPosition), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float in_ = mix(1., smoothstep(uDepth - .030, uDepth, vObj.z), step(.001, uDepth)); vec3 dif = ambient(N); float sh = softShadow(); vec3 spec = vec3(0.);
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) { vec3 L = directionalLights[i].direction, H = normalize(L + V); dif += directionalLights[i].color * clamp((dot(N, L) + .4) / 1.4, 0., 1.) * (i == 0 ? sh : 1.) * RECIPROCAL_PI; spec += directionalLights[i].color * pow(max(dot(N, H), 0.), 60.) * .10 * uWet; }
  spec += studio(reflect(-V, N), .2) * .05 * uWet; gl_FragColor = vec4((uTint * dif + spec) * in_, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const smooth = THREE.MathUtils.smoothstep;
export async function createBody({ mats, group, U, hairline }) {
  const [{ meta, part }, headTex, handTex, nrmTex, lashTex] = await Promise.all([loadPack('body'), ...['skin_head', 'skin_hand', 'skin_head_normal', 'lash'].map((n) => new THREE.TextureLoader().loadAsync(`data/${n}.webp`))]);
  for (const t of [headTex, handTex, nrmTex, lashTex]) { t.flipY = false; t.colorSpace = t === nrmTex ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8; }
  const names = [...meta.bones, 'shank.L', 'shank.R'], N = meta.bones.length, ix = (n) => names.indexOf(n), heads = meta.heads.map((h) => new THREE.Vector3(...h)), tails = meta.tails.map((h) => new THREE.Vector3(...h));
  // 骨骼不挂父子关系：每帧由 pose.js 直接写“静止 -> 当前”的矩阵（在 bodyGroup 的坐标里）
  const bones = names.map((n) => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), skeleton = new THREE.Skeleton(bones, names.map(() => new THREE.Matrix4()));
  const poke = Array.from({ length: POKES }, () => new THREE.Vector4()), pokeD = Array.from({ length: POKES }, () => new THREE.Vector3()), v = (value) => ({ value });
  const soft = { uPoke: v(poke), uPokeD: v(pokeD) };
  const bind = (g, mat, depth = true) => { const m = new THREE.SkinnedMesh(g, mat); m.bindMode = 'detached'; m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false; if (depth) { m.castShadow = true; m.customDepthMaterial = new THREE.ShaderMaterial({ vertexShader: DEPTH, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, uniforms: mat.uniforms.uPoke ? { uPoke: mat.uniforms.uPoke, uPokeD: mat.uniforms.uPokeD } : soft }); } m.receiveShadow = true; group.add(m); return m; };

  // ------------------------------------------------------------------ 皮肤
  const n = part.pos.length / 3, pos = part.pos.slice(), nrm = new Float32Array(part.nrm.length), base = part.pos, baseN = new Float32Array(part.nrm.length); for (let i = 0; i < nrm.length; i++) nrm[i] = baseN[i] = part.nrm[i] / 32767;
  const info = new Float32Array(n * 4), uv = new Float32Array(n * 2), arms = ['L', 'R'].map((s) => ['upperarm01', 'lowerarm01', 'wrist'].map((b) => heads[ix(b + '.' + s)])), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), t3 = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const tag = part.tag[i]; uv[i * 2] = part.uv[i * 2] / 65535; uv[i * 2 + 1] = part.uv[i * 2 + 1] / 65535; t1.fromArray(base, i * 3);
    const A = arms[t1.x > 0 ? 0 : 1];
    let armW = 0; for (let k = 0; k < 4; k++) if (/arm0|wrist|metac|finger/.test(names[part.bone[i * 4 + k]])) armW += part.weight[i * 4 + k] / 255;
    const L1 = A[0].distanceTo(A[1]), up = t3.subVectors(t1, A[0]).dot(t2.subVectors(A[1], A[0]).normalize()), lo = t3.subVectors(t1, A[1]).dot(t2.subVectors(A[2], A[1]).normalize()), arc = armW < .3 ? -1 : lo > 0 ? L1 + lo : Math.min(Math.max(up, 0), L1);
    info[i * 4] = part.texw[i] / 255; info[i * 4 + 1] = tag === 2 ? 1 : tag === 3 ? 2 : 0; info[i * 4 + 2] = part.blush[i] / 255; info[i * 4 + 3] = arc;
  }
  const geo = new THREE.BufferGeometry(), set = (name, a, k, norm) => geo.setAttribute(name, new THREE.BufferAttribute(a, k, !!norm));
  set('position', pos, 3); set('normal', nrm, 3); set('aUv', uv, 2); set('aInfo', info, 4); set('aNail', part.nail, 3); set('aAo', part.ao, 1, true); set('skinIndex', part.bone, 4); set('skinWeight', part.weight, 4, true); geo.setIndex(new THREE.BufferAttribute(part.index, 1));
  set('aCover', new Float32Array(n), 1); const cover = (lists) => { const a = geo.attributes.aCover; a.array.fill(0); for (const l of lists) for (let i = 0; i < n; i++) a.array[i] = Math.max(a.array[i], l[i] / 255); a.needsUpdate = true; };
  geo.attributes.position.setUsage(THREE.DynamicDrawUsage); geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  const mouth = new THREE.Vector3(...meta.mouth);
  const eyes = meta.eyes.map((e) => new THREE.Vector3(...e)), look = { uHeadTex: v(headTex), uHandTex: v(handTex), uLip: v(new THREE.Color(0xb3474c)), uLipOn: v(.4), uBlush: v(.5), uShadow: v(.35), uHair: v(new THREE.Color(0x1c1512)), uHeadNrm: v(nrmTex), uSkinMean: v(new THREE.Vector3(...meta.skinMean)), uMouth: v(mouth), uGloveHide: v(9), uScalp: v(1), uLine: v([...hairline[0], ...hairline[1]]), uHeadC: v(new THREE.Vector3(0, 1.615, .012)), uEyeP: v(eyes[0]) };
  const skinMat = mats.custom(VERT, BODY_FRAG, { ...look, ...soft }, { defines: { BODY: 1 }, side: THREE.DoubleSide }), skin = bind(geo, skinMat); skin.name = 'skin';

  // ------------------------------------------------------------------ 头上的附件：跟着头骨走，表情形变照样作用
  const headGroup = new THREE.Group(); headGroup.matrixAutoUpdate = false; group.add(headGroup);
  const extras = {};
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(part.lashPos.slice(), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(part.lashUv, 2)); g.setIndex(new THREE.BufferAttribute(part.lashIndex, 1)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { t: v(lashTex) }, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); mv.z += .0004; gl_Position = projectionMatrix * mv; }', fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ vec4 c = texture2D(t, vUv, -.6); gl_FragColor = vec4(vec3(.012, .008, .007), smoothstep(.08, .62, c.a) * (vUv.x < .42 == vUv.y < .5 ? .38 : .95)); }' }));
    m.frustumCulled = false; m.renderOrder = 1; headGroup.add(m); extras.lash = m; }
  const R = meta.eyeRadius * .995, eyeGeo = new THREE.SphereGeometry(R, 96, 72), eyeU = { uIris: v(new THREE.Color(0x3b2415)), uR: v(R), uPupil: v(.34), uLidY: v(.34) };
  { const p = eyeGeo.attributes.position; eyeGeo.rotateX(Math.PI / 2); for (let i = 0; i < p.count; i++) { t1.fromBufferAttribute(p, i); const a = Math.acos(THREE.MathUtils.clamp(t1.z / R, -1, 1)); t1.multiplyScalar(1 + .052 * smooth(.50 - a, 0, .5)); p.setXYZ(i, t1.x, t1.y, t1.z); } eyeGeo.computeVertexNormals(); }
  const eyeMat = mats.custom(EYE_VERT, EYE_FRAG, eyeU), balls = eyes.map((e) => { const m = new THREE.Mesh(eyeGeo, eyeMat); m.position.copy(e); m.receiveShadow = true; headGroup.add(m); return m; });

  // ------------------------------------------------------------------ 表情：只在有变化时重算动得到的点
  const units = Object.fromEntries(meta.units.map((u) => [u, 0])), shown = { ...units }, touched = new Uint8Array(n);
  for (const u of meta.units) { const i = part[`m:${u}:i`]; if (i) for (const k of i) touched[k] = 1; }
  const live = []; for (let i = 0; i < n; i++) if (touched[i]) live.push(i);
  const extraLive = Object.keys(extras);
  function applyUnits() {
    let dirty = false; for (const u of meta.units) if (Math.abs(units[u] - shown[u]) > .003) dirty = true; if (!dirty) return;
    for (const i of live) for (let k = i * 3; k < i * 3 + 3; k++) { pos[k] = base[k]; nrm[k] = baseN[k]; }
    for (const name of extraLive) extras[name].geometry.attributes.position.array.set(part[name + 'Pos']);
    for (const u of meta.units) {
      const w = shown[u] = Math.abs(units[u]) < .003 ? 0 : units[u]; if (!w) continue; const id = part[`m:${u}:i`], d = part[`m:${u}:d`], dn = part[`m:${u}:n`], a = w * 2e-6, b = w / 16000;
      for (let q = 0; q < id.length; q++) { const k = id[q] * 3; pos[k] += d[q * 3] * a; pos[k + 1] += d[q * 3 + 1] * a; pos[k + 2] += d[q * 3 + 2] * a; nrm[k] += dn[q * 3] * b; nrm[k + 1] += dn[q * 3 + 1] * b; nrm[k + 2] += dn[q * 3 + 2] * b; }
      for (const name of extraLive) { const ei = part[`${name}:${u}:i`]; if (!ei) continue; const ed = part[`${name}:${u}:d`], p = extras[name].geometry.attributes.position.array; for (let q = 0; q < ei.length; q++) { const k = ei[q] * 3; for (let c = 0; c < 3; c++) p[k + c] += ed[q * 3 + c] * w * 1e-6; } }
    }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true; for (const name of extraLive) extras[name].geometry.attributes.position.needsUpdate = true;
  }

  // ------------------------------------------------------------------ 点选：按下时把要测的网格摆到当前姿势
  const m = Array.from({ length: names.length }, () => new Float32Array(16));
  function posed(g, index, position = g.attributes.position.array, cache = g.userData) {
    const cnt = position.length / 3, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    if (!cache.posed) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cnt * 3), 3)); q.setIndex(index); q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 4); cache.posed = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); cache.posed.visible = false; group.add(cache.posed); }
    const out = cache.posed.geometry.attributes.position.array; names.forEach((_, i) => m[i].set(bones[i].matrixWorld.elements));
    for (let i = 0; i < cnt; i++) {
      const x = position[i * 3], y = position[i * 3 + 1], z = position[i * 3 + 2]; let X = 0, Y = 0, Z = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) { const w = sw[k] / 255; if (!w) continue; const e = m[si[k]]; X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); }
      out[i * 3] = X; out[i * 3 + 1] = Y; out[i * 3 + 2] = Z;
    }
    cache.posed.updateMatrixWorld(); return cache.posed;
  }
  const pickIndex = new THREE.BufferAttribute(part.pick, 1);
  /** 命中点最主要的骨头 */
  function boneAt(g, i) { let b = 0, best = -1; const si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array; for (let k = i * 4; k < i * 4 + 4; k++) if (sw[k] > best) { best = sw[k]; b = si[k]; } return names[b]; }
  return { cover, meta, names, ix, heads, tails, bones, skeleton, parents: meta.parents, skin, headGroup, extras, balls, eyes, eyeU, look, units, applyUnits, poke, pokeD, soft, bind, posed, boneAt, pickSkin: () => posed(geo, pickIndex), mouth };
}
