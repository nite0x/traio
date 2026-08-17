import { Pressable, ScrollView, Text, View } from 'react-native';

import { Card, Delta, Divider, InfoRow, Money, Swatch } from '../components/ui';
import { holdings } from '../data/portfolio';
import { styles } from '../styles';
import { brokerColor, colors } from '../theme';
import type { Holding } from '../types';

export function PositionDetailScreen({ ticker, masked, onBack, items = holdings }: { ticker: string; masked: boolean; onBack: () => void; items?: Holding[] }) {
	const item = items.find((holding) => holding.ticker === ticker) ?? items[0] ?? holdings[0];
  const cost = ticker === 'NVDA' ? '$114,096.00' : item.avg;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.detailContent}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="返回全部持仓" style={styles.detailTitleLine}>
        <Text style={styles.detailTicker}>{item.ticker}</Text>
        <Text style={styles.detailCompany}>{item.name} · NASDAQ</Text>
      </Pressable>
      <View style={styles.detailValueLine}>
        <Money masked={masked} style={styles.detailValue}>{`${item.value}.00`}</Money>
        <Delta style={styles.detailChange}>{ticker === 'NVDA' ? '+$4,332  +2.41%' : `${item.pnl}  ${item.day}`}</Delta>
      </View>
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
        <InfoRow label="总成本" value={cost} masked={masked} />
        <Divider />
        <InfoRow label="持有最久" value={ticker === 'NVDA' ? 'IBKR · 2 年 4 个月' : 'IBKR · 1 年 8 个月'} />
        <Divider />
        <InfoRow label="长期持有份额" value={ticker === 'NVDA' ? '78%' : '64%'} />
      </Card>
    </ScrollView>
  );
}
