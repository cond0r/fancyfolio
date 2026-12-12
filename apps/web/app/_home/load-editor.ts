let loaded: Promise<typeof import('./editor')> | undefined;
let loadFailed = false;

export const loadEditor = () =>
  (loaded ??= import('./editor').catch((error: unknown) => {
    loadFailed = true;
    throw error;
  }));

export function forgetFailedLoad() {
  if (!loadFailed) return;
  loaded = undefined;
  loadFailed = false;
}
