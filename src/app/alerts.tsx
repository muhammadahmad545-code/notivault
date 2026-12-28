import { EmptyState, Header, IconButton, Pressable, Text, formatRelativeTime, toMessage, useTheme, useToast } from '@basalt/core';
import { useRouter } from 'expo-router';
import BellDot from 'lucide-react-native/icons/bell-dot';
import ExternalLink from 'lucide-react-native/icons/external-link';
import Trash2 from 'lucide-react-native/icons/trash';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { HintSummary } from '../../modules/pulse-listener';
import { AppIcon } from '../components/AppIcon';
import { Listener } from '../lib/settings';
import { useLive } from '../lib/useLive';
import { useOpenSource } from '../lib/useOpenSource';

/** "Sent you a Snap": nothing to read here, so one tap goes to the app that has it. */
export default function Alerts() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const open = useOpenSource();
  const [items, setItems] = useState<HintSummary[] | null>(null);
  const load = useCallback(() => {
    Listener.hints().then(setItems).catch(() => setItems([]));
  }, []);
  useLive(load);

  const clear = () =>
    Alert.alert('Clear these alerts?', 'They are deleted from Notivault only.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => void Listener.clearHints().then(load).catch((error) => toast(toMessage(error), 'danger')) },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={items ?? []}
        keyExtractor={(h) => String(h.id)}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
        ListHeaderComponent={
          <View style={{ paddingTop: insets.top + spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.md }}>
            <Header title="Nothing to read" onBack={() => router.back()} right={items?.length ? <IconButton icon={Trash2} label="Clear these alerts" tone="danger" onPress={clear} /> : undefined} />
            <Text color="textMuted">These alerts only say that something is waiting. The app did not put the message itself in the notification, so it cannot be saved. Tap one to open the app. They are deleted after 7 days.</Text>
          </View>
        }
        renderItem={({ item: h }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${h.app}: ${h.title}. ${h.text}`}
            pressScale={0.99}
            onPress={() => open(h.id, h.app)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border }}
          >
            <AppIcon name={h.app} pkg={h.package} />
            <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {h.title || h.app}
              </Text>
              {h.text ? (
                <Text color="textMuted" numberOfLines={2}>
                  {h.text}
                </Text>
              ) : null}
              <Text variant="caption" color="textFaint">
                {[h.app, h.count > 1 ? `${h.count} times` : null, formatRelativeTime(h.lastAt)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <ExternalLink size={18} color={colors.textFaint} />
          </Pressable>
        )}
        ListEmptyComponent={items === null ? <ActivityIndicator color={colors.accent} /> : <EmptyState icon={BellDot} title="None right now" message="Alerts such as “sent you a Snap” are collected here, out of the way of real messages." />}
      />
    </View>
  );
}
