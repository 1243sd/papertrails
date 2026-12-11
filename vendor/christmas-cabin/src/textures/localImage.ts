/**
 * 壁纸目录内本地图片的唯一加载入口（照片、油画、地毯等写实贴图都走这里）。
 *
 * - 用原生 <img> + 相对路径加载：file:// 下不触发 fetch / XHR，也不把大图 base64 塞进 JS
 * - Wallpaper Engine 允许读取壁纸目录内的文件；普通浏览器直接双击 index.html 打开时，
 *   本地图片被当作跨域资源，画进 canvas / 上传 WebGL 会抛 SecurityError。
 *   这里先用 1×1 画布试读一次，读不了就返回 null，调用方继续用程序化占位贴图。
 */
import * as THREE from 'three';
import { getMaxAnisotropy } from './procedural';

export function loadLocalImage(src: string, label: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 1;
        const x = c.getContext('2d')!;
        x.drawImage(img, 0, 0, 1, 1);
        x.getImageData(0, 0, 1, 1);
        resolve(img);
      } catch {
        console.info(`[${label}] ${src} 在当前环境下不能用作贴图（file:// 跨域限制），显示程序生成的占位；导入 Wallpaper Engine 或用 npm run preview 预览即可正常显示`);
        resolve(null);
      }
    };
    img.onerror = () => {
      console.info(`[${label}] 找不到 ${src}，显示程序生成的占位`);
      resolve(null);
    };
    img.src = src;
  });
}

/** 图片 → 贴图（sRGB、mipmap、各向异性过滤；不重复平铺） */
export function imageTexture(img: HTMLImageElement): THREE.Texture {
  const t = new THREE.Texture(img);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = getMaxAnisotropy();
  t.needsUpdate = true;
  return t;
}

/**
 * 加载成功后把材质的 map 换成真实贴图（启动时先显示程序化贴图，不阻塞首帧）。
 * 程序化占位贴图只属于这一处，换掉后释放显存。
 */
export function swapInLocalTexture(
  material: THREE.MeshStandardMaterial,
  src: string,
  label: string,
  configure?: (tex: THREE.Texture) => void,
): void {
  void loadLocalImage(src, label).then((img) => {
    if (!img) return;
    const tex = imageTexture(img);
    configure?.(tex);
    const old = material.map;
    material.map = tex;
    // configure 里可能新增 bumpMap 等贴图：让 three 按新的材质属性重新选择着色器分支
    material.needsUpdate = true;
    old?.dispose();
  });
}
