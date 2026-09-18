import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabBar } from './src/components/TabBar';
import { useAuthAPI, usePortfolioAPI, type AuthPrincipal } from './src/data/api';
import { holdings as demoHoldings } from './src/data/portfolio';
import { CashScreen } from './src/screens/CashScreen';
import { HoldingsScreen } from './src/screens/HoldingsScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { OverviewScreen } from './src/screens/OverviewScreen';
import { PositionDetailScreen } from './src/screens/PositionDetailScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { TransactionsScreen } from './src/screens/TransactionsScreen';
import { styles } from './src/styles';
import { colors } from './src/theme';
import type { Route, Tab } from './src/types';

const tabRoutes: Route[] = ['overview', 'holdings', 'transactions', 'settings'];

function AppContent({ principal, onLogout }: { principal: AuthPrincipal; onLogout: () => Promise<void> }) {
  const insets = useSafeAreaInsets();
  const [route, setRoute] = useState<Route>('overview');
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [masked, setMasked] = useState(false);
  const [selectedTicker, setSelectedTicker] = useState('NVDA');
	const [toast, setToast] = useState('');
	const portfolio = usePortfolioAPI();
	const visibleHoldings = portfolio.data ? portfolio.data.holdings : portfolio.enabled ? [] : demoHoldings;
  const canSyncHistory = principal.permissions
    ? principal.permissions.includes('broker.sync')
    : principal.role !== 'viewer';
  const topInset = Platform.OS === 'web' ? 54 : insets.top;
  const bottomInset = Platform.OS === 'web' ? 10 : insets.bottom;

  const selectTab = (tab: Tab) => {
    setActiveTab(tab);
    setRoute(tab);
  };

  const notify = (text: string) => {
    setToast(text);
    setTimeout(() => setToast(''), 2200);
  };

  return (
    <View style={[styles.app, { paddingTop: topInset }]}>
      <StatusBar style="dark" />
      <View style={styles.page}>
        {route === 'overview' && (
          <OverviewScreen
            masked={masked}
            onMaskedChange={setMasked}
            onCash={() => setRoute('cash')}
			  onHoldings={() => selectTab('holdings')}
			  portfolio={portfolio.data}
			  holdings={visibleHoldings}
			  refreshing={portfolio.refreshing}
			  onRefresh={portfolio.enabled ? portfolio.refresh : undefined}
			  error={portfolio.error}
			  connected={portfolio.enabled}
          />
        )}
        {route === 'holdings' && (
          <HoldingsScreen
			masked={masked}
			items={visibleHoldings}
            onDetail={(ticker) => {
              setSelectedTicker(ticker);
              setRoute('position');
            }}
          />
        )}
        {route === 'position' && (
		  <PositionDetailScreen ticker={selectedTicker} masked={masked} items={visibleHoldings} onBack={() => setRoute('holdings')} />
        )}
		{route === 'cash' && <CashScreen masked={masked} portfolio={portfolio.data} connected={portfolio.enabled} onBack={() => setRoute('overview')} />}
		{route === 'transactions' && <TransactionsScreen masked={masked} canSync={canSyncHistory} />}
		{route === 'settings' && <SettingsScreen showToast={notify} onLogout={onLogout} />}
      </View>
      {tabRoutes.includes(route) && (
        <View style={{ paddingBottom: bottomInset, backgroundColor: colors.bg }}>
          <TabBar active={activeTab} onSelect={selectTab} />
        </View>
      )}
      {!!toast && (
        <View style={[styles.toast, { top: topInset + 8 }]}>
          <Ionicons name="checkmark-circle" size={17} color={colors.surface} />
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider style={styles.safeProvider}>
      <View style={styles.previewRoot}>
		<AuthRoot />
      </View>
    </SafeAreaProvider>
  );
}

function AuthRoot() {
  const auth = useAuthAPI();
  if (!auth.principal) {
    return (
      <LoginScreen
        mode={auth.mode}
        loading={auth.loading}
        error={auth.error}
        onLogin={auth.login}
        onRetry={auth.refresh}
      />
    );
  }
  return <AppContent principal={auth.principal} onLogout={auth.logout} />;
}
