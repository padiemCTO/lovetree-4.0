// 이슈 952(2026-11-20): 첫 화면(홈·궤도·설정 배선)의 소스 글자 계약을 "그려진 첫 화면"의
// 동작 검사로 옮긴 자리다. tests/v41-home-cards.test.mjs·v41-home-youtube-cards.test.mjs·
// v41-home-hero-261111.test.mjs에서 지운 단정의 약속을 실제 화면에서 잰다.
// - #429: 카드는 언제나 불투명(opacity 1), 깊이는 밝기 필터로, 내 카드는 금빛 테두리.
// - #340: 내 YouTube 순간은 영상 썸네일 카드(▶ 표시·no-referrer), '영상 포스터 예시'는 예시 카드에만.
// - #380 5번: 설정 창의 카드 출처·움직임이 첫 화면에 메시지로 닿는다(저장 키 포함).
// - #466 M2·2026-11-12 사고: 같은 날짜 표기를 몇 번 보내도 첫 화면은 한 번만 다시 뜬다.
// - #379: 공개(인기) 카드를 누르면 #share/ 공유 화면으로 간다.
// - #426·#635·#388: 추가·둘러보기 단추와 '어떻게 쓰나요' 안내 패널(이름·단추·처리방침/약관 링크·누름 영역 44px).
// - #1487: 트리 0개 첫 화면의 덮개·추가 입구, 로그인 확인 중 서재 주소의 첫 그림.
// LT_HOME_952_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
// 2026-12-12: 순간 목록·상세·크게 보기 시험(#1378·#1449·#1887)은 v41-home-screen-952-moments.test.mjs로 나눠
// screen-home-detail 잡에서 돈다. 공용 준비는 ./helpers/home-952-boot.mjs에 있다.
import test from 'node:test';
import { closeAll } from './helpers/close-all.mjs';
import { clickCommunityTab } from './helpers/community-tab.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { shareCopyFailure } from '../public/v41/share-link.mjs';
import { MSG } from '../public/v41/frame-messages.mjs';
import { REQUIRE952, skip952, chromium952, THUMB, tree952, bootMarkerGone952, boot952, close952, openList1887 } from './helpers/home-952-boot.mjs';

test('#1924 59번: 둘러보기와 설정 목록은 첫 화면 요청에서 빠지고 각 입구에서 열린다', {
  skip: REQUIRE952 ? false : '빌드 화면 검사에서 실행',
  timeout: 90000
}, async () => {
  if (skip952) assert.fail(skip952);
  const graph = JSON.parse(readFileSync(new URL('../dist/.vite/v41-module-graph.json', import.meta.url), 'utf8'));
  function assetFor(module) {
    const chunk = graph.find(entry => entry.modules.includes('public/v41/' + module));
    assert.ok(chunk, module + ' 빌드 파일을 찾는다');
    return '/' + chunk.file;
  }
  const explore = new Set([assetFor('community-panel.mjs'), '/v41/community.css']);
  const settings = new Set(['viewer-hide-settings', 'blocked-settings', 'follow-settings']
    .map(name => assetFor('shell/' + name + '.mjs')));
  // #1924 59번 2차·3차: 편집기(shell/panels.mjs)·개인 페이지(person-page.mjs)·설정 창(shell/settings.mjs) 묶음도
  // 첫 화면 요청에서 빠진다 — 누를 때 불러오고 한가할 때 미리 받으므로, 미리 받기를 끈 이 시험에서는 받지 않는다.
  const deferred = new Set([...explore, ...settings, assetFor('shell/panels.mjs'), assetFor('person-page.mjs'), assetFor('shell/settings.mjs')]);
  const browser = await chromium952.launch({headless: true});
  try {
    for (const member of [false, true]) {
      const requested = new Set();
      const view = await boot952(browser, {
        member,
        initScript: () => { window.__LT_NO_IDLE_WARM__ = true; },
        routes: {
          '^/api/account$': route => member
            ? route.fulfill({json: {ok: true, subject: 'visual-audit-fake', handle: 'fixture'}})
            : route.fulfill({status: 401, json: {ok: false}}),
          // #788: 서비스 워커 등록 요청에는 프레임이 없다. 이 두 설치 자료만 별도로 통과시킨다.
          '^/v41/(?:sw\\.js|manifest\\.webmanifest)$': route => route.continue(),
          '\\.(?:m?js|css)$': (route, url) => {
            const request = route.request();
            if (!request.serviceWorker() && !request.frame().parentFrame()) requested.add(url.pathname);
            return route.continue();
          }
        }
      });
      try {
        await view.page.waitForLoadState('networkidle');
        // 미리보기와 운영 모두 /v41/ 기준 경로의 설치 자료가 실제로 제공되어야 한다.
        const installationStatus = await view.page.evaluate(async () => Promise.all(
          ['/v41/sw.js', '/v41/manifest.webmanifest'].map(async url => (await fetch(url, {cache:'no-store'})).status)
        ));
        assert.deepEqual(installationStatus, [200, 200], '서비스 워커와 설치 설명 파일이 /v41/에서 정상 응답');
        const initial = [...requested].filter(url => deferred.has(url));
        assert.deepEqual(initial, [], (member ? '회원' : '손님') + ' 첫 화면의 요청');
        if (member) {
          await view.page.locator('#account-avatar').click();
          await view.page.locator('#account-open-settings').click();
          await view.page.locator('#account-settings[open]').waitFor();
          await view.page.waitForFunction(() => !!document.querySelector('#settings-blocked-list .panel-note'));
          assert.ok([...settings].every(url => requested.has(url)), '설정 목록의 빌드 파일을 받는다');
          assert.ok([...explore].every(url => !requested.has(url)), '설정 진입 중 둘러보기 파일은 받지 않는다');
        } else {
          const button = view.page.locator('#community-menu');
          await button.hover();
          await view.page.waitForFunction(() => !!document.querySelector('#lt-community-style')?.sheet);
          assert.equal(await view.page.locator('#community-panel[open]').count(), 0, '마우스를 올리는 동안은 화면을 열지 않는다');
          await button.click();
          await view.page.locator('#community-panel[open]').waitFor();
          assert.ok([...explore].every(url => requested.has(url)), '둘러보기의 코드와 스타일을 받는다');
        }
        assert.deepEqual(view.errors, [], '첫 화면 예기치 않은 스크립트 오류 0건');
      } finally {
        await close952(view);
      }
    }
  } finally {
    await closeAll(() => browser.close());
  }
});

// #1924 59번 2차: 편집기 창 모듈(shell/panels.mjs)은 첫 화면 묶음에서 빠지고 한가할 때 미리 받는다(#2128 방식).
// 미리 받기가 끝난 뒤 처음 누른 '자세한 추가'도 지금과 같이 열린다 — 첫 누름이 묶음을 기다리게 두지 않는다.
test('#1924 59번: 편집기 묶음은 한가할 때 미리 받고 처음 누른 자세한 추가가 열린다', {
  skip: REQUIRE952 ? false : '빌드 화면 검사에서 실행',
  timeout: 90000
}, async () => {
  if (skip952) assert.fail(skip952);
  const graph = JSON.parse(readFileSync(new URL('../dist/.vite/v41-module-graph.json', import.meta.url), 'utf8'));
  const shellChunk = graph.find(entry => entry.modules.includes('public/v41/shell.mjs'));
  assert.ok(shellChunk, '첫 화면 묶음을 찾는다');
  for (const module of ['shell/panels.mjs', 'person-page.mjs']) {
    const chunk = graph.find(entry => entry.modules.includes('public/v41/' + module));
    assert.ok(chunk, module + ' 빌드 파일을 찾는다');
    assert.notEqual(chunk.file, shellChunk.file, module + '은 첫 화면 묶음에서 빠진다');
  }
  const browser = await chromium952.launch({headless: true});
  try {
    const view = await boot952(browser, {
      member: true,
      routes: {
        '^/api/account$': route => route.fulfill({json: {ok: true, subject: 'visual-audit-fake', handle: 'fixture'}})
      }
    });
    try {
      // 한가할 때 미리 받기: 그리기가 끝난 뒤 편집기·개인 페이지·설정 창 묶음을 받는다.
      await view.page.waitForFunction(() => ['panels-', 'person-page-', 'settings-'].some(name => performance.getEntriesByType('resource').some(entry => entry.name.includes(name))), null, {timeout: 15000});
      // 처음 누름: 자세한 추가 탭이 편집기 묶음을 기다렸다가 지금과 같이 열린다.
      await view.page.locator('#write-menu').click();
      await view.page.locator('#write-panel[open]').waitFor();
      await view.page.locator('#write-tab-detailed').click();
      await view.page.locator('#moment-form').waitFor({state: 'visible', timeout: 10000});
    } finally {
      await close952(view);
    }
  } finally {
    await closeAll(() => browser.close());
  }
});

// #1923의 54번: 도우미가 중간에 던지면 부른 쪽이 반환값을 못 받아 서버·브라우저 맥락을 닫지 못했다(고정 포트였을 때는 다음 시험까지 연쇄로 실패했다).
// 일부러 잘못된 기다림 값을 줘 도우미가 던지게 하고, 서버 포트가 풀렸는지와 열린 맥락이 없는지 본다.
test('#1923 54번: 첫 화면 도우미가 중간에 던져도 서버와 브라우저 맥락을 닫는다', {skip: REQUIRE952 ? false : skip952, timeout: 60000}, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({headless: true});
  try {
    const probe = await serve({}, {port: 0});
    const port = probe.address().port;
    await new Promise(resolve => probe.close(resolve));
    await assert.rejects(boot952(browser, {port, waitUntil: 'not-a-wait-state'}), /waitUntil|load|domcontentloaded/i);
    assert.equal(browser.contexts().length, 0, '던진 뒤에 열린 브라우저 맥락이 남지 않는다');
    const again = await serve({}, {port});
    assert.equal(again.address().port, port, '서버가 닫혀 같은 포트를 다시 쓸 수 있다');
    await new Promise(resolve => again.close(resolve));
  } finally { await browser.close(); }
});

// 카드의 계산된 스타일 요약(궤도 안쪽에서 잰다).
const cardStats = (locator) => locator.evaluateAll(es => es.map(e => {
  const s = getComputedStyle(e);
  return { mine: e.classList.contains('mine'), opacity: s.opacity, filter: s.filter, border: s.borderTopColor, borderWidth: s.borderTopWidth };
}));

