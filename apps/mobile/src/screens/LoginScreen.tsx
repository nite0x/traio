import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { ServerConfigCard } from '../components/ServerConfigCard';
import { Card } from '../components/ui';
import { api } from '../data/api';
import type { AuthMode } from '../data/api';
import { styles } from '../styles';
import { colors } from '../theme';

interface LoginScreenProps {
  mode: AuthMode | null;
  loading: boolean;
  error: string | null;
  onLogin: (username: string, password: string) => Promise<void>;
  onRetry: () => Promise<void>;
}

export function LoginScreen({ mode, loading, error, onLogin, onRetry }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');

  const login = async () => {
    try {
      await onLogin(username, password);
    } catch {
      // The auth hook exposes the backend error below the form.
    }
  };

  const openOIDC = async () => {
    await Linking.openURL(await api.auth.loginUrl('/'));
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.loginContent}>
      <View style={styles.loginHeader}>
        <Text style={styles.loginBrand}>TRAIO</Text>
        <Text style={styles.loginTitle}>连接你的投资组合</Text>
        <Text style={styles.loginSubtitle}>默认使用 Traio 云端服务，也可以连接自己的 Core。</Text>
      </View>

      {!mode && loading && <ActivityIndicator color={colors.selected} />}

      {mode === 'password' && (
        <Card style={styles.loginCard}>
          <Text style={styles.configLabel}>用户名</Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={setUsername}
            placeholder="用户名"
            style={styles.configInput}
          />
          <Text style={styles.configLabel}>密码</Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholder="密码"
            style={styles.configInput}
          />
          <Pressable disabled={loading || !username.trim() || !password} onPress={() => { void login(); }} style={({ pressed }) => [styles.loginButton, pressed && styles.pressed]}>
            {loading ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.loginButtonText}>登录</Text>}
          </Pressable>
        </Card>
      )}

      {mode === 'oidc' && (
		<View>
		  <Pressable onPress={() => { void openOIDC(); }} style={({ pressed }) => [styles.loginButton, pressed && styles.pressed]}>
			<Text style={styles.loginButtonText}>使用浏览器登录</Text>
		  </Pressable>
		  <Pressable onPress={() => { void onRetry(); }} style={({ pressed }) => [styles.configButton, styles.loginRetryButton, pressed && styles.pressed]}>
			<Text style={styles.configButtonText}>已完成登录，重新检查</Text>
		  </Pressable>
		</View>
      )}

      {mode && !['password', 'oidc'].includes(mode) && (
        <Pressable onPress={() => { void onRetry(); }} style={({ pressed }) => [styles.loginButton, pressed && styles.pressed]}>
          <Text style={styles.loginButtonText}>重新连接</Text>
        </Pressable>
      )}

      {(error || notice) && (
        <View style={styles.loginMessage}>
          <Text style={styles.insightTitle}>{error ? '连接失败' : '配置状态'}</Text>
          <Text style={styles.insightBody}>{error || notice}</Text>
        </View>
      )}

      <Text style={styles.detailSectionLabel}>服务端配置</Text>
      <ServerConfigCard showToast={setNotice} />
    </ScrollView>
  );
}
