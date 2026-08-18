import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { ServerConfigCard } from '../components/ServerConfigCard';
import { Card, Divider, InfoRow, Toggle } from '../components/ui';
import { api, isAPIEnabled, useSettingsAPI } from '../data/api';
import { styles } from '../styles';
import { colors } from '../theme';
import type { BrokerConnection } from '../data/api';

const switches = [
  { key: 'bio' as const, title: 'Face ID 解锁', desc: '打开 App 与查看金额时验证' },
  { key: 'trade' as const, title: '下单二次确认', desc: '所有券商下单前需生物验证' },
  { key: 'alert' as const, title: '异常登录提醒', desc: '任一券商在新设备登录时通知' },
  { key: 'hide' as const, title: '截图隐藏金额', desc: '录屏或截图时自动打码' },
];

export function SettingsScreen({ showToast, onLogout }: { showToast: (text: string) => void; onLogout: () => Promise<void> }) {
  const state = useSettingsAPI();
  const demoConnections = [
    { id: -1, provider_code: 'IBKR', name: 'Interactive Brokers', environment: 'live', auth_type: 'oauth', enabled: true, status: 'connected' },
    { id: -2, provider_code: 'SCHWAB', name: 'Charles Schwab', environment: 'live', auth_type: 'oauth', enabled: true, status: 'connected' },
    { id: -3, provider_code: 'ALPACA', name: 'Alpaca', environment: 'paper', auth_type: 'api_key', enabled: true, status: 'disconnected' },
  ] as BrokerConnection[];
  const connections = isAPIEnabled ? state.connections : demoConnections;

  const latestSync = (connectionId: number) => state.syncStatus
    .filter((status) => status.connection_id === connectionId)
    .sort((left, right) => right.last_attempt_at.localeCompare(left.last_attempt_at))[0];

  const updateConnection = async (connection: BrokerConnection) => {
    if (!isAPIEnabled) {
      showToast(`已进入 ${connection.name} 授权更新流程`);
      return;
    }
    try {
      const action = await api.brokers.loginConnection(connection.id);
      if (action.url) await Linking.openURL(action.url);
      showToast(action.authenticated ? `${connection.name} 已连接` : `请完成 ${connection.name} 授权`);
      await state.refresh();
    } catch (reason) {
      showToast(`授权失败：${reason instanceof Error ? reason.message : String(reason)}`);
    }
  };

  const addConnection = async () => {
    if (!isAPIEnabled) {
      showToast('已进入券商账户连接流程');
      return;
    }
    try {
      const providers = await api.brokers.providers();
      showToast(`可连接：${providers.map((provider) => provider.display_name).join('、')}`);
    } catch (reason) {
      showToast(`读取券商列表失败：${reason instanceof Error ? reason.message : String(reason)}`);
    }
  };

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      refreshControl={isAPIEnabled ? <RefreshControl refreshing={state.loading} onRefresh={state.refresh} tintColor={colors.up} /> : undefined}
      contentContainerStyle={styles.settingsContent}
    >
      <Text style={styles.screenTitle}>设置与安全</Text>
	  {state.error && (
		<View style={[styles.insight, styles.screenInsetCard]}>
		  <Text style={styles.insightTitle}>设置同步失败</Text>
		  <Text style={styles.insightBody}>{state.error}</Text>
		</View>
      )}
      <Text style={styles.detailSectionLabel}>服务端</Text>
      <ServerConfigCard showToast={showToast} />
      <Text style={styles.detailSectionLabel}>已连接账户</Text>
      <Card style={styles.screenInsetCard}>
		{connections.length === 0 ? (
		  <View style={styles.settingRow}><Text style={styles.settingDesc}>尚未配置券商连接</Text></View>
		) : connections.map((connection, index) => {
		  const sync = latestSync(connection.id);
		  const connected = connection.enabled && connection.status === 'connected' && !sync?.last_error;
		  const code = connection.provider_code.toUpperCase();
		  const color = code === 'SCHWAB' ? colors.schwab : code === 'ALPACA' ? colors.warnText : colors.up;
		  const tint = code === 'SCHWAB' ? '#E7EBF7' : code === 'ALPACA' ? '#F6EEDF' : '#E3F1EA';
		  const meta = sync?.last_error
			? sync.last_error
			: `${connection.auth_type || '授权'} · ${sync?.synced_at ? `同步于 ${sync.synced_at}` : connection.environment}`;
		  return (
			<View key={connection.id}>
			  {index > 0 && <Divider />}
			  <AccountRow
				initials={code.slice(0, 2)}
				name={connection.name || connection.provider_code}
				meta={meta}
				color={color}
				tint={tint}
				warning={!connected}
				onUpdate={() => { void updateConnection(connection); }}
			  />
			</View>
		  );
		})}
      </Card>
      <Pressable onPress={() => { void addConnection(); }} style={({ pressed }) => [styles.addButton, styles.screenInsetCard, pressed && styles.pressed]}>
        <Ionicons name="add" size={17} color={colors.secondary} />
        <Text style={styles.addButtonText}>添加券商账户</Text>
      </Pressable>
      <Text style={styles.detailSectionLabel}>安全</Text>
      <Card style={styles.screenInsetCard}>
        {switches.map((item, index) => (
          <View key={item.key} style={[styles.settingRow, index > 0 && styles.topHairline]}>
            <View style={styles.flexOne}>
              <Text style={styles.settingTitle}>{item.title}</Text>
              <Text style={styles.settingDesc}>{item.desc}</Text>
            </View>
            <Toggle
              label={item.title}
              value={state.security[item.key]}
              onValueChange={(value) => {
				void state.updateSecurity(item.key, value).catch((reason: unknown) => {
				  showToast(`保存失败：${reason instanceof Error ? reason.message : String(reason)}`);
				});
			  }}
            />
          </View>
        ))}
      </Card>
      <Text style={styles.detailSectionLabel}>数据</Text>
      <Card style={styles.screenInsetCard}>
        <InfoRow label="同步状态" value={state.loading ? '同步中' : isAPIEnabled ? `${state.syncStatus.length} 项已上报` : '演示模式'} />
        <Divider />
		<InfoRow label="立即同步全部账户" value="" onPress={() => {
		  if (!isAPIEnabled) return showToast('演示模式无法同步');
		  void api.portfolio.sync().then(state.refresh).then(() => showToast('账户同步完成')).catch((reason: unknown) => showToast(`同步失败：${reason instanceof Error ? reason.message : String(reason)}`));
		}} />
        <Divider />
		<InfoRow label="连接配置" value={isAPIEnabled ? `${connections.length} 个` : '未连接 Core'} />
        <Divider />
        <InfoRow label="退出登录" value="" onPress={() => {
          void onLogout().catch((reason: unknown) => showToast(`退出失败：${reason instanceof Error ? reason.message : String(reason)}`));
        }} />
      </Card>
    </ScrollView>
  );
}

interface AccountRowProps {
  initials: string;
  name: string;
  meta: string;
  color: string;
  tint: string;
  warning?: boolean;
  onUpdate?: () => void;
}

function AccountRow({ initials, name, meta, color, tint, warning, onUpdate }: AccountRowProps) {
  return (
    <View style={[styles.accountRow, warning && styles.warningRow]}>
      <View style={[styles.monogram, { backgroundColor: tint }]}>
        <Text style={[styles.monogramText, { color }]}>{initials}</Text>
      </View>
      <View style={styles.flexOne}>
        <Text style={styles.rowTitle}>{name}</Text>
        <Text numberOfLines={1} style={[styles.rowMeta, warning && { color: colors.warnText }]}>{meta}</Text>
      </View>
      {warning ? (
        <Pressable onPress={onUpdate} style={styles.updatePill}><Text style={styles.updateText}>更新</Text></Pressable>
      ) : (
        <Text style={styles.okText}>正常</Text>
      )}
    </View>
  );
}
