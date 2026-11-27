/**
 * 纯函数单元测试：.sj 解析 + 本地数据匹配。
 *
 * 运行：npm test
 * 依赖 esbuild（Vite 已带）把 TS 转成 ESM 后直接 import，无需测试框架。
 */
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DOMParser as XmlDOMParser } from '@xmldom/xmldom';
import { zipSync, strToU8 } from 'fflate';

// src/core/kml.ts 在浏览器里用全局 DOMParser；Node 测试用 xmldom 替代
globalThis.DOMParser = XmlDOMParser;

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, '.test-out');

await build({
  entryPoints: [
    join(ROOT, 'src/types/sj.ts'),
    join(ROOT, 'src/core/localData.ts'),
    join(ROOT, 'src/core/viewpoints.ts'),
    join(ROOT, 'src/core/sceneBridge.ts'),
    join(ROOT, 'src/core/shapefile.ts'),
    join(ROOT, 'src/core/persist.ts'),
    join(ROOT, 'src/core/format.ts'),
    join(ROOT, 'src/core/geo.ts'),
    join(ROOT, 'src/core/basemaps.ts'),
    join(ROOT, 'src/core/style.ts'),
    join(ROOT, 'src/core/share.ts'),
    join(ROOT, 'src/core/measure.ts'),
    join(ROOT, 'src/core/filter.ts'),
    join(ROOT, 'src/core/kml.ts'),
    join(ROOT, 'src/core/dxf.ts'),
    join(ROOT, 'src/core/recent.ts'),
    join(ROOT, 'src/core/kmz.ts'),
    join(ROOT, 'src/core/preferences.ts'),
    join(ROOT, 'src/core/terrain.ts'),
    join(ROOT, 'src/core/ionTerrain.ts'),
    join(ROOT, 'src/core/remoteVector.ts'),
    join(ROOT, 'src/core/highlight.ts'),
  ],
  bundle: true,
  format: 'esm',
  outdir: OUT,
  platform: 'node',
  logLevel: 'error',
});

const sj = await import(pathToFileURL(join(OUT, 'types/sj.js')).href);
const ld = await import(pathToFileURL(join(OUT, 'core/localData.js')).href);
const vp = await import(pathToFileURL(join(OUT, 'core/viewpoints.js')).href);
const sb = await import(pathToFileURL(join(OUT, 'core/sceneBridge.js')).href);
const shp = await import(pathToFileURL(join(OUT, 'core/shapefile.js')).href);
const ps = await import(pathToFileURL(join(OUT, 'core/persist.js')).href);
const fmt = await import(pathToFileURL(join(OUT, 'core/format.js')).href);
const geo = await import(pathToFileURL(join(OUT, 'core/geo.js')).href);
const bm = await import(pathToFileURL(join(OUT, 'core/basemaps.js')).href);
const st = await import(pathToFileURL(join(OUT, 'core/style.js')).href);
const share = await import(pathToFileURL(join(OUT, 'core/share.js')).href);
const ms = await import(pathToFileURL(join(OUT, 'core/measure.js')).href);
const flt = await import(pathToFileURL(join(OUT, 'core/filter.js')).href);
const kmlmod = await import(pathToFileURL(join(OUT, 'core/kml.js')).href);
const dxfmod = await import(pathToFileURL(join(OUT, 'core/dxf.js')).href);
const rc = await import(pathToFileURL(join(OUT, 'core/recent.js')).href);
const kmzmod = await import(pathToFileURL(join(OUT, 'core/kmz.js')).href);
const prefs = await import(pathToFileURL(join(OUT, 'core/preferences.js')).href);
const terr = await import(pathToFileURL(join(OUT, 'core/terrain.js')).href);
const ion = await import(pathToFileURL(join(OUT, 'core/ionTerrain.js')).href);
const rv = await import(pathToFileURL(join(OUT, 'core/remoteVector.js')).href);
const hl = await import(pathToFileURL(join(OUT, 'core/highlight.js')).href);

let pass = 0;
let fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) console.log(`   got=${JSON.stringify(got)}\n  want=${JSON.stringify(want)}`);
};
const throws = (name, fn) => {
  try {
    fn();
    fail++;
    console.log(`FAIL ${name} (期望抛错但没有)`);
  } catch {
    pass++;
    console.log(`PASS ${name}`);
  }
};

// ---------- sj.ts ----------
eq('baseName: Windows 路径', sj.baseName('C:/data/sub/a.tif'), 'a');
eq('baseName: 无扩展名', sj.baseName('C:/data/dir'), 'dir');
eq('baseName: 反斜杠', sj.baseName('C:\\data\\b.shp'), 'b');

eq('sanitizeTitle: 去首尾空白', sj.sanitizeTitle('  hello  '), 'hello');
eq('sanitizeTitle: 合并内部空白', sj.sanitizeTitle('a   b'), 'a b');
eq('sanitizeTitle: 空/非字符串', [sj.sanitizeTitle(''), sj.sanitizeTitle(null)], [null, null]);
eq('sanitizeTitle: 截断 60 字符', sj.sanitizeTitle('x'.repeat(100)).length, 60);

const proj = sj.normalizeProject(
  {
    LocalImage: ['C:/d/a.tif'],
    LocalTerrain: ['C:/d/b.tif'],
    LocalVector: ['C:/d/c.geojson'],
    ObliquePhotography: ['C:/d/osgb'],
    ViewPoints: [
      { name: 'ok', vp: { focalPointX: 1, focalPointY: 2, focalPointZ: 0, heading: 0, pitch: -90, range: 1e7 } },
      { name: 'broken', vp: { focalPointX: 'x' } },
      { name: 'no-vp' },
    ],
  },
  'k1',
  'T',
);
eq('normalize: 图层数', proj.layers.length, 4);
eq('normalize: 图层顺序', proj.layers.map((l) => l.kind), ['image', 'terrain', 'oblique', 'vector']);
eq('normalize: 过滤无效视点', proj.viewPoints.map((v) => v.name), ['ok']);
throws('normalize: 拒绝数组根节点', () => sj.normalizeProject([], 'k', 'T'));
eq('normalize: 合法工程无警告',
  sj.normalizeProject({ LocalImage: ['C:/d/a.tif'] }, 'ok', 'OK').warnings, []);

const warnedProject = sj.normalizeProject({
  LocalImage: ['C:/d/a.tif', 'C:/d/a.tif', 123],
  LocalVector: 'not-array',
  ViewPoints: [
    { name: 'bad' },
    { name: 'ok', vp: { focalPointX: 1, focalPointY: 2, focalPointZ: 0, heading: 0, pitch: -90, range: 1000 } },
  ],
}, 'warn', 'W');
eq('normalize: 重复路径去重', warnedProject.layers.length, 1);
eq('normalize: 警告数量', warnedProject.warnings.length, 4);
eq('normalize: 警告内容',
  warnedProject.warnings.some((w) => w.includes('重复路径'))
    && warnedProject.warnings.some((w) => w.includes('不是数组')), true);
