import { normalizeProject, type NormalizedProject } from '../types/sj';

/**
 * 工程持久化（localStorage）。
 *
 * 只保存 .sj 的原始 JSON 与标签页状态；**不保存**用户关联的本地文件
 * （浏览器安全模型不允许页面长期持有本地文件句柄），刷新后需要重新
 * 点「关联本地数据」选择目录。
 */

export const STORAGE_KEY = 'sinian-gis-web.projects.v1';
export const MAX_PROJECTS = 20;

/** 方便测试注入假存储 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface PersistedProject {
  key: string;
  title: string;
  /** 原始 .sj JSON */
  raw: unknown;
}

interface PersistedState {
  version: 1;
  activeKey: string | null;
  projects: PersistedProject[];
}

export interface PersistedProjects {
  projects: NormalizedProject[];
  activeKey: string | null;
}

const EMPTY: PersistedProjects = { projects: [], activeKey: null };

/** 浏览器 localStorage；隐私模式/被禁用时返回 null，不抛错 */
export function browserStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * 读取上次保存的工程。
 *
 * 任何损坏数据都静默丢弃：工程文件里可能出现手工编辑/旧版本数据，
 * 不能因为一条坏记录导致整个页面打不开。
 */
export function loadPersistedProjects(storage: StorageLike | null | undefined): PersistedProjects {
  if (!storage) return EMPTY;
  let data: Partial<PersistedState>;
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (!text) return EMPTY;
    data = JSON.parse(text) as Partial<PersistedState>;
  } catch {
    return EMPTY;
  }
  if (!data || data.version !== 1 || !Array.isArray(data.projects)) return EMPTY;

  const projects: NormalizedProject[] = [];
  const seen = new Set<string>();
  for (const item of data.projects.slice(-MAX_PROJECTS)) {
    if (!item || typeof item.key !== 'string' || typeof item.title !== 'string') continue;
    if (item.raw == null) continue;
    if (seen.has(item.key)) continue;
    try {
      projects.push(normalizeProject(item.raw, item.key, item.title));
      seen.add(item.key);
    } catch {
      /* 单条损坏，跳过 */
    }
  }

  if (projects.length === 0) return EMPTY;
  const activeKey = typeof data.activeKey === 'string'
    && projects.some((p) => p.key === data.activeKey)
    ? data.activeKey
    : projects[projects.length - 1].key;
  return { projects, activeKey };
}

/** 保存工程列表与当前标签页；写失败（配额/隐私模式）时静默忽略 */
export function savePersistedProjects(
  projects: NormalizedProject[],
  activeKey: string | null,
  storage: StorageLike | null | undefined,
): void {
  if (!storage) return;
  const payload: PersistedState = {
    version: 1,
    activeKey,
    projects: projects.slice(-MAX_PROJECTS).map((p) => ({
      key: p.key,
      title: p.title,
      raw: p.raw,
    })),
  };
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* 配额不足等，忽略 */
  }
}

/** 清空持久化数据 */
export function clearPersistedProjects(storage: StorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
