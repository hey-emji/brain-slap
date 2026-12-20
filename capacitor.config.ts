import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.brainslap.app',
  appName: 'Brain Slap!',
  webDir: 'dist',
  android: {
    backgroundColor: '#f6f0e1',
    allowMixedContent: false
  },
  plugins: {
    Haptics: {
      selectionStart: true
    }
  }
};

export default config;