eq('normalize: 有效视点仍保留', warnedProject.viewPoints.map((v) => v.name), ['ok']);

const vpSource = {
  name: 'v',
  vp: { focalPointX: 120, focalPointY: 30, focalPointZ: 0, heading: 0, pitch: -90, range: 1000 },
};
const vpRaw = {};
sj.writeViewPoints(vpRaw, [vpSource]);
eq('writeViewPoints: 写入名称', vpRaw.ViewPoints[0].name, 'v');
eq('writeViewPoints: vp 深拷贝', vpRaw.ViewPoints[0].vp !== vpSource.vp, true);
eq('writeViewPoints: 字段值', vpRaw.ViewPoints[0].vp.focalPointX, 120);
sj.writeViewPoints(vpRaw, []);
eq('writeViewPoints: 清空写空数组', vpRaw.ViewPoints, []);

// ---------- localData.ts ----------
eq('classify: geojson 可用', ld.classify('a.geojson').ok, true);
eq('classify: tif 支持（geotiff.js 解析）', ld.classify('a.tif').ok, true);
eq('classify: img 不支持', ld.classify('a.img').ok, false);
eq('classify: img 提示转 GeoTIFF', ld.classify('a.img').reason?.includes('GeoTIFF'), true);
eq('IMG 转换命令包含 gdalwarp/EPSG:4326',
  ld.IMG_CONVERT_COMMAND.includes('gdalwarp')
    && ld.IMG_CONVERT_COMMAND.includes('EPSG:4326'), true);
eq('classify: shp 支持（shpjs 解析）', ld.classify('a.shp').ok, true);
eq('classify: kml 支持（togeojson 解析）', ld.classify('a.kml').ok, true);
eq('classify: kmz 支持（内存解压）', ld.classify('a.kmz').ok, true);
eq('classify: dxf 支持（dxf-parser 解析）', ld.classify('a.dxf').ok, true);
eq('classify: png 无地理参考', ld.classify('a.png').ok, false);
eq('fileNameOf', ld.fileNameOf('C:/x/y/z.geojson'), 'z.geojson');

const mkFile = (name) => ({ name });
const assets = ld.matchAssets(
  ['C:/data/a.geojson', 'C:/data/missing.geojson', 'C:/data/b.tif'],
  [mkFile('a.geojson'), mkFile('b.tif')],
);
eq('matchAssets: 状态', assets.map((a) => a.status), ['ok', 'missing', 'ok']);
eq('matchAssets: 绑定文件', assets[0].file?.name, 'a.geojson');

// ---------- viewpoints.ts ----------
const mkVp = (over = {}) => ({
  name: 'v',
  vp: {
    focalPointX: 120, focalPointY: 30, focalPointZ: 100,
    heading: 45, pitch: -30, range: 5000, ...over,
  },
});

eq('viewpoint: 正常转换', vp.toCameraPose(mkVp()), {
  position: [120, 30, 100], distance: 5000, heading: 45, pitch: -30,
});
eq('viewpoint: 正俯视 -90 保留', vp.toCameraPose(mkVp({ pitch: -90 })).pitch, -90);
eq('viewpoint: pitch 上限钳到 0', vp.toCameraPose(mkVp({ pitch: 30 })).pitch, 0);
eq('viewpoint: range<=0 用默认',
  vp.toCameraPose(mkVp({ range: 0 })).distance, 10000000);
eq('viewpoint: 经纬度越界返回 null',
  vp.toCameraPose(mkVp({ focalPointX: 200 })), null);
eq('viewpoint: 缺 vp 返回 null', vp.toCameraPose({ name: 'x' }), null);

const withVp = sj.normalizeProject({
  ViewPoints: [mkVp({ focalPointX: 110, focalPointY: 20 })],
}, 'k', 'T');
eq('initialPose: 取第一个有效视点',
  vp.initialPoseOf(withVp).position, [110, 20, 100]);
eq('initialPose: 无工程返回 null', vp.initialPoseOf(null), null);
// ---------- shapefile ----------
const shpFiles = [
  mkFile('roads.shp'), mkFile('ROADS.DBF'), mkFile('roads.prj'), mkFile('other.dbf'),
];
const sib = ld.findShapefileSiblings(shpFiles, 'roads.shp');
eq('shapefile siblings: dbf 大小写不敏感', sib.dbf?.name, 'ROADS.DBF');
eq('shapefile siblings: prj', sib.prj?.name, 'roads.prj');
eq('shapefile siblings: 无 cpg', sib.cpg, undefined);
eq('shapefile siblings: 不串到 other.dbf', sib.dbf?.name === 'ROADS.DBF', true);

/** 手工构造一个两点折线 Shapefile（WGS84 经纬度） */
function makePolylineShp(points) {
  const parts = 1;
  const content = 4 + 32 + 4 + 4 + 4 * parts + 16 * points.length;
  const buf = new ArrayBuffer(100 + 8 + content);
  const dv = new DataView(buf);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  dv.setInt32(0, 9994, false);
  dv.setInt32(24, buf.byteLength / 2, false);
  dv.setInt32(28, 1000, true);
  dv.setInt32(32, 3, true); // PolyLine
  bbox.forEach((v, i) => dv.setFloat64(36 + i * 8, v, true));
  dv.setInt32(100, 1, false); // record number
  dv.setInt32(104, content / 2, false); // content length (16-bit words)
  let o = 108;
  dv.setInt32(o, 3, true); o += 4;
  bbox.forEach((v) => { dv.setFloat64(o, v, true); o += 8; });
  dv.setInt32(o, parts, true); o += 4;
  dv.setInt32(o, points.length, true); o += 4;
  dv.setInt32(o, 0, true); o += 4;
  for (const [x, y] of points) {
    dv.setFloat64(o, x, true); o += 8;
    dv.setFloat64(o, y, true); o += 8;
  }
  return buf;
}

const WGS84_WKT = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",'
  + 'SPHEROID["WGS_1984",6378137.0,298.257223563]],'
  + 'PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
const polyShp = new File([makePolylineShp([[120, 30], [121, 31]])], 'roads.shp');
const polyPrj = new File([WGS84_WKT], 'roads.prj');
const parsed = await shp.loadShapefile([polyShp, polyPrj], polyShp);
eq('shapefile: FeatureCollection', parsed.type, 'FeatureCollection');
eq('shapefile: 要素数', parsed.features.length, 1);
eq('shapefile: 几何类型', parsed.features[0].geometry.type, 'LineString');
eq('shapefile: 首点坐标',
  parsed.features[0].geometry.coordinates[0].map((v) => +v.toFixed(3)), [120, 30]);

