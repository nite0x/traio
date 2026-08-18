import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import {
  DEFAULT_API_BASE,
  getAPIConfiguration,
  resetAPIConfiguration,
  saveAPIConfiguration,
  testAPIConfiguration,
} from '../data/api';
import { styles } from '../styles';
import { Card } from './ui';

export function ServerConfigCard({ showToast }: { showToast: (message: string) => void }) {
  const [draft, setDraft] = useState({ baseUrl: DEFAULT_API_BASE, token: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getAPIConfiguration().then(setDraft);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await testAPIConfiguration(draft);
      const saved = await saveAPIConfiguration(draft);
      setDraft(saved);
      showToast('服务端配置已保存并连接成功');
    } catch (reason) {
      showToast(`连接失败：${reason instanceof Error ? reason.message : String(reason)}`);
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    const configuration = await resetAPIConfiguration();
    setDraft(configuration);
    showToast('已恢复默认服务端');
  };

  return (
    <Card style={[styles.screenInsetCard, styles.serverConfigCard]}>
      <Text style={styles.configLabel}>Core 地址</Text>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        value={draft.baseUrl}
        onChangeText={(baseUrl) => setDraft((current) => ({ ...current, baseUrl }))}
        placeholder={DEFAULT_API_BASE}
        style={styles.configInput}
      />
      <Text style={styles.configLabel}>API Token（可选）</Text>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        value={draft.token}
        onChangeText={(token) => setDraft((current) => ({ ...current, token }))}
        placeholder="Bearer Token"
        style={styles.configInput}
      />
      <Text style={styles.settingDesc}>默认连接 {DEFAULT_API_BASE}；Token 在原生端使用安全存储保存。</Text>
      <View style={styles.configActions}>
        <Pressable onPress={() => { void reset(); }} style={({ pressed }) => [styles.configButton, pressed && styles.pressed]}>
          <Text style={styles.configButtonText}>恢复默认</Text>
        </Pressable>
        <Pressable disabled={saving} onPress={() => { void save(); }} style={({ pressed }) => [styles.configButton, styles.configButtonPrimary, pressed && styles.pressed]}>
          <Text style={styles.configButtonPrimaryText}>{saving ? '连接中…' : '测试并保存'}</Text>
        </Pressable>
      </View>
    </Card>
  );
}
