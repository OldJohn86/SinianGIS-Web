/** 搜索命中高亮（纯函数，便于单测） */

export interface HighlightSegment {
  text: string;
  /** 是否命中搜索词 */
  match: boolean;
}

/**
 * 把文本按搜索词切成若干段，命中的段标记 match=true。
 * 大小写不敏感；空查询返回整段未命中。
 */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const q = query.trim();
  if (!q || !text) return [{ text, match: false }];

  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const segments: HighlightSegment[] = [];
  let index = 0;

  while (index < text.length) {
    const hit = lowerText.indexOf(lowerQuery, index);
    if (hit < 0) {
      segments.push({ text: text.slice(index), match: false });
      break;
    }
    if (hit > index) {
      segments.push({ text: text.slice(index, hit), match: false });
    }
    segments.push({ text: text.slice(hit, hit + q.length), match: true });
    index = hit + q.length;
  }

  return segments.length > 0 ? segments : [{ text, match: false }];
}
