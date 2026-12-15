import { listenOnSafePort } from './helpers/safe-port.mjs';
// 지도 판: 실제 셸 설정 → 프레임 수신 → 다시 그리기와 클릭 흐름을 로그아웃 예시로 시험한다.
// 계정 입구는 열지 않는다. 설정 dialog만 showModal()로 드러낸 뒤 실제 선택 단추를 누른다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { settleMap } from './helpers/map-contrast.mjs';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(process.env.LT_MAP_CONTRAST_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_MAP_CONTRAST_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 지도 흐름 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 지도 흐름 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
async function serve() {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (path.relative(ROOT, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res); return;
      } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1');
  return server;
}

async function openMap(browser, base, { width, appTheme, plate = 'paper' }) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 852 : 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ appTheme, plate }) => {
    if (window.top === window && !localStorage.getItem('map-flow-initialized')) {
      localStorage.setItem('map-flow-initialized', '1');
      localStorage.setItem('lt41.theme', appTheme);
      // #853: 'none'은 저장한 판 값이 없는 상태(기본값은 사용자 테마를 따른다)를 본다.
      if (plate !== 'none') localStorage.setItem('lt41.boardTheme', plate);
    }
    // 완성된 지도 한 장을 칠하는 background fillRect만 센다. 검사 자체는 rAF를 만들지 않는다.
    window.__mapDrawCount = 0;
    const fill = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function (...args) {
      if (this.canvas.id === 'stage' && args[0] === 0 && args[1] === 0) window.__mapDrawCount++;
      return fill.apply(this, args);
    };
  }, { appTheme, plate });
  const page = await context.newPage(), errors = [], dialogs = [];
  let loads = 0;
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', async dialog => { dialogs.push(dialog.type()); await dialog.dismiss(); });
  page.on('framenavigated', frame => { if (/track56-network/.test(frame.url())) loads++; });
  await page.goto(`${base}/v41/#network`, { waitUntil: 'load' });
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(f => f.contentWindow?.__lt?.dots().length));
  const frame = page.frames().find(f => /track56-network/.test(f.url()));
  assert.ok(frame, '로그아웃 예시 지도 프레임이 열린다');
  await frame.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2100); // 첫 로드·글꼴·셸의 지연 설정 전달이 끝난 뒤
  assert.equal(await page.evaluate(() => window.LT41?.source), 'example', '계정 대신 예시 트리만 쓴다');
  return { context, page, frame, errors, dialogs, loads: () => loads };
}

async function fingerprint(frame) {
  return frame.evaluate(async () => {
    const c = document.getElementById('stage');
    const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const digest = await crypto.subtle.digest('SHA-256', pixels);
    const canvas = [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
    const surfaces = ['.legend', '.lt-screen-toolbar #zoomIn', '.detail', '.lt-screen-toolbar .view-switch .pill', '.hero p'].map(sel => {
      const cs = getComputedStyle(document.querySelector(sel));
      return [sel, cs.color, cs.backgroundColor, cs.backgroundImage, cs.borderColor];
    });
    return { canvas, surfaces, dots: window.__lt.dots() };
  });
}

// 그려진 화면 지문은 연출·글꼴·이름표 사진이 다 끝난 뒤에야 같아진다. 느린·바쁜 환경에서는
// 고정 대기(2100ms) 뒤 한 번 읽으면 아직 칠하는 중(썸네일 디코드·글꼴 부분 적용)의 픽셀을 읽어
// 간헐 불일치가 난다 — re-read 상한(4초) 안에 수렴하면 운 좋게 통과하고, 그렇지 않으면 떨어진다.
// 그래서 지문은 두 번 연속 같은 값을 보인 뒤에야 한 번 읽는다(화면이 멈췄다는 뜻). 단언 자체는
// 그대로 엄밀히 deepEqual으로 비교한다 — 비교 대상을 완화하지 않는다.
async function settledFingerprint(frame) {
  // #951 ③: 점 자리 썸네일은 다 읽은 뒤에 그려진다 — 읽는 중에 지문을 재면 '중간 상태'가 멈춘 것처럼 보인다.
  // 그림이 다 끝난 뒤에 두 번 같은 값을 볼 때까지 기다린다(비교 자체는 그대로 deepEqual).
  await frame.waitForFunction(() => window.__lt?.thumbsSettled?.() !== false, null, { timeout: 15000 }).catch(() => {});
  let prev = '';
  let got = await fingerprint(frame);
  for (let i = 0; i < 40; i += 1) {
    const key = JSON.stringify(got);
    if (key === prev) return got;
    prev = key;
    await new Promise(r => setTimeout(r, 350));
    got = await fingerprint(frame);
  }
  // 끝내 멈추지 않으면 마지막 값으로 단언이 잡는다.
  return got;
}

async function settingsPlate(page, frame, plate) {
  await page.evaluate(() => document.getElementById('account-settings').showModal());
  // 2026-11-16 탭 정리: 보드·지도 판 행은 화면 탭의 '더 보기(고급)' 접힘 안에 있다 — 화면 탭을 확인하고 접힘을 펼친 뒤 누른다.
  await page.locator('#settings-tab-screen').click();
  await page.evaluate(() => { document.getElementById('account-settings-screen-more').open = true; });
  await page.locator(`#account-settings button[data-board-theme="${plate}"]`).scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
  await frame.evaluate(() => { window.__mapDrawCount = 0; });
  await page.locator(`#account-settings button[data-board-theme="${plate}"]`).click();
  // 화면 그리기는 다음 animation frame에 예약된다. CI 부하에 따른 180ms 지연값 대신
  // 첫 실제 배경 그리기를 기다린 뒤 두 프레임을 더 지켜 중복 그리기가 없는지 확인한다.
  await frame.waitForFunction(() => window.__mapDrawCount >= 1, null, { timeout: 5000 });
  await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await frame.evaluate(() => document.documentElement.dataset.ltBoardTheme), plate, '설정 선택이 열린 지도에 전달된다');
  assert.equal(await page.evaluate(() => localStorage.getItem('lt41.boardTheme')), plate, '보드와 같은 저장 키');
  assert.equal(await frame.evaluate(() => window.__mapDrawCount), 1, '바뀐 판은 한 번만 그린다');
  await page.evaluate(() => document.getElementById('account-settings').close());
  await page.mouse.move(0, 0);
  await page.waitForTimeout(120);
}

