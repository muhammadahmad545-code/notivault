import { EmptyState, Header, IconButton, Text, toMessage, useTheme, useToast } from '@basalt/core';
import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Bell from 'lucide-react-native/icons/bell';
import BellOff from 'lucide-react-native/icons/bell-off';
import ExternalLink from 'lucide-react-native/icons/external-link';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Trash2 from 'lucide-react-native/icons/trash';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CapturedNotification } from '../../modules/pulse-listener';
import { Bubble } from '../components/Bubble';
import { dayLabel } from '../lib/messages';
import { chatRule, setChatRule } from '../lib/rules';
import { Listener, rulesSetting, syncNative } from '../lib/settings';
import { useLive } from '../lib/useLive';
import { useOpenSource } from '../lib/useOpenSource';

const PAGE = 60;

/** One person or group: everything they sent, deleted messages included, newest at the bottom. */
export default function Chat() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const openSource = useOpenSource();
  const { pkg, app, name } = useLocalSearchParams<{ pkg: string; app: string; name: string }>();
  const [items, setItems] = useState<CapturedNotification[] | null>(null);
  const [rules, setRules] = rulesSetting.use();
  const more = useRef(true);
  const size = useRef(PAGE);
  const busy = useRef(false);

  // Reloading keeps as many messages as are already on screen, so nothing jumps while reading.
  const load = useCallback(() => {
    const wanted = size.current;
    Listener.query(null, pkg, null, name, null, null, wanted)
      .then((rows) => {
        more.current = rows.length === wanted;
        setItems(rows);
      })
      .catch(() => setItems((now) => now ?? []));
  }, [pkg, name]);
  useLive(load);

  const older = () => {
    const last = items?.[items.length - 1];
    if (!last || !more.current || busy.current) return;
    busy.current = true;
    Listener.query(null, pkg, null, name, last.postedAt, last.id, PAGE)
      .then((rows) => {
        more.current = rows.length === PAGE;
        size.current = Math.min(500, size.current + rows.length);
        setItems((now) => [...(now ?? []), ...rows.filter((r) => !now?.some((x) => x.id === r.id))]);
      })
      .catch(() => {})
      .finally(() => {
        busy.current = false;
      });
  };

  const quiet = chatRule(rules, pkg, name)?.action === 'mute';
  const toggleQuiet = () => {
    setRules(setChatRule(rules, Crypto.randomUUID(), pkg, name, quiet ? null : 'mute'));
    const error = syncNative();
    toast(error ?? (quiet ? `${name} shows notifications again` : `${name} is quiet now. Messages are still saved here.`), error ? 'danger' : 'success');
  };

  const remove = () =>
    Alert.alert(`Delete the chat with ${name}?`, 'All its messages and files are deleted from Notivault. The chat app itself is not touched. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          Listener.deleteChat(pkg, name)
            .then(() => router.back())
            .catch((error) => toast(toMessage(error), 'danger'));
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingBottom: insets.bottom }}>
      <View style={{ paddingTop: insets.top + spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <Header
          title={name}
          subtitle={app}
          onBack={() => router.back()}
          right={
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              {items?.length ? <IconButton icon={ExternalLink} label={`Open in ${app}`} onPress={() => openSource(items[0].id, app)} /> : null}
              <IconButton icon={quiet ? BellOff : Bell} tone={quiet ? 'accent' : 'text'} label={quiet ? 'Stop quieting this chat' : 'Quiet this chat'} onPress={toggleQuiet} />
              <IconButton icon={Trash2} label="Delete chat" tone="danger" onPress={remove} />
            </View>
          }
        />
      </View>
      {items === null ? <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} /> : null}
      {items?.length === 0 ? <EmptyState icon={MessageCircle} title="Nothing saved" message="Messages from this chat were deleted, or are older than your history setting." /> : null}
      <FlatList
        inverted
        data={items ?? []}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        renderItem={({ item, index }) => {
          const before = items?.[index + 1];
          const day = dayLabel(item.postedAt);
          return (
            <View style={{ gap: spacing.md }}>
              {!before || dayLabel(before.postedAt) !== day ? (
                <Text variant="caption" color="textFaint" align="center">
                  {day}
                </Text>
              ) : null}
              <Bubble item={item} onPress={() => router.push({ pathname: '/n/[id]', params: { id: String(item.id) } })} />
            </View>
          );
        }}
        onEndReached={older}
        onEndReachedThreshold={0.5}
      />
    </View>
  );
}
