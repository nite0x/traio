import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { TransactionDetailModal } from '../components/TransactionDetailModal';
import { EmptyState, FilterChips, Money } from '../components/ui';
import {
  APIError, api, isAPIEnabled, subscribeAPIConfiguration,
  type AccountActivity, type ActivityRevision, type TransactionHistoryCoverage, type TransactionHistoryJob,
} from '../data/api';
import {
  activityDate, formatCashEffects, formatDateHeader, presentActivityType, primarySymbol, quantityEffects, statusLabel,
} from '../data/activityFormat';
import { transactions as demoTransactions } from '../data/portfolio';
import { styles } from '../styles';
import { colors } from '../theme';

const filters = ['全部', '成交', '收入', '现金', '费用税款', '其他'] as const;
type TransactionFilter = typeof filters[number];

const filterTypes: Record<Exclude<TransactionFilter, '全部'>, string[]> = {
  成交: ['trade'],
  收入: ['dividend', 'interest', 'lending_income'],
  现金: ['deposit', 'withdrawal', 'cash_transfer', 'fx_conversion'],
  费用税款: ['fee', 'tax', 'refund'],
  其他: ['security_transfer', 'split', 'merger', 'spinoff', 'return_of_capital', 'exercise', 'assignment', 'expiration', 'variation_margin'],
};

const terminalJobStatuses = new Set(['succeeded', 'partial', 'needs_action', 'failed', 'cancelled']);

