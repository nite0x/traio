import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Animated, Pressable, ScrollView, Text, View } from 'react-native';

import { Delta, EmptyState, FilterChips, Metric, Money } from '../components/ui';
import { holdings } from '../data/portfolio';
import { styles } from '../styles';
import { colors } from '../theme';
import type { BrokerKey, Holding } from '../types';

const filters: ('全部' | BrokerKey)[] = ['全部', 'Interactive Brokers', 'Charles Schwab', 'Alpaca'];

export function HoldingsScreen({ masked, onDetail, items = holdings }: { masked: boolean; onDetail: (ticker: string) => void; items?: Holding[] }) {
  const [filter, setFilter] = useState<'全部' | BrokerKey>('全部');
  const [expanded, setExpanded] = useState<string | null>('NVDA');
  const filtered = useMemo(
    () => filter === '全部' ? items : items.filter((holding) => holding.brokers.includes(filter)),
    [filter, items],
  );

  const changeFilter = (nextFilter: '全部' | BrokerKey) => {
    setFilter(nextFilter);
    setExpanded(null);
  };

  return (
    <View style={styles.flexOne}>
      <View style={styles.holdingsHeader}>
        <View style={styles.titleRow}>
          <Text style={styles.screenTitle}>全部持仓</Text>
          <Text style={styles.headerCount}>{filtered.length} 只 · 已合并同标的</Text>
        </View>
        <FilterChips options={filters} value={filter} onChange={changeFilter} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.holdingsList}>
        {filtered.length === 0 ? <EmptyState title="暂无持仓" body="连接券商后，持仓会自动汇总到这里。" /> : filtered.map((item) => {
          const open = expanded === item.ticker;
          const brokerLabel = item.brokers.length === 1 ? item.brokers[0] : `${item.brokers.length} 个账户`;
          return (
            <View key={item.ticker} style={[styles.holdingGroup, open && styles.holdingOpen]}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setExpanded(open ? null : item.ticker)} style={({ pressed }) => [styles.holdingRow, pressed && styles.pressed]}>
                <View style={styles.flexOne}>
                  <View style={styles.holdingNameLine}>
                    <Text style={styles.ticker}>{item.ticker}</Text>
                    <Text numberOfLines={1} style={styles.company}>{item.name}</Text>
                  </View>
                  <Text style={styles.holdingMeta}>{brokerLabel} · {item.qty} 股</Text>
                </View>
                <View style={styles.holdingRight}>
                  <View style={styles.holdingValueLine}>
                    <Money masked={masked} style={styles.holdingValue}>{item.value}</Money>
                    <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={15} color={colors.tertiary} />
                  </View>
                  <Delta style={styles.holdingDay}>{item.day}</Delta>
                </View>
              </Pressable>
              {open && (
                <Animated.View style={styles.holdingDetail}>
                  <View style={styles.metricGrid}>
                    <Metric label="平均成本" value={item.avg} />
                    <Metric label="现价" value={item.price} align="center" />
                    <Metric label="组合占比" value={item.weight} align="right" />
                  </View>
                  <View style={styles.pnlRow}>
                    <Text style={styles.meta}>未实现盈亏</Text>
                    <Delta style={styles.pnlAmount}>{item.pnl}</Delta>
                    <Delta style={styles.pnlPercent}>{item.pnlPct}</Delta>
                  </View>
                  <Text style={styles.splitLabel}>分券商持仓</Text>
                  <View style={styles.legs}>
                    {item.legs.map((leg) => (
                      <View key={leg.broker} style={styles.legRow}>
                        <View style={styles.flexOne}>
                          <Text style={styles.legName}>{leg.broker}</Text>
                          <Text style={styles.rowMetaMono}>{leg.qty} 股 · 均价 {leg.avg}</Text>
                        </View>
                        <View style={styles.alignRight}>
                          <Money masked={masked} style={styles.legValue}>{leg.value}</Money>
                          <Delta style={styles.legDelta}>{leg.ret}</Delta>
                        </View>
                      </View>
                    ))}
                  </View>
                  <Pressable onPress={() => onDetail(item.ticker)} style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
                    <Text style={styles.outlineButtonText}>查看持仓详情</Text>
                  </Pressable>
                </Animated.View>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
