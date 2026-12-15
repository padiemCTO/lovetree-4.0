import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELECTABLE_JOBS } from '../tools/ci/screen-changes.mjs';
import { checkScreenResults } from '../tools/ci/screen-results.mjs';

const SCREENS = SELECTABLE_JOBS;
const gate = (result, changed, previewRequired = changed) => ({
  result, outputs: { changed, jobs: changed === 'true' ? 'all' : 'none', preview_required: previewRequired }
});
const results = (screenResult, gateResult = gate('success', 'false')) => {
  const needs = { 'screen-changes': gateResult };
  for (const name of SCREENS) needs[name] = { result: screenResult };
  needs.deploy = gateResult.outputs.preview_required === 'true'
    ? { result: 'success', outputs: { previewUrl: 'https://candidate.lovetree-4-0.pages.dev', postdeploy: 'success' } }
    : { result: 'skipped' };
  return needs;
};

test('안 바뀜 판정이면 화면 잡이 모두 건너뛰어도 통과한다', () => {
  const r = checkScreenResults(results('skipped', gate('success', 'false')));
  assert.equal(r.ok, true, JSON.stringify(r.failures));
  assert.deepEqual(r.failures, []);
});

test('바뀜 판정인데 화면 잡 하나가 건너뛰면 실패한다', () => {
  const needs = results('success', gate('success', 'true'));
  needs['screen-home'] = { result: 'skipped' };
  const r = checkScreenResults(needs);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some(line => line.includes('screen-home')), JSON.stringify(r.failures));
});

test('바뀜 판정인데 화면 잡 하나가 실패하면 모음 검사도 실패한다', () => {
  const needs = results('success', gate('success', 'true'));
  needs['screen-home'] = { result: 'failure' };
  const r = checkScreenResults(needs);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some(line => line.includes('screen-home')), JSON.stringify(r.failures));
});

test('판정 잡이 취소되면 화면 잡이 모두 건너뛰어도 실패한다', () => {
  const r = checkScreenResults(results('skipped', gate('cancelled', 'false')));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some(line => line.includes('screen-changes')), JSON.stringify(r.failures));
});

test('바뀜 판정이고 화면 잡이 모두 성공이면 통과한다', () => {
  const r = checkScreenResults(results('success', gate('success', 'true')));
  assert.equal(r.ok, true, JSON.stringify(r.failures));
});


test('화면 변경 시 모든 선택 잡이 skipped이면 모음 검사는 반드시 실패한다', () => {
  const needs = results('skipped', gate('success','true'));
  needs.runner_picker = { result: 'success' };
  const result = checkScreenResults(needs);
  assert.equal(result.ok,false);
  assert.equal(result.failures.filter(x=>x.includes('changed screen job skipped')).length,SCREENS.length);
});

test('선택기 실패 또는 취소 이후 GitHub에서 화면 시험이 전부 통과하면 모음 검사도 통과한다', () => {
  for (const picker of ['failure','cancelled']) {
    const needs=results('success',gate('success','true'));
    needs.runner_picker={result:picker};
    const result=checkScreenResults(needs);
    assert.equal(result.ok,true,JSON.stringify(result.failures));
  }
});

test('unknown or renamed screen jobs are rejected even if successful or skipped', () => {
  for (const status of ['success', 'skipped', 'failure', 'cancelled']) {
    const needs = results('success', gate('success', 'true'));
    needs['screen-future'] = { result: status };
    const outcome = checkScreenResults(needs);
    assert.equal(outcome.ok, false);
    assert.ok(outcome.failures.some(reason => reason.includes('screen-future')));
  }
});

test('#1679 ready PR with changed screens rejects all skipped screen jobs explicitly', () => {
  const r = checkScreenResults(results('skipped', gate('success', 'true')), {readyPr: true});
  assert.equal(r.ok, false);
  assert.ok(r.failures.includes('ready PR: all screen jobs skipped despite screen changes'), JSON.stringify(r.failures));
});

test('#1679 ready PR with screen jobs executed succeeds', () => {
  const r = checkScreenResults(results('success', gate('success', 'true')), {readyPr: true});
  assert.equal(r.ok, true, JSON.stringify(r.failures));
});

test('검토 준비 PR에서 화면이 바뀌지 않으면 화면 시험 잡을 건너뛸 수 있다', () => {
  const r = checkScreenResults(results('skipped', gate('success', 'false')), {readyPr: true});
  assert.equal(r.ok, true, JSON.stringify(r.failures));
});

test('검토 준비 PR에서 화면 바뀜 검사까지 건너뛰면 필수 검사가 실패한다', () => {
  const skipped = { 'screen-changes': { result: 'skipped' } };
  const r = checkScreenResults(skipped, { readyPr: true, eventName: 'pull_request' });
  assert.equal(r.ok, false);
  assert.ok(r.failures.includes('screen-changes failed'));
});