function messageFrom(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function compactDecimal(value: string | null | undefined): string {
  if (!value) return '—';
  const match = value.match(/^([+-]?\d+)(?:\.(\d+))?$/);
  if (!match?.[2]) return value;
  const fraction = match[2].replace(/0+$/, '');
  if (!fraction) return match[1];
  const visible = fraction.slice(0, 4).replace(/0+$/, '');
  return `${match[1]}${visible ? `.${visible}` : ''}${fraction.length > 4 ? '…' : ''}`;
}

function accountLabel(account: TransactionHistoryCoverage['accounts'][number]): string {
  const label = account.name || account.provider_account_id;
  const accountNumber = label === account.provider_account_id ? '' : ` · ${account.provider_account_id}`;
  return `${label} · ${account.provider}${accountNumber}${account.archived_at ? '（已归档）' : ''}`;
}

function maskedCashEffects(activity: AccountActivity, masked: boolean): string {
  if (!masked) return formatCashEffects(activity.cash_effects_by_currency);
  const currencies = Object.keys(activity.cash_effects_by_currency).sort();
  return currencies.length ? currencies.map((currency) => `${currency} ••••••`).join(' · ') : '无现金变动';
}

function maskedQuantityEffects(activity: AccountActivity, masked: boolean): string {
  if (!masked) return quantityEffects(activity);
  const symbols = activity.legs.filter((leg) => leg.quantity_delta != null).map((leg) => leg.symbol || `#${leg.instrument_id ?? '?'}`);
  return symbols.length ? symbols.map((symbol) => `${symbol} ••••••`).join(' · ') : '无数量变动';
}

function activityPrimaryValue(activity: AccountActivity, masked: boolean): string {
  if (!activity.fill) return maskedCashEffects(activity, masked);
  const side = activity.fill.side || '成交';
  if (masked) return `${side} ••••••`;
  return `${side} ${compactDecimal(activity.fill.quantity)} @ ${compactDecimal(activity.fill.price)}`;
}

function capabilityWarnings(coverage: TransactionHistoryCoverage | null, accountId: number | null): string[] {
  if (!coverage) return [];
  const notes = [...(coverage.warnings ?? [])];
  coverage.capabilities
    .filter((capability) => accountId == null || capability.account_id == null || capability.account_id === accountId)
    .forEach((capability) => {
      if (capability.supported === false || capability.available === false || capability.configured === false) {
        notes.push(capability.reason || capability.message || `${capability.provider || '该账户'}尚未提供可用的交易历史能力`);
      }
    });
  return [...new Set(notes)];
}

function coverageText(coverage: TransactionHistoryCoverage | null, accountId: number | null): string {
  if (!coverage) return '';
  const items = coverage.items.filter((item) => accountId == null || item.account_id == null || item.account_id === accountId);
  if (!items.length) return coverage.accounts.length ? '尚无已确认的历史覆盖区间' : '尚未发现可查询的券商账户';
  const starts = items.map((item) => item.from_date || item.from).filter((value): value is string => typeof value === 'string' && value.length > 0).sort();
  const ends = items.map((item) => item.to_date || item.to).filter((value): value is string => typeof value === 'string' && value.length > 0).sort();
  const problemCount = items.filter((item) => ['partial', 'failed', 'needs_action'].includes(item.fetch_status || '')
    || ['partial', 'failed', 'needs_review'].includes(item.normalize_status || '')).length;
  const range = starts.length && ends.length ? `${starts[0]} 至 ${ends[ends.length - 1]}` : '覆盖区间待确认';
  return `${range}${problemCount ? ` · ${problemCount} 个区间不完整` : ' · 已记录覆盖'}`;
}

function syncJobText(job: TransactionHistoryJob): string {
  const labels: Record<string, string> = {
    queued: '已排队', running: '同步中', retry_wait: '等待重试', succeeded: '已完成', partial: '部分完成',
    needs_action: '需要处理', failed: '失败', cancelled: '已取消',
  };
  const counts = Object.entries(job.counts ?? {}).map(([key, value]) => `${key} ${value}`).join(' · ');
  return [labels[job.status] || job.status, counts, job.error || ''].filter(Boolean).join(' · ');
}

function DemoTransactions({ masked }: { masked: boolean }) {
  const [filter, setFilter] = useState<'全部' | '买入' | '卖出' | '分红'>('全部');
  const options = ['全部', '买入', '卖出', '分红'] as const;
  const list = filter === '全部' ? demoTransactions : demoTransactions.filter((item) => item.type === filter);
  let lastDate = '';
  return (
    <View style={styles.flexOne}>
      <View style={styles.transactionHeader}>
        <Text style={styles.screenTitle}>交易记录</Text>
        <FilterChips options={options} value={filter} onChange={setFilter} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.transactionList}>
        {list.map((item, index) => {
          const showDate = item.date !== lastDate;
          lastDate = item.date;
          return (
            <View key={`${item.ticker}-${index}`}>
              {showDate ? <Text style={styles.dateHeader}>{item.date}</Text> : null}
              <View style={styles.transactionRow}>
                <View style={[styles.transactionBadge, { backgroundColor: item.tint }]}>
                  <Text style={[styles.badgeText, { color: item.color }]}>{item.badge}</Text>
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.transactionTicker}>{item.ticker}</Text>
                  <Text numberOfLines={1} style={styles.transactionMeta}>{item.meta}</Text>
                </View>
                <View style={styles.alignRight}>
                  <Money masked={masked} style={styles.transactionValue}>{item.line1}</Money>
                  <Money masked={masked} style={styles.transactionSub}>{item.line2}</Money>
                </View>
              </View>
            </View>
          );
        })}
        <Text style={styles.disclosure}>显式演示模式 · 不会请求 Core 或执行历史同步</Text>
      </ScrollView>
    </View>
  );
}

