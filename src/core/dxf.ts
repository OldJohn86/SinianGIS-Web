/**
 * DXF 本地矢量解析。
 *
 * DXF 没有地理参考，这里把 CAD 坐标直接当作经纬度使用（与桌面端读取
 * 无 SRS 的矢量数据一致）。如果坐标明显不是经纬度（|x|>180 或 |y|>90），
 * 直接报错，避免把工程坐标渲染到几内亚湾。
 *
 * 支持：POINT / LINE / LWPOLYLINE / POLYLINE / CIRCLE / ARC / ELLIPSE /
 * SPLINE / 3DFACE / SOLID。TEXT、DIMENSION、INSERT（块引用）暂不展开。
 */

type Vec = { x: number; y: number; z?: number };
type Entity = {
  type?: string;
  layer?: string;
  handle?: number;
  vertices?: Vec[];
  position?: Vec;
  center?: Vec;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  majorAxisEndPoint?: Vec;
  axisRatio?: number;
  controlPoints?: Vec[];
  fitPoints?: Vec[];
  shape?: boolean;
};

function pt(v: Vec | undefined): [number, number] | null {
  if (!v || !isFinite(v.x) || !isFinite(v.y)) return null;
  return [v.x, v.y];
}

function pointsOf(vertices: Vec[] | undefined): [number, number][] {
  return (vertices ?? []).map(pt).filter((p): p is [number, number] => !!p);
}

function lineString(points: [number, number][], closed: boolean): GeoJSONGeometry | null {
  const coords = [...points];
  if (coords.length < 2) return null;
  if (closed) {
    const first = coords[0];
    const last = coords[coords.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) coords.push([...first]);
  }
  return { type: 'LineString', coordinates: coords };
}

function ringFromCircle(center: Vec, radius: number, start: number, end: number): GeoJSONGeometry | null {
  if (!isFinite(radius) || radius <= 0) return null;
  const span = end > start ? end - start : end + Math.PI * 2 - start;
  const steps = Math.max(8, Math.ceil((Math.abs(span) / (Math.PI * 2)) * 64));
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = start + (span * i) / steps;
    coords.push([center.x + radius * Math.cos(a), center.y + radius * Math.sin(a)]);
  }
  return { type: 'LineString', coordinates: coords };
}

function ringFromEllipse(entity: Entity): GeoJSONGeometry | null {
  const center = entity.center;
  const major = entity.majorAxisEndPoint;
  if (!center || !major) return null;
  const majorLen = Math.hypot(major.x, major.y);
  if (majorLen === 0) return null;
  const minorLen = majorLen * (isFinite(entity.axisRatio ?? NaN) ? entity.axisRatio! : 1);
  const ux = major.x / majorLen;
  const uy = major.y / majorLen;
  const start = entity.startAngle ?? 0;
  const end = entity.endAngle ?? Math.PI * 2;
  const span = end > start ? end - start : end + Math.PI * 2 - start;
  const steps = Math.max(8, Math.ceil((Math.abs(span) / (Math.PI * 2)) * 64));
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = start + (span * i) / steps;
    const mx = ux * majorLen * Math.cos(a);
    const my = uy * majorLen * Math.cos(a);
    const nx = -uy * minorLen * Math.sin(a);
    const ny = ux * minorLen * Math.sin(a);
    coords.push([center.x + mx + nx, center.y + my + ny]);
  }
  return { type: 'LineString', coordinates: coords };
}

type GeoJSONGeometry =
  | { type: 'Point'; coordinates: [number, number] }
  | { type: 'LineString'; coordinates: [number, number][] }
  | { type: 'Polygon'; coordinates: [number, number][][] };

/** 把一个 DXF 实体转成 GeoJSON geometry；不支持的返回 null */
function entityToGeometry(entity: Entity): GeoJSONGeometry | null {
  switch (entity.type) {
    case 'POINT': {
      const p = pt(entity.position);
      return p ? { type: 'Point', coordinates: p } : null;
    }
    case 'LINE': {
      return lineString(pointsOf(entity.vertices), false);
    }
    case 'LWPOLYLINE':
    case 'POLYLINE': {
      const points = pointsOf(entity.vertices);
      if (entity.shape && points.length >= 3) {
        const coords = [...points];
        coords.push([...coords[0]]);
        return { type: 'Polygon', coordinates: [coords] };
      }
      return lineString(points, !!entity.shape);
    }
    case 'CIRCLE':
      return entity.center
        ? ringFromCircle(entity.center, entity.radius ?? 0, 0, Math.PI * 2)
        : null;
    case 'ARC':
      return entity.center
        ? ringFromCircle(entity.center, entity.radius ?? 0, entity.startAngle ?? 0, entity.endAngle ?? 0)
        : null;
    case 'ELLIPSE':
      return ringFromEllipse(entity);
    case 'SPLINE': {
      const points = pointsOf(
        (entity.fitPoints && entity.fitPoints.length >= 2) ? entity.fitPoints : entity.controlPoints,
      );
      return lineString(points, false);
    }
    case '3DFACE':
    case 'SOLID': {
      const points = pointsOf(entity.vertices);
      if (points.length < 3) return null;
      const coords = [...points];
      coords.push([...coords[0]]);
      return { type: 'Polygon', coordinates: [coords] };
    }
    default:
      return null;
  }
}

function collectCoords(value: unknown, out: [number, number][]): void {
  if (!Array.isArray(value)) return;
  if (typeof value[0] === 'number' && typeof value[1] === 'number') {
    out.push([value[0], value[1]]);
    return;
  }
  for (const item of value) collectCoords(item, out);
}

export async function loadDxf(file: File): Promise<{
  type: 'FeatureCollection';
  features: unknown[];
}> {
  const mod = await import('dxf-parser');
  const Parser = (mod as { DxfParser?: any; default?: any }).DxfParser
    ?? (mod as { default?: any }).default;
  if (!Parser) throw new Error('DXF 解析器加载失败');

  const text = await file.text();
  let dxf: { entities?: Entity[] } | null = null;
  try {
    dxf = new Parser().parseSync(text) as { entities?: Entity[] } | null;
  } catch (e) {
    throw new Error(`DXF 解析失败：${(e as Error).message}`);
  }
  if (!dxf?.entities?.length) throw new Error('DXF 中没有实体');

  const features: unknown[] = [];
  for (const entity of dxf.entities) {
    const geometry = entityToGeometry(entity);
    if (!geometry) continue;
    features.push({
      type: 'Feature',
      properties: { type: entity.type, layer: entity.layer, handle: entity.handle },
      geometry,
    });
  }
  if (features.length === 0) {
    throw new Error('DXF 中没有可显示的几何实体（TEXT/DIMENSION/INSERT 暂不支持）');
  }

  // 坐标必须是经纬度；工程坐标系直接渲染会跑到错误位置
  const all: [number, number][] = [];
  for (const feature of features) {
    const geometry = (feature as { geometry?: { coordinates?: unknown } }).geometry;
    collectCoords(geometry?.coordinates, all);
  }
  const invalid = all.find(([x, y]) => Math.abs(x) > 180 || Math.abs(y) > 90);
  if (invalid) {
    throw new Error(
      `DXF 坐标超出经纬度范围（${invalid[0].toFixed(1)}, ${invalid[1].toFixed(1)}），` +
        '请先在 CAD 中转换为 WGS84 经纬度',
    );
  }

  return { type: 'FeatureCollection', features };
}