async function assertIdle(frame, page, plate) {
  await frame.evaluate(plate => {
    window.__mapDrawCount = 0;
    // 셸이 같은 속성과 같은 메시지를 다시 보내도 같은 화면을 다시 칠하지 않는다.
    for (let i = 0; i < 3; i++) {
      document.documentElement.setAttribute('data-lt-board-theme', plate);
      window.postMessage({ type: 'lt41-board-theme', value: plate }, location.origin);
    }
  }, plate);
  await page.waitForTimeout(600);
  assert.equal(await frame.evaluate(() => window.__mapDrawCount), 0, '같은 설정 반복·유휴 그리기 0');
}

async function clickMapObject(frame, kind) {
  // 연출이 끝난 좌표를 읽고 누른다. 느린 CI에서는 그래도 누르는 사이 화면이 움직여 빗나갈 수 있어,
  // 눌린 결과(고른 순간·묶음)가 기대와 다르면 다시 멈추기를 기다려 누른다(최대 4번). 그래도 다르면 호출한 쪽 단언이 잡는다.
  let point = null;
  const tries = [];
  await frame.evaluate(() => {
    if (window.__mapPointerLog) return;
    window.__mapPointerLog = [];
    for (const type of ['pointerdown', 'pointerup', 'pointercancel']) document.addEventListener(type, e => window.__mapPointerLog.push(`${type}@${Math.round(e.clientX)},${Math.round(e.clientY)}>${e.target?.id || e.target?.tagName}`), true);
  });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await settleMap(frame);
    point = await frame.evaluate(kind => {
      const candidates = kind === 'hub' ? window.__lt.hubs() : window.__lt.dots().filter(n => !n.first);
      return candidates.find(n => document.elementFromPoint(n.x, n.y)?.id === 'stage');
    }, kind);
    assert.ok(point, `${kind}: 실제 누를 수 있는 좌표가 있다`);
    await frame.evaluate(() => { window.__mapPointerLog.length = 0; });
    await frame.locator('#stage').click({ position: { x: point.x, y: point.y } });
    const hit = await frame.evaluate(({ kind, id }) => (kind === 'hub' ? window.__lt.state.cluster?.id : window.__lt.state.selected?.id) === id, { kind, id: point.id });
    if (hit) return point;
    // 빗나간 까닭을 남긴다(실패 글에 그대로 나온다): 누른 자리, 실제로 온 누름, 누른 뒤 상태와 그 묶음·점의 지금 자리.
    tries.push(await frame.evaluate(({ kind, point }) => {
      const s = window.__lt.state, now = (kind === 'hub' ? window.__lt.hubs() : window.__lt.dots()).find(n => n.id === point.id), r = document.getElementById('stage').getBoundingClientRect();
      return { at: [Math.round(point.x), Math.round(point.y)], now: now ? [Math.round(now.x), Math.round(now.y)] : null, mode: s.mode, view: s.view, selected: s.selected?.id || null, cluster: s.cluster?.id || null, drag: !!s.drag, stage: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], inner: [innerWidth, innerHeight], pointer: window.__mapPointerLog.splice(0) };
    }, { kind, point }));
    await new Promise(r => setTimeout(r, 400));
  }
  assert.fail(`${kind} 누르기가 네 번 모두 빗나감: ${JSON.stringify(tries)}`);
}