test('#1679 ready_for_review triggers the same PR-scoped preview workflow', () => {
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8');
  assert.match(workflow, /types:\s*\[[^\]]*opened[^\]]*synchronize[^\]]*reopened[^\]]*ready_for_review[^\]]*\]/);
  // #1925: main push 전용 그룹이 생겨 식이 길어졌다. PR 실행의 그룹(preview-check-<PR 번호>)과 앞 실행 취소는 그대로다.
  assert.ok(workflow.includes("format('preview-check-{0}', github.event.pull_request.number || github.run_id)"));
  assert.ok(workflow.includes("  cancel-in-progress: ${{ github.event_name == 'pull_request' || github.event_name == 'push' }}"));
  assert.match(workflow, /READY_PR:\s*\$\{\{\s*github\.event_name == 'pull_request'\s*\}\}/);
  assert.doesNotMatch(workflow, /if:\s*always\(\)/, '취소를 막는 always 조건은 남지 않는다');
});

test('필수 배포 검사는 주소 누락, 미실행, 실패를 모두 거부한다', () => {
  const needs = results('success', gate('success', 'true'));
  for (const deploy of [
    { result: 'success', outputs: { previewUrl: '', postdeploy: 'skipped' } },
    { result: 'success', outputs: { previewUrl: 'https://candidate.lovetree-4-0.pages.dev', postdeploy: 'skipped' } },
    { result: 'skipped' },
    { result: 'failure' }
  ]) assert.equal(checkScreenResults({ ...needs, deploy }).ok, false);
  assert.equal(checkScreenResults(needs).ok, true);
  // 환경 미연결(Pages 없음)을 배포 잡이 명시했을 때만 통과하고 사유를 남긴다.
  const envMissing = { result: 'success', outputs: { previewUrl: '', postdeploy: 'skipped', previewMissing: 'true' } };
  const envOutcome = checkScreenResults({ ...needs, deploy: envMissing });
  assert.equal(envOutcome.ok, true);
  assert.match(envOutcome.previewNote, /미리보기 배포 없음/);
  const deployOnly = results('skipped', gate('success', 'false', 'true'));
  assert.equal(checkScreenResults({ ...deployOnly, deploy: { result: 'skipped' } }).ok, false);
  delete needs['screen-changes'].outputs.preview_required;
  assert.equal(checkScreenResults(needs).ok, false);
});

test('배포 대상이 아닌 PR도 선택된 화면 시험을 실행하고 배포 생략 이유를 남긴다', () => {
  const needs = results('success', gate('success', 'true', 'false'));
  const outcome = checkScreenResults(needs);
  assert.equal(outcome.ok, true);
  assert.match(outcome.previewNote, /배포 산출물 변경 없음/);
  needs['screen-home'] = { result: 'failure' };
  assert.equal(checkScreenResults(needs).ok, false);
});

