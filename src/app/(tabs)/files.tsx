import { Badge, Card, Chip, EmptyState, Hero, IconButton, TAB_BAR_SPACE, Text, toMessage, useTheme, useToast } from '@basalt/core';
import { useRouter } from 'expo-router';
import FolderHeart from 'lucide-react-native/icons/folder-heart';
import Share2 from 'lucide-react-native/icons/share-2';
import Star from 'lucide-react-native/icons/star';
import Trash2 from 'lucide-react-native/icons/trash';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MediaItem } from '../../../modules/pulse-listener';
import { SavedFile, useOpenFile } from '../../components/SavedFile';
import { SetupCard } from '../../components/SetupCard';
import { KIND_LABEL, dayLabel, timeOf } from '../../lib/messages';
import { Listener, type SavedKind } from '../../lib/settings';
import { useLive } from '../../lib/useLive';

const PAGE = 40;
const FILTERS: { value: SavedKind; label: string }[] = [
  { value: 'voice', label: 'Voice notes' },
  { value: 'photo', label: 'Photos' },
  { value: 'video', label: 'Videos' },
  { value: 'document', label: 'Documents' },
];

/** Voice notes, photos, videos and documents copied from the folders the user connected. */
export default function Files() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const open = useOpenFile();
  const [kind, setKind] = useState<SavedKind>('voice');
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const size = useRef(PAGE);
  const latest = useRef(0);

  const load = useCallback(() => {
    const request = ++latest.current;
    Listener.media(kind, null, null, size.current)
      .then((rows) => request === latest.current && setItems(rows))
      .catch(() => request === latest.current && setItems([]));
  }, [kind]);
  useLive(load);

  const older = () => {
    if (!items || items.length < size.current || size.current >= 500) return;
    size.current += PAGE;
    load();
  };

  const star = (m: MediaItem) => {
    Listener.starMedia(m.id, !m.starred)
      .then(() => {
        load();
        toast(m.starred ? 'No longer starred' : 'Starred: kept until you delete it', 'success');
      })
      .catch((error) => toast(toMessage(error), 'danger'));
  };

  const remove = (m: MediaItem) =>
    Alert.alert('Delete this file?', 'It is deleted from Notivault only.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void Listener.deleteMedia(m.id).then(load).catch((error) => toast(toMessage(error), 'danger')) },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={items ?? []}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + TAB_BAR_SPACE + spacing.xl }}
        ListHeaderComponent={
          <View style={{ paddingTop: insets.top + spacing.lg, gap: spacing.lg }}>
            <Hero title="Files" subtitle="Copies of new files from the folders you connected." />
            <SetupCard />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {FILTERS.map((f) => (
                <Chip
                  key={f.value}
                  label={f.label}
                  selected={kind === f.value}
                  onPress={() => {
                    if (f.value === kind) return;
                    size.current = PAGE;
                    setItems(null);
                    setKind(f.value);
                  }}
                />
              ))}
            </ScrollView>
          </View>
        }
        renderItem={({ item: m }) => {
          const who = m.chat ? (m.sender ? `${m.sender} in ${m.chat}` : m.chat) : null;
          return (
            <Card style={{ gap: spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={1} onPress={m.noteId ? () => router.push({ pathname: '/n/[id]', params: { id: String(m.noteId) } }) : undefined}>
                    {who ? (m.sure ? who : `Probably ${who}`) : 'Sender not known'}
                  </Text>
                  <Text variant="caption" color="textMuted">
                    {dayLabel(m.receivedAt)}, {timeOf(m.receivedAt)}
                  </Text>
                </View>
                {m.kind === 'photo' || m.kind === 'voice' || m.kind === 'audio' ? <IconButton icon={Share2} label="Share" onPress={() => open(m.id, true)} /> : null}
                <IconButton icon={Star} label={m.starred ? 'Unstar' : 'Star'} tone={m.starred ? 'accent' : 'text'} onPress={() => star(m)} />
                <IconButton icon={Trash2} label="Delete" tone="danger" onPress={() => remove(m)} />
              </View>
              <SavedFile media={m} title={who ?? KIND_LABEL[m.kind]} />
              {m.gone === 'deleted' ? <Badge label="Deleted by sender" tone="danger" /> : m.goneAt ? <Badge label="No longer in its folder" tone={m.goneBy === 'removed' ? 'danger' : 'muted'} /> : null}
            </Card>
          );
        }}
        onEndReached={older}
        onEndReachedThreshold={0.6}
        ListEmptyComponent={
          items === null ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <EmptyState icon={FolderHeart} title="Nothing here yet" message="Connect an app’s folder in Settings, and every new file in it is copied here within seconds. Older files are not." />
          )
        }
      />
    </View>
  );
}
