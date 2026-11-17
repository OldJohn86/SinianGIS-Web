import { fromArrayBuffer, type GeoTIFFImage } from 'geotiff';

/**
 * 浏览器端 GeoTIFF 加载。
 *
 * 用 geotiff.js 解析 → 取第 1 个影像 → 提取像素与地理范围 →
 * 画到 canvas 转 PNG blob URL，交给 Cesium 的 SingleTileImageryProvider。
 *
 * 限制（如实说明）：
 *   - 只做**单张整图**显示，不做金字塔/多级 LOD（大图会很糊）
 *   - 只支持第 1 个影像、RGB 或灰度
 *   - 若 GeoTIFF 无地理参考（无 GeoKey），无法定位，直接报错
 *   - 超大图（>4096px）会被缩放到 4096，避免爆显存
 */

export interface GeoTiffResult {
  /** 可直接给 SingleTileImageryProvider 的 URL */
  url: string;
  /** 地理范围（弧度），Cesium 的 Rectangle 直接可用 */
  rectangleRadians: [number, number, number, number];
  /** 地理范围（度），便于显示 */
  bboxDegrees: [number, number, number, number];
  width: number;
  height: number;
  /** 原始尺寸（可能被缩放） */
  originalWidth: number;
  originalHeight: number;
}

const MAX_DIM = 4096;

/** 解析 GeoTIFF 文件 */
export async function loadGeoTiff(file: File): Promise<GeoTiffResult> {
  const buf = await file.arrayBuffer();
  const tiff = await fromArrayBuffer(buf);
  const image: GeoTIFFImage = await tiff.getImage();

  const bbox = image.getBoundingBox() as [number, number, number, number];
  if (!bbox || bbox.length !== 4 || !bbox.every(isFinite)) {
    throw new Error('GeoTIFF 没有有效的地理范围（缺少 GeoKey）');
  }

  const [minX, minY, maxX, maxY] = bbox;
  if (maxX <= minX || maxY <= minY) {
    throw new Error(`GeoTIFF 地理范围无效：${bbox.join(', ')}`);
  }

  // 判断是否经纬度坐标：GeoKey 里可能存的是投影坐标（如 UTM，单位米）
  if (Math.abs(minX) > 180 || Math.abs(maxX) > 180 || Math.abs(maxY) > 90) {
    throw new Error(
      'GeoTIFF 不是经纬度坐标（可能是投影坐标，如 UTM/WebMercator），' +
        '浏览器端暂不支持重投影',
    );
  }

  const originalWidth = image.getWidth();
  const originalHeight = image.getHeight();

  // 缩放到上限内
  const scale = Math.min(1, MAX_DIM / Math.max(originalWidth, originalHeight));
  const w = Math.max(1, Math.round(originalWidth * scale));
  const h = Math.max(1, Math.round(originalHeight * scale));

  const rasters = await image.readRasters({ width: w, height: h });
  const samples = image.getSamplesPerPixel();

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建 canvas 上下文');

  const imgData = ctx.createImageData(w, h);

  // geotiff 的 readRasters 返回的每个 band 是 TypedArray，按行优先
  const band = (i: number) => (i < rasters.length ? rasters[i] : null);
  const r = band(0);
  const g = samples >= 3 ? band(1) : null;
  const b = samples >= 3 ? band(2) : null;

  if (!r) throw new Error('GeoTIFF 没有可读的像素数据');

  // 灰度/彩色归一到 0-255（有些 GeoTIFF 是 16 位）
  const maxVal = (arr: ArrayLike<number>) => {
    let m = 0;
    const step = Math.max(1, Math.floor(arr.length / 20000));
    for (let i = 0; i < arr.length; i += step) {
      if (arr[i] > m) m = arr[i];
    }
    return m;
  };
  const rMax = maxVal(r);
  const norm = (v: number, m: number) =>
    m > 255 ? Math.min(255, Math.round((v / m) * 255)) : Math.min(255, Math.round(v));

  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    imgData.data[o] = norm(r[i] as number, rMax);
    imgData.data[o + 1] = g ? norm(g[i] as number, maxVal(g)) : norm(r[i] as number, rMax);
    imgData.data[o + 2] = b ? norm(b[i] as number, maxVal(b)) : norm(r[i] as number, rMax);
    imgData.data[o + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error('GeoTIFF 转 PNG 失败');

  const d2r = Math.PI / 180;
  return {
    url: URL.createObjectURL(blob),
    rectangleRadians: [minX * d2r, minY * d2r, maxX * d2r, maxY * d2r],
    bboxDegrees: [minX, minY, maxX, maxY],
    width: w,
    height: h,
    originalWidth,
    originalHeight,
  };
}
