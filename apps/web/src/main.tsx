import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router-dom';
import { App } from './App';
import { createQueryClient } from './lib/queryClient';
import { routes } from './routes';
import './index.css';

const router = createBrowserRouter(routes);
const queryClient = createQueryClient();

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root element missing from index.html');

createRoot(rootEl).render(
  <StrictMode>
    <App router={router} queryClient={queryClient} />
  </StrictMode>,
);
