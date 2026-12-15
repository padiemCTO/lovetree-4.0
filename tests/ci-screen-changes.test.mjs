// 이슈 947 뒤 사줄: 화면 바뀜 판정(tools/ci/screen-changes.mjs)의 작은 시험.
// 시험만 바뀐 PR(#958 계열 — 화면 잡이 실행하지 않는 API·소스 시험)에서는 판정이 거짓이고,
// 화면 시험 파일을 건드린 PR에서는 참이어야 한다. 화면 시험 목록은 워크플로에서 자동으로 뽑는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { screenTestFiles, helperFiles, classify, requiresPreview } from '../tools/ci/screen-changes.mjs';
import { selectJobs as pickJobs, selectScreens as pickScreens, mapChanged as mapPicked, jobTestFiles as jobTests2025,
  dependentScreenTests, dependentJobs, screenTestDependencies, loadedFiles, SELECTABLE_JOBS as ALL_JOBS } from '../tools/ci/screen-changes.mjs';
import { checkScreenResults as aggregate } from '../tools/ci/screen-results.mjs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('배포 산출물 변경과 화면 시험 선택을 따로 판정한다', () => {
  for (const file of ['tests/ci-screen-changes.test.mjs', 'tests/v41-screen-audit.test.mjs', 'docs/HANDOFF.md',
    'AGENTS.md', '.github/workflows/preview-check.yml', 'tools/ci/screen-results.mjs', 'tools/postdeploy/preview-url.mjs']) {
    assert.equal(requiresPreview([file]), false, file);
  }
  for (const file of ['public/v41/index.html', 'src/views/orbit.js', 'functions/api.js', 'vite.config.js',
    'package-lock.json', 'unknown/new-source.mjs']) {
    assert.equal(requiresPreview(['tests/ci-screen-changes.test.mjs', file]), true, file);
  }
  assert.equal(requiresPreview([]), true, '판정할 경로가 없으면 배포 검사가 필요하다');
});

const tests = screenTestFiles();
const helpers = new Set(helperFiles(tests));
const screen = new Set(tests);

test('화면 시험 목록은 워크플로의 화면 잡 구간에서 뽑는다', () => {
  assert.ok(tests.includes('tests/v41-screen-audit-common.test.mjs'), '화면 공통 검사기가 목록에 있다');
  assert.ok(!tests.includes('tests/v41-share-api.test.mjs'), '화면 잡이 실행하지 않는 API 시험은 목록에 없다');
  assert.ok(helpers.has('tests/helpers/screen-audit.mjs'), '화면 시험 파일이 import하는 helpers도 목록에 있다');
});

test('#1611 unowned tests run all rather than silently skip', async () => {
  const { selectJobs, jobTestFiles } = await import('../tools/ci/screen-changes.mjs');
  // 화면 잡이 돌리는데 소유표에 없는 시험이 하나라도 있으면 전부 돌린다(조용히 빠지지 않는다) — 그대로다.
  const jobs = jobTestFiles();
  const unowned = 'tests/v41-share-api.test.mjs';
  const withUnowned = { ...jobs, 'screen-board': new Set([...jobs['screen-board'], unowned]) };
  assert.equal(selectJobs(['public/v41/views/board/board.js'], withUnowned), 'all', '소유 없는 시험이 든 잡이 있으면 전부');
  assert.equal(selectJobs([unowned], withUnowned), 'all', '화면 잡이 돌리는 소유 없는 시험이 바뀌어도 전부');
  assert.equal(selectJobs(['tests/unknown.test.mjs']), 'all', '있지도 않은(모르는) 시험 파일은 전부');
  // #2025: 아래 넷은 서버 시험이다 — 워크플로의 화면 잡 구간에 없고(Check 잡이 돌린다), 어느 화면 시험도 불러 쓰지 않는다.
  // 그래서 이 파일들만 바뀐 PR 은 화면 잡을 일으키지 않는다(전에는 '전부'였다). 모르는 파일이 섞이면 여전히 전부다.
  const serverTests = ['tests/shared-auth-pages.test.mjs','tests/v41-community.test.mjs','tests/v41-share-api.test.mjs','tests/v41-share-readonly.test.mjs'];
  for (const file of serverTests) {
    assert.ok(!screen.has(file), file + ': 화면 잡이 돌리지 않는다');
    assert.deepEqual(dependentScreenTests(file), [], file + ': 불러 쓰는 화면 시험이 없다');
  }
  assert.equal(selectJobs(serverTests), 'none');
  assert.equal(selectJobs([...serverTests, 'tests/unknown.test.mjs']), 'all');
  assert.equal(selectJobs([...serverTests, 'functions/index.js']), 'all');
});

test('화면 시험 파일·helpers를 건드린 PR은 판정 참 — 화면 잡이 돈다', () => {
  for (const f of ['tests/v41-screen-audit.test.mjs', 'tests/helpers/screen-audit.mjs', 'tests/v41-map-theme-flow.test.mjs']) {
    const r = classify([f], screen, helpers);
    assert.equal(r.changed, true, `${f}: ${JSON.stringify(r.reasons)}`);
  }
});

test('#1611 source and workflow changes are conservative, docs alone are not', () => {
  for(const f of ['public/v41/shell.css','src/views/orbit.js','.github/workflows/preview-check.yml','.github/workflows/ci.yml','src/server/community-service.js','src/new-thing.js']) assert.equal(classify([f],screen,helpers).changed,true,f);
  assert.equal(classify(['docs/HANDOFF.md'],screen,helpers).changed,false);
});

const exploreSettingsJobs = [
  // #2520: 북마크 마무리 시험은 둘러보기·설정 소유를 유지한 채 screen-home-detail로 옮겼다.
  'screen-home', 'screen-home-detail', 'screen-book', 'screen-shell-extra', 'screen-shell-extra-b', 'screen-reload', 'screen-moments', 'screen-map-a'
];
const shellJobs = [
  // 2026-12-12: 가운데 순간 추가 시험(shell 소유)이 screen-home에서 screen-home-detail로 옮겨 셸 선택도 그 잡으로 간다.
  // 같은 날 셸·설정·나머지 잡을 나눠(screen-shell-extra-b) 셸·설정 선택에도 그 잡이 함께 든다.
  'screen-board-b', 'screen-home-followup', 'screen-home-detail', 'screen-book', 'screen-shell',
  'screen-shell-extra', 'screen-shell-extra-b', 'screen-map-a', 'screen-book-screen'
];
const commonJobs = ['screen-common-a', 'screen-common-b', 'screen-common-c', 'screen-common-d'];

for (const [file, area, jobs] of [
  ['community-explore.css', 'explore/settings', exploreSettingsJobs],
  ['account-menu.css', 'shell', shellJobs],
  ['settings-screen.css', 'explore/settings', exploreSettingsJobs],
  ['share-screen.css', 'shell', shellJobs]
]) {
  test(`${file}만 바뀌면 해당 화면 잡과 공통 잡을 고른다`, () => {
    const paths = [`public/v41/${file}`];
    assert.equal(pickScreens(paths), area);
    assert.deepEqual(pickJobs(paths).split(','), [...jobs, ...commonJobs]);
    assert.equal(mapPicked(paths), false);
    assert.equal(pickJobs([...paths, 'public/v41/shell.css']), 'all');
  });
}

test('첫 화면 전용 스타일만 바뀌면 첫 화면 잡을 고른다(#2175)', () => {
  const paths = ['public/v41/home.css'];
  assert.equal(pickScreens(paths), 'home');
  assert.deepEqual(pickJobs(paths).split(','), [
    'screen-board-b', 'screen-home', 'screen-home-followup', 'screen-home-detail', 'screen-shell',
    'screen-common-a', 'screen-common-b', 'screen-common-c', 'screen-common-d'
  ]);
  assert.equal(pickJobs([...paths, 'public/v41/shell.css']), 'all');
});

test('legacy-4.0 보관 파일은 화면 잡을 일으키지 않는다', async () => {
  const { selectScreens, selectJobs } = await import('../tools/ci/screen-changes.mjs');
  for (const file of ['legacy-4.0/main.js', 'legacy-4.0/views/book.js', 'legacy-4.0/README.md']) {
    assert.equal(classify([file], screen, helpers).changed, false, file);
    assert.equal(selectScreens([file]), 'none', file);
    assert.equal(selectJobs([file]), 'none', file);
  }
  assert.equal(selectScreens(['legacy-4.0/main.js', 'public/v41/shell.css']), 'all');
});

