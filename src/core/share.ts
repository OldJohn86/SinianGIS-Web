import type { NormalizedProject } from '../types/sj';

/**
 * 分享链接：通过 `?sj=<url>` 打开在线 .sj 工程。
 *
 * 安全限制：
 *   - 只接受 http(s)，拒绝 javascript:/data: 等伪协议
 *   - 拒绝带用户名/密码的 URL，避免钓鱼
 *   - 目标服务器必须允许 CORS（浏览器 fetch 的限制）
 */

export interface ShareParams {
  /** 合法的 http(s) URL；无参数或非法时为 null */
  sjUrl: string | null;
}

/** 校验分享 URL；第二个参数用于把相对路径转成绝对 URL（测试时显式传入） */
export function sanitizeShareUrl(raw: string | null, base?: string): string | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  try {
    const url = new URL(text, base ?? 'http://localhost/');
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** 从 location.search 读取 ?sj=... */
export function parseShareParams(search: string, base?: string): ShareParams {
  try {
    const url = new URLSearchParams(search).get('sj');
    return { sjUrl: sanitizeShareUrl(url, base) };
  } catch {
    return { sjUrl: null };
  }
}

/** 从 URL 取文件名作为工程标题；没有扩展名时补 .sj */
export function fileNameFromUrl(url: string): string {
  let name = 'shared.sj';
  try {
    const path = new URL(url, 'http://localhost/').pathname;
    const last = path.substring(path.lastIndexOf('/') + 1);
    if (last) name = decodeURIComponent(last);
  } catch {
    /* 用默认名 */
  }
  if (!name) name = 'shared.sj';
  return /\.sj$/i.test(name) ? name : `${name}.sj`;
}

/** 已经导入过同一个分享 URL 的工程（避免刷新后重复打开） */
export function findSharedProject(
  projects: NormalizedProject[],
  url: string,
): NormalizedProject | null {
  for (const project of projects) {
    const raw = project.raw as { SourceUrl?: unknown };
    if (raw && typeof raw === 'object' && raw.SourceUrl === url) return project;
  }
  return null;
}
