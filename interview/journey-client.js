export async function get(url) {
  const res=await fetch(url,{signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('Could not load this request.');
  return res.json();
}

export const frameUrl=(id,n)=>'/booking/results/journey/'+id+'/'+n+'.png';

export async function recordings(){
  const rows=await get('/booking/results/journey/tests.json');
  if(!Array.isArray(rows))throw Error('Invalid archive.');
  return rows.filter(r=>r?.c && Array.isArray(r.steps) && r.steps.length);
}
