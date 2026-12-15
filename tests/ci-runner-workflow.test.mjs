import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JOBS } from '../tools/ci/pick-runners.mjs';
import { screenCommandContract } from '../tools/ci/screen-commands.mjs';

const workflow=readFileSync(new URL('../.github/workflows/preview-check.yml',import.meta.url),'utf8');
const baseline=JSON.parse(readFileSync(new URL('../tools/ci/screen-commands.baseline.json',import.meta.url),'utf8'));
const jobBody=name=>{
  const re=new RegExp('^  '+name+':\\n','m');
  const head=re.exec(workflow);
  assert.ok(head,'잡이 존재해야 함 '+name);
  const start=head.index+head[0].length;
  const tail=workflow.slice(start);
  const next=/^  [\w-]+:\n/m.exec(tail);
  return tail.slice(0,next?.index??tail.length);
};

test('화면 잡은 모두 GitHub 실행기에서 돌고 자체 실행기 분기가 없다',()=>{
  assert.doesNotMatch(workflow,/runner_picker|RUNNER_PICKER_TOKEN|USE_CGI_RUNNER/,'실행기 고르기 잡과 그 토큰·변수가 없다');
  assert.doesNotMatch(workflow,/runner\.environment == 'self-hosted'/,'자체 실행기 전용 단계가 없다');
  for(const job of JOBS){
    const block=jobBody(job);
    assert.ok(block.includes('runs-on: ubuntu-latest'),job);
    assert.match(block,/needs: \[screen-changes\]/,job);
    assert.match(block,/npx playwright install --with-deps chromium/,job);
  }
});
test('실행기·브라우저 준비 변경은 기존 화면 시험 명령과 대기 계약을 보존한다',()=>{
  const after=screenCommandContract(workflow,JOBS);
  for(const job of JOBS)assert.deepEqual(after[job],baseline.jobs[job],job);
  assert.ok(!workflow.includes('npm_config_cache=$HOME/.npm-lovetree-ci-cache'));
});
test('PR 번호로 실행을 묶고 앞 실행을 취소한다',()=>{
  // #1925: main push 전용 그룹이 더해졌다. PR 실행의 그룹 이름과 앞 실행 취소는 그대로다.
  assert.ok(workflow.includes("format('preview-check-{0}', github.event.pull_request.number || github.run_id)"));
  assert.ok(workflow.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' || github.event_name == 'push' }}"));
});

test('화면 잡은 선택기 없이 GitHub 기본 실행기를 쓰고 취소에도 건너뛰지 않는다', () => {
  for(const job of JOBS){
    const block=jobBody(job);
    assert.match(block,/if: \$\{\{ !cancelled\(\) && needs\.screen-changes\.result == 'success'/,job);
    assert.ok(block.includes('runs-on: ubuntu-latest'),job);
    assert.ok(!block.includes('runner_picker'),job);
  }
});

test('setup-node 캐시 npm은 한 번만 쓰고 자체 실행기 분기가 없다', () => {
  for(const job of JOBS){
    const block=jobBody(job);
    assert.equal((block.match(/actions\/setup-node@v4/g)||[]).length,1,job+' setup-node 한 개');
    assert.equal((block.match(/cache: npm/g)||[]).length,1,job+' GitHub 캐시 한 개');
    assert.doesNotMatch(block,/runner\.environment/,job);
  }
});

const previewJobs = ['screen-changes', ...JOBS, 'deploy', 'visual', 'preview'];
const diffOutputs = { changed: 'true', jobs: 'all', preview_required: 'true' };

function runnablePreviewJobs(github, outputs = diffOutputs) {
  const results = {};
  for (const name of previewJobs) {
    const header = jobBody(name).split('\n    steps:')[0];
    const dependencies = header.match(/^    needs: (.*)$/m)?.[1] ?? '';
    const needs = Object.fromEntries(dependencies.replace(/[\[\]]/g, '').split(', ')
      .filter(Boolean).map(job => [job, results[job]]));
    const condition = header.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1] ?? 'true';
    const expression = condition.replace(/needs\.([\w-]+)\./g, "needs['$1'].");
    // GitHub은 상태를 직접 확인하지 않는 조건에 success()를 덧붙인다.
    const upstreamAllowsRun = condition.includes('cancelled()') ||
      Object.values(needs).every(job => job.result === 'success');
    const runs = upstreamAllowsRun && runInNewContext(expression, {
      github, needs, cancelled: () => false,
      contains: (text, value) => text.includes(value),
      format: (pattern, value) => pattern.replace('{0}', value)
    });
    results[name] = { result: runs ? 'success' : 'skipped', outputs: name === 'screen-changes' && runs ? outputs : {} };
  }
  return previewJobs.filter(name => results[name].result === 'success');
}

const pr = (action, draft) => ({
  event_name: 'pull_request', ref: 'refs/pull/1/merge', event: { action, pull_request: { draft } }
});

test('초안에서는 필수 모음 잡까지 화면 잡이 0개다', () => {
  assert.match(workflow, /types: \[opened, synchronize, reopened, ready_for_review\]/);
  for (const action of ['opened', 'synchronize', 'reopened']) {
    assert.deepEqual(runnablePreviewJobs(pr(action, true)), [], action);
  }
});

test('검토 준비 전환과 커밋 푸시는 고른 화면 잡과 필수 모음 잡을 실행한다', () => {
  const expected = ['screen-changes', ...JOBS, 'deploy', 'preview'];
  for (const action of ['opened', 'synchronize', 'reopened', 'ready_for_review']) {
    assert.deepEqual(runnablePreviewJobs(pr(action, false)), expected, action);
  }
  assert.deepEqual(runnablePreviewJobs(pr('ready_for_review', true)), expected, '검토 준비 전환 사건을 따른다');
  const jobs = 'screen-home,screen-common-a,screen-common-b,screen-common-c,screen-common-d';
  assert.deepEqual(runnablePreviewJobs(pr('synchronize', false), { ...diffOutputs, jobs }),
    ['screen-changes', ...JOBS.filter(name => jobs.split(',').includes(name)), 'deploy', 'preview']);
  assert.deepEqual(runnablePreviewJobs(pr('synchronize', false), {
    changed: 'false', jobs: 'none', preview_required: 'false'
  }), ['screen-changes', 'preview']);
});

test('겉모습 비교는 모든 PR에서 0개이고 수동 실행에서만 돈다', () => {
  for (const draft of [true, false]) {
    assert.equal(runnablePreviewJobs(pr('opened', draft)).filter(name => name === 'visual').length, 0);
  }
  const outputs = { ...diffOutputs, preview_required: 'false' };
  const github = { event_name: 'workflow_dispatch', ref: 'refs/heads/main', event: {} };
  assert.deepEqual(runnablePreviewJobs(github, outputs),
    ['screen-changes', ...JOBS, 'visual', 'preview']);
  assert.ok(!runnablePreviewJobs({ ...github, ref: 'refs/heads/other' }, outputs).includes('visual'));
  assert.doesNotMatch(workflow, /\n  push:\n/, 'push 실행은 없다');
  assert.doesNotMatch(workflow, /\n  schedule:\n/, '예약 실행은 없다');
});

// ---- ci.yml 의 check 잡은 GitHub 실행기(ubuntu-latest)에서만 돈다 ----
const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const ciJob = name => {
  const head = new RegExp('^  ' + name + ':\\n', 'm').exec(ci);
  assert.ok(head, 'ci.yml 에 잡이 있다 ' + name);
  const tail = ci.slice(head.index + head[0].length);
  const next = /^  [\w-]+:\n/m.exec(tail);
  return tail.slice(0, next?.index ?? tail.length);
};
const envLine = (text, key) => (text.match(new RegExp('^\\s+' + key + ': .*$', 'm')) || [''])[0].trim();

test('check 잡 앞에 실행기 고르기 잡이 없고 자체 실행기 비밀값을 읽지 않는다', () => {
  assert.doesNotMatch(ci, /check-runner|RUNNER_PICKER_TOKEN|USE_CGI_RUNNER/);
  assert.deepEqual([...ci.slice(ci.indexOf('\njobs:\n')).matchAll(/^  ([\w-]+):\n/gm)].map(m => m[1]).slice(0, 3), ['check', 'server-changes', 'postgres']);
});
test('check 잡은 ubuntu-latest만 쓰고, 필수 검사 이름은 그대로다', () => {
  const check = ciJob('check');
  assert.match(check, /^    if: \$\{\{ github\.event_name != 'pull_request' \|\| !github\.event\.pull_request\.draft \}\}\n/, '초안 PR에서는 돌지 않는다');
  assert.ok(check.includes("    runs-on: ${{ matrix.os }}\n"));
  assert.match(check, /\n    strategy:\n      matrix:\n        os: \[ubuntu-latest\]\n/);
  assert.doesNotMatch(check, /\n    name:/, '잡 이름을 정하지 않는다 — 검사 이름은 "check (행렬 값)" 그대로다');
  assert.ok(!/self-hosted|windows-latest|USE_CGI_RUNNER/.test(check), '자체 실행기도 Windows 행렬도 없다');
  assert.ok(ci.includes('  check:\n'), '잡 id check 는 그대로다');
});
