import { Appear, Button, Card, EmptyState, Hero, Screen, SectionTitle, TAB_BAR_SPACE, Text, useTheme, useToast } from '@basalt/core';
import { useFocusEffect, useRouter } from 'expo-router';
import Clock3 from 'lucide-react-native/icons/clock-3';
import Send from 'lucide-react-native/icons/send';
import React, { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { CapturedNotification } from '../../../modules/pulse-listener';
import { AppAvatar, NotificationRow } from '../../components/NotificationRow';
import { Listener, digestTimesSetting, quietHoursSetting } from '../../lib/settings';
import { clock } from '../../lib/time';

export default function Digest() {
  const { spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<CapturedNotification[] | null>(null);
  const [times] = digestTimesSetting.use();
  const [quiet] = quietHoursSetting.use();

  useFocusEffect(
    useCallback(() => {
      Listener.query(null, null, 'digest', null, null, 400)
        .then((rows) => setItems(rows.filter((r) => r.postedAt > Listener.digestSince())))
        .catch(() => setItems([]));
    }, []),
  );

  const groups = useMemo(() => {
    const map = new Map<string, CapturedNotification[]>();
    for (const item of items ?? []) map.set(item.package, [...(map.get(item.package) ?? []), item]);
    return [...map.values()].sort((a, b) => b.length - a.length);
  }, [items]);

  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  // Same as Pulse.digestTimes: with no times set, quiet hours are summarised when they end.
  const all = times.length === 0 && quiet.enabled ? [quiet.end] : [...times].sort((a, b) => a - b);
  const upcoming = all.find((t) => t > minutes) ?? all[0];
  const next = upcoming === undefined ? null : clock(upcoming);

  return (
    <Screen aurora bottomSpace={TAB_BAR_SPACE}>
      <Hero overline="Notivault" title="Digest" subtitle={next ? `Next digest at ${next}. Recently held notifications are below.` : 'No digest times set. Add some in Settings.'} />
      {items && groups.length === 0 ? (
        <EmptyState icon={Clock3} title="Nothing held back" message="Make a “Hold for digest” rule for chatty apps, and their notifications collect here instead of interrupting you." />
      ) : null}
      {groups.map((rows, i) => (
        <Appear key={rows[0].package} index={i} style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppAvatar name={rows[0].app} pkg={rows[0].package} size={28} />
            <SectionTitle title={`${rows[0].app} · ${rows.length}`} />
          </View>
          <Card padded={false}>
            {rows.slice(0, 15).map((row) => (
              <NotificationRow key={row.id} item={row} onPress={() => router.push({ pathname: '/n/[id]', params: { id: String(row.id) } })} />
            ))}
            {rows.length > 15 ? (
              <Text variant="caption" color="textMuted" style={{ padding: spacing.md }}>
                and {rows.length - 15} more
              </Text>
            ) : null}
          </Card>
        </Appear>
      ))}
      <Button
        label="Send the digest notification now"
        icon={Send}
        variant="secondary"
        onPress={() => {
          try {
            const count = Listener.sendDigestNow();
            if (count > 0) toast('Digest sent', 'success');
            else if (count === 0) toast('Nothing new has been held since the last digest.');
            else toast('Allow notifications for Notivault to get digests.', 'danger');
          } catch {
            toast('Could not send the digest.', 'danger');
          }
        }}
      />
    </Screen>
  );
}
