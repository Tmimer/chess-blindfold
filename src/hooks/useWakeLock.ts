import { useEffect, useRef } from 'react';
import { useSettings } from './useAttempts';

interface WakeLockSentinelLike {
  released?: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

/**
 * Keep the screen awake while `active` is true and `settings.keepAwake` is enabled (default true).
 * Re-acquires on visibilitychange when returning to the tab, and releases on inactive/unmount.
 * No-op where the Screen Wake Lock API is unsupported or denied.
 */
export function useWakeLock(active: boolean): void {
  const settings = useSettings();
  const enabled = active && (settings.keepAwake ?? true);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    let cancelled = false;

    const release = () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        current.release().catch(() => {});
      }
    };

    const acquire = async () => {
      if (cancelled || !enabled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator === 'undefined') return;
      const nav = navigator as unknown as NavigatorWithWakeLock;
      if (!nav.wakeLock?.request) return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        // Two requests can overlap (tab hidden and shown again quickly); keep one sentinel only.
        if (cancelled || (sentinelRef.current && !sentinelRef.current.released)) {
          sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
        });
      } catch {
        // Ignore wake lock failures (battery saver, restricted context, unsupported).
      }
    };

    if (!enabled) {
      release();
      return;
    }

    void acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      } else {
        release();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [enabled]);
}
