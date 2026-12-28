import { Button, Card, Pressable, Screen, Text, toMessage, useTheme, useToast } from '@basalt/core';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import React, { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { AppPicker } from './AppPicker';
import { LimitList } from '../app/limits';
import { CANNOT } from '../lib/limits';
import { Listener, onboardedSetting, setupSetting } from '../lib/settings';
import { useConnect } from '../lib/useConnect';
import { useMediaStatus } from '../lib/useLive';
import { requestNotifications, useSetup } from '../lib/useSetup';

const STEPS = 6;

function Done({ text }: { text: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <CircleCheck size={22} color={colors.success} />
      <Text variant="bodyStrong">{text}</Text>
    </View>
  );
}

function Example({ where, text }: { where: string; text: string }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <View style={{ backgroundColor: colors.accentSoft, borderColor: colors.accent, borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: 4 }}>
      <Text variant="caption" color="accent">
        {where}
      </Text>
      <Text>{text}</Text>
    </View>
  );
}

/** First run: what you get, then one permission at a time with the reason for it. Every step can be skipped. */
export function Setup() {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  // Someone updating from 1.x has seen an introduction before, for what was a different app.
  const [updating] = useState(() => onboardedSetting.get());
  const [step, setStep] = useState(0);
  const [setup, reloadSetup] = useSetup();
  const [media, reloadMedia] = useMediaStatus();
  const { connecting, connect, addFolder } = useConnect(reloadMedia);

  const finish = () => {
    onboardedSetting.set(true);
    setupSetting.set(true);
  };
  const next = () => (step === STEPS - 1 ? finish() : setStep(step + 1));

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 0) return false;
      setStep(step - 1);
      return true;
    });
    return () => sub.remove();
  }, [step]);

  const folders = media?.folders.filter((f) => f.installed || f.connected) ?? [];
  const anyFolder = folders.some((f) => f.connected);

  const page = () => {
    switch (step) {
      case 0:
        return (
          <>
            <Text variant="hero">Read it, even after it is gone</Text>
            <Text color="textMuted">Notivault keeps what your notifications say, from any app you choose: chats, email, work, bank. Deleted by the sender or swiped away by mistake, you can still read it.</Text>
            <Example where="In a chat · deleted by the sender" text="I got the job! Don’t tell anyone yet 🤫" />
            <Example where="Email · swiped away by mistake" text="Your interview is on Monday at 10 AM, room 3." />
            {updating ? (
              <Card style={{ gap: spacing.sm }}>
                <Text variant="heading">New in this version</Text>
                <Text color="textMuted">Chats, deleted messages and saved files now come first. Everything you saved is still here.</Text>
                <Text color="textMuted">Digests, quiet hours, charts and the history spreadsheet are gone. Digest rules now simply keep things quiet. For quiet nights, use Do Not Disturb in Android’s settings.</Text>
              </Card>
            ) : null}
          </>
        );
      case 1:
        return (
          <>
            <Text variant="hero">Choose your apps</Text>
            <Text color="textMuted">Save every app, or only the ones that matter to you. You can change this at any time in Settings.</Text>
            <AppPicker />
          </>
        );
      case 2:
        return (
          <>
            <Text variant="hero">Save messages</Text>
            <Text color="textMuted">Notivault reads the notifications of the apps you chose and saves the text. This is the one permission it cannot work without. Nothing is sent anywhere.</Text>
            {setup.listener ? (
              <Done text="Messages are being saved" />
            ) : (
              <>
                <Button label="Allow notification access" size="lg" onPress={() => Listener.openListenerSettings()} />
                <Card style={{ gap: spacing.sm }}>
                  <Text variant="bodyStrong">Does Android say “Restricted setting”?</Text>
                  <Text color="textMuted">Android does this for apps from outside the Play Store. Open App info, tap ⋮ at the top, choose Allow restricted settings, then come back and try again.</Text>
                  <Button label="Open App info" variant="secondary" onPress={() => Listener.openAppInfo()} />
                </Card>
              </>
            )}
          </>
        );
      case 3:
        return (
          <>
            <Text variant="hero">Know when it happens</Text>
            <Text color="textMuted">Notivault can tell you when someone deletes a message, copy login codes for you, and remind you about a message later.</Text>
            {setup.notifications ? (
              <Done text="Notivault can notify you" />
            ) : (
              <Button label="Allow notifications" size="lg" onPress={() => void requestNotifications().then(reloadSetup).catch((error) => toast(toMessage(error), 'danger'))} />
            )}
          </>
        );
      case 4:
        return (
          <>
            <Text variant="hero">Voice notes and photos</Text>
            <Text color="textMuted">A notification only says “Voice message”. The sound itself is a file in the chat app’s folder. If you allow that one folder, Notivault keeps a copy of every new file in it. It can see nothing else on your phone.</Text>
            {media && folders.length === 0 ? <Text>You can skip this. If an app of yours saves its files in a folder you can see, add that folder here.</Text> : null}
            {folders.map((f) =>
              f.connected ? (
                <Done key={f.package} text={`${f.label} is connected`} />
              ) : (
                <Card key={f.package} style={{ gap: spacing.sm }}>
                  <Text variant="bodyStrong">{f.label}</Text>
                  <Text>1. Tap the button below. Android opens the right folder.</Text>
                  <Text>2. Tap “Use this folder” at the bottom.</Text>
                  <Text>3. Tap “Allow”.</Text>
                  <Button label={`Connect ${f.label}`} loading={connecting} onPress={() => void connect(f.package)} />
                </Card>
              ),
            )}
            <Button label="Add a folder from another app" variant="ghost" loading={connecting} onPress={() => void addFolder()} />
          </>
        );
      default:
        return (
          <>
            <Text variant="hero">What it cannot do</Text>
            <Text color="textMuted">So there are no surprises:</Text>
            <LimitList items={CANNOT} good={false} />
          </>
        );
    }
  };

  const allowed = step === 0 || step === STEPS - 1 || step === 1 || (step === 2 && setup.listener) || (step === 3 && setup.notifications) || (step === 4 && (anyFolder || (media !== null && folders.length === 0)));
  return (
    <Screen
      key={step}
      footer={
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }} accessibilityLabel={`Step ${step + 1} of ${STEPS}`}>
            {Array.from({ length: STEPS }, (_, i) => (
              <View key={i} style={{ height: 6, width: i === step ? 18 : 6, borderRadius: 3, backgroundColor: i === step ? colors.accent : colors.border }} />
            ))}
          </View>
          <Button label={step === STEPS - 1 ? 'Start' : allowed ? 'Next' : 'Not now'} variant={allowed ? 'primary' : 'secondary'} size="lg" onPress={next} />
        </View>
      }
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="label" color="textMuted">
          Notivault
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Skip" hitSlop={12} onPress={finish}>
          <Text variant="label" color="accent">
            Skip
          </Text>
        </Pressable>
      </View>
      {page()}
    </Screen>
  );
}
