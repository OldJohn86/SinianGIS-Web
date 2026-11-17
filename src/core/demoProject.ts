import { normalizeProject, type NormalizedProject } from '../types/sj';

/**
 * 内置示例工程。
 *
 * SinianGIS 的 .sj 里存的是本机绝对路径（C:/...），Web 端访问不到，
 * 所以新用户打开工程常常"什么都看不到"。这里提供一个用在线影像的示例，
 * 用于验证地球/图层树/测量链路是否正常。
 */
const DEMO_RAW = {
  LocalImage: [
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  ],
  LocalTerrain: [],
  ObliquePhotography: [],
  LocalVector: [],
  ViewPoints: [],
};

export function createDemoProject(): NormalizedProject {
  return normalizeProject(DEMO_RAW, 'demo#0', '示例工程（在线影像）');
}
