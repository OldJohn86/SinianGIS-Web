import { parseKmlText } from './kml';

/**
 * KMZ 本地矢量解析。
 *
 * KMZ 是包含 doc.kml（及图标等附属文件）的 zip 包：
 * 用 fflate 在内存里解压，找到第一个 .kml 后交给 KML 解析流程。
 *
 * fflate 与 togeojson 都按需动态加载。
 */
/** 解析 KMZ 字节（本地文件与在线图层共用） */
export async function parseKmzBytes(bytes: Uint8Array): Promise<{
  type: 'FeatureCollection';
  features: unknown[];
}> {
  const { unzipSync, strFromU8 } = await import('fflate');

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch (e) {
    throw new Error(`KMZ 解压失败：${(e as Error).message}`);
  }

  const names = Object.keys(entries);
  const kmlName = names.find((n) => n.toLowerCase() === 'doc.kml')
    ?? names.find((n) => n.toLowerCase().endsWith('.kml'));
  if (!kmlName) throw new Error('KMZ 中没有 .kml 文件');

  return parseKmlText(strFromU8(entries[kmlName]));
}

/** 读取本地 .kmz 文件 */
export async function loadKmz(file: File): Promise<{
  type: 'FeatureCollection';
  features: unknown[];
}> {
  return parseKmzBytes(new Uint8Array(await file.arrayBuffer()));
}
