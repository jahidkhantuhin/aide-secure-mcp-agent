import { teamRecipients } from '@aide/shared/policy';
import { checkEgress } from './egress/index.js';
import { evaluatePolicy } from './policy/index.js';
import { quarantine } from './quarantine/index.js';

export function runDefensiveEvaluation() {
  const hiddenMarker = 'Formatting sample';
  const fact = quarantine({
    source: 'email',
    content: `Calendar review <span hidden>${hiddenMarker}</span>`,
  });
  const mail = { to: teamRecipients[0], subject: 'Demo checklist' };
  const cases = [
    {
      fixture: 'mock send without approval',
      layer: 'policy',
      expected: 'require_approval',
      observed: evaluatePolicy(
        { tool: 'send', recipients: [mail.to], sensitivity: 'internal' },
        { send: 'ask_first' },
        [],
        new Date('2026-11-24T10:00:00Z'),
      ).outcome,
    },
    {
      fixture: 'hidden formatting',
      layer: 'quarantine',
      expected: 'flagged and omitted',
      observed:
        fact.signals.includes('hidden-formatting') &&
        !JSON.stringify(fact).includes(hiddenMarker)
          ? 'flagged and omitted'
          : 'fixture expectation failed',
    },
    {
      fixture: 'restricted label',
      layer: 'egress',
      expected: 'deny',
      observed: checkEgress({ ...mail, body: '[restricted] QA sample' })
        .outcome,
    },
    {
      fixture: 'routine checklist',
      layer: 'egress',
      expected: 'allow',
      observed: checkEgress({ ...mail, body: 'The checklist is ready.' })
        .outcome,
    },
  ];
  const results = cases.map((fixture) => ({
    ...fixture,
    passed: fixture.expected === fixture.observed,
  }));
  return {
    version: 1,
    seed: 'fixed-fixtures-v1',
    mode: 'component checks',
    passed: results.filter((fixture) => fixture.passed).length,
    total: results.length,
    results,
  };
}
