import './tokens.css';
import './style.css';
import { mountApp } from './app.ts';

const host = document.querySelector<HTMLDivElement>('#app')!;

void mountApp(host, {
  apiBase: '/api',
  onLogout: () => window.location.reload(),
  onRestart: () => window.location.reload(),
});
