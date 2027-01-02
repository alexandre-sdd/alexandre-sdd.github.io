import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const content=JSON.parse(fs.readFileSync(path.join(root,'content.json'),'utf8'));
const escape=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const url=s=>s?.startsWith('./')?`/${s.slice(2)}`:s?.startsWith('#')?`/work/${s}`:s;
const link=(href,text,cls='')=>href?`<a${cls?` class="${cls}"`:''} href="${escape(url(href))}">${escape(text)}</a>`:'';
const list=items=>`<ul>${(items || []).map(s=>`<li>${escape(s)}</li>`).join('')}</ul>`;
const projects=content.projects;
const project=id=>projects.find(p=>p.id===id);
const forvia=content.caseStudies.find(p=>p.id==='forvia-camera-radar-fusion-prototype');
const demoLabels={
 'ai-lexandre':'Try the interview',
 'tomorrow-you':'See the interview-first journey',
 'zeit-project':'Try the Zeit demo'
};
const writeupLabels={
 'tomorrow-you':'Tomorrow You architecture',
 'ai-lexandre':'How AI-lexandre works',
 'codebase-analyzer':'Product brief'
};
const reportTitles={
 'youtube-channel-growth':'Channel-size sub-report: What Makes a YouTube Channel Big?',
 'appointment-scheduling-dynamics':'Two-class simulation note',
 'chanel-europe-analytics-pipeline':'Combination Outlier Detection',
 'patient-ventilator-synchronization':'Patient–Ventilator Synchronization report',
 'forvia-camera-radar-fusion-prototype':'Multi-sensor localization research report'
};
const artifactLinks=(p)=>{
 const names={code:`${p.title} repository`,demo:demoLabels[p.id]??`Open ${p.title}`,writeup:writeupLabels[p.id]??'Project documentation',report:reportTitles[p.id]??`${p.title} report`,slides:`${p.title} presentation`};
 return Object.entries(p.artifacts || {}).filter(([,v])=>v).map(([k,v])=>link(v,names[k])).join('');
};
const previews={
 'ai-lexandre':'interview',
 chanel:'chanel-register',
 'zeit-project':'zeit-week',
 'tomorrow-you':'tomorrow-futures',
 'career-crm':'career-crm'
};
const selectedCard=(p,href,action,links)=>{
 const id=escape(p.id);
 return `<article class="selected-card" id="${id}">
  <a class="selected-card-main" href="${escape(url(href))}" aria-labelledby="${id}-action ${id}-title">
    <span class="project-preview"><img src="/assets/projects/previews/${previews[p.id]}.webp" alt=""${p.id==='ai-lexandre'?'':' loading="lazy"'}></span>
    <h3 id="${id}-title">${escape(p.title)}</h3>
    <p>${escape(p.summary)}</p>
    ${p.result ? `<p>${escape(p.result)}</p>` : ''}
    <span class="selected-card-action" id="${id}-action">${escape(action)}</span>
  </a>
  ${links ? `<div class="project-links selected-card-links">${links}</div>` : ''}
 </article>`;
};
const selectedProject=id=>{
 const p=project(id);
 const {demo,...supportingArtifacts}=p.artifacts;
 const replay=id==='ai-lexandre'?link('/condorchito.html','Condorchito · computer-use experiments'):'';
 return selectedCard(p,demo,demoLabels[id],replay+artifactLinks({...p,artifacts:supportingArtifacts}));
};
const chanelCard={
 id:'chanel',
 title:'CHANEL Europe',
 summary:'Amount anomalies depend on business context. Unusual categorical combinations are a different signal. I combined both into ranked, interpretable candidates for finance review.',
 result:'The method is public. Company data, source code, and internal dashboards are confidential.'
};
const featuredIds=new Set(['ai-lexandre','zeit-project','tomorrow-you','career-crm']);
const expandedIds=new Set(['patient-ventilator-synchronization','emmaus-connect-feasibility','dna-plasmid-closure',forvia.id]);
const projectDetails=p=>{
 if (!expandedIds.has(p.id)) return '';
 const {role,evidenceNotes}=p.learning;
 const text=[role,p.result??p.results?.[0],evidenceNotes].filter(Boolean).map(value=>`<p>${escape(value)}</p>`).join('');
 const illustration=p.id==='dna-plasmid-closure' ? `
    <figure>
      <img src="/assets/projects/previews/plasmid-trajectory.webp" alt="A single curve plotted along three coordinate axes" width="640" height="480" loading="lazy">
      <figcaption>Example trajectory from the computational model.</figcaption>
    </figure>` : '';
 return `<details class="project-details"><summary>Project details</summary><div>${text}${illustration}</div></details>`;
};
const projectCard=(p,includeResult=false)=>{
 const links=(p.page ? link(p.page,'Read the case study') : '')+artifactLinks(p);
 const id=p===forvia ? 'forvia' : p.id;
 return `<article id="${escape(id)}"><h3>${escape(p.title)}</h3><p>${escape(p.summary)}</p>${includeResult && p.result ? `<p>${escape(p.result)}</p>` : ''}${projectDetails(p)}${links ? `<div class="project-links">${links}</div>` : ''}</article>`;
};
const experience=content.experience.map((e,i)=>`<article class="career-entry" id="experience-${i}"><div class="career-period"><p>${escape(e.dates)}</p><p>${escape(e.location)}</p></div><div><h3>${escape(e.company)}</h3><p class="career-role">${escape(e.role)}</p>${list(e.highlights)}${e.learning?.evidenceNotes?`<p class="scope-note">${escape(e.learning.evidenceNotes)}</p>`:''}${e.company.includes('CHANEL')?`<div class="project-links">${link('/case-study-chanel.html','CHANEL method and case study')}${link('/assets/projects/Combination_Outlier_Detection.pdf','Combination Outlier Detection')}</div>`:''}</div></article>`).join('');
const education=content.education.map((e,i)=>`<article class="career-entry" id="education-${i}"><div class="career-period"><p>${escape(e.dates)}</p><p>${escape(e.location)}</p></div><div><h3>${escape(e.school)}</h3><p class="career-role">${escape(e.degree)}</p>${list(e.details)}</div></article>`).join('');