test('#1069 화면 잡의 Playwright 버전은 잠금 파일에서 읽는다', () => {
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8');
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  const version = lock.packages['node_modules/playwright'].version;
  assert.ok(!/1\.49\.1/.test(workflow), '옛 하드코딩 버전이 남아 있지 않다');
  assert.ok(workflow.includes("hashFiles('package-lock.json')"), '캐시 키가 잠금 파일에서 유도된다');
  // #1923·#1925: 설치는 잠금 파일대로(npm ci) 한다 — 잠금 파일을 무시하고 저장소에 묻던 `npm i --no-save --no-package-lock`은 저장소 응답이 멈추면 잡 하나가 몇 분씩 늘었다.
  const installs = workflow.match(/^ +npm ci --prefer-offline --no-audit --no-fund --fetch-timeout=60000$/gm) || [];
  assert.ok(!/npm i --no-save --no-package-lock/.test(workflow), '잠금 파일을 무시하는 설치가 남아 있지 않다');
  // #1413: 셸 화면 잡을 둘로 나누고(3단계) 지도 대비 잡에서 서재·날짜 잡을 떼어 내(4단계) 보드 잡을 둘로 나눠(5단계)
  // Playwright 설치 구간은 16곳이다. #1925: 긴 잡 셋을 나눠 화면 잡이 셋 늘고(공통 C·D, 순간 보기),
  // 따로 설치하던 '첫 화면 휴대폰' 잡은 '첫 화면 후속'에 합쳐 없어졌다 — 화면 잡 17곳 + 배포 검사 1곳.
  // 2026-12-12: 보드·첫 화면 잡을 각각 나눠(screen-board-c·screen-home-detail) 화면 잡 19곳 + 배포 검사 1곳 + 겉모습 비교 1곳.
  // 2026-12-12: 셸·설정·나머지 잡도 나눠(screen-shell-extra-b) 화면 잡 20곳 + 배포 검사 1곳 + 겉모습 비교 1곳.
  // 밤 측정 쪽도 같은 규칙을 지킨다.
  assert.equal(installs.length, 22, `화면 잡 20곳·배포 검사·겉모습 비교가 모두 잠금 파일대로 설치한다(실측 ${installs.length})`);
  const nightly = readFileSync(new URL('../.github/workflows/nightly-screen-perf.yml', import.meta.url), 'utf8');
  // 밤 측정과 운영 배포 뒤 검사도 같은 설치를 쓴다(#1923) — 잠금 파일을 무시하는 설치가 남아 있지 않다.
  const production = readFileSync(new URL('../.github/workflows/production-postdeploy.yml', import.meta.url), 'utf8');
  for (const [name, text] of [['밤 측정', nightly], ['운영 배포 뒤 검사', production]]) {
    assert.ok(!/npm i --no-save --no-package-lock/.test(text), name + ': 잠금 파일을 무시하는 설치가 남아 있지 않다');
    assert.match(text, /^ +npm ci --prefer-offline --no-audit --no-fund --fetch-timeout=60000$/m, name + ': 잠금 파일대로 설치한다');
  }
  assert.ok(!/playwright@\d/.test(nightly) && nightly.includes("hashFiles('package-lock.json')"), '밤 측정도 하드코딩 버전 없이 잠금 파일을 쓴다');
  const actual = execFileSync(process.execPath, ['-p', "require('./package-lock.json').packages['node_modules/playwright'].version"], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim();
  assert.equal(actual, version, `실제로 읽힌 버전(${actual})이 잠금 파일(${version})과 같다`);
});

// #1070: 서버·함수·일반 도구만 바뀐 PR은 화면 잡 13개를 돌지 않는다. 화면 잡이 쓰는 도구는 여전히 화면.
test('#1611 shared server, API, build, tools, workflow and unknown paths run all', async () => {
  const { selectScreens,selectJobs } = await import('../tools/ci/screen-changes.mjs');
  for(const f of ['functions/index.js','src/server/community-service.js','tools/random-helper.mjs','tools/postdeploy/postdeploy.mjs','tools/visual-baseline/visual-baseline.mjs','tools/v41-modulepreload.mjs','public/v41/shell.css','package-lock.json','vite.config.js','.github/workflows/ci.yml','tests/unknown.test.mjs','server/does-not-exist.js']) {
    assert.equal(selectScreens([f]),'all',f); assert.equal(selectJobs([f]),'all',f);
  }
  // #2025: server/http.js 는 이 목록에서 뺐다. 서버 파일은 그 파일을 실제로 불러 쓰는 화면 시험이 든 잡만 고른다(+ 공통 잡).
  // 근거는 import 관계다 — tests/v41-book-long-note.test.mjs 가 server/http.js 의 처리기를 메모리 저장소 위에 올려 쓴다.
  assert.ok(dependentScreenTests('server/http.js').includes('tests/v41-book-long-note.test.mjs'));
  assert.equal(selectScreens(['server/http.js']), 'all', '공통 잡 안의 화면 검사기 범위는 좁히지 않는다(전과 같다)');
  const httpJobs = selectJobs(['server/http.js']).split(',');
  assert.ok(httpJobs.includes('screen-book-screen'), '불러 쓰는 시험이 든 잡은 돈다');
  assert.ok(!httpJobs.includes('screen-board') && !httpJobs.includes('screen-home'), '불러 쓰지 않는 잡은 돌지 않는다');
  assert.equal(selectJobs([]),'all');
  assert.equal(selectJobs(['docs/a.md','README.md']),'none');
});

test('#1611 map selection follows screen ownership and shared fallback', async () => {
  const { mapChanged } = await import('../tools/ci/screen-changes.mjs');
  for(const f of ['public/v41/views/network/network.js','tests/v41-map-contrast.test.mjs','tests/helpers/map-contrast.mjs','public/v41/identity.css','.github/workflows/preview-check.yml','public/v41/shell/auth.mjs','public/v41/sitemap.xml']) assert.equal(mapChanged([f]),true,f);
  assert.equal(mapChanged(['public/v41/views/board/board.js']),false);
  assert.equal(mapChanged(['docs/a.md']),false);
});

test('화면 잡 고르기: 보드만 바뀌면 보드 잡, 공용 파일이 섞이면 전부', async () => {
  const { selectJobs, jobTestFiles, screenTestFiles, helperFiles } = await import('../tools/ci/screen-changes.mjs');
  const tests = screenTestFiles();
  const screen = new Set(tests), helpers = new Set(helperFiles(tests)), jobs = jobTestFiles();
  // 2026-12-12: 핀보드·상세 시험은 screen-board-c 잡이 돌린다(보드 잡을 단계 시간으로 나눴다).
  assert.ok(jobs['screen-board-c'].has('tests/v41-board-pinboard-582.test.mjs'), '보드 셋째 잡의 시험 파일을 읽는다');
  assert.ok(!jobs['screen-board'].has('tests/v41-board-pinboard-582.test.mjs'), '핀보드 시험은 보드 잡에 남지 않는다');
  assert.ok(jobs['screen-board-c'].has('tests/v41-board-date-edit-608.test.mjs'), '보드 날짜 수정 시험도 보드 셋째 잡이 돌린다');
  assert.ok(jobs['screen-home-detail'].has('tests/v41-home-add-1349.test.mjs'), '가운데 순간 추가 시험은 첫 화면 자세히 잡이 돌린다');
  assert.ok(selectJobs(['public/v41/views/board/board.js', 'public/v41/views/track58-pinboard.html'], jobs, screen, helpers).split(',').includes('screen-board'));
  assert.equal(selectJobs(['tests/v41-board-pinboard-582.test.mjs', 'docs/a.md', 'server/x.js'], jobs, screen, helpers), 'all');
  assert.ok(selectJobs(['tests/v41-book-single-537.test.mjs'], jobs, screen, helpers).split(',').includes('screen-book'));
  assert.ok(selectJobs(['tests/v41-explore-moments-1025.test.mjs'], jobs, screen, helpers).split(',').includes('screen-reload'));
  assert.ok(selectJobs(['tests/v41-home-screen-952.test.mjs'], jobs, screen, helpers).split(',').includes('screen-home'));
  assert.ok(selectJobs(['tests/v41-account-settings.test.mjs'], jobs, screen, helpers).split(',').includes('screen-shell-extra'));
  assert.ok(selectJobs(['tests/v41-970-cleanup-fab.test.mjs'], jobs, screen, helpers).split(',').includes('screen-shell'));
  assert.equal(selectJobs(['public/v41/views/board/board.js', 'public/v41/shell.css'], jobs, screen, helpers), 'all');
  assert.equal(selectJobs(['tests/helpers/screen-audit.mjs'], jobs, screen, helpers), 'all');
  assert.ok(selectJobs(['src/views/orbit.js'], jobs, screen, helpers).split(',').includes('screen-home'));
  assert.equal(selectJobs(['.github/workflows/preview-check.yml'], jobs, screen, helpers), 'all');
  assert.equal(selectJobs(['tests/v41-screen-audit.test.mjs'], jobs, screen, helpers), 'all');
});

// #1413 4단계: 지도 대비 잡에 함께 있던 서재·날짜 시험은 새 잡(screen-shelf)으로, 둘러보기 칩·머리줄 시험은 공통 검사기 a로 옮겼다.
test('서재·날짜 잡 떼어 내기: 시험 위치·고르기·모음 잡', async () => {
  const { selectJobs, jobTestFiles, screenTestFiles, helperFiles, mapChanged } = await import('../tools/ci/screen-changes.mjs');
  const tests = screenTestFiles();
  const screen = new Set(tests), helpers = new Set(helperFiles(tests)), jobs = jobTestFiles();
  const shelf = 'tests/v41-970-shelf-date.test.mjs';
  assert.ok(jobs['screen-shelf'].has(shelf), '서재·날짜 시험은 새 잡이 돌린다');
  assert.ok(!jobs['screen-map-a'].has(shelf), '지도 대비 잡에는 서재·날짜 시험이 없다');
  assert.deepEqual([...jobs['screen-map-a']].sort(), ['tests/save-state-1985.test.mjs', 'tests/v41-community-chips-784.test.mjs', 'tests/v41-header-ia.test.mjs', 'tests/v41-map-contrast.test.mjs', 'tests/v41-map-fan-open.test.mjs'], '지도 대비 잡에는 지도 시험과 칩·머리줄 시험, 저장 상태 시험(#1985)만 있다');
  // #1413 5단계: 칩·머리줄 시험은 공통 검사기 a에서 지도 대비 잡으로 되돌렸다(지도 바뀜과 무관하게 돈다).
  for (const f of ['tests/v41-community-chips-784.test.mjs', 'tests/v41-header-ia.test.mjs']) {
    assert.ok(jobs['screen-map-a'].has(f), `${f}는 지도 대비 잡이 돌린다`);
    assert.equal(Object.entries(jobs).filter(([, files]) => files.has(f)).length, 1, `${f}는 한 잡에서만 돈다`);
  }
  assert.ok(helpers.has('tests/helpers/screen-audit.mjs') && screen.has(shelf), '새 잡의 시험과 helpers가 화면 판정에 들어간다');
  assert.ok(selectJobs([shelf], jobs, screen, helpers).split(',').includes('screen-shelf'));
  assert.equal(mapChanged([shelf]), false, '서재·날짜 시험만 바뀌면 지도 시험은 돌지 않는다');
  assert.ok(selectJobs(['public/v41/views/shelf/shelf-views.mjs'], jobs, screen, helpers).split(',').includes('screen-shelf'));
  assert.ok(selectJobs(['tests/v41-map-contrast.test.mjs'], jobs, screen, helpers).split(',').includes('screen-map-a'));
  assert.equal(mapChanged(['tests/v41-map-contrast.test.mjs']), true, '지도 시험만 바뀌면 지도 대비는 돈다');
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8');
  const needs = workflow.slice(workflow.indexOf('  preview:')).match(/needs: \[([^\]]+)\]/)[1].split(',').map((s) => s.trim());
  assert.ok(needs.includes('screen-shelf') && needs.includes('screen-map-a') && needs.includes('screen-common-a') && needs.includes('screen-common-b'), '새 잡·지도 대비·공통 검사기 a가 모음 잡 needs에 있다');
  assert.match(workflow, /\n    name: 화면 시험 — 서재·날짜\n/, '새 잡 이름');
  assert.match(workflow, /\n    name: 미리보기 postdeploy\(로그아웃\)\n/, '필수 검사 이름은 그대로다');
});

