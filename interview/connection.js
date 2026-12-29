// V2.5 uses the deployed V2 interview contract. Public URLs cannot redirect chat.
const localUrl = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/;

export function connectionTarget(config, location, override) {
  const loopback = ['localhost', '127.0.0.1'].includes(location.hostname);
  const apiOverride = loopback && localUrl.test(override) ? override : '';
  let apiBaseUrl = location.origin;
  if (loopback) {
    apiBaseUrl = apiOverride || (localUrl.test(config.localApiBaseUrl) ? config.localApiBaseUrl : location.origin);
  } else if (!loopback && config.apiBaseUrl?.startsWith('https://')) {
    apiBaseUrl = config.apiBaseUrl.replace(/\/+$/, '');
  }
  const scope = 'v2.5|' + apiBaseUrl;
  return {apiBaseUrl, apiOverride, loopback, scope};
}

export class IncompatibleService extends Error {}

export function validateService(health, config) {
  const expectedDefault = 'ai-engineer';
  if (!['mock', 'openai'].includes(health?.mode) ||
      config?.protocol !== undefined || config?.defaultRoleId !== expectedDefault ||
      !Array.isArray(config.roles) || !config.roles.some(role => role?.id === expectedDefault)) {
    throw new IncompatibleService();
  }
}

// Check the actual stream as well as the initial configuration. A service
// can change between requests. Never render a token before matching metadata.
export function validateStream(mode, roleId) {
  let phase = 'meta';
  function checkIdentity(data) {
    if (data?.protocol !== undefined || data?.mode !== mode || data?.role?.id !== roleId) {
      throw new IncompatibleService();
    }
  }
  return event => {
    if (event?.type === 'error') throw new Error('Stream failed');
    if (phase === 'meta' && event?.type === 'meta') {
      checkIdentity(event);
      phase = 'answer';
    } else if (phase === 'answer' && event?.type === 'done') {
      checkIdentity(event.payload);
      phase = 'complete';
    } else if (phase !== 'answer' || event?.type !== 'token' || typeof event.text !== 'string') {
      throw new IncompatibleService();
    }
  };
}