// ---------- persist.ts ----------
class MemoryStorage {
  constructor(initial) { this.map = new Map(Object.entries(initial ?? {})); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

eq('persist: 空存储返回空状态', ps.loadPersistedProjects(new MemoryStorage()),
  { projects: [], activeKey: null });

const mem = new MemoryStorage();
const p1 = sj.normalizeProject({ LocalImage: ['C:/d/a.tif'], ViewPoints: [] }, 'p1#1', 'p1');
const p2 = sj.normalizeProject({ LocalVector: ['C:/d/b.shp'] }, 'p2#1', 'p2');
ps.savePersistedProjects([p1, p2], 'p2#1', mem);
const restored = ps.loadPersistedProjects(mem);
eq('persist: 恢复工程数', restored.projects.length, 2);
eq('persist: 恢复标题', restored.projects.map((p) => p.title), ['p1', 'p2']);
eq('persist: 恢复图层类型', restored.projects[1].layers.map((l) => l.kind), ['vector']);
eq('persist: 恢复 activeKey', restored.activeKey, 'p2#1');
eq('persist: 往返内容一致',
  JSON.stringify(restored.projects[0]), JSON.stringify(p1));

eq('persist: 坏 JSON 忽略',
  ps.loadPersistedProjects(new MemoryStorage({ [ps.STORAGE_KEY]: '{oops' })),
  { projects: [], activeKey: null });
eq('persist: 版本不符忽略',
  ps.loadPersistedProjects(new MemoryStorage({
    [ps.STORAGE_KEY]: JSON.stringify({ version: 2, activeKey: null, projects: [] }),
  })), { projects: [], activeKey: null });

const broken = new MemoryStorage({
  [ps.STORAGE_KEY]: JSON.stringify({
    version: 1,
    activeKey: 'missing#1',
    projects: [
      { key: 'ok#1', title: 'ok', raw: { LocalImage: ['C:/a.tif'] } },
      { key: 1, title: 'bad-key', raw: {} },
      { key: 'bad#1', title: 'bad-raw', raw: [] },
    ],
  }),
});
const brokenOut = ps.loadPersistedProjects(broken);
eq('persist: 跳过损坏记录', brokenOut.projects.map((p) => p.title), ['ok']);
eq('persist: activeKey 失效时取最后一个', brokenOut.activeKey, 'ok#1');

const many = Array.from({ length: 25 }, (_, i) =>
  sj.normalizeProject({ LocalImage: [`C:/d/${i}.tif`] }, `p${i}#1`, `p${i}`));
const manyStore = new MemoryStorage();
ps.savePersistedProjects(many, 'p24#1', manyStore);
const manyOut = ps.loadPersistedProjects(manyStore);
eq('persist: 最多保留 20 个', manyOut.projects.length, 20);
eq('persist: 保留最新的', manyOut.projects.at(-1).title, 'p24');
eq('persist: 淘汰最旧的', manyOut.projects[0].title, 'p5');

ps.clearPersistedProjects(manyStore);
eq('persist: 清空', ps.loadPersistedProjects(manyStore).projects.length, 0);

// ---------- terrain.ts ----------
class FakeEllipsoid {}
eq('terrain: 椭球不可用', terr.hasUsableTerrain(new FakeEllipsoid(), FakeEllipsoid), false);
eq('terrain: 无 provider', terr.hasUsableTerrain(null, FakeEllipsoid), false);
eq('terrain: 无 availability 不可用于贴地（ArcGIS 地形）',
  terr.hasUsableTerrain({ ready: true }, FakeEllipsoid), false);
eq('terrain: 有 availability 可用于贴地',
  terr.hasUsableTerrain({ availability: {} }, FakeEllipsoid), true);
eq('terrain: isEllipsoidTerrain',
  terr.isEllipsoidTerrain(new FakeEllipsoid(), FakeEllipsoid), true);

// ---------- ionTerrain.ts ----------
eq('ionToken: 空存储', ion.getIonToken(new MemoryStorage()), null);
const ionStore = new MemoryStorage();
ion.saveIonToken(ionStore, '  abc  ');
eq('ionToken: 保存并去空白', ion.getIonToken(ionStore), 'abc');
ion.saveIonToken(ionStore, '   ');
eq('ionToken: 空值删除', ion.getIonToken(ionStore), null);
eq('ionToken: 无存储', ion.getIonToken(null), null);

const fakeIonCesium = {
  Ion: { defaultAccessToken: '' },
  CesiumTerrainProvider: {
    fromIonAssetId: async (id) => ({
      assetId: id,
      token: fakeIonCesium.Ion.defaultAccessToken,
    }),
  },
};
const ionProvider = await ion.createIonTerrainProvider(fakeIonCesium, ' tok ');
eq('ionTerrain: 使用 asset 1', ionProvider.assetId, 1);
eq('ionTerrain: 设置默认 token', ionProvider.token, 'tok');

let ionNoApiThrew = false;
try {
  await ion.createIonTerrainProvider({}, 'x');
} catch {
  ionNoApiThrew = true;
}
eq('ionTerrain: 缺少 API 报错', ionNoApiThrew, true);

let ionEmptyThrew = false;
try {
  await ion.createIonTerrainProvider(fakeIonCesium, '   ');
} catch {
  ionEmptyThrew = true;
}
eq('ionTerrain: 空 token 报错', ionEmptyThrew, true);

// ---------- preferences.ts ----------
eq('confirmClose: 默认开启', prefs.shouldConfirmClose(new MemoryStorage()), true);
eq('confirmClose: 无存储时开启', prefs.shouldConfirmClose(null), true);
const prefStore = new MemoryStorage();
prefs.setConfirmClose(prefStore, false);
eq('confirmClose: 关闭后不再提示', prefs.shouldConfirmClose(prefStore), false);
prefs.setConfirmClose(prefStore, true);
eq('confirmClose: 可重新开启', prefs.shouldConfirmClose(prefStore), true);
eq('confirmClose: 存储键', prefs.CONFIRM_CLOSE_KEY, 'sinian-gis-web.confirmClose.v1');

// ---------- recent.ts ----------
eq('recent: 空存储', rc.loadRecent(new MemoryStorage()), []);

let recentList = [];
recentList = rc.addRecent(recentList, 'p1', { LocalImage: ['C:/a.tif'] });
recentList = rc.addRecent(recentList, 'p2', { LocalVector: ['C:/b.shp'] });
eq('recent: 新项在前', recentList.map((e) => e.title), ['p2', 'p1']);
recentList = rc.addRecent(recentList, 'p1-renamed', { LocalImage: ['C:/a.tif'] });
eq('recent: 同工程去重并更新标题',
  recentList.map((e) => e.title), ['p1-renamed', 'p2']);

for (let i = 0; i < 12; i++) {
  recentList = rc.addRecent(recentList, `n${i}`, { LocalImage: [`C:/n${i}.tif`] });
}
eq('recent: 最多 10 条', recentList.length, 10);
eq('recent: 保留最新', recentList[0].title, 'n11');

const recentStore = new MemoryStorage();
rc.saveRecent(recentList, recentStore);
eq('recent: 存取往返',
  rc.loadRecent(recentStore).map((e) => e.title), recentList.map((e) => e.title));
eq('recent: 坏 JSON',
  rc.loadRecent(new MemoryStorage({ [rc.RECENT_STORAGE_KEY]: '{bad' })), []);
eq('recent: 版本不符', rc.loadRecent(new MemoryStorage({
  [rc.RECENT_STORAGE_KEY]: JSON.stringify({ version: 2, entries: [] }),
})), []);
const rrEntries = [
  { title: 'old', raw: { LocalImage: ['C:/a.tif'] } },
  { title: 'other', raw: { LocalVector: ['C:/b.shp'] } },
];
eq('recent: 重命名同步标题',
  rc.renameRecent(rrEntries, { LocalImage: ['C:/a.tif'] }, 'new').map((e) => e.title),
  ['new', 'other']);
eq('recent: 重命名未命中不改变',
  rc.renameRecent(rrEntries, { LocalImage: ['C:/x.tif'] }, 'n'), rrEntries);
eq('recent: 重命名标题截断',
  rc.renameRecent(rrEntries, { LocalImage: ['C:/a.tif'] }, 'x'.repeat(80))[0].title.length, 60);

eq('recent: 跳过损坏记录', rc.loadRecent(new MemoryStorage({
  [rc.RECENT_STORAGE_KEY]: JSON.stringify({
    version: 1,
    entries: [
      { title: 'ok', raw: { LocalImage: ['C:/a.tif'] } },
      { title: 'bad', raw: [] },
      { title: 1, raw: {} },
    ],
  }),
})).map((e) => e.title), ['ok']);

// ---------- format.ts ----------
eq('formatLonLat: 6 位小数', fmt.formatLonLat(112.6371134, 26.9393244), '112.637113, 26.939324');
eq('formatLonLat: 非法输入', fmt.formatLonLat(NaN, 1), '—');
eq('formatHeight: 米', fmt.formatHeight(12.34), '12.3 m');
eq('formatHeight: 千米', fmt.formatHeight(1234), '1.23 km');
eq('formatHeight: 空值', fmt.formatHeight(null), '—');
eq('formatHeight: 浮点负零', fmt.formatHeight(-0.0001), '0.0 m');

// ---------- geo.ts ----------
eq('bbox: FeatureCollection LineString', geo.bboxOfGeoJson({
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[120, 30], [122, 31]] },
  }],
}), [120, 30, 122, 31]);
eq('bbox: Polygon 嵌套坐标', geo.bboxOfGeoJson({
  type: 'Polygon',
  coordinates: [[[116, 39], [117, 39], [117, 40], [116, 39]]],
}), [116, 39, 117, 40]);
eq('bbox: GeometryCollection', geo.bboxOfGeoJson({
  type: 'GeometryCollection',
  geometries: [
    { type: 'Point', coordinates: [110, 20] },
    { type: 'Point', coordinates: [112, 24] },
  ],
}), [110, 20, 112, 24]);
eq('bbox: 无有效坐标', geo.bboxOfGeoJson({ type: 'Point', coordinates: [999, 999] }), null);
eq('bbox: 非对象', geo.bboxOfGeoJson(null), null);
const roundBox = (b) => b.map((v) => +v.toFixed(4));
eq('expandBBox: 正常范围不变', roundBox(geo.expandBBox([120, 30, 121, 31])), [120, 30, 121, 31]);
eq('expandBBox: 单点撑开 0.02°', roundBox(geo.expandBBox([120, 30, 120, 30])),
  [119.99, 29.99, 120.01, 30.01]);
