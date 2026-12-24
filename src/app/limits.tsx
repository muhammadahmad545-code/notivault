import { Card, Header, Screen, SectionTitle, Text, useTheme } from '@basalt/core';
import { useRouter } from 'expo-router';
import Check from 'lucide-react-native/icons/check';
import X from 'lucide-react-native/icons/x';
import React from 'react';
import { View } from 'react-native';
import { CAN, CANNOT } from '../lib/limits';

export function LimitList({ items, good }: { items: string[]; good: boolean }) {
  const { colors, spacing } = useTheme();
  const Icon = good ? Check : X;
  return (
    <Card style={{ gap: spacing.md }}>
      {items.map((line) => (
        <View key={line} style={{ flexDirection: 'row', gap: spacing.md }}>
          <Icon size={18} color={good ? colors.success : colors.textMuted} style={{ marginTop: 2 }} />
          <Text style={{ flex: 1 }}>{line}</Text>
        </View>
      ))}
    </Card>
  );
}

export default function Limits() {
  const router = useRouter();
  return (
    <Screen>
      <Header title="What can be saved" onBack={() => router.back()} />
      <SectionTitle title="Notivault can" />
      <LimitList items={CAN} good />
      <SectionTitle title="Notivault cannot" />
      <LimitList items={CANNOT} good={false} />
    </Screen>
  );
}
