import { findShapefileSiblings } from './localData';

/**
 * 解析 Shapefile 数据集为 GeoJSON。
 *
 * Shapefile 由多个文件组成，调用方需要把同一批用户选择文件传进来：
 *   - .shp 几何（必需）
 *   - .dbf 属性（可选）
 *   - .prj 坐标系（可选，存在时 shpjs 会从投影坐标反算到 WGS84）
 *   - .cpg 属性编码（可选）
 *
 * shpjs 按需动态加载：不选 Shapefile 时不会进入首屏包。
 */
export async function loadShapefile(
  files: File[],
  shp: File,
): Promise<{ type: 'FeatureCollection'; features: unknown[] }> {
  const { parseShp, parseDbf, combine } = await import('shpjs');
  const siblings = findShapefileSiblings(files, shp.name);

  const prj = siblings.prj ? await siblings.prj.text() : undefined;
  const geometries = parseShp(await shp.arrayBuffer(), prj);
  if (!Array.isArray(geometries) || geometries.length === 0) {
    throw new Error('Shapefile 中没有要素');
  }

  const table = siblings.dbf
    ? parseDbf(
        await siblings.dbf.arrayBuffer(),
        siblings.cpg ? await siblings.cpg.text() : undefined,
      )
    : [];

  return combine([geometries, table]) as {
    type: 'FeatureCollection';
    features: unknown[];
  };
}
