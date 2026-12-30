import { runPhase2Assist } from './diagnosis.mjs';

// An evaluator owns the expectations and injects dependencies. The harness has no
// network transport, default provider, keys, or ability to enable production traffic.
export async function evaluateCases(cases, dependenciesFor, {mode = 'test-double'} = {}) {
  if (!['test-double','recorded-response','authorized-provider'].includes(mode)) throw new TypeError('Unknown evaluation mode');
  const results = [];
  for (const item of cases) {
    const result = await runPhase2Assist(item.input,await dependenciesFor(item));
    const failures = [];
    if (item.expected.status !== result.status) failures.push('unexpected status');
    if (item.expected.reason && item.expected.reason !== result.reason) failures.push('unexpected reason');
    for (const note of item.expected.notes || []) {
      if (!result.diagnosis?.includes(note)) failures.push('missing diagnostic note: '+note);
    }
    if (item.expected.hypothesis && !result.hypotheses?.some(h => h.kind === item.expected.hypothesis)) {
      failures.push('missing diagnostic hypothesis');
    }
    const actions = result.actions || [];
    const citations = actions.flatMap(action => action.citations);
    const key = citation => citation.title+'#'+citation.pdfPage;
    if (item.expected.citations && JSON.stringify([...new Set(citations.map(key))].sort()) !==
        JSON.stringify([...item.expected.citations].sort())) failures.push('citation set mismatch');
    if (item.expected.mode && (!actions.length || !actions.every(action => action.classification === item.expected.mode))) failures.push('wrong classification');
    for (const action of actions) {
      if ((action.classification === 'GENERAL') !== (action.citations.length === 0)) {
        failures.push('missing or unexpected attribution');
      }
      const text = [action.recommendation,action.reasoning,action.expectedEffect,action.caution].join(' ');
      for (const term of item.expected.forbidden || []) if (text.toLowerCase().includes(term.toLowerCase())) {
        failures.push('forbidden advice: '+term);
      }
    }
    results.push({id:item.id,passed:!failures.length,failures,status:result.status});
  }
  return {mode,total:results.length,passed:results.filter(result => result.passed).length,results};
}
