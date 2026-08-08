export interface PlatformAdapter {
  readonly isDesktop: boolean;
  getApiToken(): Promise<string>;
  startWindowDrag(): Promise<void>;
  openExternal(url: string): Promise<void>;
}
