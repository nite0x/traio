import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import { styles } from '../styles';
import { colors } from '../theme';
import type { Tab } from '../types';

const tabs: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap; activeIcon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'overview', label: '总览', icon: 'pie-chart-outline', activeIcon: 'pie-chart' },
  { id: 'holdings', label: '持仓', icon: 'list-outline', activeIcon: 'list' },
  { id: 'transactions', label: '交易', icon: 'swap-horizontal-outline', activeIcon: 'swap-horizontal' },
  { id: 'settings', label: '设置', icon: 'settings-outline', activeIcon: 'settings' },
];

export function TabBar({ active, onSelect }: { active: Tab; onSelect: (tab: Tab) => void }) {
  return (
    <View style={styles.tabOuter}>
      <View style={styles.tabBar}>
        {tabs.map((tab) => {
          const selected = active === tab.id;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => onSelect(tab.id)}
              style={styles.tabItem}
            >
              <Ionicons name={selected ? tab.activeIcon : tab.icon} size={18} color={selected ? colors.up : colors.tertiary} />
              <Text style={[styles.tabLabel, selected && styles.tabLabelActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
