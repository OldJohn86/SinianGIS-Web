/**
 * 本地数据加载。
 *
 * 问题：SinianGIS 的 .sj 里存的是本机绝对路径（C:/data/a.tif），浏览器无法直接访问。
 *
 * 方案：用户选择一个本地目录后，按**文件名**建立映射：
 *   "C:/data/a.tif"  ->  <用户选的目录>/a.tif
 *
 * 能力边界（务必诚实，不做无声失败）：
 *   - ✅ 矢量：.geojson / .json —— 直接读文本并解析为对象
 *   - ✅ 影像/地形：单张图片（png/jpg）—— URL.createObjectURL 后作为图层 URL
 *   - ❌ GeoTIFF（.tif/.tiff/.img）—— 浏览器端没有 GDAL，**不支持**
 *   - ❌ 倾斜摄影目录（.osgb 集合）—— 需要先转 3D Tiles
 */

export type LocalAssetStatus = 'ok' | 'unsupported' | 'missing';

export interface LocalAsset {
  /** .sj 里记录的原始路径 */
  originalPath: string;
  /** 实际找到的 File（找不到为 undefined） */
  file?: File;
  status: LocalAssetStatus;
  /** 不可用原因（用于 UI 提示） */
  reason?: string;
}

/** 判断扩展名 */
export function extOf(path: string): string {
  const clean = path.replace(/\\/g, '/');
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.substring(dot).toLowerCase() : '';
}

/** 从完整路径取文件名（含扩展名） */
export function fileNameOf(path: string): string {
  const clean = path.replace(/\\/g, '/');
  return clean.substring(clean.lastIndexOf('/') + 1);
}

/**
 * 该类型能否在浏览器端直接使用。
 *
 * 注意：单张图片（png/jpg）虽然能读，但**没有地理参考**，
 * 无法作为地球上的影像层使用，所以这里也归为不支持。
 */
export function classify(path: string): { ok: boolean; reason?: string } {
  const ext = extOf(path);

  // GeoJSON 直接解析；GeoTIFF 用 geotiff.js 解析后作为单张影像
  if (['.geojson', '.json'].includes(ext)) return { ok: true };
  if (['.tif', '.tiff'].includes(ext)) return { ok: true };
  if (['.img'].includes(ext)) {
    return { ok: false, reason: 'ERDAS IMG 暂不支持，请转成 GeoTIFF' };
  }
  if (['.shp', '.dxf'].includes(ext)) {
    return { ok: false, reason: 'Shapefile/DXF 需先转为 GeoJSON' };
  }
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    return { ok: false, reason: '单张图片没有地理参考，无法定位到地球' };
  }
  if (!ext) {
    return { ok: false, reason: '倾斜摄影目录需先转为 3D Tiles' };
  }
  return { ok: false, reason: `不支持的类型 ${ext}` };
}

/**
 * 用用户选择的文件列表匹配工程里的路径。
 * 只按文件名匹配（不同目录同名会撞，此时取第一个）。
 */
export function matchAssets(paths: string[], files: File[]): LocalAsset[] {
  const byName = new Map<string, File>();
  for (const f of files) {
    // webkitRelativePath 形如 "dir/sub/a.tif"，取最后一段
    const name = f.name;
    if (!byName.has(name)) byName.set(name, f);
  }

  return paths.map((originalPath) => {
    const cls = classify(originalPath);
    if (!cls.ok) {
      return { originalPath, status: 'unsupported' as const, reason: cls.reason };
    }
    const file = byName.get(fileNameOf(originalPath));
    if (!file) {
      return { originalPath, status: 'missing' as const, reason: '在所选目录中未找到同名文件' };
    }
    return { originalPath, file, status: 'ok' as const };
  });
}

/** 读取 GeoJSON 文件内容 */
export async function readJson(file: File): Promise<unknown> {
  const text = await file.text();
  return JSON.parse(text);
}

/** 为图片生成可直接给图层使用的 blob URL */
export function objectUrl(file: File): string {
  return URL.createObjectURL(file);
}
