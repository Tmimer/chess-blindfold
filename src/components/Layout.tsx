import { BarChart3, Castle, Crosshair, EyeOff, FlipVertical2, Ghost, Headphones, Home, Palette, Route, ScanLine, Settings as SettingsIcon, Spline, Type } from 'lucide-react';
import { Suspense, useEffect, useRef, type ComponentType } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { cancelAllSpeech } from '../engine/speech';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';

interface NavItem {
  to: string;
  label: string;
  short: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Dashboard', short: 'Home', icon: Home },
  { to: '/drill/color', label: 'Color Parity', short: 'Color', icon: Palette },
  { to: '/drill/coordinates', label: 'Coordinate Lock', short: 'Coords', icon: Crosshair },
  { to: '/drill/name', label: 'Name the Square', short: 'Name', icon: Type },
  { to: '/drill/geometry', label: 'Diagonal & Knight', short: 'Links', icon: Spline },
  { to: '/drill/knight', label: 'Knight Route', short: 'Route', icon: Route },
  { to: '/drill/slider', label: 'Slider Route', short: 'Slider', icon: Castle },
  { to: '/drill/relative', label: 'Relative Square', short: 'Relative', icon: FlipVertical2 },
  { to: '/drill/ray', label: 'Ray-Casting', short: 'Rays', icon: ScanLine },
  { to: '/ghost', label: 'Ghost-Ply', short: 'Ghost', icon: Ghost },
  { to: '/play', label: 'Blindfold Game', short: 'Play', icon: EyeOff },
  { to: '/replay', label: 'Replay', short: 'Replay', icon: Headphones },
  { to: '/stats', label: 'Diagnostics', short: 'Stats', icon: BarChart3 },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
    isActive ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
  }`;

export function Layout() {
  const { pathname } = useLocation();
  const mobileNavRef = useRef<HTMLElement>(null);
  // The phone nav scrolls sideways (10 items); keep the current page's tab in view.
  useEffect(() => {
    const active = mobileNavRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [pathname]);
  // Leaving a page silences it, whatever it was saying, and drops what it would have done next.
  // (This cleanup runs before the new page's effects, so it can't cut off the new page's speech.)
  useEffect(() => cancelAllSpeech, [pathname]);

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <aside className="hidden w-56 shrink-0 flex-col gap-1 border-r border-zinc-800 p-3 md:flex">
        <div className="px-3 pb-4 pt-2 text-lg font-bold tracking-tight">Blindfold Trainer</div>
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
            <Icon className="h-4 w-4" />
            {label}
          </NavLink>
        ))}
        <div className="mt-auto">
          <NavLink to="/settings" className={linkClass}>
            <SettingsIcon className="h-4 w-4" />
            Settings
          </NavLink>
        </div>
      </aside>

      <main className="min-h-0 flex-1 overflow-y-auto md:[scrollbar-gutter:stable]" data-testid="main">
        <div className="mx-auto w-full max-w-3xl px-4 py-4 md:py-8">
          <ChunkErrorBoundary resetKey={pathname}>
            <Suspense fallback={<p className="py-8 text-center text-sm text-zinc-500" data-testid="page-loading">Loading…</p>}>
              <Outlet />
            </Suspense>
          </ChunkErrorBoundary>
        </div>
      </main>

      <nav
        ref={mobileNavRef}
        aria-label="Primary"
        data-testid="mobile-nav"
        className="flex shrink-0 overflow-x-auto border-t border-zinc-800 bg-zinc-950 pb-[env(safe-area-inset-bottom)] md:hidden">
        {[...NAV_ITEMS, { to: '/settings', short: 'Settings', icon: SettingsIcon }].map(({ to, short, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex min-h-14 min-w-[3.25rem] flex-1 shrink-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isActive ? 'text-white' : 'text-zinc-500'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate">{short}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
