import { createSetting } from '@basalt/core';
import Listener from '../../modules/pulse-listener';
import { ALL_APPS, type SavedApps } from './savedApps';
import { withoutDigests, type PulseRule } from './rules';

export const rulesSetting = createSetting<PulseRule[]>('pulse.rules', []);
export const codesSetting = createSetting<boolean>('pulse.codes', true);
export const ongoingSetting = createSetting<boolean>('pulse.includeOngoing', false);
export const retentionSetting = createSetting<number>('pulse.retentionDays', 30);
export const lockSetting = createSetting<boolean>('pulse.lock', false);
/** Set by versions before 2.0, so the setup can tell an update from a new install. */
export const onboardedSetting = createSetting<boolean>('pulse.onboarded', false);
export const setupSetting = createSetting<boolean>('pulse.setup2', false);
export const folderCardSetting = createSetting<boolean>('pulse.folderCard', true);
export const deletedAlertsSetting = createSetting<boolean>('pulse.deletedAlerts', true);

export const savedAppsSetting = createSetting<SavedApps>('pulse.savedApps', ALL_APPS);

export type SavedKind = 'voice' | 'photo' | 'video' | 'document';
export const mediaKindsSetting = createSetting<SavedKind[]>('pulse.mediaKinds', ['voice', 'photo', 'video', 'document']);
/** Space for saved files, in MB. The oldest go first when it is full. */
export const mediaLimitSetting = createSetting<number>('pulse.mediaLimitMb', 1024);

export const UPDATE_SOURCE = { owner: 'muhammadahmad545-code', repo: 'notivault' } as const;
export const ACCENT = { dark: '#FB923C', dark2: '#F97316', light: '#C2410C', light2: '#9A3412', onAccent: '#1F0D03' } as const;

/** Push every setting the listener service reads. It runs without the JS side, so it keeps its own copy. */
export function syncNative(): string | null {
  try {
    const rules = rulesSetting.get();
    const current = withoutDigests(rules);
    if (current.some((r, i) => r !== rules[i])) rulesSetting.set(current);
    Listener.setRules(JSON.stringify(current));
    Listener.setOptions(codesSetting.get(), ongoingSetting.get(), retentionSetting.get()).catch(() => {});
    Listener.setMediaOptions(mediaKindsSetting.get().join(','), mediaLimitSetting.get());
    Listener.setSavedApps(JSON.stringify(savedAppsSetting.get()));
    Listener.setDeletedAlerts(deletedAlertsSetting.get());
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'Could not update the notification listener.';
  }
}

export { Listener };
