import type { StorageLike } from './persist';

/**
 * Cesium World Terrain（ion asset 1）。
 *
 * 与 ArcGIS 高程服务不同，CesiumTerrainProvider 提供 tile availability，
 * 因此可以支持 EarthSDK 的 sampleTerrainMostDetailed（贴地测量）。
 * 需要用户自己的 Cesium ion Access Token。
 */

export const ION_TOKEN_KEY = 'sinian-gis-web.ionToken.v1';

export function getIonToken(storage: StorageLike | null | undefined): string | null {
  try {
    const token = storage?.getItem(ION_TOKEN_KEY)?.trim();
    return token || null;
  } catch {
    return null;
  }
}

/** 保存 token；空字符串表示删除 */
export function saveIonToken(
  storage: StorageLike | null | undefined,
  token: string,
): void {
  try {
    const clean = token.trim();
    if (clean) storage?.setItem(ION_TOKEN_KEY, clean);
    else storage?.removeItem(ION_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/** 创建 Cesium World Terrain provider（testable：Cesium 通过参数注入） */
export async function createIonTerrainProvider(Cesium: any, token: string): Promise<any> {
  const clean = token.trim();
  if (!clean) throw new Error('Cesium ion token 为空');
  const Provider = Cesium?.CesiumTerrainProvider;
  if (!Cesium?.Ion || !Provider?.fromIonAssetId) {
    throw new Error('当前 Cesium 版本不支持 ion 地形');
  }
  Cesium.Ion.defaultAccessToken = clean;
  // asset 1 = Cesium World Terrain
  return Provider.fromIonAssetId(1);
}
