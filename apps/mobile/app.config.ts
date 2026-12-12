import baseConfig from './app.json';

/**
 * Dynamic Expo config that injects restricted Android Google Maps API key
 * from environment / EAS secrets without ever committing API keys to Git.
 */
export default () => {
  const androidMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY || '';
  const extra = baseConfig.expo.extra as Record<string, unknown>;
  const existingEas = (extra?.eas as Record<string, unknown> | undefined) || {};
  const easProjectId = process.env.EXPO_EAS_PROJECT_ID || existingEas.projectId;

  return {
    ...baseConfig.expo,
    android: {
      ...baseConfig.expo.android,
      config: {
        googleMaps: {
          apiKey: androidMapsKey || baseConfig.expo.android.config.googleMaps.apiKey,
        },
      },
    },
    extra: {
      ...extra,
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  };
};
