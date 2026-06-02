/** 重新视为「跟随流式」需贴底的距离（比跟随判定更严，避免底部附近上滑仍被拽回） */
export const STREAM_FOLLOW_REATTACH_PX = 20;

export function distanceFromBottom(root: HTMLElement): number {
  return root.scrollHeight - root.scrollTop - root.clientHeight;
}

export function isAtStreamFollowBottom(root: HTMLElement | null): boolean {
  if (!root) return true;
  return distanceFromBottom(root) <= STREAM_FOLLOW_REATTACH_PX;
}

/**
 * 根据滚动位置更新是否跟随流式输出。
 * - scrollTop 变小 → 用户在上滑，立即脱离跟随
 * - 仅当再次贴到最底（≤ REATTACH_PX）才恢复跟随
 */
export function nextStreamFollowState(
  root: HTMLElement,
  lastScrollTop: number,
  wasFollowing: boolean,
): { follow: boolean; scrollTop: number } {
  const scrollTop = root.scrollTop;
  if (scrollTop < lastScrollTop - 1) {
    return { follow: false, scrollTop };
  }
  if (isAtStreamFollowBottom(root)) {
    return { follow: true, scrollTop };
  }
  void wasFollowing;
  return { follow: false, scrollTop };
}
