import { lazy } from 'react';
import { HashRouter, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';

// Every page but the Dashboard loads on demand (R15): chessground, chess.js-heavy engines,
// Stockfish glue and the voice stack stay out of the first download. The service worker
// precaches every chunk, so offline still works.
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

const BlindGame = page(() => import('./pages/BlindGame'), 'BlindGame');
const BoardLab = page(() => import('./pages/BoardLab'), 'BoardLab');
const ColorParityDrill = page(() => import('./pages/ColorParityDrill'), 'ColorParityDrill');
const Commute = page(() => import('./pages/Commute'), 'Commute');
const CoordinateLockDrill = page(() => import('./pages/CoordinateLockDrill'), 'CoordinateLockDrill');
const Diagnostics = page(() => import('./pages/Diagnostics'), 'Diagnostics');
const GeometryLinkDrill = page(() => import('./pages/GeometryLinkDrill'), 'GeometryLinkDrill');
const GhostPly = page(() => import('./pages/GhostPly'), 'GhostPly');
const KnightRouteDrill = page(() => import('./pages/KnightRouteDrill'), 'KnightRouteDrill');
const NameSquareDrill = page(() => import('./pages/NameSquareDrill'), 'NameSquareDrill');
const RayCastDrill = page(() => import('./pages/RayCastDrill'), 'RayCastDrill');
const RelativeSquareDrill = page(() => import('./pages/RelativeSquareDrill'), 'RelativeSquareDrill');
const SliderRouteDrill = page(() => import('./pages/SliderRouteDrill'), 'SliderRouteDrill');
const ReconstructLab = page(() => import('./pages/ReconstructLab'), 'ReconstructLab');
const Replay = page(() => import('./pages/Replay'), 'Replay');
const Settings = page(() => import('./pages/Settings'), 'Settings');
const WarmupRunner = page(() => import('./pages/WarmupRunner'), 'WarmupRunner');

// HashRouter: works offline and on any static host without rewrite rules.
export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="drill/color" element={<ColorParityDrill />} />
          <Route path="drill/coordinates" element={<CoordinateLockDrill />} />
          <Route path="drill/geometry" element={<GeometryLinkDrill />} />
          <Route path="drill/knight" element={<KnightRouteDrill />} />
          <Route path="drill/name" element={<NameSquareDrill />} />
          <Route path="drill/ray" element={<RayCastDrill />} />
          <Route path="drill/slider" element={<SliderRouteDrill />} />
          <Route path="drill/relative" element={<RelativeSquareDrill />} />
          <Route path="ghost" element={<GhostPly />} />
          <Route path="play" element={<BlindGame />} />
          <Route path="replay" element={<Replay />} />
          <Route path="warmup" element={<WarmupRunner />} />
          <Route path="commute" element={<Commute />} />
          <Route path="stats" element={<Diagnostics />} />
          <Route path="settings" element={<Settings />} />
          <Route path="lab/board" element={<BoardLab />} />
          <Route path="lab/reconstruct" element={<ReconstructLab />} />
          <Route path="*" element={<Dashboard />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
