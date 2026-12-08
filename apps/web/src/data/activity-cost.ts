import type { Activity } from "../api/history";

export interface ActivityCost { currency: string; amount: string; source: string }

// Sum decimal strings without converting financial values to binary floats.
function sumExact(values: string[]): string | null {
  if (!values.length || values.some((value) => !/^[+-]?\d+(\.\d+)?$/.test(value))) return null;
  const scale = Math.max(...values.map((value) => value.split(".")[1]?.length ?? 0));
  const total = values.reduce((sum, value) => {
    const negative = value.startsWith("-");
    const [whole, fraction = ""] = value.replace(/^[+-]/, "").split(".");
    const units = BigInt(whole + fraction.padEnd(scale, "0"));
    return sum + (negative ? -units : units);
  }, 0n);
  const digits = (total < 0n ? -total : total).toString().padStart(scale + 1, "0");
  const decimal = scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/\.?0+$/, "") : digits;
  return `${total < 0n ? "-" : ""}${decimal}`;
}

export function activityCosts(item: Activity): ActivityCost[] {
  if (item.status !== "effective" || item.booking_status !== "booked") return [];
  if (item.type === "security_transfer") {
    const byCurrency = new Map<string, string[]>();
    for (const cost of item.cost_adjustments ?? []) {
      if (cost.allocation_method !== "reported_transfer_lots" || cost.basis_delta == null) continue;
      byCurrency.set(cost.currency, [...(byCurrency.get(cost.currency) ?? []), cost.basis_delta]);
    }
    return [...byCurrency].flatMap(([currency, values]) => {
      const amount = sumExact(values);
      return amount == null ? [] : [{ currency, amount, source: "IBKR 批次成本" }];
    });
  }
  if (item.type === "trade" && item.fill?.side === "buy") {
    return Object.entries(item.cash_effects_by_currency ?? {}).flatMap(([currency, cash]) => {
      const amount = sumExact([cash]);
      if (amount == null) return [];
      return [{ currency, amount: amount === "0" ? "0" : amount.startsWith("-") ? amount.slice(1) : `-${amount}`, source: "买入支出（含费用）" }];
    });
  }
  return [];
}
