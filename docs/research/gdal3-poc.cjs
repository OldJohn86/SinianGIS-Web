/**
 * gdal3.js HFA（ERDAS IMG）读/写往返验证脚本。
 *
 * 用法：
 *   mkdir gdal-research && cd gdal-research
 *   npm init -y && npm install gdal3.js@2.8.1
 *   cp ../gdal3-poc.cjs .
 *   node gdal3-poc.cjs
 *
 * 验证内容：
 *   1. ASCII Grid → HFA（.img）写出
 *   2. 重新打开 .img
 *   3. gdalwarp 转成 EPSG:4326 GeoTIFF
 *
 * 注意：gdal3.js 的 Node 入口按当前工作目录查找
 *       node_modules/gdal3.js/dist/package/...，必须在含 gdal3.js 的目录运行。
 */
const initGdalJs = require('gdal3.js/node');
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const ascPath = path.join(dir, 'sample.asc');
const imgPath = path.join(dir, 'sample.img');

fs.writeFileSync(ascPath, [
  'ncols 4',
  'nrows 3',
  'xllcorner 120.0',
  'yllcorner 30.0',
  'cellsize 0.5',
  'NODATA_value -9999',
  '1 2 3 4',
  '5 6 7 8',
  '9 10 11 12',
].join('\n'));

(async () => {
  const t0 = Date.now();
  const Gdal = await initGdalJs();
  const initMs = Date.now() - t0;

  const rasterDrivers = Object.keys(Gdal.drivers.raster);
  const hfa = rasterDrivers.find((k) => k.toUpperCase() === 'HFA');
  console.log('init_ms=', initMs);
  console.log('driver_count=', rasterDrivers.length, 'has_HFA=', !!hfa);
  if (hfa) console.log('hfa_driver=', JSON.stringify(Gdal.drivers.raster[hfa]));

  const opened = await Gdal.open([ascPath]);
  const src = opened.datasets[0];
  const srcInfo = await Gdal.getInfo(src);
  console.log('src_info=', JSON.stringify({
    width: srcInfo.width,
    height: srcInfo.height,
    bands: srcInfo.bands ? srcInfo.bands.length : srcInfo.count,
    srs: srcInfo.srs ? String(srcInfo.srs).slice(0, 120) : null,
    corners: srcInfo.cornerCoordinates,
  }));

  const t1 = Date.now();
  const imgOut = await Gdal.gdal_translate(src, ['-of', 'HFA']);
  const imgBytes = await Gdal.getFileBytes(imgOut);
  console.log('hfa_write_ms=', Date.now() - t1, 'bytes=', imgBytes.length);
  fs.writeFileSync(imgPath, Buffer.from(imgBytes));
  Gdal.close(imgOut);
  Gdal.close(src);

  const t2 = Date.now();
  const reopened = await Gdal.open([imgPath]);
  const img = reopened.datasets[0];
  const imgInfo = await Gdal.getInfo(img);
  console.log('img_open_ms=', Date.now() - t2);
  console.log('img_info=', JSON.stringify({
    width: imgInfo.width,
    height: imgInfo.height,
    bands: imgInfo.bands ? imgInfo.bands.length : imgInfo.count,
    srs: imgInfo.srs ? String(imgInfo.srs).slice(0, 120) : null,
    corners: imgInfo.cornerCoordinates,
  }));

  const t3 = Date.now();
  const tifOut = await Gdal.gdalwarp(img, [
    '-of', 'GTiff', '-t_srs', 'EPSG:4326', '-ts', '4', '3',
  ]);
  const tifBytes = await Gdal.getFileBytes(tifOut);
  console.log('warp_ms=', Date.now() - t3, 'tif_bytes=', tifBytes.length);
  fs.writeFileSync(path.join(dir, 'sample_from_img.tif'), Buffer.from(tifBytes));
  Gdal.close(tifOut);
  Gdal.close(img);

  console.log('POC_OK');
})().catch((e) => {
  console.error('POC_FAIL', e && (e.stack || e.message || e));
  process.exit(1);
});
