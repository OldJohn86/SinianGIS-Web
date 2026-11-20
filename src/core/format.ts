/** 状态栏数值格式化（纯函数，便于单测） */

/** 经纬度：6 位小数，约 0.1 米精度 */
export function formatLonLat(lon: number, lat: number): string {
  if (!isFinite(lon) || !isFinite(lat)) return '—';
  return `${lon.toFixed(6)}, ${lat.toFixed(6)}`;
}

/** 高程：>= 1 km 用 km，否则用米 */
export function formatHeight(height: number | null | undefined): string {
  if (height == null || !isFinite(height)) return '—';
  // 浮点误差可能得到 -0.0001，显示成 "-0.0 m" 很不自然
  const h = Math.abs(height) < 0.05 ? 0 : height;
  if (Math.abs(h) >= 1000) return `${(h / 1000).toFixed(2)} km`;
  return `${h.toFixed(1)} m`;
}
