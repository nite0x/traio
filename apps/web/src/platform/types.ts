export interface PlatformAdapter {
  readonly isDesktop: boolean;
  getApiBase(): Promise<string>;
  getApiToken(): Promise<string>;
  startWindowDrag(): Promise<void>;
  openExternal(url: string): Promise<void>;
}