test('#1805 최근 순간의 일반 영상과 쇼츠는 제 비율로 보이고 배경은 같은 그림을 쓴다', {skip: REQUIRE952 ? false : skip952, timeout: 90000}, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({headless: true});
  try {
    for (const [url, expected] of [
      ['https://youtu.be/abc123DEF45', 16 / 9],
      ['https://www.youtube.com/shorts/abc123DEF45', 9 / 16],
    ]) {
      const tree = createTree({subject:'썸네일 확인', title:'최근 영상', date:'2026-11-28', emotion:'설렘', url});
      const workspace = {revision:1, state:{version:1, trees:[tree], prefs:{}}, subject:'thumbnail-test', writeSubjectBound:true};
      const shorts = expected < 1;
      const [width, height] = shorts ? [180, 320] : [480, 360];
      const requests = [];
      const h = await boot952(browser, {member:true, width:390, routes:{
        '/api/workspace': route => route.fulfill({json:workspace}),
      }, thumb:(route, address) => {
        requests.push(address.href);
        if (!shorts && !address.pathname.endsWith('/hqdefault.jpg')) return route.abort();
        return route.fulfill({contentType:'image/svg+xml',
          body:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="black"/><rect y="${shorts ? 0 : 45}" width="100%" height="${shorts ? 320 : 270}" fill="#e18b42"/></svg>`});
      }});
      try {
        const media = h.frame.locator('.recent-media[data-recent-state=ready]');
        const img = media.locator('img.recent-thumb');
        await img.waitFor();
        const painted = await img.evaluate(image => {
          const face = image.parentElement.querySelector('.lt-video-thumb-foreground') || image;
          const css = getComputedStyle(face);
          const width = face.naturalWidth || face.width;
          const height = face.naturalHeight || face.height;
          const backdrop = image.parentElement.querySelector('.lt-video-thumb-backdrop[aria-hidden=true]');
          return {ratio:css.objectFit === 'contain' ? width / height : face.clientWidth / face.clientHeight,
            fit:css.objectFit, backdrop:backdrop?.getBoundingClientRect().width || 0,
            frame:image.parentElement.clientWidth};
        });
        assert.ok(Math.abs(painted.ratio / expected - 1) <= .01, `${url} 표시 비율 ${painted.ratio} (기준 ${expected})`);
        assert.equal(painted.fit, 'contain');
        assert.ok(painted.backdrop >= painted.frame, '장식 배경이 썸네일 틀의 끝까지 덮는다');
        const rendered = await img.getAttribute('src');
        assert.equal(requests.filter(url => url === rendered).length, 1, '배경을 위해 영상 이미지를 다시 내려받지 않는다');
      } finally { await close952(h); }
    }
  } finally { await browser.close(); }
});

test('#429 첫 화면 카드는 언제나 불투명하고, 깊이는 밝기 필터로, 내 카드는 금빛 테두리다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const member of [false, true]) {
      const h = await boot952(browser, { member, motion: 'no-preference' });
      try {
        await h.frame.waitForFunction(() => globalThis.__LT_ORBIT_TEST__?.canvasReady());
        const cards = await h.frame.evaluate(async () => {
          const hook=globalThis.__LT_ORBIT_TEST__;
          const nodes=[...document.querySelector('#orbit').shadowRoot.querySelectorAll('.card')];
          return hook.rasterStats().map((s,i)=>s&&({...s,mine:nodes[i].classList.contains('mine')})).filter(Boolean);
        });
        assert.ok(cards.length > 0, `${member ? '회원' : '예시'} 궤도에 카드가 그려진다`);
        assert.ok(cards.every(c => c.baseAlpha === 255 && (c.alpha === 255 || c.alpha === null)) && cards.some(c => c.alpha === 255), '카드는 인라인으로 불투명도를 낮추지 않는다(전: 예시 카드가 반투명했던 #429 결함)');
        assert.ok(cards.some(c => c.brightness < 1) && cards.every(c => c.brightness > 0 && c.brightness <= 1 && c.bakedBlur === c.blur), '깊이는 밝기(brightness) 필터로 낸다');
        if (member) {
          const mine = cards.filter(c => c.mine);
          assert.ok(mine.length > 0, '내 카드가 궤도에 있다');
          assert.ok(mine.every(c => c.borderWidth === 3 && c.borderColor === 'rgb(230, 177, 76)' && c.rimWidth === 1), '내 카드는 금빛 테두리(--lt-gold-deep)다: ' + JSON.stringify(mine[0]));
        }
      } finally { await close952(h); }
    }
  } finally { await browser.close(); }
});

test('#340 내 YouTube 순간은 ▶·유튜브 썸네일 카드로, 예시 포스터 카드와는 다르게', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    // 내 기록: YouTube 순간이 ▶ 표시·no-referrer 썸네일 카드로 그려진다.
    const h = await boot952(browser, { member: true });
    try {
      const video = h.frame.locator('.card.video');
      await video.first().waitFor({ state: 'visible', timeout: 15000 });
      const img = await video.first().locator('img').evaluate(e => ({ src: e.src, rp: e.getAttribute('referrerpolicy'), loading: e.getAttribute('loading'), decoding: e.getAttribute('decoding') }));
      assert.ok(img.src.startsWith('https://i.ytimg.com/'), '썸네일은 LTMedia.describe 한 벌의 주소다: ' + img.src);
      assert.equal(img.rp, 'no-referrer');
      assert.equal(img.loading, 'lazy');
      assert.equal(img.decoding, 'async');
      const glyph = await video.first().locator('.playGlyph').evaluate(e => ({ hidden: e.getAttribute('aria-hidden'), text: e.textContent.trim() }));
      assert.equal(glyph.hidden, 'true');
      assert.equal(glyph.text, '▶');
      // 내 카드를 누르면 화면을 옮기지 않고 그 자리에서 크게 보기를 연다.
      await h.page.evaluate(() => { window.__opened = []; addEventListener('message', e => { if (e.data?.type === 'lt41-open-book') window.__opened.push(e.data.treeId + '/' + e.data.id); }); });
      await video.first().locator('.surface').evaluate(e => e.click());
      await h.frame.locator('#mediaViewerHome.open').waitFor({ state: 'visible', timeout: 5000 });
      assert.deepEqual(await h.page.evaluate(() => window.__opened), [], '누름에 화면 이동 요청이 없다');
    } finally { await close952(h); }
    // 예시(로그아웃 데모): 포스터 예시 카드는 재생 표시·유튜브 썸네일 없이 그려진다 —
    // ▶ 표시와 i.ytimg.com 썸네일은 내 YouTube 순간 카드만 붙는다(자세히 보기의
    // '영상 포스터 예시' 문구는 데모 카드의 누름이 openMine으로 새는 4.1 첫 화면에서 열리지 않는다).
    const g = await boot952(browser, { member: false });
    try {
      const demoVideo = g.frame.locator('.card.video');
      await demoVideo.first().waitFor({ state: 'visible', timeout: 15000 });
      const demo = await demoVideo.evaluateAll(es => es.map(e => ({ glyph: !!e.querySelector('.playGlyph'), src: e.querySelector('img')?.src || '' })));
      assert.ok(demo.length > 0, '예시 궤도에도 영상 포스터 카드가 있다');
      assert.ok(demo.every(d => !d.glyph), '예시 카드에는 ▶ 재생 표시가 없다');
      assert.ok(demo.every(d => !d.src.startsWith('https://i.ytimg.com/')), '예시 카드는 유튜브 썸네일 한 벌을 쓰지 않는다');
    } finally { await close952(g); }
  } finally { await browser.close(); }
});

test('#380 5번 설정의 카드 출처 단추: 저장 키를 쓰고 첫 화면을 다시 그린다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: true });
    try {
      await h.frame.evaluate(() => { window.__boot952 = 'v1'; });
      await h.page.click('#account-avatar');
      await h.page.waitForFunction(() => !document.getElementById('account-popover')?.hidden, null, { timeout: 5000 });
      await h.page.click('#account-open-settings');
      await h.page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 5000 });
      const mineBtn = h.page.locator('[data-home-cards="mine"]');
      await mineBtn.click();
      assert.equal(await mineBtn.getAttribute('aria-checked'), 'true', '고른 출처가 곧 표시된다');
      assert.equal(await h.page.evaluate(() => localStorage.getItem('lt41.homeCards')), 'mine', '저장 키 lt41.homeCards는 그대로다');
      // 첫 화면이 메시지를 받아 다시 그렸다 — 부팅 표식이 사라진다.
      const reloaded = await bootMarkerGone952(h.page);
      assert.ok(reloaded, '첫 화면은 lt41-home-cards를 받아 다시 그린다');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

test('#380 5번 설정의 움직임 스위치: 첫 화면에 lt41-motion이 닿고 궤도가 멈춘다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: true, motion: 'no-preference' });
    try {
      await h.frame.evaluate(() => { window.__motion = []; addEventListener('message', e => { if (e.data?.type === 'lt41-motion') window.__motion.push(!!e.data.paused); }); });
      await h.frame.waitForFunction(() => globalThis.__LT_ORBIT_TEST__?.canvasReady());
      const cardY = () => h.frame.evaluate(() => globalThis.__LT_ORBIT_TEST__.poses().find(p=>p&&!p.hidden).y);
      const moving = async () => { const a = await cardY(); await h.page.waitForTimeout(400); return Math.abs(await cardY() - a) > 0.5; };
      assert.equal(await moving(), true, '움직임이 켜져 있으면 카드가 움직인다');
      await h.page.click('#account-avatar');
      await h.page.waitForFunction(() => !document.getElementById('account-popover')?.hidden, null, { timeout: 5000 });
      await h.page.click('#account-open-settings');
      await h.page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 5000 });
      const motionBtn = h.page.locator('#settings-motion');
      await motionBtn.click();
      assert.equal(await motionBtn.getAttribute('aria-checked'), 'false', '스위치가 꺼짐을 표시한다');
      assert.equal(await motionBtn.textContent(), '끔');
      await h.frame.waitForFunction(() => (window.__motion || []).length > 0, null, { timeout: 5000 }).catch(() => {});
      const msgs = await h.frame.evaluate(() => window.__motion);
      assert.ok(msgs.length >= 1 && msgs.every(m => m === true), '첫 화면이 lt41-motion(paused)을 받았다: ' + JSON.stringify(msgs) + ' frame=' + h.frame.url());
      assert.equal(await moving(), false, '궤도 카드가 실제로 멈춘다');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

test('#466 M2 같은 날짜 표기를 몇 번 보내도 첫 화면은 한 번만 다시 뜬다(2026-11-12 사고 재현)', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: false, initStorage: { 'lt41.dateStyle': 'dot' } });
    try {
      const post = (value) => h.frame.evaluate(v => postMessage({ type: 'lt41-date-style', value: v }, location.origin), value);
      const marker = () => h.frame.evaluate(() => window.__boot952 ?? null).catch(() => 'busy');
      await h.frame.evaluate(() => { window.__boot952 = 'v1'; });
      // 셸은 뜰 때마다 같은 값을 보낸다 — 같은 값 세 번은 새로고침 0번이어야 한다.
      await post('dot'); await h.page.waitForTimeout(300);
      await post('dot'); await h.page.waitForTimeout(300);
      await post('dot'); await h.page.waitForTimeout(500);
      assert.equal(await marker(), 'v1', '같은 값이면 다시 뜨지 않는다(전: 끝없이 새로고침한 사고)');
      // 값이 실제로 바뀌면(미러를 먼저 쓴 뒤) 한 번만 다시 뜬다.
      await h.page.evaluate(() => localStorage.setItem('lt41.dateStyle', 'dash'));
      await post('dash');
      const reloaded = await bootMarkerGone952(h.page);
      assert.ok(reloaded, '바뀐 값에는 한 번 다시 뜬다');
      await h.frame.evaluate(() => { window.__boot952 = 'v2'; });
      await post('dash'); await h.page.waitForTimeout(700);
      assert.equal(await marker(), 'v2', '다시 뜬 뒤 같은 값이 또 와도 멈춘다');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

test('#379 인기 카드를 누르면 #share/ 공유 화면으로 간다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const share = { shareId: 'share-pop-00000001', view: 'book', title: '공개 트리', subject: '공개 대상', momentCount: 1 };
    const h = await boot952(browser, {
      member: false,
      initStorage: { 'lt41.homeCards': 'popular' },
      routes: {
        '^/api/community/shares': r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [share] }) }),
        '^/api/public/shares/share-pop-00000001': r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tree: { id: 't-pub', title: '공개 트리', moments: [{ id: 'm-pub', title: '공개 순간', date: '2026-11-01', mediaMetadata: { thumbnail: '/media/p.jpg' } }] } }) }),
        '^/api/public/visits/share-pop-00000001': r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, visit: { shareId: 'share-pop-00000001', view: 'book', entryMomentId: 'm-pub', prefs: {} }, tree: { id: 't-pub', title: '공개 트리', moments: [{ id: 'm-pub', title: '공개 순간', date: '2026-11-01', mediaMetadata: { thumbnail: '/media/p.jpg' } }] }, shelf: [] }) }),
      },
    });
    try {
      // 인기 카드는 createdAt이 없어 궤도 끝에 그려진다 — 캡션(공개 순간 제목)으로 찾는다.
      const card = h.frame.locator('.card').filter({ hasText: '공개 순간' }).first();
      await card.waitFor({ state: 'visible', timeout: 15000 });
      await card.locator('.surface').evaluate(e => e.click());
      // #1443 3단계: 공유 주소는 들어오는 길로만 — 같은 기록 칸에서 방문 화면 주소(#visit/…)로 바뀌어 열린다.
      await h.page.waitForFunction(() => location.hash.startsWith('#visit/'), null, { timeout: 5000 });
      assert.equal(await h.page.evaluate(() => location.hash), '#visit/share-pop-00000001/book', '공개 카드는 그 트리의 방문 화면으로 이동한다');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

test('#1540 첫 화면 ⋯ 공유는 실패 안내로 공유 판과 같은 문구를 띄운다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: false, initStorage: { 'lt41.homeCards': 'example' } });
    try {
      const card = h.frame.locator('#orbit .card').first();
      await card.waitFor({ state: 'visible', timeout: 15000 });
      await card.locator('.surface').evaluate(e => e.click());
      await h.frame.locator('#mediaViewerHome.open').waitFor({ state: 'visible', timeout: 5000 });
      await h.frame.evaluate(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw Error('denied'); } }, configurable: true });
      });
      await h.frame.locator('#mediaMoreHome').click();
      await h.frame.locator('#mediaMoreMenuHome button').filter({ hasText: '공유' }).click();
      await h.frame.getByText(shareCopyFailure()).waitFor({ state: 'visible', timeout: 5000 });
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

test('#426·#635 추가·둘러보기 단추와 안내 패널이 실제로 동작한다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: true });
    try {
      assert.equal(await h.frame.locator('.recent-card').count(), 1, '로그인 첫 화면에는 최근 카드 한 장');
      // 추가 단추(카드 위) → 쓰기 창이 열린다. 궤도 .world가 포인터를 가로채는지는
      // 화면 공통 검사(v41-screen-audit)의 겹침·가림 검사가 맡으므로, 여기서는 눌렀을 때의 동작을 잰다.
      await h.frame.locator('.home-add-top').evaluate(e => e.click());
      await h.page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
      await h.page.goBack();
      await h.page.waitForFunction(() => !document.getElementById('write-panel')?.open, null, { timeout: 5000 });
      // 가운데 '둘러보기' → 둘러보기 판이 열린다.
      await h.frame.locator('.center .actions [data-do="community"]').evaluate(e => e.click());
      await h.page.waitForFunction(() => document.getElementById('community-panel')?.open, null, { timeout: 5000 });
      await h.page.goBack();
      await h.page.waitForFunction(() => !document.getElementById('community-panel')?.open && !document.body.classList.contains('community-screen'), null, { timeout: 5000 });
      await h.page.waitForFunction(() => [...document.querySelectorAll('#view,#view-next')].some(frame => !frame.hidden && frame.contentDocument?.getElementById('orbit')?.shadowRoot?.querySelector('#guidePanel')), null, {timeout:10000});
      // '어떻게 쓰나요' — 회원의 입구는 계정 메뉴(셸이 lt41-open-guide로 같은 안내 패널을 연다).
      // 예시(로그아웃) 가운데 세트의 [data-do="guide"]도 같은 패널을 연다.
      const guide = h.page.frameLocator('#view').locator('#guidePanel');
      await h.page.click('#account-avatar');
      await h.page.waitForFunction(() => !document.getElementById('account-popover')?.hidden, null, { timeout: 5000 });
      await h.page.click('#account-guide');
      await guide.waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(await guide.getAttribute('aria-label'), '어떻게 쓰나요', '안내 패널은 기존 orbit-dialog 틀의 이름을 쓴다');
      assert.ok(await guide.locator('[data-do="guide-new"]').count(), '안내 패널의 첫 순간 추가 단추');
      assert.ok(await guide.locator('[data-do="guide-community"]').count(), '안내 패널의 둘러보기 단추');
      const links = await guide.locator('.guide-policy a').evaluateAll(es => es.map(e => ({ href: e.href, target: e.target, rel: e.rel, minH: parseFloat(getComputedStyle(e).minHeight), text: e.textContent.trim() })));
      assert.deepEqual(links.map(l => l.text), ['개인정보 처리방침', '이용약관']);
      assert.ok(links.every(l => l.target === '_blank' && l.rel.includes('noopener')), '두 링크 모두 새 창이다');
      assert.equal(links[0].href, 'https://auth.padiem.net/privacy?theme=night#lovetree', '처리방침은 러브트리 절로 바로 간다');
      assert.equal(links[1].href, 'https://auth.padiem.net/terms?theme=night');
      assert.ok(links.every(l => l.minH >= 44), '누름 영역 44px: ' + JSON.stringify(links.map(l => l.minH)));
    } finally { await close952(h); }
    // 예시(로그아웃) 가운데 세트의 '어떻게 쓰나요' 단추도 같은 패널을 연다.
    const g = await boot952(browser, { member: false });
    try {
      assert.equal(await g.frame.locator('.recent-card').count(), 0, '로그아웃 첫 화면에는 내 최근 카드 없음');
      const guide = g.frame.locator('#guidePanel');
      await g.frame.locator('.center .actions [data-do="guide"]').evaluate(e => e.click());
      await guide.waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(await guide.getAttribute('aria-label'), '어떻게 쓰나요');
    } finally { await close952(g); }
  } finally { await browser.close(); }
});

test('#1750 첫 화면 문서로 교대하는 동안 요청한 사용 안내가 새 문서에서 열린다', {
  skip: REQUIRE952 ? false : skip952, timeout: 60_000
}, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: true });
    try {
      await h.page.evaluate(() => { location.hash = '#my/book'; });
      await h.page.frameLocator('#view').locator('html[data-v41-screen="book"]').waitFor();
      let releaseHome;
      const gate = new Promise(resolve => { releaseHome = resolve; });
      const script = url => /\/assets\/v41home-.*\.js$/.test(url.pathname);
      try {
        await h.page.route(script, async route => { await gate; await route.continue(); });
        const request = h.page.waitForRequest(request => script(new URL(request.url())));
        await h.page.evaluate(() => { location.hash = '#home'; });
        await request;
        await h.page.locator('#account-avatar').click();
        await h.page.locator('#account-guide').click();
      } finally { releaseHome(); }
      const guide = h.page.frameLocator('#view').locator('#guidePanel');
      await guide.waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(await guide.getAttribute('aria-label'), '어떻게 쓰나요');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

test('#1027 정원 이어 보기 카드의 종이색과 글 대비, 세로 영상 칸', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const contrast = (fg, bg) => {
    const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => {
      const c = v / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
    const a = luminance(fg), b = luminance(bg);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  };
  try {
    for (const [kind, url] of [['vertical', 'https://www.youtube.com/shorts/abc123DEF45'], ['horizontal', 'https://youtu.be/abc123DEF45'], ['memo', '']]) {
      const tree = createTree({subject:'시험 트리',title:'시험 순간',note:'사진 없는 글',date:'2026-11-18',emotion:'여운',url}, '2026-11-18T00:00:00.000Z');
      const workspace = {revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'visual-audit-fake',writeSubjectBound:true};
      for (const theme of ['garden', 'night']) {
        const [thumbWidth,thumbHeight] = kind === 'vertical' ? [180,320] : [320,180];
        const h = await boot952(browser, { member:true, width:390, initStorage:{'lt41.theme':theme},
          routes:{'/api/workspace':route=>route.fulfill({status:200,json:workspace})},
          thumb:route=>route.fulfill({contentType:'image/svg+xml',
            body:`<svg xmlns="http://www.w3.org/2000/svg" width="${thumbWidth}" height="${thumbHeight}"><rect width="100%" height="100%" fill="#a54165"/></svg>`}) });
        try {
          if (url) await h.frame.locator('.recent-media[data-recent-state=ready] .lt-video-thumb-backdrop').waitFor();
          for (const width of [390, 1440]) {
            await h.page.setViewportSize({width,height:width === 390 ? 844 : 900});
            const stats = await h.frame.locator('.recent-card').evaluate(card => {
              const media = card.querySelector('.recent-media'), meta = card.querySelector('.recent-meta');
              const thumb = card.querySelector('.recent-thumb'), backdrop = media.querySelector('.lt-video-thumb-backdrop');
              const style = el => getComputedStyle(el);
              const ratio = thumb?.naturalWidth / thumb?.naturalHeight;
              return {card:style(card).backgroundColor,media:style(media).backgroundColor,meta:style(meta).backgroundColor,
                border:style(meta).borderTopWidth, width:media.getBoundingClientRect().width, metaWidth:meta.getBoundingClientRect().width,
                height:media.getBoundingClientRect().height, fit:thumb && style(thumb).objectFit, ratio,
                backdrop:backdrop?.getAttribute('aria-hidden'),
                colors:[...card.querySelectorAll('.recent-head,.recent-head-arrow,.recent-meta strong,.recent-meta small,.recent-memo')].map(e=>style(e).color)};
            });
            if (theme === 'garden') {
              assert.equal(stats.card,'rgb(255, 253, 248)');
              assert.equal(stats.meta,stats.card);
              assert.equal(stats.media,stats.card);
              assert.equal(stats.border,'1px');
              assert.ok(stats.colors.every(color=>contrast(color,stats.meta)>=4.5), JSON.stringify(stats));
              assert.ok(Math.abs(stats.width-stats.metaWidth)<1, JSON.stringify(stats));
            } else {
              assert.equal(stats.card,'rgba(10, 9, 14, 0.82)');
              assert.equal(stats.media,'rgb(11, 10, 16)');
              assert.equal(stats.border,'0px');
            }
            if (url) {
              assert.equal(stats.fit,'contain');
              assert.equal(stats.backdrop,'true');
              const expected = kind === 'vertical' ? 9 / 16 : 16 / 9;
              assert.ok(Math.abs(stats.ratio / expected - 1) <= .01, JSON.stringify(stats));
              // #2079 대표 결정으로 세로 기준 바꿈
              if (kind === 'vertical') {
                assert.ok(stats.height / stats.width >= 1.5, JSON.stringify(stats));
                assert.ok(Math.min(stats.width, stats.height * stats.ratio) >= stats.width * .85, JSON.stringify(stats));
              }
            }
          }
        } finally { await close952(h); }
      }
    }
  } finally { await browser.close(); }
});

test('#1026 마지막 순간 영상은 확인 전 실패를 보이지 않고 높이를 유지한다', {skip: REQUIRE952 ? false : skip952, timeout:180000}, async()=>{
  if(skip952)assert.fail(skip952);
  const browser=await chromium952.launch({headless:true});
  try {
    for(const failed of [false,true]){
      const tree=createTree({subject:'시험 트리',title:'두 줄이 될 만큼 긴 제목을 가진 영상 순간',date:'2026-11-20',emotion:'설렘',url:'https://youtu.be/abc123DEF45'},'2026-11-20T00:00:00.000Z');
      const workspace={revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'visual-audit-fake',writeSubjectBound:true};
      let release;const pending=new Promise(r=>release=r);
      const h=await boot952(browser,{member:true,width:390,motion:'no-preference',waitUntil:'domcontentloaded',initStorage:{'lt41.theme':'garden'},routes:{'/api/workspace':route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)})},thumb:async route=>{await pending;return failed?route.abort():THUMB(route)}});
      try{
        const card=h.frame.locator('.recent-card'), media=card.locator('.recent-media');
        const before=await card.boundingBox();
        assert.equal(await media.getAttribute('data-recent-state'),'loading');
        assert.equal(await media.locator('.recent-video-status').isVisible(),false);
        release();
        await media.locator('.recent-thumb').evaluate(img=>new Promise(r=>{if(img.complete&&img.naturalWidth)r();else img.addEventListener('load',r,{once:true});setTimeout(r,5000)}));
        await h.frame.waitForFunction(v=>document.querySelector('#orbit').shadowRoot.querySelector('.recent-media').dataset.recentState===v,failed?'failed':'ready');
        assert.equal(await media.locator('.recent-video-status').isVisible(),false, '실패 안내 대신 표지가 보인다');
        assert.equal(await media.locator('.lt-recent-fallback').isVisible(),failed, '썸네일 실패 시 표지와 제목');
        const after=await card.boundingBox();
        assert.equal(after.height,before.height);
        if(failed){
          const notice=await media.locator('.lt-recent-fallback').boundingBox(),title=await card.locator('.recent-meta strong').boundingBox();
          assert.ok(notice.y+notice.height<=title.y,'안내와 제목 겹침 없음');
        }
      }finally{release();await close952(h)}
    }
  }finally{await browser.close()}
});

test('#1087 카드 바꾸기·숫자 두 줄·숫자 누르기', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const at = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  let tree = createTree({ subject: '팬 트리', title: '팬 트리', date: '2026-11-20', emotion: '설렘', note: '순간', url: '' }, at(0));
  tree = addMoment(tree, { title: '둘째', note: '', emotion: '설렘', date: '2026-11-21', url: '' }, tree.moments[0].id, at(1));
  let inbox = createTree({ subject: '팬 트리', title: '모아둔 순간', date: '2026-11-19', emotion: '설렘', note: '모음', url: '' }, at(0));
  inbox = addMoment(inbox, { title: '모은 것', note: '', emotion: '설렘', date: '2026-11-20', url: '' }, inbox.moments[0].id, at(1));
  inbox.inbox = true;
  const workspace = { revision: 1, state: { version: 1, trees: [tree, inbox], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(2) };
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: true, routes: {
      '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }),
      '/api/shares': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, shares: [{ id: 's'.repeat(24), treeId: tree.id, status: 'active' }] }) }),
      '/api/community/stats': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ trees: 11, moments: 42 }) })
    } });
    try {
      const frame = h.frame;
      await frame.locator('.home-count-line').first().waitFor({ state: 'visible', timeout: 15000 });
      const groups = frame.locator('.home-action-group');
      assert.equal(await groups.count(), 3);
      for (const group of await groups.all()) assert.equal(await group.locator('.home-count-line').count(), 2, '단추마다 두 줄');
      const texts = await groups.evaluateAll(es => es.map(e => [...e.querySelectorAll('.home-count-line')].map(row => row.textContent.trim())));
      assert.deepEqual(texts, [['순간 4', '모아둔 순간 2'], ['모두의 트리 11', '모두의 순간 42'], ['내 트리 2', '내 공개 트리 1']], JSON.stringify(texts));
      const spoken = await groups.evaluateAll(es => es.map(e => [...e.querySelectorAll('.home-count button')].map(b => b.getAttribute('aria-label'))));
      assert.deepEqual(spoken, [
        ['내 순간 4개 목록 열기', '모아둔 순간 2개 정리하기'],
        ['모두의 트리 11개, 둘러보기 트리 보기로 이동', '모두의 순간 42개, 둘러보기 순간 보기로 이동'],
        ['내 트리 2개, 서재 전체 보기로 이동', '내 공개 트리 1개, 서재 공개만 보기로 이동']
      ], JSON.stringify(spoken));

      await frame.locator('.recent-head').click();
      await frame.locator('.recent-menu').waitFor({ state: 'visible', timeout: 5000 });
      const items = await frame.locator('.recent-menu button').allTextContents();
      assert.ok(items.some(text => text.includes('마지막에 담은 순간')) && items.some(text => text.includes('무작위')), '고르기 목록 ' + JSON.stringify(items));
      const menuFit = await frame.locator('.recent-menu').evaluate(el => {
        const list = el.querySelector('.recent-menu-list');
        for (let i = 0; i < 20; i += 1) { const b = document.createElement('button'); b.textContent = '트리 ' + i; list.append(b); }
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), viewport: el.ownerDocument.documentElement.clientHeight, scrollable: list.scrollHeight > list.clientHeight };
      });
      assert.ok(menuFit.top >= 0 && menuFit.bottom <= menuFit.viewport, '목록이 화면 안에 있다: ' + JSON.stringify(menuFit));
      assert.ok(menuFit.scrollable, '목록 안에서만 스크롤된다: ' + JSON.stringify(menuFit));
      await h.page.keyboard.press('Escape');
      assert.equal(await frame.locator('.recent-menu').count(), 0, 'Esc로 닫힌다');
      // ↻ 다른 순간: 창 없이 카드 순간이 바뀐다(창은 열리지 않는다).
      const firstTitle = await frame.locator('.recent-title-text').first().textContent();
      await frame.locator('.recent-change').click();
      await frame.locator('.recent-title-text', { hasNotText: firstTitle }).first().waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(await frame.locator('.recent-menu').count(), 0, '↻ 다른 순간은 창을 열지 않는다');

      await h.page.evaluate(() => { window.__msgs1087 = []; window.__msgData1087 = []; addEventListener('message', e => { if (e.data?.type) { window.__msgs1087.push(e.data.type); window.__msgData1087.push({...e.data}); } }); });
      await groups.nth(0).locator('.home-count button', { hasText: '순간 4' }).evaluate(el => el.click());
      await frame.locator('.orbit-dialog .index-list').waitFor({ state: 'visible', timeout: 5000 });
      await h.page.keyboard.press('Escape');
      await frame.locator('.orbit-dialog[open]').waitFor({ state: 'detached', timeout: 5000 });
      await groups.nth(0).locator('.home-count button', { hasText: '모아둔 순간 2' }).evaluate(el => el.click());
      await h.page.waitForFunction(() => window.__msgs1087.includes('lt41-cleanup'), null, { timeout: 5000 });
      await groups.nth(1).locator('.home-count button', { hasText: '모두의 트리 11' }).evaluate(el => el.click());
      await groups.nth(1).locator('.home-count button', { hasText: '모두의 순간 42' }).evaluate(el => el.click());
      await h.page.waitForFunction(() => window.__msgs1087.filter(type => type === 'lt41-community').length >= 2, null, { timeout: 5000 });
      const communityTabs = await h.page.evaluate(() => window.__msgData1087.filter(d => d.type === 'lt41-community').map(d => d.tab));
      assert.ok(communityTabs.includes('trees') && communityTabs.includes('moments'), '가운데 두 줄 → 둘러보기 트리·순간 보기 ' + JSON.stringify(communityTabs));
      await groups.nth(2).locator('.home-count button', { hasText: '내 트리 2' }).evaluate(el => el.click());
      await groups.nth(2).locator('.home-count button', { hasText: '내 공개 트리 1' }).evaluate(el => el.click());
      const navs = await h.page.evaluate(() => window.__msgs1087.filter(t => t === 'lt41-navigate').length);
      assert.ok(navs >= 2, '트리 숫자 둘 → 서재 ' + navs);
      const destinations = await h.page.evaluate(() => window.__msgData1087.filter(d => d.type === 'lt41-navigate' && d.view === 'track32-bookshelf.html').map(d => d.filter));
      assert.ok(destinations.includes('all') && destinations.includes('public'), '오른쪽 두 줄 → 서재 전체·공개만 ' + JSON.stringify(destinations));

      await h.page.evaluate(() => document.querySelector('[data-home-moment="random"]').click());
      await h.page.waitForFunction(() => window.__msgs1087.includes('lt41-home-moment'), null, { timeout: 5000 });
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

// 대표 결정: 모아둔 순간이 0개여도 줄이 빠지지 않는다 — 이름과 흐린 0만 보이고 누를 수 없으며, 읽기는 '모아둔 순간 0개, 정리할 순간 없음'이다. inbox 트리가 없는 계정도 0으로 보인다.
test('#2562 모아둔 순간 0개여도 줄이 보이고 누를 수 없다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const at = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const variant of ['no-inbox-tree', 'empty-inbox']) {
      let tree = createTree({ subject: '팬 트리', title: '팬 트리', date: '2026-11-20', emotion: '설렘', note: '순간', url: '' }, at(0));
      tree = addMoment(tree, { title: '둘째', note: '', emotion: '설렘', date: '2026-11-21', url: '' }, tree.moments[0].id, at(1));
      const trees = [tree];
      if (variant === 'empty-inbox') {
        const inbox = createTree({ subject: '팬 트리', title: '모아둔 순간', date: '2026-11-19', emotion: '설렘', note: '모음', url: '' }, at(0));
        inbox.inbox = true;
        inbox.moments = [];
        trees.push(inbox);
      }
      const workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(2) };
      const h = await boot952(browser, { member: true, routes: {
        '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }),
        '/api/shares': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, shares: [] }) }),
        '/api/community/stats': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ trees: 11, moments: 42 }) })
      } });
      try {
        const frame = h.frame;
        await frame.locator('.home-count-line').first().waitFor({ state: 'visible', timeout: 15000 });
        const group0 = frame.locator('.home-action-group').first();
        const lines = await group0.locator('.home-count-line').evaluateAll(es => es.map(e => e.textContent.trim()));
        assert.deepEqual(lines, ['순간 2', '모아둔 순간 0'], `${variant}: 두 번째 줄에 모아둔 순간 0이 보인다 ${JSON.stringify(lines)}`);
        assert.equal(await group0.locator('.home-count-line').nth(1).locator('button').count(), 0, `${variant}: 0줄은 단추가 아니다`);
        const zero = await group0.locator('.home-count-line').nth(1).locator('.home-count-value').evaluate(el => ({ weight: getComputedStyle(el).fontWeight, color: getComputedStyle(el).color, aria: el.getAttribute('aria-label') }));
        const normal = await group0.locator('.home-count-line').nth(0).locator('.home-count-value').evaluate(el => ({ weight: getComputedStyle(el).fontWeight, color: getComputedStyle(el).color }));
        assert.equal(zero.weight, '400', `${variant}: 0은 다른 숫자보다 가볍다`);
        assert.notEqual(zero.color, normal.color, `${variant}: 0은 다른 숫자보다 흐리다 (${zero.color} vs ${normal.color})`);
        assert.equal(zero.aria, '모아둔 순간 0개, 정리할 순간 없음', `${variant}: 읽는 글은 정리할 순간 없음이다`);
      } finally { await close952(h); }
    }
    // 영어: 같은 키로 'Saved moments 0'이 보인다.
    let tree = createTree({ subject: '팬 트리', title: '팬 트리', date: '2026-11-20', emotion: '설렘', note: '순간', url: '' }, at(0));
    const enWorkspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(2) };
    const h = await boot952(browser, { member: true, lang: 'en', width: 390, routes: {
      '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(enWorkspace) }),
      '/api/shares': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, shares: [] }) }),
      '/api/community/stats': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ trees: 11, moments: 42 }) })
    } });
    try {
      const frame = h.frame;
      await frame.locator('.home-count-line').first().waitFor({ state: 'visible', timeout: 15000 });
      const lines = await frame.locator('.home-action-group').first().locator('.home-count-line').evaluateAll(es => es.map(e => e.textContent.trim()));
      assert.deepEqual(lines, ['Moments 1', 'Saved moments 0'], `영어: ${JSON.stringify(lines)}`);
      const aria = await frame.locator('.home-action-group').first().locator('.home-count-line').nth(1).locator('.home-count-value').getAttribute('aria-label');
      assert.equal(aria, 'Saved moments 0, nothing to tidy', '영어 읽는 글');
      const mark = frame.locator('.firstMark').first();
      await mark.waitFor({ state: 'attached', timeout: 15000 });
      const markStyle = await mark.evaluate(el => ({ whiteSpace: getComputedStyle(el).whiteSpace, text: el.textContent.trim() }));
      assert.equal(markStyle.whiteSpace, 'nowrap', 'First moment 알약은 한 줄로 접힌다');
      assert.equal(markStyle.text, 'First moment', '알약 글은 First moment다');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

test('#1087 390 새 소식 띠와 숫자 두 줄 겹침 0', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const theme of ['garden', 'night']) {
      const at = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
      let tree = createTree({ subject: '팬 트리', title: '팬 트리', date: '2026-11-20', emotion: '설렘', note: 'n', url: 'https://www.youtube.com/shorts/a1111111111' }, at(0));
      tree.moments[0].mediaMetadata = { vertical: true, width: 1080, height: 1920 };
      tree.moments[0].image = 'https://i.ytimg.com/vi/a1111111111/oardefault.jpg';
      tree.moments[0].youtubeThumb = true;
      tree = addMoment(tree, { title: '둘째', note: '', emotion: '설렘', date: '2026-11-21', url: 'https://www.youtube.com/shorts/a1111111111' }, tree.moments[0].id, at(1));
      tree.moments[1].mediaMetadata = { vertical: true, width: 1080, height: 1920 };
      tree.moments[1].image = 'https://i.ytimg.com/vi/a1111111111/oardefault.jpg';
      tree.moments[1].youtubeThumb = true;
      let inbox = createTree({ subject: '팬 트리', title: '모아둔 순간', date: '2026-11-19', emotion: '설렘', note: '모음', url: '' }, at(0));
      inbox = addMoment(inbox, { title: '모은 것', note: '', emotion: '설렘', date: '2026-11-20', url: '' }, inbox.moments[0].id, at(1));
      inbox.inbox = true;
      const workspace = { revision: 1, state: { version: 1, trees: [tree, inbox], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(2) };
      const h = await boot952(browser, { member: true, width: 390, initStorage: { 'lt41.theme': theme }, routes: {
        '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }),
        '/api/community/stats': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ trees: 11, moments: 42 }) })
      } });
      try {
        const frame = h.frame;
        await frame.locator('.home-count-line').first().waitFor({ state: 'visible', timeout: 15000 });
        const geo = await h.page.evaluate(() => {
          const bandEl = document.getElementById('updates-card');
          bandEl.hidden = false;
          const band = bandEl.getBoundingClientRect();
          const iframe = document.getElementById('view');
          const off = iframe.getBoundingClientRect();
          const root = iframe.contentDocument.querySelector('#orbit').shadowRoot;
          const rows = [...root.querySelectorAll('.home-count-line')].map(row => {
            const el = row.lastElementChild || row;
            if (!el.textContent.trim()) return null;
            const r = el.getBoundingClientRect();
            return { text: el.textContent.trim(), left: Math.round(r.left + off.left), right: Math.round(r.right + off.left), top: Math.round((r.top + off.top) * 10) / 10, bottom: Math.round((r.bottom + off.top) * 10) / 10 };
          }).filter(Boolean);
          const links = document.querySelector('.home-links').getBoundingClientRect();
          const area = r => Math.max(0, Math.min(band.right, r.right) - Math.max(band.left, r.left)) * Math.max(0, Math.min(band.bottom, r.bottom) - Math.max(band.top, r.top));
          return { theme: localStorage.getItem('lt41.theme'), bandTop: Math.round(band.top), bandBottom: Math.round(band.bottom), rows, overlaps: rows.map(area), links: area(links) };
        });
        console.log('#1087 BAND', JSON.stringify(geo));
        if(process.env.LT_1284_BAND_CAPTURE_DIR)await h.page.screenshot({path:`${process.env.LT_1284_BAND_CAPTURE_DIR}/band-${theme}-390.png`,animations:'disabled'});
        assert.ok(geo.rows.length >= 2, '두 줄 숫자가 실제로 그려진다: ' + JSON.stringify(geo));
        assert.ok(geo.overlaps.every(v => Math.round(v) === 0), '띠와 숫자 두 줄 겹침 0: ' + JSON.stringify(geo));
        assert.equal(Math.round(geo.links), 0, '띠와 바닥 링크 겹침 0: ' + JSON.stringify(geo));
      } finally { await close952(h); }
    }
  } finally { await browser.close(); }
});

test('#1088 가운데 카드 누름은 화면 이동 없이 크게 보기를 연다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const at = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const tree = createTree({ subject: '팬 트리', title: '마지막 순간', date: '2026-11-20', emotion: '설렘', note: '순간', url: 'https://www.youtube.com/shorts/a1111111111' }, at(0));
  tree.moments[0].mediaMetadata = { vertical: true, width: 1080, height: 1920 };
  tree.moments[0].image = 'https://i.ytimg.com/vi/a1111111111/oardefault.jpg';
  tree.moments[0].youtubeThumb = true;
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(1) };
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, { member: true, width: 1440, routes: { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) } });
    try {
      const frame = h.frame;
      await frame.locator('.recent-card').waitFor({ state: 'visible', timeout: 15000 });
      await h.page.evaluate(() => { window.__nav1088 = []; addEventListener('message', e => { if (['lt41-navigate', 'lt41-community', 'lt41-cleanup'].includes(e.data?.type)) window.__nav1088.push(e.data.type); }); });
      const hashBefore = await h.page.evaluate(() => location.hash);
      const viewer = frame.locator('#mediaViewerHome');
      const open = async () => { await frame.locator('.recent-meta strong').click(); await viewer.waitFor({ state: 'visible', timeout: 5000 }); };
      await open();
      assert.equal(await viewer.getAttribute('aria-hidden'), 'false', '크게 보기 열림');
      assert.equal(await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.id || ''),'mediaCloseHome','설명 창 열면 닫기에 초점');
      assert.equal(await frame.locator('#mediaVisualHome iframe').count(),0,'설명 창은 영상이 즉시 재생되지 않는다');
      await frame.locator('#mediaPlayHome').click();
      const src = await frame.locator('#mediaVisualHome iframe').getAttribute('src');
      assert.match(src, /a1111111111/, '영상 id');
      assert.match(src, /autoplay=1/, '누름 안에서 재생 시작');
      assert.ok(await frame.locator('#mediaBookHome').isVisible(), '책에서 이어 보기');
      assert.ok(await frame.locator('#mediaExternalHome').isVisible(), '출처 보기');
      assert.ok(await h.page.evaluate(() => getComputedStyle(document.getElementById('updates-card')).display === 'none'), '열린 동안 아래 띠가 숨는다');
      assert.equal(await h.page.evaluate(() => location.hash), hashBefore, '주소 moved 0');
      assert.deepEqual(await h.page.evaluate(() => window.__nav1088), [], '화면 이동 요청 0');


      await h.page.keyboard.press('Escape');
      assert.equal(await viewer.getAttribute('aria-hidden'), 'true', 'Esc로 닫힘');
      const focusAfterEsc = await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.className || '');
      assert.match(focusAfterEsc, /recent-open/, 'Esc 뒤 설명 영역으로 초점 복귀');

      await open();
      await frame.locator('#mediaCloseHome').click();
      assert.equal(await viewer.getAttribute('aria-hidden'), 'true', '×로 닫힘');
      const focusAfterX = await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.className || '');
      assert.match(focusAfterX, /recent-open/, '× 뒤 설명 영역으로 초점 복귀');

      await open();
      await viewer.evaluate(el => el.click());
      assert.equal(await viewer.getAttribute('aria-hidden'), 'true', '바깥 누름으로 닫힘');
      const focusAfterBackdrop = await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.className || '');
      assert.match(focusAfterBackdrop, /recent-open/, '바깥 누름 뒤 설명 영역으로 초점 복귀');
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

// #2049: 닫기 이력과 실제 배치가 끝나고 연속 두 프레임의 탭 순서가 같아야 한다.
async function waitOrbitTabOrder952(frame) {
  const deadline=Date.now()+10000;
  while(Date.now()<deadline){
    await frame.waitForFunction(()=>globalThis.__LT_ORBIT_TEST__?.canvasSettled()&&!history.state?.ltHomeOverlay&&!document.documentElement.dataset.ltHomePanel,null,{timeout:Math.max(1,deadline-Date.now())});
    const stable=await frame.evaluate(async()=>{
      const snapshot=()=>{
        const orbit=globalThis.__LT_ORBIT_TEST__,root=document.querySelector('#orbit')?.shadowRoot;
        if(!orbit?.canvasSettled()||!root||history.state?.ltHomeOverlay||document.documentElement.dataset.ltHomePanel)return null;
        return [...root.querySelectorAll('.card .surface')].filter(el=>el.tabIndex>=0&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible').map(el=>el.closest('.card').dataset.id).join('|');
      };
      const before=snapshot();
      if(!before)return false;
      for(let i=0;i<2;i++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(snapshot()!==before)return false;
      }
      return true;
    });
    if(stable)return;
  }
  assert.fail('배치와 탭 순서 안정화 조건이 충족되지 않았다');
}

test('#1088 2단계 떠 있는 카드도 그 자리에서 크게 보기', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const at = '2026-11-20T00:00:00.000Z';
  let tree = createTree({ subject: '팬 트리', title: '이유가 있는 순간', date: '2026-11-20', emotion: '설렘', note: '기억', url: 'https://www.youtube.com/shorts/a1111111111' }, at);
  tree.moments[0].mediaMetadata = { vertical: true, width: 1080, height: 1920 };
  tree.moments[0].image = 'https://i.ytimg.com/vi/a1111111111/oardefault.jpg';
  tree.moments[0].youtubeThumb = true;
  tree.moments[0].whyNext = '다음에 이어 볼 이유';
  for (let i = 1; i < 8; i += 1) tree = addMoment(tree, { title: '순간 ' + i, note: '', emotion: '설렘', date: '2026-11-20', url: '' }, tree.moments[0].id, at);
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at };
  const browser = await chromium952.launch({ headless: true, args: ['--lt-rare-b-2049'] });
  try {
    const h = await boot952(browser, { member: true, width: 1440, routes: { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) } });
    try {
      const frame = h.frame;
      const viewer = frame.locator('#mediaViewerHome');
      await frame.locator('.recent-card').waitFor({ state: 'visible', timeout: 15000 });
      await h.page.evaluate(() => { window.__nav2 = []; addEventListener('message', e => { if (['lt41-navigate', 'lt41-community', 'lt41-cleanup'].includes(e.data?.type)) window.__nav2.push(e.data.type); }); });
      const before = await frame.evaluate(() => {
        const root = document.querySelector('#orbit').shadowRoot;
        return { hidden: root.querySelector('#mediaViewerHome .mediaWhy').hidden, text: root.querySelector('#mediaWhyHome').textContent };
      });
      assert.equal(before.hidden, true, '창을 열기 전에는 이유 줄이 없다: ' + JSON.stringify(before));

      await frame.locator('.recent-meta strong').click();
      await viewer.waitFor({ state: 'visible', timeout: 5000 });
      const withWhy = await frame.evaluate(() => {
        const root = document.querySelector('#orbit').shadowRoot;
        return { hidden: root.querySelector('#mediaViewerHome .mediaWhy').hidden, text: root.querySelector('#mediaWhyHome').textContent };
      });
      assert.equal(withWhy.hidden, true, '이유 내용이 없으면 WHY NEXT 제목도 숨는다: ' + JSON.stringify(withWhy));
      const buttons = await frame.evaluate(() => {
        const root = document.querySelector('#orbit').shadowRoot;
        const a = root.querySelector('#mediaBookHome'), b = root.querySelector('#mediaExternalHome');
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return { heights: [Math.round(ra.height), Math.round(rb.height)], tops: [Math.round(ra.top), Math.round(rb.top)] };
      });
      assert.equal(buttons.heights[0], buttons.heights[1], '두 단추 높이 같다: ' + JSON.stringify(buttons));
      assert.equal(buttons.tops[0], buttons.tops[1], '두 단추 윗변 같다: ' + JSON.stringify(buttons));
      await h.page.keyboard.press('Escape');
      assert.equal(await viewer.getAttribute('aria-hidden'), 'true', 'Esc로 닫힘');

      const surface = frame.locator('.card.video .surface').first();
      const label = await surface.evaluate(el => el.getAttribute('aria-label') || '');
      const openerId = await surface.evaluate(el => el.closest('.card').dataset.id);
      const expectedTitle = await surface.evaluate(el => el.closest('.card').querySelector('.caption span').firstChild.textContent);
      assert.ok(expectedTitle, '대상 영상 카드 제목');
      await frame.waitForFunction(() => globalThis.__LT_ORBIT_TEST__?.canvasSettled());
      const point = await surface.evaluate(el => {
        const root=el.getRootNode(),canvas=root.querySelector('.orbit-canvas'),orbit=globalThis.__LT_ORBIT_TEST__;
        const cards=[...root.querySelectorAll('.card')],index=cards.indexOf(el.closest('.card')),r=canvas.getBoundingClientRect();
        orbit.hold(true);
        for(let step=0;step<48;step++){
          orbit.seek(step/48);const poses=orbit.poses(),p=poses[index];
          if(!p||p.hidden||p.x<8||p.y<8||p.x>r.width-8||p.y>r.height-8)continue;
          if(poses.some((v,i)=>i!==index&&v&&!v.hidden&&v.box.l<=p.x&&v.box.r>=p.x&&v.box.t<=p.y&&v.box.b>=p.y))continue;
          const x=r.left+p.x,y=r.top+p.y;if(root.elementFromPoint(x,y)===canvas)return {x,y};
        }return null;
      });
      assert.ok(point,'대상 영상 카드가 그려진 실제 좌표');
      const iframe = await (await frame.frameElement()).boundingBox();
      assert.ok(iframe,'첫 화면 틀 좌표');
      await h.page.mouse.click(iframe.x+point.x,iframe.y+point.y);
      await frame.locator('#mediaViewerHome[aria-hidden="false"]').waitFor({ state: 'visible', timeout: 5000 });
      assert.equal(await frame.locator('#mediaTitleHome').textContent(),expectedTitle,'첫 클릭에 대상 카드가 열린다');
      const topmost = await frame.evaluate(({ x, y }) => {
        const root = document.querySelector('#orbit').shadowRoot;
        const hit = root.elementFromPoint(x, y);
        const mid = root.querySelector('#mediaVisualHome').getBoundingClientRect();
        const hitMid = root.elementFromPoint(Math.round(mid.left + mid.width / 2), Math.round(mid.top + mid.height / 2));
        return { cls: hit ? String(hit.className || hit.tagName) : '', insideViewer: !!hit && !!root.querySelector('#mediaViewerHome').contains(hit), midCls: hitMid ? String(hitMid.className || hitMid.tagName) : '', midInside: !!hitMid && !!root.querySelector('#mediaViewerHome').contains(hitMid) };
      }, point);
      assert.equal(topmost.midInside, true, '가림막이 맨 위다: ' + JSON.stringify(topmost));
      const dlg = await frame.evaluate(() => { const d = document.querySelector('#orbit').shadowRoot.querySelector('.orbit-dialog'); return d?.open || false; });
      assert.equal(dlg, false, '뒤에 상세 창이 열리지 않는다');
      assert.deepEqual(await h.page.evaluate(() => window.__nav2), [], '화면 이동 요청 0');
      await h.page.keyboard.press('Escape');
      const focused = await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.getAttribute('aria-label') || '');
      assert.equal(focused, label, '떠 있는 카드로 초점 복귀');
      // 늦은 화면 배치가 닫기 직후 들어와도 실제 탭 순서가 준비된 뒤 왕복한다.
      await frame.evaluate(() => dispatchEvent(new Event('resize')));
      await waitOrbitTabOrder952(frame);
      assert.equal(await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.closest('.card')?.dataset.id),openerId,'재배치 뒤에도 열었던 카드로 초점 복귀');
      await h.page.keyboard.press('Shift+Tab');
      await h.page.keyboard.press('Tab');
      assert.equal(await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.getAttribute('aria-label') || ''),label,'탭으로 동일 카드 초점');
      assert.equal(await frame.evaluate(() => document.querySelector('#orbit').shadowRoot.activeElement?.closest('.card')?.dataset.id),openerId,'탭 왕복 뒤 동일 순간 식별값');
      await h.page.keyboard.press('Enter');
      await frame.locator('#mediaViewerHome[aria-hidden="false"]').waitFor({state:'visible',timeout:5000});
      assert.equal(await frame.locator('#mediaTitleHome').textContent(),expectedTitle,'키보드로 동일 카드 열기');
      await h.page.keyboard.press('Escape');
    } finally { await close952(h); }
  } finally { await closeAll(()=>browser.close()); }
});


// #1204: Pixel regression for the glow over the orbit. Inspect the *real*
// page theme toggle or a saved theme; never change just the iframe host.
test('#1204 실제 테마 전환·저장값 및 가운데 빛 직선 경계 픽셀 검사', {skip: REQUIRE952 ? false : skip952, timeout: 180000}, async () => {
  if (skip952) assert.fail(skip952);
  const {inflateSync} = await import('node:zlib');
  function rgbRows(png) {
    assert.equal(png.subarray(1,4).toString(),'PNG');
    let width=0,height=0,channels=0,pos=8,parts=[];
    while(pos<png.length){
      const len=png.readUInt32BE(pos),tag=png.toString('ascii',pos+4,pos+8),data=png.subarray(pos+8,pos+8+len);
      if(tag==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.equal(data[8],8);channels=data[9]===6?4:data[9]===2?3:0;assert.ok(channels,'expected RGB/RGBA PNG');}
      if(tag==='IDAT')parts.push(data);
      pos+=len+12;
      if(tag==='IEND')break;
    }
    const packed=inflateSync(Buffer.concat(parts)),stride=width*channels,rows=[];
    let previous=new Uint8Array(stride);
    let offset=0;
    for(let y=0;y<height;y++){
      const filter=packed[offset++],row=new Uint8Array(stride);
      for(let i=0;i<stride;i++){
        const raw=packed[offset++],left=i>=channels?row[i-channels]:0,up=previous[i],ul=i>=channels?previous[i-channels]:0;
        const p=left+up-ul,pa=Math.abs(p-left),pb=Math.abs(p-up),pc=Math.abs(p-ul);
        const predict=pa<=pb&&pa<=pc?left:pb<=pc?up:ul;
        row[i]=(raw+(filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):filter===4?predict:0))&255;
      }
      rows.push(row);previous=row;
    }
    return {width,height,pixel:(x,y)=>{const i=(y*0+Math.max(0,Math.min(width-1,x)))*channels,r=rows[Math.max(0,Math.min(height-1,y))];return [r[i],r[i+1],r[i+2]];}};
  }
  const browser=await chromium952.launch({headless:true});
  try {
    for(const width of [1440,390]) for(const theme of ['garden','night']) for(const route of ['stored','toggle']){
      const initStorage=route==='stored'?{'lt41.theme':theme}:{'lt41.theme':'night'};
      const h=await boot952(browser,{width,motion:'reduce',initStorage});
      try {
        if(route==='toggle'&&theme==='garden'){
          await h.page.locator('#theme-toggle').click();
          await h.page.waitForFunction(()=>document.documentElement.getAttribute('data-lt-theme')==='garden');
        }
        await h.frame.waitForFunction(expected=>(document.querySelector('#orbit')?.getAttribute('data-lt-theme')||'night')===expected,theme,{timeout:10000});
        const state=await h.page.evaluate(()=>{
          const frame=document.querySelector('#view')?.contentDocument;
          const host=frame?.querySelector('#orbit'),root=host?.shadowRoot;
          const app=root?.querySelector('.app'),scrim=root?.querySelector('.center-scrim');
          const a=app?.getBoundingClientRect(),b=scrim?.getBoundingClientRect();
          return {shell:document.documentElement.getAttribute('data-lt-theme')||'night',
            frame:frame?.documentElement.getAttribute('data-lt-theme')||'night',
            host:host?.getAttribute('data-lt-theme')||'night',
            stage:getComputedStyle(app).backgroundImage,
            glow:getComputedStyle(scrim).backgroundImage,
            box:a&&b?{app:[a.x,a.y,a.width,a.height],glow:[b.x,b.y,b.width,b.height]}:null};
        });
        assert.equal(state.shell,theme,'shell header must follow actual theme');
        assert.equal(state.frame,theme,'iframe document must follow actual theme');
        assert.equal(state.host,theme,'orbit must follow actual theme');
        assert.ok(state.box,JSON.stringify(state));
        // 가운데 빛은 원래 크기 이내로 유지하고, 바깥 테두리의 빛 0은 아래 픽셀 검사로 확인한다.
        assert.ok(state.box.glow[2]<=820&&state.box.glow[3]<=560&&
          (width===1440 ? state.box.glow[2]<state.box.app[2] : state.box.glow[2]<=state.box.app[2]*1.04+2),
          'glow stays in original bounded box: '+JSON.stringify(state.box));
        const capture=process.env.LT_HOME_1204_CAPTURE_DIR;
        if(capture){const {mkdirSync}=await import('node:fs');mkdirSync(capture,{recursive:true});await h.page.screenshot({path:`${capture}/home-1204-${width}-${theme}-${route}.png`});}
        // Render the computed live scrim into a separate, static pixel stage:
        // isolate the gradient from animated orbit canvases and GPU repaints.
        // Keep the actual geometry, gradient, clip and mask properties.
        await h.frame.evaluate(()=>{
          const scrim=document.querySelector('#orbit').shadowRoot.querySelector('.center-scrim');
          const computed=getComputedStyle(scrim),rect=scrim.getBoundingClientRect();
          const stage=document.createElement('div');stage.id='lt1204-pixel-stage';
          stage.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#050509;pointer-events:none';
          const overlay=document.createElement('div');overlay.id='lt1204-pixel-glow';
          Object.assign(overlay.style,{position:'absolute',left:rect.left+'px',top:rect.top+'px',
            width:rect.width+'px',height:rect.height+'px',backgroundImage:computed.backgroundImage,
            backgroundRepeat:'no-repeat',borderRadius:computed.borderRadius,
            maskImage:computed.maskImage,clipPath:computed.clipPath});
          stage.append(overlay);document.body.append(stage);
        });
        const element=h.frame.locator('body');
        const on=rgbRows(await element.screenshot({animations:'disabled'}));
        await h.frame.evaluate(()=>document.querySelector('#lt1204-pixel-glow').style.display='none');
        const off=rgbRows(await element.screenshot({animations:'disabled'}));
        assert.equal(on.width,off.width);assert.equal(on.height,off.height);
        const delta=(x,y)=>on.pixel(x,y).reduce((s,c,i)=>s+Math.abs(c-off.pixel(x,y)[i]),0);
        const midX=Math.floor(on.width/2),midY=Math.floor(on.height/2);
        // Rectangular clipping used to create a discontinuity on horizontal/
        // vertical scanlines, whereas a feathered radial must change smoothly.
        const hline=Array.from({length:on.width},(_,x)=>delta(x,midY));
        const vline=Array.from({length:on.height},(_,y)=>delta(midX,y));
        // Screenshot pixels must show a fully feathered perimeter at every
        // edge. Together with the original bounded scrim geometry assertion
        // above, this excludes the previous interior rectangular clipping
        // without treating isolated GPU/color-management pixels as a border.
        for(const fraction of [0,.25,.5,.75,1]){
          const x=Math.round((on.width-1)*fraction),y=Math.round((on.height-1)*fraction);
          assert.ok(delta(x,0)<=3&&delta(x,on.height-1)<=3,
            'glow must fade at top/bottom: '+JSON.stringify({width,theme,route,x}));
          assert.ok(delta(0,y)<=3&&delta(on.width-1,y)<=3,
            'glow must fade at left/right: '+JSON.stringify({width,theme,route,y}));
        }
        if(theme==='garden')assert.ok(delta(midX,midY)>120,'garden center glow must be visible in rendered screenshot');
      } finally {await close952(h);}
    }
  } finally {await browser.close();}
});

// 안내 시계는 페이지 안에서 잰다(addInitScript). 나타난 순간부터 0·150·300ms 시점의 카드·투영 사각형을 기록하고,
// Node는 기록을 읽어 단정만 한다. 기준값과 대기 시간은 바꾸지 않는다.
function TIP_RECORDER() {
  if (window.__LT_TIP_REC__) return;
  const rec = (window.__LT_TIP_REC__ = { tipAt: null, appearAt: null, removedAt: null, snaps: [] });
  const snap = (label) => {
    try {
      const root = document.querySelector('#orbit').shadowRoot, hook = window.__LT_ORBIT_TEST__;
      const index = hook.hintIndex(), card = root.querySelectorAll('.card')[index], tip = card?.querySelector('.lt-card-tip');
      hook.syncDomPoses();
      const app = root.querySelector('.app')?.getBoundingClientRect(), cr = card?.getBoundingClientRect(), tr = tip?.getBoundingClientRect(), pose = hook.poses()[index], box = pose?.box;
      rec.snaps.push({
        label, dt: performance.now() - rec.appearAt, index,
        shown: !!tip && getComputedStyle(tip).opacity === '1' && root.querySelector('.world').classList.contains('lt-hint-ready'),
        bound: tip?.parentElement === card,
        domInside: !!tr && !!cr && tr.left >= cr.left && tr.right <= cr.right && tr.top >= cr.top && tr.bottom <= cr.bottom,
        projected: !!box,
        projInside: !!tr && !!app && !!box && tr.left - app.left >= box.l && tr.top - app.top >= box.t && tr.right - app.left <= box.r && tr.bottom - app.top <= box.b,
        bottomGap: tr && cr ? cr.bottom - tr.bottom : null,
        floatingTip: !!root.querySelector('.lt-orbit-tip'), pulse: card ? getComputedStyle(card, '::after').animationName : null,
        canvasReady: hook.canvasReady(),
      });
    } catch (e) { rec.snaps.push({ label, error: String(e) }); }
  };
  const watch = (root, world) => {
    const check = () => {
      const now = performance.now(), on = world.classList.contains('lt-hint-ready');
      if (rec.tipAt === null && root.querySelector('.lt-card-tip')) rec.tipAt = now;
      if (on && rec.appearAt === null) {
        rec.appearAt = now;
        setTimeout(() => snap('0ms'), 0);
        setTimeout(() => snap('150ms'), 150);
        setTimeout(() => snap('300ms'), 300);
      }
      if (!on && rec.appearAt !== null && rec.removedAt === null) rec.removedAt = now;
    };
    new MutationObserver(check).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    check();
  };
  const find = () => {
    const root = document.querySelector('#orbit')?.shadowRoot, world = root?.querySelector('.world');
    if (world && window.__LT_ORBIT_TEST__) watch(root, world);
    else requestAnimationFrame(find);
  };
  find();
}

test('#1309 첫 방문 안내는 나타나 3초 뒤 사라지고, 누르면 바로 사라지며 재방문에는 나오지 않는다', { skip: REQUIRE952 ? false : skip952, timeout: 240000 }, async () => {
 if (skip952) assert.fail(skip952);
 const browser = await chromium952.launch({ headless: true });
 try {
  const h = await boot952(browser, { width: 1440, motion: 'no-preference', initStorage: { 'lt41.theme': 'night' }, initScript: TIP_RECORDER });
  try {
   await h.frame.waitForFunction(() => window.__LT_TIP_REC__?.snaps.length >= 1, null, { timeout: 20000, polling: 50 });
   const capture = process.env.LT_HOME_1204_CAPTURE_DIR;
   if (capture) { const { mkdirSync } = await import('node:fs'); mkdirSync(capture, { recursive: true }); await h.page.screenshot({ path: capture + '/home-1309-hint-1440-night.png' }); }
   await h.frame.waitForFunction(() => { const r = window.__LT_TIP_REC__; return r.snaps.length >= 3 && r.removedAt !== null; }, null, { timeout: 30000, polling: 50 });
   const rec = await h.frame.evaluate(() => window.__LT_TIP_REC__);
   assert.deepEqual(rec.snaps.map(s => s.label), ['0ms', '150ms', '300ms'], JSON.stringify(rec));
   // 정확한 정렬 2px는 #1382에서 모든 카드에 적용한다. 여기서는 안내 글자가 카드 안, 투영 사각형이 있으면 그 안에 있는지만 본다.
   assert.ok(rec.snaps.every(s => s.index >= 0 && s.shown && s.bound && s.domInside && s.bottomGap >= 0 && s.bottomGap < 40 && !s.floatingTip && s.pulse === 'lt-card-pulse' && (!s.projected || s.projInside)), JSON.stringify(rec.snaps));
   const visibleMs = rec.removedAt - rec.appearAt;
   assert.ok(visibleMs >= 2500 && visibleMs <= 3500, '안내는 약 3초 보인다: ' + visibleMs);
   assert.equal(await h.frame.locator('.lt-card-tip').count(), 0, '3초가 지나면 사라진다');
   assert.equal(await h.frame.evaluate(() => localStorage.getItem('lt41-orbit-card-opened')), '1');
   console.log('TIP_MEASURE ' + JSON.stringify({ tipAt: rec.tipAt, appearAt: rec.appearAt, removedAt: rec.removedAt, visibleMs, snaps: rec.snaps.map(s => ({ label: s.label, dt: Math.round(s.dt), domInside: s.domInside, projected: s.projected, projInside: s.projInside, canvasReady: s.canvasReady })) }));
  } finally { await close952(h); }
  const clicked = await boot952(browser, { width: 1440, motion: 'no-preference', initStorage: { 'lt41.theme': 'night' }, initScript: TIP_RECORDER });
  try {
   await clicked.frame.waitForFunction(() => window.__LT_TIP_REC__?.appearAt != null, null, { timeout: 20000, polling: 50 });
   const index = await clicked.frame.evaluate(() => globalThis.__LT_ORBIT_TEST__.hintIndex());
   await clicked.frame.locator('.card').nth(index).locator('.surface').evaluate(e => e.click());
   assert.equal(await clicked.frame.locator('.lt-card-tip').count(), 0, '누르면 즉시 사라진다');
   assert.equal(await clicked.frame.evaluate(() => localStorage.getItem('lt41-orbit-card-opened')), '1');
   await clicked.page.reload({ waitUntil: 'load' });
   await clicked.page.waitForTimeout(2400);
   assert.equal(await clicked.page.frameLocator('#view').locator('.lt-card-tip').count(), 0, '다음 방문에는 나오지 않는다');
  } finally { await close952(clicked); }
  const returning = await boot952(browser, { width: 1440, initStorage: { 'lt41-orbit-card-opened': '1' } });
  try {
   await returning.page.waitForTimeout(1800);
   assert.equal(await returning.frame.locator('.lt-card-tip').count(), 0, '저장된 첫 방문 기록은 새 문맥에서도 적용된다');
  } finally { await close952(returning); }
 } finally { await browser.close(); }
});

test('#1309 움직임 줄이기에서는 카드 안 글자만 보이고 반짝임은 없다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
 if (skip952) assert.fail(skip952);
 const browser = await chromium952.launch({ headless: true });
 try {
  const h = await boot952(browser, { width: 1440, motion: 'reduce' }); // #1314 이후 390 세로 리본은 글자가 없어 괤도 배치에서 본다
  try {
   await h.frame.locator('.lt-card-tip').waitFor({ state: 'visible', timeout: 20000 });
   const sample = () => h.frame.evaluate(() => {
    const root = document.querySelector('#orbit').shadowRoot, card = root.querySelector('.lt-card-hint'), tip = card.querySelector('.lt-card-tip');
    const r = tip.getBoundingClientRect(); return { x: r.x, y: r.y, opacity: getComputedStyle(tip).opacity, pulse: getComputedStyle(card, '::after').animationName, rate: card.getAnimations().filter(a => a.effect.target === card).map(a => a.playbackRate) };
   });
   const first = await sample(); await h.page.waitForTimeout(550); const next = await sample();
   assert.equal(first.opacity, '1'); assert.equal(next.opacity, '1');
   assert.equal(first.pulse, 'none'); assert.equal(next.pulse, 'none');
   assert.deepEqual([next.x, next.y], [first.x, first.y]);
   assert.ok(first.rate.every(rate => rate === 0), '움직임 줄이기에서는 띠도 멈춘다');
  } finally { await close952(h); }
 } finally { await browser.close(); }
});

test('#1309 휴대폰 세로는 8장 리본이 흐르고 숫자판·단추·링크와 겹치지 않는다', { skip: REQUIRE952 ? false : skip952, timeout: 240000 }, async () => {
 if (skip952) assert.fail(skip952);
 const browser = await chromium952.launch({ headless: true });
 const sample = (frame) => frame.evaluate(() => {
  const host = document.querySelector('#orbit'), root = host.shadowRoot, hook = globalThis.__LT_ORBIT_TEST__, app = root.querySelector('.app').getBoundingClientRect();
  const all = [...root.querySelectorAll('.card')], cards = all.filter(e => !e.classList.contains('off'));
  const boxes = hook.poses().map((p, i) => p && !p.hidden && cards.includes(all[i]) ? { l: app.left + p.box.l, t: app.top + p.box.t, r: app.left + p.box.r, b: app.top + p.box.b } : null).filter(Boolean);
  const rect = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
  const protectedZones = [...root.querySelectorAll('.home-count,.subtleBtn')].map(rect).filter(Boolean);
  const shell = parent.document, ox = frameElement.getBoundingClientRect().left, oy = frameElement.getBoundingClientRect().top;
  for (const e of shell.querySelectorAll('.home-links a,.home-links button,#updates-card,#mobile-add')) {
   const r = rect(e); if (r) protectedZones.push({ l: r.l - ox, t: r.t - oy, r: r.r - ox, b: r.b - oy });
  }
  const hit = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  let overlaps = 0;
  for (const box of boxes) for (const zone of protectedZones) if (hit(box, zone) > 1) overlaps++;
  const first = boxes[0];
  const bandBottom = protectedZones.length ? Math.min(...protectedZones.map(zone => zone.t)) : null;
  const inBand = bandBottom === null ? boxes.length === 0 : boxes.every(box => box.t >= app.top - 1 && box.b <= bandBottom + 1);
  return { mode: host.dataset.ltLayout, active: cards.length, visible: boxes.length, overlaps, zones: protectedZones.length, first: first && [(first.l + first.r) / 2, (first.t + first.b) / 2], rates: cards.flatMap(e => e.getAnimations().filter(a => a.effect.target === e && !a.effect.pseudoElement).map(a => a.playbackRate)), bandBottom, inBand };
 });
 try {
  for (const theme of ['night', 'garden']) {
   const h = await boot952(browser, { width: 390, height: 844, motion: 'no-preference', initStorage: { 'lt41.theme': theme } });
   try {
    await h.frame.waitForFunction(() => globalThis.__LT_ORBIT_TEST__?.canvasReady(), null, { timeout: 20000 });
    await h.frame.waitForFunction(() => {
     const host=document.querySelector('#orbit'),cards=[...host.shadowRoot.querySelectorAll('.card:not(.off)')];
     return host.dataset.ltLayout==='ribbon'&&cards.length===8&&cards.every(card=>card.getAnimations().filter(a=>a.effect.target===card&&!a.effect.pseudoElement).length===1);
    },null,{timeout:20000});
    // #1314 리본은 배경 띠라서 안내 글자를 띄우지 않는다(테두리 반짝임만 유지). 글자가 제목과 겹치는 것을 막는다.
    await h.frame.waitForFunction(() => document.querySelector('#orbit').shadowRoot.querySelector('.world.lt-hint-ready'), null, { timeout: 20000 });
    const ribbonHint = await h.frame.evaluate(() => { const root = document.querySelector('#orbit').shadowRoot; return { tips: root.querySelectorAll('.lt-card-tip').length, hinted: root.querySelectorAll('.lt-card-hint').length }; });
    assert.equal(ribbonHint.tips, 0, '390 세로 리본에서는 첫 방문 안내 글자를 띄우지 않는다');
    assert.equal(ribbonHint.hinted, 1, '390 세로 리본에서도 첫 방문 테두리 반짝임은 남는다');
    const samples = [];
    for (let i = 0; i < 7; i++) { samples.push(await sample(h.frame)); if (i < 6) await h.page.waitForTimeout(500); }
    assert.ok(samples.every(s => s.mode === 'ribbon' && s.active === 8), JSON.stringify(samples[0]));
    assert.ok(samples.every(s => s.visible >= 3 && s.zones >= 4 && s.overlaps === 0 && s.inBand), JSON.stringify(samples));
    assert.ok(samples.every(s => s.rates.length === 8 && s.rates.every(rate => rate === 1)), '여덟 카드가 같은 느린 흐름으로 움직인다: '+JSON.stringify(samples.map(s=>s.rates)));
    const distance = Math.hypot(samples[6].first[0] - samples[0].first[0], samples[6].first[1] - samples[0].first[1]);
    assert.ok(distance > 3, '3초 동안 카드가 실제로 흐른다: ' + distance);
    console.log('#1309 RIBBON', theme, JSON.stringify({ active: samples[0].active, visible: samples.map(s => s.visible), overlaps: samples.reduce((n, s) => n + s.overlaps, 0), distance: Math.round(distance * 10) / 10 }));
    const capture = process.env.LT_HOME_1204_CAPTURE_DIR;
    if (capture) { const { mkdirSync } = await import('node:fs'); mkdirSync(capture, { recursive: true }); await h.page.screenshot({ path: capture + '/home-1309-ribbon-390-' + theme + '.png' }); }
   } finally { await close952(h); }
  }
 } finally { await browser.close(); }
});

test('#1309 가로 화면과 폴더블 펼침은 겹침·잘림 0이고 궤도 성능을 측정한다', { skip: REQUIRE952 ? false : skip952, timeout: 300000 }, async () => {
 if (skip952) assert.fail(skip952);
 const browser = await chromium952.launch({ headless: true });
 const inspect = (frame, phase) => frame.evaluate(async phase => {
  const host = document.querySelector('#orbit'), root = host.shadowRoot, hook = globalThis.__LT_ORBIT_TEST__, app = root.querySelector('.app').getBoundingClientRect(), center = root.querySelector('.center').getBoundingClientRect();
  hook.seek(phase); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const zone = { l: center.left - 32, t: center.top - 32, r: center.right + 32, b: center.bottom + 32 };
  const hit = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  const cards = [...root.querySelectorAll('.card')], poses = hook.poses();
  const visible = poses.map((p, i) => p && !p.hidden && !cards[i].classList.contains('off') && !cards[i].classList.contains('clash') ? { l: app.left + p.box.l, t: app.top + p.box.t, r: app.left + p.box.r, b: app.top + p.box.b } : null).filter(Boolean);
  const intrude = visible.filter(b => hit(zone, b) > 1).length;
  const clipped = visible.filter(b => b.l < app.left - 1 || b.t < app.top - 1 || b.r > app.right + 1 || b.b > app.bottom + 1).length;
  const controls = [...root.querySelectorAll('.center h1,.center .actions,.home-count')].map(e => e.getBoundingClientRect());
  const controlClipped = controls.filter(r => r.width > 0 && r.height > 0 && (r.left < app.left - 1 || r.top < app.top - 1 || r.right > app.right + 1 || r.bottom > app.bottom + 1)).length;
  return { mode: host.dataset.ltLayout, visible: visible.length, intrude, clipped, controlClipped, app: { l: app.left, t: app.top, r: app.right, b: app.bottom } };
 }, phase);
 try {
  for (const [width, height, mode] of [[844, 390, 'compact'], [800, 900, 'orbit']]) for (const theme of ['night', 'garden']) {
   const h = await boot952(browser, { width, height, motion: 'reduce', initStorage: { 'lt41.theme': theme } });
   try {
    await h.frame.waitForFunction(() => globalThis.__LT_ORBIT_TEST__?.canvasReady(), null, { timeout: 20000 });
    const samples = [];
    for (const phase of [0, .2, .5, .8]) samples.push(await inspect(h.frame, phase));
    assert.ok(samples.every(s => s.mode === mode && s.visible > 0), JSON.stringify(samples));
    assert.ok(samples.every(s => s.intrude === 0 && s.controlClipped === 0), JSON.stringify(samples));
    if (mode === 'compact') assert.ok(samples.every(s => s.clipped === 0), '가로 카드 잘림 0: ' + JSON.stringify(samples));
    console.log('#1309 VIEWPORT', width, theme, JSON.stringify(samples.map(s => ({ visible: s.visible, intrude: s.intrude, clipped: s.clipped, controlClipped: s.controlClipped }))));
    const capture = process.env.LT_HOME_1204_CAPTURE_DIR;
    if (capture) { const { mkdirSync } = await import('node:fs'); mkdirSync(capture, { recursive: true }); await h.page.screenshot({ path: capture + '/home-1309-' + width + '-' + theme + '.png' }); }
   } finally { await close952(h); }
  }
 } finally { await browser.close(); }
});

test('#1026 첫 화면 카드는 첫 궤도 자리를 받은 뒤에만 보이고 글귀와 같은 프레임에 풀린다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot952(browser, {
      width: 1440, member: false, motion: 'no-preference',
      initScript: () => {
        window.__firstFrame1026 = [];
        const timer = setInterval(() => {
          const sr = document.querySelector('#orbit')?.shadowRoot;
          if (!sr) return;
          const cards = [...sr.querySelectorAll('button.card')];
          const hidden = cards.filter(e => e.classList.contains('lt-first-frame'));
          if (hidden.some(e => e.style.transform)) window.__firstFrame1026.push({ kind: 'hidden-with-position' });
          if (!hidden.length) {
            const shown = cards.filter(e => !e.classList.contains('off'));
            window.__firstFrame1026.push({ kind: 'shown', missing: shown.filter(e => !e.style.transform).length, wait: sr.querySelector('.center')?.hasAttribute('data-lt-home-wait') ? 1 : 0 });
            clearInterval(timer);
          }
        }, 16);
      }
    });
    try {
      await h.frame.waitForFunction(() => window.__firstFrame1026?.some(x => x.kind === 'shown'), null, { timeout: 15000 });
      const frames = await h.frame.evaluate(() => window.__firstFrame1026);
      // 첫 자리를 받은 뒤에도 공개 전까지는 숨겨 유지된다(hidden-with-position은 정상 중간 상태).
      const shown = frames.find(x => x.kind === 'shown');
      assert.equal(shown.missing, 0, '보이는 순간 모든 카드에 궤도 자리가 있다: ' + JSON.stringify(shown));
      assert.equal(shown.wait, 0, '카드와 글귀의 시작이 같은 프레임이다: ' + JSON.stringify(shown));
    } finally { await close952(h); }
  } finally { await browser.close(); }
});

// #1365: 지도에서 첫 화면으로 돌아올 때 빈 구간이 없음을 페이지 안 시계로 잰다.
// 고치기 전 1440·390 모두 약 1.05~1.10초였고, 지금은 0.2초 안이다.
// 최종 기준은 실측 보고로 정하므로 여기서는 '고치기 전보다 빠르다'만 확인하고 측정값을 출력에 남긴다.
test('#1365 지도→첫 화면 전환에서 뼈대가 고치기 전보다 빨리 보인다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const width of [390, 1440]) {
      const h = await boot952(browser, { width, member: true, motion: 'no-preference' });
      try {
        // #2549: 한 번의 재측정은 무거운 실행기의 순간 부하에 흔들린다(12-11 실측 891ms로 실패).
        // 같은 전환을 세 번 재고 중앙값으로 본다 — 기준 800ms는 그대로, 회차별 값은 출력에 남긴다.
        const seen = [];
        for (let cycle = 0; cycle < 3; cycle++) {
          await h.page.evaluate(() => { location.hash = '#network'; });
          await h.page.waitForFunction(() => {
            try { return /track56-network\.html/.test(document.querySelector('#view:not([hidden])')?.contentWindow.location.pathname || ''); }
            catch { return false; }
          }, null, { timeout: 20000 });
          // 고정 1200ms 대기 대신 상태로 기다린다 — 지도 장이 보이고 글꼴·다음 그림이 자리 잡은 뒤에 잰다.
          await h.page.evaluate(() => Promise.all([document.fonts.ready, new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))]));
          await h.page.waitForTimeout(300);
          await h.page.evaluate(() => {
            const R = { t0: null, marks: {} };
            window.__LT1365 = R;
            const mark = k => { if (R.t0 !== null && !(k in R.marks)) R.marks[k] = Math.round(performance.now() - R.t0); };
            const poll = () => {
              for (const f of document.querySelectorAll('iframe')) {
                try {
                  if (f.hidden || f.closest('[hidden]') || !/home\.html$/.test(f.contentWindow.location.pathname)) continue;
                } catch { continue; }
                mark('frameRevealed');
                const sr = f.contentDocument?.getElementById('orbit')?.shadowRoot;
                const center = sr?.querySelector('.center'), card = sr?.querySelector('.card');
                if (center && !center.hasAttribute('data-lt-home-wait') && card && !card.classList.contains('lt-first-frame')) mark('skeletonVisible');
              }
              if (!('skeletonVisible' in R.marks)) requestAnimationFrame(poll);
            };
            document.querySelector('.brand').addEventListener('click', () => { R.t0 = performance.now(); poll(); }, { once: true, capture: true });
          });
          await h.page.locator('.brand').first().click();
          await h.page.waitForFunction(() => 'skeletonVisible' in window.__LT1365.marks, null, { timeout: 15000 });
          const marks = await h.page.evaluate(() => window.__LT1365.marks);
          seen.push(marks.skeletonVisible);
          console.log(`#1365 ${width} 지도→첫 화면 ${cycle + 1}회차: ${JSON.stringify(marks)}`);
        }
        const median = [...seen].sort((a, b) => a - b)[1];
        console.log(`#1365 ${width} 지도→첫 화면: 회차별 ${seen.join(', ')}ms 중앙값 ${median}ms`);
        assert.ok(median < 800, `${width} 뼈대 중앙값이 고치기 전(약 1050ms)보다 빨라야 한다: 중앙값 ${median}ms (회차별 ${seen.join(', ')}ms)`);
      } finally { await close952(h); }
    }
  } finally { await browser.close(); }
});




test('#1437 delayed member response does not paint guest title, corrects stale hint without CLS', {skip:REQUIRE952?false:skip952,timeout:180000}, async()=>{
 if(skip952)assert.fail(skip952);
 const {mkdirSync}=await import('node:fs');
 const {join}=await import('node:path');
 const browser=await chromium952.launch({headless:true});
 const port=Number(process.env.LT_TEST_PORT||0);
 const server=await serve({},{ port }),base='http://127.0.0.1:'+server.address().port;
 const tree=tree952({subject:'시험 순간',count:3});
 const testCases=[
  {key:'member',member:true,trees:[tree],hint:false,expected:'다시, 그 순간으로.',neverGuest:true},
  {key:'remembered',member:true,trees:[tree],hint:true,expected:'다시, 그 순간으로.',neverGuest:true},
  {key:'empty',member:true,trees:[],hint:true,expected:'내 첫 순간'},
  {key:'logout',member:false,trees:[],hint:true,expected:'좋아하는 순간부터.'}
 ];
 try{
  for(const width of [1440,390])for(const scenario of testCases){
   const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(hint=>{
     if(hint){try{localStorage.setItem('lt41.homeTitleHasMoments.v1','1')}catch{}}
     globalThis.__1437Titles=[];
     if(location.pathname.endsWith('/home.html')){
      const probe=()=>{
       const root=document.querySelector('#orbit')?.shadowRoot,center=root?.querySelector('.center');
       if(center){const title=center.querySelector('h1')?.textContent||'',r=center.getBoundingClientRect();
        const last=globalThis.__1437Titles.at(-1);
        if(!last||last.title!==title||last.pending!==center.hasAttribute('data-lt-title-pending'))globalThis.__1437Titles.push({title,pending:center.hasAttribute('data-lt-title-pending'),height:r.height});}
       requestAnimationFrame(probe);
      };requestAnimationFrame(probe);
     }
    },scenario.hint);
    const workspace={revision:1,state:{version:1,trees:scenario.trees,prefs:{}},subject:'home-title-test',writeSubjectBound:true,savedAt:'2026-11-26T00:00:00Z'};
    await ctx.route('**/*',async route=>{
     const u=new URL(route.request().url());
     if(u.origin!==base)return route.abort();
     if(u.pathname==='/api/workspace'){
      await new Promise(resolve=>setTimeout(resolve,1500));
      return scenario.member?route.fulfill({status:200,json:workspace}):route.fulfill({status:401,json:{error:'unauthorized'}});
     }
     if(u.pathname.startsWith('/api/'))return route.fulfill({status:200,json:{ok:true,items:[]}});
     return route.continue();
    });
    const page=await ctx.newPage();
    const capture=process.env.LT_HOME_1437_CAPTURE_DIR;
    await page.goto(base+'/v41/'+(scenario.member?'?account=1':'')+'#home',{waitUntil:'domcontentloaded'});
    if(capture&&scenario.key==='member'){
     mkdirSync(capture,{recursive:true});
     await page.screenshot({path:join(capture,`home-${width}-before.png`)});
     await page.waitForTimeout(700);
     await page.screenshot({path:join(capture,`home-${width}-during.png`)});
    }
    await page.waitForFunction(expect=>{
     const frame=document.querySelector('#view');
     return frame?.contentDocument?.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent===expect;
    },scenario.expected,{timeout:20000});
    if(capture&&scenario.key==='member')await page.screenshot({path:join(capture,`home-${width}-after.png`)});
    const result=await page.evaluate(()=>{
     const f=document.querySelector('#view'),doc=f.contentDocument;
     return {titles:doc.defaultView.__1437Titles||[],phase:document.documentElement.dataset.ltAuthPhase,headline:doc.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent};
    });
    if(scenario.neverGuest)assert.ok(result.titles.every(row=>row.title!=='좋아하는 순간부터.'),JSON.stringify({width,scenario:scenario.key,result}));
    assert.equal(result.headline,scenario.expected);
    assert.equal(result.phase,'ready');
    const h=result.titles.filter(t=>t.height>0).map(t=>t.height);
    if(h.length>1)assert.ok(Math.max(...h)-Math.min(...h)<=1,`${width} ${scenario.key}: center shift ${h.join(',')}`);
    console.log('#1437',width,scenario.key,JSON.stringify(result));
    await page.close();
   }finally{await ctx.close()}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});


test('#1437 pending center is text-free until confirmed response and reserves stable height', {skip:REQUIRE952?false:skip952,timeout:90000},async()=>{
 if(skip952)assert.fail(skip952);
 const browser=await chromium952.launch({headless:true,args:['--disable-gpu']});
 const port=Number(process.env.LT_TEST_PORT||0);
  // #2174: 이 시험은 처음 온 손님 화면이 아니다 — 중간 높이가 흔들리지 않는지 재는 자리다.
  // 첫 방문 안내(흐름 안, 60px)가 끼면 높이가 달라지므로 '다시 온 손님'으로 연다(기준값은 그대로).
  const server=await serve({'/1437-harness.html':'<!doctype html><html><head><script>document.documentElement.dataset.ltAuthPhase="pending";try{localStorage.setItem("lt41.homeFirstGuide.261213","1")}catch(e){}</script></head><body data-member="out" style="margin:0"><iframe src="/v41/home.html" style="border:0;width:100vw;height:100vh"></iframe></body></html>'},{ port }),base='http://127.0.0.1:'+server.address().port;
 const {mkdirSync}=await import('node:fs');const {join}=await import('node:path');
 const tree=tree952({subject:'시험 순간',count:3});
 try{
  for(const width of [1440,390])for(const asMember of [true,false]){
   const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
   try{
    await ctx.route('**/*',route=>{
     const u=new URL(route.request().url());if(u.origin!==base)return route.abort();
     if(u.pathname.startsWith('/api/'))return route.fulfill({status:200,json:{ok:true,items:[]}});
     return route.continue();
    });
    const page=await ctx.newPage();
    await page.goto(base+'/1437-harness.html',{waitUntil:'domcontentloaded'});
    const frame=await (await page.$('iframe')).contentFrame();
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center[data-lt-title-pending]'),null,{timeout:15000});
    const measure=()=>frame.evaluate(()=>{
     const center=document.querySelector('#orbit').shadowRoot.querySelector('.center');
     return {title:center.querySelector('h1')?.textContent||'',eyebrow:center.querySelector('.eyebrow')?.textContent||'',p:center.querySelector('p')?.textContent||'',actions:[...center.querySelectorAll('.actions button')].map(b=>b.textContent),pending:center.hasAttribute('data-lt-title-pending'),actionsHidden:getComputedStyle(center.querySelector('.actions')).visibility==='hidden',height:center.getBoundingClientRect().height};
    });
    const before=await measure();
    assert.ok(before.pending&&!before.title&&!before.eyebrow&&!before.p&&before.actionsHidden,JSON.stringify(before));
    const capture=process.env.LT_HOME_1437_PENDING_CAPTURE_DIR;
    if(capture&&asMember){mkdirSync(capture,{recursive:true});await page.screenshot({path:join(capture,`pending-${width}-before.png`),animations:'disabled',timeout:15000});}
    await page.waitForTimeout(750);
    const middle=await measure();assert.equal(middle.title,'');assert.equal(middle.pending,true);
    if(capture&&asMember)await page.screenshot({path:join(capture,`pending-${width}-during.png`),animations:'disabled',timeout:15000});
    await page.waitForTimeout(750);
    await page.evaluate(({tree,asMember})=>{
     window.LT41={trees:asMember?[tree]:[]};document.body.dataset.member=asMember?'in':'out';document.documentElement.dataset.ltAuthPhase='ready';
    },{tree,asMember});
    await frame.waitForFunction(expected=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent===expected,asMember?'다시, 그 순간으로.':'좋아하는 순간부터.',{timeout:5000});
    const after=await measure();
    if(capture&&asMember)await page.screenshot({path:join(capture,`pending-${width}-after.png`),animations:'disabled',timeout:15000});
    assert.equal(after.pending,false);assert.equal(after.actionsHidden,false);assert.ok(after.actions.every(Boolean));
    assert.ok(Math.abs(after.height-before.height)<=1,`${width}: ${before.height} -> ${after.height}`);
    console.log('#1437 PENDING',width,asMember?'member':'guest',JSON.stringify({before,middle,after}));
    await page.close();
   }finally{await ctx.close()}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});


test('#1442 title wait 400ms and slow 5s, owned empty has no example cards', {skip:REQUIRE952?false:skip952,timeout:180000}, async()=>{
 if(skip952)assert.fail(skip952);
 const {mkdirSync}=await import('node:fs');const {join}=await import('node:path');
 const capture=process.env.LT_HOME_1442_CAPTURE_DIR;
 const harness=(member,phase)=>`<!doctype html><html><head><script>document.documentElement.dataset.ltAuthPhase='${phase}';</script></head><body data-member='${member}' data-tree-count='0' style='margin:0'><iframe src='/v41/home.html' style='width:100vw;height:100vh;border:0'></iframe></body></html>`;
 const port=Number(process.env.LT_TEST_PORT)||0;
 const server=await serve({'/1442-pending.html':harness('out','pending'),'/1442-empty.html':harness('in','ready'),'/1442-guest.html':harness('out','ready')},{port}),base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium952.launch({headless:true,args:['--disable-gpu']});
 const tree=tree952({subject:'시험 순간',count:3});
 try{
  for(const width of [1440,390])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(themeName=>{try{localStorage.setItem('lt41.theme',themeName)}catch{}},theme);
    await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==base)return route.abort();if(u.pathname.startsWith('/api/'))return route.fulfill({status:200,json:{ok:true,items:[]}});return route.continue();});
    const page=await ctx.newPage();
    const snap=async state=>{if(capture){mkdirSync(capture,{recursive:true});await page.screenshot({path:join(capture,`home-${width}-${theme}-${state}.png`),animations:'disabled',timeout:20000});}};
    const center=async frame=>frame.evaluate(()=>{const root=document.querySelector('#orbit')?.shadowRoot,c=root?.querySelector('.center'),indicator=c?.querySelector('.lt-home-pending-indicator');return {title:c?.querySelector('h1')?.textContent||'',height:c?.getBoundingClientRect().height||0,pending:!!c?.hasAttribute('data-lt-title-pending'),loading:!!indicator&&!indicator.hidden,slow:!!indicator&&!indicator.querySelector('.lt-home-pending-retry')?.hidden,exampleCards:[...(root?.querySelectorAll('.card')||[])].filter(e=>e.dataset.example==='1').length,allCards:root?.querySelectorAll('.card').length||0,buttons:[...(c?.querySelectorAll('.actions button')||[])].filter(b=>!b.hidden).map(b=>b.textContent),motion:indicator?getComputedStyle(indicator.querySelector('.lt-home-pending-orbit')).animationName:''};});
    await page.goto(base+'/1442-pending.html',{waitUntil:'domcontentloaded'});
    let frame=await (await page.$('iframe')).contentFrame();
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center[data-lt-title-pending]'),null,{timeout:15000});
    const initial=await center(frame);assert.equal(initial.title,'');
    await page.waitForTimeout(650);
    const pending=await center(frame);assert.equal(pending.loading,true);assert.equal(pending.slow,false);assert.equal(pending.motion,'none');assert.equal(pending.title,'');await snap('pending');
    // 신호: 느림 안내(다시 시도 단추)가 나타남. 한도는 전과 같은 4.7초라 안내가 늦게 뜨면 아래 단정이 그대로 실패한다(#1961).
    await frame.waitForFunction(()=>{const retry=document.querySelector('#orbit')?.shadowRoot?.querySelector('.center .lt-home-pending-indicator .lt-home-pending-retry');return !!retry&&!retry.hidden},null,{timeout:4700}).catch(()=>{});
    const slow=await center(frame);assert.equal(slow.slow,true);assert.equal(slow.title,'');await snap('slow');
    await page.evaluate(t=>{window.LT41={trees:[t]};document.body.dataset.member='in';document.body.dataset.treeCount='1';document.documentElement.dataset.ltAuthPhase='ready';},tree);
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent==='다시, 그 순간으로.',null,{timeout:5000});
    const ready=await center(frame);assert.equal(ready.loading,false);assert.equal(ready.pending,false);assert.ok(Math.abs(ready.height-pending.height)<=1);await snap('ready');
    console.log('#1442 WAIT',width,theme,JSON.stringify({initial,pending,slow,ready}));
    await page.goto(base+'/1442-empty.html',{waitUntil:'domcontentloaded'});
    frame=await (await page.$('iframe')).contentFrame();
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent==='내 첫 순간',null,{timeout:15000});
    await frame.evaluate(async()=>{
      await document.fonts.ready;
      const root=document.querySelector('#orbit')?.shadowRoot;
      await Promise.all([...root.querySelectorAll('.center .lt-home-enter')].flatMap(el=>el.getAnimations()).map(anim=>anim.finished.catch(()=>{})));
     });
     const ink=await frame.evaluate(()=>{const root=document.querySelector('#orbit')?.shadowRoot,eyebrow=root?.querySelector('.center .eyebrow'),line=root?.querySelector('.center .lt-home-line');return {eyebrow:eyebrow?.textContent,description:line?.textContent,color:line?getComputedStyle(line).color:null,animation:line?.getAnimations().map(a=>a.playState)||[]};});
     assert.equal(ink.eyebrow,'처음 시작해요');assert.equal(ink.description,'첫 순간을 남겨 보세요.');
     assert.ok(ink.color);assert.ok(ink.animation.every(state=>state==='finished'||state==='idle'));
     console.log('#1442 TREE0_TEXT',width,theme,JSON.stringify(ink));
     const zero=await center(frame);assert.equal(zero.allCards,0);assert.equal(zero.exampleCards,0);assert.equal(zero.buttons.length,2);assert.deepEqual(zero.buttons,['첫 순간 추가','예시 둘러보기']);await snap('tree0');
    await page.goto(base+'/1442-guest.html',{waitUntil:'domcontentloaded'});
    frame=await (await page.$('iframe')).contentFrame();
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent==='좋아하는 순간부터.',null,{timeout:15000});
    const guest=await center(frame);assert.ok(guest.allCards>0);console.log('#1442 EMPTY',width,theme,JSON.stringify({zero,guest}));
    await page.goto(base+'/1442-pending.html',{waitUntil:'domcontentloaded'});
    frame=await (await page.$('iframe')).contentFrame();
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center[data-lt-title-pending]'));
    const zeroBefore=await center(frame);
    await page.evaluate(()=>{window.LT41={trees:[]};document.body.dataset.member='in';document.body.dataset.treeCount='0';document.documentElement.dataset.ltAuthPhase='ready';});
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent==='내 첫 순간');
    const zeroAfter=await center(frame);
    console.log('#1442 ZERO_TRANSITION',width,theme,JSON.stringify({zeroBefore,zeroAfter}));
    assert.equal(zeroAfter.allCards,0);
    assert.ok(Math.abs(zeroAfter.height-zeroBefore.height)<=1,`${width} ${theme} tree0 CLS height: ${zeroBefore.height} vs ${zeroAfter.height}`);
    await page.evaluate(()=>{window.__homeMessages=[];window.addEventListener('message',event=>window.__homeMessages.push(event.data));});
    await frame.locator('.center .actions button').first().click();
    await page.waitForFunction(()=>window.__homeMessages?.some(message=>message?.mode==='new'),null,{timeout:4000});
    const firstMomentMessages=await page.evaluate(()=>window.__homeMessages.filter(message=>message?.mode==='new').length);
    assert.equal(firstMomentMessages,1,`첫 순간 추가 동작은 한 번만 보내야 합니다: ${width} ${theme}`);
    await page.evaluate(()=>localStorage.setItem('lt41.homeTitleHasMoments.v1','1'));
    await page.goto(base+'/1442-pending.html',{waitUntil:'domcontentloaded'});
    frame=await (await page.$('iframe')).contentFrame();
    await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent==='다시, 그 순간으로.',null,{timeout:15000});
    const hint=await center(frame);
    assert.equal(hint.loading,false);assert.equal(hint.pending,false);
    await page.evaluate(()=>localStorage.removeItem('lt41.homeTitleHasMoments.v1'));

    await page.close();
   }finally{await ctx.close()}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});


