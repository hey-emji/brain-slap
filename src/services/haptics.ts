import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Unified haptic feedback wrapper:
 * Uses native Android/iOS Capacitor Haptics when wrapped, with graceful Web Vibration API fallback.
 */
export const haptics = {
  async light(): Promise<void> {
    try {
      await Haptics.impact({ style: ImpactStyle.Light });
    } catch {
      navigator.vibrate?.(12);
    }
  },
  async medium(): Promise<void> {
    try {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } catch {
      navigator.vibrate?.(28);
    }
  },
  async heavy(): Promise<void> {
    try {
      await Haptics.impact({ style: ImpactStyle.Heavy });
    } catch {
      navigator.vibrate?.([40, 25, 70]);
    }
  },
  async mythicImpact(): Promise<void> {
    try {
      await Haptics.notification({ type: NotificationType.Success });
      setTimeout(() => {
        void Haptics.impact({ style: ImpactStyle.Heavy });
      }, 90);
    } catch {
      navigator.vibrate?.([35, 20, 95, 30, 60]);
    }
  }
};
