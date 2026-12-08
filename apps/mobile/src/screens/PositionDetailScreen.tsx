import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Card, Delta, Divider, InfoRow, Money, Swatch } from '../components/ui';
import { api, holdingFrom, isAPIEnabled } from '../data/api';
import { holdings } from '../data/portfolio';
import { styles } from '../styles';
import { brokerColor, colors } from '../theme';
import type { Holding } from '../types';

export function PositionDetailScreen({ ticker, masked, onBack, items = holdings }: { ticker: string; masked: boolean; onBack: () => void; items?: Holding[] }) {
	const initialItem = items.find((holding) => holding.ticker === ticker) ?? items[0] ?? holdings[0];
	const [item, setItem] = useState(initialItem);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		setItem(initialItem);
		if (!isAPIEnabled || !initialItem.id) return;
		let active = true;
		void api.portfolio.position(initialItem.id).then((position) => {
			if (active) setItem(holdingFrom(position));
			if (active) setError(null);
		}).catch((reason: unknown) => {
			if (active) setError(reason instanceof Error ? reason.message : String(reason));
		});
		return () => { active = false; };
	}, [initialItem]);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.detailContent}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="返回全部持仓" style={styles.detailTitleLine}>
        <Text style={styles.detailTicker}>{item.ticker}</Text>
        <Text style={styles.detailCompany}>{item.name}{item.market ? ` · ${item.market}` : ''}</Text>
      </Pressable>
      <View style={styles.detailValueLine}>
        <Money masked={masked} style={styles.detailValue}>{item.value}</Money>
        <Delta style={styles.detailChange}>{`${item.dailyPnL ?? item.pnl}  ${item.day}`}</Delta>
      </View>
		{error && (
			<View style={[styles.insight, styles.screenInsetCard]}>
				<Text style={styles.insightTitle}>详情更新失败</Text>
				<Text style={styles.insightBody}>{error}</Text>
			</View>
		)}
      <Text style={styles.detailSubline}>持有 {item.qty} 股 · 均价 {item.avg} · 现价 {item.price}</Text>
      <View style={styles.detailStatBand}>
        <View style={styles.statHalf}>
          <Text style={styles.meta}>未实现盈亏</Text>
          <Money masked={masked} style={[styles.detailStatValue, { color: item.pnl.startsWith('-') ? colors.down : colors.up }]}>{item.pnl}</Money>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statHalf}>
          <Text style={styles.meta}>组合占比</Text>
          <Text style={styles.detailStatValue}>{item.weight}</Text>
        </View>
      </View>
      <Text style={styles.detailSectionLabel}>分券商持仓</Text>
      <View style={styles.detailCards}>
        {item.legs.map((leg) => (
          <Card key={leg.broker} style={styles.detailBrokerCard}>
            <View style={styles.detailBrokerTop}>
              <View style={styles.brokerNameWithSwatch}>
                <Swatch color={brokerColor[leg.broker]} />
                <Text style={styles.rowTitle}>{leg.broker}</Text>
              </View>
              <Money masked={masked} style={styles.rowValue}>{leg.value}</Money>
            </View>
            <View style={styles.detailBrokerBottom}>
              <Text style={styles.rowMetaMono}>{leg.qty} 股 · 均价 {leg.avg}{leg.broker === 'Charles Schwab' ? ' · 只读' : ''}</Text>
              <Delta style={styles.rowDelta}>{leg.ret}</Delta>
            </View>
          </Card>
        ))}
      </View>
      <Text style={styles.detailSectionLabel}>成本与税务</Text>
      <Card style={styles.detailInfoCard}>
        <InfoRow label="总成本" value={item.costBasis ?? item.avg} masked={masked} />
        <Divider />
        <InfoRow label="标的 ID" value={item.instrumentId ? String(item.instrumentId) : '—'} />
        <Divider />
        <InfoRow label="数据时间" value={item.syncedAt ?? '—'} />
      </Card>
    </ScrollView>
  );
}