test('#1611 aggregate accepts only complete selected results', async () => {
  const { SELECTABLE_JOBS } = await import('../tools/ci/screen-changes.mjs');
  const { checkScreenResults } = await import('../tools/ci/screen-results.mjs');
  const build = (jobs, changed = 'true') => ({
    'screen-changes': {result:'success',outputs:{changed,jobs,preview_required:changed}},
    deploy:changed==='true'?{result:'success',outputs:{previewUrl:'https://candidate.lovetree-4-0.pages.dev',postdeploy:'success'}}:{result:'skipped'},
    ...Object.fromEntries(SELECTABLE_JOBS.map(j => [j,{result:jobs==='all'||jobs.split(',').includes(j)?'success':'skipped'}]))
  });
  for (const jobs of ['screen-board,screen-common-a,screen-common-b,screen-common-c,screen-common-d','screen-home,screen-home-followup,screen-common-a,screen-common-b,screen-common-c,screen-common-d','all']) {
    assert.equal(checkScreenResults(build(jobs)).ok,true);
    const picked=jobs==='all'?'screen-home-followup':jobs.split(',')[0];
    for (const result of ['failure','cancelled','skipped']) {
      const n=build(jobs); n[picked]={result}; assert.equal(checkScreenResults(n).ok,false);
    }
    const n=build(jobs); delete n[picked]; assert.equal(checkScreenResults(n).ok,false);
  }
  assert.equal(checkScreenResults(build('none','false')).ok,true);
  assert.equal(checkScreenResults(build('none')).ok,false);
  assert.equal(checkScreenResults(build('unknown')).ok,false);
  assert.equal(checkScreenResults(build('')).ok,false);
  const n=build('screen-board'); n['screen-book']={result:'failure'}; assert.equal(checkScreenResults(n).ok,false);
});

