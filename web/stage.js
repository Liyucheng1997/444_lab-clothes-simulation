// 影棚：无缝背景、柔光箱环境反射、布光，以及在线性空间里混合的后期
import * as THREE from 'three';

export const BACKDROPS = [
  { name: '暖杏', hi: 0xf6e9db, lo: 0xc3ac98, sky: 0xfff5f0, ground: 0xc59f89, amb: 0.68, sh: 0.20 },   // 中心亮色, 边缘暗色, 天光, 地面反光, 环境光强, 影子浓度
  { name: '暖灰', hi: 0xd8d2ca, lo: 0x8f8780, sky: 0xf4f1ec, ground: 0x9c8a7c, amb: 0.60, sh: 0.34 },
  { name: '米白', hi: 0xf3efe9, lo: 0xc4bcb2, sky: 0xfffcf6, ground: 0xc9b5a2, amb: 0.82, sh: 0.26 },
  { name: '灰蓝', hi: 0x8f9aa6, lo: 0x39424d, sky: 0xe3ebf5, ground: 0x5d5652, amb: 0.55, sh: 0.42 },
  { name: '深灰', hi: 0x55524f, lo: 0x151414, sky: 0xe6e2dc, ground: 0x2e2824, amb: 0.42, sh: 0.55 },
];

