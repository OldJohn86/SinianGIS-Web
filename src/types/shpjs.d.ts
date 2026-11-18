/**
 * shpjs 6.x 没有自带 TypeScript 声明，这里只声明本项目用到的 API。
 */
declare module 'shpjs' {
  /** 解析 .shp 几何；prj 可以是 WKT 文本，存在时会反算到 WGS84 */
  export function parseShp(
    buffer: ArrayBuffer,
    prj?: string,
  ): unknown[];

  /** 解析 .dbf 属性表 */
  export function parseDbf(
    buffer: ArrayBuffer,
    cpg?: string,
  ): Record<string, unknown>[];

  /** 把几何与属性合成 GeoJSON FeatureCollection */
  export function combine(
    data: [unknown[], Record<string, unknown>[]],
  ): unknown;
}
