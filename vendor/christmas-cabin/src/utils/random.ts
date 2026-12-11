/** 可复现的伪随机数：保证每次启动布局一致（书本、松枝、灯珠位置不会“跳”）。 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  private next: () => number;
  constructor(seed: number) {
    this.next = mulberry32(seed);
  }
  float(): number {
    return this.next();
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

/**
 * 可平铺的 2D 值噪声（周期 px, py 为整数格），用于 Canvas 程序化贴图。
 */
export function createNoise2D(seed: number): (x: number, y: number, px?: number, py?: number) => number {
  const rnd = mulberry32(seed);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    vals[i] = rnd();
    perm[i] = i;
  }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  return (x: number, y: number, px = 256, py = 256) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const x0 = ((ix % px) + px) % px;
    const y0 = ((iy % py) + py) % py;
    const x1 = (x0 + 1) % px;
    const y1 = (y0 + 1) % py;
    const a = vals[perm[(x0 & 255) + perm[y0 & 255]]];
    const b = vals[perm[(x1 & 255) + perm[y0 & 255]]];
    const c = vals[perm[(x0 & 255) + perm[y1 & 255]]];
    const d = vals[perm[(x1 & 255) + perm[y1 & 255]]];
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

export function fbm2(
  noise: (x: number, y: number, px?: number, py?: number) => number,
  x: number,
  y: number,
  octaves: number,
  px = 256,
  py = 256,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * fx, y * fx, px * fx, py * fx);
    norm += amp;
    amp *= 0.5;
    fx *= 2;
  }
  return sum / norm;
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