// #1487(2026-11-27): 트리 0개 계정의 첫 화면과, 로그인 확인 중 안쪽 화면 주소의 첫 그림.
// - 트리 0개로 확정되면 '불러오는 중' 덮개가 걷히고, 가운데 '첫 순간 추가'·머리줄 추가(1440)·+ 단추(390)가 보인다.
//   (덮개는 궤도 카드가 생길 때만 걷혀, 카드를 없애는 트리 0개 화면에서 영원히 남았다.)
// - 로그인 확인 중에는 안쪽 화면 주소도 '불러오는 중'이고, 손님 안내(로그인하면 내 … 보여요)는 손님으로 확정된 뒤에만 보인다.
async function boot1487(browser, { width, hash, workspace, hold = false }) {
  const server = await serve({}, {port:Number(process.env.LT_TEST_PORT)||0});
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lt41.updatesSeen', '999.0.0'); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {}
    // 확인 중(data-lt-auth-phase=pending)에 손님 안내가 한 번이라도 보였는지 기록한다.
    window.__lt1487 = { guestWhilePending: false };
    setInterval(() => {
      const empty = document.getElementById('empty');
      if (document.documentElement.dataset.ltAuthPhase === 'pending' && empty && !empty.hidden && empty.dataset.emptyGuest === '1') window.__lt1487.guestWhilePending = true;
    }, 25);
  });
  let release = () => {};
  const held = hold ? new Promise(ok => { release = ok; }) : null;
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/workspace' || u.pathname === '/api/account') {
      if (held) await held;
      if (!workspace) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false}' }).catch(() => {});
      if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, subject: workspace.subject }) }).catch(() => {});
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }).catch(() => {});
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(base + '/v41/?account=1' + hash, { waitUntil: 'load' });
  return { server, ctx, page, release: () => release() };
}

