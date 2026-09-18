export const ALPACA_ENDPOINTS = {
  paper: "https://paper-api.alpaca.markets",
  live: "https://api.alpaca.markets",
};

export function alpacaEnvironment(url: string): "paper" | "live" | "custom" {
  const normalized = url.trim().replace(/\/+$/, "");
  if (normalized === ALPACA_ENDPOINTS.paper) return "paper";
  if (normalized === ALPACA_ENDPOINTS.live) return "live";
  return "custom";
}

export const environmentLabel = { paper: "模拟盘", live: "实盘", custom: "自定义连接" };

// Both APIs require credentials to be replaced together; two blanks preserve the saved pair.
export function validCredentialPair(first: string, second: string, saved: boolean): boolean {
  return Boolean(first.trim() && second.trim()) || (!first.trim() && !second.trim() && saved);
}

export function validBrokerURL(raw: string, callback = false): boolean {
  try {
    const url = new URL(raw.trim());
    return (callback ? url.protocol === "https:" : ["http:", "https:"].includes(url.protocol))
      && !url.username && !url.password && !url.hash && (callback || !url.search);
  } catch { return false; }
}

export function maskedBrokerAccount(id?: string): string {
  return id ? `•••• ${id.slice(-4)}` : "等待识别账户";
}
