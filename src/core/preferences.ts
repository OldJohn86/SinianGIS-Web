import type { StorageLike } from './persist';

/** 关闭工程前的确认开关（默认开启） */
export const CONFIRM_CLOSE_KEY = 'sinian-gis-web.confirmClose.v1';

export function shouldConfirmClose(storage: StorageLike | null | undefined): boolean {
  try {
    return storage?.getItem(CONFIRM_CLOSE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setConfirmClose(
  storage: StorageLike | null | undefined,
  enabled: boolean,
): void {
  try {
    storage?.setItem(CONFIRM_CLOSE_KEY, enabled ? '1' : '0');
  } catch {
    /* 隐私模式等，忽略 */
  }
}
