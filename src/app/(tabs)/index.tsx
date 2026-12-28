import { Badge, EmptyState, Hero, IconButton, Pressable, TAB_BAR_SPACE, Text, UpdateCard, formatRelativeTime, useTheme, useUpdater } from '@basalt/core';
import { useRouter } from 'expo-router';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Search from 'lucide-react-native/icons/search';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatSummary } from '../../../modules/pulse-listener';
import { AppAvatar } from '../../components/AppAvatar';
import { AppIcon } from '../../components/AppIcon';
import { SetupCard } from '../../components/SetupCard';
import { Listener, UPDATE_SOURCE } from '../../lib/settings';
import { useLive } from '../../lib/useLive';

function ChatRow({ chat, onPress }: { chat: ChatSummary; onPress: () => void }) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${chat.chat}, ${chat.app}${chat.deleted ? `, ${chat.deleted} deleted` : ''}`}
      pressScale={0.99}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border }}
    >
      <AppAvatar name={chat.chat} pkg={`${chat.package}${chat.chat}`} size={46} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
            {chat.chat}
          </Text>
          <Text variant="caption" color="textFaint">
            {formatRelativeTime(chat.lastAt)}
          </Text>
        </View>
        <Text color="textMuted" numberOfLines={1}>
          {chat.text}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AppIcon name={chat.app} pkg={chat.package} size={16} />
          <Text variant="caption" color="textFaint">
            {chat.app}
          </Text>
          {chat.deleted > 0 ? <Badge label={`${chat.deleted} deleted`} tone="danger" /> : null}
        </View>
      </View>
    </Pressable>
  );
}

/** Every person and group that wrote to you, like a messaging app, with nothing missing. */
export default function Chats() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const updater = useUpdater({ source: UPDATE_SOURCE });
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const load = useCallback(() => {
    Listener.chats().then(setChats).catch(() => setChats([]));
  }, []);
  useLive(load);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={chats ?? []}
        keyExtractor={(c) => `${c.package}|${c.chat}`}
        ListHeaderComponent={
          <View style={{ paddingTop: insets.top + spacing.lg, paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: spacing.sm }}>
            <Hero title="Notivault" subtitle="Messages from any app, kept even if they are deleted." right={<IconButton icon={Search} label="Search" onPress={() => router.navigate('/all')} />} />
            <UpdateCard updater={updater} />
            <SetupCard />
          </View>
        }
        renderItem={({ item }) => <ChatRow chat={item} onPress={() => router.push({ pathname: '/chat', params: { pkg: item.package, app: item.app, name: item.chat } })} />}
        ListEmptyComponent={
          chats === null ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
          ) : (
            <EmptyState icon={MessageCircle} title="No chats yet" message="New messages from your chat apps and SMS appear here as they arrive. Email, work and other apps are under All." />
          )
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_SPACE }}
      />
    </View>
  );
}
