import { Appear, Button, Card, Chip, EmptyState, Header, IconButton, Screen, SectionTitle, Text, Toggle, useTheme, useToast } from '@basalt/core';
import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import ArrowUp from 'lucide-react-native/icons/arrow-up';
import ListFilter from 'lucide-react-native/icons/list-filter';
import Plus from 'lucide-react-native/icons/plus';
import React from 'react';
import { View } from 'react-native';
import { ACTION_INFO, TEMPLATES, moveUp, type PulseRule } from '../../lib/rules';
import { rulesSetting, syncNative } from '../../lib/settings';
import { clock } from '../../lib/time';

const quoted = (list: string[]) => `“${list.join('”, “')}”`;

/** Everything that decides when a rule applies, in one line. */
function summary(rule: PulseRule): string {
  const parts = [ACTION_INFO[rule.action].label, rule.apps.length ? `${rule.apps.length} app${rule.apps.length === 1 ? '' : 's'}` : 'any app'];
  if (rule.from?.length) parts.push(`from ${quoted(rule.from)}`);
  if (rule.keywords.length) parts.push(quoted(rule.keywords));
  if (rule.except?.length) parts.push(`except ${quoted(rule.except)}`);
  if (rule.hours) parts.push(`${clock(rule.hours.start)}–${clock(rule.hours.end)}`);
  return parts.join(' · ');
}

export default function Rules() {
  const { spacing } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const [rules, setRules] = rulesSetting.use();

  const templates = TEMPLATES.filter((t) => !rules.some((r) => r.name === t.name));

  const raise = (id: string) => {
    setRules(moveUp(rules, id));
    const error = syncNative();
    if (error) toast(error, 'danger');
  };

  const toggle = (id: string, enabled: boolean) => {
    setRules(rules.map((r) => (r.id === id ? { ...r, enabled } : r)));
    const error = syncNative();
    if (error) toast(error, 'danger');
  };

  return (
    <Screen aurora footer={<Button label="New rule" icon={Plus} size="lg" onPress={() => router.push({ pathname: '/rules/[id]', params: { id: 'new' } })} />}>
      <Header title="Quiet and important" subtitle="Quiet noisy apps and chats, or always get an alert. The first matching rule wins." onBack={() => router.back()} />
      {templates.length > 0 ? <SectionTitle title="Ideas" /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {templates.map((t) => (
          <Chip
            key={t.name}
            label={t.name}
            onPress={() => {
              setRules([...rules, { ...t, id: Crypto.randomUUID(), enabled: true }]);
              const error = syncNative();
              toast(error ?? `Added “${t.name}”. Tap it to adjust.`, error ? 'danger' : 'success');
            }}
          />
        ))}
      </View>
      <SectionTitle title={`Your rules · ${rules.length}`} />
      {rules.length === 0 ? (
        <EmptyState
          icon={ListFilter}
          title="No rules yet"
          message="To quiet one chat, open it and tap the bell. Make a rule here for whole apps or for words like “sale”."
        />
      ) : (
        rules.map((rule, i) => (
          <Appear key={rule.id} index={i}>
          <Card onPress={() => router.push({ pathname: '/rules/[id]', params: { id: rule.id } })} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: rule.enabled ? 1 : 0.6 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{rule.name}</Text>
              <Text variant="caption" color="textMuted" numberOfLines={3}>
                {summary(rule)}
              </Text>
            </View>
            {i > 0 ? <IconButton icon={ArrowUp} label={`Move ${rule.name} up`} onPress={() => raise(rule.id)} /> : null}
            <Toggle value={rule.enabled} accessibilityLabel={`Enable ${rule.name}`} onChange={(v) => toggle(rule.id, v)} />
          </Card>
          </Appear>
        ))
      )}
    </Screen>
  );
}
