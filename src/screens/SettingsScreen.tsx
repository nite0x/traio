import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Card, Divider, InfoRow, Toggle } from '../components/ui';
import { styles } from '../styles';
import { colors } from '../theme';

const switches = [
  { key: 'bio' as const, title: 'Face ID 解锁', desc: '打开 App 与查看金额时验证' },
  { key: 'trade' as const, title: '下单二次确认', desc: '所有券商下单前需生物验证' },
  { key: 'alert' as const, title: '异常登录提醒', desc: '任一券商在新设备登录时通知' },
  { key: 'hide' as const, title: '截图隐藏金额', desc: '录屏或截图时自动打码' },
];

export function SettingsScreen({ showToast }: { showToast: (text: string) => void }) {
  const [security, setSecurity] = useState({ bio: true, trade: true, alert: false, hide: false });

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.settingsContent}>
      <Text style={styles.screenTitle}>设置与安全</Text>
      <Text style={styles.detailSectionLabel}>已连接账户</Text>
      <Card style={styles.screenInsetCard}>
        <AccountRow initials="IB" name="Interactive Brokers" meta="OAuth 授权 · 读取 + 交易" color={colors.up} tint="#E3F1EA" />
        <Divider />
        <AccountRow initials="CS" name="Charles Schwab" meta="OAuth 授权 · 只读" color={colors.schwab} tint="#E7EBF7" />
        <Divider />
        <AccountRow
          initials="AL"
          name="Alpaca"
          meta="API Key · 30 天后过期，需更新密钥"
          color={colors.warnText}
          tint="#F6EEDF"
          warning
          onUpdate={() => showToast('已进入 Alpaca 授权更新流程')}
        />
      </Card>
      <Pressable onPress={() => showToast('已进入券商账户连接流程')} style={({ pressed }) => [styles.addButton, styles.screenInsetCard, pressed && styles.pressed]}>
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
              value={security[item.key]}
              onValueChange={(value) => setSecurity((current) => ({ ...current, [item.key]: value }))}
            />
          </View>
        ))}
      </Card>
      <Text style={styles.detailSectionLabel}>数据</Text>
      <Card style={styles.screenInsetCard}>
        <InfoRow label="同步频率" value="实时（盘中）" />
        <Divider />
        <InfoRow label="导出持仓 CSV" value="" onPress={() => showToast('持仓 CSV 已准备导出')} />
        <Divider />
        <InfoRow label="成本基础与税务口径" value="" onPress={() => showToast('已打开成本基础说明')} />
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
