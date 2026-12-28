import { toMessage, useToast } from '@basalt/core';
import { useCallback } from 'react';
import { Listener } from './settings';

/** Opens the app a notification came from, on the right screen while Android still knows it. */
export function useOpenSource(): (id: number, app: string) => void {
  const toast = useToast();
  return useCallback(
    (id, app) => {
      Listener.openSource(id)
        .then((ok) => (ok ? undefined : toast(`${app} cannot be opened from here.`, 'danger')))
        .catch((error) => toast(toMessage(error, `Could not open ${app}.`), 'danger'));
    },
    [toast],
  );
}
