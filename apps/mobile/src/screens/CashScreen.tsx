import { Pressable, ScrollView, Text, View } from 'react-native';

import { Card, Money, Swatch } from '../components/ui';
import { styles } from '../styles';
import { brokerColor, colors } from '../theme';
import type { BrokerKey } from '../types';
import type { PortfolioView } from '../types';

const currencies = [
  { code: 'USD', name: '美元', value: '$63,020.00', color: colors.up },
  { code: 'HKD', name: '港币', value: 'HK$140,000', sub: '≈ $17,920 · 7.8124', color: colors.schwab },
  { code: 'EUR', name: '欧元', value: '€2,650', sub: '≈ $3,080 · 1.1623', color: colors.warn },
];

const brokers = [
  { name: 'Interactive Brokers' as BrokerKey, value: '$48,200.00', sub: '利息 4.28% APY · 多币种' },
  { name: 'Charles Schwab' as BrokerKey, value: '$12,940.00', sub: '利息 3.90% APY' },
  { name: 'Alpaca' as BrokerKey, value: '$22,880.00', sub: 'T+1 可用 · 未开启现金理财' },
];

export function CashScreen({ masked, onBack, portfolio, connected = false }: { masked: boolean; onBack: () => void; portfolio?: PortfolioView | null; connected?: boolean }) {
	const currencyRows: Array<{ code: string; name: string; value: string; sub?: string; color: string }> = portfolio?.cashByCurrency.map((item, index) => ({
		code: item.currency, name: item.currency, value: item.total,
		color: [colors.up, colors.schwab, colors.warn][index % 3],
	})) ?? (connected ? [] : currencies);
	const brokerRows: Array<{ name: BrokerKey; value: string; sub: string }> = portfolio?.cashByBroker.map((item) => ({
		name: item.broker, value: item.total, sub: portfolio.updatedAt ? `更新于 ${portfolio.updatedAt}` : '已同步',
	})) ?? (connected ? [] : brokers);
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.cashContent}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="返回总览">
        <Text style={styles.screenTitle}>现金</Text>
      </Pressable>
      <Text style={styles.cashEyebrow}>折合美元合计</Text>
      <Money masked={masked} style={styles.cashValue}>{portfolio?.availableCash ?? (connected ? '—' : '$84,020.00')}</Money>
	  {!portfolio && !connected && <View style={[styles.allocationBar, styles.cashBar]}>
		<View style={[styles.allocationSegment, { flex: 75, backgroundColor: colors.up }]} />
		<View style={[styles.allocationSegment, { flex: 21, backgroundColor: colors.schwab }]} />
		<View style={[styles.allocationSegment, { flex: 4, backgroundColor: colors.warn }]} />
	  </View>}
      <Text style={styles.detailSectionLabel}>按货币</Text>
      <Card style={styles.screenInsetCard}>
        {currencyRows.map((item, index) => (
          <View key={item.code} style={[styles.cashRow, index > 0 && styles.topHairline]}>
            <Swatch color={item.color} />
            <Text style={styles.cashRowName}>{item.code} {item.name}</Text>
            <View style={styles.alignRight}>
              <Money masked={masked} style={styles.cashRowValue}>{item.value}</Money>
              {item.sub && <Text style={styles.rowMetaMono}>{item.sub}</Text>}
            </View>
          </View>
        ))}
      </Card>
      <Text style={styles.detailSectionLabel}>按券商</Text>
      <Card style={styles.screenInsetCard}>
        {brokerRows.map((item, index) => (
          <View key={item.name} style={[styles.cashRow, index > 0 && styles.topHairline]}>
            <Swatch color={brokerColor[item.name]} />
            <Text style={styles.cashRowName}>{item.name}</Text>
            <View style={styles.alignRight}>
              <Money masked={masked} style={styles.cashRowValue}>{item.value}</Money>
              <Text style={styles.rowMetaMono}>{item.sub}</Text>
            </View>
          </View>
        ))}
      </Card>
	  {!portfolio && !connected && <View style={[styles.insight, styles.screenInsetCard]}>
		<Text style={styles.insightTitle}>$22,880 闲置在 Alpaca，未计息</Text>
		<Text style={styles.insightBody}>按 IBKR 当前 4.28% 计，年化约少 $979</Text>
	  </View>}
    </ScrollView>
  );
}
