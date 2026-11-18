import type { ESObjectsManager } from 'earthsdk3';
import type { NormalizedProject, ProjectLayer } from '../types/sj';

/**
 * 把 .sj 工程映射成 EarthSDK3 场景对象。
 *
 * 重要限制：SinianGIS 工程里存的是**本机绝对路径**（如 C:/data/a.tif），
 * Web 端通常访问不到。所以这里不直接加载，而是：
 *   - 能通过 HTTP(S) 访问的路径 -> 真正创建图层
 *   - 本地绝对路径 -> 返回"不可达"清单，由 UI 提示用户改成本地文件
 *
 * 这样行为是显式的，不会出现"工程打开了但什么都没有"的困惑。
 */

export interface LoadResult {
  created: string[];
  unreachable: ProjectLayer[];
}

/** 判断路径是否是 Web 端可直接访问的 URL */
export function isWebAccessible(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

/**
 * 图层路径 -> 场景对象 id。
 *
 * 稳定映射（同一路径永远同一 id），图层树切换显隐时用它找回场景对象。
 */
export function sceneObjectIdForLayer(path: string): string {
  return `layer-${hash(path)}`;
}

interface CreatedItem {
  id: string;
  kind: ProjectLayer['kind'];
  path: string;
  /** 保留树项引用，销毁时必须用它（API 只提供 destroySceneObjectTreeItem） */
  treeItem?: unknown;
}

/**
 * 把一个工程加载到给定 objm。返回创建结果。
 * 注意：这里只处理在线 URL；本地文件需要用户在 UI 里重新选择。
 */
export function loadProjectIntoScene(
  objm: ESObjectsManager,
  project: NormalizedProject,
  /** 本地已解析的数据：原始路径 -> GeoJSON 对象 */
  localData?: Map<string, unknown>,
): LoadResult {
  const created: string[] = [];
  const unreachable: ProjectLayer[] = [];
  const items: CreatedItem[] = [];

  for (const layer of project.layers) {
    const local = localData?.get(layer.path);

    if (!isWebAccessible(layer.path) && local === undefined) {
      unreachable.push(layer);
      continue;
    }

    try {
      const json = buildSceneObjectJson(layer, local);
      if (!json) {
        unreachable.push(layer);
        continue;
      }
      const treeItem = objm.sceneTree.createSceneObjectTreeItemFromJson(
        json as Parameters<typeof objm.sceneTree.createSceneObjectTreeItemFromJson>[0],
      );
      created.push(layer.path);
      items.push({ id: json.id as string, kind: layer.kind, path: layer.path, treeItem });
    } catch (e) {
      console.warn(`[sceneBridge] 创建图层失败: ${layer.path}`, e);
      unreachable.push(layer);
    }
  }

  // 工程里没有视点时，把相机飞到第一个成功加载的影像图层范围
  if (project.viewPoints.length === 0 && items.length > 0) {
    flyToFirstLayer(objm, items);
  }

  return { created, unreachable };
}

function buildSceneObjectJson(
  layer: ProjectLayer,
  localData?: unknown,
): Record<string, unknown> | null {
  const id = sceneObjectIdForLayer(layer.path);
  const base = { id, name: layer.name, show: true };

  // 本地 GeoJSON：直接把解析后的对象传给 ESGeoJson（它的 url 支持对象形式），
  // 避免依赖 blob URL 或本地 HTTP 服务。
  if (localData !== undefined && layer.kind === 'vector') {
    return { ...base, type: 'ESGeoJson', url: localData };
  }

  // 本地 GeoTIFF：已解析为 { url(blob), rectangleRadians }，用单张影像图层显示
  if (localData !== undefined && (layer.kind === 'image' || layer.kind === 'terrain')) {
    const gt = localData as { url: string; rectangleRadians: [number, number, number, number] };
    if (layer.kind === 'terrain') {
      // 高程图层需要瓦片结构，单张 GeoTIFF 只能作为影像叠加显示
      return {
        ...base,
        name: `${layer.name}（高程仅作影像显示）`,
        type: 'ESImageryLayer',
        options: {
          imageryProvider: {
            type: 'SingleTileImageryProvider',
            url: gt.url,
            rectangle: gt.rectangleRadians,
          },
        },
      };
    }
    return {
      ...base,
      type: 'ESImageryLayer',
      options: {
        imageryProvider: {
          type: 'SingleTileImageryProvider',
          url: gt.url,
          rectangle: gt.rectangleRadians,
        },
      },
    };
  }

  switch (layer.kind) {
    case 'image':
      return {
        ...base,
        type: 'ESImageryLayer',
        url: layer.path,
        rectangle: [-180, -90, 180, 90],
      };
    case 'terrain':
      return {
        ...base,
        type: 'ESTerrainLayer',
        url: layer.path,
      };
    case 'vector':
      return {
        ...base,
        type: 'ESGeoJson',
        url: layer.path,
      };
    case 'oblique':
      // 倾斜摄影是目录（3D Tiles 或 osgb 集合），Web 端需要服务化后才能用
      return {
        ...base,
        type: 'ES3DTileset',
        url: layer.path,
      };
    default:
      return null;
  }
}

function flyToFirstLayer(objm: ESObjectsManager, items: CreatedItem[]): void {
  const first = items.find((i) => i.kind === 'image') ?? items[0];
  try {
    // EarthSDK3 的对象有 flyTo 能力，但签名随版本变化；
    // 这里保守处理：失败不影响加载。
    const obj = objm.getSceneObjectById(first.id) as { flyTo?: (d: number) => void } | undefined;
    obj?.flyTo?.(1.5);
  } catch (e) {
    console.warn('[sceneBridge] flyTo 失败', e);
  }
}

/** 简单稳定 hash，保证同一路径生成同一 id */
function hash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

/**
 * 清空某个工程在场景里创建的图层。
 * 需要传入加载时返回的 items，因为 SceneTree 只提供按 TreeItem 销毁的接口。
 */
export function clearCreatedItems(objm: ESObjectsManager, items: CreatedItem[]): void {
  for (const item of items) {
    try {
      if (item.treeItem) {
        objm.sceneTree.destroySceneObjectTreeItem(
          item.treeItem as Parameters<typeof objm.sceneTree.destroySceneObjectTreeItem>[0],
        );
      }
    } catch (e) {
      console.warn('[sceneBridge] 销毁图层失败', item.path, e);
    }
  }
}