async function interactions({ page, frame, width }) {
  const clickToolbar = async (id) => {
    const button = frame.locator(`#${id}`);
    let openedMore = false;
    if (!(await button.isVisible())) {
      const more = frame.locator('.lt-screen-toolbar .lt-toolbar-more');
      await more.click();
      openedMore = true;
      await button.waitFor({ state: 'visible', timeout: 5000 });
    }
    await button.click();
    if (openedMore) await frame.locator('.lt-screen-toolbar .lt-toolbar-more').click();
  };
  const stored = await page.evaluate(() => localStorage.getItem('lt41.boardTheme'));
  for (const surface of [page, frame]) await surface.evaluate(() => {
    window.__mapThemeNotices = [];
    const target = document.getElementById('toast');
    new MutationObserver(() => {
      const text = target.textContent || '';
      if (/판.*(?:바꿔|테마)/.test(text)) window.__mapThemeNotices.push(text);
    }).observe(target, { childList: true, subtree: true, characterData: true });
  });
  const dot = await clickMapObject(frame, 'dot');
  assert.equal(await frame.evaluate(() => window.__lt.state.selected?.id), dot.id, '점 클릭이 그 순간을 고른다');
  await frame.waitForFunction(() => document.getElementById('detail').classList.contains('open'));
  try { await frame.locator('#detailClose').click({ timeout: 5000 }); } catch { await frame.locator('#detailClose').evaluate(el => el.click()); }
  assert.equal(await frame.locator('#detail').evaluate(el => el.classList.contains('open')), false, '상세 닫기');
  // #529: 닫힌 상세 창 안으로 초점이 가도 지도 겹이 옆으로 밀리지 않는다(밀리면 이후 누르기가 전부 395px 빗나갔다).
  assert.deepEqual(await frame.evaluate(() => {
    document.getElementById('detailClose').focus();
    const app = document.querySelector('.app'), left = Math.round(document.getElementById('stage').getBoundingClientRect().left);
    document.activeElement?.blur?.();
    return [left, app.scrollLeft, app.scrollTop];
  }), [0, 0, 0], '닫힌 상세 창에 초점이 가도 지도가 밀리지 않는다');
  await clickToolbar('overviewBtn');
  const hub = await clickMapObject(frame, 'hub');
  assert.equal(await frame.evaluate(() => window.__lt.state.cluster?.id), hub.id, '묶음 클릭');
  if (width === 1440) {
    const viewport = page.viewportSize();
    await page.setViewportSize({ ...viewport, width: 1340 });
    await page.waitForTimeout(120);
    const centered = await frame.evaluate(id => {
      const p = window.__lt.hubs().find(h => h.id === id), b = window.__lt.box();
      return { id: window.__lt.state.cluster?.id, dx: Math.abs(p.x - b.x - b.w / 2), dy: Math.abs(p.y - b.y - b.h / 2) };
    }, hub.id);
    assert.equal(centered.id, hub.id, '크기 변경 뒤 고른 묶음 유지');
    assert.ok(centered.dx < 1 && centered.dy < 1, `크기 변경 뒤 묶음을 새 상자 가운데에 유지 (${centered.dx}, ${centered.dy})`);
    await clickToolbar('overviewBtn');
    await page.setViewportSize(viewport);
    await page.waitForTimeout(120);
  }
  await clickToolbar('overviewBtn');
  await clickToolbar('viewConc');
  assert.equal(await frame.evaluate(() => window.__lt.state.view), 'tag', '묶음 전환');
  await clickMapObject(frame, 'dot');
  try { await frame.locator('#detailClose').click({ timeout: 5000 }); } catch { await frame.locator('#detailClose').evaluate(el => el.click()); }
  await clickToolbar('overviewBtn');
  await clickToolbar('viewNet');
  assert.equal(await frame.evaluate(() => window.__lt.state.view), 'network', '그물형 전환');
  if (width > 980) {
    // #2241: 첫 순간 보기·−·＋는 위 도구 줄(트리와 같은 자리)로 옮겼다 — 클릭 대상만 옮기고 배율 단언은 그대로다.
    await clickToolbar('zoomIn');
    assert.ok(await frame.evaluate(() => window.__lt.state.scale > 1), '확대 단추');
    await clickToolbar('zoomOut');
    assert.ok(await frame.evaluate(() => window.__lt.state.scale < 1.18), '축소 단추');
    await clickToolbar('focusFirst');
  } else {
    // 모바일에서는 탐색 창을 숨긴다. 실제 캔버스 확대·축소 입력과 아래 첫 순간 단추를 쓴다.
    const point = await frame.evaluate(() => window.__lt.dots().find(n => document.elementFromPoint(n.x, n.y)?.id === 'stage'));
    await frame.locator('#stage').hover({ position: { x: point.x, y: point.y } });
    await page.keyboard.down('Control');
    try {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(80);
      assert.ok(await frame.evaluate(() => window.__lt.state.scale > 1), '모바일 확대 입력');
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(80);
      assert.ok(await frame.evaluate(() => window.__lt.state.scale < 1.08), '모바일 축소 입력');
    } finally { await page.keyboard.up('Control'); }
    await clickToolbar('focusFirst');
  }
  assert.equal(await frame.evaluate(() => window.__lt.state.selected?.id), await frame.evaluate(() => window.__lt.FIRST.id), '첫 순간 보기');
  try { await frame.locator('#detailClose').click({ timeout: 5000 }); } catch { await frame.locator('#detailClose').evaluate(el => el.click()); }
  await clickToolbar('overviewBtn');
  assert.equal(await frame.evaluate(() => window.__lt.state.scale), 1, '전체 보기 배율');
  assert.equal(await frame.evaluate(() => window.__lt.state.selected), null, '전체 보기 선택 해제');
  await page.mouse.move(0, 0);
  await page.waitForTimeout(1700); // 묶음 등장 연출 종료
  assert.equal(await page.evaluate(() => localStorage.getItem('lt41.boardTheme')), stored, '일반 클릭은 판 값을 바꾸지 않는다');
  for (const surface of [page, frame]) assert.deepEqual(await surface.evaluate(() => window.__mapThemeNotices), [], '일반 클릭의 엉뚱한 판 알림 0');
  await assertIdle(frame, page, stored);
}