export function TransactionsScreen({ masked, canSync }: { masked: boolean; canSync: boolean }) {
  const [filter, setFilter] = useState<TransactionFilter>('全部');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [items, setItems] = useState<AccountActivity[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<TransactionHistoryCoverage | null>(null);
  const [listWarnings, setListWarnings] = useState<string[]>([]);
  const [asOf, setAsOf] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configurationVersion, setConfigurationVersion] = useState(0);
  const [detailVisible, setDetailVisible] = useState(false);
  const [detail, setDetail] = useState<AccountActivity | null>(null);
  const [revisions, setRevisions] = useState<ActivityRevision[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [syncJob, setSyncJob] = useState<TransactionHistoryJob | null>(null);
  const requestSequence = useRef(0);
  const detailSequence = useRef(0);
  const listAbort = useRef<AbortController | null>(null);
  const detailAbort = useRef<AbortController | null>(null);

  const query = useMemo(() => ({
    account_ids: accountId == null ? undefined : [accountId],
    types: filter === '全部' ? undefined : filterTypes[filter],
    limit: 50,
  }), [accountId, filter]);

  const loadFirstPage = useCallback(async (pullToRefresh = false) => {
    const sequence = ++requestSequence.current;
    listAbort.current?.abort();
    const controller = new AbortController();
    listAbort.current = controller;
    setLoadingMore(false);
    setError(null);
    if (pullToRefresh) setRefreshing(true);
    else {
      setLoading(true);
      setRefreshing(false);
      setListWarnings([]);
    }
    try {
      const [page, nextCoverage] = await Promise.all([
        api.transactions.list(query, controller.signal), api.transactions.coverage(controller.signal),
      ]);
      if (sequence !== requestSequence.current) return;
      setItems(page.items);
      setNextCursor(page.next_cursor || null);
      setCoverage({ ...nextCoverage, items: page.coverage?.length ? page.coverage : nextCoverage.items });
      setListWarnings(page.warnings ?? []);
      setAsOf(page.as_of || '');
      setError(null);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (sequence === requestSequence.current) {
        setItems([]);
        setNextCursor(null);
        setError(messageFrom(reason));
      }
    } finally {
      if (sequence === requestSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [query, configurationVersion]);

  useEffect(() => subscribeAPIConfiguration(() => {
    requestSequence.current += 1;
    detailSequence.current += 1;
    listAbort.current?.abort();
    detailAbort.current?.abort();
    setItems([]);
    setNextCursor(null);
    setCoverage(null);
    setAccountId(null);
    setDetail(null);
    setDetailVisible(false);
    setSyncJob(null);
    setConfigurationVersion((version) => version + 1);
  }), []);

  useEffect(() => {
    setItems([]);
    setNextCursor(null);
    void loadFirstPage();
    return () => { listAbort.current?.abort(); };
  }, [loadFirstPage]);

  useEffect(() => () => {
    requestSequence.current += 1;
    detailSequence.current += 1;
    listAbort.current?.abort();
    detailAbort.current?.abort();
  }, []);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loading || refreshing || loadingMore) return;
    const sequence = requestSequence.current;
    setLoadingMore(true);
    try {
      const page = await api.transactions.list({ ...query, cursor: nextCursor });
      if (sequence !== requestSequence.current) return;
      setItems((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => !ids.has(item.id))];
      });
      setNextCursor(page.next_cursor || null);
      setListWarnings(page.warnings ?? []);
      setAsOf(page.as_of || asOf);
    } catch (reason) {
      if (sequence !== requestSequence.current) return;
      if (reason instanceof APIError && reason.code === 'history_cursor_stale') {
        setError('交易历史已更新，正在重新载入第一页。');
        await loadFirstPage(true);
      } else setError(messageFrom(reason));
    } finally {
      if (sequence === requestSequence.current) setLoadingMore(false);
    }
  }, [asOf, loadFirstPage, loading, loadingMore, nextCursor, query, refreshing]);

  const openDetail = useCallback(async (activity: AccountActivity) => {
    const sequence = ++detailSequence.current;
    detailAbort.current?.abort();
    const controller = new AbortController();
    detailAbort.current = controller;
    setDetail(activity);
    setRevisions([]);
    setDetailError(null);
    setDetailLoading(true);
    setDetailVisible(true);
    const [detailResult, revisionResult] = await Promise.allSettled([
      api.transactions.detail(activity.id, controller.signal), api.transactions.revisions(activity.id, controller.signal),
    ]);
    if (controller.signal.aborted || sequence !== detailSequence.current) return;
    if (detailResult.status === 'fulfilled') setDetail(detailResult.value);
    else setDetailError(messageFrom(detailResult.reason));
    if (revisionResult.status === 'fulfilled') setRevisions(revisionResult.value.items);
    else if (detailResult.status === 'fulfilled') setDetailError(`修订历史读取失败：${messageFrom(revisionResult.reason)}`);
    setDetailLoading(false);
  }, []);

  const closeDetail = useCallback(() => {
    detailSequence.current += 1;
    detailAbort.current?.abort();
    setDetailVisible(false);
    setDetail(null);
    setRevisions([]);
    setDetailError(null);
    setDetailLoading(false);
  }, []);

  const startSync = useCallback(async () => {
    if (!canSync || (syncJob && !terminalJobStatuses.has(syncJob.status))) return;
    try {
      const job = await api.transactions.sync(accountId == null ? {} : { account_ids: [accountId] });
      setSyncJob(job);
      setError(null);
      if (terminalJobStatuses.has(job.status)) await loadFirstPage(true);
    } catch (reason) {
      setError(reason instanceof APIError && reason.status === 403 ? '当前账号没有同步交易历史的权限。' : messageFrom(reason));
    }
  }, [accountId, canSync, loadFirstPage, syncJob]);

  const syncJobId = syncJob?.id || syncJob?.job_id;
  useEffect(() => {
    if (!syncJobId || terminalJobStatuses.has(syncJob?.status || '')) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const next = await api.transactions.job(syncJobId);
        if (cancelled) return;
        setSyncJob(next);
        if (terminalJobStatuses.has(next.status)) {
          if (next.error) setError(`历史同步未完成：${next.error}`);
          void loadFirstPage(true);
          return;
        }
      } catch (reason) {
        if (cancelled) return;
        setError(`同步状态读取失败：${messageFrom(reason)}`);
      }
      if (!cancelled) timer = setTimeout(() => { void poll(); }, 1500);
    };
    timer = setTimeout(() => { void poll(); }, 800);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [loadFirstPage, syncJob?.status, syncJobId]);

  const accountOptions = useMemo(() => ['全部账户', ...(coverage?.accounts.map(accountLabel) ?? [])], [coverage]);
  const selectedAccount = coverage?.accounts.find((account) => account.id === accountId);
  const selectedAccountLabel = selectedAccount ? accountLabel(selectedAccount) : '全部账户';
  const onAccountChange = useCallback((label: string) => {
    setAccountId(label === '全部账户' ? null : coverage?.accounts.find((account) => accountLabel(account) === label)?.id ?? null);
  }, [coverage]);
  const warnings = useMemo(() => [...new Set([...listWarnings, ...capabilityWarnings(coverage, accountId)])], [accountId, coverage, listWarnings]);
  const rows = useMemo(() => items.map((activity, index) => ({
    activity, showDate: index === 0 || activityDate(items[index - 1]) !== activityDate(activity),
  })), [items]);

  if (!isAPIEnabled) return <DemoTransactions masked={masked} />;

  const jobStatus = syncJob?.status;
  const syncing = Boolean(jobStatus && !terminalJobStatuses.has(jobStatus));
  const syncLabel = syncing ? '同步中…' : jobStatus === 'partial' ? '部分完成' : jobStatus === 'failed' || jobStatus === 'needs_action' ? '需处理' : '同步';

  return (
    <View style={styles.flexOne}>
      <View style={styles.transactionHeader}>
        <View style={styles.titleRow}>
          <Text style={styles.screenTitle}>交易记录</Text>
          {canSync ? (
            <Pressable accessibilityRole="button" disabled={syncing} onPress={() => { void startSync(); }} style={({ pressed }) => [styles.historySyncButton, syncing && styles.historySyncButtonDisabled, pressed && styles.pressed]}>
              {syncing ? <ActivityIndicator size="small" color={colors.surface} /> : null}
              <Text style={styles.historySyncButtonText}>{syncLabel}</Text>
            </Pressable>
          ) : <Text style={styles.historyReadOnly}>只读权限</Text>}
        </View>
        <FilterChips options={filters} value={filter} onChange={setFilter} />
        {accountOptions.length > 1 ? <FilterChips options={accountOptions} value={selectedAccountLabel} onChange={onAccountChange} /> : null}
      </View>

      {warnings.length ? (
        <View style={styles.historyWarning}>
          <Text style={styles.insightTitle}>历史范围需要留意</Text>
          {warnings.slice(0, 3).map((warning, index) => <Text key={`${warning}-${index}`} style={styles.insightBody}>{warning}</Text>)}
        </View>
      ) : null}
      {error ? (
        <View style={styles.historyError}>
          <Text style={styles.insightTitle}>交易历史读取失败</Text>
          <Text style={styles.insightBody}>{error}</Text>
          <Pressable onPress={() => { void loadFirstPage(true); }} style={({ pressed }) => [styles.historyRetry, pressed && styles.pressed]}>
            <Text style={styles.historyRetryText}>重试</Text>
          </Pressable>
        </View>
      ) : null}
      {syncJob ? (
        <View style={styles.historyJobStatus}>
          <Text style={styles.historyJobTitle}>历史同步</Text>
          <Text style={styles.historyJobText}>{syncJobText(syncJob)}</Text>
        </View>
      ) : null}

      <FlatList
        data={rows}
        keyExtractor={({ activity }) => activity.id}
        onEndReached={() => { void loadMore(); }}
        onEndReachedThreshold={0.4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void loadFirstPage(true); }} tintColor={colors.up} />}
        contentContainerStyle={[styles.transactionList, rows.length === 0 && styles.historyEmptyList]}
        ListEmptyComponent={loading ? <ActivityIndicator style={styles.historyLoading} color={colors.selected} /> : <EmptyState title="暂无交易" body={coverageText(coverage, accountId) || '当前筛选条件下没有已入库的账户活动。'} />}
        ListFooterComponent={rows.length ? (
          <View>
            {loadingMore ? <ActivityIndicator style={styles.historyMoreLoading} color={colors.selected} /> : null}
            <Text style={styles.disclosure}>{coverageText(coverage, accountId)}{asOf ? ` · 数据截至 ${asOf}` : ''}{'\n'}报表导入与复杂冲突处理请使用 Web / 桌面端。</Text>
          </View>
        ) : null}
        renderItem={({ item: row }) => {
          const { activity } = row;
          const presentation = presentActivityType(activity.type);
          const secondary = Object.keys(activity.cash_effects_by_currency).length ? maskedCashEffects(activity, masked) : maskedQuantityEffects(activity, masked);
          return (
            <View>
              {row.showDate ? <Text style={styles.dateHeader}>{formatDateHeader(activityDate(activity))}</Text> : null}
              <Pressable accessibilityHint="打开交易详情" accessibilityRole="button" onPress={() => { void openDetail(activity); }} style={({ pressed }) => [styles.transactionRow, pressed && styles.transactionRowPressed]}>
                <View style={[styles.transactionBadge, { backgroundColor: presentation.tint }]}>
                  <Text style={[styles.badgeText, { color: presentation.color }]}>{presentation.badge}</Text>
                </View>
                <View style={styles.flexOne}>
                  <Text numberOfLines={1} style={styles.transactionTicker}>{primarySymbol(activity)}</Text>
                  <Text numberOfLines={1} style={styles.transactionMeta}>{activity.provider} · {activity.provider_account_id} · {statusLabel(activity.status, activity.booking_status)}</Text>
                </View>
                <View style={styles.transactionActivityRight}>
                  <Text numberOfLines={1} ellipsizeMode="middle" style={[styles.mono, styles.transactionValue]}>{activityPrimaryValue(activity, masked)}</Text>
                  <Text numberOfLines={1} ellipsizeMode="middle" style={[styles.mono, styles.transactionSub]}>{secondary}</Text>
                </View>
              </Pressable>
            </View>
          );
        }}
      />

      <TransactionDetailModal visible={detailVisible} activity={detail} revisions={revisions} masked={masked} loading={detailLoading} error={detailError} onClose={closeDetail} />
    </View>
  );
}
