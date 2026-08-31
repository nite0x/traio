import type { PlatformAdapter } from "./types";

const BACKEND_READY_TIMEOUT_MS = 30_000;
const BACKEND_RETRY_INTERVAL_MS = 200;

async function waitForBackendValue(command: "api_base" | "api_token"): Promise<string> {
  const { invoke } = await import("@tauri-apps/api/core");
  const deadline = Date.now() + BACKEND_READY_TIMEOUT_MS;
  let lastError: unknown;

  do {
    try {
      const value = (await invoke<string>(command)).trim();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => window.setTimeout(resolve, BACKEND_RETRY_INTERVAL_MS));
  } while (Date.now() < deadline);

  throw lastError ?? new Error("Traio 服务初始化超时");
}

export const tauriPlatform: PlatformAdapter = {
  isDesktop: true,
  getApiBase: () => waitForBackendValue("api_base"),
  getApiToken: () => waitForBackendValue("api_token"),
  async startWindowDrag() {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().startDragging();
  },
  async openExternal(url) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  },
};
