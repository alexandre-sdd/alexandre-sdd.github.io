// Only the explicitly selected private preview can use the legacy relay.
// In particular a public URL parameter cannot change where a thread goes.
export const protocol = 'semantic-v2';
const localUrl = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/;

export function connectionTarget(config, location, override) {
  const loopback = ['localhost', '127.0.0.1'].includes(location.hostname);
  const privateReview = location.hostname === '127.0.0.1' && config.privateReview === true;
  const legacy = privateReview && config.legacyRailway === true && config.apiBaseUrl === '/railway';
  const apiOverride = loopback && !privateReview && localUrl.test(override) ? override : '';
  let apiBaseUrl = location.origin;
  if (legacy) apiBaseUrl = '/railway';
  else if (loopback && !privateReview) {
    apiBaseUrl = apiOverride || (localUrl.test(config.localApiBaseUrl) ? config.localApiBaseUrl : location.origin);
  } else if (!loopback && config.apiBaseUrl?.startsWith('https://')) {
    apiBaseUrl = config.apiBaseUrl.replace(/\/+$/, '');
  }
  const scope = [legacy ? 'legacy' : protocol, privateReview ? 'private' : 'public', apiBaseUrl].join('|');
  return {apiBaseUrl, apiOverride, privateReview, legacy, loopback, scope};
}

export class IncompatibleService extends Error {}

export function validateService(health, config) {
  const expectedDefault = 'auto';
  if (!['mock', 'openai'].includes(health?.mode) ||
      config?.protocol !== protocol || config?.defaultRoleId !== expectedDefault ||
      !Array.isArray(config.roles) || !config.roles.some(role => role?.id === expectedDefault)) {
    throw new IncompatibleService();
  }
}

// Check the actual stream as well as the initial configuration. A service
// can change between requests. Never render a token before matching metadata.
// A cached 3.6.2 app calls this module with a leading false flag.
// Preserve its argument order without accepting the old relay protocol.
export function validateStream(legacy, mode, roleId) {
  if (legacy !== false) throw new IncompatibleService();
  let phase = 'meta', answer;
  function checkIdentity(data) {
    if (data?.protocol !== protocol || data?.mode !== mode || data?.role?.id !== roleId) {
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
      if(!answer || event.payload.answer !== answer)throw new IncompatibleService();
      phase = 'complete';
    } else if (phase !== 'answer' || event?.type !== 'token' || typeof event.text !== 'string') {
      throw new IncompatibleService();
    } else {
      if(answer!==undefined||!event.text.trim()||event.text.length>2000)throw new IncompatibleService();
      answer=event.text;
    }
  };
}
