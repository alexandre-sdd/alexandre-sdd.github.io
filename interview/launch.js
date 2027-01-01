// One client speaks to every semantic-v2 API, V3.5 and V3.6 alike. The page and
// the API are published separately, so neither may depend on the other's version.
await import('./v36/app.js?v=3.6.3');
