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
  /** 标注字段（GeoJSON properties 里的属性名）；空表示不标注 */
  labelField?: string;
  /** 标注字号 */
  labelSize?: number;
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

/** 影像/栅格图层的样式 */
export interface ImageryStyle {
  /** 0..1 */
  opacity: number;
}

/** WebStyles 里的一条样式：矢量或影像 */
export type LayerStyle = VectorStyle | ImageryStyle;

/** 图层路径 -> 样式 */
export type ProjectStyles = Record<string, LayerStyle>;

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && isFinite(v);

/** 校验并纠正一个样式；非法输入返回 null */
export function sanitizeStyle(input: unknown): VectorStyle | null {
  if (!input || typeof input !== 'object') return null;
  const s = input as Partial<VectorStyle>;
  const strokeHex = typeof s.strokeHex === 'string' && HEX_RE.test(s.strokeHex)
    ? s.strokeHex.toLowerCase() : null;
  const fillHex = typeof s.fillHex === 'string' && HEX_RE.test(s.fillHex)
    ? s.fillHex.toLowerCase() : null;
  if (!strokeHex || !fillHex || !isFiniteNumber(s.strokeWidth) || !isFiniteNumber(s.alpha)) {
    return null;
  }
  const style: VectorStyle = {
    strokeHex,
    fillHex,
    strokeWidth: Math.min(20, Math.max(0.5, s.strokeWidth)),
    alpha: clamp01(s.alpha),
  };
  if (typeof s.labelField === 'string' && s.labelField.length > 0 && s.labelField.length <= 64) {
    style.labelField = s.labelField;
  }
  if (isFiniteNumber(s.labelSize)) {
    style.labelSize = Math.min(32, Math.max(8, s.labelSize));
  }
  return style;
}

/** 校验影像透明度样式 */
export function sanitizeImageryStyle(input: unknown): ImageryStyle | null {
  if (!input || typeof input !== 'object') return null;
  const opacity = (input as { opacity?: unknown }).opacity;
  if (!isFiniteNumber(opacity)) return null;
  return { opacity: clamp01(opacity) };
}

/**
 * 校验 WebStyles 中的任意条目。
 *
 * 通过字段形状区分旧版本写入的矢量样式与影像透明度样式，
 * 不需要额外版本标记。
 */
export function sanitizeLayerStyle(input: unknown): LayerStyle | null {
  if (!input || typeof input !== 'object') return null;
  if ('strokeHex' in input) return sanitizeStyle(input);
  if ('opacity' in input) return sanitizeImageryStyle(input);
  return null;
}

/**
 * 从 GeoJSON 里收集可用的属性字段（用于标注下拉）。
 * 最多扫描 100 个要素、返回 50 个字段，避免超大属性表卡顿。
 */
export function labelFieldsOfGeoJson(input: unknown): string[] {
  if (!input || typeof input !== 'object') return [];
  const root = input as { type?: unknown; features?: unknown };
  let features: unknown[] = [];
  if (root.type === 'FeatureCollection' && Array.isArray(root.features)) {
    features = root.features;
  } else if (root.type === 'Feature') {
    features = [root];
  }

  const keys = new Set<string>();
  for (const feature of features.slice(0, 100)) {
    const props = (feature as { properties?: unknown } | null)?.properties;
    if (!props || typeof props !== 'object' || Array.isArray(props)) continue;
    for (const key of Object.keys(props)) {
      if (key) keys.add(key);
      if (keys.size >= 50) break;
    }
    if (keys.size >= 50) break;
  }
  return [...keys].sort();
}

/**
 * 从 .sj 原始 JSON 读取样式。
 *
 * 这是 Web 端扩展字段 `WebStyles`（图层路径 -> 样式），
 * 桌面版 SinianGIS 不读取它，导出后仍可正常打开。
 */
export function parseProjectStyles(raw: unknown): ProjectStyles {
  const out: ProjectStyles = {};
  if (!raw || typeof raw !== 'object') return out;
  const container = (raw as { WebStyles?: unknown }).WebStyles;
  if (!container || typeof container !== 'object') return out;
  for (const [path, value] of Object.entries(container as Record<string, unknown>)) {
    const style = sanitizeLayerStyle(value);
    if (style) out[path] = style;
  }
  return out;
}

/** 把样式写回 .sj 原始 JSON；空样式时删除该字段 */
export function writeProjectStyles(raw: unknown, styles: ProjectStyles): void {
  if (!raw || typeof raw !== 'object') return;
  const r = raw as Record<string, unknown>;
  if (Object.keys(styles).length === 0) {
    delete r.WebStyles;
  } else {
    r.WebStyles = styles;
  }
}
