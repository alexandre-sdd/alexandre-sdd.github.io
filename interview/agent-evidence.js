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
    'Generic transfer across apps': ['Across both models and input types. ' + byApp.join('. ') + '.']
  };
}

export function agentEvidence(scores) {
  return {
    'Browser agent experiment': [
      'Alexandre built Condorchito, a browser agent for AI-lexandre, and compared Holo 3.1 4B locally via MLX with 35B via H’s API.',
      'The original site-specific specialist passed 6/6 Easy!Appointments requests per model. Neither model passed Column, Split or Cards with that controller. Cards stalled before inference.'
    ],
    'Playwright and Holo controls': [
      'The generic controller captures Playwright screenshots. Holo chooses a click, text, scroll or stop. Code checks the target and value. A fourth visit to the same screen ends a loop.',
      'On three layouts with numbered controls, the 4B returned 42 unusable batch plans in 42 calls. The revision changed output format, feedback and retry policy together.'
    ],
    ...benchmark(scores),
    'Benchmark limits': [
      'The generic test covers Column, Split, Cards, TodoMVC and Easy!Appointments. One trial per configuration, at most 14 model calls per trial. Results cannot establish a universal winner or isolate a single change.',
      'A booking passes only if date, time and five synthetic fields match at review. TodoMVC checks the changed tasks and preservation of all four items.'
    ],
    'Missed time and next experiment': [
      'On Easy!Appointments the generic Holo 35B selected 10:00 instead of 10:30 below the visible list. All five fields were correct. The screen kept changing, so the loop guard missed it. Review caught the wrong time and confirmation was blocked.',
      'Next proposed test only. Read back the selected time and scroll inside the list for a missing slot.'
    ],
    'Replay and calendar privacy': [
      'The public replay shows archived screenshots with captions and synthetic contact details. No personal calendar access or booking is available to visitors.',
      'In the private preview, local code checks Google and iCloud busy intervals. Railway receives neither event titles nor availability. The local 4B navigates a demo with a selected slot. Browser requests are restricted and submission is blocked at review.'
    ]
  };
}

export function agentFacts(scores) {
  return Object.values(agentEvidence(scores)).flat();
}
