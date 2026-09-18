import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AccountActivity, ActivityRevision } from '../data/api';
import {
  formatCashEffect,
  formatDateTime,
  formatDecimal,
  formatSource,
  presentActivityType,
  primarySymbol,
  statusLabel,
} from '../data/activityFormat';
import { styles } from '../styles';
import { colors } from '../theme';
import { Card, Divider, Money } from './ui';

interface TransactionDetailModalProps {
  visible: boolean;
  activity: AccountActivity | null;
  revisions: ActivityRevision[];
  masked: boolean;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

function DetailRow({ label, value, masked = false }: { label: string; value: string; masked?: boolean }) {
  return (
    <View style={styles.activityDetailRow}>
      <Text style={styles.activityDetailLabel}>{label}</Text>
      <Money masked={masked} style={styles.activityDetailValue}>{value}</Money>
    </View>
  );
}

function revisionTitle(revision: ActivityRevision, index: number): string {
  return revision.revision == null ? `修订 ${index + 1}` : `修订 ${revision.revision}`;
}

export function TransactionDetailModal({
  visible,
  activity,
  revisions,
  masked,
  loading,
  error,
  onClose,
}: TransactionDetailModalProps) {
  const presentation = activity ? presentActivityType(activity.type) : null;

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={visible} onRequestClose={onClose}>
      <SafeAreaView style={styles.activityModal} edges={['top', 'bottom']}>
        <View style={styles.activityModalHeader}>
          <View style={styles.flexOne}>
            <Text style={styles.activityModalEyebrow}>交易详情</Text>
            <Text numberOfLines={1} style={styles.activityModalTitle}>
              {activity ? primarySymbol(activity) : '读取中…'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="关闭交易详情"
            accessibilityRole="button"
            hitSlop={10}
            onPress={onClose}
            style={({ pressed }) => [styles.activityModalClose, pressed && styles.pressed]}
          >
            <Ionicons name="close" size={20} color={colors.ink} />
          </Pressable>
        </View>

        {loading && !activity ? <ActivityIndicator style={styles.activityDetailLoading} color={colors.selected} /> : null}
        {error ? (
          <View style={[styles.insight, styles.activityDetailNotice]}>
            <Text style={styles.insightTitle}>详情读取失败</Text>
            <Text style={styles.insightBody}>{error}</Text>
          </View>
        ) : null}

        {activity ? (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.activityDetailContent}>
            <View style={styles.activityDetailHeading}>
              {presentation ? (
                <View style={[styles.transactionBadge, { backgroundColor: presentation.tint }]}>
                  <Text style={[styles.badgeText, { color: presentation.color }]}>{presentation.badge}</Text>
                </View>
              ) : null}
              <View style={styles.flexOne}>
                <Text style={styles.activityDetailType}>{presentation?.label || activity.type}</Text>
                <Text style={styles.activityDetailMeta}>{statusLabel(activity.status, activity.booking_status)}</Text>
              </View>
            </View>

            <Text style={styles.detailSectionLabel}>账户与时间</Text>
            <Card style={styles.activityDetailCard}>
              <DetailRow label="账户" value={`${activity.provider} · ${activity.provider_account_id}`} />
              <Divider />
              <DetailRow label="发生时间" value={formatDateTime(activity.occurred_at)} />
              <Divider />
              <DetailRow label="成交日" value={activity.trade_date || '—'} />
              <Divider />
              <DetailRow label="结算日" value={activity.settlement_date || '—'} />
              {activity.subtype ? <><Divider /><DetailRow label="子类型" value={activity.subtype} /></> : null}
              {activity.description ? <><Divider /><DetailRow label="说明" value={activity.description} /></> : null}
            </Card>

            <Text style={styles.detailSectionLabel}>原币现金变动</Text>
            <Card style={styles.activityDetailCard}>
              {Object.keys(activity.cash_effects_by_currency).length ? Object.entries(activity.cash_effects_by_currency)
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([currency, value], index) => (
                  <View key={currency}>
                    {index > 0 ? <Divider /> : null}
                    <DetailRow label={currency} value={formatCashEffect(currency, value)} masked={masked} />
                  </View>
                )) : <DetailRow label="现金" value="无现金变动" />}
            </Card>

            {activity.fill ? (
              <>
                <Text style={styles.detailSectionLabel}>成交</Text>
                <Card style={styles.activityDetailCard}>
                  <DetailRow label="方向" value={activity.fill.side || '—'} />
                  <Divider />
                  <DetailRow label="数量" value={formatDecimal(activity.fill.quantity)} masked={masked} />
                  <Divider />
                  <DetailRow
                    label="价格"
                    value={`${activity.fill.price_currency || ''} ${formatDecimal(activity.fill.price)}`.trim()}
                    masked={masked}
                  />
                  <Divider />
                  <DetailRow label="乘数" value={formatDecimal(activity.fill.multiplier)} masked={masked} />
                  <Divider />
                  <DetailRow label="执行 ID" value={activity.fill.execution_id || '—'} />
                  <Divider />
                  <DetailRow label="订单 ID" value={activity.fill.order_id || '—'} />
                </Card>
              </>
            ) : null}

            <Text style={styles.detailSectionLabel}>数量、费用与税款分录</Text>
            <Card style={styles.activityDetailCard}>
              {activity.legs.length ? activity.legs.map((leg, index) => {
                const identity = leg.symbol || (leg.instrument_id != null ? `资产 #${leg.instrument_id}` : leg.currency) || '分录';
                const component = leg.component || leg.kind || '变动';
                return (
                  <View key={`${identity}-${component}-${index}`} style={index > 0 ? styles.topHairline : undefined}>
                    <View style={styles.activityLegRow}>
                      <View style={styles.flexOne}>
                        <Text style={styles.activityLegTitle}>{component}</Text>
                        <Text style={styles.activityLegMeta}>{identity}</Text>
                      </View>
                      <View style={styles.alignRight}>
                        {leg.quantity_delta != null ? <Money masked={masked} style={styles.activityLegValue}>{`数量 ${formatDecimal(leg.quantity_delta)}`}</Money> : null}
                        {leg.cash_delta != null ? <Money masked={masked} style={styles.activityLegValue}>{formatCashEffect(leg.currency || '—', leg.cash_delta)}</Money> : null}
                      </View>
                    </View>
                    {(leg.effective_date || leg.settlement_date) ? (
                      <Text style={styles.activityLegDates}>
                        生效 {leg.effective_date || '—'} · 结算 {leg.settlement_date || '—'}
                      </Text>
                    ) : null}
                  </View>
                );
              }) : <DetailRow label="分录" value="没有可展示的标准分录" />}
            </Card>

            <Text style={styles.detailSectionLabel}>来源</Text>
            <Card style={styles.activityDetailCard}>
              {activity.sources?.length ? activity.sources.map((source, index) => (
                <View key={`${formatSource(source)}-${index}`}>
                  {index > 0 ? <Divider /> : null}
                  <DetailRow label={`来源 ${index + 1}`} value={formatSource(source)} />
                </View>
              )) : <DetailRow label="来源" value="服务端未返回来源摘要" />}
            </Card>

            <Text style={styles.detailSectionLabel}>修订</Text>
            <Card style={styles.activityDetailCard}>
              {revisions.length ? revisions.map((revision, index) => (
                <View key={`${revision.id}-${revision.revision}-${index}`}>
                  {index > 0 ? <Divider /> : null}
                  <View style={styles.activityRevisionRow}>
                    <View style={styles.flexOne}>
                      <Text style={styles.activityLegTitle}>{revisionTitle(revision, index)}</Text>
                      <Text style={styles.activityLegMeta}>
                        {[revision.description, formatDateTime(revision.occurred_at || revision.trade_date)].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={styles.activityRevisionStatus}>{statusLabel(revision.status || '', revision.booking_status)}</Text>
                  </View>
                </View>
              )) : <DetailRow label="当前版本" value={`修订 ${activity.revision}`} />}
            </Card>

            {activity.warnings.length ? (
              <View style={[styles.insight, styles.activityDetailWarning]}>
                <Text style={styles.insightTitle}>此记录需要留意</Text>
                {activity.warnings.map((warning, index) => <Text key={`${warning}-${index}`} style={styles.insightBody}>{warning}</Text>)}
              </View>
            ) : null}
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}
