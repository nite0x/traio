import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { Card, Delta, Money, SectionTitle, Swatch } from '../components/ui';
import { holdings } from '../data/portfolio';
import { styles } from '../styles';
import { brokerColor, colors } from '../theme';
import type { BrokerKey } from '../types';

interface OverviewScreenProps {
  masked: boolean;
  onMaskedChange: (masked: boolean) => void;
  onCash: () => void;
  onHoldings: () => void;
}

const brokers = [
  { name: 'Interactive Brokers' as BrokerKey, meta: 'OAuth · 已同步 2min', value: '$598,300', day: '+0.81%' },
  { name: 'Charles Schwab' as BrokerKey, meta: 'OAuth · 只读 · 已同步 2min', value: '$427,100', day: '-0.24%' },
  { name: 'Alpaca' as BrokerKey, meta: 'API Key · 30 天后过期', value: '$259,530', day: '+1.02%', warning: true },
];

export function OverviewScreen({ masked, onMaskedChange, onCash, onHoldings }: OverviewScreenProps) {
  const [refreshing, setRefreshing] = useState(false);

  const refresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 900);
  };

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.up} />}
      contentContainerStyle={styles.overviewContent}
    >
      <View style={styles.eyebrowRow}>
        <Text style={styles.eyebrow}>总资产净值 · USD</Text>
        <Pressable accessibilityRole="button" onPress={() => onMaskedChange(!masked)} style={({ pressed }) => [styles.maskButton, pressed && styles.pressed]}>
          <Ionicons name={masked ? 'eye-outline' : 'eye-off-outline'} size={13} color={colors.secondary} />
          <Text style={styles.maskButtonText}>{masked ? '显示金额' : '隐藏金额'}</Text>
        </Pressable>
      </View>
      <Money masked={masked} style={styles.navValue}>$1,284,930.45</Money>
      <View style={styles.dayRow}>
        <Delta style={styles.dayAmount}>+$8,412.20</Delta>
        <Delta style={styles.dayPercent}>+0.66%</Delta>
        <Text style={styles.dayLabel}>今日</Text>
      </View>
      <View style={styles.statBand}>
        <Pressable onPress={onCash} style={styles.statHalf} accessibilityRole="button" accessibilityLabel="查看现金详情">
          <Text style={styles.meta}>可用现金</Text>
          <View style={styles.inlineBaseline}>
            <Money masked={masked} style={styles.statValue}>$84,020</Money>
            <Text style={styles.micro}>3 种货币</Text>
          </View>
        </Pressable>
        <View style={styles.statDivider} />
        <View style={styles.statHalf}>
          <Text style={styles.meta}>总持仓盈亏</Text>
          <View style={styles.inlineBaseline}>
            <Money masked={masked} style={[styles.statValue, { color: colors.up }]}>+$249,640</Money>
            <Text style={styles.micro}>+24.18%</Text>
          </View>
        </View>
      </View>
      <View style={styles.allocationWrap}>
        <View style={styles.allocationBar}>
          <View style={[styles.allocationSegment, { flex: 47, backgroundColor: colors.up }]} />
          <View style={[styles.allocationSegment, { flex: 33, backgroundColor: colors.schwab }]} />
          <View style={[styles.allocationSegment, { flex: 20, backgroundColor: colors.warn }]} />
        </View>
        <View style={styles.allocationLegend}>
          <Text style={styles.microMono}>IBKR 47%</Text>
          <Text style={styles.microMono}>Schwab 33%</Text>
          <Text style={styles.microMono}>Alpaca 20%</Text>
        </View>
      </View>
      <Card style={styles.brokerCard}>
        {brokers.map((broker, index) => (
          <View key={broker.name} style={[styles.brokerRow, broker.warning && styles.warningRow, index > 0 && styles.topHairline]}>
            <Swatch color={brokerColor[broker.name]} />
            <View style={styles.flexOne}>
              <Text style={styles.rowTitle}>{broker.name}</Text>
              <Text style={[styles.rowMetaMono, broker.warning && { color: colors.warnText }]}>{refreshing ? '正在同步…' : broker.meta}</Text>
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
        {holdings.slice(0, 4).filter((holding) => holding.ticker !== 'AAPL').map((item) => (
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
