"use client";

import { BottomNav } from "./BottomNav";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  KeyboardInsetProvider,
  useMobileKeyboard,
} from "@/lib/util/keyboard-inset-context";

interface AppShellProps {
  children: React.ReactNode;
  hideNav?: boolean;
}

function shouldHideNav(pathname: string): boolean {
  const prefixes = ["/chat", "/onboarding", "/fortune", "/feedback", "/profile", "/mp/login"];
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

function isChatRoute(pathname: string): boolean {
  return pathname === "/chat" || pathname.startsWith("/chat/");
}

function AppShellInner({ children }: AppShellProps) {
  const pathname = usePathname();
  const { keyboardOpen, focusedEditable } = useMobileKeyboard();
  const hideNav = shouldHideNav(pathname);
  const chatRoute = isChatRoute(pathname);
  const keyboardHidesNav =
    chatRoute && (keyboardOpen || focusedEditable != null);
  const showBottomNav = !hideNav && !keyboardHidesNav;

  return (
    <div
      className={
        chatRoute
          ? "flex h-[100dvh] max-h-[100dvh] flex-col overflow-hidden"
          : "flex min-h-[100dvh] flex-col"
      }
    >
      <main
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          chatRoute && "h-full overflow-hidden",
          chatRoute &&
            showBottomNav &&
            "md:pb-[calc(52px+env(safe-area-inset-bottom,0px))]",
        )}
        style={
          showBottomNav && !chatRoute
            ? { paddingBottom: "calc(52px + env(safe-area-inset-bottom, 0px))" }
            : undefined
        }
      >
        {children}
      </main>
      {showBottomNav && <BottomNav />}
    </div>
  );
}

export function AppShell({ children }: AppShellProps) {
  return (
    <KeyboardInsetProvider>
      <AppShellInner>{children}</AppShellInner>
    </KeyboardInsetProvider>
  );
}
