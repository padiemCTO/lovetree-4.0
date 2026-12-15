import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { osChanged } from '../tools/ci/os-changes.mjs';

test('화면 코드·문서만 바뀌면 PR에서 Windows 시험을 건너뛴다', () => {
  assert.equal(osChanged(['public/v41/shell.css', 'public/v41/views/board/board.js', 'src/views/orbit.js', 'legacy-4.0/main.js', 'legacy-4.0/views/book.js', 'legacy-4.0/README.md', 'docs/a.md', 'README.md']).changed, false);
  assert.equal(osChanged(['.github/workflows/preview-check.yml']).changed, false);
});

test('도구·서버·시험·패키지·애매한 파일이 하나라도 있으면 Windows 시험을 돌린다', () => {
  for (const f of ['tools/ci/screen-changes.mjs', 'server/index.js', 'functions/_lib/proxy.js', 'tests/v41-shell-notice.test.mjs', 'package.json', 'vite.config.js', '.github/workflows/ci.yml', 'scripts/x.sh', 'unknown.txt']) {
    assert.equal(osChanged(['public/v41/shell.css', f]).changed, true, f);
  }
});

test('빈 목록은 바뀜이 아니다', () => {
  assert.equal(osChanged([]).changed, false);
});

// #1958: PR 없이 손으로 돌려도 PR 때와 같은 잡이 같은 이름으로 돈다(필수 검사 이름은 그대로).
test('#1958 Check·커밋 문구 검사를 수동 실행(workflow_dispatch)으로도 돌린다', async () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const hygiene = readFileSync(new URL('../.github/workflows/commit-hygiene.yml', import.meta.url), 'utf8');
  const topLevel = (text) => text.split(String.fromCharCode(10)).filter((line) => line.startsWith('  ') && !line.startsWith('   ') && line.endsWith(':')).map((line) => line.trim());
  assert.ok(topLevel(ci).includes('workflow_dispatch:'), 'Check 워크플로에 수동 실행이 있다');
  assert.ok(topLevel(hygiene).includes('workflow_dispatch:'), '커밋 문구 검사에도 수동 실행이 있다');
  assert.ok(ci.includes('os: [ubuntu-latest]'), '필수 검사 이름(check ubuntu-latest)의 행렬은 그대로다');
  assert.ok(!ci.includes('windows-latest'), 'Windows 행렬은 없다');
  assert.ok(ci.includes('name: PostgreSQL 저장·로그인 상태 검증'), '필수 PostgreSQL 검사 이름은 그대로다');
  // PR 정보가 비는 수동 실행은 main push와 같이 '바뀜 있음'으로 본다(빈 base/head 로 git diff 하지 않는다).
  assert.ok(ci.includes('if [ "${{ github.event_name }}" != "pull_request" ]; then'), '서버 바뀜 검사가 수동 실행을 push처럼 본다');
  assert.ok(!ci.includes('check-runner') && !ci.includes('USE_CGI_RUNNER'), '실행기 고르기 잡과 변수는 없다');
  assert.ok(hygiene.includes("if: github.event_name != 'push'"), '수동 실행에서도 PR 문구 검사 잡이 돈다');
});
