/**
 * KML 本地矢量解析。
 *
 * 用 @tmcw/togeojson 把 KML Document 转成 GeoJSON FeatureCollection，
 * 再交给 ESGeoJson 渲染。KMZ（压缩包）需要先解压为 .kml。
 *
 * togeojson 按需动态加载：不选 KML 时不会进入首屏包。
 */
export async function parseKmlText(text: string): Promise<{
  type: 'FeatureCollection';
  features: unknown[];
}> {
  const { kml } = await import('@tmcw/togeojson');

  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('KML XML 解析失败');
  }

  const collection = kml(doc);
  if (!collection || !Array.isArray(collection.features) || collection.features.length === 0) {
    throw new Error('KML 中没有要素');
  }
  return collection as { type: 'FeatureCollection'; features: unknown[] };
}

/** 读取单个 .kml 文件 */
export async function loadKml(file: File): Promise<{
  type: 'FeatureCollection';
  features: unknown[];
}> {
  return parseKmlText(await file.text());
}
