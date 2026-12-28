import { Button, Card, Chip, Hero, ListItem, Screen, SectionTitle, TAB_BAR_SPACE, Text, Toggle, UpdatesSection, formatBytes, themePreference, toMessage, useTheme, useToast, useUpdater } from '@basalt/core';
import { canUseLock, useLock } from '@basalt/core/src/lock/LockGate';
import ArchiveRestore from 'lucide-react-native/icons/archive-restore';
import HardDriveDownload from 'lucide-react-native/icons/hard-drive-download';
import CircleHelp from 'lucide-react-native/icons/circle-help';
import KeyRound from 'lucide-react-native/icons/key-round';
import Wallet from 'lucide-react-native/icons/wallet';
import { useRouter } from 'expo-router';
import Palette from 'lucide-react-native/icons/palette';
import LayoutGrid from 'lucide-react-native/icons/layout-grid';
import FolderPlus from 'lucide-react-native/icons/folder-plus';
import ListFilter from 'lucide-react-native/icons/list-filter';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Trash2 from 'lucide-react-native/icons/trash';
import React from 'react';
import { Alert, View } from 'react-native';
import { PasswordDialog } from '../../components/PasswordDialog';
import { inspect, restore, saveBackup } from '../../lib/backup';
import { Listener, UPDATE_SOURCE, codesSetting, deletedAlertsSetting, lockSetting, mediaKindsSetting, mediaLimitSetting, ongoingSetting, retentionSetting, savedAppsSetting, setupSetting, syncNative, type SavedKind } from '../../lib/settings';
import { describe } from '../../lib/savedApps';
import { useConnect } from '../../lib/useConnect';
import { useMediaStatus } from '../../lib/useLive';

const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;

const RETENTION = [3, 7, 14, 30, 60, 90, 180, 365, 0];
const retentionLabel = (d: number) => (d === 0 ? 'Forever' : d === 365 ? '1 year' : d === 180 ? '6 months' : `${d} days`);

const KINDS: { value: SavedKind; label: string }[] = [
  { value: 'voice', label: 'Voice notes' },
  { value: 'photo', label: 'Photos' },
  { value: 'video', label: 'Videos' },
  { value: 'document', label: 'Documents' },
];
const LIMITS = [250, 500, 1024, 2048, 5120];
const limitLabel = (mb: number) => (mb < 1024 ? `${mb} MB` : `${mb / 1024} GB`);

