import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { STORAGE_KEYS } from './utils/storage.ts';
import './index.css';

const getInitialDarkTheme = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEYS.theme) === 'dark';
  } catch {
    return false;
  }
};

const isInitialDark = getInitialDarkTheme();
if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', isInitialDark);
  const themeColor = isInitialDark ? '#090c14' : '#f8fafc';
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', themeColor);
  });
}

const isNative = Capacitor.isNativePlatform();

if (isNative) {
  void (async () => {
    try {
      await StatusBar.setOverlaysWebView({ overlay: true });
      await StatusBar.setStyle({ style: isInitialDark ? Style.Dark : Style.Light });
      if (Capacitor.getPlatform() === 'android') {
        await StatusBar.setBackgroundColor({ color: '#00000000' });
      }
    } catch {
      // Abaikan jika plugin status bar tidak tersedia
    }
    try {
      await SplashScreen.hide();
    } catch {
      // Abaikan jika splash screen sudah tertutup
    }
  })();
} else if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      console.info('MyNotify siap digunakan secara offline.');
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
