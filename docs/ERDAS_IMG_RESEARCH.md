# ERDAS IMG（.img / HFA）浏览器端支持调研

日期：2026-11-23
结论：**技术上可行，但建议暂不作为默认能力**；优先推荐服务端/桌面端转换为 GeoTIFF。

---

## 1. 背景

SinianGIS 的 `.sj` 工程通过 `LocalImage` / `LocalTerrain` 引用 ERDAS IMG（`.img`）。
桌面版由 GDAL/OGR（osgEarth）直接读取；Web 端当前不支持（README 能力边界中标 ❌）。

浏览器端要读取 `.img` 需要解析 **HFA（Hierarchical File Architecture）** 格式。
常见思路与结论：

| 方案 | HFA 支持 | 体积 | 许可 | 结论 |
|---|---|---|---|---|
| **gdal3.js 2.8.1**（GDAL 3.8.4 WASM） | ✅ 官方驱动列表含 HFA，实测可读可写 | 压缩包 **11.6 MB**；解压 42 MB（wasm 26.9 MB + data 11 MB） | **LGPL-2.1-or-later** | 可行，推荐作为唯一候选 |
| @cpp.js/package-gdal-wasm 2.0.0-beta.1 | 未验证 | 解压 53 MB | MIT | beta，体积更大，不建议 |
| @crossbind/port-gdal-wasm 2.0.0-beta.50 | 未验证 | 解压 121 MB | MIT | beta，体积过大，不考虑 |
| geotiff.js | ❌（HFA 不是 TIFF） | — | MIT | 不可用 |
| 自写 HFA 解析器 | 理论上可以 | — | — | 工作量极大（压缩块、金字塔、坐标系统），不建议 |

npm 上未找到可用的独立 HFA/ERDAS 解析库。

---

## 2. 实证结果（gdal3.js 2.8.1）

在 Node 环境中用 `gdal3.js/node` 做了往返验证：

1. 生成 4×3 的 ESRI ASCII Grid（WGS84 经纬度）
2. `gdal_translate -of HFA` → 写出 `sample.img`（21 KB）
3. 重新 `open(sample.img)` 成功
4. `gdalwarp -of GTiff -t_srs EPSG:4326` → 输出 GeoTIFF（602 B）

关键输出：

```
init_ms= 166
driver_count= 128 has_HFA= true
hfa_driver= {"shortName":"HFA","extension":"img",
             "longName":"Erdas Imagine Images (.img)",
             "isReadable":true,"isWritable":true,"isRaster":true}
src_info= {"width":4,"height":3,"srs":null}      # ASCII Grid 未带 .prj
hfa_write_ms= 15 bytes= 21320
img_open_ms= 1
img_info= {"width":4,"height":3,"srs":null}
warp_ms= 17 tif_bytes= 602
POC_OK
```

说明：

- gdal3.js 的 HFA 驱动**同时支持读写**，不只是声明
- 小文件转换开销可忽略；大文件主要是 wasm 下载与内存
- 该 PoC 的 ASCII Grid 没有坐标系，因此 `srs=null`。真实业务 `.img`
  通常内嵌坐标系；若没有，需要像 DXF 一样按经纬度处理或直接报错
- GDAL HFA 文档说明压缩块/缺失块会被正确处理，`CreateCopy` 可写出
  （创建选项 `COMPRESSED=YES`）

---

## 3. 集成方案（如果决定实现）

目标：`.img` 在浏览器端转换为 GeoTIFF，复用现有 `geotiff.js → 单张影像` 渲染管线。

```
.img 文件
  → initGdalJs({ paths: { wasm: <本地 assets 路径> } })
  → Gdal.open([fileOrPath])
  → Gdal.getInfo(dataset)                 # 尺寸 / SRS / 角点
  → Gdal.gdalwarp(dataset, [              # 投影 → 经纬度 + 限制尺寸
        '-of','GTiff','-t_srs','EPSG:4326','-ts',W,H,
        '-co','COMPRESS=DEFLATE'
     ])
  → Gdal.getFileBytes(output)             # Uint8Array
  → new Blob([bytes]) → 现有 loadGeoTiff 流程
```

要点：

1. **按需加载**：`gdal3.js` 只在用户选择 `.img` 时动态导入；
   首次使用前提示「需要下载约 12 MB 解析器」。
