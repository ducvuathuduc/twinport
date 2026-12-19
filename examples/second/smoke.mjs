import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const example = 'examples/second';
const source = example + '/.cache/es-toolkit';
const contract = example + '/rewa.contract.json';
const commit = '628fc0dae414cfe49792d02005988c470ba4b7a2';
const cli = 'dist/rewa-cli.js';

function run(command, args, expectedCode = 0) {
  const { status, error, stdout, stderr } = spawnSync(command, args, { cwd: root, encoding: 'utf8' });
  if (error) throw error;
  assert.equal(status, expectedCode, [command, ...args].join(' ') + '\n' + stderr + '\n' + stdout);
  return stdout;
}

assert.ok(existsSync(resolve(root, cli)), 'Run npm ci and npm run build first.');
mkdirSync(resolve(root, example, '.cache'), { recursive: true });
if (!existsSync(resolve(root, source, '.git'))) {
  run('git', ['init', source]);
}
if (!existsSync(resolve(root, source, 'src', 'math', 'mean.ts'))) {
  run('git', ['-C', source, 'sparse-checkout', 'set', 'src/math']);
  run('git', ['-C', source, 'fetch', '--depth=1', 'https://github.com/toss/es-toolkit.git', commit]);
  run('git', ['-C', source, 'checkout', '--detach', commit]);
}
assert.equal(run('git', ['-C', source, 'rev-parse', 'HEAD']).trim(), commit);
assert.equal(run('git', ['-C', source, 'status', '--porcelain']).trim(), '');

const runsDir = mkdtempSync(resolve(root, example, '.cache', 'run-'));
function check(port, expectedCode) {
  return JSON.parse(run(process.execPath, [
    cli, 'check', '--contract', contract, '--candidate', example + '/ports/' + port,
    '--runs-dir', runsDir, '--run-id', port, '--json',
  ], expectedCode));
}

const correct = check('correct', 0);
assert.equal(correct.status, 'passed');
assert.equal(correct.scope.complete, true);
assert.deepEqual(correct.obligations.map(({ id, status, passed }) => ({ id, status, passed })), [
  { id: 'ESTOOLKIT-SUM-001', status: 'passed', passed: 11 },
  { id: 'ESTOOLKIT-MEAN-001', status: 'passed', passed: 10 },
]);

const regression = check('regression', 1);
assert.equal(regression.status, 'failed');
assert.deepEqual(regression.obligations.map(({ id, status, failed }) => ({ id, status, failed })), [
  { id: 'ESTOOLKIT-SUM-001', status: 'passed', failed: 0 },
  { id: 'ESTOOLKIT-MEAN-001', status: 'failed', failed: 1 },
]);
assert.ok(regression.witnesses.some(witness =>
  witness.obligation === 'ESTOOLKIT-MEAN-001' &&
  witness.input[0]?.t === 'list' &&
  witness.input[0].v.length === 0 &&
  witness.expected.value?.v === 'nan' &&
  witness.actual.value?.v === '0'
));

const verification = JSON.parse(run(process.execPath, [
  cli, 'verify', '--contract', contract, '--receipt', correct.receipt,
  '--candidate', example + '/ports/correct', '--runs-dir', runsDir, '--json',
]));
assert.equal(verification.decision, 'passed');
assert.equal(verification.rerun?.status, 'passed');
assert.deepEqual(Object.keys(verification.rerun.obligations), ['ESTOOLKIT-SUM-001', 'ESTOOLKIT-MEAN-001']);

console.log('sum: 11 cases passed on each candidate');
console.log('mean: 10 cases passed on the correct port; the regression returned 0 on [] (source: NaN)');
console.log('verify: both required checks reran and passed on the correct port');
console.log('Evidence: ' + runsDir);
