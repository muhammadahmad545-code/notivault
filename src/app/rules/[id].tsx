import { Button, Card, Chip, Header, IconButton, Screen, SectionTitle, SegmentedControl, Text, TextField, Toggle, useTheme, useToast } from '@basalt/core';
import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Trash2 from 'lucide-react-native/icons/trash';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, View } from 'react-native';
import type { AppSummary, CapturedNotification } from '../../../modules/pulse-listener';
import { ACTION_INFO, matchRule, parseKeywords, validateRule } from '../../lib/rules';
import type { PulseRule, RuleAction } from '../../lib/rules';
import { Listener, rulesSetting, syncNative } from '../../lib/settings';
import { TimeField } from '../../components/TimeField';

export default function RuleEditor() {
  const { spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ id: string; pkg?: string; app?: string; from?: string }>();
  const [rules, setRules] = rulesSetting.use();
  const existing = rules.find((r) => r.id === params.id);
  const [draft, setDraft] = useState<PulseRule>(
    () =>
      existing ?? {
        id: Crypto.randomUUID(),
        name: params.from ? `Quiet ${params.from}` : params.app ? `Quiet ${params.app}` : '',
        enabled: true,
        apps: params.pkg ? [params.pkg] : [],
        keywords: [],
        from: params.from ? [params.from] : [],
        except: [],
        hours: null,
        action: 'mute',
      },
  );
  const [keywordText, setKeywordText] = useState(draft.keywords.join(', '));
  const [fromText, setFromText] = useState((draft.from ?? []).join(', '));
  const [exceptText, setExceptText] = useState((draft.except ?? []).join(', '));
  // Until the field is edited, keep the exact names: a chat called "Mom, Dad" is one name, not two.
  const initialFrom = useRef({ text: fromText, names: draft.from ?? [] });
  // The rarely needed parts stay folded away unless this rule uses them.
  const [more, setMore] = useState(!!(draft.except?.length || draft.hours || draft.from?.length));
  const [apps, setApps] = useState<AppSummary[]>([]);
  const [recent, setRecent] = useState<CapturedNotification[]>([]);

  useEffect(() => {
    Listener.apps().then(setApps).catch(() => {});
    Listener.query(null, null, null, null, null, null, 300).then(setRecent).catch(() => {});
  }, []);

  const candidate = useMemo(
    () => ({ ...draft, keywords: parseKeywords(keywordText), exact: draft.exact && fromText === initialFrom.current.text, from: fromText === initialFrom.current.text ? initialFrom.current.names : parseKeywords(fromText), except: parseKeywords(exceptText), enabled: true }),
    [draft, keywordText, fromText, exceptText],
  );
  // Preview: how many of the last 300 notifications this rule would have caught (at the time they arrived).
  const preview = useMemo(() => recent.filter((n) => matchRule([candidate], n.package, n.title, n.text, new Date(n.postedAt))).length, [recent, candidate]);

  const initial = useRef(JSON.stringify(candidate));
  const dirty = JSON.stringify(candidate) !== initial.current;

  /** Going back with unsaved changes asks first. */
  const leave = () => {
    if (!dirty) return router.back();
    Alert.alert('Discard changes?', 'This rule has changes that are not saved yet.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!dirty) return false;
      leave();
      return true;
    });
    return () => sub.remove();
  });

  // Apps with history, plus any this rule already names whose history is gone.
  const choices = [
    ...apps,
    ...draft.apps.filter((p) => !apps.some((a) => a.package === p)).map((p) => ({ package: p, app: p === params.pkg && params.app ? params.app : p })),
  ];

  const save = () => {
    const error = validateRule(candidate);
    if (error) return toast(error, 'danger');
    const final = { ...candidate, enabled: existing?.enabled ?? true };
    // The first matching rule wins, so a rule for one conversation goes above the general ones.
    const added = params.from ? [final, ...rules] : [...rules, final];
    setRules(existing ? rules.map((r) => (r.id === final.id ? final : r)) : added);
    const syncError = syncNative();
    if (syncError) return toast(syncError, 'danger');
    toast('Rule saved', 'success');
    router.back();
  };

  const remove = () =>
    Alert.alert('Delete this rule?', draft.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setRules(rules.filter((r) => r.id !== draft.id));
          syncNative();
          router.back();
        },
      },
    ]);

  const toggleApp = (pkg: string) =>
    setDraft((d) => ({ ...d, apps: d.apps.includes(pkg) ? d.apps.filter((p) => p !== pkg) : [...d.apps, pkg] }));

  return (
    <Screen footer={<Button label="Save rule" size="lg" onPress={save} />}>
      <Header title={existing ? 'Edit rule' : 'New rule'} onBack={leave} right={existing ? <IconButton icon={Trash2} label="Delete rule" tone="danger" onPress={remove} /> : undefined} />
      <TextField label="Name" value={draft.name} onChangeText={(name) => setDraft((d) => ({ ...d, name }))} placeholder="e.g. Shopping offers" maxLength={60} />

      <SectionTitle title="What to do" />
      <SegmentedControl
        options={(Object.keys(ACTION_INFO) as RuleAction[]).map((a) => ({ value: a, label: ACTION_INFO[a].label }))}
        value={draft.action}
        onChange={(action) => setDraft((d) => ({ ...d, action }))}
      />
      <Text variant="caption" color="textMuted">
        {ACTION_INFO[draft.action].detail}
        {draft.action !== 'alert' ? ' Android may still play the app’s sound before Notivault removes it; turn that app’s sound off in its notification settings for full silence.' : ''}
      </Text>

      <SectionTitle title="Apps" />
      <Text variant="caption" color="textMuted">
        {draft.apps.length === 0 ? 'Any app. Pick apps to narrow it down.' : `${draft.apps.length} selected`}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {choices.map((a) => (
          <Chip key={a.package} label={a.app} selected={draft.apps.includes(a.package)} onPress={() => toggleApp(a.package)} />
        ))}
        {choices.length === 0 ? (
          <Text variant="caption" color="textFaint">
            Apps appear here once Notivault has seen their notifications.
          </Text>
        ) : null}
      </View>

      <SectionTitle title="Words" />
      <TextField value={keywordText} onChangeText={setKeywordText} placeholder="sale, offer, urgent" autoCapitalize="none" hint="Comma separated. Matches whole words in the title or text, ignoring case: “sale” finds “sales” but not “Saleem”. Leave empty to match everything from the chosen apps." />

      {more ? (
        <>
      <SectionTitle title="From" />
      <TextField
        value={fromText}
        onChangeText={setFromText}
        placeholder="e.g. Family Group, Daraz"
        hint="Sender or chat name, as shown in the notification title. Comma separated. Leave empty for anyone."
      />

      <SectionTitle title="Except when it contains" />
      <TextField value={exceptText} onChangeText={setExceptText} placeholder="order, delivered, OTP" autoCapitalize="none" hint="The rule is skipped for notifications with any of these words, so important ones still come through." />

      <SectionTitle title="When" />
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Only during these hours</Text>
            <Text variant="caption" color="textMuted">
              {draft.hours ? 'Outside these hours the rule does nothing. The window can run past midnight.' : 'Off: the rule applies all day.'}
            </Text>
          </View>
          <Toggle
            value={!!draft.hours}
            accessibilityLabel="Only during these hours"
            onChange={(on) => setDraft((d) => ({ ...d, hours: on ? { start: 22 * 60, end: 7 * 60 } : null }))}
          />
        </View>
        {draft.hours ? (
          <View style={{ gap: spacing.sm }}>
            <Text variant="caption" color="textMuted">
              From
            </Text>
            <TimeField label="Rule start time" minutes={draft.hours.start} onChange={(m) => setDraft((d) => ({ ...d, hours: { start: m, end: d.hours?.end ?? m } }))} />
            <Text variant="caption" color="textMuted">
              Until
            </Text>
            <TimeField label="Rule end time" minutes={draft.hours.end} onChange={(m) => setDraft((d) => ({ ...d, hours: { start: d.hours?.start ?? m, end: m } }))} />
          </View>
        ) : null}
      </Card>

        </>
      ) : (
        <Button label="More options" variant="ghost" onPress={() => setMore(true)} />
      )}

      <Card>
        <Text variant="caption" color="textMuted">
          This rule would have caught {preview} of your last {recent.length} notifications.
        </Text>
      </Card>
    </Screen>
  );
}