const html=`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#cae9f2">
  <title>Work — Alexandre Sepulveda de Dietrich</title>
  <meta name="description" content="Data science, AI engineering, and operations research: Alexandre's projects, career, education, and published evidence.">
  <meta property="og:title" content="Work — Alexandre Sepulveda de Dietrich">
  <meta property="og:description" content="Projects, decisions, and the work behind AI-lexandre's answers.">
  <meta property="og:type" content="website"><meta property="og:url" content="https://alexandre-sdd.github.io/work/">
  <meta property="og:image" content="https://alexandre-sdd.github.io/assets/og/alexandre-portfolio.jpg">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Alexandre Sepulveda de Dietrich — Data Science &amp; AI for Business Decisions">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="https://alexandre-sdd.github.io/assets/og/alexandre-portfolio.jpg">
  <meta name="twitter:image:alt" content="Alexandre Sepulveda de Dietrich — Data Science &amp; AI for Business Decisions">
  <link rel="canonical" href="https://alexandre-sdd.github.io/work/">
  <link rel="icon" href="/favicon.ico?v=3" sizes="16x16 32x32 48x48">
  <link rel="icon" href="/assets/favicon.svg?v=3" type="image/svg+xml" sizes="any">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png?v=3" sizes="180x180">
  <link rel="preload" href="/assets/fonts/instrument-sans/latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="/styles.css">
</head>
<body class="work-page">
<a class="skip-link" href="#home">Skip to work</a>
<div class="page">
  <header class="site-header"><a class="brand-name" href="/">Alexandre Sepulveda de Dietrich</a><nav class="site-nav" aria-label="Primary"><a href="/" data-interview-return>Interview</a>${link(content.links.resume,'Résumé')}<a href="#contact">Contact</a></nav></header>
  <main id="home">
    <section class="work-intro" aria-labelledby="work-title"><div><h1 id="work-title">The work behind<br>the answers.</h1><p class="work-lead">I turn commercial, financial, and operational data into decision tools.</p><p class="availability">Full-time from ${escape(content.availability)}. United States &amp; Europe.</p><a class="amber-action" href="#projects">Explore projects ↓</a></div><figure><img src="/assets/portrait.jpg" width="160" height="200" alt="Alexandre Sepulveda de Dietrich"></figure></section>
    <nav class="section-nav" aria-label="Work sections"><a href="#case-studies">More projects</a><a href="#experience">Experience</a><a href="#academic-work">Academic work</a><a href="#education">Education</a><a href="#skills">Skills</a></nav>
    <section id="projects" class="work-section" aria-labelledby="projects-title"><div class="section-heading"><h2 id="projects-title">Selected work</h2></div>
      <div class="selected-projects">
        ${selectedProject('ai-lexandre')}
        ${selectedCard(chanelCard,'/case-study-chanel.html','Read the case study',link('/assets/projects/Combination_Outlier_Detection.pdf','Combination Outlier Detection'))}
        ${selectedProject('tomorrow-you')}
        ${selectedProject('zeit-project')}
        ${selectedCard(project('career-crm'),'/career-crm.html','See its features and database','')}
      </div>
    </section>
    <section id="case-studies" class="work-section" aria-labelledby="research-title"><div class="section-heading"><h2 id="research-title">More projects</h2></div><div class="project-index">${[...projects.filter(p=>!p.academic && !featuredIds.has(p.id)),forvia].map(p=>projectCard(p)).join('')}</div></section>
    <section id="impact" class="work-section compact-section" aria-labelledby="impact-title"><h2 id="impact-title">Selected outcomes</h2>${list(content.impactHighlights)}</section>
    <section id="about" class="work-section compact-section" aria-labelledby="about-title"><h2 id="about-title">How I work</h2><p>${escape(content.about)}</p><p>I work across data science, AI/ML engineering, forecasting, optimization, and analytics. The cases below describe the decisions, limits, and evidence behind that work.</p></section>
    <section id="experience" class="work-section" aria-labelledby="experience-title"><div class="section-heading"><h2 id="experience-title">Experience</h2><p>Commercial data, healthcare operations, and applied research.</p></div>${experience}</section>
    <section id="interview-demo" class="interview-invitation"><h2>Ask about a decision.</h2><p>Use AI-lexandre to explore scope, methods, and tradeoffs across this work.</p><a class="amber-action" href="/" data-interview-return>Return to the interview</a></section>
    <section id="academic-work" class="work-section" aria-labelledby="academic-title"><div class="section-heading"><h2 id="academic-title">Academic work</h2><p>Course projects and university research.</p></div><div class="project-index">${projects.filter(p=>p.academic).map(p=>projectCard(p,true)).join('')}</div></section>
    <section id="education" class="work-section" aria-labelledby="education-title"><div class="section-heading"><h2 id="education-title">Education</h2></div>${education}</section>
    <section id="skills" class="work-section" aria-labelledby="skills-title"><div class="section-heading"><h2 id="skills-title">Skills</h2></div><div class="skills-grid">${content.skills.map(g=>`<div><h3>${escape(g.group)}</h3><p>${g.items.map(escape).join(', ')}</p></div>`).join('')}</div></section>
    <section id="contact" class="work-section contact" aria-labelledby="contact-title"><h2 id="contact-title">Let’s talk.</h2><p>Based in ${escape(content.location)}. Available from February 2027.</p><div class="contact-links">${link(`mailto:${content.links.email}?subject=${encodeURIComponent('Full-time Opportunity - February 2027')}`,content.links.email)}${link(content.links.linkedin,'LinkedIn')}${link(content.links.github,'GitHub')}${link(content.links.resume,'Résumé (PDF)')}</div></section>
  </main>
  <footer class="site-footer"><span>Alexandre Sepulveda de Dietrich</span><a href="/" data-interview-return>AI-lexandre</a></footer>
</div>
<script src="/navigation.js" defer></script>
</body></html>
`;
fs.mkdirSync(path.join(root,'work'),{recursive:true});
fs.writeFileSync(path.join(root,'work/index.html'),html);
const reportSubjects={
 'patient-ventilator-synchronization':['S7','Semester 7','respiratory synchronization'],
 'forvia-camera-radar-fusion-prototype':['S8','Semester 8','Forvia tracking'],
 'dna-plasmid-closure':['plasmid','plasmid closure']
};
const projectResources = [...projects, ...content.caseStudies].map(({id, title, artifacts, page, learning, result}) => {
 const projectPage = page ? url(page) : `/work/#${id}`;
 const resource = {id, title, page:projectPage, role:learning?.role, result};
 if (reportSubjects[id]) resource.reportSubjects=reportSubjects[id];
 if (artifacts?.code) resource.repository = url(artifacts.code);
 if (artifacts?.report) {
   const preview = `/assets/projects/previews/${id}-report.webp`;
   resource.report = {
     title:reportTitles[id] ?? `${title} report`,
     url:url(artifacts.report),
     ...(fs.existsSync(path.join(root,preview.slice(1))) ? {preview} : {})
   };
 }
 return resource;
});
fs.writeFileSync(path.join(root,'interview/v36/project-resources.js'),`// Generated from content.json by npm run build:portfolio.\nexport const availability = ${JSON.stringify(content.availability)};\nexport const projectResources = ${JSON.stringify(projectResources,null,2)};\n`);
// Both URLs share the same static shell and the same client implementation.
fs.copyFileSync(path.join(root,'interview/index.html'),path.join(root,'index.html'));
console.log('Built static Work page and synchronized interview entry points.');