export default function Settings() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const [theme] = themePreference.use();
  const [lock, setLock] = lockSetting.use();
  const [codes, setCodes] = codesSetting.use();
  const [ongoing, setOngoing] = ongoingSetting.use();
  const [retention, setRetention] = retentionSetting.use();
  const updater = useUpdater({ source: UPDATE_SOURCE, auto: false });
  const appLock = useLock();
  const [deletedAlerts, setDeletedAlerts] = deletedAlertsSetting.use();
  const [kinds, setKinds] = mediaKindsSetting.use();
  const [limit, setLimit] = mediaLimitSetting.use();
  const [media, reloadMedia] = useMediaStatus();
  const { connecting, connect, addFolder } = useConnect(reloadMedia);
  const [savedApps] = savedAppsSetting.use();

  const [busy, setBusy] = React.useState<'save' | 'restore' | null>(null);
  const [dialog, setDialog] = React.useState<null | { mode: 'create' } | { mode: 'unlock'; uri: string; error: string | null }>(null);

  const startBackup = () => setDialog({ mode: 'create' });

  const finishBackup = async (password: string | null) => {
    setDialog(null);
    setBusy('save');
    try {
      const saved = await appLock.runExternal(() => saveBackup(password));
      if (saved) {
        const rules = saved.rules === 1 ? '1 rule' : `${saved.rules} rules`;
        Alert.alert('Backup saved', `${saved.notifications.toLocaleString()} notifications, ${rules} and your settings are in the file. Voice notes, photos and other files are not in it: share the ones you want to keep. On a new phone, install Notivault and use Restore from a backup.`);
      }
    } catch (error) {
      toast(toMessage(error, 'Could not save the backup.'), 'danger');
    } finally {
      setBusy(null);
    }
  };

  const confirmRestore = (uri: string, password: string | null, info: { exportedAt: number; count: number; settings: string; encrypted: boolean }) => {
    const when = info.exportedAt > 0 ? new Date(info.exportedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'an unknown date';
    Alert.alert(
      'Restore this backup?',
      `Made ${when}, with ${info.count.toLocaleString()} notifications plus rules and settings.\n\nNotifications already on this phone are kept and duplicates are skipped. Rules are added to yours; the other settings are replaced by the backup’s.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          onPress: async () => {
            setBusy('restore');
            try {
              const r = await restore(uri, password, info);
              const parts = [`${r.added.toLocaleString()} notifications added`];
              if (r.skipped > 0) parts.push(`${r.skipped.toLocaleString()} were already here`);
              parts.push(r.rulesAdded === 1 ? '1 rule added' : `${r.rulesAdded} rules added`);
              Alert.alert('Restore finished', `${parts.join(', ')}. Your settings now match the backup.`);
              if (r.syncError) toast(r.syncError, 'danger');
            } catch (error) {
              toast(toMessage(error, 'Could not restore the backup.'), 'danger');
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  const openBackup = async (uri: string, password: string | null) => {
    const result = await inspect(uri, password);
    if (result.ok) {
      setDialog(null);
      confirmRestore(uri, password, result.info);
    } else {
      setDialog({ mode: 'unlock', uri, error: result.reason === 'wrongPassword' ? 'That password is not right for this backup.' : null });
    }
  };

  const startRestore = async () => {
    setBusy('restore');
    try {
      const uri = await appLock.runExternal(() => Listener.pickBackupFile());
      if (uri) await openBackup(uri, null);
    } catch (error) {
      toast(toMessage(error, 'Could not open that file.'), 'danger');
    } finally {
      setBusy(null);
    }
  };

  const unlockBackup = async (password: string | null) => {
    if (dialog?.mode !== 'unlock') return;
    setBusy('restore');
    try {
      await openBackup(dialog.uri, password);
    } catch (error) {
      setDialog(null);
      toast(toMessage(error, 'Could not open that file.'), 'danger');
    } finally {
      setBusy(null);
    }
  };

  const apply = (change: () => void) => {
    change();
    const error = syncNative();
    if (error) toast(error, 'danger');
  };

  /** Keeping history for less time deletes the older part at once, so ask before doing that. */
  const changeRetention = (days: number) => {
    const shorter = days !== 0 && (retention === 0 || days < retention);
    if (!shorter) return apply(() => setRetention(days));
    Alert.alert(`Keep only ${retentionLabel(days)}?`, 'Older messages and saved files are deleted from this phone now and cannot be brought back. Starred ones are kept.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete older', style: 'destructive', onPress: () => apply(() => setRetention(days)) },
    ]);
  };

  /** A smaller limit deletes the oldest files at once, so ask when something would go. */
  const changeLimit = (mb: number) => {
    if (!media || media.bytes <= mb * 1024 * 1024) return apply(() => setLimit(mb));
    Alert.alert(`Use at most ${limitLabel(mb)}?`, `Saved files take ${formatBytes(media.bytes)} now. The oldest are deleted until they fit. Starred ones are kept.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete oldest',
        style: 'destructive',
        onPress: () => {
          apply(() => setLimit(mb));
          setTimeout(reloadMedia, 1500);
        },
      },
    ]);
  };

  const disconnect = (pkg: string, label: string) =>
    Alert.alert(`Disconnect ${label}?`, 'New files are no longer saved. Files already saved stay here.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Disconnect', style: 'destructive', onPress: () => void Listener.disconnectFolder(pkg).then(reloadMedia).catch((error) => toast(toMessage(error), 'danger')) },
    ]);

  const row = (title: string, detail: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textMuted">
          {detail}
        </Text>
      </View>
      <Toggle value={value} onChange={onChange} accessibilityLabel={title} />
    </View>
  );

  const wipe = () =>
    Alert.alert('Delete all history?', 'Every saved message and file, including starred ones, is erased from this phone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete all',
        style: 'destructive',
        onPress: async () => {
          try {
            await Listener.deleteAll();
            toast('History deleted', 'success');
            reloadMedia();
          } catch (error) {
            toast(toMessage(error), 'danger');
          }
        },
      },
    ]);

  return (
    <Screen bottomSpace={TAB_BAR_SPACE}>
      <Hero overline="Notivault" title="Settings" />

      <SectionTitle title="What is saved" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListItem title="Apps to save" subtitle={describe(savedApps)} icon={LayoutGrid} chevron onPress={() => router.push('/apps')} />
      </Card>

      <SectionTitle title="Voice notes, photos and files" />
      <Card style={{ gap: spacing.md }}>
        {(media?.folders ?? []).filter((f) => f.installed || f.connected).map((f) => (
          <View key={f.package} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{f.label}</Text>
              <Text variant="caption" color={f.connected ? 'success' : 'textMuted'}>
                {f.connected ? 'Connected: new files are saved' : 'Not connected: only text is saved'}
              </Text>
            </View>
            {f.connected ? (
              <Button label="Disconnect" variant="ghost" onPress={() => disconnect(f.package, f.label)} />
            ) : (
              <Button label="Connect" variant="secondary" loading={connecting} onPress={() => void connect(f.package)} />
            )}
          </View>
        ))}
        <Button label="Add a folder from another app" icon={FolderPlus} variant="ghost" loading={connecting} onPress={() => void addFolder()} />
        <Text variant="caption" color="textFaint">
          For apps that save files where you can see them, such as Pictures/Telegram. Many apps keep their files locked away.
        </Text>
        <Text variant="label" color="textMuted">
          Save
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {KINDS.map((k) => (
            <Chip
              key={k.value}
              label={k.label}
              selected={kinds.includes(k.value)}
              onPress={() => apply(() => setKinds(kinds.includes(k.value) ? kinds.filter((x) => x !== k.value) : [...kinds, k.value]))}
            />
          ))}
        </View>
        <Text variant="label" color="textMuted">
          Space for saved files
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {LIMITS.map((mb) => (
            <Chip key={mb} label={limitLabel(mb)} selected={limit === mb} onPress={() => changeLimit(mb)} />
          ))}
        </View>
        <Text variant="caption" color="textFaint">
          {media ? `${media.count} ${media.count === 1 ? 'file' : 'files'}, ${formatBytes(media.bytes)} used. ` : ''}When it is full, the oldest are deleted first. Starred files are kept.
        </Text>
      </Card>

      <SectionTitle title="Keep history for" />
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {RETENTION.map((d) => (
            <Chip key={d} label={retentionLabel(d)} selected={retention === d} onPress={() => changeRetention(d)} />
          ))}
        </View>
        <Text variant="caption" color="textFaint">
          Messages and files. Starred ones are always kept.
        </Text>
      </Card>

      <SectionTitle title="Notifications" />
      <Card style={{ gap: spacing.xs }}>
        {row('Tell me when a message is deleted', 'A silent notification. It names the chat, never the message.', deletedAlerts, (v) => apply(() => setDeletedAlerts(v)))}
        {row('One-time code helper', 'Spots login codes and offers a Copy button. On Android 15 and later, the system may hide codes from apps like this one.', codes, (v) => apply(() => setCodes(v)))}
        {row('Save ongoing notifications too', 'Music players, navigation, downloads and other notices that stay.', ongoing, (v) => apply(() => setOngoing(v)))}
        <ListItem title="Quiet and important" subtitle="Quiet noisy apps and chats, or always get an alert" icon={ListFilter} chevron onPress={() => router.push('/rules')} />
      </Card>

      <SectionTitle title="Privacy" />
      <Card>
        {row('App lock', 'Fingerprint, face or your screen lock on open and after 30 seconds away. Covers messages and saved files, and hides Notivault in the recent-apps view.', lock, async (on) => {
          if (on && !(await canUseLock())) return toast('Set up a screen lock on this phone first.', 'danger');
          setLock(on);
        })}
      </Card>

      <SectionTitle title="Your data" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListItem
          title="Back up to a file"
          subtitle={busy === 'save' ? 'Saving…' : 'Messages, rules and settings, for a new phone. Saved files are not included.'}
          icon={HardDriveDownload}
          chevron
          onPress={busy ? undefined : startBackup}
        />
        <ListItem
          title="Restore from a backup"
          subtitle={busy === 'restore' ? 'Restoring…' : 'Bring back notifications, rules and settings from a Notivault backup file'}
          icon={ArchiveRestore}
          chevron
          onPress={busy ? undefined : () => void startRestore()}
        />
      </Card>

      <SectionTitle title="Extras" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListItem title="Money" subtitle="Spending and income read from bank and wallet alerts" icon={Wallet} chevron onPress={() => router.push('/money')} />
        <ListItem
          title="Copy-code tile"
          subtitle="Pull down the shade twice, tap the pencil and add “Copy code”. One tap copies the newest code from the last 15 minutes."
          icon={KeyRound}
        />
      </Card>

      <SectionTitle title="Appearance" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListItem title="Appearance" subtitle={`${THEME_LABEL[theme]} theme · colour, font, text size, layout and motion`} icon={Palette} chevron onPress={() => router.push('/appearance')} />
      </Card>

      <SectionTitle title="Updates" />
      <UpdatesSection updater={updater} />

      <Card style={{ paddingVertical: spacing.xs }}>
 <ListItem title="What can be saved?" subtitle="What Notivault can and cannot do" icon={CircleHelp} chevron onPress={() => router.push('/limits')} />
        <ListItem title="Private by design" subtitle="Everything stays on this phone. The only thing Notivault goes online for is checking for updates." icon={ShieldCheck} iconTone="success" />
        <ListItem title="Show the setup again" icon={Sparkles} chevron onPress={() => setupSetting.set(false)} />
      </Card>
      <Button label="Delete all history" icon={Trash2} variant="danger" onPress={wipe} />
      <PasswordDialog
        visible={dialog !== null}
        mode={dialog?.mode ?? 'create'}
        error={dialog?.mode === 'unlock' ? dialog.error : null}
        busy={busy !== null}
        onCancel={() => setDialog(null)}
        onSubmit={(password) => void (dialog?.mode === 'unlock' ? unlockBackup(password) : finishBackup(password))}
      />
    </Screen>
  );
}
