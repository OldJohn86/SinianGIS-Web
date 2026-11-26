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
 *   - ✅ 矢量：.shp —— 用 shpjs 解析，自动匹配同目录的 .dbf/.prj/.cpg
 *   - ✅ 矢量：.kml / .kmz —— @tmcw/togeojson 解析，KMZ 用 fflate 内存解压
 *   - ✅ 矢量：.dxf —— 用 dxf-parser 解析，CAD 坐标直接当作经纬度
 *   - ✅ 影像/地形：.tif/.tiff —— 用 geotiff.js 解析后作为单张影像
 *   - ❌ ERDAS IMG（.img）—— 浏览器端没有 GDAL，需要转换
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
 * 在线矢量中需要浏览器端解析的类型。
 *
 * `.sj` 里的 http(s) KML/KMZ 不能直接交给 ESGeoJson（它不解析 KML），
 * 需要先 fetch 再用本地解析器转成 GeoJSON 对象。
 */
export function remoteVectorKind(path: string): 'kml' | 'kmz' | null {
  if (!/^https?:\/\//i.test(path)) return null;
  let ext = '';
  try {
    ext = extOf(new URL(path).pathname);
  } catch {
    ext = extOf(path);
  }
  if (ext === '.kml') return 'kml';
  if (ext === '.kmz') return 'kmz';
  return null;
}

/** 推荐的 ERDAS IMG -> GeoTIFF 转换命令（在有 GDAL 的环境执行） */
export const IMG_CONVERT_COMMAND =
  'gdalwarp -t_srs EPSG:4326 -of GTiff -co COMPRESS=DEFLATE input.img output.tif';

/**
 * 该类型能否在浏览器端直接使用。
 *
 * 注意：单张图片（png/jpg）虽然能读，但**没有地理参考**，
 * 无法作为地球上的影像层使用，所以这里也归为不支持。
 */
export function classify(path: string): { ok: boolean; reason?: string } {
  const ext = extOf(path);

  // GeoJSON 直接解析；GeoTIFF 用 geotiff.js 解析后作为单张影像
  if (['.geojson', '.json', '.kml'].includes(ext)) return { ok: true };
  if (ext === '.kmz') return { ok: true };
  if (['.tif', '.tiff'].includes(ext)) return { ok: true };
  if (['.img'].includes(ext)) {
    return { ok: false, reason: 'ERDAS IMG 暂不支持，请先用 GDAL 转为 GeoTIFF' };
  }
  if (ext === '.shp') return { ok: true };
  if (ext === '.dxf') return { ok: true };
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

/** 去掉扩展名的文件名（大小写不敏感匹配用） */
function baseNameOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return (dot > 0 ? name.substring(0, dot) : name).toLowerCase();
}

/**
 * 找到与 .shp 同目录、同名的附属文件。
 *
 * Shapefile 是多个文件组成的数据集：几何在 .shp，
 * 属性在 .dbf，坐标系在 .prj，编码提示在 .cpg。
 * 用户在目录选择器里通常会把它们一起选进来。
 */
export function findShapefileSiblings<T extends { name: string }>(
  files: T[],
  shpName: string,
): { dbf?: T; prj?: T; cpg?: T } {
  const base = baseNameOf(shpName);
  const want = (f: T, ext: string) => baseNameOf(f.name) === base && extOf(f.name) === ext;
  return {
    dbf: files.find((f) => want(f, '.dbf')),
    prj: files.find((f) => want(f, '.prj')),
    cpg: files.find((f) => want(f, '.cpg')),
  };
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
