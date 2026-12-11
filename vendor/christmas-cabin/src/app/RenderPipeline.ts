/**
 * 渲染管线：WebGLRenderer + 后处理
 *   RenderPass(MSAA, HalfFloat) → 透窗体积光（白天，1/4 分辨率，见 SunShafts.ts）→ UnrealBloom（内部从 1/2 分辨率开始逐级降采样）
 *   → Final（ACES 色调映射 + 暗角 + 左侧图标区压暗 + 抗色带抖动，一次完成）
 * 画质档位只在这里定义（唯一来源）：DPR 上限、总像素预算、MSAA 采样数。
 * 「自动」档 = 从高开始，长时间跑不到目标帧率就逐级降一档（只降不升，不会来回跳），见 AutoQuality。
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { day, onDaylight } from './daylight';
import { SunShaftsPass } from './SunShafts';
import type { RenderTier } from './settings';

/**
 * maxPixels：渲染缓冲的总像素上限。4K 屏（尤其是 150% 缩放时 DPR 1.5）、5120×1440 带鱼屏如果按原生分辨率画，
 * 像素数是 1080p 的 4 倍，显卡负载跟着翻倍；超过预算就按比例降渲染分辨率（最后由浏览器拉伸到全屏，壁纸里看不出差别）
 */
export const QUALITY_PRESETS: Record<RenderTier, { dprCap: number; maxPixels: number; samples: number; bloom: number }> = {
  high: { dprCap: 1.5, maxPixels: 3840 * 1600, samples: 4, bloom: 1 },
  medium: { dprCap: 1.0, maxPixels: 1920 * 1080, samples: 2, bloom: 1 },
  low: { dprCap: 0.75, maxPixels: 1600 * 900, samples: 0, bloom: 0.9 },
};

/** 体积光的整体强度（乘 daylight.beams） */
const SHAFT_GAIN = 1.2;

