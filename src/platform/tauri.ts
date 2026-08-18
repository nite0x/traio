import type { PlatformAdapter } from "./types";

export const tauriPlatform: PlatformAdapter = {
  isDesktop: true,
  async getApiBase() {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string>("api_base");
  },
  async getApiToken() {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string>("api_token");
  },
  async startWindowDrag() {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().startDragging();
  },
  async openExternal(url) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  },
};