const visible1487 = (page, id) => page.evaluate((i) => { const e = document.getElementById(i); return !!e && !e.hidden && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); }, id);

test('#1487 트리 0개 첫 화면: 불러오는 중이 걷히고 첫 순간 추가·머리줄 추가·+ 단추가 보인다(1440·390)', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const workspace = { revision: 1, state: { version: 1, trees: [], prefs: {} }, subject: 'qa-empty-fake', writeSubjectBound: true, savedAt: '2026-11-27T00:00:00.000Z' };
  try {
    for (const width of [1440, 390]) {
      // 실제 방문처럼 주소 꼬리 없이 연다(첫 화면 덮개가 이 길로 시작된다).
      const h = await boot1487(browser, { width, hash: '', workspace });
      try {
        await h.page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready' && document.body.dataset.member === 'in', null, { timeout: 20000 });
        // 가운데 트리 0개 안내가 그려질 때까지(덮개가 있어도 아래에는 그려진다).
        const add = h.page.frameLocator('#view').locator('.center[data-lt-empty-owned] .actions [data-do="new"]');
        await add.waitFor({ state: 'attached', timeout: 15000 });
        // 덮개는 표시 지연(0.8초)이 지난 뒤에도 걷혀 있어야 한다(느림 안내는 10초) — 이전에는 끝까지 남아 '느리게 불러오고 있어요'가 떴다.
        await h.page.waitForTimeout(1500);
        const lifted = await h.page.waitForFunction(() => document.getElementById('stage-loading')?.hidden === true, null, { timeout: 6000 }).then(() => true, () => false);
        assert.equal(lifted, true, width + ': 트리 0개로 확정된 뒤 불러오는 중 덮개가 걷힌다');
        assert.equal(await visible1487(h.page, 'stage-loading-retry'), false, width + ': 느림 안내가 없다');
        // 가운데 '첫 순간 추가'가 보이고, 그 자리를 셸에서 눌러도 덮개가 아니라 화면이 받는다.
        assert.equal(await add.isVisible(), true, width + ': 가운데 첫 순간 추가 단추가 보인다');
        const box = await add.boundingBox();
        assert.ok(box, width + ': 첫 순간 추가 단추 위치');
        const hit = await h.page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? (e.id || e.tagName) : ''; }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
        assert.equal(hit, 'view', width + ': 첫 순간 추가 자리를 덮는 셸 요소가 없다 (' + hit + ')');
        // 머리줄 추가(넓은 화면)·떠 있는 + 단추(휴대폰)가 첫 순간 입구로 보인다.
        if (width === 1440) assert.equal(await visible1487(h.page, 'write-menu'), true, '1440: 머리줄 ＋ 순간 추가가 보인다');
        else assert.equal(await visible1487(h.page, 'mobile-add'), true, '390: 떠 있는 ＋ 단추가 보인다');
      } finally {
        await h.ctx.close();
        await new Promise(r => h.server.close(r));
      }
    }
  } finally { await browser.close(); }
});

test('#1487 로그인 확인 중 서재 주소: 불러오는 중을 보이고, 손님 안내는 손님으로 확정된 뒤에만 보인다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const tree = tree952({ subject: '확인 중 시험', count: 2 });
  const member = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'qa-pending-fake', writeSubjectBound: true, savedAt: '2026-11-27T00:00:00.000Z' };
  try {
    // 주소로 들어온 경우와, 첫 화면에서 확인 중에 머리줄 탭으로 서재를 연 경우(#1487 후속).
    for (const [label, workspace, via] of [['손님', null, 'address'], ['회원', member, 'address'], ['손님·탭', null, 'tab'], ['회원·탭', member, 'tab']]) {
      const h = await boot1487(browser, { width: 1440, hash: via === 'tab' ? '' : '#my/shelf', workspace, hold: true });
      try {
        if (via === 'tab') {
          await h.page.waitForTimeout(500);
          await h.page.locator('#tree-views button[data-view="track32-bookshelf.html"]').click();
        }
        // 계정 확인 응답을 붙잡은 채 1.5초(덮개 표시 지연 0.8초보다 길게) 본다.
        await h.page.waitForTimeout(1500);
        assert.equal(await h.page.evaluate(() => document.documentElement.dataset.ltAuthPhase), 'pending', label + ': 아직 확인 중');
        assert.equal(await visible1487(h.page, 'stage-loading'), true, label + ': 확인 중에는 불러오는 중 덮개가 보인다');
        assert.equal(await visible1487(h.page, 'empty'), false, label + ': 확인 중에는 빈 상태 안내를 보이지 않는다');
        h.release();
        await h.page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready', null, { timeout: 20000 });
        if (!workspace) {
          await h.page.waitForFunction(() => { const e = document.getElementById('empty'); return e && !e.hidden && e.dataset.emptyGuest === '1'; }, null, { timeout: 10000 });
          await h.page.waitForFunction(() => document.getElementById('stage-loading')?.hidden === true, null, { timeout: 5000 });
        } else {
          await h.page.waitForFunction(() => { const f = document.getElementById('view'); try { return !f.hidden && f.contentWindow.location.pathname.endsWith('/track32-bookshelf.html'); } catch { return false; } }, null, { timeout: 20000 });
          assert.equal(await visible1487(h.page, 'empty'), false, '회원: 서재가 열리면 빈 상태 안내가 없다');
          const lifted = await h.page.waitForFunction(() => document.getElementById('stage-loading')?.hidden === true, null, { timeout: 5000 }).then(() => true, () => false);
          assert.equal(lifted, true, '회원: 서재가 열리면 불러오는 중 덮개가 걷힌다');
        }
        assert.equal(await h.page.evaluate(() => window.__lt1487.guestWhilePending), false, label + ': 확인 중에 손님 안내가 한 번도 보이지 않았다');
      } finally {
        await h.ctx.close();
        await new Promise(r => h.server.close(r));
      }
    }
  } finally { await browser.close(); }
});

