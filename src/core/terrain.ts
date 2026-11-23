/** 地形 provider 判断（纯函数，便于单测） */

/** provider 是否是椭球（等价于没有真实地形） */
export function isEllipsoidTerrain(provider: unknown, EllipsoidCtor: unknown): boolean {
  if (!provider || typeof EllipsoidCtor !== 'function') return false;
  try {
    return provider instanceof (EllipsoidCtor as new (...args: never[]) => object);
  } catch {
    return false;
  }
}

/**
 * 是否可用于贴地测量。
 *
 * EarthSDK 用 Cesium 的 sampleTerrainMostDetailed，要求 provider
 * 提供 tile availability。ArcGIS 高程服务（仅视觉地形）没有该能力，
 * 这里必须排除，否则会抛 DeveloperError。
 */
export function hasUsableTerrain(provider: unknown, EllipsoidCtor: unknown): boolean {
  if (!provider || isEllipsoidTerrain(provider, EllipsoidCtor)) return false;
  return !!(provider as { availability?: unknown }).availability;
}
