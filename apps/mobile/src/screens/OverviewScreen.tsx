import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { Card, Delta, Money, SectionTitle, Swatch } from '../components/ui';
import { holdings } from '../data/portfolio';
import { styles } from '../styles';
import { brokerColor, colors } from '../theme';
import type { BrokerKey, Holding, PortfolioView } from '../types';

interface OverviewScreenProps {
  masked: boolean;
  onMaskedChange: (masked: boolean) => void;
  onCash: () => void;
  onHoldings: () => void;
	portfolio?: PortfolioView | null;
	holdings?: Holding[];
	refreshing?: boolean;
	onRefresh?: () => void;
	error?: string | null;
	connected?: boolean;
}

const brokers = [
  { name: 'Interactive Brokers' as BrokerKey, meta: 'OAuth · 已同步 2min', value: '$598,300', day: '+0.81%' },
  { name: 'Charles Schwab' as BrokerKey, meta: 'OAuth · 只读 · 已同步 2min', value: '$427,100', day: '-0.24%' },
  { name: 'Alpaca' as BrokerKey, meta: 'API Key · 30 天后过期', value: '$259,530', day: '+1.02%', warning: true },
];

export function OverviewScreen({ masked, onMaskedChange, onCash, onHoldings, portfolio, holdings: liveHoldings, refreshing, onRefresh, error, connected = false }: OverviewScreenProps) {
	const [demoRefreshing, setDemoRefreshing] = useState(false);
	const isRefreshing = onRefresh ? (refreshing ?? false) : demoRefreshing;
	const visibleHoldings = liveHoldings ?? holdings;
	const brokerRows: Array<{ name: BrokerKey; meta: string; value: string; day: string; warning?: boolean }> = portfolio?.allocations.map((allocation) => ({
		name: allocation.broker,
		meta: portfolio.updatedAt ? `已同步 ${portfolio.updatedAt}` : '已同步',
		value: allocation.amount,
		day: '—',
	})) ?? (connected ? [] : brokers);

  const refresh = () => {
		if (onRefresh) {
			onRefresh();
			return;
		}
		setDemoRefreshing(true);
		setTimeout(() => setDemoRefreshing(false), 900);
  };

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
		refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={colors.up} />}
      contentContainerStyle={styles.overviewContent}
    >
      <View style={styles.eyebrowRow}>
		<Text style={styles.eyebrow}>总资产净值 · {portfolio?.currency ?? 'USD'}</Text>
        <Pressable accessibilityRole="button" onPress={() => onMaskedChange(!masked)} style={({ pressed }) => [styles.maskButton, pressed && styles.pressed]}>
          <Ionicons name={masked ? 'eye-outline' : 'eye-off-outline'} size={13} color={colors.secondary} />
          <Text style={styles.maskButtonText}>{masked ? '显示金额' : '隐藏金额'}</Text>
        </Pressable>
      </View>
			<Money masked={masked} style={styles.navValue}>{portfolio?.netAssetValue ?? (connected ? '—' : '$1,284,930.45')}</Money>
      <View style={styles.dayRow}>
			<Delta style={styles.dayAmount}>{portfolio?.dailyPnL ?? (connected ? '—' : '+$8,412.20')}</Delta>
			<Delta style={styles.dayPercent}>{portfolio?.dailyPnLPercent ?? (connected ? '—' : '+0.66%')}</Delta>
        <Text style={styles.dayLabel}>今日</Text>
      </View>
		{error && (
			<View style={[styles.insight, styles.screenInsetCard]}>
				<Text style={styles.insightTitle}>无法连接 Traio Core</Text>
				<Text style={styles.insightBody}>{error}</Text>
			</View>
		)}
		{!!portfolio?.warnings.length && (
			<View style={[styles.insight, styles.screenInsetCard]}>
				<Text style={styles.insightTitle}>部分券商数据未同步</Text>
				<Text style={styles.insightBody}>{portfolio.warnings.join(' · ')}</Text>
			</View>
		)}
      <View style={styles.statBand}>
        <Pressable onPress={onCash} style={styles.statHalf} accessibilityRole="button" accessibilityLabel="查看现金详情">
          <Text style={styles.meta}>可用现金</Text>
          <View style={styles.inlineBaseline}>
				<Money masked={masked} style={styles.statValue}>{portfolio?.availableCash ?? (connected ? '—' : '$84,020')}</Money>
				<Text style={styles.micro}>{portfolio ? `${portfolio.cashByCurrency.length} 种货币` : connected ? '读取中' : '3 种货币'}</Text>
          </View>
        </Pressable>
        <View style={styles.statDivider} />
        <View style={styles.statHalf}>
          <Text style={styles.meta}>总持仓盈亏</Text>
          <View style={styles.inlineBaseline}>
				<Money masked={masked} style={[styles.statValue, { color: colors.up }]}>{portfolio?.unrealizedPnL ?? (connected ? '—' : '+$249,640')}</Money>
				<Text style={styles.micro}>{portfolio?.unrealizedPnLPercent ?? (connected ? '—' : '+24.18%')}</Text>
          </View>
        </View>
      </View>
      <View style={styles.allocationWrap}>
		<View style={styles.allocationBar}>
			  {(portfolio?.allocations ?? (connected ? [] : [
					{ broker: 'Interactive Brokers' as BrokerKey, percentage: 47 },
					{ broker: 'Charles Schwab' as BrokerKey, percentage: 33 },
					{ broker: 'Alpaca' as BrokerKey, percentage: 20 },
				])).map((allocation) => <View key={allocation.broker} style={[styles.allocationSegment, { flex: allocation.percentage, backgroundColor: brokerColor[allocation.broker] }]} />)}
		</View>
		<View style={styles.allocationLegend}>
			  {(portfolio?.allocations ?? (connected ? [] : [
					{ broker: 'Interactive Brokers' as BrokerKey, percentage: 47 },
					{ broker: 'Charles Schwab' as BrokerKey, percentage: 33 },
					{ broker: 'Alpaca' as BrokerKey, percentage: 20 },
				])).map((allocation) => <Text key={allocation.broker} style={styles.microMono}>{allocation.broker === 'Interactive Brokers' ? 'IBKR' : allocation.broker === 'Charles Schwab' ? 'Schwab' : allocation.broker} {allocation.percentage.toFixed(0)}%</Text>)}
        </View>
      </View>
      <Card style={styles.brokerCard}>
		{brokerRows.map((broker, index) => (
          <View key={broker.name} style={[styles.brokerRow, broker.warning && styles.warningRow, index > 0 && styles.topHairline]}>
            <Swatch color={brokerColor[broker.name]} />
            <View style={styles.flexOne}>
              <Text style={styles.rowTitle}>{broker.name}</Text>
			  <Text style={[styles.rowMetaMono, broker.warning && { color: colors.warnText }]}>{isRefreshing ? '正在同步…' : broker.meta}</Text>
            </View>
            <View style={styles.alignRight}>
              <Money masked={masked} style={styles.rowValue}>{broker.value}</Money>
              <Delta style={styles.rowDelta}>{broker.day}</Delta>
            </View>
          </View>
        ))}
      </Card>
      <SectionTitle right={<Pressable onPress={onHoldings}><Text style={styles.sectionLink}>全部持仓 ›</Text></Pressable>}>今日异动</SectionTitle>
      <View style={styles.movers}>
		{visibleHoldings.slice(0, 4).filter((holding) => holding.ticker !== 'AAPL').map((item) => (
          <Pressable key={item.ticker} onPress={onHoldings} style={({ pressed }) => [styles.moverCard, pressed && styles.pressed]}>
            <View>
              <Text style={styles.ticker}>{item.ticker}</Text>
              <Text style={styles.rowMeta}>{item.brokers.map((broker) => broker === 'Interactive Brokers' ? 'IBKR' : broker === 'Charles Schwab' ? 'Schwab' : broker).join(' · ')}</Text>
            </View>
            <View style={styles.alignRight}>
              <Money masked={masked} style={styles.moverValue}>{item.value}</Money>
              <Delta style={styles.rowDelta}>{item.day}</Delta>
            </View>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}
