// Pixel-art look: the scene is drawn into a small render target, then scaled up with hard
// pixels, tone mapped, colour-quantised with a light ordered dither, and given dark outlines
// where the depth jumps (like hand-drawn pixel art edges).
import * as THREE from 'three';

export class PixelPass {
  constructor(renderer, { pixel = 0, lines = 540 } = {}) {
    this.r = renderer; this.fixedPixel = pixel; this.lines = lines;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(4, 4),
    });
    this.rtVm = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType });
    this.mat = new THREE.ShaderMaterial({
      toneMapped: false, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.texture }, tVm: { value: this.rtVm.texture }, tDepth: { value: this.rt.depthTexture },
        res: { value: new THREE.Vector2(4, 4) }, near: { value: 0.05 }, far: { value: 500 },
        levels: { value: 22 }, dither: { value: 0.6 }, outline: { value: 0.45 }, exposure: { value: 1.05 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tColor; uniform sampler2D tVm; uniform sampler2D tDepth; uniform vec2 res;
        uniform float near, far, levels, dither, outline, exposure;
        varying vec2 vUv;
        float lin(float d){ return (near*far) / (far - d*(far-near)); }
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
        float bayer(vec2 p){
          int x = int(mod(p.x,4.0)), y = int(mod(p.y,4.0)), i = x + y*4;
          int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
          return float(m[i]) / 16.0 - 0.5;
        }
        void main(){
          vec2 px = floor(vUv * res) + 0.5;
          vec2 uv = px / res;
          vec3 c = texture2D(tColor, uv).rgb * exposure;
          vec4 vm = texture2D(tVm, uv);
          c = aces(c);
          c = pow(c, vec3(1.0/2.2));                     // to sRGB
          // outlines: darken where this pixel is much nearer than a neighbour
          float d = lin(texture2D(tDepth, uv).r);
          float dn = max(max(lin(texture2D(tDepth, uv + vec2(1.0,0.0)/res).r), lin(texture2D(tDepth, uv - vec2(1.0,0.0)/res).r)),
                         max(lin(texture2D(tDepth, uv + vec2(0.0,1.0)/res).r), lin(texture2D(tDepth, uv - vec2(0.0,1.0)/res).r)));
          float edge = smoothstep(0.08, 0.2, (dn - d) / max(d, 0.5)) * step(d, 120.0);
          c = mix(c, c * vec3(0.32, 0.30, 0.42), edge * outline);
          if (vm.a > 0.5) c = pow(vm.rgb / max(vm.a, 0.001), vec3(1.0/2.2));   // first-person hand on top (already pixel art: no tone mapping)
          // gentle saturation lift + quantise with ordered dither
          float l = dot(c, vec3(0.299,0.587,0.114));
          c = mix(vec3(l), c, 1.12);
          c = floor(c * levels + 0.5 + bayer(px) * dither) / levels;
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.resize();
  }
  // The picture is about `lines` pixels tall whatever the screen size (fewer lines = chunkier pixels).
  resize() {
    const px = this.fixedPixel || Math.max(1, window.innerHeight / this.lines);
    const w = Math.ceil(window.innerWidth / px), h = Math.ceil(window.innerHeight / px);
    this.rt.setSize(w, h); this.rtVm.setSize(w, h);
    this.mat.uniforms.res.value.set(w, h);
  }
  begin(camera) {
    this.mat.uniforms.near.value = camera.near; this.mat.uniforms.far.value = camera.far;
    this.r.setRenderTarget(this.rt); this.r.clear();
  }
  // Switch to the overlay layer (the first-person hand).
  overlay() { this.r.setRenderTarget(this.rtVm); this.r.setClearColor(0x000000, 0); this.r.clear(); this.hasVm = true; }
  end() {
    if (!this.hasVm) { this.r.setRenderTarget(this.rtVm); this.r.setClearColor(0x000000, 0); this.r.clear(); }
    this.hasVm = false;
    this.r.setRenderTarget(null); this.r.clear();
    this.r.render(this.scene, this.cam);
  }
}
