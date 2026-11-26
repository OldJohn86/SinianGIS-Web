import { parseKmlText } from './kml';
import { parseKmzBytes } from './kmz';
import { remoteVectorKind } from './localData';

/**
 * 加载在线 KML/KMZ 矢量。
 *
 * `.sj` 里的 LocalVector 可能是 http(s) 的 KML/KMZ；EarthSDK 的 ESGeoJson
 * 不解析这两种格式，所以这里先 fetch 再转 GeoJSON 对象。
 * 目标服务器需要允许 CORS。
 */
export async function fetchRemoteVector(path: string): Promise<{
  type: 'FeatureCollection';
  features: unknown[];
}> {
  const kind = remoteVectorKind(path);
  if (!kind) throw new Error('不是在线 KML/KMZ 路径');

  const response = await fetch(path, { credentials: 'omit' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  if (kind === 'kmz') {
    return parseKmzBytes(new Uint8Array(await response.arrayBuffer()));
  }
  return parseKmlText(await response.text());
}
