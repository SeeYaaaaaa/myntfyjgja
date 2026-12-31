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
    // url: 'https://domain-anda.com',
    // cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#090c14',
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#090c14',
    preferredContentMode: 'mobile',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#090c14',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#ef4444',
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
