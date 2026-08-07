import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import {
  Pressable,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { styles } from '../styles';
import { colors } from '../theme';

export function Money({ children, masked, style }: { children: string; masked: boolean; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.mono, style]}>{masked ? '••••••' : children}</Text>;
}

export function Delta({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const color = children.trim().startsWith('-') ? colors.down : colors.up;
  return <Text style={[styles.mono, { color }, style]}>{children}</Text>;
}

export function Swatch({ color }: { color: string }) {
  return <View style={[styles.swatch, { backgroundColor: color }]} />;
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {right}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function Metric({ label, value, align = 'left' }: { label: string; value: string; align?: 'left' | 'center' | 'right' }) {
  return (
    <View style={[styles.metric, align === 'center' && styles.alignCenter, align === 'right' && styles.alignRight]}>
      <Text style={styles.meta}>{label}</Text>
      <Text style={[styles.metricValue, { textAlign: align }]}>{value}</Text>
    </View>
  );
}

export function InfoRow({ label, value, masked = false, onPress }: { label: string; value: string; masked?: boolean; onPress?: () => void }) {
  const content = (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <View style={styles.infoRight}>
        <Money masked={masked} style={styles.infoValue}>{value}</Money>
        {onPress && <Ionicons name="chevron-forward" size={14} color={colors.tertiary} />}
      </View>
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{content}</Pressable> : content;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.emptyState}>
      <Ionicons name="file-tray-outline" size={28} color={colors.tertiary} />
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );
}

export function Toggle({ value, onValueChange, label }: { value: boolean; onValueChange: (value: boolean) => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={[styles.toggle, value && styles.toggleOn]}
    >
      <View style={[styles.toggleKnob, value && styles.toggleKnobOn]} />
    </Pressable>
  );
}

export function FilterChips<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <View style={styles.chips}>
      {options.map((option) => {
        const active = value === option;
        return (
          <Pressable key={option} onPress={() => onChange(option)} style={[styles.chip, active && styles.chipActive]}>
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{option}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
