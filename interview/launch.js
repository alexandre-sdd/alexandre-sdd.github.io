// Keep the published client on the matching protocol during a rolling release.
// Probe configuration only. Never resend an interview across services.
const settings=window.INTERVIEW_CONFIG;
const local=['127.0.0.1','localhost'].includes(location.hostname);
let native=local;
if (!local) {
  try {
    const response=await fetch(settings.apiBaseUrl+'/v1/config',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    const config=await response.json();
    native=config.protocol==='semantic-v2' && config.defaultRoleId==='auto';
  } catch {
    native=true;
  }
}
await import(native?'./v31/app.js':'./app.js?v=2.5');
