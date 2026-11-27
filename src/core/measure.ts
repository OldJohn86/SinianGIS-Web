import type { ESObjectsManager } from 'earthsdk3';
import { pickCursor } from './geo';

/**
 * 测量工具：距离 / 面积。
 *
 * 复用 EarthSDK3 的 ESDistanceMeasurement（线）与 ESAreaMeasurement（面），
 * points 均为 [经度, 纬度, 高度]（度 / 米）。面积用球面三角形累加自行计算，
 * 避免依赖引擎内部的异步 area 属性。
 *
 * 交互对齐 SinianGIS：左键布点、右键清空。
 */

type LonLatAlt = [number, number, number];

interface MeasureObject {
  points?: LonLatAlt[];
  distance?: number;
  strokeStyle?: Record<string, unknown>;
  destroy?: () => void;
}

interface MeasureLabel {
  text?: string;
  position?: LonLatAlt;
  destroy?: () => void;
}

/** 大圆距离逐段累加（米），与 SinianGIS 的距离语义一致 */
export function measureDistance(points: LonLatAlt[]): number {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const [lon1, lat1] = points[i - 1];
    const [lon2, lat2] = points[i];
    const dLat = (lat2 - lat1) * rad;
    const dLon = (lon2 - lon1) * rad;
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
    total += 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  return total;
}

const EARTH_RADIUS = 6371008.8;
const DEG = Math.PI / 180;

