// Select the matching public client during the rolling API deployment.
const local = ['127.0.0.1','localhost'].includes(location.hostname);
let current = local;
if (!local) {
  try {
    const response = await fetch(window.INTERVIEW_CONFIG.apiBaseUrl+'/v1/config', {
      cache:'no-store', signal:AbortSignal.timeout(10000)
    });
    current = (await response.json()).version === '3.5';
  } catch {
    current = true;
  }
}
await import(current ? './v35/app.js' : './v31/app.js');
