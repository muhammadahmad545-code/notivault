import { toMessage, useToast } from '@basalt/core';
import { useLock } from '@basalt/core/src/lock/LockGate';
import { useCallback, useState } from 'react';
import { Listener } from './settings';

/** Asks for one WhatsApp media folder in Android's folder screen. Resolves to true once it is connected. */
export function useConnect(onDone: () => void): { connecting: boolean; connect: (pkg: string) => Promise<boolean>; addFolder: () => Promise<void> } {
  const toast = useToast();
  const lock = useLock();
  const [connecting, setConnecting] = useState(false);
  const connect = useCallback(
    async (pkg: string) => {
      setConnecting(true);
      try {
        const ok = await lock.runExternal(() => Listener.connectFolder(pkg));
        if (ok) toast('Connected. New voice notes and files are saved from now on.', 'success');
        return ok === true;
      } catch (error) {
        toast(toMessage(error, 'Could not connect that folder.'), 'danger');
        return false;
      } finally {
        setConnecting(false);
        onDone();
      }
    },
    [lock, toast, onDone],
  );
  /** Any other app's folder, picked by the user. */
  const addFolder = useCallback(async () => {
    setConnecting(true);
    try {
      const name = await lock.runExternal(() => Listener.addFolder());
      if (name) toast(`“${name}” is connected. New files in it are saved from now on.`, 'success');
    } catch (error) {
      toast(toMessage(error, 'Could not connect that folder.'), 'danger');
    } finally {
      setConnecting(false);
      onDone();
    }
  }, [lock, toast, onDone]);
  return { connecting, connect, addFolder };
}