/** 两点之间的球面中心角（弧度） */
function centralAngle(a: [number, number], b: [number, number]): number {
  const dLat = (b[1] - a[1]) * DEG;
  const dLon = (b[0] - a[0]) * DEG;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** L'Huilier 公式计算球面三角形面积（平方米） */
function sphericalTriangleArea(
  a: [number, number],
  b: [number, number],
  c: [number, number],
): number {
  const A = centralAngle(b, c);
  const B = centralAngle(a, c);
  const C = centralAngle(a, b);
  const s = (A + B + C) / 2;
  const t = Math.tan(s / 2)
    * Math.tan((s - A) / 2)
    * Math.tan((s - B) / 2)
    * Math.tan((s - C) / 2);
  if (!isFinite(t) || t <= 0) return 0;
  return 4 * Math.atan(Math.sqrt(t)) * EARTH_RADIUS * EARTH_RADIUS;
}

/** 球面多边形面积（平方米）：以首点为扇心做三角剖分 */
export function measureArea(points: LonLatAlt[]): number {
  if (points.length < 3) return 0;
  const vertices = points.map((p) => [p[0], p[1]] as [number, number]);
  let total = 0;
  for (let i = 1; i < vertices.length - 1; i++) {
    total += sphericalTriangleArea(vertices[0], vertices[i], vertices[i + 1]);
  }
  return Math.abs(total);
}

/** 面积单位：auto=m²/km² 自动，m2、km2、亩、公顷 */
export type AreaUnit = 'auto' | 'm2' | 'km2' | 'mu' | 'ha';
/** 距离单位：auto=m/km 自动，米、千米 */
export type DistanceUnit = 'auto' | 'm' | 'km';
export type MeasureUnit = DistanceUnit | AreaUnit;

/** 多边形周长（米）：首尾闭合后按大圆距离累加 */
export function measurePerimeter(points: LonLatAlt[]): number {
  if (points.length < 3) return 0;
  const closed: LonLatAlt[] = [...points, points[0]];
  return measureDistance(closed);
}

/** 距离格式化（不含“距离”前缀） */
export function formatDistance(meters: number, unit: DistanceUnit = 'auto'): string {
  if (!isFinite(meters) || meters < 0) return '';
  switch (unit) {
    case 'm': return `${meters.toFixed(1)} m`;
    case 'km': return `${(meters / 1000).toFixed(3)} km`;
    default:
      return meters >= 1000
        ? `${(meters / 1000).toFixed(3)} km`
        : `${meters.toFixed(1)} m`;
  }
}

/** 面积格式化（含“面积”前缀）；1 亩 = 2000/3 m² */
export function formatArea(m2: number, unit: AreaUnit = 'auto'): string {
  if (!isFinite(m2) || m2 <= 0) return '';
  switch (unit) {
    case 'm2': return `面积 ${m2.toFixed(1)} m²`;
    case 'km2': return `面积 ${(m2 / 1e6).toFixed(3)} km²`;
    case 'mu': return `面积 ${(m2 * 0.0015).toFixed(2)} 亩`;
    case 'ha': return `面积 ${(m2 / 1e4).toFixed(3)} 公顷`;
    default:
      return m2 >= 1e6
        ? `面积 ${(m2 / 1e6).toFixed(3)} km²`
        : `面积 ${m2.toFixed(1)} m²`;
  }
}

export type MeasureMode = 'distance' | 'area';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 导出测量结果为 KML（Google Earth / GIS 通用） */
export function measurementKml(
  points: LonLatAlt[],
  mode: MeasureMode,
  summary?: string,
): string | null {
  const minPoints = mode === 'area' ? 3 : 2;
  if (points.length < minPoints) return null;

  const coord = (p: LonLatAlt) => {
    const height = Math.abs(p[2]) < 0.05 ? 0 : p[2];
    return `${p[0].toFixed(6)},${p[1].toFixed(6)},${height.toFixed(3)}`;
  };

  const geometry = mode === 'area'
    ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${
      [...points, points[0]].map(coord).join(' ')
    }</coordinates></LinearRing></outerBoundaryIs></Polygon>`
    : `<LineString><tessellate>1</tessellate><coordinates>${
      points.map(coord).join(' ')
    }</coordinates></LineString>`;

  const data: string[] = [`<Data name="mode"><value>${mode}</value></Data>`];
  if (summary) {
    data.push(`<Data name="summary"><value>${escapeXml(summary)}</value></Data>`);
  }
  if (mode === 'distance') {
    data.push(
      `<Data name="distanceMeters"><value>${measureDistance(points).toFixed(2)}</value></Data>`,
    );
  } else {
    data.push(
      `<Data name="areaSquareMeters"><value>${measureArea(points).toFixed(2)}</value></Data>`,
    );
    data.push(
      `<Data name="perimeterMeters"><value>${measurePerimeter(points).toFixed(2)}</value></Data>`,
    );
  }

  const name = mode === 'area' ? '面积测量' : '距离测量';
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${name}</name><Placemark><name>${name}</name><ExtendedData>${data.join('')}</ExtendedData>${geometry}</Placemark></Document></kml>`;
}

/** 导出坐标表 CSV（包含每个点与结果元数据） */
export function measurementCsv(
  points: LonLatAlt[],
  mode: MeasureMode,
  summary?: string,
): string | null {
  const minPoints = mode === 'area' ? 3 : 2;
  if (points.length < minPoints) return null;

  const lines = ['序号,经度,纬度,高程(m)'];
  points.forEach((p, i) => {
    const height = Math.abs(p[2]) < 0.05 ? 0 : p[2];
    lines.push(
      `${i + 1},${p[0].toFixed(6)},${p[1].toFixed(6)},${height.toFixed(3)}`,
    );
  });
  lines.push('');
  lines.push('项目,值');
  lines.push(`类型,${mode === 'area' ? '面积' : '距离'}`);
  if (summary) lines.push(`结果,${summary.replace(/,/g, '，')}`);
  if (mode === 'distance') {
    lines.push(`距离(米),${measureDistance(points).toFixed(2)}`);
  } else {
    lines.push(`面积(平方米),${measureArea(points).toFixed(2)}`);
    lines.push(`周长(米),${measurePerimeter(points).toFixed(2)}`);
  }
  return lines.join('\n');
}

/**
 * 把测量结果导出为 GeoJSON。
 *
 * 距离 -> LineString；面积 -> Polygon（自动闭合）。
 * properties 里带距离/面积/周长（米/平方米）与显示文本，便于 GIS 使用。
 */
export function measurementGeoJson(
  points: LonLatAlt[],
  mode: MeasureMode,
  summary?: string,
): Record<string, unknown> | null {
  const minPoints = mode === 'area' ? 3 : 2;
  if (points.length < minPoints) return null;

  const coords = points.map((p) => [p[0], p[1], p[2]]);
  const geometry = mode === 'area'
    ? {
      type: 'Polygon',
      coordinates: [[...coords, coords[0]]],
    }
    : { type: 'LineString', coordinates: coords };

  const properties: Record<string, unknown> = {
    mode,
    pointCount: points.length,
    distanceMeters: mode === 'distance' ? measureDistance(points) : undefined,
    areaSquareMeters: mode === 'area' ? measureArea(points) : undefined,
    perimeterMeters: mode === 'area' ? measurePerimeter(points) : undefined,
  };
  if (summary) properties.summary = summary;
  for (const key of Object.keys(properties)) {
    if (properties[key] === undefined) delete properties[key];
  }

  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties, geometry }],
  };
}

