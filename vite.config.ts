import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import cesium from 'vite-plugin-cesium-base';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    // 静态部署路径：根路径用默认 "/"；GitHub Pages 项目站点需要
    // /<repo>/，由 VITE_BASE 环境变量传入（见 .github/workflows/deploy.yml）。
    base: env.VITE_BASE || '/',
    plugins: [vue(), cesium()],
    server: {
      host: true,
      port: 5173,
    },
    // 全部依赖都预构建成 ESM。
    //
    // 注意 `package.json` 的 overrides 把 @cesium/engine 钉在 26.3.0：
    // cesium@1.145 的依赖写的是 ^26.3.0，npm 默认会装到 26.5.0（对应更新的
    // Cesium），而 26.5.0 删掉了旧版本仍在 re-export 的内部符号
    // （AttributeCompression、各 *GeometryLibrary 等）。生产构建的 Rollup
    // 对未使用的 re-export 较宽容，dev 的 esbuild 预构建则直接报
    // "No matching export in @cesium/engine"。升级 cesium 时请同步核对两者。
    optimizeDeps: {
      exclude: [],
      // 部分传递依赖是 CJS（fast-deep-equal、mersenne-twister、urijs 等），
      // 显式让 Vite 预构建成 ESM，否则浏览器会报 "does not provide an export named 'default'"
      include: [
        'earthsdk3',
        'earthsdk3-cesium',
        'fast-deep-equal',
        'mersenne-twister',
        'urijs',
        'grapheme-splitter',
        'bitmap-sdf',
        'lerc',
        'nosleep.js',
        'shpjs',
        '@tmcw/togeojson',
        'dxf-parser',
        'fflate',
      ],
    },
  };
});
