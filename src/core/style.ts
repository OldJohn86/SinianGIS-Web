/** 矢量图层样式工具（纯函数，便于单测） */

export interface VectorStyle {
  /** 线颜色，#rrggbb */
  strokeHex: string;
  /** 线宽（像素） */
  strokeWidth: number;
  /** 填充颜色，#rrggbb */
  fillHex: string;
  /** 整体透明度 0..1 */
  alpha: number;
}

export const DEFAULT_VECTOR_STYLE: VectorStyle = {
  strokeHex: '#ff3b30',
  strokeWidth: 2,
  fillHex: '#ff3b30',
  alpha: 1,
};

export function clamp01(v: number): number {
  if (!isFinite(v)) return 1;
  return Math.min(1, Math.max(0, v));
}

/** #rgb / #rrggbb -> [r, g, b]（0..1）；非法输入回退红色 */
export function hexToRgb(hex: string): [number, number, number] {
  let h = (hex ?? '').trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [1, 0, 0];
  const n = parseInt(h, 16);
  return [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255];
}

/** [r, g, b]（0..1）-> #rrggbb */
export function rgbToHex(rgb: [number, number, number]): string {
  const to255 = (v: number) => Math.max(0, Math.min(255, Math.round(clamp01(v) * 255)));
  return `#${[to255(rgb[0]), to255(rgb[1]), to255(rgb[2])]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** 生成 EarthSDK 需要的 [r, g, b, a] 颜色数组 */
export function makeColor(hex: string, alpha: number): [number, number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return [r, g, b, clamp01(alpha)];
}

/** 填充色比线色更透明，避免遮住底图 */
export function fillAlpha(alpha: number): number {
  return clamp01(alpha) * 0.35;
}
