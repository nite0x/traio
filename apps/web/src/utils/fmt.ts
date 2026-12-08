export const fmt = {
  currency: (v?: number | null, currency = "USD", options?: { signed?: boolean; compact?: boolean }) => {
    if (v == null || Number.isNaN(v)) return "—";
    const formatted = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      notation: options?.compact ? "compact" : "standard",
      minimumFractionDigits: options?.compact ? 0 : 2,
      maximumFractionDigits: options?.compact ? 1 : 2,
    }).format(Math.abs(v));
    if (!options?.signed) return v < 0 ? `−${formatted}` : formatted;
    return `${v >= 0 ? "+" : "−"}${formatted}`;
  },

  percentage: (v?: number | null, signed = false) => {
    if (v == null || Number.isNaN(v)) return "—";
    const sign = signed ? (v >= 0 ? "+" : "−") : (v < 0 ? "−" : "");
    const absolute = Math.abs(v);
    const fractionDigits = absolute > 0 && absolute < 0.01 ? 4 : 2;
    return `${sign}${absolute.toFixed(fractionDigits)}%`;
  },

  ratioPercentage: (v?: number | null, signed = false) => {
    if (v == null || Number.isNaN(v)) return "—";
    return new Intl.NumberFormat("zh-CN", {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: Math.abs(v) > 0 && Math.abs(v) < 0.0001 ? 4 : 2,
      signDisplay: signed ? "always" : "auto",
    }).format(v).replace("-", "−");
  },

  number: (v?: number | null, maximumFractionDigits = 2) => {
    if (v == null || Number.isNaN(v)) return "—";
    return new Intl.NumberFormat("zh-CN", { maximumFractionDigits }).format(v);
  },

  relativeTime: (value?: string | null) => {
    if (!value) return "—";
    const delta = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(delta)) return "—";
    const minutes = Math.max(0, Math.floor(delta / 60_000));
    if (minutes < 1) return "刚刚";
    if (minutes < 60) return `${minutes} 分钟前`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} 小时前`;
    return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
  },

  dateTime: (value?: string | null) => {
    if (!value) return "—";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "—";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(date);
  },

  money: (v?: number) => {
    if (v == null) return "—";
    return new Intl.NumberFormat("zh-CN", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
    }).format(v);
  },

  price: (v?: number) => {
    if (v == null) return "—";
    return new Intl.NumberFormat("zh-CN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(v);
  },

  pct: (v?: number) => {
    if (v == null) return "—";
    const sign = v >= 0 ? "+" : "";
    return `${sign}${v.toFixed(2)}%`;
  },

  compact: (v: number) => {
    if (Math.abs(v) >= 1_000_000)
      return `${(v / 1_000_000).toFixed(1)}M`;
    if (Math.abs(v) >= 1_000)
      return `${(v / 1_000).toFixed(0)}K`;
    return String(v);
  },
};