2. **输出限制**：先用 `getInfo` 读取尺寸，`-ts` 把长边限制在 4096，
   与现有 GeoTIFF 一致，避免 wasm 内存与 canvas 爆掉。
3. **坐标系**：
   - 有 SRS → `gdalwarp -t_srs EPSG:4326`
   - 无 SRS → 若角点在 ±180/±90 内按经纬度处理，否则明确报错
4. **无 SRS 的推算是近似值**：GDAL 的 `cornerCoordinates` 在无 SRS 时
   只是像素坐标/角点，需要自行判断是否可信。
5. **UI 阻塞**：gdal3.js 支持 worker（`initGdalJs({ useWorker: true })`），
   建议开启，避免大文件转换时界面冻结。
6. **资源托管**：
   - 打包进 `dist`：GitHub Pages 可用，但站点体积 +38 MB；
   - 或从固定版本 CDN（jsDelivr）加载：省体积，但引入外部依赖，
     需要 CSP 与可用性评估。
7. **许可**：gdal3.js 为 **LGPL-2.1-or-later**。动态加载未修改的独立
   wasm/js 资产通常满足 LGPL 要求，但必须：
   - 附带 gdal3.js 许可与来源（版本、仓库地址）
   - 提供 GDAL/Proj/GEOS/SQLite/SpatiaLite/libgeotiff 等组件许可说明
   - 保证用户可以替换该组件（不要把 wasm 静态内联进主 bundle）
   本项目桌面版为 GPL-3.0，与 LGPL-2.1+ 兼容；Web 仓库建议补
   `LICENSE`（GPL-3.0）与 `THIRD_PARTY_NOTICES.md`。

---

## 4. 风险与成本

| 风险 | 说明 | 缓解 |
|---|---|---|
| 首次下载 12 MB / 解压 38 MB | 移动网络体验差 | 明确提示、按需加载、CDN/本地二选一 |
| 大图内存 | wasm + 完整栅格 + canvas | `-ts` 限长边 4096，限制输入文件大小 |
| LGPL 合规 | 许可与源码提供 | 独立资产 + 第三方声明 |
| 无 SRS 的 IMG | 无法可靠定位 | 明确报错或按经纬度处理 |
| JPEG 压缩块 | 需 libjpeg 支持 | gdal3.js 构建已含 JPEG 驱动；用真实样本验证 |
| 依赖升级 | gdal3.js 更新频率 | 锁定 2.8.1，升级时回归 |

预估实现量：**1–2 天**（接入 + 限流 + 错误处理 + 单测/浏览器验证），
不含真实大样本性能调优。

---

## 5. 推荐

**短期（当前建议）**：不加入默认能力。文档与 UI 提示用户先转换：

```bash
# 有 GDAL 的环境
gdalwarp -t_srs EPSG:4326 -of GTiff \
  -co COMPRESS=DEFLATE \
  input.img output.tif
```

- 桌面版 SinianGIS 本身可直接打开 `.img`
- 转换后的 GeoTIFF 在 Web 端已完整支持（含单张影像显示）

**中期（若确有 Web 端直接打开 .img 的需求）**：
按第 3 节实现「可选 IMG 导入」，默认折叠在「关联本地数据」的提示里，
首次使用下载解析器并记录用户确认；同时补齐 LICENSE/第三方声明。

**不建议**：自写 HFA 解析器、引入 beta 的超大 MIT 构建。

---

## 6. 复现实证

临时目录：

```bash
mkdir gdal-research && cd gdal-research
npm init -y
npm install gdal3.js@2.8.1
node poc.cjs   # 见本调研使用的 ASCII → HFA → GTiff 脚本
```

完整脚本：[`docs/research/gdal3-poc.cjs`](research/gdal3-poc.cjs)（已通过 `node --check`）。
PoC 脚本核心调用：

```js
const initGdalJs = require('gdal3.js/node');
const Gdal = await initGdalJs();
const { datasets } = await Gdal.open(['sample.asc']);
const imgOut = await Gdal.gdal_translate(datasets[0], ['-of', 'HFA']);
const imgBytes = await Gdal.getFileBytes(imgOut);
const reopened = await Gdal.open(['sample.img']);
const tifOut = await Gdal.gdalwarp(reopened.datasets[0], [
  '-of', 'GTiff', '-t_srs', 'EPSG:4326', '-ts', '4', '3',
]);
const tifBytes = await Gdal.getFileBytes(tifOut);
```