export class MeasureController {
  private objm: ESObjectsManager;
  private enabled = false;
  private current: MeasureObject | null = null;
  /** 球面上的距离标签（跟在最后一个测量点上方） */
  private label: MeasureLabel | null = null;
  private labelItem: unknown = null;
  private points: LonLatAlt[] = [];
  private handler: ((e: MouseEvent) => void) | null = null;
  private container: HTMLElement | null = null;
  /** 测量线是否贴地 */
  private ground = false;
  /** 距离 / 面积 */
  private mode: MeasureMode = 'distance';
  /** 显示单位 */
  private unit: MeasureUnit = 'auto';

  /** 距离变化时回调，用于更新工具栏文字 */
  onChange: ((summary: string) => void) | null = null;
  /** 已布点数变化时回调（含尚未构成结果的前几个点），用于撤销按钮状态 */
  onPointsChange: ((count: number) => void) | null = null;

  constructor(objm: ESObjectsManager) {
    this.objm = objm;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.clear();
    }
  }

  /** 测量线是否贴地 */
  get groundEnabled(): boolean {
    return this.ground;
  }

  /** 调试/测试用：当前测量对象 */
  get currentObject(): MeasureObject | null {
    return this.current;
  }

  /** 当前测量类型 */
  get measureMode(): MeasureMode {
    return this.mode;
  }

  /** 已布点数（含尚未构成结果的点） */
  get pointCount(): number {
    return this.points.length;
  }

  /** 切换距离/面积；会清空当前测量结果并重置单位 */
  setMode(mode: MeasureMode): void {
    if (this.mode === mode) return;
    this.clear();
    this.mode = mode;
    this.unit = 'auto';
  }

  /** 当前显示单位 */
  get measureUnit(): MeasureUnit {
    return this.unit;
  }

  /** 切换显示单位；已有测量结果会立即刷新 */
  setUnit(unit: MeasureUnit): void {
    this.unit = unit;
    this.updateLabel();
    this.onChange?.(this.summary());
  }

  /** 切换贴地；已有测量线立即生效，之后新建的也用该设置 */
  setGround(on: boolean): void {
    this.ground = on;
    const obj = this.current;
    if (!obj) return;
    try {
      obj.strokeStyle = { ...(obj.strokeStyle ?? {}), ground: on };
    } catch (e) {
      console.warn('[measure] 切换贴地失败', e);
    }
  }

  /** 绑定点击拾取。由 App 在视口就绪后调用 */
  attach(container: HTMLElement): void {
    this.detach();
    this.container = container;
    this.handler = (e: MouseEvent) => this.onClick(e);
    container.addEventListener('click', this.handler);
    container.addEventListener('contextmenu', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.clear();
    });
  }

  detach(): void {
    if (this.container && this.handler) {
      this.container.removeEventListener('click', this.handler);
    }
    this.container = null;
    this.handler = null;
  }

  private onClick(e: MouseEvent): void {
    if (!this.enabled) return;
    const hit = this.pick(e);
    if (!hit) return;
    this.points.push(hit);
    this.render();
    this.onPointsChange?.(this.points.length);
  }

  /**
   * 撤销最后一个测量点。
   * 点数降到不足以构成结果时销毁对象/标签，但保留剩余点，继续点击可接着画。
   * @returns 是否还剩下至少一个点
   */
  undo(): boolean {
    if (this.points.length === 0) return false;
    this.points.pop();
    const minPoints = this.mode === 'area' ? 3 : 2;
    if (this.points.length < minPoints) {
      try {
        this.current?.destroy?.();
      } catch {
        /* ignore */
      }
      this.current = null;
      this.destroyLabel();
      this.onChange?.('');
    } else {
      if (this.current) this.current.points = [...this.points];
      this.updateLabel();
      this.onChange?.(this.summary());
    }
    this.onPointsChange?.(this.points.length);
    return this.points.length > 0;
  }

  /** 屏幕坐标 -> 经纬度/高程；与状态栏使用同一套拾取逻辑 */
  private pick(e: MouseEvent): LonLatAlt | null {
    const viewer = (this.objm as unknown as {
      activeViewer?: { viewer?: any };
    }).activeViewer?.viewer;
    const Cesium = (window as unknown as { Cesium?: any }).Cesium;
    if (!viewer || !Cesium) return null;

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const info = pickCursor(
      viewer, Cesium, e.clientX - rect.left, e.clientY - rect.top,
    );
    return info ? [info.lon, info.lat, info.height] : null;
  }

  private render(): void {
    const minPoints = this.mode === 'area' ? 3 : 2;
    if (this.points.length < minPoints) return;
    if (!this.current) {
      this.current = this.createObject();
    }
    if (this.current) {
      this.current.points = [...this.points];
    }
    this.updateLabel();
    this.onChange?.(this.summary());
  }

  /** 在最后一个测量点上方显示距离标签 */
  private updateLabel(): void {
    const text = this.summary();
    const last = this.points[this.points.length - 1];
    if (!text || !last) {
      this.destroyLabel();
      return;
    }
    if (!this.label) {
      try {
        const item = this.objm.sceneTree.createSceneObjectTreeItemFromJson({
          type: 'ESTextLabel',
          id: 'measure-label',
          name: '测量结果',
          text,
          position: last,
          color: [1, 1, 1, 1],
          backgroundColor: [0, 0, 0, 0.75],
          fontSize: 16,
          sizeByContent: true,
          anchor: [0.5, 0],
          padding: [6, 10, 6, 10],
          borderRadius: [4, 4, 4, 4],
          show: true,
        });
        this.labelItem = item;
        this.label = (item as unknown as { sceneObject?: MeasureLabel })?.sceneObject ?? null;
      } catch (e) {
        console.warn('[measure] 创建距离标签失败', e);
        return;
      }
    }
    if (this.label) {
      this.label.text = text;
      this.label.position = last;
    }
  }

  private destroyLabel(): void {
    try {
      if (this.labelItem) {
        this.objm.sceneTree.destroySceneObjectTreeItem(
          this.labelItem as Parameters<
            ESObjectsManager['sceneTree']['destroySceneObjectTreeItem']
          >[0],
        );
      }
    } catch (e) {
      console.warn('[measure] 销毁距离标签失败', e);
    }
    this.labelItem = null;
    this.label = null;
  }

  private createObject(): MeasureObject | null {
    const strokeStyle = {
      width: 2,
      widthType: 'screen',
      color: [1, 0, 0, 1], // 红色，对齐 SinianGIS
      ground: this.ground,
    };
    const json = this.mode === 'area'
      ? {
        type: 'ESAreaMeasurement',
        name: '面积测量',
        points: [...this.points],
        strokeStyle,
        fillStyle: {
          ground: this.ground,
          color: [1, 0, 0, 0.25],
          material: '',
          materialParams: {},
        },
      }
      : {
        type: 'ESDistanceMeasurement',
        name: '距离测量',
        points: [...this.points],
        strokeStyle,
      };

    try {
      const item = this.objm.sceneTree.createSceneObjectTreeItemFromJson(
        json as Parameters<
          ESObjectsManager['sceneTree']['createSceneObjectTreeItemFromJson']
        >[0],
      );
      const obj = (item as unknown as { sceneObject?: MeasureObject })?.sceneObject;
      return obj ?? null;
    } catch (e) {
      console.warn('[measure] 创建测量对象失败', e);
      return null;
    }
  }

  /**
   * 当前累计距离（米）。
   *
   * 自己按大圆距离逐段累加，而不是读 ESDistanceMeasurement.distance：
   * 后者要等 EarthSDK 内部异步刷新，刚布完第二个点时还是 undefined，
   * 会导致工具栏短暂不显示（且不保证何时回调）。
   */
  private distanceMeters(): number {
    return measureDistance(this.points);
  }

  /** 当前累计距离（米），供调试/测试读取 */
  get distance(): number {
    return this.points.length < 2 ? 0 : this.distanceMeters();
  }

  /** 当前面积（平方米），供调试/测试读取 */
  get area(): number {
    return this.points.length < 3 ? 0 : measureArea(this.points);
  }

  /** 是否有可导出的测量结果 */
  get hasResult(): boolean {
    return this.summary() !== '';
  }

  /** 导出为 GeoJSON（距离为 LineString，面积为 Polygon） */
  toGeoJson(): Record<string, unknown> | null {
    return measurementGeoJson(this.points, this.mode, this.summary());
  }

  /** 导出坐标表 CSV */
  toCsv(): string | null {
    return measurementCsv(this.points, this.mode, this.summary());
  }

  /** 导出 KML */
  toKml(): string | null {
    return measurementKml(this.points, this.mode, this.summary());
  }

  summary(): string {
    if (this.mode === 'area') {
      if (this.points.length < 3) return '';
      const areaText = formatArea(measureArea(this.points), this.unit as AreaUnit);
      if (!areaText) return '';
      const perimeter = measurePerimeter(this.points);
      return `${areaText} · 周长 ${formatDistance(perimeter, 'auto')}`;
    }
    if (this.points.length < 2) return '';
    const text = formatDistance(this.distanceMeters(), this.unit as DistanceUnit);
    return text ? `距离 ${text}` : '';
  }

  clear(): void {
    this.points = [];
    this.destroyLabel();
    try {
      this.current?.destroy?.();
    } catch {
      /* ignore */
    }
    this.current = null;
    this.onChange?.('');
    this.onPointsChange?.(0);
  }

  dispose(): void {
    this.detach();
    this.clear();
  }
}
