// #1925: main 화면 시험 실패 알림 — 이슈 열기·같은 제목이면 댓글·다시 통과 댓글(닫지 않음)·수동 연습.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  TITLE_PREFIX, AGGREGATE_JOB_NAME, alertTitle, marker, latestState, issueSha, prNumbers,
  failedJobs, failureText, passText, runAlert, summary
} from '../tools/ci/main-alert.mjs';

const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const jobBody = name => {
  const head = new RegExp('^  ' + name + ':\\n', 'm').exec(workflow);
  assert.ok(head, '잡이 있어야 한다: ' + name);
  const tail = workflow.slice(head.index + head[0].length);
  const next = /^  [\w-]+:\n/m.exec(tail);
  return tail.slice(0, next?.index ?? tail.length);
};

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
const TOKEN = 'token-must-never-be-printed';
const env = (extra = {}) => ({
  GITHUB_REPOSITORY: 'test/repo', GITHUB_SHA: B, GITHUB_RUN_ID: '777', GITHUB_RUN_ATTEMPT: '1',
  GITHUB_TOKEN: TOKEN, GITHUB_API_URL: 'https://api.example.test', GITHUB_SERVER_URL: 'https://github.example.test',
  ALERT_KIND: 'main', ALERT_RESULT: 'failure', ...extra
});
const job = (name, conclusion, status = 'completed') => ({ name, conclusion, status, html_url: 'https://github.example.test/job/' + encodeURIComponent(name) });
const failIssue = (number, sha, kind = 'main', extra = {}) => ({
  number, title: alertTitle(kind, sha), body: '본문\n' + marker('fail', sha), ...extra
});

// GitHub REST API 대역: 읽기는 준비한 자료로 답하고, 쓰기는 기록만 한다.
function fakeGitHub({ issues = [], comments = {}, jobs = [], commits = {}, pulls = {}, compare = {}, runs = [], recent = [], failing = [] } = {}) {
  const calls = [];
  let nextIssue = 9000;
  const fetcher = async (url, init = {}) => {
    const u = new URL(url);
    assert.ok(u.pathname.startsWith('/repos/test/repo/'), '저장소 밖 주소를 부르지 않는다: ' + u.pathname);
    const path = u.pathname.slice('/repos/test/repo'.length);
    const method = init.method || 'GET';
    calls.push({ method, path, body: init.body ? JSON.parse(init.body) : null, auth: init.headers?.Authorization });
    const json = data => ({ ok: true, status: 200, json: async () => data });
    if (failing.some(re => re.test(method + ' ' + path))) return { ok: false, status: 403, json: async () => ({ message: TOKEN }) };
    const page = Number(u.searchParams.get('page') || '1');
    const slice = list => list.slice((page - 1) * 100, page * 100);
    if (method === 'GET' && path === '/issues') {
      assert.equal(u.searchParams.get('state'), 'open', '열린 이슈만 본다');
      return json(slice(issues));
    }
    if (method === 'GET' && /^\/issues\/\d+\/comments$/.test(path)) return json(slice(comments[path.split('/')[2]] || []));
    if (method === 'GET' && /^\/actions\/runs\/\d+\/attempts\/\d+\/jobs$/.test(path)) return json({ jobs: slice(jobs) });
    if (method === 'GET' && /^\/commits\/[0-9a-f]+\/pulls$/.test(path)) return json(pulls[path.split('/')[2]] || []);
    if (method === 'GET' && /^\/commits\/[0-9a-f]+$/.test(path)) {
      const found = commits[path.split('/')[2]];
      return found ? json(found) : { ok: false, status: 404 };
    }
    if (method === 'GET' && path.startsWith('/compare/')) {
      const answer = compare[path.slice('/compare/'.length)];
      if (!answer) return { ok: false, status: 404 };
      return json(typeof answer === 'string' ? { status: answer, commits: [], total_commits: 0 } : answer);
    }
    if (method === 'GET' && /^\/actions\/workflows\/[^/]+\/runs$/.test(path)) {
      calls[calls.length - 1].query = u.search;
      return json({ workflow_runs: runs });
    }
    if (method === 'GET' && path === '/commits') {
      calls[calls.length - 1].query = u.search;
      return json(recent);
    }
    if (method === 'POST' && path === '/issues') return json({ number: nextIssue++ });
    if (method === 'POST' && /^\/issues\/\d+\/comments$/.test(path)) return json({ id: 1 });
    return { ok: false, status: 500 };
  };
  return { fetcher, calls, writes: () => calls.filter(c => c.method !== 'GET') };
}
const commit = (sha, message) => ({ sha, commit: { message } });
const run = (id, head_sha, conclusion) => ({ id, head_sha, conclusion, status: conclusion ? 'completed' : 'in_progress', html_url: 'https://github.example.test/test/repo/actions/runs/' + id });
// C가 마지막으로 통과한 main 실행의 커밋이고, 그 뒤로 A(#1892), B(#1894)가 들어왔다. A는 기다리다 B로 바뀌어 따로 돌지 않았다.
const sinceC = {
  runs: [run(777, B, null), run(700, A, 'cancelled'), run(650, C, 'success'), run(600, C, 'failure')],
  compare: { [C + '...' + B]: { status: 'ahead', total_commits: 2, commits: [commit(A, '화면 시험 보탬 (#1892)'), commit(B, '휴대폰 계정 메뉴 이동 (#1894)\n\n본문')] } }
};
const mergedInto = {
  commits: {
    [B]: { commit: { message: '휴대폰 계정 메뉴 이동 (#1894)\n\n본문' }, parents: [{ sha: A }] },
    [A]: { commit: { message: '화면 시험 보탬 (#1892)' }, parents: [{ sha: C }] }
  },
  pulls: { [B]: [{ number: 1894, merged_at: '2026-12-01T00:00:00Z' }], [A]: [{ number: 1892, merged_at: '2026-11-30T00:00:00Z' }] }
};

