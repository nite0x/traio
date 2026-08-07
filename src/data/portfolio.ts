import { colors } from '../theme';
import type { Holding, Transaction } from '../types';

export const holdings: Holding[] = [
  {
    ticker: 'NVDA', name: 'NVIDIA Corp', value: '$184,220', qty: 940, day: '+2.41%', avg: '$121.40', price: '$196.00',
    weight: '14.3%', pnl: '+$70,124', pnlPct: '+61.6%', brokers: ['Interactive Brokers', 'Charles Schwab'],
    legs: [
      { broker: 'Interactive Brokers', qty: 524, avg: '$118.20', value: '$102,760', ret: '+65.8%' },
      { broker: 'Charles Schwab', qty: 416, avg: '$125.44', value: '$81,460', ret: '+56.2%' },
    ],
  },
  {
    ticker: 'MSFT', name: 'Microsoft', value: '$142,905', qty: 412, day: '+0.94%', avg: '$268.90', price: '$346.86',
    weight: '11.1%', pnl: '+$32,120', pnlPct: '+29.0%', brokers: ['Interactive Brokers', 'Charles Schwab', 'Alpaca'],
    legs: [
      { broker: 'Interactive Brokers', qty: 177, avg: '$255.10', value: '$61,200', ret: '+35.9%' },
      { broker: 'Charles Schwab', qty: 140, avg: '$272.40', value: '$48,705', ret: '+27.3%' },
      { broker: 'Alpaca', qty: 95, avg: '$291.60', value: '$33,000', ret: '+18.9%' },
    ],
  },
  {
    ticker: 'AAPL', name: 'Apple Inc', value: '$118,640', qty: 520, day: '+0.38%', avg: '$196.20', price: '$228.15',
    weight: '9.2%', pnl: '+$16,614', pnlPct: '+16.3%', brokers: ['Interactive Brokers', 'Charles Schwab'],
    legs: [
      { broker: 'Interactive Brokers', qty: 308, avg: '$190.40', value: '$70,180', ret: '+19.8%' },
      { broker: 'Charles Schwab', qty: 212, avg: '$204.60', value: '$48,460', ret: '+11.5%' },
    ],
  },
  {
    ticker: 'TSLA', name: 'Tesla Inc', value: '$61,480', qty: 197, day: '-1.86%', avg: '$338.20', price: '$312.10',
    weight: '4.8%', pnl: '-$5,142', pnlPct: '-7.7%', brokers: ['Alpaca'],
    legs: [{ broker: 'Alpaca', qty: 197, avg: '$338.20', value: '$61,480', ret: '-7.7%' }],
  },
  {
    ticker: 'JPM', name: 'JPMorgan Chase', value: '$96,320', qty: 340, day: '+0.52%', avg: '$241.60', price: '$283.29',
    weight: '7.5%', pnl: '+$14,175', pnlPct: '+17.3%', brokers: ['Charles Schwab'],
    legs: [{ broker: 'Charles Schwab', qty: 340, avg: '$241.60', value: '$96,320', ret: '+17.3%' }],
  },
  {
    ticker: 'AVGO', name: 'Broadcom', value: '$74,110', qty: 210, day: '+1.74%', avg: '$286.40', price: '$352.90',
    weight: '5.8%', pnl: '+$13,965', pnlPct: '+23.2%', brokers: ['Alpaca'],
    legs: [{ broker: 'Alpaca', qty: 210, avg: '$286.40', value: '$74,110', ret: '+23.2%' }],
  },
  {
    ticker: 'VOO', name: 'Vanguard S&P 500', value: '$210,480', qty: 362, day: '+0.61%', avg: '$482.10', price: '$581.44',
    weight: '16.4%', pnl: '+$35,961', pnlPct: '+20.6%', brokers: ['Interactive Brokers', 'Charles Schwab'],
    legs: [
      { broker: 'Interactive Brokers', qty: 221, avg: '$476.20', value: '$128,300', ret: '+22.1%' },
      { broker: 'Charles Schwab', qty: 141, avg: '$491.30', value: '$82,180', ret: '+18.3%' },
    ],
  },
  {
    ticker: 'BRK.B', name: 'Berkshire Hathaway', value: '$58,940', qty: 118, day: '-0.12%', avg: '$506.80', price: '$499.49',
    weight: '4.6%', pnl: '-$862', pnlPct: '-1.4%', brokers: ['Interactive Brokers'],
    legs: [{ broker: 'Interactive Brokers', qty: 118, avg: '$506.80', value: '$58,940', ret: '-1.4%' }],
  },
];

export const transactions: Transaction[] = [
  { date: 'AUG 07 · 今天', type: '买入', badge: '买', color: colors.up, tint: '#E7F4EF', ticker: 'AAPL', meta: 'Interactive Brokers · 09:32 已成交', line1: '120 @ 228.40', line2: '$27,408.00' },
  { date: 'AUG 07 · 今天', type: '卖出', badge: '卖', color: colors.down, tint: '#FAEBEA', ticker: 'TSLA', meta: 'Alpaca · 09:12 部分成交 40/100', line1: '40 @ 312.10', line2: '$12,484.00' },
  { date: 'AUG 06', type: '分红', badge: '息', color: colors.schwab, tint: '#E9EDF9', ticker: 'MSFT', meta: 'Charles Schwab · 现金分红', line1: '+$412.80', line2: '已扣税 30%' },
  { date: 'AUG 06', type: '买入', badge: '买', color: colors.up, tint: '#E7F4EF', ticker: 'NVDA', meta: 'Charles Schwab · 已成交', line1: '60 @ 191.22', line2: '$11,473.20' },
  { date: 'AUG 06', type: '其他', badge: '汇', color: colors.warnText, tint: '#F8F0E2', ticker: '货币兑换', meta: 'Interactive Brokers · HKD → USD', line1: '$25,000.00', line2: '7.8124' },
];
