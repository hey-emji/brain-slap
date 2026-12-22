import { useEffect, useRef } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

/**
 * Intercepts the Android hardware Back button (via @capacitor/app) so accidental
 * taps never immediately kill the game. Always invokes the latest callback.
 */
export function useAndroidBackButton(onBack: () => void): void {
  const handlerRef = useRef(onBack);
  handlerRef.current = onBack;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let removed = false;
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    void CapApp.addListener('backButton', () => {
      handlerRef.current();
    }).then((handle) => {
      if (removed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    });

    return () => {
      removed = true;
      if (listenerHandle) {
        void listenerHandle.remove();
      }
    };
  }, []);
}

export async function exitNativeApp(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await CapApp.exitApp();
  }
}
