/** 图层树搜索过滤（纯函数，便于单测） */

/** 查询为空时视为匹配；大小写不敏感 */
export function matchesQuery(text: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return text.toLowerCase().includes(q);
}

/** 按名称或路径过滤图层 */
export function filterLayers<T extends { name: string; path: string }>(
  layers: T[],
  query: string,
): T[] {
  const q = query.trim();
  if (!q) return layers;
  return layers.filter((l) => matchesQuery(l.name, q) || matchesQuery(l.path, q));
}

/** 按名称过滤视点 */
export function filterViewPoints<T extends { name: string }>(
  viewPoints: T[],
  query: string,
): T[] {
  const q = query.trim();
  if (!q) return viewPoints;
  return viewPoints.filter((v) => matchesQuery(v.name, q));
}

/** 按名称排序视点：中文按拼音、数字按数值（V2 排在 V10 前） */
export function sortViewPointsByName<T extends { name: string }>(viewPoints: T[]): T[] {
  return [...viewPoints].sort((a, b) =>
    a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true, sensitivity: 'base' }),
  );
}
