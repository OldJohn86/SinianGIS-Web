import { reactive } from 'vue';
import { normalizeProject, sanitizeTitle, type NormalizedProject } from '../types/sj';
import {
  browserStorage,
  loadPersistedProjects,
  savePersistedProjects,
} from './persist';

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

/** 刷新后恢复上次打开的工程（只恢复 .sj JSON，本地文件需重新关联） */
const storage = browserStorage();
const persisted = loadPersistedProjects(storage);
if (persisted.projects.length > 0) {
  console.info(`[SinianGIS-Web] 已从本地存储恢复 ${persisted.projects.length} 个工程`);
}

export const projectState = reactive<ProjectState>({
  projects: persisted.projects,
  activeKey: persisted.activeKey,
});

let counter = 0;

/** 生成不冲突的工程 key（恢复的工程可能已占用同名序号） */
function nextKey(title: string): string {
  let key: string;
  do {
    key = `${title}#${++counter}`;
  } while (projectState.projects.some((p) => p.key === key));
  return key;
}

function persist(): void {
  savePersistedProjects(projectState.projects, projectState.activeKey, storage);
}

/** 外部修改了工程内容（如矢量样式）后主动写回 localStorage */
export function persistProjects(): void {
  persist();
}

/** 从 .sj 文本导入一个工程；key 用文件名 + 序号，避免同名冲突 */
export function importProjectFromText(text: string, fileName: string): NormalizedProject {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`不是合法的 JSON：${(e as Error).message}`);
  }
  const title = fileName.replace(/\.sj$/i, '');
  const key = nextKey(title);
  const project = normalizeProject(raw, key, title);
  projectState.projects.push(project);
  projectState.activeKey = key;
  persist();
  return project;
}

/** 加入一个已构造好的工程（用于内置示例） */
export function addProject(project: NormalizedProject): void {
  // 避免示例工程重复叠加
  if (projectState.projects.some((p) => p.key === project.key)) {
    projectState.activeKey = project.key;
    persist();
    return;
  }
  projectState.projects.push(project);
  projectState.activeKey = project.key;
  persist();
}

/** 重命名工程（只改显示标题，key 不变）；成功返回 true */
export function renameProject(key: string, title: string): boolean {
  const clean = sanitizeTitle(title);
  if (!clean) return false;
  const project = projectState.projects.find((p) => p.key === key);
  if (!project) return false;
  if (project.title === clean) return true;
  project.title = clean;
  persist();
  return true;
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
  persist();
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
