import type { PlatformAdapter } from "./types";
import { tauriPlatform } from "./tauri";
import { webPlatform } from "./web";

const hasTauriRuntime = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const platform: PlatformAdapter = hasTauriRuntime ? tauriPlatform : webPlatform;
export const isDesktop = platform.isDesktop;

export function getApiToken() {
  return platform.getApiToken();
}

export function getApiBase() {
  return platform.getApiBase();
}

export function startWindowDrag() {
  return platform.startWindowDrag();
}

export function openExternal(url: string) {
  return platform.openExternal(url);
}

export const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true" ||
  (!isDesktop && !import.meta.env.VITE_API_BASE && import.meta.env.VITE_DEMO_MODE !== "false");
