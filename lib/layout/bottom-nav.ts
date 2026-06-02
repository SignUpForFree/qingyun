/** 底栏内容区高度（与 BottomNav.tsx 一致） */
export const BOTTOM_NAV_HEIGHT_PX = 52;

/** fixed 输入栏 / AppShell 底栏避让 */
export const BOTTOM_NAV_OFFSET_CSS = `calc(${BOTTOM_NAV_HEIGHT_PX}px + env(safe-area-inset-bottom, 0px))`;
