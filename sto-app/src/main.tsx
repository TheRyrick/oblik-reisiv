import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/ui';
import { Board } from './pages/Board';
import { Intake } from './pages/Intake';
import { OrderPage } from './pages/OrderPage';
import { Clients } from './pages/Clients';
import { Soon } from './pages/Soon';
import './styles.css';

const qc = new QueryClient({
  defaultOptions: {
    // дані тримаємо в пам'яті: зник інтернет на хвилину — екран не порожніє
    queries: { staleTime: 15_000, gcTime: 30 * 60_000, retry: 2, refetchOnWindowFocus: true },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <BrowserRouter basename="/sto">
          <AuthGate>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Board />} />
                <Route path="intake" element={<Intake />} />
                <Route path="order/:id" element={<OrderPage />} />
                <Route path="clients" element={<Clients />} />
                <Route path="stock" element={<Soon kind="stock" />} />
                <Route path="parts" element={<Soon kind="parts" />} />
                <Route path="*" element={<Soon kind="404" />} />
              </Route>
            </Routes>
          </AuthGate>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
