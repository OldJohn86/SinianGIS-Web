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

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, '.test-out');

await build({
  entryPoints: [join(ROOT, 'src/types/sj.ts'), join(ROOT, 'src/core/localData.ts')],
  bundle: true,
  format: 'esm',
  outdir: OUT,
  platform: 'node',
  logLevel: 'error',
});

const sj = await import(pathToFileURL(join(OUT, 'types/sj.js')).href);
const ld = await import(pathToFileURL(join(OUT, 'core/localData.js')).href);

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

// ---------- localData.ts ----------
eq('classify: geojson 可用', ld.classify('a.geojson').ok, true);
eq('classify: tif 不支持', ld.classify('a.tif').ok, false);
eq('classify: shp 不支持', ld.classify('a.shp').ok, false);
eq('classify: png 无地理参考', ld.classify('a.png').ok, false);
eq('fileNameOf', ld.fileNameOf('C:/x/y/z.geojson'), 'z.geojson');

const mkFile = (name) => ({ name });
const assets = ld.matchAssets(
  ['C:/data/a.geojson', 'C:/data/missing.geojson', 'C:/data/b.tif'],
  [mkFile('a.geojson'), mkFile('b.tif')],
);
eq('matchAssets: 状态', assets.map((a) => a.status), ['ok', 'missing', 'unsupported']);
eq('matchAssets: 绑定文件', assets[0].file?.name, 'a.geojson');

rmSync(OUT, { recursive: true, force: true });

console.log(`\n=== ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