eq('expandBBox: 高纬钳制', roundBox(geo.expandBBox([0, 89.95, 1, 89.95])),
  [0, 89.94, 1, 89.9]);
eq('unionBBox: 合并两个范围',
  geo.unionBBox([[120, 30, 121, 31], [100, 20, 101, 21]]), [100, 20, 121, 31]);
eq('unionBBox: 空输入', geo.unionBBox([]), null);
eq('unionBBox: 忽略非法范围',
  geo.unionBBox([[0, 0, 1, 1], [NaN, 0, 1, 1]]), [0, 0, 1, 1]);

const fakeCesium = {
  Cartesian2: class { constructor(x, y) { this.x = x; this.y = y; } },
  Math: { toDegrees: (r) => (r * 180) / Math.PI },
  Cartographic: {
    fromCartesian: () => ({ longitude: Math.PI / 2, latitude: Math.PI / 6, height: 123 }),
  },
};
const viewerPick = {
  scene: { pickPosition: () => ({}), globe: { ellipsoid: {} } },
  camera: { pickEllipsoid: () => undefined },
};
const viewerFallback = {
  scene: { pickPosition: () => undefined, globe: { ellipsoid: {} } },
  camera: { pickEllipsoid: () => ({}) },
};
const viewerMiss = {
  scene: { pickPosition: () => undefined, globe: { ellipsoid: {} } },
  camera: { pickEllipsoid: () => undefined },
};
const viewerThrows = {
  scene: { pickPosition: () => ({}), globe: { ellipsoid: {} } },
  camera: { pickEllipsoid: () => { throw new Error('no ellipsoid'); } },
};
const roundCursor = (r) => r && ({
  lon: +r.lon.toFixed(6), lat: +r.lat.toFixed(6), height: +r.height.toFixed(6),
});
eq('pickCursor: 回退 pickPosition',
  roundCursor(geo.pickCursor(viewerPick, fakeCesium, 10, 20)),
  { lon: 90, lat: 30, height: 123 });
eq('pickCursor: pickEllipsoid 优先',
  roundCursor(geo.pickCursor(viewerFallback, fakeCesium, 0, 0)),
  { lon: 90, lat: 30, height: 123 });
eq('pickCursor: pickEllipsoid 抛错时回退',
  roundCursor(geo.pickCursor(viewerThrows, fakeCesium, 0, 0)),
  { lon: 90, lat: 30, height: 123 });
eq('pickCursor: 未命中返回 null', geo.pickCursor(viewerMiss, fakeCesium, 0, 0), null);
eq('pickCursor: 无 viewer 返回 null', geo.pickCursor(null, fakeCesium, 0, 0), null);

