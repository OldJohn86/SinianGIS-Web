/** 光标/相机相关的轻量几何工具 */

export interface CursorInfo {
  /** 经度（度） */
  lon: number;
  /** 纬度（度） */
  lat: number;
  /** 高程（米） */
  height: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */

export type GeoBBox = [west: number, south: number, east: number, north: number];

/**
 * 给包围盒留出最小跨度，避免单点/零面积要素让相机无限放大。
 * 默认 0.02° ≈ 2 km，并保证不越过 ±180/±89.9。
 */
export function expandBBox(bbox: GeoBBox, minSpanDeg = 0.02): GeoBBox {
  let [west, south, east, north] = bbox;
  const spanLon = east - west;
  const spanLat = north - south;
  if (spanLon < minSpanDeg) {
    const mid = (west + east) / 2;
    west = mid - minSpanDeg / 2;
    east = mid + minSpanDeg / 2;
  }
  if (spanLat < minSpanDeg) {
    const mid = (south + north) / 2;
    south = mid - minSpanDeg / 2;
    north = mid + minSpanDeg / 2;
  }
  return [
    Math.max(-180, west),
    Math.max(-89.9, south),
    Math.min(180, east),
    Math.min(89.9, north),
  ];
}

/** 合并多个经纬度包围盒；没有有效输入时返回 null */
export function unionBBox(boxes: GeoBBox[]): GeoBBox | null {
  if (boxes.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [w, s, e, n] of boxes) {
    if (![w, s, e, n].every((v) => isFinite(v))) continue;
    west = Math.min(west, w);
    south = Math.min(south, s);
    east = Math.max(east, e);
    north = Math.max(north, n);
  }
  if (!isFinite(west) || !isFinite(south) || !isFinite(east) || !isFinite(north)) {
    return null;
  }
  return [west, south, east, north];
}

/** 递归收集坐标对（GeoJSON 的 coordinates 可以是任意层级） */
function collectLonLat(coords: unknown, out: number[][]): void {
  if (!Array.isArray(coords) || coords.length === 0) return;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    const lon = coords[0] as number;
    const lat = coords[1] as number;
    if (isFinite(lon) && isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
      out.push([lon, lat]);
    }
    return;
  }
  for (const c of coords) collectLonLat(c, out);
}

function collectGeometry(geometry: any, out: number[][]): void {
  if (!geometry || typeof geometry !== 'object') return;
  if (Array.isArray(geometry.geometries)) {
    for (const g of geometry.geometries) collectGeometry(g, out);
    return;
  }
  collectLonLat(geometry.coordinates, out);
}

/**
 * 计算 GeoJSON 的经纬度包围盒 [west, south, east, north]。
 *
 * 不处理跨 180° 经线的要素（会得到一个跨越全球的盒子），
 * 目前只用于"双击定位"这种粗略导航。
 */
export function bboxOfGeoJson(input: unknown): GeoBBox | null {
  if (!input || typeof input !== 'object') return null;
  const root = input as any;
  const points: number[][] = [];

  if (root.type === 'FeatureCollection' && Array.isArray(root.features)) {
    for (const f of root.features) collectGeometry(f?.geometry, points);
  } else if (root.type === 'Feature') {
    collectGeometry(root.geometry, points);
  } else {
    collectGeometry(root, points);
  }

  if (points.length === 0) return null;
  let west = Infinity; let south = Infinity;
  let east = -Infinity; let north = -Infinity;
  for (const [lon, lat] of points) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}
/**
 * 屏幕坐标 -> 地球表面经纬度。
 *
 * 优先用 camera.pickEllipsoid（稳定、无深度噪声，适合状态栏读数），
 * 球面未命中时再尝试 scene.pickPosition（可以拾取到模型/倾斜摄影）。
 * 指针在天空/地球外时返回 null。
 */
export function pickCursor(
  viewer: any,
  Cesium: any,
  x: number,
  y: number,
): CursorInfo | null {
  if (!viewer || !Cesium || !viewer.scene || !viewer.camera) return null;
  const screen = new Cesium.Cartesian2(x, y);

  let cartesian: unknown;
  try {
    cartesian = viewer.camera.pickEllipsoid?.(screen, viewer.scene.globe?.ellipsoid);
  } catch {
    cartesian = undefined;
  }
  if (!cartesian) {
    try {
      cartesian = viewer.scene.pickPosition?.(screen);
    } catch {
      cartesian = undefined;
    }
  }
  if (!cartesian) return null;

  try {
    const carto = Cesium.Cartographic.fromCartesian(cartesian);
    if (!carto) return null;
    const lon = Cesium.Math.toDegrees(carto.longitude);
    const lat = Cesium.Math.toDegrees(carto.latitude);
    if (!isFinite(lon) || !isFinite(lat) || Math.abs(lat) > 90) return null;
    return { lon, lat, height: isFinite(carto.height) ? carto.height : 0 };
  } catch {
    return null;
  }
}
