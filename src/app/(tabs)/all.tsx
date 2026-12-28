import { Card, Chip, EmptyState, Hero, Pressable, TAB_BAR_SPACE, Text, toMessage, useTheme, useToast } from '@basalt/core';
import { useFocusEffect, useRouter } from 'expo-router';
import BellDot from 'lucide-react-native/icons/bell-dot';
import BellRing from 'lucide-react-native/icons/bell-ring';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import Search from 'lucide-react-native/icons/search';
import X from 'lucide-react-native/icons/x';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppSummary, CapturedNotification, HintSummary } from '../../../modules/pulse-listener';
import { NotificationRow } from '../../components/NotificationRow';
import { dayLabel } from '../../lib/messages';
import { Listener } from '../../lib/settings';

const PAGE = 60;
type Filter = { kind: 'all' } | { kind: 'state'; state: 'muted' | 'codes' | 'starred' } | { kind: 'app'; pkg: string };
type Row = { type: 'day'; key: string; label: string } | { type: 'item'; key: string; item: CapturedNotification };

/** Everything every app showed you, searchable. */
export default function All() {
  const { colors, spacing, radius, typography } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>({ kind: 'all' });
  const [items, setItems] = useState<CapturedNotification[]>([]);
  const [apps, setApps] = useState<AppSummary[]>([]);
  const [hints, setHints] = useState<HintSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(true);
  const request = useRef(0);

  const load = useCallback(
    async (append: boolean, last: CapturedNotification | null) => {
      const id = ++request.current;
      try {
        const rows = await Listener.query(
          search.trim() || null,
          filter.kind === 'app' ? filter.pkg : null,
          filter.kind === 'state' ? filter.state : null,
          null,
          last ? last.postedAt : null,
          last ? last.id : null,
          PAGE,
        );
        if (id !== request.current) return;
        setItems((current) => (append ? [...current, ...rows] : rows));
        setMore(rows.length === PAGE);
      } catch (error) {
        if (id === request.current) toast(toMessage(error, 'Could not read your notifications.'), 'danger');
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [search, filter, toast],
  );

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => void load(false, null), search ? 220 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const refreshSummary = useCallback(() => {
    Listener.apps().then(setApps).catch(() => {});
    Listener.hints().then(setHints).catch(() => {});
  }, []);

  // Returning from a notification (starred, deleted) or a rule change shows the current list.
  useFocusEffect(
    useCallback(() => {
      refreshSummary();
      void load(false, null);
    }, [refreshSummary, load]),
  );

  useEffect(() => {
    const sub = Listener.addListener('onNotification', (row) => {
      if (row.hint) return void Listener.hints().then(setHints).catch(() => {});
      if (search || filter.kind !== 'all') return;
      setItems((current) => (current.some((r) => r.id === row.id) ? current : [row, ...current]));
    });
    return () => sub.remove();
  }, [search, filter]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    let current = '';
    for (const item of items) {
      const label = dayLabel(item.postedAt);
      if (label !== current) {
        current = label;
        out.push({ type: 'day', key: `day-${label}-${item.id}`, label });
      }
      out.push({ type: 'item', key: String(item.id), item });
    }
    return out;
  }, [items]);

  const header = (
    <View style={{ paddingTop: insets.top + spacing.lg, paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: spacing.sm }}>
      <Hero title="All notifications" subtitle="Everything worth reading, from every app you save." />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: spacing.md }}>
        <Search size={18} color={colors.textFaint} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search every notification"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Search notifications"
          autoCorrect={false}
          returnKeyType="search"
          style={[typography.body, { flex: 1, color: colors.text, paddingVertical: spacing.md }]}
        />
        {search ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12} onPress={() => setSearch('')}>
            <X size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        <Chip label="All" selected={filter.kind === 'all'} onPress={() => setFilter({ kind: 'all' })} />
        {(['starred', 'codes', 'muted'] as const).map((state) => (
          <Chip
            key={state}
            label={state === 'starred' ? 'Starred' : state === 'muted' ? 'Quieted' : 'Codes'}
            selected={filter.kind === 'state' && filter.state === state}
            onPress={() => setFilter({ kind: 'state', state })}
          />
        ))}
        {apps.slice(0, 12).map((a) => (
          <Chip key={a.package} label={`${a.app} · ${a.count}`} selected={filter.kind === 'app' && filter.pkg === a.package} onPress={() => setFilter({ kind: 'app', pkg: a.package })} />
        ))}
      </ScrollView>
      {hints.length > 0 && !search && filter.kind === 'all' ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Alerts with nothing to read" pressScale={0.99} onPress={() => router.push('/alerts')}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <BellDot size={20} color={colors.textMuted} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">Alerts with nothing to read · {hints.reduce((n, h) => n + h.count, 0)}</Text>
              <Text variant="caption" color="textMuted" numberOfLines={1}>
                {[...new Set(hints.map((h) => h.app))].join(', ')}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textFaint} />
          </Card>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        ListHeaderComponent={header}
        renderItem={({ item: row }) =>
          row.type === 'day' ? (
            <Text variant="overline" color="textMuted" style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xs }}>
              {row.label}
            </Text>
          ) : (
            <NotificationRow item={row.item} onPress={() => router.push({ pathname: '/n/[id]', params: { id: String(row.item.id) } })} />
          )
        }
        onEndReachedThreshold={0.6}
        onEndReached={() => {
          if (more && !loading && items.length > 0) void load(true, items[items.length - 1]);
        }}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => {
              void load(false, null);
              refreshSummary();
            }}
            tintColor={colors.accent}
          />
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
          ) : (
            <EmptyState
              icon={BellRing}
              title={search ? 'No matches' : 'Nothing here yet'}
              message={search ? 'Try fewer or different words.' : 'New notifications will appear here as they arrive.'}
            />
          )
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_SPACE }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={14}
        windowSize={9}
      />
    </View>
  );
}
