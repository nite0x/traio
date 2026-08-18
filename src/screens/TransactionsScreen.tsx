import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { EmptyState, FilterChips, Money } from '../components/ui';
import { transactions } from '../data/portfolio';
import { styles } from '../styles';

const filters = ['全部', '买入', '卖出', '分红'] as const;
type TransactionFilter = typeof filters[number];

export function TransactionsScreen({ masked, connected = false }: { masked: boolean; connected?: boolean }) {
  const [filter, setFilter] = useState<TransactionFilter>('全部');
  const source = connected ? [] : transactions;
  const list = filter === '全部' ? source : source.filter((item) => item.type === filter);
  let lastDate = '';

  return (
    <View style={styles.flexOne}>
      <View style={styles.transactionHeader}>
        <Text style={styles.screenTitle}>交易记录</Text>
        <FilterChips options={filters} value={filter} onChange={setFilter} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.transactionList}>
        {list.length === 0 ? <EmptyState title="暂无交易" body={connected ? 'Traio Core 暂未提供交易历史查询接口。' : '此筛选条件下还没有交易记录。'} /> : list.map((item, index) => {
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
        <Text style={styles.disclosure}>{connected ? '已连接 Core · 等待服务端提供交易历史接口' : '演示数据 · 配置 Core 地址后将停止显示'}</Text>
      </ScrollView>
    </View>
  );
}
