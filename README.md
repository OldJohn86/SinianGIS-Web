# SinianGIS Web

[SinianGIS](https://github.com/OldJohn86/SinianGIS) 的 Web 端：三维地球、多工程、图层树、距离测量。

技术栈：**Vue 3 + TypeScript + Vite + [EarthSDK3](https://github.com/cesiumlab/earthsdk3-code)（Cesium）**。

与桌面端的 C++/OSG 版本是两个独立实现，共享 `.sj` 工程文件格式。

## 快速开始

```bash
npm install
npm run build && npm run preview   # 推荐：生产模式运行
# 或
npm run dev                        # 开发模式（见下方"已知问题"）
```

打开浏览器后点「**打开示例**」即可看到地球。

## 功能

| 功能 | 状态 | 说明 |
|---|---|---|
| 三维地球 + 在线影像 | ✅ | ArcGIS World Imagery |
| 打开 `.sj` 工程 | ✅ | 解析 SinianGIS 的工程 JSON |
| 多工程标签页 | ✅ | 切换 / 关闭 |
| 图层树 | ✅ | 按影像/地形/矢量/倾斜摄影分组 |
| 关联本地数据 | ✅ | 按文件名匹配工程里的本地路径（见下方能力边界） |
| 距离测量 | ⚠️ 未验证 | 左键布点、右键清空；需真实鼠标交互验证 |
| 单元测试 | ✅ | `npm test`（14 项，覆盖 .sj 解析与本地匹配） |

### 本地数据能力边界（重要）

SinianGIS 的 `.sj` 存的是本机绝对路径。点「关联本地数据」选择一个目录后，
按**文件名**匹配。但浏览器能直接处理的数据有限：

| 类型 | 能否加载 | 说明 |
|---|---|---|
| GeoJSON (`.geojson`/`.json`) | ✅ | 直接解析并上图 |
| GeoTIFF (`.tif`) | ❌ | 需要 GDAL，浏览器端不支持 |
| Shapefile (`.shp`) / DXF | ❌ | 需先转 GeoJSON |
| 单张图片 (`.png`/`.jpg`) | ❌ | 没有地理参考，无法定位 |
| 倾斜摄影目录 | ❌ | 需先转 3D Tiles |

不可用的图层会在图层树标注原因，不会静默失败。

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

### ⚠️ 本地路径无法直接加载

SinianGIS 存的是**本机绝对路径**（`C:/...`），浏览器访问不到。本项目的处理：

- **`http(s)://` 路径** → 正常创建图层
- **本地绝对路径** → 在图层树标记「本地」并给出提示，不会静默失败

要让真实工程在 Web 端显示，需要把这些数据放到 HTTP 服务器（或用向导里的文件上传）。

## 已知问题与踩坑记录

### 1. dev 模式下 Cesium 相关包预构建失败

`npm run dev` 可能报 `No matching export in @cesium/engine` 或
`does not provide an export named 'default'`（fast-deep-equal / mersenne-twister / urijs 等）。

**原因**：`earthsdk3` 的传递依赖里有多个 CJS 包，Vite 的 esbuild 预构建处理不完整。
逐个补 `optimizeDeps.include` 是打地鼠，修不完。

**现状**：`vite.config.ts` 已排除 `cesium` 并预构建 `earthsdk3*`，**生产构建（`npm run build`）完全正常**。
若要用 dev 模式，需继续补 `optimizeDeps.include`。

### 2. Cesium ion token 过期导致 401

`earthsdk3-cesium` 包里硬编码了一个 Cesium ion token，已在 2026-04 前后过期。
每次启动会请求 `api.cesium.com` 并得到 401。

**处理**：`src/core/cesiumIon.ts` 在创建视口前清空 token（减少无效请求）。
但 Cesium Viewer 仍会尝试默认首层影像，**这条 401 无法从应用层完全消除**。

**影响**：无。我们的影像来自自己的 ArcGIS 源，地球正常显示。

### 3. `ESObjectsManager` 必须传 Viewer 实现类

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