// ---------- style.ts ----------
eq('hexToRgb: #rrggbb', st.hexToRgb('#ff0000'), [1, 0, 0]);
eq('hexToRgb: #rgb', st.hexToRgb('#0f0'), [0, 1, 0]);
eq('hexToRgb: 非法回退红色', st.hexToRgb('oops'), [1, 0, 0]);
eq('rgbToHex: 基本', st.rgbToHex([0, 1, 0]), '#00ff00');
eq('rgbToHex: 越界钳制', st.rgbToHex([-1, 2, 0.5]), '#00ff80');
eq('rgbToHex: 往返', st.rgbToHex(st.hexToRgb('#4a90d9')), '#4a90d9');
eq('makeColor: 带透明度', st.makeColor('#00ff00', 0.5), [0, 1, 0, 0.5]);
eq('makeColor: 透明度钳制', st.makeColor('#00ff00', 2), [0, 1, 0, 1]);
eq('clamp01: NaN', st.clamp01(NaN), 1);
eq('fillAlpha: 35%', st.fillAlpha(1), 0.35);
eq('默认样式', [st.DEFAULT_VECTOR_STYLE.strokeWidth, st.DEFAULT_VECTOR_STYLE.alpha], [2, 1]);

const validStyle = { strokeHex: '#00FF00', fillHex: '#0000ff', strokeWidth: 6, alpha: 0.5 };
eq('sanitizeStyle: 规范化', st.sanitizeStyle(validStyle),
  { strokeHex: '#00ff00', fillHex: '#0000ff', strokeWidth: 6, alpha: 0.5 });
eq('sanitizeStyle: 宽度/透明度钳制',
  st.sanitizeStyle({ ...validStyle, strokeWidth: 100, alpha: 2 }),
  { strokeHex: '#00ff00', fillHex: '#0000ff', strokeWidth: 20, alpha: 1 });
eq('sanitizeStyle: 非法六位色值', st.sanitizeStyle({ ...validStyle, strokeHex: 'red' }), null);
eq('sanitizeStyle: null', st.sanitizeStyle(null), null);
eq('sanitizeStyle: 标注字段与字号',
  st.sanitizeStyle({ ...validStyle, labelField: 'NAME', labelSize: 18 }),
  { strokeHex: '#00ff00', fillHex: '#0000ff', strokeWidth: 6, alpha: 0.5,
    labelField: 'NAME', labelSize: 18 });
eq('sanitizeStyle: 字号钳制',
  st.sanitizeStyle({ ...validStyle, labelField: 'NAME', labelSize: 100 }).labelSize, 32);
eq('sanitizeStyle: 超长字段丢弃',
  st.sanitizeStyle({ ...validStyle, labelField: 'x'.repeat(65) }).labelField, undefined);

eq('labelFieldsOfGeoJson: 收集并排序', st.labelFieldsOfGeoJson({
  type: 'FeatureCollection',
  features: [
    { properties: { NAME: 'a', POP: 1 } },
    { properties: { CODE: 'x' } },
  ],
}), ['CODE', 'NAME', 'POP']);
eq('labelFieldsOfGeoJson: 忽略缺失/非对象', st.labelFieldsOfGeoJson({
  type: 'FeatureCollection',
  features: [{}, { properties: null }, { properties: 'x' }],
}), []);
eq('labelFieldsOfGeoJson: 非要素集合', st.labelFieldsOfGeoJson({
  type: 'LineString', coordinates: [],
}), []);

eq('sanitizeImageryStyle: 透明度', st.sanitizeImageryStyle({ opacity: 0.4 }), { opacity: 0.4 });
eq('sanitizeImageryStyle: 钳制', st.sanitizeImageryStyle({ opacity: 2 }), { opacity: 1 });
eq('sanitizeImageryStyle: 非法', st.sanitizeImageryStyle({ opacity: 'x' }), null);
eq('sanitizeLayerStyle: 矢量', st.sanitizeLayerStyle(validStyle)?.strokeHex, '#00ff00');
eq('sanitizeLayerStyle: 影像', st.sanitizeLayerStyle({ opacity: 0.3 }), { opacity: 0.3 });
eq('sanitizeLayerStyle: 无法识别', st.sanitizeLayerStyle({ foo: 1 }), null);

const mixed = st.parseProjectStyles({
  WebStyles: {
    'C:/a.shp': validStyle,
    'C:/b.tif': { opacity: 0.3 },
    'C:/bad': { foo: 1 },
  },
});
eq('parseProjectStyles: 混合类型', Object.keys(mixed).sort(), ['C:/a.shp', 'C:/b.tif']);
eq('parseProjectStyles: 影像透明度', mixed['C:/b.tif'], { opacity: 0.3 });

const rawStyles = {
  WebStyles: {
    'C:/a.shp': validStyle,
    'C:/bad.shp': { strokeHex: 'nope' },
  },
};
const parsedStyles = st.parseProjectStyles(rawStyles);
eq('parseProjectStyles: 只保留合法项', Object.keys(parsedStyles), ['C:/a.shp']);
eq('parseProjectStyles: 无字段', st.parseProjectStyles({}), {});

const rawOut = {};
st.writeProjectStyles(rawOut, { 'C:/a.shp': st.sanitizeStyle(validStyle) });
eq('writeProjectStyles: 往返', st.parseProjectStyles(rawOut)['C:/a.shp'].strokeHex, '#00ff00');
st.writeProjectStyles(rawOut, {});
eq('writeProjectStyles: 空时删除字段', 'WebStyles' in rawOut, false);

// ---------- measure.ts ----------
eq('measureDistance: 空/单点', [ms.measureDistance([]), ms.measureDistance([[0, 0, 0]])], [0, 0]);
eq('measureDistance: 赤道 1° ≈ 111.2 km',
  +(ms.measureDistance([[0, 0, 0], [1, 0, 0]]) / 1000).toFixed(1), 111.2);
eq('measureDistance: 同点距离 0',
  ms.measureDistance([[120, 30, 0], [120, 30, 0]]), 0);
eq('measureDistance: 跨 180° 经线取短弧',
  +(ms.measureDistance([[179, 0, 0], [-179, 0, 0]]) / 1000).toFixed(2), 222.39);
eq('measureDistance: 折线累加',
  +(ms.measureDistance([[0, 0, 0], [1, 0, 0], [2, 0, 0]]) / 1000).toFixed(2),
  +((ms.measureDistance([[0, 0, 0], [1, 0, 0]])
    + ms.measureDistance([[1, 0, 0], [2, 0, 0]])) / 1000).toFixed(2));

const square1deg = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
eq('measureArea: 赤道 1°×1° ≈ 12364 km²',
  Math.abs(ms.measureArea(square1deg) / 1e6 - 12364) < 5, true);
eq('measureArea: 三角形约为一半',
  Math.abs(ms.measureArea([[0, 0, 0], [1, 0, 0], [0, 1, 0]]) / 1e6 - 6182) < 5, true);
