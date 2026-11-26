/**
 * SinianGIS 工程文件（.sj）类型定义。
 *
 * 格式来自 SinianGIS 的 SceneProject3D::write()：
 *   {
 *     "LocalImage": ["C:/data/a.tif", ...],
 *     "LocalTerrain": ["C:/data/b.tif", ...],
 *     "ObliquePhotography": ["C:/data/osgbDir", ...],
 *     "LocalVector": ["C:/data/c.shp", ...],
 *     "ViewPoints": [
 *       { "name": "图层名", "vp": { "focalPointX": 0, "focalPointY": 0,
 *          "focalPointZ": 0, "heading": 0, "pitch": -90, "range": 1e7 } }
 *     ]
 *   }
 */

export interface SjViewPointValue {
  focalPointX: number;
  focalPointY: number;
  focalPointZ: number;
  heading: number;
  pitch: number;
  range: number;
}

export interface SjViewPoint {
  name: string;
  vp: SjViewPointValue;
}

export interface SjProject {
  LocalImage?: string[];
  LocalTerrain?: string[];
  ObliquePhotography?: string[];
  LocalVector?: string[];
  ViewPoints?: SjViewPoint[];
}

/** 图层种类，与 SinianGIS 图层树的分类一致 */
export type LayerKind = 'image' | 'terrain' | 'oblique' | 'vector';

export interface ProjectLayer {
  /** 原始路径（SinianGIS 里存的是绝对路径，Web 端加载时需要能访问到） */
  path: string;
  kind: LayerKind;
  /** 显示名：取文件名（SinianGIS 用 DirOrPathGetName） */
  name: string;
}

/** 规范化后的工程（Web 端内部表示） */
export interface NormalizedProject {
  /** 工程标识 */
  key: string;
  /** 显示名（来自 .sj 文件名） */
  title: string;
  layers: ProjectLayer[];
  viewPoints: SjViewPoint[];
  /** 原始 JSON，便于回写 */
  raw: SjProject;
  /** 导入时发现的问题（无效条目、重复路径等），用于提示用户 */
  warnings: string[];
}

/** 取路径最后一段并去掉扩展名，对齐 SinianGIS 的 PathRef::DirOrPathGetName */
export function baseName(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const last = normalized.substring(normalized.lastIndexOf('/') + 1);
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.substring(0, dot) : last;
}

/** 校验并规范化工程标题（标签页重命名用）；空/非法返回 null */
export function sanitizeTitle(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const title = input.trim().replace(/\s+/g, ' ');
  if (!title) return null;
  return title.slice(0, 60);
}

/**
 * 把视点列表写回 .sj 原始 JSON。
 *
 * 空列表也写 `ViewPoints: []`，这样删除视点后导出/持久化才同步；
 * 只写 name/vp 标准字段，避免把视图层内部属性带进工程文件。
 */
export function writeViewPoints(raw: unknown, viewPoints: SjViewPoint[]): void {
  if (!raw || typeof raw !== 'object') return;
  (raw as SjProject).ViewPoints = viewPoints.map((vp) => ({
    name: vp.name,
    vp: { ...vp.vp },
  }));
}

/** 按扩展名推断图层种类（用于防御性校验） */
export function inferKind(path: string): LayerKind | null {
  const ext = path.substring(path.lastIndexOf('.')).toLowerCase();
  if (['.tif', '.tiff', '.img', '.jpg', '.jpeg', '.png'].includes(ext)) return 'image';
  if (['.shp', '.dxf', '.geojson', '.json'].includes(ext)) return 'vector';
  return null;
}

/** 把任意 JSON 解析成 NormalizedProject；格式不对时抛错 */
export function normalizeProject(raw: unknown, key: string, title: string): NormalizedProject {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('工程文件根节点必须是 JSON 对象');
  }
  const sj = raw as SjProject;
  const layers: ProjectLayer[] = [];
  const warnings: string[] = [];
  const seenPaths = new Set<string>();

  const pushAll = (list: unknown, kind: LayerKind, field: string) => {
    if (list === undefined) return;
    if (!Array.isArray(list)) {
      warnings.push(`${field} 不是数组，已忽略`);
      return;
    }
    let invalid = 0;
    let duplicates = 0;
    for (const item of list) {
      if (typeof item !== 'string' || item.length === 0) {
        invalid++;
        continue;
      }
      if (seenPaths.has(item)) {
        duplicates++;
        continue;
      }
      seenPaths.add(item);
      layers.push({ path: item, kind, name: baseName(item) });
    }
    if (invalid > 0) warnings.push(`${field} 有 ${invalid} 个无效条目（应为非空字符串）`);
    if (duplicates > 0) warnings.push(`${field} 有 ${duplicates} 个重复路径已忽略`);
  };

  pushAll(sj.LocalImage, 'image', 'LocalImage');
  pushAll(sj.LocalTerrain, 'terrain', 'LocalTerrain');
  pushAll(sj.ObliquePhotography, 'oblique', 'ObliquePhotography');
  pushAll(sj.LocalVector, 'vector', 'LocalVector');

  let viewPoints: SjViewPoint[] = [];
  if (sj.ViewPoints !== undefined) {
    if (!Array.isArray(sj.ViewPoints)) {
      warnings.push('ViewPoints 不是数组，已忽略');
    } else {
      viewPoints = sj.ViewPoints.filter(
        (v): v is SjViewPoint =>
          !!v && typeof v === 'object' && typeof (v as SjViewPoint).name === 'string' &&
          !!(v as SjViewPoint).vp && typeof (v as SjViewPoint).vp.focalPointX === 'number',
      );
      const invalid = sj.ViewPoints.length - viewPoints.length;
      if (invalid > 0) warnings.push(`ViewPoints 有 ${invalid} 个无效条目已忽略`);
    }
  }

  return { key, title, layers, viewPoints, raw: sj, warnings };
}
