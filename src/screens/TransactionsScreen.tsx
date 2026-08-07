import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { EmptyState, FilterChips, Money } from '../components/ui';
import { transactions } from '../data/portfolio';
import { styles } from '../styles';

const filters = ['全部', '买入', '卖出', '分红'] as const;
type TransactionFilter = typeof filters[number];

export function TransactionsScreen({ masked }: { masked: boolean }) {
  const [filter, setFilter] = useState<TransactionFilter>('全部');
  const list = filter === '全部' ? transactions : transactions.filter((item) => item.type === filter);
  let lastDate = '';

  return (
    <View style={styles.flexOne}>
      <View style={styles.transactionHeader}>
        <Text style={styles.screenTitle}>交易记录</Text>
        <FilterChips options={filters} value={filter} onChange={setFilter} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.transactionList}>
        {list.length === 0 ? <EmptyState title="暂无交易" body="此筛选条件下还没有交易记录。" /> : list.map((item, index) => {
          const showDate = item.date !== lastDate;
          lastDate = item.date;
          return (
            <View key={`${item.ticker}-${index}`}>
              {showDate && <Text style={styles.dateHeader}>{item.date}</Text>}
              <View style={styles.transactionRow}>
                <View style={[styles.transactionBadge, { backgroundColor: item.tint }]}>
                  <Text style={[styles.badgeText, { color: item.color }]}>{item.badge}</Text>
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.transactionTicker}>{item.ticker}</Text>
                  <Text numberOfLines={1} style={styles.transactionMeta}>{item.meta}</Text>
                </View>
                <View style={styles.alignRight}>
                  <Money masked={masked && item.line1.includes('$')} style={styles.transactionValue}>{item.line1}</Money>
                  <Money masked={masked && item.line2.includes('$')} style={styles.transactionSub}>{item.line2}</Money>
                </View>
              </View>
            </View>
          );
        })}
        <Text style={styles.disclosure}>仅显示已连接账户可读取的记录 · Schwab 仅回溯 90 天</Text>
      </ScrollView>
    </View>
  );
}
