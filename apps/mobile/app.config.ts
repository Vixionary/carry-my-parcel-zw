import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Dynamic Expo config that merges static app.json values with the restricted
 * Android Google Maps API key from environment / EAS variables without
 * ever committing API keys to Git.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const androidMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY || '';
  const existingExtra = (config.extra as Record<string, unknown> | undefined) || {};
  const existingEas = (existingExtra.eas as Record<string, unknown> | undefined) || {};
  const easProjectId = process.env.EXPO_EAS_PROJECT_ID || existingEas.projectId;
  const fallbackMapsKey = config.android?.config?.googleMaps?.apiKey;

  return {
    ...config,
    name: config.name ?? 'Carry My Parcel ZW',
    slug: config.slug ?? 'carry-my-parcel-zw',
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: {
          apiKey: androidMapsKey || fallbackMapsKey,
        },
      },
    },
    extra: {
      ...existingExtra,
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  };
};
