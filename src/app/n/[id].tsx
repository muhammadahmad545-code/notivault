import { Badge, Button, Card, Chip, Header, IconButton, Screen, SectionTitle, Text, formatRelativeTime, toMessage, useTheme, useToast } from '@basalt/core';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import BellOff from 'lucide-react-native/icons/bell-off';
import AlarmClock from 'lucide-react-native/icons/alarm-clock';
import Ban from 'lucide-react-native/icons/ban';
import Check from 'lucide-react-native/icons/check';
import Copy from 'lucide-react-native/icons/copy';
import ExternalLink from 'lucide-react-native/icons/external-link';
import KeyRound from 'lucide-react-native/icons/key-round';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Share2 from 'lucide-react-native/icons/share-2';
import Star from 'lucide-react-native/icons/star';
import Trash2 from 'lucide-react-native/icons/trash';
import { TimeField } from '../../components/TimeField';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import type { CapturedNotification } from '../../../modules/pulse-listener';
import { missingFile } from '../../components/Bubble';
import { AppIcon } from '../../components/AppIcon';
import { SavedFile, useOpenFile } from '../../components/SavedFile';
import { chatRule, conversationName, setChatRule } from '../../lib/rules';
import { saves, setSaved } from '../../lib/savedApps';
import { Listener, rulesSetting, savedAppsSetting, syncNative } from '../../lib/settings';
import { defaultReminder } from '../../lib/time';
import { useOpenSource } from '../../lib/useOpenSource';
import { requestNotifications } from '../../lib/useSetup';

const REMOVED: Record<string, string> = {
  opened: 'You opened it',
  dismissed: 'You dismissed it',
  app: 'The app cleared it, usually because the chat was read',
  pulse: 'Quieted by Notivault',
  expired: 'It expired',
  other: 'It was removed',
};

const short = (name: string) => (name.length > 24 ? `${name.slice(0, 22)}…` : name);

function laterOptions(): { label: string; at: number }[] {
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0);
  const evening = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0);
  const out = [
    { label: 'In 1 hour', at: Date.now() + 3_600_000 },
    { label: 'In 3 hours', at: Date.now() + 3 * 3_600_000 },
  ];
  if (evening.getTime() - Date.now() > 3_600_000) out.push({ label: 'This evening', at: evening.getTime() });
  out.push({ label: 'Tomorrow 9:00', at: tomorrow.getTime() });
  return out;
}

