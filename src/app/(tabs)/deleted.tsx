import { Button, Card, EmptyState, Hero, TAB_BAR_SPACE, Text, formatRelativeTime, useTheme } from '@basalt/core';
import { useRouter } from 'expo-router';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CapturedNotification, MediaItem } from '../../../modules/pulse-listener';
import { Bubble } from '../../components/Bubble';
import { SavedFile } from '../../components/SavedFile';
import { SetupCard } from '../../components/SetupCard';
import { KIND_LABEL } from '../../lib/messages';
import { Listener } from '../../lib/settings';
import { useLive } from '../../lib/useLive';

type Row = { key: string; at: number; note: CapturedNotification } | { key: string; at: number; file: MediaItem };

/** The reason to have Notivault: what people took back, still readable and playable. */
export default function Deleted() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [notes, setNotes] = useState<CapturedNotification[] | null>(null);
  const [files, setFiles] = useState<MediaItem[]>([]);
  const load = useCallback(() => {
    Listener.query(null, null, 'gone', null, null, null, 300).then(setNotes).catch(() => setNotes([]));
    Listener.media('gone', null, null, 100).then(setFiles).catch(() => {});
  }, []);
  useLive(load);

  const rows = useMemo<Row[]>(
    () =>
      [
        ...(notes ?? []).map((note) => ({ key: `n${note.id}`, at: note.goneAt ?? note.media?.goneAt ?? note.postedAt, note })),
        ...files.map((file) => ({ key: `f${file.id}`, at: file.goneAt ?? file.receivedAt, file })),
      ].sort((a, b) => b.at - a.at),
    [notes, files],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        ListHeaderComponent={
          <View style={{ paddingTop: insets.top + spacing.lg, gap: spacing.lg }}>
            <Hero title="Deleted" subtitle="Messages and files the sender deleted or changed." />
            <SetupCard />
          </View>
        }
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + TAB_BAR_SPACE + spacing.xl }}
        renderItem={({ item: row }) =>
          'note' in row ? (
            <View style={{ gap: spacing.sm }}>
              <Text variant="label" color="textMuted">
                {row.note.chat ?? row.note.title} · {row.note.app} · {formatRelativeTime(row.at)}
              </Text>
              <Bubble item={row.note} onPress={() => router.push({ pathname: '/n/[id]', params: { id: String(row.note.id) } })} />
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              <Text variant="label" color="textMuted">
                {KIND_LABEL[row.file.kind]} · {formatRelativeTime(row.at)}
              </Text>
              <Card style={{ gap: spacing.sm }}>
                <SavedFile media={row.file} title={KIND_LABEL[row.file.kind]} />
                <Text variant="caption" color="textMuted">
                  No longer in its folder. Sender not known: no notification matched it. It can also be one you sent or deleted yourself.
                </Text>
              </Card>
            </View>
          )
        }
        ListEmptyComponent={
          notes === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <EmptyState
              icon={ShieldCheck}
              title="Nothing deleted so far"
              message="When someone deletes a message after you got its notification, the original stays here."
              action={<Button label="What can be saved?" variant="ghost" onPress={() => router.push('/limits')} />}
            />
          )
        }
      />
    </View>
  );
}
