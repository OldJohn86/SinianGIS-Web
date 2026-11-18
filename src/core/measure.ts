import type { ESObjectsManager } from 'earthsdk3';

/**
 * 距离测量。
 *
 * 复用 EarthSDK3 的 ESDistanceMeasurement（继承 ESGeoLineString）：
 *   - points: [经度, 纬度, 高度][]  （单位：度 / 米）
 *   - 它自带 distance 属性（内部按大圆/Haversine 计算）
 *
 * 交互对齐 SinianGIS：左键布点、右键清空。
 */

type LonLatAlt = [number, number, number];

interface MeasureObject {
  points?: LonLatAlt[];
  distance?: number;
  destroy?: () => void;
}

export class MeasureController {
  private objm: ESObjectsManager;
  private enabled = false;
  private current: MeasureObject | null = null;
  private points: LonLatAlt[] = [];
  private handler: ((e: MouseEvent) => void) | null = null;
  private container: HTMLElement | null = null;

  /** 距离变化时回调，用于更新工具栏文字 */
  onChange: ((summary: string) => void) | null = null;

  constructor(objm: ESObjectsManager) {
    this.objm = objm;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.clear();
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
  }

  /** 用 Cesium 的 scene.pickPosition 取世界坐标，再转经纬度 */
  private pick(e: MouseEvent): LonLatAlt | null {
    const viewer = (this.objm as unknown as {
      activeViewer?: { viewer?: any };
    }).activeViewer?.viewer;
    const Cesium = (window as unknown as { Cesium?: any }).Cesium;
    if (!viewer || !Cesium) return null;

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const cartesian = viewer.scene?.pickPosition
      ? viewer.scene.pickPosition(new Cesium.Cartesian2(x, y))
      : undefined;
    const pos = cartesian
      ?? viewer.camera?.pickEllipsoid?.(new Cesium.Cartesian2(x, y), viewer.scene.globe.ellipsoid);
    if (!pos) return null;

    const carto = Cesium.Cartographic.fromCartesian(pos);
    return [
      Cesium.Math.toDegrees(carto.longitude),
      Cesium.Math.toDegrees(carto.latitude),
      carto.height,
    ];
  }

  private render(): void {
    if (this.points.length < 2) return;
    if (!this.current) {
      this.current = this.createObject();
    }
    if (this.current) {
      this.current.points = [...this.points];
    }
    this.onChange?.(this.summary());
  }

  private createObject(): MeasureObject | null {
    try {
      const item = this.objm.sceneTree.createSceneObjectTreeItemFromJson({
        type: 'ESDistanceMeasurement',
        name: '距离测量',
        points: [...this.points],
        strokeStyle: {
          width: 2,
          widthType: 'screen',
          color: [1, 0, 0, 1], // 红色，对齐 SinianGIS
          ground: false,
        },
      });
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
    const R = 6371008.8;
    const rad = Math.PI / 180;
    let total = 0;
    for (let i = 1; i < this.points.length; i++) {
      const [lon1, lat1] = this.points[i - 1];
      const [lon2, lat2] = this.points[i];
      const dLat = (lat2 - lat1) * rad;
      const dLon = (lon2 - lon1) * rad;
      const a = Math.sin(dLat / 2) ** 2
        + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
      total += 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    }
    return total;
  }

  /** 当前累计距离（米），供调试/测试读取 */
  get distance(): number {
    return this.points.length < 2 ? 0 : this.distanceMeters();
  }

  summary(): string {
    if (this.points.length < 2) return '';
    const d = this.distanceMeters();
    if (!isFinite(d)) return '';
    return d >= 1000 ? `距离 ${(d / 1000).toFixed(3)} km` : `距离 ${d.toFixed(1)} m`;
  }

  clear(): void {
    this.points = [];
    try {
      this.current?.destroy?.();
    } catch {
      /* ignore */
    }
    this.current = null;
    this.onChange?.('');
  }

  dispose(): void {
    this.detach();
    this.clear();
  }
}
