const oauthId = /^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;

export function googleOptions(extra: unknown, platform: string, projectId: string) {
  if (!extra || typeof extra !== 'object' || !('projectId' in extra) || extra.projectId !== projectId) return null;
  if (platform === 'android' && 'webClientId' in extra && typeof extra.webClientId === 'string' && oauthId.test(extra.webClientId)) {
    return { webClientId: extra.webClientId };
  }
  if (platform === 'ios' && 'iosClientId' in extra && typeof extra.iosClientId === 'string' && oauthId.test(extra.iosClientId)) {
    return { iosClientId: extra.iosClientId };
  }
  return null;
}
