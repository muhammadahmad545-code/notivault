import { Button, Card, SegmentedControl, Text, TextField, Toggle, toMessage, useTheme, useToast } from '@basalt/core';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { saves, setMode, setSaved, type SavedApps } from '../lib/savedApps';
import { Listener, savedAppsSetting, syncNative } from '../lib/settings';
import { AppIcon } from './AppIcon';

type Row = { package: string; app: string; social: boolean; count: number };
const FEW = 10;

/** Chat, mail and social apps first, then the ones that notify most, then by name. */
async function loadApps(): Promise<Row[]> {
  const [installed, seen] = await Promise.all([Listener.installedApps(), Listener.apps()]);
  const counts = new Map(seen.map((a) => [a.package, a.count]));
  const rows: Row[] = installed.map((a) => ({ ...a, count: counts.get(a.package) ?? 0 }));
  // Something without a screen of its own can notify too (Android's phone or download service).
  for (const a of seen) if (!installed.some((i) => i.package === a.package)) rows.push({ package: a.package, app: a.app, social: false, count: a.count });
  return rows.sort((a, b) => Number(b.social) - Number(a.social) || b.count - a.count || a.app.localeCompare(b.app));
}

/** Lets the user decide which apps Notivault saves. Used in the setup and in Settings. */
export function AppPicker() {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const [saved, setSavedApps] = savedAppsSetting.use();
  const [apps, setApps] = useState<Row[] | null>(null);
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);

  useEffect(() => {
    loadApps()
      .then(setApps)
      .catch((error) => {
        setApps([]);
        toast(toMessage(error, 'Could not list your apps.'), 'danger');
      });
  }, [toast]);

  const change = (next: SavedApps) => {
    setSavedApps(next);
    const error = syncNative();
    if (error) toast(error, 'danger');
  };

  const word = search.trim().toLowerCase();
  const found = useMemo(() => (apps ?? []).filter((a) => a.app.toLowerCase().includes(word)), [apps, word]);
  const shown = all || word ? found : found.slice(0, FEW);

  return (
    <>
      <SegmentedControl
        options={[
          { value: 'all', label: 'All apps' },
          { value: 'chosen', label: 'Only apps I choose' },
        ]}
        value={saved.mode}
        onChange={(mode) => change(setMode(saved, mode, (apps ?? []).filter((a) => a.social).map((a) => a.package)))}
      />
      <Text variant="caption" color="textMuted">
        {saved.mode === 'all' ? 'Every app is saved, also ones you install later. Switch off any you do not want.' : 'Only the apps you switch on are saved. Everything else is ignored.'}
      </Text>
      {(apps?.length ?? 0) > FEW ? <TextField value={search} onChangeText={setSearch} placeholder="Find an app" accessibilityLabel="Find an app" autoCorrect={false} /> : null}
      <Card style={{ gap: spacing.md }}>
        {apps === null ? <ActivityIndicator color={colors.accent} /> : null}
        {shown.map((a) => (
          <View key={a.package} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <AppIcon name={a.app} pkg={a.package} size={36} />
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {a.app}
            </Text>
            <Toggle value={saves(saved, a.package)} accessibilityLabel={`Save ${a.app}`} onChange={(on) => change(setSaved(saved, a.package, on))} />
          </View>
        ))}
        {apps !== null && shown.length === 0 ? <Text color="textMuted">No app with that name.</Text> : null}
        {shown.length < found.length ? <Button label={`Show all ${found.length} apps`} variant="ghost" onPress={() => setAll(true)} /> : null}
      </Card>
    </>
  );
}