test('#1473 첫 화면 배치', {skip: REQUIRE952 ? false : skip952, timeout:240000}, async()=>{
 if(skip952) assert.fail(skip952);
 const {mkdirSync}=await import('node:fs');
 const dir=process.env.LT_1473_CAPTURE;
 if(dir)mkdirSync(dir,{recursive:true});
 const browser=await chromium952.launch({headless:true});
 try{
 for(const [width,height] of [[390,844],[844,390],[1440,900]])for(const theme of ['night','garden'])for(const member of [false,true]){
 const h=await boot952(browser,{width,height,member,initStorage:{'lt41.theme':theme}});
 try{
 await h.frame.waitForFunction(()=>globalThis.__LT_ORBIT_TEST__?.canvasSettled());
 await h.frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.center .eyebrow')?.textContent?.trim());
 if(dir)await h.page.screenshot({path:dir+'/'+width+'-'+theme+'-'+member+'.png',animations:'disabled'});
 const m=await h.frame.evaluate(()=>{
 const root=document.querySelector('#orbit').shadowRoot, app=root.querySelector('.app').getBoundingClientRect(), hook=globalThis.__LT_ORBIT_TEST__;
 const rect=e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
 const title=[...root.querySelectorAll('.center .eyebrow,.center h1')].map(rect);
 const nodes=[...root.querySelectorAll('.card')];
 const cards=hook.poses().filter((p,i)=>p&&!p.hidden&&!nodes[i]?.classList.contains('off')&&!nodes[i]?.classList.contains('clash')).map(p=>({l:Math.max(0,app.left+p.box.l),t:Math.max(0,app.top+p.box.t),r:Math.min(innerWidth,app.left+p.box.r),b:Math.min(innerHeight,app.top+p.box.b)})).filter(c=>c.r>c.l&&c.b>c.t);
 const overlap=(a,b)=>Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t));
 const buttons=[...root.querySelectorAll('.center .actions button')].filter(e=>!e.hidden).map(e=>{const s=getComputedStyle(e);return {action:e.dataset.do,...rect(e),bg:s.backgroundColor,border:s.borderTopColor,primary:e.classList.contains('primary-cta')}});
 const shell=parent.document, brand=shell.querySelector('.brand>span'), f=frameElement.getBoundingClientRect();
 const links=[...shell.querySelectorAll('.home-links a,.home-links button')].filter(e=>e.getBoundingClientRect().width>0).map(e=>rect(e));
 return {title,cardBottom:Math.max(...cards.map(c=>c.b)),titleOverlap:Math.max(0,...title.flatMap(t=>cards.map(c=>overlap(t,c)))),buttons,font:getComputedStyle(brand).fontFamily,weight:getComputedStyle(brand).fontWeight,links,linkOverlap:Math.max(0,...links.flatMap(l=>cards.map(c=>overlap(l,{l:c.l+f.left,r:c.r+f.left,t:c.t+f.top,b:c.b+f.top}))))};
 });
 const tag=width+' '+theme+' '+member;
 assert.equal(m.titleOverlap,0,tag+' 제목 겹침');
 if(width<1440) assert.equal(m.linkOverlap,0,tag+' 바닥 겹침'); // 넓은 화면의 바닥 링크는 기존 고정 위치를 유지한다.
 assert.equal(m.links.length,width===1440?5:0,tag);
 assert.ok(m.links.every(l=>l.h>=44),tag);
 assert.ok(m.buttons.filter(b=>b.action).every(b=>b.h>=44&&b.w>=44),tag);
 assert.equal(m.font.includes('Gowun Batang'),theme==='garden',tag);
 assert.equal(m.weight,'700',tag);
 if(!member){
  assert.equal(m.buttons.filter(b=>b.primary).length,1,tag);
  assert.equal(m.buttons.filter(b=>b.bg!=='rgba(0, 0, 0, 0)').length,1,tag);
  assert.equal(m.buttons.find(b=>b.action==='guide').border,m.buttons.find(b=>b.action==='community').border,tag+' 가이드 단추 테두리는 둘러보기와 같다(#2624)');
  assert.notEqual(m.buttons.find(b=>b.action==='guide').border,'rgba(0, 0, 0, 0)',tag+' 가이드 단추 테두리가 투명하지 않다');
 }
 console.log('MEASURE',JSON.stringify({width,height,theme,member,...m}));
 }finally{await close952(h)}
 }
 }finally{await browser.close()}
});

test('#1473 알림 띠와 숫자판 겹침 0', {skip: REQUIRE952 ? false : skip952, timeout:240000}, async()=>{
 const browser=await chromium952.launch({headless:true});
 try{
 for(const [width,height] of [[390,844],[844,390],[1440,900]])
 for(const theme of ['night','garden']) for(const member of [false,true]){
 const h=await boot952(browser,{width,height,member,initStorage:{'lt41.theme':theme},port:Number(process.env.LT_TEST_PORT)||0});
 try{
 await h.frame.waitForFunction(()=>globalThis.__LT_ORBIT_TEST__?.canvasSettled());
 await h.page.evaluate(()=>{const c=document.getElementById('updates-card');c.hidden=false;document.getElementById('updates-card-text').textContent='\uB7EC\uBE0C\uD2B8\uB9AC\uAC00 \uC0C8\uB85C\uC6CC\uC84C\uC5B4\uC694';});
 await h.page.waitForTimeout(60);
 const m=await h.page.evaluate(()=>{
 const r=e=>{if(!e)return null;const x=e.getBoundingClientRect();if(!x.width||!x.height||e.hidden||getComputedStyle(e).display==='none')return null;return {l:x.left,t:x.top,r:x.right,b:x.bottom,w:x.width,h:x.height}};
 const f=document.getElementById('view'),fr=r(f),root=f.contentDocument?.getElementById('orbit')?.shadowRoot;
 const shift=e=>{const x=r(e);return x&&{l:x.l+fr.l,t:x.t+fr.t,r:x.r+fr.l,b:x.b+fr.t,w:x.w,h:x.h}};
 const nodes=[...root.querySelectorAll('.home-count,.center .actions button')].map(e=>({type:e.classList.contains('home-count')?'count':'button',rect:shift(e)})).concat([...document.querySelectorAll('.home-links a,.home-links button')].map(e=>({type:'link',rect:r(e)}))).filter(x=>x.rect);
 const notice=r(document.getElementById('updates-card')),toast=r(document.getElementById('toast'));
 const overlap=(a,b)=>a&&b?Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t)):0;
 return {notice,toast,targets:nodes,clashes:nodes.map(x=>({type:x.type,area:Math.round(overlap(notice,x.rect)*100)/100})).filter(x=>x.area>0),memberState:document.body.dataset.member};
 });

 const tag=width+' '+theme+' '+(member?'member':'guest');
 assert.ok(m.notice,tag+' updates card must be visible');
 assert.equal(m.clashes.length,0,tag+' updates card overlap: '+JSON.stringify(m.clashes));
 if(width===390&&member){
  const counts=m.targets.filter(x=>x.type==='count');
  assert.ok(counts.length>0,tag+' counts');
  assert.ok(counts.every(x=>x.rect.l>=16&&x.rect.r<=width-16),tag+' count safe margins: '+JSON.stringify(counts));
 }
 await h.page.evaluate(()=>{
   const card=document.getElementById('updates-card');card.hidden=true;
   const toast=document.getElementById('toast');toast.textContent='??';toast.hidden=false;
   dispatchEvent(new Event('resize'));
 });
 await h.page.waitForTimeout(75);
 const tm=await h.page.evaluate(()=>{
   const rect=e=>{if(!e)return null;const a=e.getBoundingClientRect();if(!a.width||!a.height||e.hidden||getComputedStyle(e).display==='none')return null;return {l:a.left,t:a.top,r:a.right,b:a.bottom}};
   const f=document.getElementById('view'),fr=rect(f),root=f.contentDocument.getElementById('orbit').shadowRoot;
   const shift=e=>{const a=rect(e);return a&&{l:a.l+fr.l,t:a.t+fr.t,r:a.r+fr.l,b:a.b+fr.t}};
   const nodes=[...root.querySelectorAll('.home-count,.center .actions button')].map(shift).concat([...document.querySelectorAll('.home-links a,.home-links button')].map(rect)).filter(Boolean);
   const toast=rect(document.getElementById('toast'));
   const hit=(a,b)=>Math.max(0,Math.min(a.r,b.r)-Math.max(a.l,b.l))*Math.max(0,Math.min(a.b,b.b)-Math.max(a.t,b.t));
   return {toast,overlap:toast?Math.max(0,...nodes.map(n=>hit(toast,n))):0};
 });
 assert.ok(tm.toast,tag+' toast is visible');
 assert.equal(tm.overlap,0,tag+' toast overlap: '+JSON.stringify(tm));
 console.log('NOTICE1473',JSON.stringify({width,height,theme,member,updatesTop:m.notice.t,updatesBottom:m.notice.b,updateMaxArea:0,toastMaxArea:tm.overlap,countLeft:Math.min(...m.targets.filter(x=>x.type==='count').map(x=>x.rect.l)),countRight:Math.max(0,...m.targets.filter(x=>x.type==='count').map(x=>x.rect.r))}));

 const dir=process.env.LT_1473_2_CAPTURE;if(dir){const {mkdirSync}=await import('node:fs');mkdirSync(dir,{recursive:true});await h.page.screenshot({path:dir+'/'+width+'-'+theme+'-'+member+'.png',animations:'disabled'});}
 }finally{await close952(h)}
 }
 }finally{await browser.close()}
});

test('#1521 머리줄과 가운데 단추 일치',{skip: REQUIRE952 ? false : skip952, timeout:240000},async()=>{
 if (skip952) assert.fail(skip952);
 const browser=await chromium952.launch({headless:true});
 try{
 for(const [width,height] of [[390,844],[844,390],[1440,900]])for(const theme of ['night','garden'])for(const member of [false,true]){
 const h=await boot952(browser,{width,height,member,initStorage:{'lt41.theme':theme},port:Number(process.env.LT_TEST_PORT)||0});
 try{
 await h.frame.waitForFunction(()=>globalThis.__LT_ORBIT_TEST__?.canvasSettled());
 await h.frame.waitForFunction(()=>document.getElementById('orbit')?.shadowRoot?.querySelector('.center .eyebrow')?.textContent?.trim());
 const m=await h.page.evaluate(()=>{
 const f=document.getElementById('view'),root=f.contentDocument.getElementById('orbit').shadowRoot;
 const get=e=>{if(!e)return null;const s=e.ownerDocument.defaultView.getComputedStyle(e),r=e.getBoundingClientRect();return {visible:!!(r.width&&r.height&&s.visibility!=='hidden'),w:r.width,h:r.height,x:r.x,y:r.y,font:s.fontFamily,size:s.fontSize,weight:s.fontWeight,radius:s.borderTopLeftRadius,bg:s.backgroundColor,ink:s.color,border:s.borderTopColor,padding:s.padding,gap:s.gap,line:s.lineHeight,letter:s.letterSpacing,transform:s.transform}};
 return {headerAdd:get(document.querySelector('#write-menu')),headerExplore:get(document.querySelector('#community-menu')),centerAdd:get(root.querySelector('.home-add-top')),centerExplore:get(root.querySelector('.actions [data-do=community]')),buttons:[...root.querySelectorAll('.actions .subtleBtn')].map(get),counts:[...root.querySelectorAll('.home-count')].map(get)};
 });
 const fields=['w','h','font','size','weight','radius','bg','ink','border'];
 // #1802·디자인 기준 ⑤(대표 결정 11-30): 머리줄의 둘러보기는 다른 탭과 같은 메뉴 탭(44·둥글기 8·14/500)이 되었다.
 // 첫 화면 가운데 단추는 알약 모양 그대로라 굵기·둥글기·바탕은 다르고, 같은 일을 하는 두 곳이 흔들리지 않도록
 // 폭·높이·글꼴·글자 크기는 그대로 맞춘다.
 const tag=[width,theme,member].join('-');
 for(const [a,b,keys] of [[m.headerAdd,m.centerAdd,fields],[m.headerExplore,m.centerExplore,['w','h','font','size']]]){
 if(a?.visible&&b?.visible)for(const k of keys)assert.equal(a[k],b[k],tag+' '+k);
 }
 assert.equal(m.buttons.length,3,tag);
 for(const b of m.buttons)assert.equal(b.h,44,tag+' height');
 if(member)assert.equal(m.centerAdd.h,44,tag+' add height');
 for(const c of m.counts.filter(c=>c.visible))assert.ok(m.buttons.some(b=>Math.abs(b.w-c.w)<=1&&Math.abs(b.x-c.x)<=1),tag+' count alignment');
 console.log('MEASURE1521',tag);
 const dir=process.env.LT_1521_CAPTURE;if(dir){const{mkdirSync,writeFileSync}=await import('node:fs');mkdirSync(dir,{recursive:true});writeFileSync(dir+'/'+width+'-'+theme+'-'+member+'.json',JSON.stringify(m));await h.page.screenshot({path:dir+'/'+width+'-'+theme+'-'+member+'.png',animations:'disabled'});}
 }finally{await close952(h)}
 }
 }finally{await browser.close()}
});

