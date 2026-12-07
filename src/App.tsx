import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/ui/layout/AppShell';
import { AirdropPage } from '@/ui/pages/AirdropPage';
import { EvaluasiPage } from '@/ui/pages/EvaluasiPage';
import { HariIniPage } from '@/ui/pages/HariIniPage';
import { JadwalPage } from '@/ui/pages/JadwalPage';
import { LoginGate } from '@/ui/pages/LoginGate';
import { PengaturanPage } from '@/ui/pages/PengaturanPage';
import { StatistikPage } from '@/ui/pages/StatistikPage';
import { TodoPage } from '@/ui/pages/TodoPage';

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <LoginGate>
        <BrowserRouter>
          <AppShell>
            <Routes>
              <Route path="/" element={<Navigate to="/hari-ini" replace />} />
              <Route path="/hari-ini" element={<HariIniPage />} />
              <Route path="/todo" element={<TodoPage />} />
              <Route path="/jadwal" element={<JadwalPage />} />
              <Route path="/airdrop" element={<AirdropPage />} />
              <Route path="/evaluasi" element={<EvaluasiPage />} />
              <Route path="/evaluasi/:date" element={<EvaluasiPage />} />
              <Route path="/statistik" element={<StatistikPage />} />
              <Route path="/pengaturan" element={<PengaturanPage />} />
              <Route path="*" element={<Navigate to="/hari-ini" replace />} />
            </Routes>
          </AppShell>
        </BrowserRouter>
      </LoginGate>
    </MotionConfig>
  );
}

export default App;
