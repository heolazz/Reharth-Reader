import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.reharth.reader',
  appName: 'Reharth Reader',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
};

export default config;