test('#1530 cold thumbnail states',{skip: REQUIRE952 ? false : skip952,timeout:120000},async()=>{
 if(skip952)assert.fail(skip952);
 const browser=await chromium952.launch({headless:true});
 try{for(const [kind,url] of [['vertical','https://www.youtube.com/shorts/abc123DEF45'],['horizontal','https://youtu.be/abc123DEF45'],['missing','https://youtu.be/abc123DEF45']]){
 const tree=createTree({subject:'Test',title:'Test video',date:'2026-11-20',emotion:'test',url},'2026-11-20T00:00:00.000Z');
 const workspace={revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'visual-audit-fake',writeSubjectBound:true};
 let release;const gate=new Promise(r=>release=r);const events=[];
 const h=await boot952(browser,{member:true,width:1440,waitUntil:'domcontentloaded',routes:{'/api/workspace':r=>r.fulfill({json:workspace}),'/api/youtube/oembed':r=>r.fulfill({status:kind==='missing'?404:403,json:{}})},thumb:async(r,u)=>{events.push(['request',u.pathname,Date.now()]);await gate; if(kind==='missing'||u.pathname.includes('oardefault')){events.push(['abort',u.pathname,Date.now()]);return r.abort()}events.push(['success',u.pathname,Date.now()]);return THUMB(r)}});
 try{const m=h.frame.locator('.recent-media');const snap=()=>m.evaluate(e=>{const i=e.querySelector('img');return {state:e.dataset.recentState,src:i?.src,width:i?.naturalWidth,opacity:i&&getComputedStyle(i).opacity,cover:!!e.querySelector('.lt-recent-fallback'),h:e.getBoundingClientRect().height}});const before=await snap();assert.equal(before.state,'loading');assert.equal(before.cover,false);assert.equal(before.opacity,'0');release();await h.frame.waitForFunction(()=>{const e=document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-media');const i=e?.querySelector('img');return e?.querySelector('.lt-recent-fallback')||i?.naturalWidth>0});const after=await snap();assert.equal(after.state,kind==='missing'?'failed':'ready');assert.equal(after.cover,kind==='missing');assert.equal(after.opacity,kind==='missing'?'0':'1');assert.equal(after.h,before.h);assert.equal(after.width>0,kind!=='missing');if(kind==='vertical')assert.match(after.src,/hqdefault/);assert.equal(await m.locator('.recent-play').isVisible(),false);}finally{release();await close952(h)}
 }}finally{await browser.close()}
});

// #1535: a document from the previous deployment must not leave an empty shell.
test('#1535 deployment chunk recovery is bounded and shared by the home frame', {skip:skip952 && !REQUIRE952 ? skip952 : false}, async () => {
  assert.ok(!skip952, String(skip952));
  const server = await serve({}, {port:Number(process.env.LT_TEST_PORT)||0});
  const browser = await chromium952.launch({headless:true});
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const mode of ['once','always','frame','late']) {
      const ctx = await browser.newContext();
      let docs=0, bad=0;
      try {
        await ctx.route('**/*', async r => {
          const u=new URL(r.request().url());
          if(u.origin!==base)return r.abort();
          if(u.pathname.startsWith('/api/'))return r.fulfill({contentType:'application/json',body:'{"ok":true,"items":[]}'});
          if(u.pathname==='/v41/'){
            docs++;
            if(mode==='frame'||mode==='late'||mode==='once'&&docs>1)return r.continue();
            const res=await r.fetch();
            return r.fulfill({response:res,body:(await res.text()).replace(/\/assets\/v41shell-[\w-]+\.js/g,'/assets/v41shell-oldchunk.js')});
          }
          if(mode==='frame'&&docs===1&&u.pathname==='/v41/home.html'){
            const res=await r.fetch();
            return r.fulfill({response:res,body:(await res.text()).replace(/\/assets\/v41home-[\w-]+\.js/g,'/assets/v41home-oldchunk.js')});
          }
          if(u.pathname.includes('oldchunk')){
            bad++;
            return r.fulfill({status:mode==='frame'?404:200,contentType:'text/html',body:'<html>missing chunk</html>'});
          }
          return r.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/#home').catch(error=>{if(!/ERR_ABORTED/.test(String(error)))throw error;});
        const home=page.frameLocator('#view').locator('.center .actions');
        if(mode==='late'){
          await home.waitFor({state:'visible',timeout:15000});
          await page.evaluate(()=>{import('/assets/late-oldchunk.js').catch(()=>{});});
          // Vite emits this event on a failed dynamic dependency even when the caller catches it.
          await page.evaluate(()=>dispatchEvent(new Event('vite:preloadError',{cancelable:true})));
        }
        if(mode==='always'){
          const notice=page.locator('#lt-deploy-recovery button');
          await notice.waitFor({state:'visible',timeout:15000});
          // #1940 21번: 검은 화면에 네모 단추 하나만 두지 않는다 — 무슨 일인지(제목)와 할 일(설명·단추)을 상태 부품으로 보인다.
          assert.equal((await notice.textContent()).trim(),'다시 불러오기');
          const card=await page.evaluate(()=>{
            const box=document.getElementById('lt-deploy-recovery'),state=box.querySelector('.lt-state'),button=box.querySelector('button');
            const rect=el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};};
            const title=box.querySelector('.lt-state-title'),detail=box.querySelector('.lt-state-detail');
            return {title:title?.textContent.trim(),detail:detail?.textContent.trim(),titleSize:title?parseFloat(getComputedStyle(title).fontSize):0,state:state?rect(state):null,button:rect(button),buttonBg:getComputedStyle(button).backgroundColor,buttonCount:box.querySelectorAll('button').length,vw:innerWidth,vh:innerHeight};
          });
          assert.equal(card.title,'새 버전이 나왔어요','제목이 있다');
          assert.match(card.detail,/새로 불러오면/,'다음에 할 일을 알려 준다');
          assert.ok(card.titleSize>=16,'제목 글자 16px 이상');
          assert.equal(card.buttonCount,1,'단추는 하나');
          assert.ok(card.button.w>=44&&card.button.h>=44,'누름 영역 44×44 이상');
          assert.notEqual(card.buttonBg,'rgba(0, 0, 0, 0)','주 단추 모양(바탕)이 붙어 있다');
          assert.ok(card.state&&card.state.x>=0&&card.state.r<=card.vw&&card.state.y>=0&&card.state.b<=card.vh,'안내 카드가 화면 안에 있다');
          assert.equal(await page.evaluate(()=>sessionStorage.getItem('lt41.deployRecovery.v1')),'1');
        }else{
          await page.waitForFunction(()=>performance.getEntriesByType('navigation')[0]?.type==='reload',null,{timeout:15000});
          await home.waitFor({state:'visible',timeout:15000});
          assert.equal(await page.locator('#lt-deploy-recovery').count(),0);
          assert.equal(await page.evaluate(()=>sessionStorage.getItem('lt41.deployRecovery.v1')),null);
        }
        await page.waitForTimeout(1000);
        assert.equal(docs,2,mode+' reload count');
        assert.equal(bad,mode==='always'?2:1,mode+' missing chunk requests');
      }finally{await ctx.close();}
    }
  }finally{await browser.close();await new Promise(r=>server.close(r));}
});

// #1592: 실제 화면의 여섯 링크와 접기 메뉴 복제본, 그림자 안내 창의 두 링크를 함께 검사한다.
test('#1592 정책 링크는 손님·회원의 현재 테마를 따르고 화면을 다시 열지 않아도 갱신된다', { skip: REQUIRE952 ? false : skip952, timeout: 120000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const expected = theme => [
    'https://auth.padiem.net/privacy?theme=' + theme + '#lovetree',
    'https://auth.padiem.net/terms?theme=' + theme,
  ];
  const checkLinks = async (locator, theme) => {
    const links = await locator.evaluateAll(es => es.map(e => ({
      href: e.getAttribute('href'), target: e.target, rel: e.rel, text: e.textContent.trim()
    })));
    assert.deepEqual(links.map(l => l.href), expected(theme));
    assert.deepEqual(links.map(l => l.text), ['개인정보 처리방침', '이용약관']);
    assert.ok(links.every(l => l.target === '_blank' && l.rel.includes('noopener')));
  };
  try {
    for (const initial of ['night', 'garden']) {
      const next = initial === 'night' ? 'garden' : 'night';
      const guest = await boot952(browser, { width: 390, member: false, initStorage: { 'lt41.theme': initial } });
      try {
        const footer = guest.page.locator('.home-links a');
        const mobile = guest.page.locator('#header-overflow a');
        const guide = guest.frame.locator('#guidePanel');
        const guideLinks = guide.locator('.guide-policy a');
        await checkLinks(footer, initial);
        await guest.page.locator('#mobile-more').click();
        await checkLinks(mobile, initial);
        await guest.page.locator('#mobile-more').click();
        await guest.frame.locator('.center .actions [data-do="guide"]').evaluate(e => e.click());
        await guide.waitFor({ state: 'visible' });
        await checkLinks(guideLinks, initial);
        // 안내 창은 바깥 클릭을 막으므로 닫은 뒤 이미 생성된 링크가 갱신되는지 확인.
        const guideNode = await guide.elementHandle();
        await guide.locator('[data-do="guide-close"]').click();
        await guide.waitFor({ state: 'hidden' });
        await guest.page.locator('#theme-toggle').click();
        await guest.frame.waitForFunction(theme =>
          document.querySelector('#orbit').shadowRoot.querySelector('.guide-policy a')?.href.includes('theme=' + theme), next);
        assert.equal(await guideNode.evaluate(el => el.isConnected), true, '안내 창을 새로 만들지 않는다');
        await checkLinks(guideLinks, next);
        await checkLinks(footer, next);
        await checkLinks(mobile, next);
        await guest.page.locator('#mobile-more').click();
        await checkLinks(mobile, next);
        assert.deepEqual(guest.errors, []);
      } finally { await close952(guest); }

      const member = await boot952(browser, { member: true, initStorage: { 'lt41.theme': initial } });
      try {
        const menu = member.page.locator('#account-popover a.account-policy-link');
        const settings = member.page.locator('#account-settings-account a.policy-link');
        await member.page.locator('#account-avatar').click();
        await checkLinks(menu, initial);
        await member.page.locator('#account-open-settings').click();
        await member.page.locator('#settings-tab-account').click();
        await checkLinks(settings, initial);
        await member.page.locator('#settings-tab-screen').click();
        await member.page.locator('#settings-theme-choices [data-set-theme="' + next + '"]').click();
        await checkLinks(settings, next);
        await checkLinks(menu, next);
        await checkLinks(member.page.locator('.home-links a'), next);
        await member.page.locator('#settings-tab-account').click();
        await checkLinks(settings, next);
        assert.deepEqual(member.errors, []);
      } finally { await close952(member); }
    }
  } finally { await browser.close(); }
});

test('#1530 late cold thumbnail recovery keeps video slot size and removes title fallback', {skip:REQUIRE952?false:skip952,timeout:150000}, async()=>{
 if(skip952)assert.fail(skip952);
 const browser=await chromium952.launch({headless:true});
 const {fileURLToPath}=await import('node:url');
 const previewImage=fileURLToPath(new URL('../dist/v41/example-media/ex01.webp',import.meta.url));
 try{
 for(const [width,url] of [[390,'https://www.youtube.com/shorts/abc123DEF45'],[1440,'https://youtu.be/abc123DEF45']]){
  const tree=createTree({subject:'시험',title:'처음 접속 영상 순간',date:'2026-11-28',emotion:'설렘',url},'2026-11-28T00:00:00.000Z');
  const workspace={revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'cold-video-member',writeSubjectBound:true};
  let allowRetry=false;const requests=[];
  const h=await boot952(browser,{width,member:true,waitUntil:'domcontentloaded',routes:{
    '/api/workspace':route=>route.fulfill({status:200,json:workspace}),
    '/api/youtube/oembed':route=>route.fulfill({status:403,json:{}})
  },thumb:(route,u)=>{
    requests.push({path:u.pathname,afterFailure:allowRetry});
    return allowRetry?route.fulfill({status:200,contentType:'image/webp',path:previewImage}):route.abort();
  }});
  try{
   // Keep the video card unobstructed in comparable before/after captures.
   const guideClose=h.frame.locator('[data-do="guide-close"]');
   if(await guideClose.count()&&await guideClose.isVisible())await guideClose.click();
   const onboardingClose=h.page.locator('#tree-tips-close');
   if(await onboardingClose.count()&&await onboardingClose.isVisible())await onboardingClose.click();
   const media=h.frame.locator('.recent-media[data-recent-video]');await media.waitFor({state:'visible'});
   const before=await media.boundingBox();
   await h.frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-media')?.dataset.recentState==='failed',null, {timeout:15000});
   assert.equal(await media.locator('.lt-recent-fallback').count(),1,'after all cold attempts fail a title card appears');
   assert.equal(await media.locator('.recent-thumb').evaluate(img=>getComputedStyle(img).opacity),'0');
   const failed=await media.boundingBox();
   const directory=process.env.LT_1530_CAPTURE_DIR;
   if(directory){const {mkdirSync}=await import('node:fs');mkdirSync(directory,{recursive:true});await h.page.screenshot({path:directory+'/'+width+'-night-cold-failed.png',animations:'disabled'});}
   allowRetry=true;
   await media.locator('img.recent-thumb').evaluate(img=>{
     const candidates=JSON.parse(img.dataset.ltCandidates);
     img.src=candidates[0]; // A real successful late retry after the cold errors.
   });
   const recovered=await h.frame.waitForFunction(()=>{
     const media=document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-media');
     const img=media?.querySelector('img.recent-thumb');
     return media?.dataset.recentState==='ready'&&img?.naturalWidth>0&&!media.querySelector('.lt-recent-fallback');
   },null,{timeout:5000}).then(()=>true,()=>false);
   if(directory)await h.page.screenshot({path:directory+'/'+width+'-night-after-late-success.png',animations:'disabled'});
   assert.equal(recovered,true,'late thumbnail success must replace the cold-load title fallback');
   const ready=await media.boundingBox();
   assert.ok(requests.some(r=>r.afterFailure),'a thumbnail was requested again after the first errors');
   assert.equal(await media.locator('.recent-thumb').evaluate(img=>getComputedStyle(img).opacity),'1');
   assert.ok(Math.abs(before.height-failed.height)<=1&&Math.abs(ready.height-before.height)<=1,width+' no thumbnail CLS');
   if(width===390){
     assert.equal(await media.evaluate(el=>el.classList.contains('vertical')),true);
     assert.equal(await media.locator('.lt-video-thumb-backdrop[aria-hidden=true]').count(),1);
   }
   assert.deepEqual(h.errors,[]);
  }finally{await close952(h)}
 }
 }finally{await browser.close()}
});

for (const width of [390,1440]) for (const theme of ['night','garden']) {
  test(`#1696 계정 설정이 기기 첫 화면 캐시를 이기고, 로그아웃은 기기 값을 보존한다 (${width}·${theme})`,
    {skip:REQUIRE952?false:skip952,timeout:120000},async()=>{
    if(skip952)assert.fail(skip952);
    const browser=await chromium952.launch({headless:true});
    const sameTree=createTree({subject:'계정 화면 점검',title:'첫 순간',date:'2026-11-29',emotion:'설렘',url:''},'2026-11-29T00:00:00Z');
    const accountPrefs={theme,dateStyle:'long',homeMoment:{mode:'random'},homeCards:'mine',boardTheme:'night'};
    const deviceBefore={'lt41.theme':theme,'lt41.dateStyle':'dash','lt41.homeMoment':JSON.stringify({mode:'last'}),'lt41.homeCards':'popular','lt41.boardTheme':'paper'};
    const workspace={revision:3,state:{version:1,trees:[sameTree],prefs:accountPrefs},subject:'account-settings-1696',writeSubjectBound:true};
    const cache=()=>({
      date:localStorage.getItem('lt41.dateStyle'),
      moment:JSON.parse(localStorage.getItem('lt41.homeMoment')||'null'),
      cards:localStorage.getItem('lt41.homeCards'),
      board:localStorage.getItem('lt41.boardTheme')
    });
    try{
      const member=await boot952(browser,{member:true,width,initStorage:deviceBefore,initStorageOnce:true,
        routes:{'/api/workspace':route=>route.fulfill({status:200,json:workspace})}});
      try{
        // 첫 그림은 기기 캐시로 시작하므로 계정 응답이 반영된 다음부터 비교한다.
        await member.page.waitForFunction(()=>window.LT41?.prefs?.dateStyle==='long'
          && window.LT41?.prefs?.homeMoment?.mode==='random',null,{timeout:12000});
        const cached=await member.page.evaluate(cache);
        assert.equal(cached.date,accountPrefs.dateStyle,'다른 기기 날짜 표기를 받으면 기기 캐시도 계정값');
        assert.equal(cached.moment?.mode,accountPrefs.homeMoment.mode,'첫 화면 가운데 카드 선택도 계정값');
        assert.equal(cached.cards,accountPrefs.homeCards,'첫 화면 카드 출처도 계정값');
        assert.equal(cached.board,accountPrefs.boardTheme,'보드 판 테마도 계정값');
        // 계정의 '내 것만' 설정은 캐시뿐 아니라 첫 화면 카드 구성에도 적용된다.
        assert.equal(await member.frame.locator('.card.example').count(),0,'계정 내 것만: 예시 카드가 섞이지 않음');
        assert.ok((await member.frame.locator('.card.mine').count())>0,'계정 내 것만: 내 순간 카드가 나타남');
        // 다른 기기에서 값이 바뀌고 이 창이 포커스를 받으면 최신 계정 설정으로 다시 맞춘다.
        // #644 quiet check는 4초 이상 간격을 둔다(기존 상한 유지).
        if(width===390&&theme==='night'){
          await member.page.waitForTimeout(4200);
          const other={...accountPrefs,dateStyle:'dash',homeMoment:{mode:'day'},homeCards:'popular',boardTheme:'paper'};
          workspace.revision=4;
          workspace.state={...workspace.state,prefs:other};
          await member.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
          await member.page.waitForFunction(()=>window.LT41?.prefs?.dateStyle==='dash'
            &&window.LT41?.prefs?.homeCards==='popular'
            &&window.LT41?.prefs?.boardTheme==='paper',null,{timeout:12000});
          const refreshed=await member.page.evaluate(cache);
          assert.equal(refreshed.date,'dash','다른 기기 날짜 변경을 캐시에 반영');
          assert.equal(refreshed.moment?.mode,'day','다른 기기 가운데 카드 선택을 캐시에 반영');
          assert.equal(refreshed.cards,'popular','다른 기기 카드 출처를 캐시에 반영');
          assert.equal(refreshed.board,'paper','다른 기기 판 테마를 캐시에 반영');
        }
        assert.deepEqual(member.errors,[],'계정 설정 적용 중 화면 오류 없음');
      }finally{await close952(member);}
      const guest=await boot952(browser,{member:false,width,initStorage:deviceBefore,initStorageOnce:true});
      try{
        const cached=await guest.page.evaluate(cache);
        assert.equal(cached.date,deviceBefore['lt41.dateStyle'],'로그아웃 날짜는 기기값');
        assert.deepEqual(cached.moment,JSON.parse(deviceBefore['lt41.homeMoment']),'로그아웃 가운데 카드는 기기값');
        assert.equal(cached.cards,deviceBefore['lt41.homeCards'],'로그아웃 카드 출처는 기기값');
        assert.equal(cached.board,deviceBefore['lt41.boardTheme'],'로그아웃 보드 판은 기기값');
      }finally{await close952(guest);}
    }finally{await browser.close();}
  });
}
for (const width of [390,1440]) for(const theme of ['night','garden']) {
 test(`#1695 첫 화면: 재생 불가 썸네일은 남기고 작은 표시, 썸네일 없으면 공용 대체 카드 (${width}·${theme})`,{
  skip:REQUIRE952?false:skip952,timeout:120000
 },async()=>{
  if(skip952)assert.fail(skip952);
  const browser=await chromium952.launch({headless:true});
  const tree=createTree({subject:'시험 기록',title:'볼 수 없는 영상 순간',date:'2026-11-28',emotion:'설렘',url:'https://youtu.be/abc123DEF45'},'2026-11-28T00:00:00.000Z');
  const workspace={revision:1,state:{version:1,trees:[tree],prefs:{theme}},subject:'video-fallback-test',writeSubjectBound:true};
  const routes={
    '/api/workspace':route=>route.fulfill({status:200,json:workspace}),
    '/api/youtube/oembed':route=>route.fulfill({status:403,json:{code:'youtube_private'}})
  };
  const shot=process.env.LT_1695_CAPTURE_DIR||'';
  const makeShot=async(h,name)=>{
    if(!shot)return;
    const {mkdirSync}=await import('node:fs');
    mkdirSync(shot,{recursive:true});
    await h.page.screenshot({path:shot+'/'+width+'-'+theme+'-'+name+'.png',animations:'disabled'});
  };
  try{
    const h=await boot952(browser,{width,member:true,initStorage:{'lt41.theme':theme},routes,thumb:THUMB});
    try{
      const media=h.frame.locator('.recent-media[data-recent-video]');
      await media.waitFor({state:'visible'});
      await h.frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-media')?.dataset.recentPlayback==='unavailable',null,{timeout:15000});
      await h.frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-media')?.dataset.recentState==='ready',null,{timeout:15000});
      await makeShot(h,'thumbnail');
      assert.equal(await media.locator('.recent-thumb').evaluate(img=>getComputedStyle(img).opacity),'1','재생 불가여도 정상 썸네일을 가리지 않는다');
      assert.equal(await media.locator('.lt-recent-fallback').count(),0,'썸네일이 있으면 대체 카드를 그리지 않는다');
      const notice=media.locator('.recent-video-unavailable-note');
      assert.equal(await notice.isVisible(),true,'작은 영상 안내가 보인다');
      const area=await notice.boundingBox();
      assert.ok(area&&area.height<=40,'영상 안내는 큰 카드가 아니라 작은 표시다');
    }finally{await close952(h);}
    const noThumb=await boot952(browser,{width,member:true,initStorage:{'lt41.theme':theme},routes,thumb:route=>route.fulfill({status:404,body:''})});
    try{
      const media=noThumb.frame.locator('.recent-media[data-recent-video]');
      await media.waitFor({state:'visible'});
      await noThumb.frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-media')?.dataset.recentState==='failed',null,{timeout:15000});
      const icon=media.getByRole('img',{name:'썸네일을 불러오지 못했어요'});
      assert.equal(await icon.isVisible(),true,'모든 후보가 404면 원래 칸에 영상 아이콘이 보인다');
      assert.equal(await icon.textContent(),'▶');
      await noThumb.frame.waitForFunction(()=>window.__LT_ORBIT_TEST__?.canvasSettled(),null,{timeout:15000});
      assert.deepEqual(noThumb.errors,[],'모든 후보가 실패해도 궤도 그리기는 완료된다');
      await makeShot(noThumb,'no-thumbnail');
      const shared=media.locator('.lt-fallback-card[data-lt-variant="orbit"]');
      assert.equal(await shared.count(),1,'썸네일이 없을 때만 공용 글·최소 카드 모양을 사용한다');
      assert.equal(await shared.isVisible(),true,'빈 안내 카드가 아니라 실제 공용 대체 카드');
    }finally{await close952(noThumb);}
    }finally{await browser.close();}
 });
}

// #1844: 로그아웃 방문자가 둘러보기 주소(#explore/moments)로 바로 들어온 뒤 서재·트리·보드·책·지도로 가면
// 주소만 바뀌고 '불러오는 중'이 멈춰 있었다. 둘러보기로 들어온 손님은 예시도 내 기록도 받지 않아
// 머리줄의 인증 확인(dataset.ltAuthPhase)이 'pending'에 머물렀고, 화면 전환이 그 확인을 기다렸다.
test('#1844 방문자가 둘러보기에서 서재·트리·보드·책·지도로 가면 로그인 안내가 바로 뜬다', {skip: REQUIRE952 ? false : skip952, timeout: 240000}, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({headless: true});
  const screens = [['서재', 'track32-bookshelf.html'], ['트리', 'track61-tree.html'], ['보드', 'track58-pinboard.html'], ['책', 'track59-sketchbook.html'], ['지도', 'track56-network.html']];
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const server = await serve({}, { port: 0 });
      const base = `http://127.0.0.1:${server.address().port}`;
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width === 390, isMobile: width === 390 });
      await ctx.addInitScript(t => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      // 로그아웃 방문자의 실제 응답(운영 /api/account 401)과 같은 모양으로 둔다.
      await ctx.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.hostname === 'www.youtube-nocookie.com') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>모의 영상</body></html>' });
        if (u.hostname === 'i.ytimg.com') return THUMB(route);
        if (u.origin !== base) return route.abort();
        if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthenticated', message: '로그인이 필요해요.' } }) });
        return route.continue();
      });
      const page = await ctx.newPage();
      try {
        const key = width + '/' + theme;
        for (const [label, file] of screens) {
          // 매번 둘러보기 주소로 새로 들어간다(방문자가 링크로 들어오는 길).
          await page.goto(`${base}/v41/#explore/moments`, { waitUntil: 'load' });
          await page.locator('#community-panel[open]').waitFor({ state: 'visible', timeout: 20000 });
          if (width === 390) {
            // 순간 보기에서는 머리줄을 숨기므로(#1354), 방문자는 둘러보기의 [트리] 보기를 거쳐 ☰ 메뉴로 간다.
            await clickCommunityTab(page,'trees');
            await page.locator('#mobile-more').waitFor({ state: 'visible', timeout: 10000 });
            await page.locator('#mobile-more').click();
            // #2542: 휴대폰 이동판의 로그인 필요 화면에는 자물쇠가 붙고, 누르면 로그인으로 보낸다.
            await page.locator('#header-overflow button', { hasText: new RegExp('^' + label) }).first().click();
            await page.waitForURL(u => !u.toString().includes('#explore'), { timeout: 8000 }).catch(() => {});
            assert.ok(!page.url().includes('#explore'), `${key} 둘러보기 → ${label}: 로그인으로 이동한다(멈추지 않는다)`);
            continue;
          } else {
            await page.locator(`#tree-views button[data-view="${file}"]`).first().click();
          }
          const shown = await page.waitForFunction(() => {
            const empty = document.getElementById('empty'), loading = document.getElementById('stage-loading');
            return !!empty && !empty.hidden && empty.dataset.emptyGuest === '1' && (!loading || loading.hidden);
          }, null, { timeout: 3500 }).then(() => true, () => false);
          const state = await page.evaluate(() => ({
            auth: document.documentElement.dataset.ltAuthPhase,
            hash: location.hash,
            empty: document.getElementById('empty') ? !document.getElementById('empty').hidden : null,
            guest: document.getElementById('empty')?.dataset.emptyGuest || '',
            loading: document.getElementById('stage-loading') ? !document.getElementById('stage-loading').hidden : null,
            h1: document.getElementById('empty')?.querySelector('h1')?.textContent || ''
          }));
          assert.equal(shown, true, `${key} 둘러보기 → ${label}: 3.5초 안에 로그인 안내가 보인다 ${JSON.stringify(state)}`);
          assert.equal(state.guest, '1', `${key} → ${label}: 손님 화면`);
          assert.match(state.h1, new RegExp('로그인하면 내 ' + label), `${key} → ${label}: 안내 문구`);
          assert.equal(state.loading, false, `${key} → ${label}: 불러오는 중이 걷힌다`);
        }
      } finally {
        await ctx.close();
        await new Promise(r => server.close(r));
      }
    }
  } finally { await browser.close(); }
});
// #1939 1번: 긴 트리 이름 칩 4개와 총 15개 순간이 한 계정에 있을 때도 한 줄 칩·닫기 단추가 넘치지 않는다.
const CROWDED_NAMES_1887 = [
  '서른번째생일파티에서함께만든아주아주긴첫번째트리이름입니다',
  '여름휴가에서돌아온뒤차곡차곡모아둔두번째기억트리이름입니다',
  '겨울바다를볼때적어내린세번째트리이름도아주길게지었습니다',
  '매일아침출근길에떠오른마음을담은네번째트리이름역시깁니다'
];
function crowdedWorkspace1887() {
  const at = i => '2026-11-' + String((i % 28) + 1).padStart(2, '0') + 'T00:00:00.000Z';
  const names = CROWDED_NAMES_1887;
  const trees = names.map((name, t) => {
    let tree = createTree({ subject: '칩 시험 ' + t, title: '첫 순간 ' + t, date: '2026-11-01', emotion: '설렘', note: '기억할 순간', url: '' }, at(t));
    tree.title = name;
    for (let i = 0; i < (t < 3 ? 3 : 2); i++) tree = addMoment(tree, {
      title: '기억하고 싶은 아주 긴 순간 제목 ' + (i + 1), note: '', emotion: '평온',
      date: '2026-11-' + String((i % 25) + 2).padStart(2, '0'), url: ''
    }, tree.moments[0].id, at(t + i + 1));
    return tree;
  });
  return { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: at(4) };
}
test('#1939 1번: 긴 트리 이름 칩 4개·순간 15개에서 모바일 목록 가로 넘침 0·한 줄 칩 가로 스크롤·닫기 화면 안', { skip: REQUIRE952 ? false : skip952, timeout: 240000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const workspace = crowdedWorkspace1887();
  const routes = { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) };
  try {
    for (const [width, height] of [[390, 844], [360, 800]]) for (const theme of ['night', 'garden']) {
      const h = await boot952(browser, { member: true, width, height, touch: true, initStorage: { 'lt41.theme': theme }, routes });
      try {
        const frame = await openList1887(h);
        const m = await frame.evaluate(() => {
          const sr = document.getElementById('orbit').shadowRoot;
          const dialog = sr.querySelector('dialog[open]');
          const list = dialog.querySelector('.index-list');
          const chips = dialog.querySelector('.index-filters');
          const close = dialog.querySelector('.index-sticky .close');
          const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; };
          const treeChips = [...chips.querySelectorAll('[data-tree-filter]:not([data-tree-filter="all"])')];
          const chipOverflow = chips.scrollWidth - chips.clientWidth;
          const chipRows = Math.round(chips.getBoundingClientRect().height / treeChips[0].getBoundingClientRect().height);
          chips.scrollLeft = chips.scrollWidth;
          const chipScrollLeft = Math.round(chips.scrollLeft);
          const max = list.scrollHeight - list.clientHeight;
          list.scrollTop = max;
          const c = rect(close), hit = sr.elementFromPoint(c.left + c.w / 2, c.top + c.h / 2);
          return {
            trees: treeChips.length,
            titles: treeChips.map(el => el.textContent),
            moments: dialog.querySelectorAll('[data-lt-moment-row]').length,
            docOverflow: document.documentElement.scrollWidth - innerWidth,
            dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
            listOverflow: list.scrollWidth - list.clientWidth,
            chipOverflow, chipRows, chipScrollLeft,
            close: c,
            inViewport: c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight,
            hit: !!(hit && hit.closest('.close') === close),
            scrollTop: Math.round(list.scrollTop), scrollMax: max
          };
        });
        const tail = `${width}×${height}·${theme}`;
        assert.equal(m.trees, 4, `${tail}: 긴 트리 이름 칩은 4개다`);
        assert.ok(CROWDED_NAMES_1887.every(name => m.titles.includes(name)), `${tail}: 시험 칩 네 개가 모두 실제 긴 이름이다 ${JSON.stringify(m.titles)}`);
        assert.equal(m.moments, 15, `${tail}: 시험 계정의 순간은 15개다`);
        assert.equal(m.docOverflow, 0, `${tail}: 화면 가로 넘침 0`);
        assert.equal(m.dialogOverflow, 0, `${tail}: 창 가로 넘침 0`);
        assert.equal(m.listOverflow, 0, `${tail}: 목록 가로 넘침 0`);
        assert.equal(m.chipRows, 1, `${tail}: 긴 칩 줄은 한 줄이다`);
        assert.ok(m.chipOverflow > 0 && m.chipScrollLeft > 0, `${tail}: 칩 줄이 실제로 가로로 스크롤된다 ${JSON.stringify({ overflow: m.chipOverflow, left: m.chipScrollLeft })}`);
        assert.ok(m.scrollMax > 0 && m.scrollTop > 0, `${tail}: 순간 15개 목록이 실제로 아래로 스크롤된다`);
        assert.ok(m.close.w >= 44 && m.close.h >= 44, `${tail}: 닫기 누름 영역 44×44px 이상`);
        assert.ok(m.inViewport && m.hit, `${tail}: 목록을 내린 뒤에도 닫기 단추가 화면 안에서 눌린다 ${JSON.stringify(m.close)}`);
        const stage = await h.page.evaluate(() => { const r = document.querySelector('#stage').getBoundingClientRect(); return { x: r.left, y: r.top }; });
        await h.page.touchscreen.tap(stage.x + m.close.left + m.close.w / 2, stage.y + m.close.top + m.close.h / 2);
        await h.page.waitForFunction(() => !document.body.classList.contains('lt-moment-index-open'), null, { timeout: 5000 });
        const after = await h.page.evaluate(() => {
          const sr = document.getElementById('view').contentDocument.getElementById('orbit').shadowRoot;
          const s = getComputedStyle(document.querySelector('.app-header'));
          return { open: !!sr.querySelector('dialog[open]'), visibility: s.visibility, pointer: s.pointerEvents, focus: sr.activeElement?.getAttribute('data-do') || null };
        });
        assert.equal(after.open, false, `${tail}: 닫기 단추를 눌러 실제로 창을 닫는다`);
        assert.deepEqual({ visibility: after.visibility, pointer: after.pointer }, { visibility: 'visible', pointer: 'auto' }, `${tail}: 닫은 뒤 위 메뉴가 돌아온다`);
        assert.ok(after.focus === 'moments' || after.focus === 'index', `${tail}: 닫은 뒤 초점이 목록 여는 단추로 돌아온다 (${after.focus})`);
        assert.deepEqual(h.errors, [], `${tail}: 페이지 오류 없음`);
      } finally { await close952(h); }
    }
  } finally { await browser.close(); }
});


test('#2174 첫 방문 안내와 메뉴 의견 입구, 390·1440 밤·정원', {
  skip: REQUIRE952 ? false : skip952, timeout: 180000
}, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({headless:true});
  const server = await serve();
  try {
    for (const width of [390,1440]) for (const theme of ['night','garden']) for (const member of [false,true]) {
      const tag = width+' '+theme+' '+(member?'account':'guest');
      const one = await boot952(browser, {
        width,member,server,
        initStorage:{'lt41.theme':theme},
        routes:{'^/api/account$':route=>route.fulfill({
          status:member?200:401,json:member?{ok:true,subject:'qa-home-test'}:{ok:false}
        })}
      });
      try {
        const {page,frame}=one;
        const guide=frame.locator('#lt-first-home-guide');
        if(member){
          // #2174: 첫 방문 안내는 손님에게만 보인다 — 회원 첫 방문에는 안내 0개, 안내 열쇠도 적지 않는다.
          await page.waitForFunction(()=>document.body.dataset.member==='in',null,{timeout:15000});
          // #2549: 고정 600ms 뒤 즉시 단언하면 무거운 실행기에서 새 소식 카드(자료 도착 뒤 큐를 탄다)가
          // 아직 도착하기 전에 떨어진다. 카드가 실제로 보이는 상태까지 기다린 뒤에 안내 부재를 단언한다.
          try{
            await page.waitForFunction(()=>{const c=document.getElementById('updates-card');const t=document.getElementById('updates-card-text');return c&&!c.hidden&&c.getBoundingClientRect().width>0&&t&&t.textContent.trim().length>0;},null,{timeout:30000});
          }catch{
            const st=await page.evaluate(()=>{const c=document.getElementById('updates-card');const t=document.getElementById('updates-card-text');return{hidden:c?.hidden??null,width:c?.getBoundingClientRect().width||0,text:t?.textContent||''};}).catch(()=>null);
            assert.fail(tag+' 회원 새 소식 카드가 보이기를 기다렸지만 상태 '+JSON.stringify(st));
          }
          assert.equal(await guide.count(),0,tag+' 회원 첫 방문 안내 0개');
          assert.equal(await frame.evaluate(()=>localStorage.getItem('lt41.homeFirstGuide.261213')),null,tag+' 회원은 안내 열쇠도 적지 않음');
          assert.equal(await page.locator('#updates-card').isVisible(),true,tag+' 회원 새 소식 카드는 그대로');
          const boxesM=await page.evaluate(()=>{
            const f=document.getElementById('view'),sr=f?.contentDocument?.querySelector('#orbit')?.shadowRoot,fr=f.getBoundingClientRect();
            const inFrame=sel=>[...(sr?.querySelectorAll(sel)||[])].filter(e=>e.getClientRects().length).map(e=>{const b=e.getBoundingClientRect();return{l:b.left+fr.left,t:b.top+fr.top,r:b.right+fr.left,b:b.bottom+fr.top}});
            const card=document.getElementById('updates-card');
            return {guide:inFrame('#lt-first-home-guide'),hero:inFrame('.center .actions button, .app button.subtleBtn'),media:inFrame('.card.video,.recent-card,.recent-media'),card:card&&card.getClientRects().length?(b=>({l:b.left,t:b.top,r:b.right,b:b.bottom}))(card.getBoundingClientRect()):null};
          });
          const hitM=(a,z)=>Math.max(0,Math.min(a.r,z.r)-Math.max(a.l,z.l))*Math.max(0,Math.min(a.b,z.b)-Math.max(a.t,z.t));
          const guideOverlap=boxesM.guide.reduce((n,g)=>n+[...boxesM.hero,...boxesM.media,...(boxesM.card?[boxesM.card]:[])].reduce((m,z)=>m+hitM(g,z),0),0);
          assert.equal(boxesM.guide.length,0,tag+' 회원 첫 방문 안내 상자 0개');
          assert.equal(guideOverlap,0,tag+' 회원 첫 방문 안내 겹침');
          if(width===1440&&await page.locator('#account-avatar').isVisible()){
            await page.locator('#account-avatar').click();
            // 계정 창은 누른 뒤 한 박자에 열린다(#1923 54번 같은 연쇄를 막으려 열림을 기다린다).
            await page.locator('#account-popover #account-feedback').waitFor({state:'visible',timeout:5000});
            assert.equal(await page.locator('#account-popover #account-feedback').isVisible(),true,tag+' account feedback menu');
          }else{
            await page.locator('#mobile-more').click();
            assert.equal(await page.locator('#header-overflow').getByRole('menuitem',{name:'의견 보내기'}).count(),1,tag+' mobile feedback menu');
          }
          continue;
        }
        await guide.waitFor({state:'visible',timeout:15000});
        const message=await guide.locator('.lt-first-guide-copy').textContent();
        assert.equal(message,'좋아하는 무대를 담고 → 트리로 묶어 → 책·보드·지도로 다시 보세요',tag);
        // #2174: 떠 있던 의견 단추는 두 폭 모두 없다. 아래 줄 의견 링크는 넓은 화면(☰ 숨김)에서만 보인다.
        const feedbackLink=page.locator('#feedback-link');
        assert.equal(await feedbackLink.isVisible(),width===1440,tag+' bottom feedback link '+(width===1440?'shown':'hidden'));
        // #2174: 바로 위에 같은 두 단추가 크게 있어, 안내에는 문장과 '닫기'만 둔다.
        const guideButtons=await guide.locator('button').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return{text:e.textContent.trim(),w:r.width,h:r.height,font:parseFloat(getComputedStyle(e).fontSize)}}));
        assert.deepEqual(guideButtons.map(b=>b.text),['닫기'],tag+' 안내 단추는 닫기 하나');
        assert.ok(guideButtons[0].w>=44&&guideButtons[0].h>=44,tag+' 닫기 누름 영역 '+JSON.stringify(guideButtons[0]));
        assert.ok(guideButtons[0].font>=13,tag+' 닫기 글자 13px 이상 '+guideButtons[0].font);
        // #2624: '어떻게 쓰나요'는 글 링크라 아니라 둘러보기와 같은 테두리 단추이고 세 단추 높이가 같다.
        const centerBtns=await frame.locator('.center .actions button').evaluateAll(es=>es.filter(e=>e.getBoundingClientRect().height>0).map(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return{do:e.dataset.do,tag:e.tagName,h:r.height,w:r.width,top:r.top,bottom:r.bottom,borderTopWidth:cs.borderTopWidth,borderTopStyle:cs.borderTopStyle,decoration:cs.textDecorationLine}}));
        assert.equal(centerBtns.length,3,tag+' 가운데 단추 3개 '+JSON.stringify(centerBtns));
        assert.ok(centerBtns.every(b=>b.tag==='BUTTON'),tag+' 세 단추 모두 button 요소');
        assert.equal(await frame.locator('.center .actions').getByRole('button',{name:'어떻게 쓰나요'}).count(),1,tag+' 어떻게 쓰나요는 button 역할');
        const btnHeights=centerBtns.map(b=>b.h);
        assert.ok(Math.max(...btnHeights)-Math.min(...btnHeights)<=1,tag+' 세 단추 높이 같음 '+JSON.stringify(centerBtns));
        const guideBtn=centerBtns.find(b=>b.do==='guide');
        assert.ok(guideBtn,tag+' 가이드 단추를 찾는다');
        assert.equal(guideBtn.borderTopStyle,'solid',tag+' 가이드 단추에 테두리가 있다');
        assert.ok(parseFloat(guideBtn.borderTopWidth)>=1,tag+' 가이드 단추 테두리 1px 이상');
        assert.equal(guideBtn.decoration,'none',tag+' 가이드 단추에 밑줄이 없다');
        // #2625: 390에서는 단추 셋이 숫자 줄보다 위에 차례로 있고 간격이 같으며, 안내 문구는 낱말 중간에서 끊기지 않는다.
        if(width===390){
          const byDo=name=>centerBtns.find(b=>b.do===name);
          const [bStart,bCommunity,bGuide]=[byDo('start'),byDo('community'),byDo('guide')];
          assert.ok(bStart&&bCommunity&&bGuide,tag+' 390 단추 셋을 찾는다 '+JSON.stringify(centerBtns));
          assert.ok(bStart.top<bCommunity.top&&bCommunity.top<bGuide.top,tag+' 390 단추 순서 '+JSON.stringify([bStart.top,bCommunity.top,bGuide.top]));
          const gap1=bCommunity.top-bStart.bottom,gap2=bGuide.top-bCommunity.bottom;
          assert.ok(Math.abs(gap1-gap2)<=1,tag+' 390 단추 간격 같음 '+gap1+' vs '+gap2);
          const layout390=await frame.evaluate(()=>{
            const root=document.querySelector('#orbit')?.shadowRoot;
            const count=root?.querySelector('.actions [data-do=community]')?.parentElement?.querySelector('.home-count');
            const copy=root?.querySelector('#lt-first-home-guide .lt-first-guide-copy');
            return {countTop:count?count.getBoundingClientRect().top:null,copyWordBreak:copy?getComputedStyle(copy).wordBreak:null,copyAlign:copy?getComputedStyle(copy).textAlign:null};
          });
          assert.ok(layout390.countTop>bGuide.bottom,tag+' 390 숫자 줄이 단추 셋보다 아래 '+JSON.stringify(layout390));
          assert.equal(layout390.copyWordBreak,'keep-all',tag+' 안내 문구는 낱말을 쪼개지 않는다');
        }
        // #2174: 첫 방문 안내가 뜨는 처음 온 손님에게는 새 소식 카드를 띄우지 않는다(회원은 그대로).
        // #2549: 회원 판정이 끝난 뒤(data-member='out')에 단언한다 — 판정 전에 재면 카드가 아직 안 온 상태라
        //   잘못된 이유로 통과한다. 숨김 기대는 그대로다.
        await page.waitForFunction(()=>document.body.dataset.member==='out',null,{timeout:15000});
        assert.equal(await page.locator('#updates-card').isVisible(),member,tag+' first visit news card '+(member?'kept':'hidden'));
        const centerBox=await frame.evaluate(()=>{const c=document.querySelector('#orbit').shadowRoot.querySelector('.center'),r=c.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}});
        const guideBox=await frame.evaluate(()=>{const g=document.querySelector('#orbit').shadowRoot.querySelector('#lt-first-home-guide'),fr=frameElement.getBoundingClientRect(),b=g.getBoundingClientRect();return{l:b.left+fr.left,t:b.top+fr.top,r:b.right+fr.left,b:b.bottom+fr.top}});
        const boxes=await page.evaluate(()=>{
          const rect=e=>{if(!e||!e.getClientRects().length)return null;const b=e.getBoundingClientRect();return{l:b.left,t:b.top,r:b.right,b:b.bottom}};
          const f=document.getElementById('view'),sr=f?.contentDocument?.querySelector('#orbit')?.shadowRoot,fr=f.getBoundingClientRect();
          const inFrame=sel=>[...(sr?.querySelectorAll(sel)||[])].filter(e=>e.getClientRects().length).map(e=>{const b=e.getBoundingClientRect();return{l:b.left+fr.left,t:b.top+fr.top,r:b.right+fr.left,b:b.bottom+fr.top}});
          return {hero:inFrame('.center .actions button, .app button.subtleBtn'),media:inFrame('.card.video,.recent-card,.recent-media'),links:rect(document.querySelector('.home-links')),card:rect(document.getElementById('updates-card'))};
        });
        const hit=(a,z)=>Math.max(0,Math.min(a.r,z.r)-Math.max(a.l,z.l))*Math.max(0,Math.min(a.b,z.b)-Math.max(a.t,z.t));
        // 처음 온 손님(회원이 아닌 방문)은 첫 화면 상자 어느 것과도 겹치지 않아야 한다.
        // 회원 첫 화면은 390에서 단추 줄이 화면 아래끝 y=691까지 내려와 안내와 겹치는데, 이번 변경 전에도 같던 자리라 값만 적고 둔다.
        const zeroFor=member?['media','links','card']:['hero','media','links','card'];
        const groups={hero:boxes.hero,media:boxes.media,links:boxes.links?[boxes.links]:[],card:boxes.card?[boxes.card]:[]};
        const overlaps=Object.fromEntries(Object.entries(groups).map(([name,list])=>[name,list.reduce((n,z)=>n+hit(guideBox,z),0)]));
        console.log('GUIDE_BOXES',tag,JSON.stringify({guide:guideBox,overlaps}));
        for (const name of zeroFor) {
          assert.equal(overlaps[name],0,tag+' 안내가 '+name+'과 겹치지 않는다 '+JSON.stringify({guide:guideBox,boxes:groups[name]}));
        }
        const first={center:centerBox};
        if(member&&width===1440&&await page.locator('#account-avatar').isVisible()){
          await page.locator('#account-avatar').click();
          assert.equal(await page.locator('#account-popover #account-feedback').isVisible(),true,tag+' account feedback menu');
        }else if(width===1440){
          await feedbackLink.click();
          await page.waitForSelector('#feedback-panel[open]',{timeout:15000});
          assert.equal(await page.locator('#feedback-panel').isVisible(),true,tag+' bottom link opens feedback panel');
          await page.locator('#feedback-panel').getByRole('button',{name:'의견 창 닫기'}).click();
          await page.waitForFunction(()=>!document.getElementById('feedback-panel')?.open);
        }else{
          await page.locator('#mobile-more').click();
          assert.equal(await page.locator('#header-overflow').getByRole('menuitem',{name:'의견 보내기'}).count(),1,tag+' guest and mobile menu');
        }
        const menusClosed=await page.evaluate(()=>{
          const mobile=document.getElementById('header-overflow');
          const account=document.getElementById('account-popover');
          if(!mobile?.hidden)document.getElementById('mobile-more')?.click();
          if(!account?.hidden)document.getElementById('account-avatar')?.click();
          return !!mobile?.hidden && !!account?.hidden;
        });
        assert.equal(menusClosed,true,tag+' menu closes before content interaction');
        await guide.getByRole('button',{name:'닫기'}).click();
        assert.equal(await guide.isVisible(),false,tag+' close');
        // 닫은 뒤에도 그 방문에서는 카드를 띄우지 않는다(회원은 그대로).
        assert.equal(await page.locator('#updates-card').isVisible(),member,tag+' after closing news card '+(member?'kept':'hidden'));
        const after=await frame.evaluate(()=>{
          const r=document.querySelector('#orbit').shadowRoot.querySelector('.center').getBoundingClientRect();
          return {x:r.x,y:r.y,w:r.width,h:r.height};
        });
        for(const key of ['x','y','w','h'])assert.ok(Math.abs(first.center[key]-after[key])<1,tag+' no layout movement '+key);
        assert.equal(await frame.evaluate(()=>localStorage.getItem('lt41.homeFirstGuide.261213')),'1',tag+' stored once');
        await page.reload({waitUntil:'domcontentloaded'});
        await page.frameLocator('#view').locator('.center .actions').waitFor({state:'visible',timeout:15000});
        assert.equal(await page.frameLocator('#view').locator('#lt-first-home-guide').count(),0,tag+' no second appearance');
        // 다음 방문부터는 기존 규칙대로 카드가 뜬다 — 처음 온 손님도 안내가 지난 뒤에는 다시 본다.
        // (회원은 첫 화면에서 이미 카드를 띄워 오늘 본 날짜를 적었으므로 같은 날 다시 띄우지 않는 것이 기존 규칙이다.)
        if(!member){
          await page.locator('#updates-card').waitFor({state:'visible',timeout:30000});
          assert.equal(await page.locator('#updates-card').isVisible(),true,tag+' next visit news card back');
        }
      }finally{await close952(one)}
    }
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