test('겉모습 비교 요약은 두 배포의 커밋을 표시하고 기준 초과를 알림으로 남긴다', () => {
  const report = join(mkdtempSync(join(tmpdir(), 'lt-visual-summary-')), 'diff.json');
  writeFileSync(report, JSON.stringify({ worst: 0.2, shots: [{ name: 'home', ratio: 0.2, limit: 0.1 }] }));
  const entry = fileURLToPath(new URL('../tools/visual-baseline/visual-summary.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [entry, report,
    '--base-sha', '12345678', '--head-sha', 'abcdef12', '--base-label', '기준 커밋 배포본'], {
    encoding: 'utf8', timeout: 10_000, env: { ...process.env, GITHUB_STEP_SUMMARY: '' }
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /기준 .1234567.\(기준 커밋 배포본\) ↔ 비교 커밋 .abcdef1./);
  assert.match(result.stdout, /확인 필요 1장/);
});

test('필수 주소 조회는 600초 동안 체크가 없으면 실패하며 기준 배포 조회는 계속할 수 있다', () => {
  const fixture = `
    let elapsed = 0;
    let lookups = 0;
    Date.now = () => elapsed;
    globalThis.setTimeout = (done, delay) => { elapsed += delay; queueMicrotask(done); };
    globalThis.fetch = async () => {
      lookups += 1;
      return { ok: true, json: async () => ({ check_runs: [] }) };
    };
    process.on('beforeExit', () => console.log('lookups=' + lookups + ' elapsed=' + elapsed));
  `;
  const preload = 'data:text/javascript;base64,' + Buffer.from(fixture).toString('base64');
  const entry = fileURLToPath(new URL('../tools/postdeploy/preview-url.mjs', import.meta.url));
  for (const [flag, status, lookups, elapsed] of [['--required', 1, 40, 600_000], ['--quiet', 0, 16, 240_000]]) {
    const invocation = spawnSync(process.execPath,
      ['--import', preload, entry, 'test/repo', 'deadbeef', '--wait', String(elapsed / 1000), flag], {
        encoding: 'utf8', timeout: 10_000,
        env: { ...process.env, GITHUB_TOKEN: '', GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: '' }
      });
    assert.equal(invocation.status, status, invocation.stderr || String(invocation.error));
    assert.match(invocation.stdout, /Cloudflare Pages 배포 체크가 아직 없음/);
    assert.ok(invocation.stdout.includes('lookups=' + lookups + ' elapsed=' + elapsed), invocation.stdout);
  }
});

test('preview-check if expressions are single complete GitHub expressions', () => {
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8');
  const opener = '$' + '{{';
  const invalidLines = workflow.split(/\r?\n/).flatMap((line, index) => {
    const match = /^\s*if:\s*(.*?)\s*$/.exec(line);
    if (!match || !match[1].includes(opener)) return [];
    const value = match[1];
    const isComplete = value.startsWith(opener) && value.endsWith('}}') &&
      value.split(opener).length === 2 && value.split('}}').length === 2;
    return isComplete ? [] : [index + 1];
  });
  assert.deepEqual(invalidLines, [], 'if expression must have no text outside one expression');
});

// #1925: main push도 예약 실행과 같은 '전체' 길을 탄다 — 화면 잡은 모두 돌고 미리보기 배포 검사는 건너뛴다.
const fullGate = (overrides = {}) => ({
  result: 'success', outputs: { mode: 'full', changed: 'true', jobs: 'all', preview_required: 'false', ...overrides }
});
const fullRun = (gateResult = fullGate(), screenResult = 'success') => {
  const needs = { 'screen-changes': gateResult, deploy: { result: 'skipped' } };
  for (const name of SCREENS) needs[name] = { result: screenResult };
  return needs;
};

test('#1925 main push 전체 실행: 화면 잡이 모두 성공하고 배포 검사를 건너뛰면 통과한다(예약·수동 실행도 같다)', () => {
  for (const eventName of ['push', 'schedule', 'workflow_dispatch']) {
    const r = checkScreenResults(fullRun(), { eventName });
    assert.equal(r.ok, true, eventName + ' ' + JSON.stringify(r.failures));
    assert.equal(r.previewNote, '', '전체 실행은 PR용 배포 생략 안내를 남기지 않는다');
  }
  assert.equal(checkScreenResults(fullRun()).ok, true, '사건 이름 없이 부르던 옛 호출도 그대로다');
});

test('#1925 main push 전체 실행: 화면 잡 하나라도 실패·취소·건너뜀·누락이면 실패한다', () => {
  for (const status of ['failure', 'cancelled', 'skipped']) {
    for (const name of ['screen-home', 'screen-common-b']) {
      const needs = fullRun();
      needs[name] = { result: status };
      const r = checkScreenResults(needs, { eventName: 'push' });
      assert.equal(r.ok, false, name + ' ' + status);
      assert.ok(r.failures.some(line => line.includes(name)), JSON.stringify(r.failures));
    }
  }
  const missing = fullRun();
  delete missing['screen-board'];
  assert.equal(checkScreenResults(missing, { eventName: 'push' }).ok, false);
  assert.equal(checkScreenResults(fullRun(fullGate(), 'skipped'), { eventName: 'push' }).ok, false, '모두 건너뛰고 초록이 되지 않는다');
});

test('#1925 main push 전체 실행: 전체가 아닌 판정·배포 검사 실행·판정 실패는 거부한다', () => {
  const ranDeploy = { result: 'success', outputs: { previewUrl: 'https://candidate.lovetree-4-0.pages.dev', postdeploy: 'success' } };
  const cases = {
    '일부 잡만 고름': fullRun(fullGate({ jobs: 'screen-home,screen-common-a,screen-common-b' })),
    '화면 안 바뀜으로 판정': fullRun(fullGate({ changed: 'false', jobs: 'none' }), 'skipped'),
    '미리보기 필요로 판정': fullRun(fullGate({ preview_required: 'true' })),
    '배포 검사가 돌았다': { ...fullRun(), deploy: ranDeploy },
    '배포 검사가 실패했다': { ...fullRun(), deploy: { result: 'failure' } },
    '판정 잡 실패': fullRun({ ...fullGate(), result: 'failure' }, 'skipped')
  };
  for (const [label, needs] of Object.entries(cases)) {
    for (const eventName of ['push', 'schedule'])
      assert.equal(checkScreenResults(needs, { eventName }).ok, false, eventName + ': ' + label);
  }
});

test('#1925 사건과 판정 방식이 어긋나면 거부한다 — main push가 PR 길로, PR이 전체 길로 판정되지 않는다', () => {
  // main push인데 PR 길(안 바뀜 → 화면 잡 모두 건너뜀)로 판정되면 아무것도 돌리지 않고 초록이 된다.
  const prPath = results('skipped', gate('success', 'false'));
  assert.equal(checkScreenResults(prPath).ok, true, '사건 이름 없이 부르던 옛 호출은 그대로다');
  assert.equal(checkScreenResults(prPath, { eventName: 'pull_request' }).ok, true, 'PR에서는 맞는 길이다');
  for (const eventName of ['push', 'schedule', 'workflow_dispatch']) {
    const r = checkScreenResults(prPath, { eventName });
    assert.equal(r.ok, false, eventName);
    assert.ok(r.failures.some(line => line.includes('run mode does not match event')), JSON.stringify(r.failures));
  }
  // PR인데 전체 길이면 필수인 미리보기 배포 검사를 건너뛴 채 통과할 수 있다.
  assert.equal(checkScreenResults(fullRun(), { eventName: 'pull_request' }).ok, false);
  const ready = results('success', gate('success', 'true'));
  ready['screen-changes'].outputs.mode = 'pr';
  assert.equal(checkScreenResults(ready, { eventName: 'pull_request', readyPr: true }).ok, true, 'PR의 보통 길은 그대로 통과한다');
});

test('#1925 워크플로: PR 준비 상태에서만 화면 시험을 돌리고, 진행 중인 실행을 무조건 취소하지 않는다', () => {
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const body = name => {
    const head = new RegExp('^  ' + name + ':\\n', 'm').exec(workflow);
    assert.ok(head, '잡 없음 ' + name);
    const tail = workflow.slice(head.index + head[0].length);
    const next = /^  [\w-]+:\n/m.exec(tail);
    return tail.slice(0, next?.index ?? tail.length);
  };
  const triggers = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:\n'));
  assert.match(triggers, /types: \[opened, synchronize, reopened, ready_for_review\]/);
  assert.doesNotMatch(triggers, /\n  push:\n/, 'push 실행은 없다');
  assert.doesNotMatch(triggers, /\n  schedule:\n/, '예약 실행은 없다');
  assert.match(triggers, /\n  workflow_dispatch:\n/, '수동 실행은 있다');
  // PR이 아닌 사건은 모두 같은 '전체' 길: 모든 화면 잡, 미리보기 불필요.
  assert.ok(body('screen-changes').includes([
    "          if [ '${{ github.event_name }}' != 'pull_request' ]; then",
    "            echo 'mode=full' >> \"$GITHUB_OUTPUT\"",
    "            printf '%s\\n' changed=true map_changed=true jobs=all screens=all preview_required=false >> \"$GITHUB_OUTPUT\"",
    '            exit 0'
  ].join('\n')), '전체 길 판정은 사건 이름으로만 가른다');
  assert.match(body('deploy'), /\n    if: \$\{\{ !cancelled\(\) && github\.event_name == 'pull_request' && /, '미리보기 배포 검사는 PR에서만');
  const visual = body('visual');
  assert.match(visual, /\n    needs: screen-changes\n/);
  assert.match(visual, /\n    continue-on-error: true\n/, '겉모습 비교는 알림용이다');
  assert.doesNotMatch(visual, /needs\.deploy|github\.event\.pull_request/);
  assert.match(visual, /PREVIOUS_SHA: \$\{\{ github\.event\.before \}\}/);
  assert.match(visual, /git rev-parse --verify HEAD\^/);
  assert.match(visual, /preview-url\.mjs "\$GITHUB_REPOSITORY" "\$\{\{ steps\.base\.outputs\.sha \}\}"/);
  assert.match(visual, /preview-url\.mjs "\$GITHUB_REPOSITORY" "\$GITHUB_SHA"/);
  assert.match(visual, /\[ -n "\$BEFORE_URL" \] && \[ -n "\$AFTER_URL" \] && \[ "\$BEFORE_URL" != "\$AFTER_URL" \]/);
  assert.ok(body('preview').includes('EVENT_NAME: ${{ github.event_name }}'), '모음 잡이 사건 이름을 판정기에 넘긴다');
  // 동시성: main push는 전용 그룹에서 묶여 돈다(자세한 단언은 tests/ci-main-alert.test.mjs). 도는 실행을 취소하지 않는다.
  assert.match(workflow, /\nconcurrency:\n  group: \$\{\{ github\.event_name == 'push' && 'preview-check-main-push' \|\| /);
  assert.doesNotMatch(workflow, /cancel-in-progress:\s*true/, '진행 중인 실행을 무조건 취소하는 그룹은 없다');
});
