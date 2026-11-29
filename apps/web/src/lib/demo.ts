/**
 * True in a build made with `VITE_DEMO=true`: the whole app runs on the bundled
 * sample data held in memory, no Supabase client is created, nothing is written
 * anywhere, and a "Demo data" label is always on screen (#119). It is how pull
 * request previews, local runs and the end-to-end tests run with no
 * credentials. Off unless the value is exactly `true`. Like a feature flag it is
 * fixed when the app is built and the comparison is written inline with dot access
 * (bracket access is not replaced), so a normal
 * build leaves the demo code out. A release build must not set it.
 */
export const DEMO = import.meta.env.VITE_DEMO === 'true';
