# SinianGIS Web

[SinianGIS](https://github.com/OldJohn86/SinianGIS) 的 Web 端：三维地球、多工程、图层树、距离测量。

**在线地址**：<https://oldjohn86.github.io/SinianGIS-Web/>

技术栈：**Vue 3 + TypeScript + Vite + [EarthSDK3](https://github.com/cesiumlab/earthsdk3-code)（Cesium）**。

与桌面端的 C++/OSG 版本是两个独立实现，共享 `.sj` 工程文件格式。

## 快速开始

```bash
npm install

# 开发模式（已用真实浏览器验证：地球渲染 + 视点跳转正常）
npm run dev

# 生产模式
npm run build && npm run preview
```

打开浏览器后点「**打开示例**」即可看到地球。

## 部署

`npm run build` 产出纯静态的 `dist/`，可放到任意静态服务器。
默认 `base=/`；设置环境变量 `VITE_BASE=./` 会生成相对路径产物（见下方 Pages 配置）。

**GitHub Pages（已上线自动部署）**

线上地址：<https://oldjohn86.github.io/SinianGIS-Web/>

仓库自带 `.github/workflows/deploy.yml`，推送到 `main` 后会自动执行
`npm test` → `npm run build` → 部署。仓库 Pages 的 Source 已设为
**GitHub Actions**，也可以手动运行 workflow。

构建使用相对路径（`VITE_BASE=./`），项目站点
`https://<user>.github.io/<repo>/` 和用户站点 `https://<user>.github.io/`
都适用。

**Vercel / Netlify**

- Build command：`npm run build`
- Output directory：`dist`

**部署后的限制**：`.sj` 里记录的是本机绝对路径（`C:/...`），浏览器访问不到；
需要把数据放到 HTTP 服务，或在页面里用「关联本地数据」现场选择文件。

### 分享链接

在地址后加 `?sj=<工程 URL>` 可直接打开在线工程：

```text
https://example.com/sinian/?sj=https%3A%2F%2Fexample.com%2Fdata%2Fdemo.sj
```

- 只接受 `http(s)`，拒绝 `javascript:`/`data:` 与带用户名密码的 URL
- 目标服务器需要允许 CORS（浏览器 `fetch` 限制）
- 同一 URL 刷新后不会重复打开（工程原始 JSON 里记录 `SourceUrl`）
- 工程里引用的图层同样要是可访问的 `http(s)` 地址

## 功能

| 功能 | 状态 | 说明 |
|---|---|---|
| 三维地球 + 在线影像 | ✅ | ArcGIS World Imagery |
| 打开 `.sj` 工程 | ✅ | 解析 SinianGIS 的工程 JSON，可一次选择多个文件；无效条目/重复路径/无效视点会提示，重复路径自动去重 |
| 分享链接 | ✅ | `?sj=<url>` 直接打开在线工程（http/https，需 CORS；同一链接不重复导入） |
| 多工程标签页 | ✅ | 切换 / 关闭；双击标题内联重命名（Esc 取消，同步最近列表） |
| 关闭确认 | ✅ | 关闭工程前弹窗确认，可勾选「不再提示」；工程仍保留在最近列表 |
| 图层树 | ✅ | 按影像/地形/矢量/倾斜摄影分组；搜索命中片段高亮、视点可按名称排序、全部显示/隐藏、全部折叠/展开、按类型定位全部图层 |
| 在线底图 | ✅ | 无 / 影像 / 街道 / 地形 / 深色（ArcGIS），独立于工程图层，切换工程不丢失 |
| 在线地形 | ✅ | 可选 Cesium World Terrain（需 ion Access Token，存于 localStorage）；工具栏「Token」按钮可查看/更换/清除；就绪后可解锁贴地测量 |
| 图层显隐 | ✅ | 单个图层或整组切换显示/隐藏；未加载图层禁用 |
| 状态栏读数 | ✅ | 鼠标位置实时显示经纬度/高程 |
| 图层定位 | ✅ | 双击图层飞到其范围（GeoJSON 按包围盒，影像按 rectangle）；定位后切换为 Map 导航模式 |
| 图层样式 | ✅ | 矢量：线色/线宽/填充色/透明度/属性标注；影像：透明度；写入 `.sj` 扩展字段 `WebStyles` |
| 拖拽打开 | ✅ | 把 `.sj` 文件直接拖进窗口即可打开，支持一次拖入多个并合并提示 |
| 工程持久化 | ✅ | 刷新后恢复标签页/场景/视点；最多 20 个工程，存于 localStorage |
| 最近工程 | ✅ | 关闭标签页后记住最近 10 个工程，可从工具栏下拉重新打开 |
| **视点恢复** | ✅ | 打开工程自动飞到 `.sj` 里保存的视点；图层树中点击视点可跳转 |
| **视点管理** | ✅ | 保存当前视角；图层树中可重命名/删除视点；变更写回 `.sj` 并持久化（应用视点为静态视角） |
| **导出 `.sj`** | ✅ | 下载当前工程，保留原始字段结构 |
| 关联本地数据 | ✅ | 支持 GeoJSON、Shapefile、KML/KMZ、DXF 与 GeoTIFF（见下方能力边界） |
| 在线矢量 | ✅ | `.sj` 中 http(s) 的 KML/KMZ 自动 fetch 解析为 GeoJSON（目标服务器需允许 CORS） |
| 测量工具 | ✅ | 距离与面积（面积含周长）：左键布点、撤销上一点、右键清空；单位可切 m/km、m²/km²/亩/公顷；工具栏与球面标签同步；支持贴地（需高程地形）；可导出 GeoJSON / CSV / KML |
| 单元测试 | ✅ | `npm test`（275 项，覆盖 .sj 解析与校验提示、本地/在线 KML/KMZ、Shapefile/DXF 解析、IMG 提示、视点换算/写回/排序、持久化/最近工程/偏好/地形与 ion token、坐标/包围盒合并、底图、样式/标注/透明度、搜索过滤与命中高亮、分享链接、距离/面积/周长/单位、测量 GeoJSON/CSV/KML、标题校验、图层 id） |

### 本地数据能力边界

点「关联本地数据」选目录后，按**文件名**匹配 `.sj` 里的本地路径：

| 类型 | 能否加载 | 说明 |
|---|---|---|
| GeoJSON (`.geojson`/`.json`) | ✅ | 直接解析上图 |
| **Shapefile (`.shp`)** | ✅ | shpjs 解析；按同名自动匹配 `.dbf`/`.prj`/`.cpg` |
| **KML (`.kml`)** | ✅ | @tmcw/togeojson 解析（点/线/面与名称属性） |
| **KMZ (`.kmz`)** | ✅ | fflate 内存解压后按 KML 解析（取 doc.kml 或第一个 .kml） |
| **GeoTIFF (`.tif`/`.tiff`)** | ✅ | geotiff.js 解析 → 转 PNG → 单张影像显示 |
| ERDAS IMG (`.img`) | ❌ | 浏览器端需 GDAL-WASM；可行性见 [调研文档](docs/ERDAS_IMG_RESEARCH.md)，优先转 GeoTIFF |
| **DXF (`.dxf`)** | ✅ | dxf-parser 解析点/线/圆/多段线等；CAD 坐标直接按经纬度使用，超出 ±180/±90 会报错 |
| 单张图片 (`.png`/`.jpg`) | ❌ | 运行期无地理参考（GeoTIFF 自带参考，所以可用） |
| 倾斜摄影目录 | ❌ | 需先转 3D Tiles |

**GeoTIFF 的限制**（实测确认）：
- 只显示**第 1 个影像**，单张整图；不做金字塔 LOD，大图会偏糊
- 必须是**经纬度坐标**（EPSG:4326）；投影坐标（UTM/WebMercator）会明确报错，不做重投影
- 超过 4096px 会被缩放至 4096，避免爆显存
- `.sj` 里的**地形**（`LocalTerrain`）用 GeoTIFF 时只能作为影像叠加，**不产生真实高程**

**ERDAS IMG 的注意事项**：
- Web 端暂不集成（需 ~11.6 MB 的 GDAL-WASM，可行性见 [调研文档](docs/ERDAS_IMG_RESEARCH.md)）
- 请先在有 GDAL 的环境转换：

```bash
gdalwarp -t_srs EPSG:4326 -of GTiff -co COMPRESS=DEFLATE input.img output.tif
```

**Shapefile 的注意事项**：
- 需要把同目录的 `.dbf`（属性）和 `.prj`（坐标系）一起选进来，按文件名（大小写不敏感）自动匹配
- 有 `.prj` 时会从投影坐标反算到 WGS84；没有 `.prj` 则按经纬度直接使用
- 目前渲染为默认样式的 GeoJSON，不读取 SinianGIS 的矢量样式

### 调试句柄

浏览器控制台可用 `window.__sinian`：

```js
__sinian.getCamera()        // { lon, lat, height, pitch }
__sinian.gotoViewPoint('名字')  // 跳到某个视点
__sinian.measure            // 测量控制器（points / distance / summary()）
__sinian.objm               // EarthSDK3 的对象管理器
```

## `.sj` 工程格式

SinianGIS（`SceneProject3D::write`）写出的 JSON：

```json
{
  "LocalImage": ["C:/data/a.tif"],
  "LocalTerrain": ["C:/data/b.tif"],
  "ObliquePhotography": ["C:/data/osgbDir"],
  "LocalVector": ["C:/data/c.shp"],
  "ViewPoints": [
    { "name": "图层名",
      "vp": { "focalPointX": 0, "focalPointY": 0, "focalPointZ": 0,
              "heading": 0, "pitch": -90, "range": 10000000 } }
  ]
}
```

### Web 端扩展字段 `WebStyles`

Web 端把矢量样式写在这个可选字段里（以图层原始路径为 key）：

```json
{
  "LocalImage": ["C:/data/a.tif"],
  "LocalVector": ["C:/data/c.shp"],
  "WebStyles": {
    "C:/data/c.shp": {
      "strokeHex": "#ff3b30", "strokeWidth": 2,
      "fillHex": "#ff3b30", "alpha": 1,
      "labelField": "NAME", "labelSize": 14
    },
    "C:/data/a.tif": { "opacity": 0.6 }
  }
}
```

桌面版 SinianGIS 只读取它认识的字段，会忽略 `WebStyles`，不影响打开；
Web 端重新打开或从 localStorage 恢复时会重新应用这些样式。

### ⚠️ 本地路径无法直接加载

SinianGIS 存的是**本机绝对路径**（`C:/...`），浏览器访问不到。本项目的处理：

- **`http(s)://` 路径** → 正常创建图层
- **本地绝对路径** → 在图层树标记「本地」并给出提示，不会静默失败

要让真实工程在 Web 端显示，需要把这些数据放到 HTTP 服务器（或用向导里的文件上传）。

## 已知问题与踩坑记录

### 1. dev 模式依赖预构建（已解决）

早期 `npm run dev` 会报两类错：

- `No matching export in @cesium/engine for import "AttributeCompression"` 等 65 项
- `does not provide an export named 'default'`（`fast-deep-equal`、`mersenne-twister`、
  `urijs`、`grapheme-splitter`、`bitmap-sdf`、`lerc`、`nosleep.js` 等 CJS 包）

**原因**：

1. `cesium@1.145` 的依赖写的是 `@cesium/engine: ^26.3.0`，npm 会装到 **26.5.0**
   （对应更新的 Cesium），而 26.5.0 删掉了旧版仍在 re-export 的十几个内部符号。
   生产构建的 Rollup 对未使用的 re-export 宽容，dev 的 esbuild 预构建直接报错。
2. `earthsdk3` 的部分传递依赖是 CJS，必须预构建成 ESM 才能被浏览器加载。

**解决**：

- `package.json` 用 `overrides` 把 `@cesium/engine` 钉在 `26.3.0`、
  `@cesium/widgets` 钉在 `16.2.0`
- `vite.config.ts` 预构建全部依赖（不再排除 `cesium`），并把上述 CJS 包显式列入
  `optimizeDeps.include`

**升级 `cesium` / `earthsdk3*` 后**若再现同类报错，先核对 engine/widgets 版本是否匹配，
再按报错包名补 `optimizeDeps.include`。

### 2. Cesium ion token 过期导致 401

`earthsdk3-cesium` 包里硬编码了一个 Cesium ion token，已在 2026-04 前后过期。
每次启动会请求 `api.cesium.com` 并得到 401。

**处理**：`src/core/cesiumIon.ts` 在创建视口前清空 token（减少无效请求）。
但 Cesium Viewer 仍会尝试默认首层影像，**这条 401 无法从应用层完全消除**。

**影响**：无。我们的影像来自自己的 ArcGIS 源，地球正常显示。

### 3. EarthSDK 的 `imageriesManager add error` 警告

创建 `ESImageryLayer` 时控制台会出现一次
`imageriesManager add error: has already added!`。这是 EarthSDK 内部的重复
添加检查，首次打开工程（非持久化恢复）同样出现，影像显示不受影响，可忽略。

### 4. 工程持久化不包含本地文件

刷新后工程标签页、视点、在线图层会自动恢复；但浏览器不允许页面长期持有
本地文件句柄，`.sj` 里引用的本地路径需要重新点「关联本地数据」选择目录，
图层树会给出提示。

### 5. `ESObjectsManager` 必须传 Viewer 实现类

```ts
import { ESCesiumViewer } from 'earthsdk3-cesium';
const objm = new ESObjectsManager(ESCesiumViewer);   // 漏了参数会报：
// "没有找到类型为ESCesiumViewer的Viewer构造器!"
```

## 目录结构

```
src/
  App.vue                  主界面（地球容器 + 工具栏 + 标签页 + 图层树）
  components/
    Toolbar.vue            工具栏
    TabBar.vue             多工程标签页
    LayerTree.vue          分组图层树
  core/
    projectStore.ts        多工程状态（对齐 MainWindow 的 projectMap）
    sceneBridge.ts         .sj 图层 → EarthSDK3 场景对象
    measure.ts             距离测量
    demoProject.ts         内置示例工程
    cesiumIon.ts           禁用过期的 ion token
  types/
    sj.ts                  .sj 类型定义与解析
```

## 与桌面端的关系

| | SinianGIS（桌面） | SinianGIS Web（本项目） |
|---|---|---|
| 语言/引擎 | C++ / Qt / OSG / osgEarth | TypeScript / Vue / Cesium |
| 平台 | Windows | 浏览器 |
| 数据 | `.sj` + 本地文件 | `.sj` + HTTP 资源 |
| 共同点 | **`.sj` 工程格式** | |
