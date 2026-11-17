import * as Cesium from 'cesium';

/**
 * 禁用 Cesium ion。
 *
 * EarthSDK3 的 earthsdk3-cesium 包在模块加载时就执行了
 *   Cesium.Ion.defaultAccessToken = "eyJ..."   // 该 token 已过期
 * 导致 Cesium.Viewer 默认尝试拉取 ion 全球影像（api.cesium.com），
 * 每次启动都会 401。
 *
 * 本项目所有影像都来自自己的在线源（ArcGIS/OSM/本地瓦片服务），
 * 完全用不到 ion 资产，所以清空 token 即可去掉这条无意义的请求。
 *
 * 注意：必须在 createCesiumViewer 之前调用，且必须动态读取——
 * 因为 token 可能在模块加载顺序中被再次赋值。
 */
export function disableCesiumIon(): void {
  try {
    if (Cesium.Ion) {
      Cesium.Ion.defaultAccessToken = '';
    }
  } catch (e) {
    // 清不掉不影响功能，只是控制台多一条 401
    console.warn('[cesiumIon] 无法清空 ion token', e);
  }
}
