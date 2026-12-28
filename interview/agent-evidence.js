// Public observations from condorchito.html and the archived scores. Never
// accept calendar payloads, user text, or generated answers as evidence.
const tasks = ['Column', 'Split', 'Cards', 'TodoMVC', 'Easy!Appointments'];
const models = ['4b', '35b'];
const versions = ['batch', 'single'];
const arms = ['pixels', 'marked'];

function benchmark(scores) {
  // A duplicated or missing run must not turn into a plausible-looking rate.
  const expected = tasks.length * models.length * versions.length * arms.length;
  if (!Array.isArray(scores) || scores.length !== expected) return {};
  const seen = new Set();
  for (const row of scores) {
    if (!tasks.includes(row?.scenario) || !models.includes(row.model) ||
        !versions.includes(row.version) || !arms.includes(row.arm) || typeof row.pass !== 'boolean') return {};
    seen.add([row.scenario, row.model, row.version, row.arm].join('/'));
  }
  if (seen.size !== expected) return {};

  function rate(where) {
    const rows = scores.filter(where);
    return rows.filter(r => r.pass).length + '/' + rows.length;
  }
  const byModel = versions.map(version => {
    const results = models.map(model => {
      const [pixels, numbers] = arms.map(arm => rate(r => r.model === model && r.version === version && r.arm === arm));
      return model.toUpperCase() + ' passed ' + pixels + ' with pixels alone and ' + numbers + ' with numbered controls';
    });
    return 'Generic ' + (version === 'single' ? 'single-action' : 'batch') + ' scores. ' + results.join('. ') + '.';
  });
  const byApp = versions.map(version => {
    const pass = scenarios => rate(r => r.version === version && scenarios.includes(r.scenario));
    return (version === 'single' ? 'Single-action' : 'Batch') + ' passed ' + pass(tasks.slice(0, 3)) + ' on three custom layouts, ' +
      pass(['TodoMVC']) + ' on TodoMVC and ' + pass(['Easy!Appointments']) + ' on Easy!Appointments';
  });
  return {
    '4B and 35B benchmark scores': byModel,
    'Generic transfer across apps': ['Generic results per version. Four configurations per task = two models (4B, 35B) × two inputs (pixels, numbered controls). ' + byApp.join('. ') + '.']
  };
}

export function agentEvidence(scores) {
  return {
    'Browser agent experiment': [
      'Alexandre built Condorchito, the AI-lexandre browser agent. Holo 3.1 runs locally via MLX at 4B or through H’s API at 35B for synthetic benchmarks.',
      'The original site-specific specialist passed 6/6 Easy!Appointments requests per model. Neither model passed Column, Split or Cards with that controller. On Cards the test harness waited for a nonexistent calendar element, so both models had zero inference calls.'
    ],
    'Playwright and Holo controls': [
      'Playwright captures each screen. Holo chooses a click, text, scroll or stop. Code checks target and value. A fourth visit to one screen ends the loop.',
      'On three layouts with numbered controls, the 4B returned 42 unusable batch plans in 42 calls. The revision changed output format, feedback and retry policy together.'
    ],
    ...benchmark(scores),
    'Benchmark limits': [
      'The generic test covers Column, Split, Cards, TodoMVC and Easy!Appointments. One trial per configuration, at most 14 model calls per trial. Results cannot establish a universal winner or isolate a single change.',
      'A booking passes only if date, time and five synthetic fields match at review. TodoMVC checks the changed tasks and preservation of all four items.'
    ],
    'Missed time and next experiment': [
      'Easy!Appointments failure. Generic Holo 35B chose 10:00 instead of 10:30 below the visible list. Changing screens bypassed the loop guard. All five fields matched but review caught the wrong time and blocked confirmation.',
      'Next proposed test only. Read back the selected time and scroll inside the list for a missing slot.'
    ],
    'Replay and calendar privacy': [
      'The public replay shows recorded screenshots and synthetic contact details. Visitors have no live calendar access or booking capability.',
      'Private live preview only. Google and iCloud busy intervals stay on the Mac. Railway receives neither event titles nor availability. Local 4B uses a selected slot on a demo form. The browser blocks submission.'
    ]
  };
}

export function agentFacts(scores) {
  return Object.values(agentEvidence(scores)).flat();
}