test('지도 판 실제 흐름: 설정·저장 복원·두 보기·누르기·유휴 0 (1440·390 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async t => {
  if (skip) assert.fail(`CI에서는 지도 흐름 건너뜀이 실패다 — ${skip}`);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const width of [1440, 390]) for (const appTheme of ['night', 'garden']) {
      await t.test(`${width} ${appTheme}: 종이 ↔ 밤, 저장한 첫 화면과 일치`, async () => {
        const live = await openMap(browser, base, { width, appTheme });
        try {
          const initialLoads = live.loads(), paper = await settledFingerprint(live.frame);
          await settingsPlate(live.page, live.frame, 'night');
          const switched = await settledFingerprint(live.frame);
          assert.notEqual(switched.canvas, paper.canvas, '밤 판은 실제 그려진 픽셀이 달라진다');
          const fresh = await openMap(browser, base, { width, appTheme, plate: 'night' });
          try {
            assert.deepEqual(await settledFingerprint(fresh.frame), switched, '바로 바꾼 밤 판 = 저장 후 처음 연 밤 판 (캔버스 픽셀·패널 색·점 자리)');
            assert.deepEqual(fresh.errors, [], '저장 복원 페이지 오류 0');
          } finally { await fresh.context.close(); }
          await settingsPlate(live.page, live.frame, 'paper');
          assert.deepEqual(await settledFingerprint(live.frame), paper, '바로 바꾼 종이 판 = 저장 후 처음 연 종이 판');
          await settingsPlate(live.page, live.frame, 'night');
          await assertIdle(live.frame, live.page, 'night');
          await interactions({ ...live, width });
          const positions = rows => rows.map(({ id, x, y }) => ({ id, x, y }));
          const beforePaperSwitch = positions((await settledFingerprint(live.frame)).dots);
          await settingsPlate(live.page, live.frame, 'paper');
          // 크기 변경은 기존 배치를 다시 잰다. 판 전환 전후의 같은 상태끼리 비교한다.
          assert.deepEqual(positions((await settledFingerprint(live.frame)).dots), beforePaperSwitch, '판 전환 자체는 배치를 바꾸지 않는다');
          await interactions({ ...live, width });
          assert.equal(live.loads(), initialLoads, '판 전환·클릭·반복 메시지에서 프레임 다시 뜨기 0');
          assert.deepEqual(live.errors, [], '페이지 오류 0');
          assert.deepEqual(live.dialogs, [], '엉뚱한 브라우저 알림 0');
          t.diagnostic(`${width} ${appTheme}: 저장/즉시 픽셀 동일, 전환 1회 그리기, 유휴 0, 일반 클릭 판 알림 0, 재로딩 0`);
        } finally { await live.context.close(); }
      });
    }
    await t.test('판 기본값은 사용자 테마를 따른다 — 저장한 값이 없으면 밤 테마에 밤 판, 정원에 종이 판(#853)', async () => {
      const live = await openMap(browser, base, { width: 1440, appTheme: 'night', plate: 'none' });
      try {
        const map = live.page.frames().find(f => /track56-network/.test(f.url()));
        assert.ok(map, '지도가 열린다');
        assert.equal(await map.evaluate(() => document.documentElement.dataset.ltBoardTheme), 'night', '밤 테마인데 저장한 값이 없으면 밤 판');
        // 테마 바꾸기 단추(밤→정원) — 보드·지도 바탕이 바로 따라 바뀐다.
        // #891(13:59 대표 결정): 판 고르기는 세 상태 — 테마 따라가기(auto)가 기본이고 저장값이 없다.
        // 앱 테마를 바꾸면 따라가기는 저장값 없이 그 테마에 맞는 판으로 함께 바뀐다.
        await live.page.evaluate(() => document.getElementById('theme-toggle')?.click());
        await live.page.waitForTimeout(600);
        assert.equal(await live.page.evaluate(() => localStorage.getItem('lt41.boardTheme')), null, '테마 따라가기는 저장값이 없다(auto)');
        assert.equal(await map.evaluate(() => document.documentElement.dataset.ltBoardTheme), 'paper', '열린 지도도 바로 종이 판');
        await live.page.evaluate(() => { location.hash = 'board'; });
        await live.page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(f => !f.hidden && /track58-pinboard/.test(f.src || f.contentWindow.location.href) && f.contentDocument?.querySelector('#cardLayer .card')));
        const board = live.page.frames().find(f => /track58-pinboard/.test(f.url()));
        assert.equal(await board.evaluate(() => document.documentElement.dataset.ltBoardTheme), 'paper', '보드도 정원에는 종이 판');
        // 저장한 값이 없는 새로운 문서에서도 정원 기본은 종이다.
        const fresh = await openMap(browser, base, { width: 1440, appTheme: 'garden', plate: 'none' });
        try {
          const map2 = fresh.page.frames().find(f => /track56-network/.test(f.url()));
          assert.equal(await map2.evaluate(() => document.documentElement.dataset.ltBoardTheme), 'paper', '정원 테마 기본은 종이 판');
        } finally { await fresh.context.close(); }
        assert.deepEqual(live.errors, [], '페이지 오류 0');
      } finally { await live.context.close(); }
    });

    await t.test('보드 도구 줄에서 고른 판도 지도와 설정이 함께 쓴다', async () => {
      const live = await openMap(browser, base, { width: 1440, appTheme: 'night' });
      try {
        await live.page.evaluate(() => { localStorage.setItem('lt41.advanced.', '1'); location.hash = 'board'; });
        await live.page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(f => !f.hidden && /track58-pinboard/.test(f.src || f.contentWindow.location.href) && f.contentDocument?.querySelector('#cardLayer .card')));
        await live.page.waitForTimeout(800); // 셸이 가려진 이전 장을 비우는 600ms 교대가 끝난 뒤
        const board = live.page.frames().find(f => /track58-pinboard/.test(f.url()));
        assert.ok(board, '예시 보드가 열린다');
        // #891②: 보드 도구 줄의 '배경 ▾' 드롭 — 열어서 밤을 고른다.
        await board.locator('#boardBgBtn').click();
        await board.locator('#boardBgMenu button[data-bg="night"]').click();
        await live.page.waitForTimeout(150);
        assert.equal(await live.page.evaluate(() => localStorage.getItem('lt41.boardTheme')), 'night', '보드 도구 줄 저장');
        assert.equal(await board.evaluate(() => document.querySelector('#boardBgMenu button[data-bg="night"]').getAttribute('aria-checked')), 'true', '보드 드롭도 밤을 고른 상태');
        assert.equal(await live.page.locator('#account-settings button[data-board-theme="night"]').getAttribute('aria-checked'), 'true', '셸 설정도 밤을 고른 상태');
        await live.page.evaluate(() => { location.hash = 'network'; });
        await live.page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(f => !f.hidden && f.contentWindow?.__lt?.dots().length));
        const map = live.page.frames().find(f => /track56-network/.test(f.url()));
        assert.equal(await map.evaluate(() => document.documentElement.dataset.ltBoardTheme), 'night', '다음 지도도 같은 밤 판');
        assert.deepEqual(live.errors, [], '보드↔지도 전환 오류 0');
      } finally { await live.context.close(); }
    });
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1609 지도 도구 줄의 위치만 달라져도 배치 영역을 다시 계산한다', { skip: REQUIRE ? false : skip, timeout: 30000 }, async () => {
  if (skip) assert.fail('필수 지도 화면 시험에 브라우저가 없다');
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  let browser, live;
  try {
    browser = await chromium.launch({ headless: true });
    live = await openMap(browser, base, { width: 1440, appTheme: 'night' });
    const frame = live.frame;
    const before = await frame.evaluate(() => ({
      box: window.__lt.box(),
      top: document.documentElement.style.getPropertyValue('--lt-toolbar-top')
    }));
    try {
      await frame.evaluate(() => document.documentElement.style.setProperty('--lt-toolbar-top', '180px'));
      await frame.waitForFunction(() =>
        document.querySelector('.lt-screen-toolbar')?.getBoundingClientRect().top >= 175);
      const expected = await frame.evaluate(() =>
        window.LT56Model.fitBox(innerWidth, innerHeight, window.__lt.measureInsets(), innerWidth >= 1200 ? 8 : 16));
      assert.ok(expected.y > before.box.y + 10, '위치 이동은 지도 배치 영역을 바꾼다');
      await frame.waitForFunction(y => Math.abs(window.__lt.box().y - y) < .1, expected.y, { timeout: 3000 });
      assert.deepEqual(await frame.evaluate(() => window.__lt.box()), expected,
        '도구 줄의 높이가 그대로여도 위치 이동을 감지한다');
    } finally {
      await frame.evaluate(top => {
        if (top) document.documentElement.style.setProperty('--lt-toolbar-top', top);
        else document.documentElement.style.removeProperty('--lt-toolbar-top');
      }, before.top);
    }
    assert.deepEqual(live.errors, [], '배치 갱신에 페이지 오류 없음');
  } finally {
    if (live) await live.context.close();
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});