eq('measureArea: 点数不足', ms.measureArea([[0, 0, 0], [1, 1, 0]]), 0);
eq('measureArea: 共线退化', ms.measureArea([[0, 0, 0], [1, 0, 0], [2, 0, 0]]), 0);
eq('formatArea: km²', ms.formatArea(12364000), '面积 12.364 km²');
eq('formatArea: m²', ms.formatArea(500), '面积 500.0 m²');
eq('formatArea: 非正', [ms.formatArea(0), ms.formatArea(NaN)], ['', '']);

eq('measurePerimeter: 1° 方形 ≈ 444.76 km',
  +(ms.measurePerimeter(square1deg) / 1000).toFixed(2), 444.76);
eq('measurePerimeter: 点数不足', ms.measurePerimeter([[0, 0, 0], [1, 0, 0]]), 0);
eq('formatDistance: 自动 m', ms.formatDistance(500), '500.0 m');
eq('formatDistance: 自动 km', ms.formatDistance(1500), '1.500 km');
eq('formatDistance: 指定米', ms.formatDistance(1500, 'm'), '1500.0 m');
eq('formatDistance: 指定千米', ms.formatDistance(1500, 'km'), '1.500 km');
eq('formatArea: 指定 m²', ms.formatArea(12364000, 'm2'), '面积 12364000.0 m²');
eq('formatArea: 指定 km²', ms.formatArea(12364000, 'km2'), '面积 12.364 km²');
eq('formatArea: 亩', ms.formatArea(12364000, 'mu'), '面积 18546.00 亩');
eq('formatArea: 公顷', ms.formatArea(12364000, 'ha'), '面积 1236.400 公顷');

const distGeo = ms.measurementGeoJson([[0, 0, 0], [1, 0, 0]], 'distance', '距离 111.195 km');
eq('measurementGeoJson: 距离为 LineString', distGeo.features[0].geometry.type, 'LineString');
eq('measurementGeoJson: 距离属性',
  Math.round(distGeo.features[0].properties.distanceMeters), 111195);
eq('measurementGeoJson: 点数', distGeo.features[0].properties.pointCount, 2);
eq('measurementGeoJson: 摘要', distGeo.features[0].properties.summary, '距离 111.195 km');
eq('measurementGeoJson: 距离不含面积属性',
  'areaSquareMeters' in distGeo.features[0].properties, false);

const areaGeo = ms.measurementGeoJson(square1deg, 'area');
eq('measurementGeoJson: 面积为 Polygon', areaGeo.features[0].geometry.type, 'Polygon');
eq('measurementGeoJson: 自动闭合', areaGeo.features[0].geometry.coordinates[0].length, 5);
eq('measurementGeoJson: 面积/周长属性', [
  Math.round(areaGeo.features[0].properties.areaSquareMeters / 1e6),
  Math.round(areaGeo.features[0].properties.perimeterMeters / 1000),
], [12364, 445]);
eq('measurementGeoJson: 点数不足',
  ms.measurementGeoJson([[0, 0, 0], [1, 0, 0]], 'area'), null);

const csvDist = ms.measurementCsv([[0, 0, 0], [1, 0, 0]], 'distance', '距离 111.195 km');
const csvLines = csvDist.split('\n');
eq('measurementCsv: 表头', csvLines[0], '序号,经度,纬度,高程(m)');
eq('measurementCsv: 首行', csvLines[1], '1,0.000000,0.000000,0.000');
eq('measurementCsv: 第二行', csvLines[2], '2,1.000000,0.000000,0.000');
eq('measurementCsv: 结果行', csvDist.includes('结果,距离 111.195 km'), true);
eq('measurementCsv: 距离(米)', csvDist.includes('距离(米),111195.08'), true);
const csvArea = ms.measurementCsv(square1deg, 'area');
eq('measurementCsv: 面积与周长',
  csvArea.includes('面积(平方米),') && csvArea.includes('周长(米),'), true);
eq('measurementCsv: 点数不足',
  ms.measurementCsv([[0, 0, 0], [1, 0, 0]], 'area'), null);

const kmlDist = ms.measurementKml([[0, 0, 0], [1, 0, 0]], 'distance', '距离 111.195 km');
eq('measurementKml: KML 根节点', kmlDist.startsWith('<?xml') && kmlDist.includes('<kml xmlns='), true);
eq('measurementKml: 名称', kmlDist.includes('<name>距离测量</name>'), true);
eq('measurementKml: LineString 坐标',
  kmlDist.includes('<coordinates>0.000000,0.000000,0.000 1.000000,0.000000,0.000</coordinates>'),
  true);
eq('measurementKml: 距离属性',
  kmlDist.includes('<Data name="distanceMeters"><value>111195.08</value></Data>'), true);

const kmlArea = ms.measurementKml(square1deg, 'area');
eq('measurementKml: Polygon', kmlArea.includes('<Polygon>'), true);
const ring = kmlArea.match(/<coordinates>([^<]*)<\/coordinates>/)?.[1] ?? '';
eq('measurementKml: 闭合环', ring.split(' ').length, 5);
eq('measurementKml: 面积/周长属性',
  kmlArea.includes('name="areaSquareMeters"') && kmlArea.includes('name="perimeterMeters"'),
  true);
eq('measurementKml: XML 转义',
  ms.measurementKml([[0, 0, 0], [1, 0, 0]], 'distance', 'a & b <c>')
    .includes('a &amp; b &lt;c&gt;'), true);
eq('measurementKml: 点数不足',
  ms.measurementKml([[0, 0, 0], [1, 0, 0]], 'area'), null);

// ---------- filter.ts ----------
eq('matchesQuery: 空查询', flt.matchesQuery('任意', ''), true);
eq('matchesQuery: 大小写不敏感', flt.matchesQuery('Forest', 'for'), true);
eq('matchesQuery: 首尾空白', flt.matchesQuery('Forest', '  rest '), true);
eq('matchesQuery: 不匹配', flt.matchesQuery('Forest', 'river'), false);

const layerSamples = [
  { name: 'rivers', path: 'C:/data/rivers.tif' },
  { name: 'forest', path: 'C:/data/forest.tif' },
  { name: 'roads', path: 'C:/data/transport/roads.geojson' },
];
eq('filterLayers: 空查询返回全部', flt.filterLayers(layerSamples, '').length, 3);
eq('filterLayers: 按名称', flt.filterLayers(layerSamples, 'FOR').map((l) => l.name), ['forest']);
eq('filterLayers: 按路径', flt.filterLayers(layerSamples, 'transport').map((l) => l.name), ['roads']);
eq('filterLayers: 无匹配', flt.filterLayers(layerSamples, 'zzz'), []);

