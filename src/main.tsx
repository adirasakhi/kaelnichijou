import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureInitialData } from '@/db/database';
import { App } from '@/App';
import '@/index.css';

async function bootstrap() {
  await ensureInitialData();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

void bootstrap();