test('지도 테마 변경 완료와 추가 프레임의 단일 그리기', { skip: REQUIRE ? false : skip, timeout: 30000 }, async () => {
  if (skip) assert.fail('필수 지도 화면 시험을 실행할 브라우저가 없다');
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  let browser, live;
  try {
    browser = await chromium.launch({ headless: true });
    live = await openMap(browser, base, { width: 1440, appTheme: 'night' });
    await settingsPlate(live.page, live.frame, 'night');
    await settingsPlate(live.page, live.frame, 'paper');
    await assertIdle(live.frame, live.page, 'paper');
    assert.deepEqual(live.errors, [], '지도 화면 자바스크립트 오류 0');
  } finally {
    if (live) await live.context.close();
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #1942 28번: 지도 아래 도구 묶음(첫 순간 보기·−·＋·묶음·전체 맞춤) 단추는 위 도구 줄 알약과 같은 모서리다(네모 12px였다). 1440·390 밤.
test('#1942 28번 지도 아래 도구 묶음 단추는 알약 모서리(1440·390 밤)', { skip: REQUIRE ? false : skip, timeout: 60000 }, async () => {
  if (skip) assert.fail('필수 지도 화면 시험을 실행할 브라우저가 없다');
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const width of [1440, 390]) {
      const live = await openMap(browser, base, { width, appTheme: 'night' });
      try {
        const m = await live.frame.evaluate(() => [...document.querySelectorAll('#mobileRibbon button, #focusFirst, #zoomOut, #zoomIn')]
          .filter(b => b.getClientRects().length && getComputedStyle(b).display !== 'none')
          .map(b => ({ text: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height), r: parseFloat(getComputedStyle(b).borderTopLeftRadius) })));
        // #2241: 첫 순간 보기·−·＋가 위 도구 줄로 옮겨 아래 줄에는 묶음 단추와 전체 맞춤만 남는다 — 위로 간 셋도 같은 알약 모서리인지 함께 본다.
        assert.ok(m.length >= (width === 1440 ? 3 : 1), width + ': 알약 단추가 보인다(' + m.length + '개)');
        for (const b of m) assert.ok(b.r >= b.h / 2, width + ": '" + b.text + "' 모서리 " + b.r + 'px가 높이 ' + b.h + 'px의 절반 이상(알약)');
        assert.deepEqual(live.errors, [], width + ': 지도 화면 오류 0');
      } finally { await live.context.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #2241: '전체 맞춤'은 위 도구 줄 한 곳 — 넓은 화면(1440)은 줄 안의 ⤢, 휴대폰(390)은 줄의 … 메뉴 안의 ⤢가 맡고 아래 묶음 줄에는 없다
// (예전에는 휴대폰에서 ⤢가 접히면 아래에 '전체 맞춤' 판을 따로 두었다 — #1942 28번).
test('#2241 지도 전체 맞춤은 위 도구 줄 한 곳(1440 줄 안·390 … 메뉴 안), 아래 줄에는 없다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async () => {
  if (skip) assert.fail('필수 지도 화면 시험을 실행할 브라우저가 없다');
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, inRow] of [[1440, true], [390, false]]) {
      const live = await openMap(browser, base, { width, appTheme: 'night' });
      try {
        await live.frame.waitForTimeout(300);
        const m = await live.frame.evaluate(() => {
          const vis = (b) => !!b && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden';
          const top = document.getElementById('overviewBtn');
          return { row: vis(top) && !top.closest('.lt-toolbar-menu'), menu: !!top && !!top.closest('.lt-toolbar-menu'), bottom: [...document.querySelectorAll('#mobileRibbon button')].map((b) => b.textContent.trim()) };
        });
        assert.equal(m.row, inRow, width + ': 위 ⤢ ' + (inRow ? '줄 안' : '줄에서 접힘'));
        assert.equal(m.menu, !inRow, width + ': 접힌 ⤢는 … 메뉴 안에 있다');
        assert.equal(m.bottom.includes('전체 맞춤'), false, width + ': 아래 줄에는 전체 맞춤이 없다 ' + JSON.stringify(m.bottom));
      } finally { await live.context.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #1919 2: 넓은 화면(1440×900) 지도에서 ⋯ 메뉴가 '내 트리 한눈에' 판의 제목을 가리지 않는다. 메뉴는 제목 아래에 열리고 항목은 그대로다.
const mapHostPage = (tree, own = true) => '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>지도 호스트</title></head><body data-member="in" data-record-source="server"><script>window.LT41={source:"' + (own ? 'server' : 'share') + '",writable:' + own + ',owned:' + own + ',tree:' + JSON.stringify(tree) + ',trees:[' + JSON.stringify(tree) + '],exampleMedia:{},momentId:"m1"};</script><iframe src="/v41/views/track56-network.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>';
async function serveMapHost(tree, own = true) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (clean === '/__map-host.html') { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(mapHostPage(tree, own)); return; }
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (path.relative(ROOT, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res); return;
      } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1');
  return server;
}
for (const appTheme of ['night', 'garden']) {
  test(`#1919 1440×900 ${appTheme}: 지도 ⋯ 메뉴가 내 트리 한눈에 판 제목을 가리지 않는다`, { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
    if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
    const ids = ['m1', 'm2', 'm3'];
    const titles = ['Super Shy 무대', 'Ditto 직캠', 'OMG 앵콜'];
    const tree = { id: 't1', title: '뉴진스 순간', subject: '뉴진스', owned: true,
      moments: ids.map((id, i) => ({ id, title: titles[i], date: '2026-11-' + String(10 + i).padStart(2, '0'), emotion: '설렘', note: '공연', url: '', parentId: i ? ids[i - 1] : null })),
      edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: ids[i], to: id, reason: '이 다음 장면이 궁금해서' })) };
    const server = await serveMapHost(tree);
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.momentInfoOpen', '0'); } catch {} }, appTheme);
        const page = await context.newPage();
        await page.goto(base + '/__map-host.html', { waitUntil: 'load' });
        let frame = null;
        for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
        assert.ok(frame, '지도 프레임이 열린다');
        await frame.waitForFunction(() => (window.__lt?.dots?.()?.length || 0) > 0, null, { timeout: 20000 });
        await page.waitForTimeout(800);
        await frame.click('#netBgBtn');
        await frame.waitForSelector('#netBgMenu:not([hidden])', { timeout: 5000 });
        const g = await frame.evaluate(() => {
          const R = el => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
          const ov = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
          const menu = R(document.getElementById('netBgMenu'));
          const heading = document.querySelector('.lt1359-info h2');
          return {
            panelHeading: !!heading,
            heading: heading ? R(heading) : null,
            menu,
            menuCoversHeading: heading ? ov(menu, R(heading)) : null,
            menuCoversTitle: ov(menu, R(document.getElementById('treeTitleBtn'))),
            items: [...document.querySelectorAll('#netBgMenu .lt-bg-item')].map(b => b.textContent.trim())
          };
        });
        assert.equal(g.panelHeading, true, '넓은 화면에서 내 트리 한눈에 판 제목이 보인다');
        assert.equal(g.menuCoversHeading, false, `⋯ 메뉴가 판 제목(y ${Math.round(g.heading?.t)}~${Math.round(g.heading?.b)})을 가리지 않는다(메뉴 y ${Math.round(g.menu.t)}~${Math.round(g.menu.b)})`);
        assert.ok(g.menu.t >= g.heading.b, '메뉴는 판 제목 아래에서 열린다');
        assert.equal(g.menuCoversTitle, false, '메뉴가 지도 제목 단추를 가리지 않는다');
        assert.deepEqual(g.items, ['테마 따라가기', '종이', '밤', '사용법'], '메뉴 항목과 순서는 그대로다');
      } finally { await context.close(); }
    } finally { await browser.close(); server.close(); }
  });
}