const vpSamples = [{ name: '主城区' }, { name: '工业园' }];
eq('filterViewPoints: 中文', flt.filterViewPoints(vpSamples, '城区').map((v) => v.name), ['主城区']);
eq('filterViewPoints: 空查询', flt.filterViewPoints(vpSamples, ' ').length, 2);

eq('sortViewPointsByName: 字母顺序',
  flt.sortViewPointsByName([{ name: 'charlie' }, { name: 'Alpha' }, { name: 'bravo' }])
    .map((v) => v.name), ['Alpha', 'bravo', 'charlie']);
eq('sortViewPointsByName: 数字按数值',
  flt.sortViewPointsByName([{ name: 'V10' }, { name: 'V2' }, { name: 'V1' }])
    .map((v) => v.name), ['V1', 'V2', 'V10']);
eq('sortViewPointsByName: 不修改原数组',
  (() => {
    const src = [{ name: 'b' }, { name: 'a' }];
    flt.sortViewPointsByName(src);
    return src.map((v) => v.name);
  })(), ['b', 'a']);

// ---------- highlight.ts ----------
eq('highlightSegments: 空查询', hl.highlightSegments('roads', ''), [{ text: 'roads', match: false }]);
eq('highlightSegments: 中间命中',
  hl.highlightSegments('roads', 'oa'),
  [{ text: 'r', match: false }, { text: 'oa', match: true }, { text: 'ds', match: false }]);
eq('highlightSegments: 大小写不敏感',
  hl.highlightSegments('Forest', 'FOR'),
  [{ text: 'For', match: true }, { text: 'est', match: false }]);
eq('highlightSegments: 多处命中',
  hl.highlightSegments('aXbXc', 'x'),
  [{ text: 'a', match: false }, { text: 'X', match: true },
   { text: 'b', match: false }, { text: 'X', match: true },
   { text: 'c', match: false }]);
eq('highlightSegments: 无命中', hl.highlightSegments('roads', 'zzz'), [{ text: 'roads', match: false }]);
eq('highlightSegments: 首尾空白查询', hl.highlightSegments('roads', ' oa ').length, 3);
eq('highlightSegments: 拼接后还原原文',
  hl.highlightSegments('主城区', '城区').map((s) => s.text).join(''), '主城区');

// ---------- kml.ts ----------
const KML_TEXT = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>A</name><Point><coordinates>120,30,0</coordinates></Point></Placemark>
  <Placemark><name>B</name><LineString><coordinates>120,30,0 121,31,0</coordinates></LineString></Placemark>