test('실패하면 이슈를 하나 연다 — 제목에 커밋 7자리, 본문에 실패한 잡·실행 주소·마지막 통과 뒤 들어간 PR 목록', async () => {
  const hub = fakeGitHub({
    ...mergedInto, ...sinceC,
    jobs: [job('화면 바뀜 검사', 'success'), job('화면 시험 — 보드', 'failure'), job('화면 시험 — 첫 화면', 'cancelled'),
      job('미리보기 배포 검사(postdeploy)', 'skipped'), job(AGGREGATE_JOB_NAME, 'failure'), job('main 화면 시험 실패 알림', null, 'in_progress')]
  });
  const outcome = await runAlert(env(), hub.fetcher);
  assert.equal(outcome.action, 'opened');
  const writes = hub.writes();
  assert.equal(writes.length, 1, '쓰기는 이슈 열기 한 번뿐이다');
  assert.equal(writes[0].path, '/issues');
  assert.equal(writes[0].body.title, '[당장] main 화면 시험 실패 — bbbbbbb');
  const body = writes[0].body.body;
  assert.match(body, /- 화면 시험 — 보드 \(failure\)/);
  assert.match(body, /- 화면 시험 — 첫 화면 \(cancelled\)/);
  assert.ok(!body.includes('화면 바뀜 검사'), '성공한 잡은 적지 않는다');
  assert.ok(!body.includes('미리보기 배포 검사'), '건너뛴 잡은 적지 않는다');
  assert.ok(!body.includes('- ' + AGGREGATE_JOB_NAME), '다른 실패가 있으면 모음 잡은 뺀다');
  assert.ok(!body.includes('실패 알림 ('), '아직 도는 알림 잡은 적지 않는다');
  assert.ok(body.includes('실행 주소: https://github.example.test/test/repo/actions/runs/777\n'));
  assert.ok(body.includes('마지막으로 통과한 main 실행(커밋 `ccccccc`, https://github.example.test/test/repo/actions/runs/650) 뒤로 이번 커밋까지 들어간 PR:\n- `aaaaaaa` — PR #1892\n- `bbbbbbb` — PR #1894 ← 이번 실행\n'), body);
  assert.ok(body.includes('이 가운데 1개(`aaaaaaa`)는 병합이 몰려 따로 돌지 않았다(기다리다 더 새 커밋으로 바뀜).'), '건너뛰어진 커밋을 한 줄로 적는다');
  const listed = hub.calls.find(c => /\/actions\/workflows\//.test(c.path));
  assert.equal(listed.path, '/actions/workflows/preview-check.yml/runs');
  assert.match(listed.query, /branch=main/);
  assert.match(listed.query, /event=push/, 'main은 main push 실행만 앞선 실행으로 본다');
  assert.ok(body.includes(marker('fail', B)));
  assert.deepEqual(Object.keys(writes[0].body).sort(), ['body', 'title'], '담당자·태그를 붙이지 않는다');
});

test('같은 제목의 열린 이슈가 있으면 새로 열지 않고 댓글을 단다', async () => {
  const hub = fakeGitHub({ ...mergedInto, issues: [failIssue(41, A), failIssue(42, B)], jobs: [job('화면 시험 — 보드', 'failure')] });
  const outcome = await runAlert(env({ GITHUB_RUN_ATTEMPT: '2' }), hub.fetcher);
  assert.equal(outcome.action, 'commented');
  assert.equal(outcome.issue, 42);
  const writes = hub.writes();
  assert.deepEqual(writes.map(w => w.path), ['/issues/42/comments']);
  assert.match(writes[0].body.body, /다시 실패했다/);
  assert.ok(writes[0].body.body.includes('/actions/runs/777/attempts/2'), '다시 돌린 실행은 그 회차 주소를 적는다');
  assert.ok(writes[0].body.body.includes(marker('fail', B)));
});

test('다른 커밋의 실패 이슈만 열려 있으면 이 커밋의 이슈를 새로 연다(제목이 다르다)', async () => {
  const hub = fakeGitHub({ ...mergedInto, issues: [failIssue(41, A)], jobs: [job('화면 시험 — 보드', 'failure')] });
  const outcome = await runAlert(env(), hub.fetcher);
  assert.equal(outcome.action, 'opened');
  assert.deepEqual(hub.writes().map(w => w.path), ['/issues']);
});

test('제목이 같아도 PR은 이슈로 치지 않고, 열린 이슈가 100개를 넘어도 다음 쪽에서 찾는다', async () => {
  const filler = Array.from({ length: 100 }, (_, i) => ({ number: 100 + i, title: '다른 이슈 ' + i, body: '' }));
  const pull = { ...failIssue(7, B), pull_request: { url: 'x' } };
  const hub = fakeGitHub({ ...mergedInto, issues: [pull, ...filler.slice(1), failIssue(42, B)], jobs: [job('화면 시험 — 보드', 'failure')] });
  const outcome = await runAlert(env(), hub.fetcher);
  assert.equal(outcome.action, 'commented');
  assert.equal(outcome.issue, 42);
  assert.equal(hub.calls.filter(c => c.method === 'GET' && c.path === '/issues').length, 2, '둘째 쪽까지 읽는다');
});

test('모음 잡만 실패했으면 그 이름을 적고, 잡 목록을 못 읽어도 이슈는 연다', async () => {
  const onlyAggregate = fakeGitHub({ ...mergedInto, jobs: [job(AGGREGATE_JOB_NAME, 'failure')] });
  await runAlert(env(), onlyAggregate.fetcher);
  assert.ok(onlyAggregate.writes()[0].body.body.includes('- ' + AGGREGATE_JOB_NAME + ' (failure)'));
  const noJobs = fakeGitHub({ ...mergedInto, failing: [/^GET \/actions\/runs\//] });
  const outcome = await runAlert(env(), noJobs.fetcher);
  assert.equal(outcome.action, 'opened');
  assert.match(noJobs.writes()[0].body.body, /실패한 잡 목록을 읽지 못했다/);
});

test('PR 번호는 API가 비면 squash 제목 끝의 번호로 대신하고, 없으면 없다고 적는다', async () => {
  assert.deepEqual(prNumbers([{ number: 5, merged_at: null }, { number: 6, merged_at: 'x' }]), [6], '병합된 PR이 먼저다');
  assert.deepEqual(prNumbers([{ number: 5, merged_at: null }]), [5]);
  assert.deepEqual(prNumbers([], '제목 (#1906)\n\n본문 (#1)'), [1906]);
  assert.deepEqual(prNumbers([], '번호 없는 제목'), []);
  // 목록의 커밋 제목에 번호가 없으면 그 커밋의 PR을 API로 찾고, 그래도 없으면 없다고 적는다.
  const hub = fakeGitHub({
    runs: [run(650, C, 'success')], pulls: { [A]: [{ number: 1892, merged_at: '2026-11-30T00:00:00Z' }] },
    compare: { [C + '...' + B]: { status: 'ahead', total_commits: 2, commits: [commit(A, '번호 없는 제목'), commit(B, '직접 올린 커밋')] } },
    jobs: [job('화면 시험 — 보드', 'failure')]
  });
  await runAlert(env(), hub.fetcher);
  const body = hub.writes()[0].body.body;
  assert.ok(body.includes('- `aaaaaaa` — PR #1892\n- `bbbbbbb` — PR 없음(직접 push이거나 찾지 못함) ← 이번 실행'), body);
});

test('통과하면 앞선 커밋의 열린 실패 이슈에 다시 통과 댓글만 달고 닫지 않는다', async () => {
  const hub = fakeGitHub({
    ...mergedInto,
    issues: [failIssue(41, A), failIssue(42, B), failIssue(43, C), { number: 44, title: '상관없는 이슈', body: '' }],
    compare: { [A + '...' + B]: 'ahead', [B + '...' + B]: 'identical', [C + '...' + B]: 'behind' }
  });
  const outcome = await runAlert(env({ ALERT_RESULT: 'success' }), hub.fetcher);
  assert.equal(outcome.action, 'pass-commented');
  assert.deepEqual(outcome.issues, [41, 42], '앞선 커밋과 같은 커밋의 이슈에만 단다');
  assert.deepEqual(outcome.skipped.map(s => s.issue), [43], '더 뒤 커밋의 실패 이슈에는 앞 커밋의 통과를 달지 않는다');
  const writes = hub.writes();
  assert.deepEqual(writes.map(w => w.method + ' ' + w.path), ['POST /issues/41/comments', 'POST /issues/42/comments']);
  for (const w of writes) {
    assert.match(w.body.body, /^다시 통과 — 커밋 .bbbbbbb. \(PR #1894\)/);
    assert.ok(w.body.body.includes(marker('pass', B)));
    assert.deepEqual(Object.keys(w.body), ['body'], '상태를 바꾸는 값(닫기)을 보내지 않는다');
  }
  assert.ok(!hub.calls.some(c => ['PATCH', 'PUT', 'DELETE'].includes(c.method)), '이슈를 닫거나 고치지 않는다');
});

test('다시 통과는 한 번만 단다 — 그 뒤 또 실패하면 다음 통과 때 다시 단다', async () => {
  const issues = [failIssue(41, A)];
  const compare = { [A + '...' + B]: 'ahead' };
  const passed = fakeGitHub({ ...mergedInto, issues, compare, comments: { 41: [{ body: '사람 댓글' }, { body: 'x\n' + marker('pass', C) }] } });
  const quiet = await runAlert(env({ ALERT_RESULT: 'success' }), passed.fetcher);
  assert.equal(quiet.action, 'none');
  assert.equal(passed.writes().length, 0, '이미 다시 통과를 적은 이슈에 되풀이하지 않는다');
  const failedAgain = fakeGitHub({ ...mergedInto, issues, compare,
    comments: { 41: [{ body: marker('pass', C) }, { body: marker('fail', A) }, { body: '사람 댓글' }] } });
  const again = await runAlert(env({ ALERT_RESULT: 'success' }), failedAgain.fetcher);
  assert.deepEqual(again.issues, [41]);
  assert.deepEqual(latestState('본문 ' + marker('fail', A), []), { state: 'fail', sha: A });
  assert.deepEqual(latestState('표시 없는 본문', []), { state: 'fail', sha: '' });
});

test('통과: 열린 실패 이슈가 없거나 커밋을 비교하지 못하면 아무것도 쓰지 않는다', async () => {
  const none = fakeGitHub({ ...mergedInto, issues: [{ number: 44, title: '상관없는 이슈', body: '' }] });
  assert.equal((await runAlert(env({ ALERT_RESULT: 'success' }), none.fetcher)).action, 'none');
  assert.equal(none.writes().length, 0);
  const unknown = fakeGitHub({ ...mergedInto, issues: [failIssue(41, A), { number: 45, title: TITLE_PREFIX.main + '사람이 고친 제목', body: '' }] });
  const outcome = await runAlert(env({ ALERT_RESULT: 'success' }), unknown.fetcher);
  assert.equal(outcome.action, 'none');
  assert.deepEqual(outcome.skipped.map(s => s.issue).sort(), [41, 45]);
  assert.equal(unknown.writes().length, 0);
  assert.equal(issueSha({ title: TITLE_PREFIX.main + 'abc1234', body: '표시 없음' }, TITLE_PREFIX.main), 'abc1234', '표시가 없으면 제목의 7자리');
});

test('수동 연습은 [연습] 제목만 쓰고 실제 [당장] 이슈와 섞이지 않는다', async () => {
  assert.equal(alertTitle('rehearsal', B), '[연습] main 화면 시험 실패 — bbbbbbb');
  assert.throws(() => alertTitle('other', B));
  const fail = fakeGitHub({ ...mergedInto, issues: [failIssue(42, B, 'main')], jobs: [job('화면 바뀜 검사', 'failure'), job(AGGREGATE_JOB_NAME, 'failure')] });
  const opened = await runAlert(env({ ALERT_KIND: 'rehearsal' }), fail.fetcher);
  assert.equal(opened.action, 'opened', '실제 이슈가 같은 커밋으로 열려 있어도 연습은 따로 연다');
  assert.equal(fail.writes()[0].body.title, '[연습] main 화면 시험 실패 — bbbbbbb');
  assert.match(fail.writes()[0].body.body, /^\*\*알림 연습\(수동 실행\)이다\. main이 깨진 것이 아니다\.\*\*/);
  assert.match(fail.writes()[0].body.body, /- 화면 바뀜 검사 \(failure\)/);
  const pass = fakeGitHub({ ...mergedInto, issues: [failIssue(42, B, 'main'), failIssue(43, B, 'rehearsal')], compare: { [B + '...' + B]: 'identical' } });
  const commented = await runAlert(env({ ALERT_KIND: 'rehearsal', ALERT_RESULT: 'success' }), pass.fetcher);
  assert.deepEqual(commented.issues, [43], '연습 통과는 연습 이슈에만 적는다');
  const real = fakeGitHub({ ...mergedInto, issues: [failIssue(42, B, 'main'), failIssue(43, B, 'rehearsal')], compare: { [B + '...' + B]: 'identical' } });
  assert.deepEqual((await runAlert(env({ ALERT_RESULT: 'success' }), real.fetcher)).issues, [42], '실제 통과는 연습 이슈를 건드리지 않는다');
});

test('모음 잡이 성공·실패가 아니면(취소·건너뜀) API를 부르지 않는다', async () => {
  for (const result of ['cancelled', 'skipped', '']) {
    const hub = fakeGitHub();
    const outcome = await runAlert(env({ ALERT_RESULT: result }), hub.fetcher);
    assert.equal(outcome.action, 'none');
    assert.equal(hub.calls.length, 0);
    assert.match(summary(outcome), /^알림 없음/);
  }
});

test('실행 정보가 모자라면 멈추고, 실패 메시지와 글에는 토큰이 없다', async () => {
  const unexpected = async () => { throw new Error('API를 불러서는 안 된다'); };
  for (const broken of [{ ALERT_KIND: '' }, { ALERT_KIND: 'toString' }, { GITHUB_SHA: 'bbbbbbb' }, { GITHUB_REPOSITORY: 'no-slash' }, { GITHUB_RUN_ID: '' }, { GITHUB_TOKEN: '' }])
    await assert.rejects(runAlert(env(broken), unexpected), JSON.stringify(broken));
  const denied = fakeGitHub({ ...mergedInto, failing: [/^GET \/issues$/] });
  await assert.rejects(runAlert(env(), denied.fetcher), error => {
    assert.match(error.message, /GitHub API 실패 GET \/issues \(403\)/);
    assert.ok(!error.message.includes(TOKEN), '응답 본문을 메시지에 싣지 않는다');
    return true;
  });
  const hub = fakeGitHub({ ...mergedInto, jobs: [job('화면 시험 — 보드', 'failure')] });
  await runAlert(env(), hub.fetcher);
  assert.ok(hub.calls.every(c => c.auth === 'Bearer ' + TOKEN), '토큰은 인증 머리말로만 보낸다');
  assert.ok(!JSON.stringify(hub.writes().map(w => w.body)).includes(TOKEN));
});

test('이슈·댓글 글은 한글로만 쓴다(한자 없음)', () => {
  const failed = failedJobs([job('화면 시험 — 보드', 'failure')]);
  const texts = [
    failureText({ kind: 'main', sha: B, runUrl: 'https://x/runs/1', failed, since: { base: { sha: C, url: 'https://x/runs/0' }, entries: [{ sha: A, prs: [1892] }, { sha: B, prs: [] }], more: 3, skipped: [A] } }),
    failureText({ kind: 'main', sha: B, runUrl: 'https://x/runs/1', failed, since: { base: null, entries: [{ sha: B, prs: [1894] }], more: 0, skipped: [] } }),
    failureText({ kind: 'main', sha: B, runUrl: 'https://x/runs/1', failed, since: { base: { sha: B, url: '' }, entries: [], more: 0, skipped: [] } }),
    failureText({ kind: 'rehearsal', sha: B, runUrl: 'https://x/runs/1', failed: [], since: null, repeat: true }),
    passText({ kind: 'main', sha: B, runUrl: 'https://x/runs/1', here: [1894] }),
    passText({ kind: 'rehearsal', sha: B, runUrl: 'https://x/runs/1', here: [] }),
    ...Object.values(TITLE_PREFIX)
  ];
  for (const text of texts) assert.doesNotMatch(text, /\p{Script=Han}/u);
});

test('명령줄 실행: 알릴 일이 없으면 통신 없이 0으로 끝나고, 정보가 모자라면 1로 끝난다', () => {
  const entry = fileURLToPath(new URL('../tools/ci/main-alert.mjs', import.meta.url));
  const run = extra => spawnSync(process.execPath, [entry], {
    encoding: 'utf8', timeout: 20_000,
    env: { ...process.env, ...env({ GITHUB_API_URL: 'http://127.0.0.1:9', GITHUB_STEP_SUMMARY: '', ...extra }) }
  });
  const idle = run({ ALERT_RESULT: 'cancelled' });
  assert.equal(idle.status, 0, idle.stderr);
  assert.match(idle.stdout, /알림 없음/);
  const broken = run({ ALERT_KIND: '' });
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /main 실패 알림을 보내지 못했다/);
  assert.ok(!(idle.stdout + idle.stderr + broken.stdout + broken.stderr).includes(TOKEN));
});

test('알림 잡은 main push와 수동 연습에서만 돌고, 이슈 쓰기 권한은 그 잡에만 있다', () => {
  const alert = jobBody('main-alert');
  assert.match(alert, /\n    needs: \[preview\]\n/);
  assert.ok(alert.includes("    if: ${{ !cancelled() && ((github.event_name == 'push' && github.ref_name == 'main') || (github.event_name == 'workflow_dispatch' && (inputs.main_alert == 'run' || inputs.main_alert == 'fail'))) }}\n"),
    'PR·예약 실행과 알림을 고르지 않은 수동 실행에서는 돌지 않고, 손으로 취소한 실행도 알리지 않는다');
  assert.match(alert, /\n    permissions:\n      contents: read\n      actions: read\n      pull-requests: read\n      issues: write\n/);
  assert.equal((workflow.match(/^\s*[a-z-]+: write\s*$/gm) || []).length, 1, '쓰기 권한은 알림 잡의 issues 하나뿐이다');
  const top = workflow.slice(workflow.indexOf('\npermissions:\n'), workflow.indexOf('\njobs:\n'));
  assert.doesNotMatch(top, /write/, '워크플로 기본 권한은 읽기 그대로다');
  const secrets = [...new Set([...workflow.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map(m => m[1]))].sort();
  assert.deepEqual(secrets, ['GITHUB_TOKEN'], '새 비밀값을 요구하지 않는다');
  assert.ok(alert.includes('GITHUB_TOKEN: ${{ github.token }}'));
  assert.ok(alert.includes("ALERT_KIND: ${{ github.event_name == 'push' && 'main' || 'rehearsal' }}"));
  assert.ok(alert.includes('ALERT_RESULT: ${{ needs.preview.result }}'));
  assert.match(alert, /run: node tools\/ci\/main-alert\.mjs/);
  assert.match(alert, /sparse-checkout: tools\/ci/);
  const aggregateNeeds = jobBody('preview').match(/\n    needs: \[([^\]]+)\]/)[1];
  assert.ok(!aggregateNeeds.includes('main-alert'), '필수 검사(모음 잡)는 알림 잡을 기다리지 않는다');
});

test('일부러 실패하는 연습 단계는 수동 실행에서 fail을 골랐을 때만 돌고, 기본값은 알림 없음이다', () => {
  const changes = jobBody('screen-changes');
  assert.match(changes, /        if: \$\{\{ github\.event_name == 'workflow_dispatch' && inputs\.main_alert == 'fail' \}\}\n        run: \|\n[^\n]+\n          exit 1\n/);
  assert.equal((changes.match(/exit 1/g) || []).length, 1);
  const inputs = workflow.slice(workflow.indexOf('  workflow_dispatch:\n'), workflow.indexOf('\npermissions:\n'));
  assert.match(inputs, /      main_alert:\n(?:.*\n)*?        type: choice\n        default: none\n        options:\n          - none\n          - run\n          - fail\n/);
});

// ---- #1925: main 실행은 묶여서 돈다 — 마지막 통과 뒤 들어간 PR 목록과 따로 돌지 않은 커밋 ----
const D = 'd'.repeat(40), F = 'f'.repeat(40);
const failedBoard = [job('화면 시험 — 보드', 'failure')];
const bodyOf = async (setup, extraEnv = {}) => {
  const hub = fakeGitHub({ jobs: failedBoard, ...setup });
  const outcome = await runAlert(env(extraEnv), hub.fetcher);
  assert.equal(outcome.action, 'opened');
  return { body: hub.writes()[0].body.body, hub };
};
const rows = '- `aaaaaaa` — PR #1892\n- `bbbbbbb` — PR #1894 ← 이번 실행';
const recentFive = [commit(B, '다섯째 (#1894)'), commit(A, '넷째 (#1892)'), commit(C, '셋째 (#1890)'), commit(D, '둘째 (#1889)'), commit(F, '첫째 (#1888)')];
const fiveRows = ['마지막으로 통과한 main 실행을 찾지 못했다. 최근 커밋 5개:', '- `fffffff` — PR #1888', '- `ddddddd` — PR #1889',
  '- `ccccccc` — PR #1890', '- `aaaaaaa` — PR #1892', '- `bbbbbbb` — PR #1894 ← 이번 실행'].join('\n');

test('따로 돌아 실패한 커밋은 건너뛴 것으로 적지 않는다(기다리다 취소된 실행만 돌지 않은 것이다)', async () => {
  const { body } = await bodyOf({ ...sinceC, runs: [run(777, B, null), run(700, A, 'failure'), run(650, C, 'success')] });
  assert.ok(body.includes(rows), body);
  assert.ok(!body.includes('따로 돌지 않았다'), body);
  // 실행 기록이 아예 없는 커밋도 따로 돌지 않은 것이다.
  const { body: noRun } = await bodyOf({ ...sinceC, runs: [run(777, B, null), run(650, C, 'success')] });
  assert.ok(noRun.includes('이 가운데 1개(`aaaaaaa`)는 병합이 몰려 따로 돌지 않았다'), noRun);
});

test('마지막으로 통과한 실행을 찾지 못하면 최근 커밋 다섯 개를 적는다', async () => {
  const cases = {
    '실행 기록이 없음': { runs: [] },
    '통과한 실행이 없음': { runs: [run(777, B, null), run(700, A, 'failure'), run(690, C, 'cancelled')] },
    '통과한 실행이 이번 커밋의 앞이 아님': { runs: [run(650, D, 'success')], compare: { [D + '...' + B]: 'diverged' } },
    '이번 실행 자신만 통과로 보임': { runs: [{ ...run(777, B, 'success') }] }
  };
  for (const [label, setup] of Object.entries(cases)) {
    const { body, hub } = await bodyOf({ ...setup, recent: recentFive });
    assert.ok(body.includes(fiveRows), label + '\n' + body);
    assert.ok(!body.includes('따로 돌지 않았다'), label);
    const asked = hub.calls.find(c => c.path === '/commits');
    assert.match(asked.query, new RegExp('sha=' + B), label);
    assert.match(asked.query, /per_page=5/, label);
  }
});

test('통과한 실행이 이번 커밋의 앞이 아니면 건너뛰고 그 앞의 통과 실행을 기준으로 삼는다', async () => {
  const { body } = await bodyOf({ ...sinceC, runs: [run(777, B, null), run(660, D, 'success'), run(650, C, 'success')],
    compare: { ...sinceC.compare, [D + '...' + B]: 'behind' } });
  assert.ok(body.includes('마지막으로 통과한 main 실행(커밋 `ccccccc`'), body);
  assert.ok(body.includes(rows), body);
});

test('실행 목록을 읽지 못하면 최근 커밋으로 대신하고, 그것도 못 읽으면 못 읽었다고 적는다 — 이슈는 연다', async () => {
  const noRuns = await bodyOf({ recent: recentFive, failing: [/^GET \/actions\/workflows\//] });
  assert.ok(noRuns.body.includes(fiveRows), noRuns.body);
  const nothing = await bodyOf({ failing: [/^GET \/actions\/workflows\//, /^GET \/commits$/] });
  assert.match(nothing.body, /들어간 PR 목록을 읽지 못했다 — 실행 주소에서 확인한다\./);
  assert.match(nothing.body, /실패한 잡:\n- 화면 시험 — 보드 \(failure\)/);
});

test('같은 커밋이 앞서 통과했으면 새로 들어간 PR이 없다고 적고, 긴 목록은 최근 30개만 적는다', async () => {
  const same = await bodyOf({ runs: [run(777, B, null), run(650, B, 'success')], compare: { [B + '...' + B]: 'identical' } });
  assert.match(same.body, /마지막으로 통과한 main 실행\(커밋 .bbbbbbb., [^)]+\)과 같은 커밋이다\. 그 뒤로 새로 들어간 PR은 없다\./);
  const many = Array.from({ length: 40 }, (_, i) => commit((i + 10).toString(16).padStart(2, '0').repeat(20), '병합 ' + i + ' (#' + (2000 + i) + ')'));
  many[39] = commit(B, '마지막 (#2039)');
  const long = await bodyOf({ runs: [run(777, B, null), run(650, C, 'success')], compare: { [C + '...' + B]: { status: 'ahead', total_commits: 45, commits: many } } });
  assert.equal((long.body.match(/^- .+ — PR #20\d\d/gm) || []).length, 30, long.body);
  assert.ok(long.body.includes('PR #2039 ← 이번 실행'));
  assert.ok(!long.body.includes('PR #2009'), '앞쪽 커밋은 줄인다');
  assert.ok(long.body.includes('- (더 앞선 커밋 15개는 줄였다)'), long.body);
  assert.match(long.body, /이 가운데 29개\(/, '목록에 적은 커밋 가운데 따로 돌지 않은 것만 센다');
});

test('연습은 같은 가지의 수동 실행을 앞선 실행으로 보고, 같은 제목 댓글에도 목록을 적는다', async () => {
  const { body, hub } = await bodyOf({ ...sinceC }, { ALERT_KIND: 'rehearsal', GITHUB_REF_NAME: 'ai/some-branch' });
  const listed = hub.calls.find(c => /\/actions\/workflows\//.test(c.path));
  assert.match(listed.query, /branch=ai%2Fsome-branch/);
  assert.match(listed.query, /event=workflow_dispatch/);
  assert.ok(body.includes('마지막으로 통과한 수동 실행(연습)(커밋 `ccccccc`'), body);
  const repeat = fakeGitHub({ ...sinceC, jobs: failedBoard, issues: [failIssue(42, B)] });
  await runAlert(env(), repeat.fetcher);
  assert.ok(repeat.writes()[0].body.body.includes(rows), '다시 실패한 댓글에도 들어간 PR 목록을 적는다');
});

// ---- #1925: 묶어 돌려도 순서가 뒤바뀌지 않는다 ----
// GitHub 동시성 그룹(PR·main push는 cancel-in-progress)의 동작을 그대로 옮긴 것: 도는 실행 하나,
// 새 실행이 오면 도는 실행을 취소하고 새 실행이 바로 시작한다 — 가장 최근 main만 끝까지 돈다.
function batchModel(pushList, minutesOf) {
  const order = [], replaced = [];
  let running = null;
  const finish = end => {
    order.push({ sha: running.sha, start: running.start, end });
    running = null;
  };
  for (const push of [...pushList].sort((a, b) => a.at - b.at)) {
    if (running && running.start + minutesOf(running.sha) <= push.at) finish(running.start + minutesOf(running.sha));
    if (running) replaced.push(running.sha);
    running = { sha: push.sha, start: push.at };
  }
  if (running) finish(running.start + minutesOf(running.sha));
  return { order, replaced };
}
const E = '$' + '{{';
const GROUP_LINE = "  group: " + E + " github.event_name == 'push' && 'preview-check-main-push' || (github.event_name == 'workflow_dispatch' && (inputs.main_alert == 'run' || inputs.main_alert == 'fail') && 'preview-check-main-rehearsal') || format('preview-check-{0}', github.event.pull_request.number || github.run_id) }}";
const CANCEL_LINE = "  cancel-in-progress: " + E + " github.event_name == 'pull_request' || github.event_name == 'push' }}";
// 위 두 줄의 식을 그대로 옮긴 계산.
const groupOf = e => e.event_name === 'push' ? 'preview-check-main-push'
  : (e.event_name === 'workflow_dispatch' && ['run', 'fail'].includes(e.main_alert)) ? 'preview-check-main-rehearsal'
  : 'preview-check-' + (e.pr || e.run_id);
const cancelsRunning = e => e.event_name === 'pull_request' || e.event_name === 'push';

test('main push 실행은 전용 그룹 하나에서 한 번에 하나만 돌고, PR 실행의 그룹은 전과 같다', () => {
  assert.ok(workflow.includes('\nconcurrency:\n' + GROUP_LINE + '\n' + CANCEL_LINE + '\n'), '워크플로 동시성 그룹');
  assert.equal(groupOf({ event_name: 'push', run_id: 1 }), groupOf({ event_name: 'push', run_id: 2 }), 'main push는 실행이 달라도 같은 그룹이다');
  assert.equal(cancelsRunning({ event_name: 'push' }), true, '도는 main 실행도 새 push가 취소한다(가장 최근 main만 끝까지 돈다)');
  assert.equal(groupOf({ event_name: 'pull_request', pr: 7, run_id: 3 }), 'preview-check-7', 'PR 그룹 이름은 전과 같다');
  assert.equal(cancelsRunning({ event_name: 'pull_request' }), true, 'PR은 전처럼 앞 실행을 취소한다');
  assert.notEqual(groupOf({ event_name: 'schedule', run_id: 4 }), groupOf({ event_name: 'schedule', run_id: 5 }), '예약 실행은 서로 무관하다');
  assert.notEqual(groupOf({ event_name: 'workflow_dispatch', main_alert: 'none', run_id: 6 }), groupOf({ event_name: 'workflow_dispatch', main_alert: 'none', run_id: 7 }));
  const rehearsal = groupOf({ event_name: 'workflow_dispatch', main_alert: 'fail', run_id: 8 });
  assert.equal(rehearsal, groupOf({ event_name: 'workflow_dispatch', main_alert: 'run', run_id: 9 }), '연습 실행끼리도 같은 방식으로 묶인다');
  assert.notEqual(rehearsal, groupOf({ event_name: 'push', run_id: 1 }), '연습은 실제 main 실행과 섞이지 않는다');
});

test('묶어 돌려도 순서가 뒤바뀌지 않는다 — 겹쳐 돌지 않고, 커밋 순서대로 끝나며, 마지막 커밋은 반드시 돈다', () => {
  const pushList = [0, 3, 5, 9, 31, 33].map((at, i) => ({ sha: 'c' + (i + 1), at }));
  const steady = batchModel(pushList, () => 27);
  assert.deepEqual(steady.order.map(r => r.sha), ['c6']);
  assert.deepEqual(steady.replaced, ['c1', 'c2', 'c3', 'c4', 'c5'], '새 push가 앞 실행을 취소한다 — 가장 최근 main만 끝까지 돈다');
  // 앞 실행이 길고 뒤 실행이 짧아도 끝나는 순서는 커밋 순서다(병합마다 나란히 돌리면 뒤집힐 수 있던 경우).
  for (const model of [steady, batchModel(pushList, sha => sha === 'c1' ? 40 : 2), batchModel(pushList, sha => sha === 'c1' ? 1 : 30)]) {
    const shas = model.order.map(r => r.sha);
    assert.deepEqual(shas, [...shas].sort(), '도는 순서 = 커밋 순서');
    for (let i = 1; i < model.order.length; i++)
      assert.ok(model.order[i].start >= model.order[i - 1].end, '앞 실행이 끝난 뒤에 시작한다');
    assert.equal(shas.at(-1), 'c6', '마지막으로 들어온 커밋은 반드시 돈다');
    assert.equal(model.order.length + model.replaced.length, pushList.length, '모든 push는 돌거나 더 새 커밋에 묶인다');
  }
});

test('묶인 실행의 실패와 그 뒤 통과: 이슈는 돈 커밋으로 열리고, 다음에 돈 커밋의 통과가 그 이슈에 달린다', async () => {
  // c1 통과 → (c2·c3은 기다리다 바뀜) c4 실패 → (c5는 기다리다 바뀜) c6 통과
  const sha = n => String(n).repeat(40);
  const state = { issues: [], comments: {} };
  const hubFor = extra => {
    const hub = fakeGitHub({ issues: state.issues, comments: state.comments, jobs: failedBoard, ...extra });
    const inner = hub.fetcher;
    hub.fetcher = async (url, init = {}) => {
      const response = await inner(url, init);
      const path = new URL(url).pathname.slice('/repos/test/repo'.length);
      if (init.method === 'POST' && path === '/issues') {
        const body = JSON.parse(init.body);
        state.issues.push({ number: 500 + state.issues.length, title: body.title, body: body.body });
      } else if (init.method === 'POST') {
        (state.comments[path.split('/')[2]] ||= []).push({ body: JSON.parse(init.body).body });
      }
      return response;
    };
    return hub;
  };
  const range = [2, 3, 4].map(n => commit(sha(n), '병합 ' + n + ' (#' + (100 + n) + ')'));
  const failed = hubFor({
    runs: [run(4, sha(4), null), run(3, sha(3), 'cancelled'), run(2, sha(2), 'cancelled'), run(1, sha(1), 'success')],
    compare: { [sha(1) + '...' + sha(4)]: { status: 'ahead', total_commits: 3, commits: range } }
  });
  const opened = await runAlert(env({ GITHUB_SHA: sha(4), GITHUB_RUN_ID: '4' }), failed.fetcher);
  assert.equal(opened.title, '[당장] main 화면 시험 실패 — 4444444');
  assert.ok(state.issues[0].body.includes('- `2222222` — PR #102\n- `3333333` — PR #103\n- `4444444` — PR #104 ← 이번 실행'));
  assert.ok(state.issues[0].body.includes('이 가운데 2개(`2222222`, `3333333`)는 병합이 몰려 따로 돌지 않았다'));
  const passed = hubFor({ compare: { [sha(4) + '...' + sha(6)]: 'ahead' }, commits: { [sha(6)]: { commit: { message: '병합 6 (#106)' } } } });
  const outcome = await runAlert(env({ GITHUB_SHA: sha(6), GITHUB_RUN_ID: '6', ALERT_RESULT: 'success' }), passed.fetcher);
  assert.deepEqual(outcome.issues, [500]);
  assert.match(state.comments['500'][0].body, /^다시 통과 — 커밋 .6666666. \(PR #106\)/);
  assert.equal(state.issues.length, 1, '통과는 이슈를 새로 열지도 닫지도 않는다');
});

test('main push 실행은 화면 잡을 둘씩 짝지어 차례로 돈다 — 그룹마다 잡은 둘까지, PR은 지금처럼 전부 나란히', () => {
  const screenJobs = [...workflow.matchAll(/^  (screen-[a-z0-9-]+):\n/gm)].map(m => m[1]).filter(id => id !== 'screen-changes');
  assert.ok(screenJobs.length >= 15);
  const pairsOf = {};
  for (const id of screenJobs) {
    const head = jobBody(id).slice(0, jobBody(id).indexOf('\n    steps:'));
    const m = /\n    concurrency:\n      group: (.+)\n      cancel-in-progress: false\n/.exec(head + '\n');
    assert.ok(m, id + ' — 잡 단위 동시성 그룹이 있고 도는 잡을 취소하지 않는다');
    const expr = /^\$\{\{ format\('preview-check-\{0\}-\{1\}', github\.run_id, \(github\.event_name == 'push' \|\| \(github\.event_name == 'workflow_dispatch' && \(inputs\.main_alert == 'run' \|\| inputs\.main_alert == 'fail'\)\)\) && '(pair-\d+)' \|\| '([a-z0-9-]+)'\) \}\}$/.exec(m[1]);
    assert.ok(expr, id + ' — 그룹 식: ' + m[1]);
    assert.equal(expr[2], id, id + ' — PR·예약·보통 수동 실행에서는 잡마다 그룹이 달라 서로 기다리지 않는다');
    (pairsOf[expr[1]] ||= []).push(id);
  }
  for (const [pair, members] of Object.entries(pairsOf))
    assert.ok(members.length <= 2, pair + ' — 한 그룹에 잡이 셋이면 기다리던 잡이 취소된다: ' + members.join(', '));
  const sizes = Object.values(pairsOf).map(m => m.length);
  assert.ok(sizes.filter(n => n === 1).length <= 1, '짝이 없는 잡은 많아야 하나');
  assert.equal(Object.keys(pairsOf).length, Math.ceil(screenJobs.length / 2), '동시에 쓰는 실행기는 화면 잡 수의 절반');
});
