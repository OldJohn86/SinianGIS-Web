import { reactive } from 'vue';
import { normalizeProject, type NormalizedProject } from '../types/sj';

/**
 * 多工程状态。
 *
 * 对齐 SinianGIS 的 MainWindow：以工程路径为 key，保存工程与当前选中项。
 * Web 端工程来自用户上传/选择的 .sj 文件，路径用文件名代替。
 */

export interface ProjectState {
  projects: NormalizedProject[];
  activeKey: string | null;
}

export const projectState = reactive<ProjectState>({
  projects: [],
  activeKey: null,
});

let counter = 0;

/** 从 .sj 文本导入一个工程；key 用文件名 + 序号，避免同名冲突 */
export function importProjectFromText(text: string, fileName: string): NormalizedProject {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`不是合法的 JSON：${(e as Error).message}`);
  }
  const title = fileName.replace(/\.sj$/i, '');
  const key = `${title}#${++counter}`;
  const project = normalizeProject(raw, key, title);
  projectState.projects.push(project);
  projectState.activeKey = key;
  return project;
}

/** 加入一个已构造好的工程（用于内置示例） */
export function addProject(project: NormalizedProject): void {
  // 避免示例工程重复叠加
  if (projectState.projects.some((p) => p.key === project.key)) {
    projectState.activeKey = project.key;
    return;
  }
  projectState.projects.push(project);
  projectState.activeKey = project.key;
}

export function closeProject(key: string): void {
  const i = projectState.projects.findIndex((p) => p.key === key);
  if (i < 0) return;
  projectState.projects.splice(i, 1);
  if (projectState.activeKey === key) {
    projectState.activeKey = projectState.projects.length > 0
      ? projectState.projects[Math.min(i, projectState.projects.length - 1)].key
      : null;
  }
}

export function activeProject(): NormalizedProject | null {
  return projectState.projects.find((p) => p.key === projectState.activeKey) ?? null;
}

/** 回写 .sj：保留原有字段结构，只更新图层数组与视点 */
export function serializeProject(project: NormalizedProject): string {
  const raw = { ...project.raw };
  const byKind = (kind: string) =>
    project.layers.filter((l) => l.kind === kind).map((l) => l.path);
  raw.LocalImage = byKind('image');
  raw.LocalTerrain = byKind('terrain');
  raw.ObliquePhotography = byKind('oblique');
  raw.LocalVector = byKind('vector');
  if (project.viewPoints.length > 0) raw.ViewPoints = project.viewPoints;
  return JSON.stringify(raw, null, 2);
}
