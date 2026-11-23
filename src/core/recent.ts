import { normalizeProject } from '../types/sj';
import type { StorageLike } from './persist';

/**
 * 最近关闭的工程。
 *
 * 与"打开中的工程"分开保存：关闭标签页后仍可从这里重新打开，
 * 不必重新选择 .sj 文件。只保存原始 JSON，本地文件仍需重新关联。
 */

export const RECENT_STORAGE_KEY = 'sinian-gis-web.recent.v1';
export const MAX_RECENT = 10;

export interface RecentEntry {
  title: string;
  /** 原始 .sj JSON */
  raw: unknown;
}

interface RecentState {
  version: 1;
  entries: RecentEntry[];
}

/** 同一个工程按原始 JSON 判断（标题可能被重命名过） */
function sameEntry(a: RecentEntry, b: RecentEntry): boolean {
  return JSON.stringify(a.raw) === JSON.stringify(b.raw);
}

/** 读取最近列表；坏数据/版本不符时返回空数组 */
export function loadRecent(storage: StorageLike | null | undefined): RecentEntry[] {
  if (!storage) return [];
  let data: Partial<RecentState>;
  try {
    const text = storage.getItem(RECENT_STORAGE_KEY);
    if (!text) return [];
    data = JSON.parse(text) as Partial<RecentState>;
  } catch {
    return [];
  }
  if (!data || data.version !== 1 || !Array.isArray(data.entries)) return [];

  const out: RecentEntry[] = [];
  for (const entry of data.entries) {
    if (!entry || typeof entry.title !== 'string' || !entry.raw || typeof entry.raw !== 'object') {
      continue;
    }
    // 用与正常导入相同的校验，避免把损坏工程放进菜单
    try {
      normalizeProject(entry.raw, 'recent', entry.title);
    } catch {
      continue;
    }
    const clean = { title: entry.title.slice(0, 60), raw: entry.raw };
    if (out.some((e) => sameEntry(e, clean))) continue;
    out.push(clean);
    if (out.length >= MAX_RECENT) break;
  }
  return out;
}

/** 把工程放到列表最前（同工程去重），最多保留 MAX_RECENT 条 */
export function addRecent(
  entries: RecentEntry[],
  title: string,
  raw: unknown,
): RecentEntry[] {
  const entry: RecentEntry = { title: title.slice(0, 60), raw };
  return [entry, ...entries.filter((e) => !sameEntry(e, entry))].slice(0, MAX_RECENT);
}

/** 工程重命名后同步最近列表里的标题（按原始 JSON 匹配） */
export function renameRecent(
  entries: RecentEntry[],
  raw: unknown,
  title: string,
): RecentEntry[] {
  const target = JSON.stringify(raw);
  const clean = title.slice(0, 60);
  let changed = false;
  const next = entries.map((entry) => {
    if (JSON.stringify(entry.raw) !== target) return entry;
    if (entry.title === clean) return entry;
    changed = true;
    return { ...entry, title: clean };
  });
  return changed ? next : entries;
}

/** 写回 localStorage；失败时静默忽略 */
export function saveRecent(
  entries: RecentEntry[],
  storage: StorageLike | null | undefined,
): void {
  if (!storage) return;
  try {
    const state: RecentState = { version: 1, entries: entries.slice(0, MAX_RECENT) };
    storage.setItem(RECENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}
