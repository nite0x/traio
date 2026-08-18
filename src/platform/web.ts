import type { PlatformAdapter } from "./types";

export const webPlatform: PlatformAdapter = {
  isDesktop: false,
  async getApiBase() {
    return import.meta.env.VITE_API_BASE ?? "";
  },
  async getApiToken() {
    return import.meta.env.VITE_API_TOKEN ?? "";
  },
  async startWindowDrag() {
    // The browser owns its window chrome.
  },
  async openExternal(url) {
    window.open(url, "_blank", "noopener,noreferrer");
  },
};
