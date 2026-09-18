import type { AccountActivity, ActivitySource } from './api';
import { colors } from '../theme';

const typePresentation: Record<string, { label: string; badge: string; color: string; tint: string }> = {
  trade: { label: '成交', badge: '成', color: colors.up, tint: '#E7F4EF' },
  deposit: { label: '入金', badge: '入', color: colors.up, tint: '#E7F4EF' },
  withdrawal: { label: '出金', badge: '出', color: colors.down, tint: '#FAEBEA' },
  dividend: { label: '分红', badge: '息', color: colors.schwab, tint: '#E9EDF9' },
  interest: { label: '利息', badge: '息', color: colors.schwab, tint: '#E9EDF9' },
  lending_income: { label: '借券收入', badge: '息', color: colors.schwab, tint: '#E9EDF9' },
  fee: { label: '费用', badge: '费', color: colors.down, tint: '#FAEBEA' },
  tax: { label: '税款', badge: '税', color: colors.down, tint: '#FAEBEA' },
  refund: { label: '退款', badge: '退', color: colors.up, tint: '#E7F4EF' },
  fx_conversion: { label: '换汇', badge: '汇', color: colors.warnText, tint: '#F8F0E2' },
  cash_transfer: { label: '现金转移', badge: '转', color: colors.warnText, tint: '#F8F0E2' },
  security_transfer: { label: '证券转移', badge: '转', color: colors.warnText, tint: '#F8F0E2' },
};

export function presentActivityType(type: string) {
  return typePresentation[type] ?? { label: type || '其他', badge: '其', color: colors.warnText, tint: '#F8F0E2' };
}

export function formatDecimal(value: string | null | undefined): string {
  if (value == null || value === '') return '—';
  const match = value.match(/^([+-]?)(\d+)(\.\d+)?$/);
  if (!match) return value;
  const [, sign, integer, fraction = ''] = match;
  return `${sign}${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction}`;
}

export function formatCashEffect(currency: string, value: string): string {
  return `${value.startsWith('-') ? '-' : value.startsWith('+') ? '+' : ''}${currency} ${formatDecimal(value.replace(/^[+-]/, ''))}`;
}

export function formatCashEffects(effects: Record<string, string>): string {
  const entries = Object.entries(effects).sort(([left], [right]) => left.localeCompare(right));
  return entries.length ? entries.map(([currency, value]) => formatCashEffect(currency, value)).join(' · ') : '无现金变动';
}

export function activityDate(activity: AccountActivity): string {
  return activity.trade_date || activity.occurred_at?.slice(0, 10) || activity.settlement_date || '日期未知';
}

export function formatDateHeader(value: string): string {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[1]}年${Number(match[2])}月${Number(match[3])}日` : value;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(parsed);
}

export function primarySymbol(activity: AccountActivity): string {
  return activity.legs.find((leg) => leg.symbol)?.symbol || activity.description || presentActivityType(activity.type).label;
}

export function quantityEffects(activity: AccountActivity): string {
  const effects = activity.legs
    .filter((leg) => leg.quantity_delta != null)
    .map((leg) => `${leg.symbol || `#${leg.instrument_id ?? '?'}`} ${formatDecimal(leg.quantity_delta)}`);
  return effects.length ? effects.join(' · ') : '无数量变动';
}

export function formatSource(source: ActivitySource): string {
  const title = source.source || '来源记录';
  const details = [source.namespace, source.role, source.match_method]
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
  return details.length ? `${title} · ${details.join(' · ')}` : title;
}

export function statusLabel(status: string, bookingStatus?: string): string {
  const statusText: Record<string, string> = {
    effective: '有效', voided: '已撤销', needs_review: '待核对', unsupported: '暂不支持',
  };
  const bookingText: Record<string, string> = { booked: '已入账', provisional: '待确认' };
  return [statusText[status] || status, bookingStatus ? bookingText[bookingStatus] || bookingStatus : '']
    .filter(Boolean)
    .join(' · ');
}