export default function Detail() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<CapturedNotification | null | undefined>(undefined);
  const [thread, setThread] = useState<CapturedNotification[]>([]);
  const [showLater, setShowLater] = useState(false);
  // "Pick a time": any time today or tomorrow, starting an hour from now on a 5-minute step.
  const [suggested] = useState(() => defaultReminder(new Date()));
  const [pickDay, setPickDay] = useState<0 | 1>(suggested.day);
  const [pickMinute, setPickMinute] = useState(suggested.minute);
  const [reminder, setReminder] = useState<number | null>(null);
  const [rules, setRules] = rulesSetting.use();
  const [savedApps, setSavedApps] = savedAppsSetting.use();
  const openFile = useOpenFile();
  const openSource = useOpenSource();

  const load = useCallback(() => {
    setReminder(Listener.reminderAt(Number(id)));
    Listener.byId(Number(id))
      .then(async (row) => {
        setItem(row);
        setThread(row && row.versions > 1 ? await Listener.versions(row.key) : []);
      })
      .catch(() => setItem(null));
  }, [id]);

  useEffect(load, [load]);

  const copy = async (text: string, label: string) => {
    // Anything with a code in it stays out of clipboard previews.
    if (item?.code) Listener.copySensitive(text);
    else await Clipboard.setStringAsync(text);
    toast(`${label} copied`, 'success');
  };

  if (item === undefined) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }
  if (item === null) {
    return (
      <Screen>
        <Header title="Not found" onBack={() => router.back()} />
        <Text color="textMuted">This notification was deleted or has expired from your history.</Text>
      </Screen>
    );
  }

  const chat = item.chat ?? conversationName(item.title);
  const quiet = chatRule(rules, item.package, chat)?.action === 'mute';
  const toggleQuiet = () => {
    setRules(setChatRule(rules, Crypto.randomUUID(), item.package, chat, quiet ? null : 'mute'));
    const error = syncNative();
    toast(error ?? (quiet ? `${chat} shows notifications again` : `${chat} is quiet now. It is still saved here.`), error ? 'danger' : 'success');
  };
  const appSaved = saves(savedApps, item.package);
  const toggleApp = () => {
    setSavedApps(setSaved(savedApps, item.package, !appSaved));
    const error = syncNative();
    toast(error ?? (appSaved ? `${item.app} is not saved any more. What is here stays.` : `${item.app} is saved again.`), error ? 'danger' : 'success');
  };
  const missing = missingFile(item);

  const toggleStar = async () => {
    try {
      await Listener.setStarred(item.id, !item.starred);
      setItem({ ...item, starred: !item.starred });
      toast(item.starred ? 'No longer starred' : 'Starred: kept until you delete it', 'success');
    } catch (error) {
      toast(toMessage(error), 'danger');
    }
  };

  const remind = async (at: number, label: string) => {
    if (!(await requestNotifications())) return toast('Allow notifications for Notivault to get reminders.', 'danger');
    try {
      await Listener.remindLater(item.id, at);
      setReminder(at);
      setShowLater(false);
      toast(`I’ll remind you ${label.toLowerCase()}`, 'success');
    } catch (error) {
      toast(toMessage(error), 'danger');
    }
  };

  const remove = () =>
    Alert.alert('Delete this notification?', 'It is deleted from Notivault only, with its saved file and any reminder.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await Listener.deleteOne(item.id);
            router.back();
          } catch (error) {
            toast(toMessage(error), 'danger');
          }
        },
      },
    ]);

  return (
    <Screen>
      <Header
        title={item.app}
        subtitle={new Date(item.postedAt).toLocaleString()}
        onBack={() => router.back()}
        right={
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <IconButton icon={Star} label={item.starred ? 'Unstar' : 'Star'} tone={item.starred ? 'accent' : 'text'} onPress={() => void toggleStar()} />
            <IconButton icon={Trash2} label="Delete" tone="danger" onPress={remove} />
          </View>
        }
      />
        <Card variant="raised" style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <AppIcon name={item.app} pkg={item.package} size={52} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="heading" selectable>
                {item.title || item.app}
              </Text>
              {item.sender ? <Text color="textMuted">from {item.sender}</Text> : null}
            </View>
          </View>
          <Text selectable style={{ fontSize: 16, lineHeight: 24 }}>
            {item.text}
          </Text>
          {item.media ? <SavedFile media={item.media} title={chat || item.app} /> : null}
          {item.media && !item.media.sure ? (
            <Text variant="caption" color="textMuted">
              Probably this file: it does not say who sent it, so it was matched by time.
            </Text>
          ) : null}
          {missing ? (
            <Text variant="caption" color="textMuted">
              {missing}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {item.gone === 'deleted' ? <Badge label={`Deleted by sender · ${formatRelativeTime(item.goneAt ?? item.postedAt)}`} tone="danger" /> : null}
            {item.gone === 'edited' ? <Badge label="This is the message before it was edited" tone="warning" /> : null}
            {item.gone !== 'deleted' && item.media?.goneBy === 'removed' ? <Badge label="The file is no longer in its folder" tone="danger" /> : null}
            {item.state === 'muted' ? <Badge label={`Quieted by “${item.ruleName}”`} tone="muted" /> : null}
            {item.removedAt ? <Badge label={`${REMOVED[item.removedBy ?? 'other']} · ${formatRelativeTime(item.removedAt)}`} tone="muted" /> : null}
          </View>
        </Card>

      {item.hint ? <Text color="textMuted">{item.app} did not put the message itself in this notification, so there is nothing more to save. Open the app to see it.</Text> : null}
      {item.code ? <Button label={`Copy code ${item.code}`} icon={KeyRound} size="lg" onPress={() => copy(item.code!, 'Code')} /> : null}
      <Button label={`Open in ${short(item.app)}`} icon={ExternalLink} size="lg" variant={item.code ? 'secondary' : 'primary'} onPress={() => openSource(item.id, item.app)} />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button label="Copy" icon={Copy} variant="secondary" onPress={() => copy(`${item.title}\n${item.text}`.trim(), 'Text')} style={{ flex: 1 }} />
        <Button label="Remind me" icon={AlarmClock} variant="secondary" onPress={() => setShowLater(!showLater)} style={{ flex: 1 }} />
      </View>
      {item.media ? <Button label="Share or save the file" icon={Share2} variant="secondary" onPress={() => openFile(item.media!.id, true)} /> : null}
      {reminder ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <AlarmClock size={20} color={colors.accent} />
          <Text style={{ flex: 1 }}>Reminder set for {new Date(reminder).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
          <Button
            label="Cancel reminder"
            variant="ghost"
            onPress={() => {
              Listener.cancelReminder(item.id);
              setReminder(null);
              toast('Reminder cancelled', 'success');
            }}
          />
        </Card>
      ) : null}
      {showLater ? (
        <Card style={{ gap: spacing.sm }}>
          <Text variant="label" color="textMuted">
            Remind me about this
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {laterOptions().map((o) => (
              <Chip key={o.label} label={o.label} onPress={() => void remind(o.at, o.label)} />
            ))}
          </View>
          <Text variant="label" color="textMuted" style={{ marginTop: spacing.sm }}>
            Or pick a time
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Chip label="Today" selected={pickDay === 0} onPress={() => setPickDay(0)} />
            <Chip label="Tomorrow" selected={pickDay === 1} onPress={() => setPickDay(1)} />
          </View>
          <TimeField label="Reminder time" minutes={pickMinute} onChange={setPickMinute} />
          {(() => {
            const now = new Date();
            const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + pickDay, Math.floor(pickMinute / 60), pickMinute % 60);
            const past = at.getTime() <= Date.now();
            const label = `${pickDay === 0 ? 'today' : 'tomorrow'} at ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
            return (
              <Button
                label={past ? 'That time has passed' : `Remind me ${label}`}
                icon={AlarmClock}
                disabled={past}
                onPress={() => void remind(at.getTime(), label)}
              />
            );
          })()}
        </Card>
      ) : null}

      {/* A chat has its own screen; other notifications show how they changed over time. */}
      {item.chat ? (
        <Button label="Open the chat" icon={MessageCircle} variant="secondary" onPress={() => router.push({ pathname: '/chat', params: { pkg: item.package, app: item.app, name: item.chat! } })} />
      ) : thread.length > 1 ? (
        <>
          <SectionTitle title={`Earlier versions · ${thread.length}${thread.length === 100 ? '+' : ''}`} />
          {thread.map((v) => (
            <Card key={v.id} style={{ gap: spacing.xs, borderColor: v.id === item.id ? colors.accent : colors.border }}>
              <Text variant="caption" color="textFaint">
                {new Date(v.postedAt).toLocaleString()}
              </Text>
              {v.title && v.title !== item.title ? <Text variant="bodyStrong">{v.title}</Text> : null}
              <Text selectable color="textMuted">
                {v.text}
              </Text>
            </Card>
          ))}
        </>
      ) : null}

      <Button label={quiet ? `Stop quieting “${short(chat || item.app)}”` : `Quiet “${short(chat || item.app)}”`} icon={BellOff} variant="ghost" onPress={toggleQuiet} />
      <Button label={appSaved ? `Stop saving ${short(item.app)}` : `Save ${short(item.app)} again`} icon={appSaved ? Ban : Check} variant="ghost" onPress={toggleApp} />
    </Screen>
  );
}
