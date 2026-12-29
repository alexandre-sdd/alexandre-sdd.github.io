const PORTFOLIO_ANCHORS = new Set(['home', 'impact', 'about', 'experience', 'interview-demo', 'projects', 'case-studies', 'education', 'skills', 'contact']);

// The API may still run a corpus built before the homepage move.
// Accept both generations of citation URLs at either interview entry point.
export function evidenceUrl(value, origin = window.location.origin) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, `${origin}/interview/`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    if (url.origin === origin || url.origin === 'https://alexandre-sdd.github.io') {
      if ((url.pathname === '/index.html' || url.pathname === '/') && PORTFOLIO_ANCHORS.has(url.hash.slice(1))) {
        url.pathname = '/work/';
      }
      return `${url.pathname}${url.search}${url.hash}`;
    }
    return url.href;
  } catch {
    return null;
  }
}

// A project page may support several independent statements.
export function evidenceFor(message, origin) {
  const links=new Map();
  for(const item of [...message.projectsUsed||[],...message.citations||[]]){
    const url=evidenceUrl(item.publicUrl,origin);
    if(!url)continue;
    if(!links.has(url))links.set(url,{
      url,title:item.title||item.citationLabel||'Published evidence',
      description:item.why,excerpts:new Set()
    });
    if(item.excerpt)links.get(url).excerpts.add(item.excerpt);
  }
  return Array.from(links.values(),({excerpts,...link})=>({...link,excerpt:[...excerpts].join(' … ')}));
}