// #2165 ①②: 남의 트리(공유 손님)에서는 요약 판 제목이 '내 트리 한눈에'가 아니고, 시간 순 이름표가 요약 판 아래에 들어가지 않는다.
for (const appTheme of ['night', 'garden']) {
  test(`#2165 1440×900 ${appTheme}: 남의 트리 판 제목은 '이 트리 한눈에'이고 시간 순 이름표가 판과 겹치지 않는다`, { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
    if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
    const ids = ['m1', 'm2', 'm3', 'm4', 'm5'];
    const titles = ['Super Shy 무대 직캠 풀영상', 'Ditto 직캠 무대 뒤풀이 현장', 'OMG 앵콜 무대 풀영상 직캠', 'Hype Boy 무대 의상 비하인드', 'Attention 마지막 인사 장면'];
    const tree = { id: 't1', title: '남의 트리 무대 모음', subject: '뉴진스', owned: false,
      moments: ids.map((id, i) => ({ id, title: titles[i], date: '2026-11-' + String(10 + i).padStart(2, '0'), emotion: '설렘', note: '공연', url: '', parentId: i ? ids[i - 1] : null })),
      edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: ids[i], to: id, reason: '이 다음 장면이 궁금해서' })) };
    const server = await serveMapHost(tree, false);
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.momentInfoOpen', '0'); } catch {} }, appTheme);
        const page = await context.newPage();
        await page.goto(base + '/__map-host.html', { waitUntil: 'load' });
        let frame = null;
        for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
        assert.ok(frame, '지도 프레임이 열린다');
        await frame.waitForFunction(() => (window.__lt?.dots?.()?.length || 0) > 0, null, { timeout: 20000 });
        await frame.waitForSelector('.lt1359-info h2', { timeout: 10000 });
        const title = await frame.evaluate(() => document.querySelector('.lt1359-info h2')?.textContent?.trim() || '');
        assert.equal(title, '이 트리 한눈에', '남의 트리에서는 판 제목이 방문 상태에 맞는다');
        await frame.click('#viewGraph');
        await page.waitForTimeout(1500);
        const g = await frame.evaluate(() => {
          const lt = window.__lt, labels = lt.labels();
          const panel = document.querySelector('.lt1359-info');
          const pr = panel?.getBoundingClientRect();
          const prect = pr ? { l: pr.left, t: pr.top, r: pr.right, b: pr.bottom } : null;
          const ov = (a, b) => !!(a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t);
          return {
            view: lt.state.view,
            panelShown: !!prect,
            labelCount: labels.length,
            covered: labels.filter(lb => ov(lb.rect, prect)).map(lb => String(lb.text || '').slice(0, 30)),
          };
        });
        assert.equal(g.view, 'time', '시간 순 보기 상태');
        assert.equal(g.panelShown, true, '요약 판이 보인다');
        assert.ok(g.labelCount > 0, '시간 순 이름표가 있다');
        assert.deepEqual(g.covered, [], `요약 판이 이름표를 덮지 않는다: ${g.covered.join(', ')}`);
      } finally { await context.close(); }
    } finally { await browser.close(); server.close(); }
  });
}

