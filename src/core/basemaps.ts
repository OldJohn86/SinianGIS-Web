/**
 * 在线底图定义。
 *
 * 底图与工程图层分开管理：切换工程不会销毁底图，用户可在任意工程下叠加。
 * 使用 ArcGIS 公共瓦片服务（与示例工程一致），不依赖 Cesium ion。
 */

export type BasemapId = 'none' | 'imagery' | 'street' | 'topo' | 'dark';

export interface BasemapDef {
  id: BasemapId;
  label: string;
  /** Cesium UrlTemplateImageryProvider 模板；none 没有 URL */
  url?: string;
}

const ARCGIS = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const BASEMAPS: BasemapDef[] = [
  { id: 'none', label: '无底图' },
  {
    id: 'imagery',
    label: '影像',
    url: `${ARCGIS}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
  },
  {
    id: 'street',
    label: '街道',
    url: `${ARCGIS}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`,
  },
  {
    id: 'topo',
    label: '地形',
    url: `${ARCGIS}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`,
  },
  {
    id: 'dark',
    label: '深色',
    url: `${ARCGIS}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
  },
];

/** 按 id 取底图；未知 id 回退到无底图 */
export function basemapById(id: string | null | undefined): BasemapDef {
  return BASEMAPS.find((b) => b.id === id) ?? BASEMAPS[0];
}
