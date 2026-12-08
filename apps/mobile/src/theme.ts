import { Platform } from 'react-native';

import type { BrokerKey } from './types';

export const colors = {
  bg: '#F6F5F2',
  sunken: '#F1F0ED',
  surface: '#FFFFFF',
  surfaceHover: '#FAFAF8',
  warningBg: '#FEFAF2',
  ink: '#14161A',
  secondary: '#77797C',
  tertiary: '#86888A',
  line: '#E9E8E5',
  lineStrong: '#DFDEDA',
  up: '#12946A',
  down: '#C8483F',
  warn: '#C9962F',
  warnText: '#A87524',
  selected: '#14181F',
  schwab: '#3B62C4',
} as const;

export const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  web: 'Menlo, monospace',
});

export const brokerColor: Record<BrokerKey, string> = {
  'Interactive Brokers': colors.up,
  'Charles Schwab': colors.schwab,
  Alpaca: colors.warn,
};
