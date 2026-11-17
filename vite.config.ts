import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import cesium from 'vite-plugin-cesium-base';

export default defineConfig({
  plugins: [vue(), cesium()],
  server: {
    host: true,
    port: 5173,
  },
  // Cesium 内部有大量深路径/非 ESM 导出，预构建会报 "No matching export"，
  // 所以只排除 cesium。earthsdk3* 是正常的 ESM 产物，必须让 Vite 预构建，
  // 否则其 CJS 依赖（如 fast-deep-equal）会因缺少 default 导出而失败。
  optimizeDeps: {
    exclude: ['cesium'],
    // 部分运维依赖是 CJS（fast-deep-equal、mersenne-twister 等），
    // 显式让 Vite 预构建成 ESM，否则浏览器会报 "does not provide an export named 'default'"
    include: [
      'earthsdk3',
      'earthsdk3-cesium',
      'fast-deep-equal',
      'mersenne-twister',
    ],
  },
});