const FinalShader = {
  name: 'FinalGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    // 透窗体积光：贴图 + 颜色 × 强度（夜里 0）
    tShafts: { value: null as THREE.Texture | null },
    uShaft: { value: new THREE.Color(0, 0, 0) },
    uIconShade: { value: 0.55 },
    /** 左侧图标区宽度（占屏幕宽度的比例）：桌面图标列是固定像素宽，按屏幕比例换算（16:9 = 0.26） */
    uIconZone: { value: 0.26 },
    uVignette: { value: 0.6 },
    // 白天的胶片调色（夜里 1 / 1 / 0 = 原样）
    uSat: { value: 1 },
    uContrast: { value: 1 },
    uSplit: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tShafts;
    uniform vec3 uShaft;
    uniform float uIconShade;
    uniform float uIconZone;
    uniform float uVignette;
    uniform float uSat;
    uniform float uContrast;
    uniform float uSplit;
    varying vec2 vUv;
    float ditherHash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb + texture2D(tShafts, vUv).rgb * uShaft;
      // 轻微暖调：中间调偏琥珀，暗部略带一点冷，像老电影
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.96, 0.98, 1.04), vec3(1.05, 1.0, 0.93), smoothstep(0.0, 0.25, l));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // 胶片调色：降饱和、柔化对比、暗部偏冷 / 高光偏暖（白天才生效）
      {
        vec3 g = gl_FragColor.rgb;
        float lg = dot(g, vec3(0.2126, 0.7152, 0.0722));
        g = mix(vec3(lg), g, uSat);
        g = (g - 0.5) * uContrast + 0.5;
        vec3 tone = mix(vec3(0.95, 0.985, 1.05), vec3(1.045, 1.0, 0.93), smoothstep(0.12, 0.75, lg));
        gl_FragColor.rgb = max(g * mix(vec3(1.0), tone, uSplit), 0.0);
      }
      vec2 p = vUv - 0.5;
      // 注意 smoothstep 的两个边界必须 a < b（反过来写在 GLSL 规范里是未定义行为，个别显卡会算错）
      // 暗角只压四个角：纵向权重 0.8（原来 1.3 时画面顶边正中也被压暗约 36%，顶上一整条天生就是黑的、显得空）
      float v = 1.0 - smoothstep(0.28, 0.92, length(p * vec2(1.0, 0.8)));
      float vig = mix(1.0, v, uVignette);
      // 左侧桌面图标区：额外压暗，白色图标文字更清晰
      float left = 1.0 - uIconShade * 0.8 * (1.0 - smoothstep(0.0, uIconZone, vUv.x));
      gl_FragColor.rgb *= vig * left;
      gl_FragColor.rgb += (ditherHash(gl_FragCoord.xy) - 0.5) / 255.0;
    }`,
};

export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly final: ShaderPass;
  readonly shafts: SunShaftsPass;
  private quality: RenderTier = 'high';
  /** 画质档位决定的泛光强度（再乘以一天的光里的泛光倍数） */
  private bloomBase = 0.55;
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      stencil: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // 阴影只在启动时烘焙一次；之后任何时候都不重画
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    r.info.autoReset = false;

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.shafts = new SunShaftsPass(camera);
    this.composer.addPass(this.shafts);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.42, 1.0);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
    this.final.uniforms.tShafts.value = this.shafts.texture;
    // 一天的光：白天曝光更高、泛光更弱（夜里 = 曝光 1、泛光原样）
    onDaylight((d) => {
      this.renderer.toneMappingExposure = d.exposure;
      this.final.uniforms.uVignette.value = d.vignette;
      this.final.uniforms.uSat.value = d.sat;
      this.final.uniforms.uContrast.value = d.contrast;
      this.final.uniforms.uSplit.value = d.split;
      // 体积光：太阳够亮、这时段有光束才画
      const shaft = SHAFT_GAIN * d.beams * Math.min(1, d.sunLight / 3);
      this.shafts.strength = shaft;
      this.shafts.sunDir.copy(d.sunDir);
      (this.final.uniforms.uShaft.value as THREE.Color).copy(d.sunLightColor).multiplyScalar(this.shafts.active ? shaft : 0);
      this.bloom.strength = this.bloomBase * d.bloom;
      // 泛光阈值随天光抬高：夜里只有灯和火超过 1，白天被照亮的白色物件（灯罩、拐杖糖、白礼盒）也会超过，不能让它们发光
      this.bloom.threshold = 1 + 0.22 * d.dayLight;
    });
  }

  get pixelRatio(): number {
    const p = QUALITY_PRESETS[this.quality];
    const budget = Math.sqrt(p.maxPixels / (this.width * this.height));
    return Math.min(window.devicePixelRatio || 1, p.dprCap, budget);
  }

  get tier(): RenderTier {
    return this.quality;
  }

  setQuality(q: RenderTier): void {
    if (q === this.quality && this.width > 1) return;
    this.quality = q;
    const preset = QUALITY_PRESETS[q];
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples !== preset.samples) {
        target.samples = preset.samples;
        target.dispose();
      }
    }
    this.bloomBase = 0.55 * preset.bloom;
    this.bloom.strength = this.bloomBase * day.bloom;
    this.resize(this.width, this.height);
  }

  resize(w: number, h: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const dpr = this.pixelRatio;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    // 左侧图标区：图标列是固定像素宽（约屏幕高度的 0.46），宽屏上占比更小、竖屏上不超过 16:9 时的 26%
    this.final.uniforms.uIconZone.value = Math.min(0.26, (0.4623 * this.height) / this.width);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
  }

  /** 实际绘制缓冲高度（像素），用于点精灵尺寸换算 */
  get bufferHeight(): number {
    return Math.round(this.height * this.pixelRatio);
  }

  render(dt: number): void {
    this.renderer.info.reset();
    this.composer.render(dt);
  }
}
