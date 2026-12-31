import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.lionparcel.mynotify.jogja',
  appName: 'MyNotify',
  webDir: 'dist',
  backgroundColor: '#090c14',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    // Uncomment baris di bawah jika ingin aplikasi memuat langsung dari domain HTTPS online
    // url: 'https://mynotifyjgja.vercel.app',
    // cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#090c14',
  },
  ios: {
    // 'never' agar CSS env(safe-area-inset-*) menangani status bar/notch secara presisi tanpa padding ganda
    contentInset: 'never',
    backgroundColor: '#090c14',
    preferredContentMode: 'mobile',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: true,
      backgroundColor: '#090c14',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#00000000',
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