test('#1413 5단계: 옮긴 시험 위치·보드 둘째 잡 고르기·공통 검사기 나눔·겉모습 캡처 동시', async () => {
  const { selectJobs, jobTestFiles, screenTestFiles, helperFiles, JOB_TOKEN, tokenOf } = await import('../tools/ci/screen-changes.mjs');
  const { checkScreenResults } = await import('../tools/ci/screen-results.mjs');
  const tests = screenTestFiles();
  const screen = new Set(tests), helpers = new Set(helperFiles(tests)), jobs = jobTestFiles();
  const moved = {
    'screen-board-b': ['tests/v41-tree-layout-777.test.mjs',
      'tests/v41-932-937-board-legend.test.mjs', 'tests/v41-bottom-links-850.test.mjs', 'tests/v41-orbit-535-float-overlap.test.mjs'],
    'screen-reload': ['tests/v41-explore-moments-1025.test.mjs', 'tests/v41-explore-sort-search-1363.test.mjs'],
    'screen-book-screen': ['tests/v41-book-long-note.test.mjs'],
    'screen-common-b': ['tests/v41-local-date-547.test.mjs', 'tests/v41-a11y-views.test.mjs'],
    // #1925: 가장 긴 세 잡을 9분 아래로 나누며 옮긴 시험(명령·환경값·시간 상한은 그대로 — tests/ci-screen-common.test.mjs).
    'screen-moments': ['tests/v41-1286-moments.test.mjs'],
    'screen-common-c': ['tests/v41-a11y-514-remaining.test.mjs', 'tests/v41-frame-blank-996.test.mjs'],
    'screen-common-d': ['tests/v41-share-guest-635.test.mjs'],
  };
  for (const [job, files] of Object.entries(moved)) for (const f of files) {
    const owners = Object.entries(jobs).filter(([, set]) => set.has(f)).map(([name]) => name);
    assert.deepEqual(owners, [job], `${f}는 ${job} 한 잡에서만 돈다(실제 ${owners.join(',')})`);
  }
  // 보드 둘째 잡은 보드 잡과 같은 고르기 이름을 쓴다 — 보드만 바뀐 PR에서도, 옮긴 시험만 바뀐 PR에서도 두 잡이 함께 돈다.
  assert.equal(tokenOf('screen-board-b'), 'screen-board-b');
  assert.equal(tokenOf('screen-board'), 'screen-board');
  assert.ok(selectJobs(['public/v41/views/board/board.js'], jobs, screen, helpers).split(',').includes('screen-board'));
  assert.ok(selectJobs(['tests/v41-orbit-535-float-overlap.test.mjs'], jobs, screen, helpers).split(',').includes('screen-board-b'));
  assert.equal(selectJobs(['tests/v41-share-guest-635.test.mjs'], jobs, screen, helpers), 'all');
  // #1925: 2분짜리 '첫 화면 휴대폰' 잡은 '첫 화면 후속' 잡에 합쳤다.
  assert.ok(selectJobs(['tests/v41-1284-home.test.mjs'], jobs, screen, helpers).split(',').includes('screen-home-followup'));
  assert.deepEqual(Object.entries(jobs).filter(([, set]) => set.has('tests/v41-1284-home.test.mjs')).map(([name]) => name), ['screen-home-followup']);
  const workflow = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url), 'utf8');
  const jobBody = (key) => { const s = workflow.indexOf(`\n  ${key}:\n`); const rest = workflow.slice(s + 1); const m = rest.slice(3).search(/\n  [a-z0-9-]+:\n/); return m < 0 ? rest : rest.slice(0, m + 3); };
  const header = (body) => body.slice(0, body.indexOf('\n    steps:'));
  const board = jobBody('screen-board'), boardB = jobBody('screen-board-b');
  assert.match(header(board).match(/runs-on: .*/)[0], /runs-on: ubuntu-latest/, '보드 잡은 GitHub 실행기를 쓴다');
  assert.match(header(boardB).match(/runs-on: .*/)[0], /runs-on: ubuntu-latest/, '보드 둘째 잡도 GitHub 실행기를 쓴다');
  assert.ok(header(boardB).includes("',screen-board-b,'"));
  for (const [job, token] of Object.entries(JOB_TOKEN)) {
    assert.ok(header(jobBody(job)).includes(`',${token},'`), `${job}의 if는 고르기 이름 ${token}을 본다`);
  }
  const needs = workflow.slice(workflow.indexOf('  preview:')).match(/needs: \[([^\]]+)\]/)[1].split(',').map((s) => s.trim());
  assert.ok(needs.includes('screen-board-b'), '보드 둘째 잡이 모음 잡 needs에 있다');
  assert.ok(!needs.includes('visual'), '겉모습 비교(알림용)는 필수 검사가 기다리지 않는다');
  // 모음 잡: 보드 둘째 잡도 실패·취소는 실패, 고른 이름에서 건너뛰면 실패, 고르지 않았을 때만 건너뜀 통과.
  const gate = (j) => ({ result: 'success', outputs: { changed: 'true', jobs: j, preview_required: 'true' } });
  const complete = (j, override) => ({'screen-changes':gate(j),deploy:{result:'success',outputs:{previewUrl:'https://candidate.lovetree-4-0.pages.dev',postdeploy:'success'}},...Object.fromEntries(Object.keys(jobs).map(k=>[k,{result:j==='all'||j.split(',').includes(k)?'success':'skipped'}])),...override});
  assert.equal(checkScreenResults(complete('all', {'screen-board-b':{result:'failure'}})).ok, false);
  assert.equal(checkScreenResults(complete('screen-board,screen-board-b,screen-common-a,screen-common-b,screen-common-c,screen-common-d', {'screen-board-b':{result:'skipped'}})).ok, false, '보드를 골랐는데 보드 둘째가 건너뛰면 실패');
  assert.equal(checkScreenResults(complete('screen-home,screen-common-a,screen-common-b,screen-common-c,screen-common-d', {'screen-board-b':{result:'skipped'}})).ok, true, '보드를 고르지 않았으면 건너뜀 통과');
  // 공통 검사기: a는 공통 A, b는 공통 D(#1925), c는 공통 B에서 돌되 원래 명령·조합은 유지한다.
  const audit = {};
  for (const s of ['a', 'b', 'c']) {
    const owner = { a: 'screen-common-a', b: 'screen-common-d', c: 'screen-common-b' }[s];
    const runs = (jobBody(owner).match(/LT_SCREEN_AUDIT_SHARD=\w .*tests\/v41-screen-audit-common\.test\.mjs/g) || [])
      .filter(line => line.startsWith('LT_SCREEN_AUDIT_SHARD=' + s + ' '));
    assert.equal(runs.length, 1, `공통 검사기 ${s}는 검사 파일을 한 번 돈다`);
    assert.ok(runs[0].startsWith(`LT_SCREEN_AUDIT_SHARD=${s} `), `공통 검사기 ${s}는 자기 조합을 고른다`);
    audit[s] = runs[0];
  }
  // #1961: 파일을 주제별로 나눠 a는 거르지 않고, b는 #657 두 시험만, c는 #657 두 시험만 돈다(후속은 탭 파일로 옮겼다).
  assert.equal((audit.a.match(/--test-(name|skip)-pattern='[^']*'/g) || []).join(' '), '', 'a는 거르지 않고 파일 묶음을 돈다');
  assert.equal((audit.b.match(/--test-(name|skip)-pattern='[^']*'/g) || []).join(' '), "--test-name-pattern='^#657 화면 공통 검사기'", 'b는 #657 두 시험만 돈다');
  assert.equal((audit.c.match(/--test-(name|skip)-pattern='[^']*'/g) || []).join(' '), "--test-name-pattern='^#657 화면 공통 검사기' --test-name-pattern='^#657 후속'", 'c는 #657 두 시험과 #657 후속을 돈다');
  const auditSrc = readFileSync(new URL('./v41-screen-audit-common.test.mjs', import.meta.url), 'utf8');
  const auditNames = [...auditSrc.matchAll(/^test\('([^']+)'/gm)].map((m) => m[1]);
  const shardTests = auditNames.filter((n) => /^#657 화면 공통 검사기/.test(n));
  assert.equal(shardTests.length, 2, '#657 거르기에 걸리는 시험은 조합을 나눠 도는 두 시험뿐이다');
  const followTests = [...readFileSync(new URL('./v41-screen-audit-tabs.test.mjs', import.meta.url), 'utf8').matchAll(/^test\('([^']+)'/gm)].map((m) => m[1]).filter((n) => /^#657 후속/.test(n));
  assert.ok(followTests.length >= 1 && followTests.every((n) => !/^#657 화면 공통 검사기/.test(n)), 'c로 넘긴 #657 후속 시험이 있고 두 거르기는 겹치지 않는다');
  assert.ok(auditSrc.includes('process.env.LT_SCREEN_AUDIT_SHARD'), '두 시험은 shard 환경값으로 조합을 고른다');
  // 겉모습 비교(알림용)는 before·after 캡처를 한 단계에서 동시에 찍은 뒤 둘 다 기다린다.
  const visual = jobBody('visual');
  assert.match(visual, /shoot before "\$BEFORE_BASE" visual-before & p1=\$!\n\s+shoot after "\$AFTER_BASE" visual-after & p2=\$!\n\s+wait \$p1; wait \$p2/, 'before·after를 동시에 찍고 둘 다 기다린다');
  assert.match(visual, /timeout -k 15 420 node tools\/visual-baseline\/visual-baseline\.mjs capture/, '캡처 명령 상한 7분은 그대로다');
  // 동시 캡처로 before가 5분 상한 안에 한 장 덜 찍던 것(19 → 18장)을 되돌린다: 이 단계에 한해 장 수 상한을 늘린다.
  // 도구 기본값(5분)보다 짧아지지 않고, 상한 + 마지막 한 장(SHOT_BUDGET_MS) + 준비 30초가 명령 상한 420초 안에 든다.
  const tool = readFileSync(new URL('../tools/visual-baseline/visual-baseline.mjs', import.meta.url), 'utf8');
  const toolDefault = Number(tool.match(/process\.env\.LT_VISUAL_BUDGET_MS \|\| (\d+)/)[1]);
  const shotBudget = Number(tool.match(/const SHOT_BUDGET_MS = (\d+);/)[1]);
  const budget = Number((visual.match(/\n          LT_VISUAL_BUDGET_MS: '(\d+)'\n/) || [])[1]);
  assert.ok(budget > toolDefault, `동시 캡처 단계의 장 수 상한(${budget})이 도구 기본값(${toolDefault})보다 길다`);
  assert.ok(budget + shotBudget + 30000 <= 420000, `장 수 상한 ${budget} + 한 장 ${shotBudget} + 준비 30초가 명령 상한 420초 안에 든다`);
  assert.ok(!/capture-(before|after)/.test(visual), '옛 단계 출력 이름이 남지 않는다');
  assert.match(visual, /steps\.capture\.outputs\.before_status[\s\S]*steps\.capture\.outputs\.after_status/, '요약 표가 두 캡처의 종료 코드를 읽는다');
});


test('#1611 schedule, visual selection and every original screen command are preserved', async () => {
  const { visualScenes, selectScreens, SELECTABLE_JOBS } = await import('../tools/ci/screen-changes.mjs');
  const { screenCommandContract } = await import('../tools/ci/screen-commands.mjs');
  const baseline = JSON.parse(readFileSync(new URL('../tools/ci/screen-commands.baseline.json',import.meta.url),'utf8'));
  const after = readFileSync(new URL('../.github/workflows/preview-check.yml', import.meta.url),'utf8');
  assert.equal(baseline.sourceRevision,'eecea158ec4628f96c3b906d5e77fd331340bd59','기준은 승인된 9896d3a1 워크플로');
  assert.doesNotMatch(after, /\n  schedule:\n/, '예약 실행은 없다');
  assert.doesNotMatch(after, /\n  push:\n/, 'push 실행은 없다');
  assert.match(after, /workflow_dispatch:/);
  assert.match(after, /--scenes "\$SCENES"/);
  assert.match(after, /screens: \$\{\{ steps\.diff\.outputs\.screens \}\}/);
  assert.equal(visualScenes('home'), 'home');
  assert.equal(visualScenes('map'), 'network');
  assert.equal(visualScenes('none'), '');
  assert.equal(visualScenes('shell'), 'home,shelf,book,board,network,account');
  assert.equal(selectScreens(['docs/notes.md']), 'none');
  assert.deepEqual(Object.keys(baseline.jobs).sort(),[...SELECTABLE_JOBS].sort(),'화면 잡 19개의 누락·추가를 막는다');
  const current = screenCommandContract(after,SELECTABLE_JOBS);
  for (const job of SELECTABLE_JOBS)
    assert.deepEqual(current[job],baseline.jobs[job],job+': 재배치 후 시험 파일·명령·timeout·retry 보존');
  assert.doesNotMatch(after,/npm-runner|self-hosted|runner_picker/,'자체 실행기 준비와 고르기 잡이 없다');
});

test('#1616 dedicated home source picks five owner jobs, A/B/C and only home visuals', async () => {
  const { selectScreens, selectJobs, visualScenes, jobTestFiles } =
    await import('../tools/ci/screen-changes.mjs');
  const { TEST_OWNERS } = await import('../tools/ci/screen-owners.mjs');
  const homeJobs = [
    'screen-board-b','screen-home','screen-home-followup','screen-shell',
    'screen-common-a','screen-common-b'
  ];
  for (const source of [
    'src/views/orbit.js','src/views/orbit-canvas.js','src/views/orbit-source.css',
    'src/views/orbit-samples.json'
  ]) {
    assert.equal(selectScreens([source]), 'home', source);
    assert.ok(homeJobs.every(job => selectJobs([source]).split(',').includes(job)), source);
    assert.equal(visualScenes(selectScreens([source])),'home',source);
  }
  assert.deepEqual(TEST_OWNERS['tests/v41-home-card-1077.test.mjs'],['home','shell']);
  assert.deepEqual(TEST_OWNERS['tests/v41-orbit-535-float-overlap.test.mjs'],['home']);
  assert.ok(TEST_OWNERS['tests/v41-logo-home.test.mjs'].includes('shell'));
  const jobTests=jobTestFiles();
  assert.ok(jobTests['screen-shell'].has('tests/v41-home-card-1077.test.mjs'));
  assert.ok(jobTests['screen-board-b'].has('tests/v41-orbit-535-float-overlap.test.mjs'));
  assert.ok(jobTests['screen-shell-extra-b'].has('tests/v41-logo-home.test.mjs'));
  assert.ok(!selectJobs(['src/views/orbit.js']).split(',').includes('screen-shell-extra'), '공통 시험만으로 셸 나머지 잡을 고르지 않는다');
});

test('#1616 dedicated board/book/shelf/map, shared shell, and shell ownership contracts', async () => {
  const { selectScreens, selectJobs, visualScenes } =
    await import('../tools/ci/screen-changes.mjs');
  const { TEST_OWNERS } = await import('../tools/ci/screen-owners.mjs');
  const cases = [
    {file:'public/v41/views/board/board.js',screen:'board',visual:'board',
      jobs:['screen-board','screen-board-b','screen-home-followup','screen-shell-extra','screen-common-a','screen-common-b','screen-book-screen']},
    {file:'public/v41/views/book/book.js',screen:'book',visual:'book',
      jobs:['screen-home-followup','screen-book','screen-common-a','screen-common-b','screen-reload','screen-map-b','screen-book-screen']},
    {file:'public/v41/views/shelf/shelf.js',screen:'shelf',visual:'shelf',
      jobs:['screen-shell-extra','screen-common-a','screen-common-b','screen-shelf']},
    {file:'public/v41/views/network/network.js',screen:'map',visual:'network',
      jobs:['screen-board','screen-common-a','screen-common-b','screen-map-a','screen-map-b']}
  ];
  for (const {file,screen,visual,jobs} of cases) {
    assert.equal(selectScreens([file]),screen,file);
    assert.ok(jobs.every(job=>selectJobs([file]).split(',').includes(job)),file);
    assert.equal(visualScenes(selectScreens([file])),visual,file);
    const nonAudit=jobs.filter(x=>!x.startsWith('screen-common-'));
    assert.ok(nonAudit.length >= 2, file+' non-audit group');
  }
  assert.equal(selectScreens(['public/v41/shell.css']),'all');
  assert.equal(selectJobs(['public/v41/shell.css']),'all');
  assert.equal(selectScreens(['public/v41/shell/header.mjs']),'all');
  assert.equal(selectJobs(['public/v41/shell/header.mjs']), 'all');
  assert.equal(selectJobs(['public/v41/shell/header.mjs']).split(',').length, 1);
  for (const [name,owners] of Object.entries(TEST_OWNERS)) {
    assert.ok(owners.length>0,name);
    assert.ok(owners.every(x=>['home','board','book','shelf','map','shell','explore/settings','common'].includes(x)),name);
  }
});

test('#1616 shared modules imported by multiple screen areas always select all', async () => {
  const { selectScreens, selectJobs } = await import('../tools/ci/screen-changes.mjs');
  const { readdirSync } = await import('node:fs');
  const { relative, resolve } = await import('node:path');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const seen = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes:true })) {
      const full = resolve(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (/\.(?:js|mjs)$/.test(entry.name)) seen.push(full);
    }
  };
  visit(resolve(root, 'public/v41'));
  const shared = [
    'public/v41/book-usability.mjs',
    'public/v41/home-route.js',
    'public/v41/home-title-state.mjs'
  ];
  for (const file of shared) {
    const filename = file.split('/').at(-1);
    const importers = seen.filter(p => p !== resolve(root,file) &&
      readFileSync(p,'utf8').includes(filename));
    if (file.endsWith('book-usability.mjs')) assert.ok(importers.length >= 2, file + ': real consumers missing');
    assert.equal(selectScreens([file]),'all',file);
    assert.equal(selectJobs([file]),'all',file);
  }
});

test('#1616 all explicit page openings in screen tests belong to their owner screens', async () => {
  const { TEST_OWNERS } = await import('../tools/ci/screen-owners.mjs');
  const { jobTestFiles } = await import('../tools/ci/screen-changes.mjs');
  const paths = {
    'track58-pinboard.html':'board','track59-sketchbook.html':'book',
    'track32-bookshelf.html':'shelf','track56-network.html':'map'
  };
  const tested = new Set(Object.values(jobTestFiles()).flatMap(files=>[...files]));
  for (const file of tested) {
    if (!file.endsWith('.test.mjs')) continue;
    const body = readFileSync(new URL('../'+file,import.meta.url),'utf8');
    const required = new Set();
    for (const [route, owner] of Object.entries(paths))
      if (body.includes(route)) required.add(owner);
    for (const owner of required) {
      assert.ok(TEST_OWNERS[file]?.includes(owner) || TEST_OWNERS[file]?.includes('common'),
        file+' opens '+owner+' without ownership');
    }
  }
  assert.deepEqual(TEST_OWNERS['tests/v41-tree-line-view-row.test.mjs'],
    ['book','board','shelf','map','shell']);
});

test('#1616 command preservation detects a deliberate mutation', async () => {
  const { screenCommandContract } = await import('../tools/ci/screen-commands.mjs');
  const baseline = JSON.parse(readFileSync(new URL('../tools/ci/screen-commands.baseline.json',import.meta.url),'utf8'));
  const after = readFileSync(new URL('../.github/workflows/preview-check.yml',import.meta.url),'utf8');
  const job = 'screen-book';
  const commands = text => screenCommandContract(text,[job])[job];
  assert.deepEqual(commands(after),baseline.jobs[job],'정상 화면 시험 명령은 고정 기준과 일치');
  const mutated = after.replace(/(  screen-book:[\s\S]*?node --test)(?=[^\n]*tests\/v41-book-)/,(_,prefix)=>prefix+' --test-concurrency=999');
  assert.notEqual(mutated,after,'실제 시험 명령 한 줄을 바꾼다');
  assert.notDeepEqual(commands(mutated),baseline.jobs[job],'고정 기준 파일로 변경을 검출한다');
});

test('#1616 cross-screen imports cannot narrow root modules to one screen', async () => {
  const { selectScreens } = await import('../tools/ci/screen-changes.mjs');
  const { readdirSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const base = new URL('../public/v41/',import.meta.url);
  const modules = readdirSync(base).filter(name => /\.(?:mjs|js)$/.test(name));
  const consumers = [];
  const walk = url => {
    for (const item of readdirSync(url,{withFileTypes:true})) {
      const next = new URL(item.name+(item.isDirectory()?'/':''),url);
      if(item.isDirectory())walk(next);
      else if(/\.(?:mjs|js)$/.test(item.name))consumers.push({path:next.pathname,text:readFileSync(next,'utf8')});
    }
  };
  walk(new URL('views/',base));
  for(const module of modules) {
    const usedBy = new Set(consumers.filter(c=>c.text.includes(module)).map(c=>{
      const match = c.path.match(/\/views\/([^/]+)\//);
      return match?.[1];
    }).filter(Boolean));
    if(usedBy.size>=2) assert.equal(selectScreens(['public/v41/'+module]),'all',module);
  }
});

test('#1642 tree source routes to jobs containing #1525 tests, shared files run all', async () => {
  const { selectScreens, selectJobs, jobTestFiles, SELECTABLE_JOBS } =
    await import('../tools/ci/screen-changes.mjs');
  const { SHARED_SCREEN_SOURCES } = await import('../tools/ci/screen-owners.mjs');
  const sources = [
    'public/v41/views/tree/tree.js',
    'public/v41/views/track61-tree.html'
  ];
  const treeTestJob = Object.entries(jobTestFiles())
    .filter(([, files]) => files.has('tests/v41-tree-layout-777.test.mjs'))
    .map(([job]) => job);
  assert.ok(treeTestJob.length > 0, '#1525 tree history test must belong to a screen job');
  for (const file of sources) {
    const picked = selectJobs([file]);
    const jobs = picked === 'all' ? SELECTABLE_JOBS : picked.split(',');
    assert.ok(jobs.length > 0 && jobs.every(x => SELECTABLE_JOBS.includes(x)),file);
    assert.ok(treeTestJob.some(x => jobs.includes(x)),file+' must run #1525');
    assert.ok(selectScreens([file]).includes('shell'),file);
  }
  for (const file of [
    'public/v41/shell/location.mjs',
    'public/v41/shell/messages.mjs',
    'public/v41/frame-messages.js',
    'public/v41/shell.css'
  ]) {
    assert.ok(SHARED_SCREEN_SOURCES.some(pattern => pattern.test(file)),file);
    assert.equal(selectScreens([file]),'all',file);
    assert.equal(selectJobs([file]),'all',file);
  }
  const changed=[
    'public/v41/views/tree/tree.js','public/v41/shell/location.mjs',
    'public/v41/shell/messages.mjs','public/v41/frame-messages.js'
  ];
  assert.equal(selectJobs(changed),'all','PR #1642 changes must never be silently skipped');
  assert.equal(selectJobs(['public/v41/views/not-owned/new-widget.js']),'all');
});

test('#1642 every tracked public/v41 source selects one or more screen jobs', async () => {
  const { selectJobs, SELECTABLE_JOBS } = await import('../tools/ci/screen-changes.mjs');
  const tracked = execFileSync('git',['ls-files','-z','--','public/v41/'],{
    cwd:new URL('../',import.meta.url),encoding:'utf8'
  }).split('\0').filter(Boolean);
  assert.ok(tracked.length > 0,'tracked public/v41 sources should be present');
  for (const file of tracked) {
    const selection = selectJobs([file]);
    const jobs = selection === 'all' ? SELECTABLE_JOBS : selection.split(',');
    assert.notEqual(selection,'none',file+' must not be silently skipped');
    assert.ok(jobs.length > 0 && jobs.every(x => SELECTABLE_JOBS.includes(x)),
      file+': selected an unknown or empty job');
  }
});

// ---- #2025: 고르기를 좁힘 — 문서·서버·시험 쪽만 바꾼 PR 은 필요한 잡만 ----
const COMMON_JOBS = ALL_JOBS.filter(job => job.startsWith('screen-common-'));
const picked = files => { const s = pickJobs(files); return s === 'all' ? 'all' : s === 'none' ? 'none' : s.split(','); };

test('#1924 56·59번: 창 내용만 바뀌면 맡은 화면과 공통 잡을 고른다', () => {
  const cases = [
    ['community', 'explore/settings', 'tests/v41-1286-moments.test.mjs'],
    ['record-lists', 'board,explore/settings', 'tests/v41-account-settings.test.mjs'],
    ['cleanup', 'board,shell', 'tests/v41-1440-cleanup-cards.test.mjs'],
    ['tags', 'shell', 'tests/v41-tree-tag-small-862.test.mjs'],
    ['video-dup', 'shell', 'tests/v41-tree-tag-small-862.test.mjs']
  ];
  for (const [name, screens, owner] of cases) {
    const template = 'public/v41/panel-templates/' + name + '.mjs';
    const jobs = pickJobs([owner]);
    assert.notEqual(jobs, 'all', owner);
    assert.notEqual(jobs, 'none', owner);
    assert.equal(pickJobs([template]), jobs, template);
    assert.equal(pickScreens([template]), screens, template);
  }
  assert.equal(pickJobs(['public/v41/index.html']), 'all');
});

test('#2025 경우별 표: 바뀐 파일 묶음 → 골라지는 화면 잡', () => {
  // 기대값: 'all' 전부 · 'none' 0개 · { has, lacks } 는 일부(공통 잡 넷은 늘 함께).
  const cases = [
    // 문서만: 화면 잡 0개.
    ['문서만 — AGENTS.md', ['AGENTS.md'], 'none'],
    ['문서만 — docs 와 README', ['README.md', 'docs/HANDOFF.md', 'docs/PRODUCT.md'], 'none'],
    ['문서만 — 다른 폴더의 md', ['deploy/host-com2/lovetree-api/AUTODEPLOY.md', 'tools/postdeploy/README.md'], 'none'],
    // 예외: 화면 시험이 실제로 읽는 문서(tests/v41-auth-skin.test.mjs 가 docs/design/auth-skin 의 시안을 연다).
    ['문서 예외 — 화면 시험이 읽는 시안', ['docs/design/auth-skin/login-night.html'], { has: ['screen-shell'], lacks: ['screen-board', 'screen-home', 'screen-map-a'] }],
    ['문서 예외 — 그 폴더의 README', ['docs/design/auth-skin/README.md'], { has: ['screen-shell'], lacks: ['screen-board'] }],
    ['문서 아님 — 앱 소스 폴더 안의 md', ['public/fonts/README.md'], 'all'],
    // 서버만: 그 파일을 실제로 불러 쓰는 화면 시험이 든 잡만.
    ['서버만 — 화면 시험이 안 쓰는 파일', ['server/index.js', 'server/db/schema.sql', 'server/db/migrations/viewer-hides-261203.sql'], 'none'],
    ['서버만 — 화면 시험이 불러 쓰는 처리기', ['server/http.js'], { has: ['screen-book-screen', 'screen-reload', 'screen-shell'], lacks: ['screen-board', 'screen-home'] }],
    ['서버만 — 커뮤니티 서비스', ['server/community-service.js'], { has: ['screen-shell-extra-b', 'screen-map-a', 'screen-reload'], lacks: ['screen-board', 'screen-book', 'screen-shell-extra'] }],
    ['서버만 — 저장 서비스', ['server/workspace-service.js'], { has: ['screen-shell-extra', 'screen-shell-extra-b', 'screen-map-a', 'screen-shelf', 'screen-book-screen', 'screen-reload'], lacks: ['screen-board', 'screen-home'] }],
    ['서버 + 서버 시험', ['server/index.js', 'tests/account-deletion.test.mjs', 'tests/migrations-postgres.test.mjs'], 'none'],
    // 화면 잡이 돌리지 않는 시험(Check 잡이 돌린다).
    ['단위 시험만', ['tests/workspace-delta-client.test.mjs', 'tests/ci-screen-changes.test.mjs'], 'none'],
    // 시험 도우미만: 그 도우미를 불러 쓰는 시험이 든 잡만.
    ['도우미만 — 지도 대비 도우미', ['tests/helpers/map-contrast.mjs'], { has: ['screen-map-a', 'screen-map-b'], lacks: ['screen-board', 'screen-home', 'screen-shell'] }],
    ['도우미만 — 경로를 조각으로 이어 부르는 도우미', ['tests/helpers/visit-world-1929.mjs'], { has: ['screen-reload'], lacks: ['screen-board', 'screen-home'] }],
    ['도우미만 — 모든 잡이 쓰는 도우미', ['tests/helpers/screen-audit.mjs'], 'all'],
    ['도우미만 — 화면 잡이 안 돌리는 시험만 쓰는 도우미', ['tests/helpers/timing-ratio.mjs'], 'none'],
    // 이 도우미는 package.json 의 시험 명령(--import)만 쓴다 — 어느 시험 파일에도 이름이 없어 쓰임을 알 수 없으므로 전부다.
    // (이 시험 파일에 이름을 그대로 적으면 '시험이 짚은 파일'이 되므로 이어 붙여 적는다.)
    ['도우미만 — 쓰임을 시험에서 찾을 수 없는 도우미', ['tests/helpers/no-' + 'browser.mjs'], 'all'],
    // 섞임.
    ['섞임 — 문서·서버·서버 시험·도우미', ['docs/HANDOFF.md', 'server/index.js', 'tests/account-deletion.test.mjs', 'tests/helpers/timing-ratio.mjs'], 'none'],
    ['섞임 — 도우미와 서버 파일', ['tests/helpers/map-contrast.mjs', 'server/http.js'], { has: ['screen-map-a', 'screen-map-b', 'screen-book-screen', 'screen-reload'], lacks: ['screen-board', 'screen-home'] }],
    ['섞임 — 문서와 공용 셸', ['AGENTS.md', 'public/v41/shell.css'], 'all'],
    ['섞임 — 서버와 규칙에 없는 폴더', ['server/index.js', 'functions/_lib/proxy.js'], 'all'],
    // 모르는 파일·없는 파일·규칙에 없는 파일: 하나라도 있으면 전부.
    ['모름 — 없는 시험 파일', ['tests/unknown.test.mjs'], 'all'],
    ['모름 — 없는 서버 파일', ['server/does-not-exist.js'], 'all'],
    ['모름 — 없는 도우미', ['tests/helpers/does-not-exist.mjs'], 'all'],
    ['모름 — 없는 시험 자료', ['tests/fixtures/does-not-exist.json'], 'all'],
    ['모름 — 새 폴더의 파일', ['brand/new-file.txt'], 'all'],
    ['규칙 밖 — 배포 스크립트', ['deploy/host-com2/lovetree-api/install.sh'], 'all'],
    ['규칙 밖 — 일반 도구', ['tools/random-helper.mjs'], 'all'],
    ['규칙 밖 — 함수', ['functions/index.js'], 'all'],
    ['규칙 밖 — 참고 원본', ['reference/originals/track58-pinboard.html'], 'all'],
    ['모름이 섞임 — 문서와 새 파일', ['docs/HANDOFF.md', 'brand/new-file.txt'], 'all'],
    // CI 파일: 좁히는 규칙보다 먼저 전부.
    ['CI — 워크플로', ['.github/workflows/ci.yml'], 'all'],
    ['CI — 고르는 도구', ['tools/ci/screen-owners.mjs'], 'all'],
    ['CI — 기준 파일', ['tools/ci/screen-commands.baseline.json'], 'all'],
    ['CI — package.json', ['package.json'], 'all'],
    ['CI — 잠금 파일', ['package-lock.json'], 'all'],
    ['CI 가 섞임 — 문서와 워크플로', ['AGENTS.md', '.github/workflows/ci.yml'], 'all'],
    ['CI 가 섞임 — 문서와 tools/ci 의 md', ['docs/HANDOFF.md', 'tools/ci/README.md'], 'all'],
    ['CI 가 섞임 — 서버 시험과 잠금 파일', ['tests/account-deletion.test.mjs', 'package-lock.json'], 'all'],
    ['CI — .github 안의 md', ['.github/PULL_REQUEST_TEMPLATE.md'], 'all']
  ];
  for (const [label, files, expected] of cases) {
    const actual = picked(files);
    if (typeof expected === 'string') { assert.equal(actual, expected, label + ' → ' + JSON.stringify(actual)); continue; }
    assert.ok(Array.isArray(actual), label + ': 일부만 골라야 한다(실제 ' + actual + ')');
    for (const job of expected.has) assert.ok(actual.includes(job), label + ': ' + job + ' 가 빠졌다 — ' + actual.join(','));
    for (const job of expected.lacks) assert.ok(!actual.includes(job), label + ': ' + job + ' 는 돌 까닭이 없다 — ' + actual.join(','));
    for (const job of COMMON_JOBS) assert.ok(actual.includes(job), label + ': 공통 잡 ' + job + ' 는 늘 함께 돈다');
    assert.ok(actual.length < ALL_JOBS.length, label + ': 전부보다 적다');
  }
  // 화면 파일은 지금 규칙 그대로다: 문서·서버·서버 시험이 섞여도 화면 파일만 바뀐 때와 같은 잡을 고른다.
  const board = ['public/v41/views/board/board.js'];
  assert.deepEqual(picked([...board, 'docs/HANDOFF.md', 'server/index.js', 'tests/account-deletion.test.mjs']), picked(board));
  assert.equal(pickScreens([...board, 'docs/HANDOFF.md', 'server/index.js']), 'board');
  // 영역은 없어도 고른 잡이 있으면 '화면 바뀜'이다. 지도 시험이 쓰는 도우미가 바뀌면 지도 바뀜이다.
  assert.equal(classify(['server/http.js']).changed, true);
  assert.equal(classify(['server/index.js']).changed, false);
  assert.equal(pickScreens(['tests/helpers/map-contrast.mjs']), 'all');
  assert.equal(mapPicked(['tests/helpers/map-contrast.mjs']), true);
  assert.equal(mapPicked(['server/http.js']), false);
  assert.equal(mapPicked(['AGENTS.md']), false);
});

test('#2025 불러 쓰는 관계는 import 와 경로 글자를 따라가 구한다(손으로 적지 않는다)', () => {
  const jobs = jobTests2025();
  // 정적 import.
  assert.ok(dependentScreenTests('tests/helpers/map-contrast.mjs').includes('tests/v41-map-contrast.test.mjs'));
  // 경로를 조각으로 이어 부르는 동적 import(import(pathToFileURL(path.join(here, 'helpers', '….mjs')))).
  assert.ok(dependentScreenTests('tests/helpers/visit-world-1929.mjs').includes('tests/v41-explore-1918.test.mjs'));
  // 도우미가 올리는 진짜 서버 처리기까지 따라간다.
  assert.ok(dependentScreenTests('server/share-service.js').includes('tests/v41-explore-1918.test.mjs'));
  assert.ok(dependentJobs('server/share-service.js', jobs).includes('screen-reload'));
  // 폴더를 가리키는 글자('docs/design/auth-skin')는 그 폴더 아래 전부를 읽는 것으로 친다.
  const authSkin = loadedFiles(['tests/v41-auth-skin.test.mjs']);
  assert.ok(authSkin.dirs.has('docs/design/auth-skin'));
  assert.deepEqual(dependentJobs('docs/design/auth-skin/signup-garden.html', jobs), ['screen-shell']);
  // 주석에만 적힌 경로(docs/TESTING.md)는 읽는 것이 아니다.
  assert.deepEqual(dependentScreenTests('docs/TESTING.md'), []);
  // 화면 잡이 돌리는 시험 가운데 서버 파일을 불러 쓰는 것이 실제로 있다 — '서버만 바뀌면 화면 잡 0개'로 뭉뚱그리면 안 되는 근거.
  const serverUsers = [...screenTestDependencies(jobs)].filter(([, deps]) => [...deps.files].some(file => file.startsWith('server/'))).map(([file]) => file);
  for (const file of ['tests/v41-book-long-note.test.mjs', 'tests/v41-community-chips-784.test.mjs', 'tests/v41-my-news-screen-1098.test.mjs', 'tests/v41-explore-1918.test.mjs'])
    assert.ok(serverUsers.includes(file), file + ' 는 서버 파일을 불러 쓴다');
  assert.ok(serverUsers.length < screenTestFiles().length / 4, '대부분의 화면 시험은 서버 파일을 불러 쓰지 않는다(브라우저 가짜 응답)');
});

test('#2025 좁혀도 바뀐 파일을 불러 쓰는 잡은 빠지지 않는다 — 모든 화면 시험의 실제 의존 관계로 확인', () => {
  const jobs = jobTests2025();
  const holders = test => Object.entries(jobs).filter(([, files]) => files.has(test)).map(([job]) => job);
  const narrowable = file => file.startsWith('tests/') || file.startsWith('server/') || file.startsWith('docs/') || /\.md$/i.test(file);
  const selection = new Map();
  let checked = 0, narrowed = 0;
  for (const [test, deps] of screenTestDependencies(jobs)) {
    for (const file of deps.files) {
      if (!narrowable(file)) continue;
      if (!selection.has(file)) selection.set(file, picked([file]));
      const actual = selection.get(file);
      assert.notEqual(actual, 'none', file + ' 를 ' + test + ' 가 불러 쓰는데 화면 잡이 0개다');
      checked += 1;
      if (actual === 'all') continue;
      narrowed += 1;
      for (const job of holders(test)) assert.ok(actual.includes(job), file + ' 가 바뀌면 ' + test + ' 가 든 ' + job + ' 가 돌아야 한다');
      for (const job of COMMON_JOBS) assert.ok(actual.includes(job), file + ': 공통 잡 ' + job);
    }
  }
  assert.ok(checked > 300 && narrowed > 100, '실제 관계를 충분히 확인했다(확인 ' + checked + ', 좁혀진 것 ' + narrowed + ')');
});

test('#2025 화면 잡이 0개여도 필수 검사(모음 잡)는 통과로 끝나고, 고른 잡은 빠짐없이 성공해야 한다', () => {
  const needs = (jobs, { previewRequired, deploy }) => ({
    'screen-changes': { result: 'success', outputs: { changed: String(jobs !== 'none'), jobs, preview_required: String(previewRequired), mode: 'pr' } },
    deploy,
    ...Object.fromEntries(ALL_JOBS.map(job => [job, { result: jobs === 'all' || jobs.split(',').includes(job) ? 'success' : 'skipped' }]))
  });
  const deployed = { result: 'success', outputs: { previewUrl: 'https://candidate.lovetree-4-0.pages.dev', postdeploy: 'success' } };
  const pr = { readyPr: true, eventName: 'pull_request' };
  // 문서만: 화면 잡 0개, 배포 검사도 없다.
  assert.equal(pickJobs(['AGENTS.md']), 'none');
  assert.equal(requiresPreview(['AGENTS.md']), false);
  assert.equal(aggregate(needs('none', { previewRequired: false, deploy: { result: 'skipped' } }), pr).ok, true);
  // 서버만(화면 시험이 안 쓰는 파일): 화면 잡 0개, 미리보기 배포 검사는 돈다.
  assert.equal(pickJobs(['server/index.js']), 'none');
  assert.equal(requiresPreview(['server/index.js']), true);
  assert.equal(aggregate(needs('none', { previewRequired: true, deploy: deployed }), pr).ok, true);
  assert.equal(aggregate(needs('none', { previewRequired: true, deploy: { result: 'failure' } }), pr).ok, false, '배포 검사가 실패하면 실패');
  // 좁혀 고른 잡: 고른 잡이 모두 성공해야 통과다. 하나라도 실패·건너뜀이면 실패다.
  const jobs = pickJobs(['server/http.js']);
  assert.equal(aggregate(needs(jobs, { previewRequired: true, deploy: deployed }), pr).ok, true);
  for (const result of ['failure', 'cancelled', 'skipped']) {
    const broken = needs(jobs, { previewRequired: true, deploy: deployed });
    broken['screen-book-screen'] = { result };
    assert.equal(aggregate(broken, pr).ok, false, 'screen-book-screen ' + result);
  }
  // 공통 잡이 빠진 고르기는 모음 잡이 받지 않는다(계약 그대로).
  assert.equal(aggregate(needs('screen-book-screen', { previewRequired: true, deploy: deployed }), pr).ok, false);
  // main push·예약·수동 실행은 여전히 전부만 받는다.
  const full = needs('all', { previewRequired: false, deploy: { result: 'skipped' } });
  full['screen-changes'].outputs.mode = 'full';
  assert.equal(aggregate(full, { eventName: 'push' }).ok, true);
  const narrowedPush = needs(jobs, { previewRequired: false, deploy: { result: 'skipped' } });
  narrowedPush['screen-changes'].outputs.mode = 'full';
  assert.equal(aggregate(narrowedPush, { eventName: 'push' }).ok, false, 'main push 에서 좁혀진 고르기는 실패');
});

test('#2025 판정 명령: PR은 좁혀 고르고, 지워진 파일이 있으면 전부 고른다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lt-screen-pick-'));
  const run = (files, mode) => {
    const list = join(dir, 'changed-' + mode + '-' + files.length + '-' + files[0].replace(/[^a-z0-9]/gi, '_') + '.txt');
    writeFileSync(list, files.join('\0'));
    const out = execFileSync(process.execPath, [fileURLToPath(new URL('../tools/ci/screen-changes.mjs', import.meta.url)), list, mode], { encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: '' } });
    return JSON.parse(out.trim().split('\n').at(-1));
  };
  assert.deepEqual((({ changed, jobs, screens, previewRequired }) => ({ changed, jobs, screens, previewRequired }))(run(['AGENTS.md'], 'auto')), { changed: false, jobs: 'none', screens: 'none', previewRequired: false });
  assert.deepEqual((({ changed, jobs, screens, previewRequired }) => ({ changed, jobs, screens, previewRequired }))(run(['server/index.js'], 'auto')), { changed: false, jobs: 'none', screens: 'none', previewRequired: true });
  const narrowed = run(['server/http.js'], 'auto');
  assert.equal(narrowed.changed, true);
  assert.equal(narrowed.jobs, pickJobs(['server/http.js']));
  assert.equal(narrowed.screens, 'all', '잡이 도는데 검사기 범위가 none 이면 공통 잡의 검사기가 실패한다');
  assert.equal(run(['AGENTS.md'], 'full').jobs, 'all', '지워진 파일이 있으면 전부');
  assert.equal(run(['server/index.js'], 'full').jobs, 'all');
});

test('매핑 보탬: 보드 루트 파일은 보드 묶음, 서버 전용 파일은 화면 잡 0개, 사전은 전부', () => {
  assert.equal(pickScreens(['public/v41/board.css']), 'board');
  const boardJobs = picked(['public/v41/board.css']);
  assert.ok(Array.isArray(boardJobs) && boardJobs.length < ALL_JOBS.length, '보드 루트 파일은 전부보다 적게 고른다: ' + boardJobs);
  assert.ok(boardJobs.includes('screen-board') && boardJobs.includes('screen-board-b'), '보드 잡 둘을 고른다');
  assert.equal(pickJobs(['server/index.js']), 'none', '화면 시험이 읽지 않는 서버 파일은 화면 잡 0개');
  assert.equal(pickJobs(['public/v41/i18n/ko.mjs']), 'all', '한글 사전은 전부');
  assert.equal(pickJobs(['public/v41/i18n/en.mjs']), 'all', '영어 사전은 전부');
});

test('#2025 잡을 하나라도 고르면 화면 검사기 범위(screens)는 검사기가 받는 값이다 — none 을 내지 않는다', () => {
  // 공통 잡은 screens 를 LT_SCREEN_AUDIT_SCREENS 로 받아 화면 공통 검사기(tests/v41-screen-audit-common.test.mjs)에 넘긴다.
  // 검사기는 'all' 이나 영역 이름만 받고, 그 밖의 값('none' 포함)이면 실패한다. 받는 값은 검사기 파일에서 그대로 읽는다.
  const audit = readFileSync(new URL('./v41-screen-audit-common.test.mjs', import.meta.url), 'utf8');
  const accepted = audit.match(/\[([^\]]*)\]\.includes\(x\)\), 'invalid audit areas'\)/);
  assert.ok(accepted, '검사기가 받는 영역 목록을 찾는다');
  const areas = [...accepted[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.ok(areas.length >= 5, '영역 목록: ' + areas.join(','));
  const groups = audit.slice(audit.indexOf('const groups = {'), audit.indexOf('const keys = requested'));
  for (const area of areas) assert.ok(new RegExp("[\\s{,]'?" + area.replace('/', '\\/') + "'?: \\[").test(groups), area + ': 검사기의 화면 묶음에도 있다');
  const valid = value => value === 'all' || (value !== '' && value.split(',').every(x => areas.includes(x)));
  assert.equal(valid('none'), false);

  const jobs = jobTests2025();
  const files = new Set(['public/v41/views/board/board.js', 'public/v41/shell.css', 'AGENTS.md', 'docs/design/auth-skin/README.md', 'server/index.js']);
  for (const [test, deps] of screenTestDependencies(jobs)) { files.add(test); for (const file of deps.files) files.add(file); }
  let narrowed = 0;
  for (const file of files) {
    const picked = pickJobs([file], jobs), screens = pickScreens([file], jobs);
    if (picked === 'none') { assert.equal(screens, 'none', file); continue; }
    assert.ok(valid(screens), file + ': 잡 ' + picked + ' 이 도는데 screens=' + screens + ' — 검사기가 받지 못한다');
    if (picked !== 'all') narrowed += 1;
  }
  assert.ok(narrowed > 50, '좁혀 고른 경우를 실제로 확인했다: ' + narrowed);
  // 불러 쓰는 관계로 고른 때에는 잡만 좁히고 검사기 범위는 좁히지 않는다.
  for (const file of ['server/http.js', 'server/workspace-service.js', 'tests/helpers/map-contrast.mjs', 'tests/helpers/screen-audit-657-shelf.mjs', 'docs/design/auth-skin/README.md']) {
    assert.notEqual(pickJobs([file], jobs), 'none', file);
    assert.equal(pickScreens([file], jobs), 'all', file);
  }
  assert.equal(pickScreens(['public/v41/views/board/board.js', 'server/http.js'], jobs), 'all', '화면 파일과 섞여도 검사기 범위는 전부');
  assert.equal(pickScreens(['public/v41/views/board/board.js', 'server/index.js', 'AGENTS.md'], jobs), 'board', '화면 잡과 무관한 파일이 섞이면 지금 규칙 그대로');
  assert.equal(classify(['server/http.js']).screens, 'all');
  assert.equal(classify(['server/index.js']).screens, 'none');
});