// #2165 ⑤: 시간 순 지도에서 점 중심에서 20px 위를 눌러도 같은 순간이 열리고, 가까운 점은 중심으로 누르면 각각 열린다.
test('#2165 시간 순: 점 중심에서 20px 위를 눌러도 그 순간이 열린다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const ids = ['m1', 'm2', 'm3', 'm4', 'm5'];
  const titles = ['첫 무대 직캠', '두 번째 무대 직캠', '세 번째 무대 직캠', '네 번째 무대 직캠', '다섯 번째 무대 직캠'];
  const tree = { id: 't1', title: '시간 순 시험 트리', subject: '뉴진스', owned: true,
    moments: ids.map((id, i) => ({ id, title: titles[i], date: '2026-11-' + String(10 + i).padStart(2, '0'), emotion: '설렘', note: '공연', url: '', parentId: i ? ids[i - 1] : null })),
    edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: ids[i], to: id, reason: '이 다음 장면이 궁금해서' })) };
  const server = await serveMapHost(tree, true);
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.goto(base + '/__map-host.html', { waitUntil: 'load' });
      let frame = null;
      for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
      assert.ok(frame, '지도 프레임이 열린다');
      await frame.waitForFunction(() => (window.__lt?.dots?.()?.length || 0) > 0, null, { timeout: 20000 });
      await frame.click('#viewGraph');
      await page.waitForTimeout(1500);
      const pick = await frame.evaluate(() => {
        const dots = window.__lt.dots();
        let best = null;
        for (const d of dots) {
          let minD = Infinity;
          for (const q of dots) { if (q !== d) minD = Math.min(minD, Math.hypot(d.x - q.x, d.y - q.y)); }
          if (!best || minD > best.minNeighbor) best = { ...d, minNeighbor: minD };
        }
        return best;
      });
      assert.ok(pick && pick.minNeighbor > 60, `고립된 점이 있다: ${JSON.stringify(pick)}`);
      const detailTitle = async () => frame.evaluate(() => document.getElementById('detail')?.classList.contains('open')
        ? (document.getElementById('detailTitle')?.textContent?.trim() || '') : '');
      const expectTitle = titles[ids.indexOf(pick.id)];
      await page.mouse.click(pick.x, pick.y);
      await frame.waitForFunction(() => document.getElementById('detail')?.classList.contains('open') === true, null, { timeout: 10000 });
      assert.equal(await detailTitle(), expectTitle, '점 중심을 누르면 그 순간이 열린다');
      try { await frame.click('#detailClose', { timeout: 5000 }); } catch { await frame.evaluate(() => document.getElementById('detailClose')?.click()); }
      await frame.waitForFunction(() => document.getElementById('detail')?.classList.contains('open') !== true, null, { timeout: 10000 });
      // 닫기 단추는 선택을 풀지 않는다(선택된 점을 다시 누르면 해제되는 기존 전환) — 빈 곳을 눌러 선택을 풀고 잰다.
      const clearPt = await frame.evaluate((id) => { const d = window.__lt.dots().find(x => x.id === id); return d ? { x: d.x, y: d.y + 180 } : null; }, pick.id);
      await page.mouse.click(clearPt.x, clearPt.y);
      await frame.waitForFunction(() => !window.__lt.state.selected, null, { timeout: 10000 });
      // 상세 판을 닫으면 지도가 전체 맞춤으로 돌아오며 점 자리가 애니메이션으로 움직인다 — 멈춘 뒤의 중심에서 잰다.
      let settled = null;
      for (let i = 0; i < 40 && !settled; i++) {
        const cur = await frame.evaluate((id) => { const d = window.__lt.dots().find(x => x.id === id); return d ? { x: d.x, y: d.y } : null; }, pick.id);
        await page.waitForTimeout(300);
        const again = await frame.evaluate((id) => { const d = window.__lt.dots().find(x => x.id === id); return d ? { x: d.x, y: d.y } : null; }, pick.id);
        if (cur && again && Math.abs(cur.x - again.x) < 1 && Math.abs(cur.y - again.y) < 1) settled = again;
      }
      assert.ok(settled, '상세를 닫은 뒤 점 자리가 멈춘다');
      await page.mouse.click(settled.x, settled.y - 20);
      await frame.waitForFunction(() => document.getElementById('detail')?.classList.contains('open') === true, null, { timeout: 10000 });
      assert.equal(await detailTitle(), expectTitle, '중심에서 20px 위를 눌러도 같은 순간이 열린다');
    } finally { await context.close(); }
  } finally { await browser.close(); server.close(); }
});