export function createStage() {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, innerWidth / innerHeight, 0.02, 30);

  { // 环境反射（鞋、裙子用）
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.BoxGeometry(12, 12, 12), new THREE.MeshBasicMaterial({ color: 0x6d6862, side: THREE.BackSide })));
    const box = (w, h, x, y, z, k, tint = 0xffffff) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0.6, 0); env.add(m);
    };
    box(2.6, 4.4, -3.8, 2.4, 3.2, 6);
    box(0.9, 4.8, 4.6, 1.8, -1.6, 7, 0xeaf1ff);
    box(0.9, 4.8, -4.6, 1.8, -2.8, 4, 0xeaf1ff);
    box(5, 5, 0, 5.6, 0, 1.6);
    box(3, 2.4, 3.6, 1.4, 3.6, 1.4, 0xfff0e2);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.02).texture; pm.dispose();
  }

  const DIR = new THREE.Vector3(-2.3, 1.8, 1.95); const key = new THREE.DirectionalLight(0xfff6ee, 3.5); key.position.set(-2.3, 2.3, 1.95); key.target.position.set(0, 0.5, 0); scene.add(key, key.target);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.005; key.shadow.radius = 9;
  Object.assign(key.shadow.camera, { left: -0.75, right: 0.75, top: 0.85, bottom: -0.75, near: .6, far: 6.6 });
  for (const [x, y, z, c, k] of [[2.6, 1.3, -1.3, 0xf0f4ff, 1.15], [-2.4, 1.1, -1.9, 0xf0f4ff, 0.6], [2.1, 0.7, 2.4, 0xffeadb, 0.55]]) {
    const l = new THREE.DirectionalLight(c, k); l.position.set(x, y, z); scene.add(l);
  }
  const hemi = new THREE.HemisphereLight(0xffffff, 0x998877, 0.8); scene.add(hemi);

  const bg = { uHi: { value: new THREE.Color() }, uLo: { value: new THREE.Color() }, uAspect: { value: 1 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: bg, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `uniform vec3 uHi, uLo; uniform float uAspect; varying vec2 vP;
      void main(){ vec2 p = vec2(vP.x * uAspect, vP.y); float d = length((p - vec2(-.12, .12)) * vec2(.62, .8)); vec3 c = mix(uHi, uLo, smoothstep(.0, 1.5, d));
        c *= 1. - .10 * smoothstep(-.35, -1.1, vP.y); gl_FragColor = vec4(c, 1.); }` }));
  quad.frustumCulled = false; quad.renderOrder = -10; scene.add(quad);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.ShadowMaterial({ opacity: 0.3, color: 0x2a211b }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = -5; scene.add(floor);

  const contact = createContact(renderer, scene);
  // 半透明的丝袜必须在线性空间里和皮肤混合，所以先画到浮点缓冲，再统一做色调映射
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: rt.texture }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D t; uniform float uT; varying vec2 vUv;
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // 暗部保持线性，只压高光：肤色不发灰
      vec3 tone(vec3 x){ const float a = .22; vec3 y = max(x, 0.); return mix(y, a + (1. - a) * (1. - exp(-(y - a) / (1. - a))), step(a, y)); }
      void main(){ vec3 c = tone(texture2D(t, vUv).rgb); vec2 q = vUv - .5; c *= 1. - .22 * dot(q, q);
        c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
        c += (h(gl_FragCoord.xy + uT) - .5) * .012; gl_FragColor = vec4(c, 1.); }` }));
  post.frustumCulled = false;
  const postScene = new THREE.Scene(), postCam = new THREE.Camera(); postScene.add(post);

  let ratio = Math.min(devicePixelRatio, 2);
  const resize = () => {
    renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight); rt.setSize(Math.round(innerWidth * ratio), Math.round(innerHeight * ratio));
    camera.aspect = bg.uAspect.value = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 32 : 24; camera.updateProjectionMatrix();
  };
  // 投影范围跟着镜头走：看全身时罩住整个人，看局部时收紧，影子的细节和虚化都合适
  let extent = 0; const aimAt = new THREE.Vector3();
  function frameShadow(target, distance, U) {
    const want = THREE.MathUtils.clamp(distance * Math.tan(camera.fov * Math.PI / 360) * 1.55, .30, 1.12), full = want > 1.05; if (extent && Math.abs(want / extent - 1) < .04 && aimAt.distanceTo(target) < extent * .06) return;
    extent = want; aimAt.copy(target); if (full) aimAt.y = Math.max(aimAt.y, .86); key.target.position.copy(aimAt); key.position.copy(aimAt).add(DIR); key.target.updateMatrixWorld(); Object.assign(key.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent }); key.shadow.camera.updateProjectionMatrix(); U.uShK.value = .75 / extent; key.shadow.normalBias = .005 * extent / .75;
  }
  resize(); addEventListener('resize', resize);
  return {
    renderer, scene, camera, key,
    setBackdrop(i, U) {
      const b = BACKDROPS[i]; bg.uHi.value.setHex(b.hi); bg.uLo.value.setHex(b.lo);
      U.uSky.value.setHex(b.sky); U.uGround.value.setHex(b.ground); U.uAmb.value = b.amb;
      hemi.intensity = b.amb * 1.3; hemi.groundColor.setHex(b.ground); floor.material.opacity = b.sh;
    },
    contact, frameShadow,
    lowerQuality() { if (ratio > 1) { ratio = Math.max(1, ratio * 0.75); resize(); } },
    render(t) {
      contact.render();
      renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null);
      post.material.uniforms.uT.value = (t * 60 | 0) % 97; renderer.render(postScene, postCam);
    },
  };
}

// 接触阴影：从地板下往上看，记录脚底离地多高；贴地处的窄影和周围的宽影分开模糊，抬脚时自然变淡变散
function createContact(renderer, scene) {
  const SIZE = .62, PX = 512, opt = { type: THREE.HalfFloatType, depthBuffer: true }, a = new THREE.WebGLRenderTarget(PX, PX, opt), b = new THREE.WebGLRenderTarget(PX, PX, { ...opt, depthBuffer: false });
  const cam = new THREE.OrthographicCamera(-SIZE / 2, SIZE / 2, SIZE / 2, -SIZE / 2, 0, .4), under = new THREE.Scene(), group = new THREE.Group(); under.add(group);
  cam.up.set(0, 0, 1);
  const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const blur = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, vertexShader: vert,
    fragmentShader: `uniform sampler2D t; uniform vec2 d; varying vec2 vUv;
      void main(){ vec2 s = vec2(0.), w = vec2(0.); for (int i = -12; i <= 12; i++) { float x = float(i) / 12.; vec2 g = exp(-x * x * vec2(3.2)); s.x += texture2D(t, vUv + d * x * .0085).r * g.x; s.y += texture2D(t, vUv + d * x * .062).g * g.y; w += g; }
        gl_FragColor = vec4(s / w, 0., 1.); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: a.texture }, m: { value: new THREE.Matrix4() } },
    vertexShader: 'varying vec4 c; uniform mat4 m; void main(){ vec4 w = modelMatrix * vec4(position, 1.); c = m * w; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D t; varying vec4 c; void main(){ vec2 u = c.xy * .5 + .5, e = smoothstep(vec2(0.), vec2(.08), u) * smoothstep(vec2(1.), vec2(.92), u), k = texture2D(t, u).rg;
      gl_FragColor = vec4(.040, .021, .014, (1. - (1. - .66 * k.r) * (1. - .50 * k.g)) * e.x * e.y); }` });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), mat); plane.rotation.x = -Math.PI / 2; plane.renderOrder = -4; scene.add(plane);
  const casters = [], clear = new THREE.Color(0x000000), keep = new THREE.Color();
  return {
    add(source, material) { const m = new THREE.Mesh(source.geometry, material); m.frustumCulled = false; group.add(m); casters.push([m, source]); },
    centre: new THREE.Vector3(), rotation: 0,
    render() {
      for (const [m, s] of casters) m.visible = s.visible && (!s.parent || s.parent.visible);
      const c = this.centre; group.rotation.y = this.rotation; plane.position.set(c.x, .0003, c.z);
      cam.position.set(c.x, -.02, c.z); cam.lookAt(c.x, 1, c.z); cam.updateMatrixWorld(); mat.uniforms.m.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const alpha = renderer.getClearAlpha(), shadow = renderer.shadowMap.autoUpdate; renderer.getClearColor(keep); renderer.setClearColor(clear, 1); renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(a); renderer.clear(); renderer.render(under, cam);
      blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(1, 0); renderer.setRenderTarget(b); renderer.render(qs, qc);
      blur.uniforms.t.value = b.texture; blur.uniforms.d.value.set(0, 1); renderer.setRenderTarget(a); renderer.render(qs, qc);
      renderer.setClearColor(keep, alpha); renderer.shadowMap.autoUpdate = shadow;
    },
  };
}
