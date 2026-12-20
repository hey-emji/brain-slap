import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.brainslap.app',
  appName: 'Brain Slap!',
  webDir: 'dist',
  android: {
    backgroundColor: '#070b14',
    allowMixedContent: false
  },
  plugins: {
    Haptics: {
      selectionStart: true
    }
  }
};

export default config;