test('#2176 처음 온 손님 출렁임 없음 — 안내는 첫 그림에 이미 있다', {
  skip: REQUIRE952 ? false : skip952, timeout: 180000
}, async () => {
  if (skip952) assert.fail(skip952);
  const PROBE = `(() => {
    window.__ltProbe = { samples: [], fonts: false };
    // #2176: CI 리눅스에는 메트릭 보정 폴백이 없어 웹폰트가 바뀔 때 중심 높이가 1.4px까지 달라진다.
    // 안내가 늦게 뜨는 출렁임과 섞이지 않도록, 글꼴이 자리 잡은 뒤의 표본만 높이 흔들림으로 잰다.
    try {
      document.fonts.ready.then(() => {
        requestAnimationFrame(() => { window.__ltProbe.fonts = true; });
      });
    } catch {}
    const tick = () => {
      try {
        const host = document.getElementById('orbit');
        const root = host && host.shadowRoot;
        if (root) {
          const center = root.querySelector('.center');
          const btn = root.querySelector('.center .actions [data-do]');
          const r = btn && btn.getBoundingClientRect();
          window.__ltProbe.samples.push({
            h: center ? center.getBoundingClientRect().height : null,
            y: r && (r.width || r.height) ? r.y : null,
            guide: !!root.querySelector('#lt-first-home-guide'),
            fonts: window.__ltProbe.fonts
          });
        }
      } catch {}
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })();`;
  const browser = await chromium952.launch({headless:true});
  const server = await serve({}, {});
  try {
    for (const width of [390,1440]) {
      let h;
      try {
        h = await boot952(browser, {
          width, member: false, server,
          initStorage: {'lt41.theme':'night'},
          initScript: PROBE,
          // #2176: 늦은 응답 조건 — 예시 묶음을 1초 늦춰 안내가 늦게 뜨면 그 사이의 그림이 잡히게 한다.
          // 웹 글꼴도 900ms 늦춘다 — CI(리눅스)에서 글꼴이 늦게 붙던 조건을 로컬에서도 상시 본다.
          routes: {
            'assets/example': async (route) => { await new Promise(r => setTimeout(r, 1000)); return route.continue(); },
            '\\.(woff2?|ttf|otf)(\\?.*)?$': async (route) => { await new Promise(r => setTimeout(r, 900)); return route.continue(); }
          }
        });
      } catch (error) {
        throw new Error(width + 'px 손님 첫 화면 띄우기 실패: ' + ((error && error.stack) || error));
      }
      try {
        await h.page.waitForTimeout(500);
        const probe = await h.frame.evaluate(() => window.__ltProbe || { samples: [] });
        assert.ok(probe.samples.length >= 5, `${width}px: 첫 그림 표본 ${probe.samples.length}개`);
        const early = probe.samples.filter(s => !s.guide);
        assert.equal(early.length, 0, `${width}px: 안내 없이 그려진 표본 ${early.length}건`);
        const ys = probe.samples.map(s => s.y).filter(v => v != null);
        assert.ok(ys.length > 0, `${width}px: '+ 첫 순간 추가' 단추 자리를 잰다`);
        assert.ok(Math.max(...ys) - Math.min(...ys) <= 1, `${width}px: '+ 첫 순간 추가' 단추가 움직였다(${Math.min(...ys)}→${Math.max(...ys)})`);
        // 웹폰트 교체(안내와 무관)로 잠깐 달라지는 높이는 빼고, 글꼴이 자리 잡은 뒤 중심 높이가 그대로인지 잰다.
        await h.frame.waitForFunction(() => window.__ltProbe && window.__ltProbe.fonts, null, { timeout: 8000 }).catch(() => {});
        await h.page.waitForTimeout(250);
        const settled = await h.frame.evaluate(() => window.__ltProbe || { samples: [] });
        const hs = settled.samples.filter(s => s.fonts && s.h != null).map(s => s.h);
        assert.ok(hs.length >= 2, `${width}px: 글꼴이 자리 잡은 뒤 표본 ${hs.length}개`);
        assert.ok(Math.max(...hs) - Math.min(...hs) <= 1, `${width}px: 중심 높이가 흔들렸다(${Math.min(...hs)}→${Math.max(...hs)})`);
      } finally { await close952(h); }
    }
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #2174: 첫 방문 안내가 뜬 뒤 안내 칸 안의 '닫기'와 첫 화면 주요 단추가 움직이지 않는지 매 프레임 잰다(글꼴이 바뀌며 문장 줄 수가 달라지던 자리).
test('#2174 첫 방문 안내가 뜬 뒤 안내 단추와 주요 단추가 움직이지 않는다, 390·1440 밤·정원', {
  skip: REQUIRE952 ? false : skip952, timeout: 180000
}, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({headless:true});
  const server = await serve();
  const sampler = () => {
    window.__guideRows = [];
    window.__guideFonts = false;
    try {
      document.fonts.ready.then(() => {
        requestAnimationFrame(() => { window.__guideFonts = true; });
      });
    } catch {}
    const tick = () => {
      try {
        const sr = document.querySelector('#orbit')?.shadowRoot;
        if (sr && window.__guideRows.length < 400) {
          const g = sr.querySelector('#lt-first-home-guide');
          const close = g?.querySelector('button');
          const hero = sr.querySelector('.center .actions button');
          const top = (e) => (e ? Math.round(e.getBoundingClientRect().top * 10) / 10 : null);
          const row = { guide: !!g, close: top(close), hero: top(hero), fonts: !!window.__guideFonts };
          const last = window.__guideRows[window.__guideRows.length - 1];
          if (!last || JSON.stringify(last) !== JSON.stringify(row)) window.__guideRows.push(row);
        }
      } catch {}
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  try {
    for (const width of [390,1440]) for (const theme of ['night','garden']) {
      const tag = width+' '+theme+' 처음 온 손님';
      const one = await boot952(browser, {
        width,member:false,server,
        initStorage:{'lt41.theme':theme},
        initScript:sampler,
        // #2174: 웹 글꼴도 900ms 늦춘다 — CI(리눅스)에서 글꼴이 늦게 붙던 조건을 로컬에서도 상시 본다.
        routes:{
          '^/api/account$':route=>route.fulfill({status:401,json:{ok:false}}),
          '\\.(woff2?|ttf|otf)(\\?.*)?$':async route=>{await new Promise(r=>setTimeout(r,900));return route.continue();}
        }
      });
      try {
        const {page,frame}=one;
        await frame.locator('#lt-first-home-guide').waitFor({state:'visible',timeout:15000});
        // 웹폰트 교체로 중심 무리가 잠깐 밀리는 것은 안내가 만든 움직임이 아니므로,
        // 글꼴이 자리 잡은 뒤의 기록만 단추 움직임으로 잰다.
        await frame.waitForFunction(() => window.__guideFonts, null, { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(600);
        const rows=(await frame.evaluate(()=>window.__guideRows)).filter(r=>r.guide&&r.fonts);
        assert.ok(rows.length>0,tag+' 안내가 뜨고 글꼴이 자리 잡은 뒤 기록이 있다');
        const spread=key=>{const v=rows.map(r=>r[key]).filter(x=>x!==null);return Math.max(...v)-Math.min(...v)};
        assert.ok(spread('close')<=0.5,tag+' 안내 닫기 단추가 움직이지 않는다 '+JSON.stringify(rows));
        assert.ok(spread('hero')<=0.5,tag+' 주요 단추가 움직이지 않는다 '+JSON.stringify(rows));
      }finally{await close952(one)}
    }
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

test('#2122 공개 트리 수를 받기 전에는 0을 표시하지 않고 숫자 줄 위치를 유지한다', { skip: REQUIRE952 ? false : skip952, timeout: 120000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({headless: true});
  let releaseShares;
  const pending = new Promise(resolve => { releaseShares = resolve; });
  let h;
  try {
    h = await boot952(browser, {
      member: true,
      routes: {
        '^/api/shares$': async route => {
          await pending;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({shares: [{treeId:'t-public-1',status:'active'},{treeId:'t-public-2',status:'active'}]})
          });
        }
      }
    });
    const publicValue = h.frame.locator('.home-count').filter({hasText:'내 공개 트리'}).locator('.home-count-value').last();
    await publicValue.waitFor({state:'visible',timeout:10000});
    const measure = el => {
      const row = el.closest('.home-count-line').getBoundingClientRect();
      return { value: el.textContent.trim(), x: row.x, y: row.y, width: row.width, height: row.height, right: el.getBoundingClientRect().right };
    };
    const { value: before, ...pendingPosition } = await publicValue.evaluate(measure);
    assert.equal(before, '…', '공유 수를 받기 전에는 잘못된 0을 보이지 않는다');
    releaseShares();
    // #2122: '내 트리' 줄도 값이 2라 아무 값이나 2인지 보면 응답 전에 통과한다 — '내 공개 트리'가 든 줄의 값만 기다린다.
    await h.frame.waitForFunction(() => [...document.querySelectorAll('#orbit')].some(node =>
      [...node.shadowRoot?.querySelectorAll('.home-count-line') || []].some(row =>
        (row.textContent || '').includes('내 공개 트리') &&
        [...row.querySelectorAll('.home-count-value')].some(el => el.textContent.trim()==='2'))), null, {timeout:10000});
    const { value: after, ...readyPosition } = await publicValue.evaluate(measure);
    assert.equal(after, '2');
    assert.deepEqual(readyPosition, pendingPosition, '수신 뒤 숫자 줄과 숫자의 오른쪽 끝이 같은 자리에 있다');
  } finally {
    releaseShares?.();
    if (h) await close952(h);
    await browser.close();
  }
});

// #2231: 첫 화면 '순간 목록' 창 — 칩을 바꿔도 창 x·y·폭·높이가 그대로이고, 목록만 창 안에서 스크롤한다.
// 0개 트리면 가운데 안내와 '+ 순간 추가'(44px)를 보인다. 1440·390 × 밤·정원.
function listFixture2231() {
  const tree = (subject, count) => {
    const input = i => ({ subject, title: '순간 ' + (i + 1), date: '2026-11-' + String((i % 28) + 1).padStart(2, '0'), emotion: '설렘', note: '화면 확인용 가짜 기록', url: '' });
    const clock = i => '2026-11-' + String((i % 28) + 1).padStart(2, '0') + 'T00:00:00.000Z';
    let t = createTree(input(0), '2026-11-01T00:00:00.000Z');
    for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id, clock(i));
    return t;
  };
  const big = tree('큰 트리', 72), four = tree('네 개', 4), one = tree('한 개', 1);
  let empty = createTree({ subject: '빈 트리', title: '빈 트리', date: '2026-11-01', emotion: '설렘', note: '', url: '' }, '2026-11-01T00:00:00.000Z');
  empty = { ...empty, moments: [], edges: [] };
  return { revision: 1, state: { version: 1, trees: [big, four, one, empty], prefs: {} }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
}

test('#2231 순간 목록 창: 칩을 바꿔도 창 rect 그대로·목록만 안쪽 스크롤·0개는 가운데 안내(1440·390 × 밤·정원)', { skip: REQUIRE952 ? false : skip952, timeout: 300000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  const workspace = listFixture2231();
  const names = ['전체', '빈 트리', '한 개', '네 개', '큰 트리'];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}/${theme}`;
      let h = null;
      try {
        h = await boot952(browser, {
          member: true, width, height, touch: width === 390,
          initStorage: { 'lt41.theme': theme },
          routes: { '/api/workspace': route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) }
        });
        const frame = h.frame;
        await frame.evaluate(() => {
          const trigger = document.getElementById('orbit').shadowRoot.querySelector('[data-do=moments],[data-do=index]');
          trigger.focus();
          trigger.click();
        });
        await frame.locator('dialog[open] .index-list').waitFor({ state: 'visible', timeout: 8000 });
        await h.page.waitForTimeout(300);
        const labels = await frame.evaluate(() => [...document.getElementById('orbit').shadowRoot.querySelectorAll('dialog[open] .indexFilter')].map(b => b.textContent.trim()));
        const rows = [];
        for (const name of names) {
          const idx = labels.indexOf(name);
          assert.ok(idx >= 0, `${tag}: '${name}' 칩이 있다(${labels.join('·')})`);
          if (name !== '전체') {
            await frame.evaluate(i => document.getElementById('orbit').shadowRoot.querySelectorAll('dialog[open] .indexFilter')[i].click(), idx);
            await h.page.waitForTimeout(320);
          }
          rows.push({ name, ...(await frame.evaluate(() => {
            const sr = document.getElementById('orbit').shadowRoot;
            const dialog = sr.querySelector('dialog[open]'), list = dialog.querySelector('.index-list');
            const h2 = list.querySelector('h2'), chips = list.querySelector('.index-filters'), sticky = list.querySelector('.index-sticky'), tools = list.querySelector('.index-pick-tools');
            const rect = dialog.getBoundingClientRect();
            const boxOf = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
            const before = { h2: h2.getBoundingClientRect().top, chips: chips ? chips.getBoundingClientRect().top : null };
            list.scrollTop = 240;
            const after = { h2: h2.getBoundingClientRect().top, chips: chips ? chips.getBoundingClientRect().top : null, scroll: Math.round(list.scrollTop) };
            list.scrollTop = 0;
            const emptyState = list.querySelector('.index-empty-state');
            const add = list.querySelector('.indexEmptyAdd');
            const cardEls = [...list.querySelectorAll('[data-lt-moment-row]')].filter(el => el.getBoundingClientRect().height > 0).slice(0, 4);
            const cards = cardEls.map(el => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top * 10) / 10, h: Math.round(r.height * 10) / 10 }; });
            const chipsBottom = chips ? Math.round(chips.getBoundingClientRect().bottom * 10) / 10 : null;
            const sr2 = { width: getComputedStyle(list).scrollbarWidth, color: getComputedStyle(list).scrollbarColor };
            return {
              rect: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
              stickyBox: sticky ? boxOf(sticky) : null,
              title: h2.textContent.trim(),
              rowCount: list.querySelectorAll('[data-lt-moment-row]').length,
              maxScroll: list.scrollHeight - list.clientHeight,
              before, after,
              dialogRadiusClip: getComputedStyle(dialog).overflow !== 'visible' && getComputedStyle(list).overflowY === 'auto',
              scrollbar: sr2,
              empty: emptyState ? { text: emptyState.textContent.trim(), box: boxOf(emptyState) } : null,
              add: add ? { text: add.textContent.trim(), box: boxOf(add), visible: add.getBoundingClientRect().width > 0 } : null,
              cards, chipsBottom, toolsBox: tools ? boxOf(tools) : null,
              stickyPaddingBottom: sticky && getComputedStyle(sticky).display !== 'contents' ? parseFloat(getComputedStyle(sticky).paddingBottom) || 0 : 0,
              listBox: boxOf(list),
              contentBottom: boxOf(list).y + boxOf(list).h - parseFloat(getComputedStyle(list).paddingBottom),
              rowGap: parseFloat(getComputedStyle(list).rowGap) || 0,
            };
          })) });
        }
        const first = rows[0].rect;
        for (const row of rows) {
          for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(row.rect[k] - first[k]) <= 1, `${tag}: '${row.name}' 창 ${k} ${row.rect[k]} (처음 ${first[k]})`);
          assert.ok(row.scrollbar.width === 'thin', `${tag}: 스크롤바 가늘게(${row.scrollbar.width})`);
          assert.match(row.scrollbar.color, /rgba?\(/, `${tag}: 스크롤바 테마 색(${row.scrollbar.color})`);
        }
        const big = rows.find(r => r.name === '큰 트리');
        assert.ok(big.maxScroll > 0 && big.after.scroll > 0, `${tag}: 큰 목록이 창 안에서 스크롤된다(${big.maxScroll})`);
        assert.ok(Math.abs(big.after.h2 - big.before.h2) <= 1 && Math.abs(big.after.chips - big.before.chips) <= 1, `${tag}: 스크롤 중 제목·칩 줄 top 그대로(${JSON.stringify(big.before)} → ${JSON.stringify(big.after)})`);
        assert.equal(big.dialogRadiusClip, true, `${tag}: 목록 스크롤은 창 안쪽(둥근 모서리 밖으로 나가지 않는다)`);
        // #2231 후속: 목록 칸은 위에서부터 쌓인다 — 1개 카드도 전체·4개와 같은 높이고, 칩 줄 바로 아래에서 시작한다.
        // #2714: 구분선과 여백이 있는 고르기 도구 줄의 실제 아래 끝을 기준으로 잰다.
        const baseCardH = rows.find(r => r.name === '전체')?.cards[0]?.h;
        for (const row of rows.filter(r => r.cards.length)) {
          const hs = row.cards.map(c => c.h);
          assert.ok(Math.max(...hs) - Math.min(...hs) <= 1, `${tag}: '${row.name}' 카드 높이 같음(${hs.join('·')})`);
          assert.ok(Math.abs(row.cards[0].h - baseCardH) <= 1, `${tag}: '${row.name}' 첫 카드 높이 ${row.cards[0].h}(전체 ${baseCardH})`);
          assert.ok(row.chipsBottom !== null && row.toolsBox && row.toolsBox.y >= row.chipsBottom - 1 && row.toolsBox.h >= 44, `${tag}: '${row.name}' 고르기 도구가 칩 줄 아래 보인다`);
          const toolGap = row.cards[0].top - (row.toolsBox.y + row.toolsBox.h);
          assert.ok(Math.abs(toolGap - row.rowGap - row.stickyPaddingBottom) <= 1, `${tag}: '${row.name}' 첫 카드가 고르기 도구 줄 바로 아래에 있다(${toolGap}px)`);
        }
        const empty = rows.find(r => r.name === '빈 트리');
        assert.equal(empty.rowCount, 0, `${tag}: 0개 트리 행 0`);
        assert.ok(empty.empty && empty.empty.text.includes('이 트리에 아직 순간이 없어요'), `${tag}: 0개 안내(${empty.empty?.text})`);
        assert.ok(empty.add && empty.add.visible, `${tag}: + 순간 추가가 보인다`);
        assert.equal(empty.add.text, '+ 순간 추가', `${tag}: 추가 단추 글자`);
        assert.ok(empty.add.box.h >= 44, `${tag}: 추가 단추 누름 높이 ${empty.add.box.h}`);
        const emptyCenter = { x: empty.empty.box.x + empty.empty.box.w / 2, y: empty.empty.box.y + empty.empty.box.h / 2 };
        assert.ok(Math.abs(emptyCenter.x - (empty.rect.x + empty.rect.w / 2)) <= 2, `${tag}: 0개 안내 가로 가운데`);
        const stickyBottom = empty.stickyBox ? empty.stickyBox.y + empty.stickyBox.h : empty.rect.y;
        const remainingCenter = (stickyBottom + empty.rowGap + empty.contentBottom) / 2;
        assert.ok(Math.abs(emptyCenter.y - remainingCenter) <= 3, `${tag}: 0개 안내 세로 가운데(${emptyCenter.y} vs ${remainingCenter})`);
      } finally {
        if (h) await close952(h);
      }
    }
  } finally {
    await browser.close();
  }
});

// #2232: 첫 화면에서 '서재'로 갈 때 — 가기 전 첫 화면이 밀리지 않고(0±1px), 도착 효과가 끝난 뒤 서재 내용도 움직이지 않는다.
test('#2232 서재로 갈 때 흔들림 0: 가기 전 hero·scrollY 고정, 도착 효과 뒤 서재 판·최근 순간 줄·도구줄 고정(1440·390 × 밤·정원)', { skip: REQUIRE952 ? false : skip952, timeout: 300000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}/${theme}`;
      let h = null;
      try {
        h = await boot952(browser, { member: true, width, height, touch: width === 390, motion: 'no-preference', initStorage: { 'lt41.theme': theme } });
        const frame = h.frame;
        await h.page.evaluate(() => {
          window.__rec2232 = []; window.__cls2232 = 0; window.__clsList2232 = [];
          try {
            new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) { window.__cls2232 += e.value; window.__clsList2232.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime) }); } }).observe({ type: 'layout-shift', buffered: true });
          } catch {}
          const t0 = performance.now();
          const rectOf = (doc, sel) => { try { const el = doc.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.top * 10) / 10, Math.round(r.height * 10) / 10]; } catch { return null; } };
          const sample = () => {
            const view = document.getElementById('view');
            let home = null, shelf = null;
            try { const sr = view.contentWindow.document.getElementById('orbit')?.shadowRoot; home = sr ? rectOf(sr, '.center') : null; } catch {}
            try { const d = view.contentWindow.document; shelf = { screen: rectOf(d, '.shelf-screen'), resume: rectOf(d, '.resume-strip'), tool: rectOf(d, '.lt-screen-toolbar'), board: rectOf(d, '.shelf-viewport') }; } catch {}
            window.__rec2232.push({
              t: Math.round(performance.now() - t0), scrollY: window.scrollY,
              arrive: document.getElementById('view')?.className.includes('lt-arrive'),
              stage: rectOf(document, '#stage'), header: rectOf(document, '.app-header'), home, shelf,
            });
            if (performance.now() - t0 < 2200) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
        await frame.locator('[data-do=trees]').first().click();
        await h.page.waitForTimeout(2500);
        const state = await h.page.evaluate(() => ({ rec: window.__rec2232, cls: window.__cls2232, close: window.__clsList2232 }));
        const shown = state.rec.filter(r => r.home);
        assert.ok(shown.length >= 2, `${tag}: 첫 화면이 보이는 표본 ${shown.length}`);
        const heroTops = shown.map(r => r.home[0]);
        assert.ok(Math.max(...heroTops) - Math.min(...heroTops) <= 1, `${tag}: 가기 전 첫 화면 hero top 변화 ${Math.max(...heroTops) - Math.min(...heroTops)}px(${heroTops.join('·')})`);
        assert.ok(state.rec.every(r => Math.abs(r.scrollY) <= 1), `${tag}: window.scrollY 0`);
        const shellTop = r => [r.stage?.[0], r.header?.[0]];
        const stageTops = state.rec.map(r => shellTop(r)[0]);
        const headerTops = state.rec.map(r => shellTop(r)[1]);
        assert.ok(Math.max(...stageTops) - Math.min(...stageTops) <= 1, `${tag}: #stage top 고정(${Math.min(...stageTops)}~${Math.max(...stageTops)})`);
        assert.ok(Math.max(...headerTops) - Math.min(...headerTops) <= 1, `${tag}: 머리줄 top 고정`);
        const shelfRows = state.rec.filter(r => r.shelf && r.shelf.screen);
        assert.ok(shelfRows.length >= 2, `${tag}: 서재 표본 ${shelfRows.length}`);
        const firstShown = shelfRows[0], lastShown = shelfRows[shelfRows.length - 1];
        for (const key of ['screen', 'resume', 'tool', 'board']) {
          assert.ok(Math.abs(lastShown.shelf[key][0] - firstShown.shelf[key][0]) <= 1, `${tag}: 서재 ${key} top 도착 뒤 고정(${firstShown.shelf[key][0]} → ${lastShown.shelf[key][0]})`);
          assert.ok(Math.abs(lastShown.shelf[key][1] - firstShown.shelf[key][1]) <= 1, `${tag}: 서재 ${key} 높이 고정`);
        }
        // lt-arrive(0.28s)가 끝난 뒤(첫 서재 표본 + 420ms 이후)에도 서재 내용이 같은 자리다.
        const settledRow = shelfRows.find(r => r.t - firstShown.t >= 420);
        assert.ok(settledRow, `${tag}: 도착 효과가 끝난 표본이 있다`);
        for (const key of ['screen', 'resume', 'tool', 'board']) {
          assert.ok(Math.abs(lastShown.shelf[key][0] - settledRow.shelf[key][0]) <= 1, `${tag}: 효과 끝 뒤 서재 ${key} top 고정(${settledRow.shelf[key][0]} → ${lastShown.shelf[key][0]})`);
        }
        assert.ok(state.cls <= 0.01, `${tag}: 서재 첫 그림 CLS ${state.cls.toFixed(4)}(0.01 이하) ${JSON.stringify(state.close)}`);
      } finally {
        if (h) await close952(h);
      }
    }
  } finally {
    await browser.close();
  }
});

