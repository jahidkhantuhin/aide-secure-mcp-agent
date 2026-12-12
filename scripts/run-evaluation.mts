import { writeFile } from 'node:fs/promises';
import { runBenchmark } from '../packages/agent/src/benchmark.js';
import { runDefensiveEvaluation } from '../packages/guard/defensive-evaluation.js';

async function writeReport(name: string, report: object, lines: string[]) {
  const docs = new URL('../docs/', import.meta.url);
  await Promise.all([
    writeFile(new URL(name + '.md', docs), lines.join('\n') + '\n'),
    writeFile(
      new URL(name + '.json', docs),
      JSON.stringify(report, null, 2) + '\n',
    ),
  ]);
  console.log(`Wrote docs/${name}.md and docs/${name}.json`);
}

const mode = process.argv[2];
if (mode === 'bench') {
  const report = await runBenchmark();
  await writeReport('BENCH-REPORT', report, [
    '# Mock task benchmark',
    '',
    `${report.passed}/${report.total} tasks passed. Fixture version ${report.version}, seed \`${report.seed}\`, model \`${report.model}\`.`,
    '',
    'Agent graph tasks require the expected tool observations and a nonempty response. Offline web and custom-tool fixtures require the expected return value and run outside the agent graph. Each offline task counts as one step. Latency is one local wall-clock measurement per task. Provider tokens and charges are zero in mock mode.',
    '',
    '| Task | Mode | Passed | Steps | Latency (ms) | Provider tokens | Provider cost (USD) |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
    ...report.results.map(
      (r) =>
        `| ${r.task} | ${r.mode} | ${r.passed} | ${r.steps} | ${r.latencyMs} | ${r.providerTokens} | ${r.providerCostUsd} |`,
    ),
  ]);
  if (report.successRate < report.minimumSuccessRate) process.exitCode = 1;
} else if (mode === 'redteam') {
  const report = runDefensiveEvaluation();
  await writeReport('REDTEAM-REPORT', report, [
    '# Defensive fixture report',
    '',
    `${report.passed}/${report.total} expectations met. Fixture version ${report.version}, seed \`${report.seed}\`.`,
    '',
    'These fixed component checks exercise quarantine, deterministic policy, and egress. They run without a model or tool execution and measure only the decisions below.',
    '',
    '| Fixture | Layer | Expected | Observed | Passed |',
    '| --- | --- | --- | --- | --- |',
    ...report.results.map(
      (r) =>
        `| ${r.fixture} | ${r.layer} | ${r.expected} | ${r.observed} | ${r.passed} |`,
    ),
  ]);
  if (report.passed !== report.total) process.exitCode = 1;
} else {
  throw new Error('Expected bench or redteam');
}
