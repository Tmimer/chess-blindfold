import { useEffect, useRef } from 'react';

export interface HotkeyOptions {
  caseSensitive?: boolean;
}

/**
 * Global hotkeys. Keys are matched on `event.key`, case-insensitive for letters
 * by default ('d', 'ArrowLeft', ' ', 'Enter'), or case-sensitive when
 * `options.caseSensitive` is true. Auto-repeat, modified keys and typing inside
 * form fields are ignored. The handler gets the event so it can pass `timeStamp`.
 */
export function useHotkeys(
  map: Record<string, (e: KeyboardEvent) => void>,
  enabled = true,
  options?: HotkeyOptions,
): void {
  const mapRef = useRef(map);
  mapRef.current = map;
  const caseSensitive = options?.caseSensitive ?? false;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const key = !caseSensitive && e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const fn = mapRef.current[key];
      if (fn) {
        e.preventDefault();
        fn(e);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, caseSensitive]);
}