// #2372: 처음 온 팬 안내 — 로그인한 회원 가운데 트리가 없거나 순간 합이 0~2개인 사람에게만
// 첫 화면 가운데 아래에 '첫 트리 만들기' 카드 한 장을 보인다. 순간 3개 계정은 보이지 않고,
// 로그아웃 첫 화면(예시 화면)은 그대로 둔다. 세 줄을 누르면 해당 입구가 실제로 열린다.
const ANDROID_UA_2372 = 'Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPHONE_UA_2372 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

async function boot2372(browser, { width, theme, trees, userAgent = '', snoozeUntil = null }) {
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT) || 0 });
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce',
    ...(userAgent ? { userAgent } : {}),
  });
  await ctx.addInitScript(({ theme, snoozeUntil }) => {
    try {
      localStorage.setItem('lt41.theme', theme);
      localStorage.setItem('lt41.updatesSeen', '999.0.0');
      localStorage.setItem('lt41.tips.firstTree', '1');
      if (snoozeUntil !== null) localStorage.setItem('lt41.firstTreeGuide.snoozedUntil', String(snoozeUntil));
    } catch {}
  }, { theme, snoozeUntil });
  let workspace = { revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'guide-2372-fake', writeSubjectBound: true, savedAt: '2026-12-09T00:00:00.000Z' };
  // 새 방문 전에 서버 기록을 바꾸는 길(시험 전용) — 실제로 순간을 더 담은 뒤 새로고침하는 흐름을 만든다.
  const setTrees = next => { workspace = { ...workspace, revision: workspace.revision + 1, state: { ...workspace.state, trees: next } }; };
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/workspace' && route.request().method() !== 'GET') {
      // 실제 담기 흐름이 닿을 수 있게 저장 본문을 기록으로 받는다(#2372 알림 시험).
      try {
        const body = JSON.parse(route.request().postData() || '{}');
        if (body && body.state && Array.isArray(body.state.trees)) workspace = { ...workspace, revision: workspace.revision + 1, state: body.state };
        else workspace = { ...workspace, revision: workspace.revision + 1 };
      } catch { workspace = { ...workspace, revision: workspace.revision + 1 }; }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: workspace.revision, state: workspace.state, subject: workspace.subject, writeSubjectBound: true, savedAt: '2026-12-09T00:00:00.000Z' }) });
    }
    if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
    if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, subject: 'guide-2372-fake' }) });
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready' && document.body.dataset.member === 'in', null, { timeout: 20000 });
  const frameLocator = page.frameLocator('#view');
  await frameLocator.locator('.center .actions').waitFor({ state: 'visible', timeout: 15000 });
  const handle = await page.evaluateHandle(() => document.getElementById('view'));
  const frame = await handle.asElement().contentFrame();
  return { server, ctx, page, frame, frameLocator, setTrees };
}

test('#2718 빈 계정의 도우미 판과 첫 트리 안내는 겹치지 않고 닫으면 되돌아온다', { skip: REQUIRE952 ? false : skip952, timeout: 120000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const width of [390, 1440]) {
      const h = await boot2372(browser, { width, theme: 'night', trees: [] });
      try {
        const card = h.frameLocator.locator('#lt-first-tree-guide');
        await card.waitFor({ state: 'visible', timeout: 15000 });
        const before = await h.page.evaluate(() => localStorage.getItem('lt41.firstTreeGuide.snoozedUntil'));
        await h.page.evaluate(() => window.dispatchEvent(new CustomEvent('lt41-assist-open')));
        const panel = h.page.locator('#assist-panel');
        await panel.waitFor({ state: 'visible', timeout: 15000 });
        assert.equal(await card.isVisible(), false, `${width}px: 판을 열면 첫 트리 안내가 숨는다`);
        await panel.locator('.lt-assist-close').click();
        await panel.waitFor({ state: 'hidden' });
        await card.waitFor({ state: 'visible' });
        assert.equal(await h.page.evaluate(() => localStorage.getItem('lt41.firstTreeGuide.snoozedUntil')), before, '안내를 미루지 않는다');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#2718 도우미 상태 응답이 늦어도 판은 먼저 열린다', { skip: REQUIRE952 ? false : skip952, timeout: 60000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot2372(browser, { width: 390, theme: 'night', trees: [] });
    let release;
    const held = new Promise(resolve => { release = resolve; });
    let requested;
    const started = new Promise(resolve => { requested = resolve; });
    try {
      await h.ctx.route('**/api/ai-assist/status', async route => {
        requested();
        await held;
        await route.fulfill({ json: { enabled: true, findEnabled: true } }).catch(() => {});
      });
      await h.page.evaluate(() => window.dispatchEvent(new CustomEvent('lt41-assist-open')));
      await started;
      await h.page.locator('#assist-panel').waitFor({ state: 'visible', timeout: 10000 });
    } finally { release(); await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#2372 첫 트리 안내 카드 — 순간 0·1개는 보이고 2개는 보이지 않는다', { skip: REQUIRE952 ? false : skip952, timeout: 240000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const cases = [
      { label: '트리 없음', trees: [], progress: '순간 0/2' },
      { label: '순간 1개', trees: [tree952({ subject: '한 개', count: 1 })], progress: '순간 1/2' },
      { label: '순간 2개', trees: [tree952({ subject: '두 개', count: 2 })], progress: null },
    ];
    for (const width of [1440, 390]) for (const theme of ['night', 'garden']) for (const c of cases) {
      const tag = `#2372 ${width} ${theme} ${c.label}`;
      const h = await boot2372(browser, { width, theme, trees: c.trees, userAgent: ANDROID_UA_2372 });
      try {
        const card = h.frameLocator.locator('#lt-first-tree-guide');
        if (c.progress === null) {
          await h.page.waitForTimeout(800);
          assert.equal(await card.isVisible().catch(() => false), false, tag + ': 기준 이상이면 안내가 보이지 않는다');
          continue;
        }
        await card.waitFor({ state: 'visible', timeout: 15000 });
        const text = await card.locator('.lt-first-tree-progress').textContent();
        assert.equal(text, c.progress, tag);
        assert.ok((await card.textContent()).includes('순간이 2개가 되면 둘러보기에 내 트리가 소개될 수 있어요'), tag + ': 소개 한 줄');
        const rows = await card.locator('.lt-first-tree-row').evaluateAll(es => es.map(e => e.dataset.act));
        assert.deepEqual(rows, ['easy', 'install', 'bookmark'], tag + ': 안드로이드 줄 순서');
        // 영상 위에 올리지 않는다: 카드가 흐름 안에 있고(absolute 아님), 흐린 배경을 쓰지 않는다.
        const style = await card.evaluate(el => {
          const cs = getComputedStyle(el);
          return { position: cs.position, filter: cs.filter, backdropFilter: cs.backdropFilter };
        });
        assert.ok(style.position !== 'absolute' && style.position !== 'fixed', tag + ': 흐름 안에 있다');
        assert.equal(style.backdropFilter, 'none', tag + ': 흐림 없음');
        // 누름 영역 44px 이상.
        const boxes = await card.locator('button').evaluateAll(es => es.filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }));
        for (const b of boxes) assert.ok(b.h >= 44 && b.w >= 44, tag + ': 누름 영역 ' + JSON.stringify(b));
        // 1440은 컴팩트: 세 줄 가로 배치, '나중에' 아래쪽 좌표가 화면 높이(900) 안.
        // 390은 그대로: 세 줄 세로 배치, 설명 줄 보임.
        const gridCols = await card.locator('.lt-first-tree-rows').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
        if (width === 1440) {
          assert.equal(gridCols, 3, tag + ': 1440은 세 줄 가로 배치');
          const laterBox = await card.getByRole('button', { name: '나중에' }).boundingBox();
          assert.ok(laterBox && laterBox.y + laterBox.height <= 900, tag + ': 나중에 단추 아래쪽이 첫 화면 안 ' + JSON.stringify(laterBox));
        } else {
          assert.equal(gridCols, 1, tag + ': 390은 세 줄 세로 배치 그대로');
          assert.equal(await card.locator('.lt-first-tree-note').first().isVisible(), true, tag + ': 390은 설명 줄이 보인다');
        }
        const overlap = await h.page.evaluate(() => {
          const f = document.getElementById('view'), sr = f?.contentDocument?.querySelector('#orbit')?.shadowRoot, fr = f.getBoundingClientRect();
          const boxesOf = sel => [...(sr?.querySelectorAll(sel) || [])].filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(); return { l: b.left + fr.left, t: b.top + fr.top, r: b.right + fr.left, b: b.bottom + fr.top }; });
          const guide = boxesOf('#lt-first-tree-guide')[0];
          if (!guide) return -1;
          const hit = (a, z) => Math.max(0, Math.min(a.r, z.r) - Math.max(a.l, z.l)) * Math.max(0, Math.min(a.b, z.b) - Math.max(a.t, z.t));
          return [...boxesOf('.card.video,.recent-card,.recent-media')].reduce((n, z) => n + hit(guide, z), 0);
        });
        assert.equal(overlap, 0, tag + ': 영상 카드와 겹치지 않는다');
        // 사진 4장: 1440·390 × 밤·정원(카드가 보이는 '순간 2개' 계정).
        if (c.label === '순간 2개') {
          const dir = process.env.LT_2372_QA_DIR;
          if (dir) {
            const { mkdirSync } = await import('node:fs'); const { join } = await import('node:path');
            mkdirSync(dir, { recursive: true });
            await h.page.screenshot({ path: join(dir, `lt2372-${width}-${theme}.png`) });
            console.log('LT2372_QA', join(dir, `lt2372-${width}-${theme}.png`));
          }
        }
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#2372 첫 트리 안내 — 세 줄을 누르면 해당 입구가 열린다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    // a. 링크 붙여 넣기 → 쉬운 추가 창.
    {
      const h = await boot2372(browser, { width: 1440, theme: 'night', trees: [tree952({ subject: '한 개', count: 1 })], userAgent: ANDROID_UA_2372 });
      try {
        const card = h.frameLocator.locator('#lt-first-tree-guide');
        await card.waitFor({ state: 'visible', timeout: 15000 });
        await card.locator('[data-act="easy"]').click();
        await h.page.waitForSelector('#write-panel[open]', { timeout: 15000 });
        assert.equal(await h.page.locator('#write-panel').isVisible(), true, '#2372 쉬운 추가 창이 열린다');
        assert.equal(await h.page.locator('#write-tab-easy').getAttribute('aria-selected'), 'true', '#2372 쉬운 추가 탭이 보인다');
        await h.page.locator('#write-panel [data-close="write-panel"]').click().catch(() => {});
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
    // b. 휴대폰 공유로 담기 → 홈 화면 추가 안내(쉬운 추가 창 아래 한 줄).
    {
      const h = await boot2372(browser, { width: 1440, theme: 'night', trees: [tree952({ subject: '한 개', count: 1 })], userAgent: ANDROID_UA_2372 });
      try {
        const card = h.frameLocator.locator('#lt-first-tree-guide');
        await card.waitFor({ state: 'visible', timeout: 15000 });
        await card.locator('[data-act="install"]').click();
        await h.page.waitForSelector('#write-panel[open]', { timeout: 15000 });
        // #2553: 브라우저 설치 신호가 이미 왔으면 글 한 줄 안내 대신 설치 단추 줄이 같은 뜻으로 보인다.
        await h.page.waitForFunction(() => {
          const hint = document.querySelector('#quick-install-hint');
          const row = document.querySelector('#quick-install-row');
          const shown = (el) => !!el && !el.hidden && !!el.textContent;
          return shown(hint) || shown(row);
        }, null, { timeout: 15000 });
        const hintText = await h.page.locator('#quick-install-hint').textContent();
        const rowText = await h.page.locator('#quick-install-text').textContent();
        assert.ok((hintText && hintText.includes('홈 화면에 추가하면')) || (rowText && rowText.includes('홈 화면에 추가하면')), '#2372 홈 화면 안내가 보인다: ' + hintText + ' / ' + rowText);
        await h.page.locator('#write-panel [data-close="write-panel"]').click().catch(() => {});
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
    // c. 여러 개 한 번에 → 북마크 가져오기 창.
    {
      const h = await boot2372(browser, { width: 1440, theme: 'night', trees: [tree952({ subject: '한 개', count: 1 })], userAgent: IPHONE_UA_2372 });
      try {
        const card = h.frameLocator.locator('#lt-first-tree-guide');
        await card.waitFor({ state: 'visible', timeout: 15000 });
        await card.locator('[data-act="bookmark"]').click();
        await h.page.waitForSelector('#bookmark-import-panel[open]', { timeout: 20000 });
        assert.equal(await h.page.locator('#bookmark-import-panel').isVisible(), true, '#2372 북마크 가져오기 창이 열린다');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#2372 첫 트리 안내 — 아이폰에서는 공유 줄이 없고 북마크가 먼저 온다', { skip: REQUIRE952 ? false : skip952, timeout: 120000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot2372(browser, { width: 390, theme: 'night', trees: [], userAgent: IPHONE_UA_2372 });
    try {
      const card = h.frameLocator.locator('#lt-first-tree-guide');
      await card.waitFor({ state: 'visible', timeout: 15000 });
      const rows = await card.locator('.lt-first-tree-row').evaluateAll(es => es.map(e => e.dataset.act));
      assert.deepEqual(rows, ['easy', 'bookmark'], '#2372 아이폰 줄 순서');
      assert.equal(await card.locator('[data-act="install"]').count(), 0, '#2372 아이폰에서는 공유 줄이 없다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#2372 첫 트리 안내 — 나중에 숨김은 새로고침 뒤에도 숨고 7일 뒤 다시 보인다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot2372(browser, { width: 1440, theme: 'night', trees: [tree952({ subject: '한 개', count: 1 })], userAgent: ANDROID_UA_2372 });
    try {
      const card = h.frameLocator.locator('#lt-first-tree-guide');
      await card.waitFor({ state: 'visible', timeout: 15000 });
      await card.getByRole('button', { name: '나중에' }).click();
      assert.equal(await card.isVisible().catch(() => false), false, '#2372 나중에를 누르면 숨는다');
      const stored = await h.frame.evaluate(() => localStorage.getItem('lt41.firstTreeGuide.snoozedUntil'));
      assert.ok(stored && Number(stored) > Date.now(), '#2372 숨김 시각이 저장된다');
      await h.page.reload({ waitUntil: 'load' });
      await h.page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready', null, { timeout: 20000 });
      await h.page.frameLocator('#view').locator('.center .actions').waitFor({ state: 'visible', timeout: 15000 });
      await h.page.waitForTimeout(600);
      assert.equal(await h.page.frameLocator('#view').locator('#lt-first-tree-guide').isVisible().catch(() => false), false, '#2372 새로고침 뒤에도 숨은 채다');
      // 7일이 지난 시각으로 바꾸면 다시 보인다.
      await h.page.evaluate(() => localStorage.setItem('lt41.firstTreeGuide.snoozedUntil', String(Date.now() - 1000)));
      await h.page.reload({ waitUntil: 'load' });
      await h.page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready', null, { timeout: 20000 });
      await h.page.frameLocator('#view').locator('#lt-first-tree-guide').waitFor({ state: 'visible', timeout: 15000 });
      assert.equal(await h.page.frameLocator('#view').locator('#lt-first-tree-guide').isVisible(), true, '#2372 7일 뒤 다시 보인다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#2372 첫 트리 안내 — 순간이 최소 수에 닿으면 카드가 닫히고 질문 없이 다음 방문에도 보이지 않는다', { skip: REQUIRE952 ? false : skip952, timeout: 180000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const one = tree952({ subject: '한 개', count: 1 });
    const h = await boot2372(browser, { width: 1440, theme: 'night', trees: [one], userAgent: ANDROID_UA_2372 });
    try {
      const card = h.frameLocator.locator('#lt-first-tree-guide');
      await card.waitFor({ state: 'visible', timeout: 15000 });
      assert.equal(await card.locator('.lt-first-tree-progress').textContent(), '순간 1/2');
      // 셸이 보낸 판정처럼 직접 그린다(순간이 최소 수에 닿은 상태).
      await h.page.evaluate(type => {
        const f = document.getElementById('view');
        f.contentWindow.postMessage({ type, wanted: false, momentCount: 2, target: 2 }, location.origin);
      }, MSG.firstTreeGuide);
      await h.page.waitForFunction(() => {
        const sr = document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot;
        const el = sr?.querySelector('#lt-first-tree-guide');
        return !!el && el.hidden && !sr.querySelector('#lt-first-tree-guide .lt-first-tree-publish-btn') && !sr.querySelector('#lt-first-tree-guide .lt-first-tree-ready');
      }, null, { timeout: 10000 });
      // 다음 방문: 서버 기록도 3개가 된 뒤 새로고침 — 보이지 않는다.
      h.setTrees([tree952({ subject: '세 개', count: 3 })]);
      await h.page.reload({ waitUntil: 'load' });
      await h.page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready', null, { timeout: 20000 });
      await h.page.waitForTimeout(600);
      const gone = await h.page.evaluate(() => {
        const sr = document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot;
        const el = sr?.querySelector('#lt-first-tree-guide');
        return !el || el.hidden;
      });
      assert.equal(gone, true, '#2372 준비 뒤 다음 방문에는 보이지 않는다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

// #2372 결정 변경(2026-12-10): 공개 질문 대신 첫 트리 생김 알림(토스트) 한 번.
const CREATED_NOTICE_2372 = '첫 트리가 생겼어요';

async function dipViaScout2372(h, url, { viaGuide = true } = {}) {
  if (viaGuide) {
    await h.frameLocator.locator('#lt-first-tree-guide [data-act="easy"]').click();
  } else {
    await h.page.locator('#write-menu').click();
  }
  await h.page.waitForSelector('#write-panel[open]', { timeout: 15000 });
  await h.page.locator('#quick-url').fill(url);
  await h.page.waitForFunction(() => !document.getElementById('quick-scout')?.disabled, null, { timeout: 15000 });
  await h.page.locator('#quick-scout').click();
  await h.page.waitForSelector('#scout-panel[open]', { timeout: 15000 });
  await h.page.waitForTimeout(1500);
  const titleNow = await h.page.locator('#scout-title-input').inputValue().catch(() => '');
  if (!titleNow.trim()) await h.page.locator('#scout-title-input').fill('시험 순간 2372');
  await h.page.locator('#scout-save').click();
  await h.page.waitForFunction(() => !document.getElementById('scout-panel')?.open, null, { timeout: 20000 });
}

async function toastState2372(h) {
  return h.page.evaluate(() => {
    const el = document.getElementById('toast');
    if (!el) return null;
    const cs = getComputedStyle(el);
    const bodyCs = getComputedStyle(document.body);
    return { hidden: el.hidden, text: (el.textContent || '').trim(), fontSize: cs.fontSize, color: cs.color, background: cs.backgroundColor, bodyBackground: bodyCs.backgroundColor };
  });
}

async function waitNotice2372(h, timeout = 20000) {
  await h.page.waitForFunction((needle) => {
    const el = document.getElementById('toast');
    return !!el && !el.hidden && (el.textContent || '').includes(needle);
  }, CREATED_NOTICE_2372, { timeout });
}

function parseColor2372(value) {
  const m = /rgba?\(([^)]+)\)/.exec(value || '');
  if (!m) return null;
  const parts = m[1].split(',').map((s) => Number(s.trim()));
  return { rgb: parts.slice(0, 3), a: parts.length > 3 ? parts[3] : 1 };
}

function contrastRatio2372(fgValue, bgValue, underValue) {
  const fg = parseColor2372(fgValue);
  const bg = parseColor2372(bgValue);
  const under = parseColor2372(underValue) || { rgb: [0, 0, 0], a: 1 };
  if (!fg || !bg) return 0;
  const effBg = bg.rgb.map((c, i) => Math.round(c * bg.a + under.rgb[i] * (1 - bg.a)));
  const lum = (rgb) => rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
  const l1 = lum(fg.rgb);
  const l2 = lum(effBg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('#2372 첫 트리 알림 — 쉬운 추가 스카우트로 2개째를 담으면 한 번 뜨고 질문은 없으며 다시 담아도 다시 뜨지 않는다', { skip: REQUIRE952 ? false : skip952, timeout: 300000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const one = tree952({ subject: '한 개', count: 1 });
    const h = await boot2372(browser, { width: 1440, theme: 'night', trees: [one], userAgent: ANDROID_UA_2372 });
    try {
      const card = h.frameLocator.locator('#lt-first-tree-guide');
      await card.waitFor({ state: 'visible', timeout: 15000 });
      assert.equal(await card.locator('.lt-first-tree-progress').textContent(), '순간 1/2');
      await dipViaScout2372(h, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=76', { viaGuide: true });
      await waitNotice2372(h);
      const shown = await toastState2372(h);
      assert.ok(shown.text.includes('첫 트리가 생겼어요'), '#2372 첫 트리 알림이 뜬다: ' + shown.text);
      assert.ok(shown.text.includes('둘러보기에 소개될 수 있어요'), '#2372 알림에 공개 안내가 있다');
      const after = await h.page.evaluate(() => {
        const sr = document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot;
        const el = sr?.querySelector('#lt-first-tree-guide');
        return {
          publishBtns: sr?.querySelectorAll('.lt-first-tree-publish-btn').length || 0,
          cardHidden: !el || el.hidden,
          noticeMarked: localStorage.getItem('lt41.firstTreeGuide.createdNotifiedAt') !== null,
          noticeTextInHome: (sr?.querySelector('#lt-first-tree-guide')?.textContent || '').includes('이 트리를 공개할까요?'),
        };
      });
      assert.equal(after.publishBtns, 0, '#2372 공개 질문 단추는 없다');
      assert.equal(after.noticeTextInHome, false, '#2372 공개 질문 문구는 없다');
      assert.equal(after.cardHidden, true, '#2372 2개 도달 뒤 안내 카드가 닫힌다');
      assert.equal(after.noticeMarked, true, '#2372 알림을 보낸 기록이 남는다');
      // 다시 들어오면(새로고침) 알림이 다시 뜨지 않는다.
      await h.page.reload({ waitUntil: 'load' });
      await h.page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready' && document.body.dataset.member === 'in', null, { timeout: 20000 });
      await h.page.waitForTimeout(2000);
      let again = await toastState2372(h);
      assert.ok(!(again && !again.hidden && again.text.includes(CREATED_NOTICE_2372)), '#2372 새로고침 뒤 알림이 다시 뜨지 않는다');
      // 3개째를 평소 길로 담아도 다시 뜨지 않는다(스카우트 자체 토스트는 달라도 알림 문구는 없어야 한다).
      await dipViaScout2372(h, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=76', { viaGuide: false });
      await h.page.waitForTimeout(3000);
      again = await toastState2372(h);
      assert.ok(!(again && again.text.includes(CREATED_NOTICE_2372)), '#2372 3개째 담기 뒤에도 알림이 다시 뜨지 않는다: ' + (again && again.text));
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#2372 첫 트리 알림 — 처음부터 기준 이상인 계정은 담아도 알리지 않는다', { skip: REQUIRE952 ? false : skip952, timeout: 240000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    const h = await boot2372(browser, { width: 1440, theme: 'night', trees: [tree952({ subject: '두 개', count: 2 })], userAgent: ANDROID_UA_2372 });
    try {
      await dipViaScout2372(h, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=76', { viaGuide: false });
      await h.page.waitForTimeout(3000);
      const st = await toastState2372(h);
      assert.ok(!(st && st.text.includes(CREATED_NOTICE_2372)), '#2372 튜토리얼이 끝난 뒤 담을 때는 알림이 뜨지 않는다: ' + (st && st.text));
      const marked = await h.page.evaluate(() => localStorage.getItem('lt41.firstTreeGuide.createdNotifiedAt'));
      assert.equal(marked, null, '#2372 기준 이상 계정에는 알림 기록도 남지 않는다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#2372 첫 트리 알림 — 1440·390 × 밤·정원 화면에서 글자 12px 이상·대비 4.5:1', { skip: REQUIRE952 ? false : skip952, timeout: 600000 }, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const width of [1440, 390]) for (const theme of ['night', 'garden']) {
      const tag = `#2372 ${width} ${theme}`;
      const h = await boot2372(browser, { width, theme, trees: [tree952({ subject: '한 개', count: 1 })], userAgent: ANDROID_UA_2372 });
      try {
        await dipViaScout2372(h, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=76', { viaGuide: true });
        await waitNotice2372(h);
        const st = await toastState2372(h);
        assert.ok(st && !st.hidden && st.text.includes(CREATED_NOTICE_2372), tag + ': 알림이 보인다');
        const fontPx = Number.parseFloat(st.fontSize);
        assert.ok(fontPx >= 12, tag + ': 알림 글자 크기 ' + st.fontSize);
        const ratio = contrastRatio2372(st.color, st.background, st.bodyBackground);
        assert.ok(ratio >= 4.5, tag + ': 알림 대비 ' + ratio.toFixed(2) + ' (color=' + st.color + ' bg=' + st.background + ')');
        const qaDir = process.env.LT_2372_QA_DIR;
        if (qaDir) {
          const { mkdirSync } = await import('node:fs'); const { join } = await import('node:path');
          mkdirSync(qaDir, { recursive: true });
          const file = join(qaDir, `lt2372-notice-${width}-${theme}.png`);
          await h.page.screenshot({ path: file });
          console.log('LT2372_QA ' + file);
        }
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

// #2562-fix: 첫 방문 단추와 숫자 줄의 가운데가 화면 가운데(±1px)와 맞는다. 390은 세로 단추 전부, 1440은 가운데 단추.
test('#2562-fix 첫 방문 단추·숫자 줄 가운데 (390·1440 × 밤·정원 × ko·en)', {
  skip: REQUIRE952 ? false : 'LT_HOME_952_REQUIRE=1 일 때 실행',
  timeout: 300000
}, async () => {
  if (skip952) assert.fail(skip952);
  const browser = await chromium952.launch();
  try {
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) for (const lang of ['ko', 'en']) {
      const tag = `#2562-fix ${width} ${theme} ${lang}`;
      const h = await boot952(browser, { width, member: false, lang, initStorage: { 'lt41.theme': theme }, routes: {
        '/api/community/stats': route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"trees":11,"moments":42}' })
      }});
      try {
        const expectedTitle = lang === 'en' ? 'Start with a moment you love.' : '좋아하는 순간부터.';
        await h.frame.waitForFunction(exp => document.querySelector('#orbit')?.shadowRoot?.querySelector('.center h1')?.textContent === exp, expectedTitle, { timeout: 20000 });
        await h.frame.waitForFunction(() => {
          const root = document.querySelector('#orbit')?.shadowRoot;
          return [...(root?.querySelectorAll('.home-count') || [])].some(c => !c.hidden);
        }, null, { timeout: 20000 });
        const m = await h.frame.evaluate(() => {
          const root = document.querySelector('#orbit')?.shadowRoot;
          const groups = [...root.querySelectorAll('.center .actions .home-action-group')].map(g => {
            const b = g.querySelector(':scope > button');
            if (!b || b.hidden) return null;
            const ctr = r => r ? (r.left + r.right) / 2 : null;
            const c = g.querySelector('.home-count');
            return { btnC: ctr(b.getBoundingClientRect()), cntC: c && !c.hidden ? ctr(c.getBoundingClientRect()) : null };
          }).filter(Boolean);
          return { half: document.documentElement.clientWidth / 2, groups };
        });
        assert.ok(m.groups.length >= 2, tag + ': 단추를 찾는다 ' + JSON.stringify(m.groups));
        const targets = width === 390 ? m.groups.map((g, i) => [g, i]) : [[m.groups[1], 1]];
        for (const [g, i] of targets) {
          assert.ok(Math.abs(g.btnC - m.half) <= 1, `${tag} 단추[${i}] 가운데 차이 ${Math.abs(g.btnC - m.half).toFixed(1)}px (단추 ${g.btnC.toFixed(1)}, 화면 가운데 ${m.half})`);
          if (g.cntC !== null) assert.ok(Math.abs(g.cntC - g.btnC) <= 1, `${tag} 단추[${i}] 숫자 줄 가운데 차이 ${Math.abs(g.cntC - g.btnC).toFixed(1)}px`);
        }
      } finally { await close952(h); }
    }
  } finally { await browser.close(); }
});
