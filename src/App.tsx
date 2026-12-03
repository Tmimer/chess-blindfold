import { HashRouter, Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { BlindGame } from './pages/BlindGame';
import { BoardLab } from './pages/BoardLab';
import { ColorParityDrill } from './pages/ColorParityDrill';
import { CoordinateLockDrill } from './pages/CoordinateLockDrill';
import { Dashboard } from './pages/Dashboard';
import { Diagnostics } from './pages/Diagnostics';
import { GeometryLinkDrill } from './pages/GeometryLinkDrill';
import { GhostPly } from './pages/GhostPly';
import { NameSquareDrill } from './pages/NameSquareDrill';
import { ReconstructLab } from './pages/ReconstructLab';
import { Settings } from './pages/Settings';
import { WarmupRunner } from './pages/WarmupRunner';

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
          <Route path="drill/name" element={<NameSquareDrill />} />
          <Route path="ghost" element={<GhostPly />} />
          <Route path="play" element={<BlindGame />} />
          <Route path="warmup" element={<WarmupRunner />} />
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