// #2165: 재생 단추 이름은 위쪽 '처음부터 이어 보기'·상세 '여기부터 이어 보기' 하나로 통일되고,
// 남의 트리 상세에서는 마음 줄 이름표가 '내가 남긴 마음'이 아니라 '남긴 마음'으로 보인다(내 트리는 그대로).
test('#2165 재생 단추 이름 통일과 남긴 마음 이름표(방문은 남긴 마음·내 트리는 내가 남긴 마음)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const ids = ['m1', 'm2', 'm3'];
  const tree = { id: 't1', title: '단추 이름 시험 트리', subject: '뉴진스', owned: false,
    moments: ids.map((id, i) => ({ id, title: '시험 순간 ' + (i + 1), date: '2026-11-' + String(10 + i).padStart(2, '0'), emotion: '설렘', note: '무대 뒤풀이 메모 ' + (i + 1), url: '', parentId: i ? ids[i - 1] : null })),
    edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: ids[i], to: id, reason: '이 다음 장면이 궁금해서' })) };
  const checkHost = async (own, width) => {
    const server = await serveMapHost(tree, own);
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width, height: width > 600 ? 900 : 844 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        await page.goto(base + '/__map-host.html', { waitUntil: 'load' });
        let frame = null;
        for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
        assert.ok(frame, '지도 프레임이 열린다');
        await frame.waitForFunction(() => (window.__lt?.dots?.()?.length || 0) > 0, null, { timeout: 20000 });
        await page.waitForTimeout(1000);
        const names = await frame.evaluate(() => ({
          top: document.getElementById('mapPlayBtn')?.textContent?.trim() || '',
          topAria: document.getElementById('mapPlayBtn')?.getAttribute('aria-label') || '',
        }));
        assert.equal(names.top, '▶ 처음부터 이어 보기', `${width}px ${own ? '내' : '남의'} 트리 위쪽 단추 이름`);
        assert.ok(names.topAria.startsWith('처음부터 이어 보기'), '위쪽 단추 설명도 새 이름으로 시작한다');
        await frame.evaluate(() => { const lt = window.__lt; const n = lt.nodes.find(x => x.id === 'm2'); if (n) lt.selectMoment(n, true); });
        await frame.waitForFunction(() => document.getElementById('detail')?.classList.contains('open') === true, null, { timeout: 10000 });
        const detail = await frame.evaluate(() => {
          const cin = document.getElementById('cinemaFromMoment');
          const r = cin?.getBoundingClientRect();
          return {
            label: document.getElementById('detailNoteLabel')?.textContent?.trim() || '',
            cinema: cin?.textContent?.trim() || '',
            cinemaH: r ? Math.round(r.height) : 0,
            cinemaOverflow: cin ? cin.scrollWidth - cin.clientWidth : 999,
          };
        });
        assert.equal(detail.cinema, '▶ 여기부터 이어 보기', `${width}px 상세 재생 단추 이름`);
        assert.ok(detail.cinemaH >= 44, `${width}px 상세 단추 높이 44 이상(${detail.cinemaH})`);
        assert.ok(detail.cinemaOverflow <= 1, `${width}px 상세 단추 글자가 넘치지 않는다(넘침 ${detail.cinemaOverflow}px)`);
        assert.equal(detail.label, own ? '내가 남긴 마음' : '남긴 마음', `${width}px ${own ? '내' : '남의'} 트리 마음 줄 이름표`);
      } finally { await context.close(); }
    } finally { await browser.close(); server.close(); }
  };
  await checkHost(false, 1440);
  await checkHost(true, 1440);
  await checkHost(false, 390);
});