</Document></kml>`;
const kmlFc = await kmlmod.loadKml(new File([KML_TEXT], 'test.kml'));
eq('kml: 要素数', kmlFc.features.length, 2);
eq('kml: 点几何', kmlFc.features[0].geometry.type, 'Point');
eq('kml: 名称属性', kmlFc.features[0].properties?.name, 'A');
eq('kml: 线几何', kmlFc.features[1].geometry.type, 'LineString');
let emptyKmlThrew = false;
try {
  await kmlmod.loadKml(new File([
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document/></kml>',
  ], 'empty.kml'));
} catch {
  emptyKmlThrew = true;
}
eq('kml: 空文件报错', emptyKmlThrew, true);

// ---------- kmz.ts ----------
const kmzBytes = zipSync({ 'doc.kml': strToU8(KML_TEXT) });
const kmzFc = await kmzmod.loadKmz(new File([kmzBytes], 'test.kmz'));
eq('kmz: 要素数', kmzFc.features.length, 2);
eq('kmz: 点几何', kmzFc.features[0].geometry.type, 'Point');

let noKmlThrew = false;
try {
  await kmzmod.loadKmz(new File([
    zipSync({ 'readme.txt': strToU8('no kml here') }),
  ], 'no-kml.kmz'));
} catch {
  noKmlThrew = true;
}
eq('kmz: 无 KML 文件报错', noKmlThrew, true);

let badZipThrew = false;
try {
  await kmzmod.loadKmz(new File([new Uint8Array([1, 2, 3])], 'bad.kmz'));
} catch {
  badZipThrew = true;
}
eq('kmz: 解压失败报错', badZipThrew, true);

// ---------- remoteVector.ts ----------
eq('remoteVectorKind: https kml', ld.remoteVectorKind('https://e.com/a.kml'), 'kml');
eq('remoteVectorKind: kmz 带查询串', ld.remoteVectorKind('https://e.com/a.KMZ?token=1'), 'kmz');
eq('remoteVectorKind: 本地路径', ld.remoteVectorKind('C:/a.kml'), null);
eq('remoteVectorKind: geojson', ld.remoteVectorKind('https://e.com/a.geojson'), null);
eq('parseKmzBytes: 直接解析',
  (await kmzmod.parseKmzBytes(new Uint8Array(kmzBytes))).features.length, 2);

const fetchOrig = globalThis.fetch;
globalThis.fetch = async () => ({ ok: true, text: async () => KML_TEXT });
eq('fetchRemoteVector: KML', (await rv.fetchRemoteVector('https://e.com/a.kml')).features.length, 2);

const kmzBuffer = kmzBytes.buffer.slice(
  kmzBytes.byteOffset, kmzBytes.byteOffset + kmzBytes.byteLength,
);
globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => kmzBuffer });
eq('fetchRemoteVector: KMZ', (await rv.fetchRemoteVector('https://e.com/a.kmz')).features.length, 2);

globalThis.fetch = async () => ({ ok: false, status: 404 });
let remoteHttpThrew = false;
try {
  await rv.fetchRemoteVector('https://e.com/a.kml');
} catch {
  remoteHttpThrew = true;
}
eq('fetchRemoteVector: HTTP 错误', remoteHttpThrew, true);

let remoteTypeThrew = false;
try {
  await rv.fetchRemoteVector('https://e.com/a.geojson');
} catch {
  remoteTypeThrew = true;
}
eq('fetchRemoteVector: 非 KML/KMZ 拒绝', remoteTypeThrew, true);
globalThis.fetch = fetchOrig;

// ---------- dxf.ts ----------
const DXF_TEXT = [
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', '0', '10', '120', '20', '30', '11', '121', '21', '31',
  '0', 'POINT', '8', '0', '10', '122', '20', '30.5',
  '0', 'LWPOLYLINE', '8', '0', '90', '3', '70', '1',
  '10', '120', '20', '30', '10', '121', '20', '30', '10', '121', '20', '31',
  '0', 'CIRCLE', '8', '0', '10', '120.5', '20', '30.5', '40', '0.1',
  '0', 'ENDSEC', '0', 'EOF',
].join('\n');
const dxfFc = await dxfmod.loadDxf(new File([DXF_TEXT], 'plan.dxf'));
eq('dxf: 要素数', dxfFc.features.length, 4);
eq('dxf: 几何类型',
  dxfFc.features.map((f) => f.geometry.type), ['LineString', 'Point', 'Polygon', 'LineString']);
eq('dxf: 线坐标', dxfFc.features[0].geometry.coordinates, [[120, 30], [121, 31]]);
eq('dxf: 闭合多段线闭合环', dxfFc.features[2].geometry.coordinates[0].length, 4);
eq('dxf: 圆近似为闭合线',
  dxfFc.features[3].geometry.coordinates.length > 8, true);

let projectedDxfThrew = false;
try {
  await dxfmod.loadDxf(new File([[
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'LINE', '8', '0', '10', '500000', '20', '4000000',
    '11', '500001', '21', '4000001',
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n')], 'utm.dxf'));
} catch {
  projectedDxfThrew = true;
}
eq('dxf: 非经纬度坐标报错', projectedDxfThrew, true);

let emptyDxfThrew = false;
try {
  await dxfmod.loadDxf(new File([[
    '0', 'SECTION', '2', 'ENTITIES', '0', 'ENDSEC', '0', 'EOF',
  ].join('\n')], 'empty.dxf'));
} catch {
  emptyDxfThrew = true;
}
eq('dxf: 空文件报错', emptyDxfThrew, true);

// ---------- share.ts ----------
eq('sanitizeShareUrl: https', share.sanitizeShareUrl('https://e.com/a.sj'),
  'https://e.com/a.sj');
eq('sanitizeShareUrl: 相对路径转绝对',
  share.sanitizeShareUrl('/a.sj', 'http://localhost:3000/x'), 'http://localhost:3000/a.sj');
eq('sanitizeShareUrl: 拒绝 javascript', share.sanitizeShareUrl('javascript:alert(1)'), null);
eq('sanitizeShareUrl: 拒绝 data', share.sanitizeShareUrl('data:text/plain,x'), null);
eq('sanitizeShareUrl: 拒绝带凭据',
  share.sanitizeShareUrl('https://u:p@e.com/a.sj'), null);
eq('sanitizeShareUrl: 空值', share.sanitizeShareUrl(''), null);
eq('parseShareParams: 解码参数',
  share.parseShareParams('?sj=https%3A%2F%2Fe.com%2Fa.sj').sjUrl, 'https://e.com/a.sj');
eq('parseShareParams: 非法参数', share.parseShareParams('?sj=javascript:alert(1)').sjUrl, null);
eq('parseShareParams: 无参数', share.parseShareParams('').sjUrl, null);
eq('fileNameFromUrl: 带查询串', share.fileNameFromUrl('https://e.com/dir/a.sj?x=1'), 'a.sj');
eq('fileNameFromUrl: 无扩展名补 .sj', share.fileNameFromUrl('https://e.com/dir/road'), 'road.sj');
eq('fileNameFromUrl: URL 解码', share.fileNameFromUrl('https://e.com/dir/%E4%B8%AD.sj'), '中.sj');
eq('fileNameFromUrl: 目录默认名', share.fileNameFromUrl('https://e.com/dir/'), 'shared.sj');

const sharedProjects = [
  { key: 'a#1', title: 'a', layers: [], viewPoints: [], raw: { SourceUrl: 'https://e.com/a.sj' } },
  { key: 'b#1', title: 'b', layers: [], viewPoints: [], raw: {} },
];
eq('findSharedProject: 命中', share.findSharedProject(sharedProjects, 'https://e.com/a.sj')?.key, 'a#1');
eq('findSharedProject: 未命中', share.findSharedProject(sharedProjects, 'https://e.com/x.sj'), null);

// ---------- basemaps.ts ----------
eq('basemap: 定义顺序', bm.BASEMAPS.map((b) => b.id), ['none', 'imagery', 'street', 'topo', 'dark']);
eq('basemap: 影像 URL', bm.basemapById('imagery').url.includes('World_Imagery/MapServer'), true);
eq('basemap: 街道 URL', bm.basemapById('street').url.includes('World_Street_Map'), true);
eq('basemap: 地形图 URL', bm.basemapById('topo').url.includes('World_Topo_Map'), true);
eq('basemap: 深色底图 URL', bm.basemapById('dark').url.includes('World_Dark_Gray_Base'), true);
eq('basemap: none 无 URL', bm.basemapById('none').url, undefined);
eq('basemap: 未知 id 回退', bm.basemapById('bad').id, 'none');
eq('basemap: null 回退', bm.basemapById(null).id, 'none');

// ---------- sceneBridge.ts ----------
eq('isWebAccessible: https', sb.isWebAccessible('https://a/b.tif'), true);
eq('isWebAccessible: 本地路径', sb.isWebAccessible('C:/a/b.tif'), false);
eq('sceneObjectId: 同一路径稳定',
  sb.sceneObjectIdForLayer('C:/a/b.tif'), sb.sceneObjectIdForLayer('C:/a/b.tif'));
eq('sceneObjectId: 不同路径不同 id',
  sb.sceneObjectIdForLayer('C:/a/b.tif') !== sb.sceneObjectIdForLayer('C:/a/c.tif'), true);
eq('sceneObjectId: 前缀', sb.sceneObjectIdForLayer('C:/a/b.tif').startsWith('layer-'), true);

const pose = {
  position: [120, 30, 100], distance: 5000, heading: -10, pitch: -45,
};
eq('makeViewPoint: 字段映射', vp.makeViewPoint('v', pose), {
  name: 'v',
  vp: {
    focalPointX: 120, focalPointY: 30, focalPointZ: 100,
    heading: 350, pitch: -45, range: 5000,
  },
});
eq('makeViewPoint: 往返一致',
  vp.toCameraPose(vp.makeViewPoint('v', pose)),
  { position: [120, 30, 100], distance: 5000, heading: 350, pitch: -45 });
eq('makeViewPoint: 俯仰角 >0 拒绝',
  vp.makeViewPoint('v', { ...pose, pitch: 10 }), null);
eq('makeViewPoint: range<=0 拒绝',
  vp.makeViewPoint('v', { ...pose, distance: 0 }), null);
eq('makeViewPoint: 经纬度越界拒绝',
  vp.makeViewPoint('v', { ...pose, position: [200, 30, 0] }), null);
eq('makeViewPoint: 空名称拒绝', vp.makeViewPoint('  ', pose), null);

eq('DEFAULT_POSE 与 SinianGIS 一致',
  [vp.DEFAULT_POSE.position[0], vp.DEFAULT_POSE.position[1], vp.DEFAULT_POSE.distance, vp.DEFAULT_POSE.pitch],
  [112.637113, 26.939324, 20000000, -90]);

rmSync(OUT, { recursive: true, force: true });

console.log(`\n=== ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
