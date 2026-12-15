// #1765: 공개 트리를 감상하다가 위쪽 '둘러보기'로 나오면 '감상 중' 안내 줄(#lt-visitor-caption)이 남지 않아야 한다.
// 둘러보기는 감상 화면이 아니므로 방문 상태도 끝난다. 브라우저 뒤로 가기로 감상 화면에 돌아오면 줄이 다시 맞게 나온다.
// 쓰기는 모의 API로만 확인한다(운영 주소에는 쓰지 않는다) — 미리보기의 즐겨찾기 요청이 감상하던 트리가 아니라
// 누른 카드의 공유 id로 가는지 요청 경로로 잰다.
// CI(#1961): visit-caption-1765.yml 은 이 시험이 읽는 파일(public/, server/, helpers/visit-world-1929 가 올리는 처리기와 도우미, package*.json)이
// 바뀐 PR에서만 돈다. 새 보조 파일을 들여오면 그 워크플로의 paths 에도 더한다(tests/ci-test-coverage.test.mjs 가 잡는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { scanText } from './helpers/contrast-scan.mjs';

const REQUIRE = process.env.LT_1765_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #1765 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #1765 화면 시험을 건너뜀'; }

const VISIT_ID = 'visit1765aaaaaaaaaaaaaaa';
const CARD_ID = 'explore1765bbbbbbbbbbbb';
const THUMB = (route) => route.fulfill({
  status: 200, contentType: 'image/svg+xml',
  body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#526177"/></svg>'
});
const TIME = '2026-11-28T00:00:00.000Z';
const moment = (id, title, parentId = null) => ({
  id, title, date: '2026-11-20', emotion: '설렘', note: title + ' 메모', parentId,
  relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'rose',
  keywords: [], privacy: 'public', createdAt: TIME, links: []
});
const visitTree = {
  id: 't1', title: 'BTS 시험 트리', subject: 'BTS', coverMomentId: '', coverDesign: '', inbox: false,
  createdAt: TIME, updatedAt: TIME, moments: [moment('m1', '첫 순간'), moment('m2', '둘째 순간', 'm1')],
  edges: [{ id: 'e2', kind: 'parent', from: 'm1', to: 'm2', reason: '' }]
};
const stats = { hearts: 0, favorites: 0, hearted: false, favored: false, reactions: { heart: 0, like: 0, love: 0, laugh: 0, wow: 0, sad: 0, angry: 0 }, mine: [] };
const exploreCard = {
  shareId: CARD_ID, title: '다른 공개 트리', subject: '다른 가수', summary: '', emotions: ['설렘'], momentCount: 2,
  cover: { momentId: 'e1', title: '다른 순간', thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg', type: 'youtube', vertical: false, emotion: '설렘' },
  createdAt: TIME, lastActivityAt: TIME, stats
};

async function boot(browser, width, height, { tree = visitTree, theme = 'night', owner, ownerTrees = 0, signedIn = false, aiTester = false, thumb = THUMB } = {}) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const writes = [];
  await ctx.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) {
      if (u.hostname === 'i.ytimg.com') return thumb(route);
      if (u.hostname.endsWith('youtube-nocookie.com')) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body>모의 영상</body>' });
      return route.abort();
    }
    if (u.pathname === '/api/public/visits/' + VISIT_ID) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, visit: { shareId: VISIT_ID, view: 'book', entryMomentId: 'm1', prefs: {}, owner, ...(aiTester ? { aiTester: true } : {}) }, tree }) });
    }
    // #1443 3단계: 둘러보기 카드는 방문하기로 들어간다 — 카드의 트리도 방문 읽기로 연다(트리 아이디 = 공유 아이디).
    if (u.pathname === '/api/public/visits/' + CARD_ID) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, visit: { shareId: CARD_ID, view: 'book', entryMomentId: 'm1', prefs: {} }, tree: { ...visitTree, id: CARD_ID, title: '다른 공개 트리' }, shelf: [] }) });
    }
    if (u.pathname.startsWith('/api/community/shares/' + CARD_ID) && route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(u.pathname.endsWith('/stats') ? { ok: true, stats } : { ok: true, comments: [], items: [] }) });
    }
    if (u.pathname === '/api/public/shares/' + VISIT_ID) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, share: { id: VISIT_ID, view: 'book', entryMomentId: 'm1' }, tree }) });
    }
    if (u.pathname === '/api/community/shares' && !u.pathname.includes(CARD_ID)) {
      // 주인 트리 수를 준 시험에서는 주인 요약(공개 아이디·공개 트리 수)도 돌려준다 — 감상 띠의 팔로우·다른 트리 줄이 이 값으로 그려진다.
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [exploreCard], totalVisible: 1, nextCursor: '', groups: [], groupsAll: [], ...(owner && ownerTrees ? { owner: { handle: owner.handle, treeCount: ownerTrees } } : {}) }) });
    }
    // 쓰기 시도는 경로만 적고 서버에는 보내지 않는다 — 응답은 가입 7일 미만과 같은 403.
    if (u.pathname.startsWith('/api/community/shares/' + CARD_ID)) {
      writes.push(u.pathname);
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'vote_too_new', message: '가입하고 7일이 지나면 투표할 수 있어요.' } }) });
    }
    if (u.pathname === '/api/community/shares/' + VISIT_ID + '/favorite') writes.push(u.pathname + '#wrong-tree');
    // 로그인한 방문자: 방문 화면은 계정 확인 결과로 로그인한 사람을 안다(방문 중에는 기기 저장의 로그인 표시를 읽지 않는다).
    if (signedIn && u.pathname === '/api/account') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, handle: 'visitor_1765' }) });
    }
    if (u.pathname === '/api/account' || u.pathname === '/api/workspace' || u.pathname.startsWith('/auth/')) {
      return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'not_logged_in' } }) });
    }
    if (u.pathname.startsWith('/api/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  return { server, ctx, page, base, writes };
}

test('#1765 둘러보기로 나오면 감상 중 안내 줄이 사라지고 방문 상태도 끝난다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const h = await boot(browser, width, height, { signedIn: true });
      const key = `${width}x${height}`;
      try {
        await h.page.goto(`${h.base}/v41/#visit/${VISIT_ID}/book`, { waitUntil: 'domcontentloaded' });
        await h.page.waitForFunction(() => {
          const caption = document.querySelector('#lt-visitor-caption');
          return !!caption && !caption.hidden && window.LT41?.visitReadOnly === true && window.LT41?.tree?.id === 't1';
        }, null, { timeout: 25000 });
        const before = await h.page.evaluate(() => ({
          caption: document.querySelector('#lt-visitor-caption').textContent.trim(),
          visible: document.querySelector('#lt-visitor-caption').checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        }));
        assert.match(before.caption, /BTS 시험 트리/, key + ' 감상 화면 안내 줄에 트리 이름');
        assert.equal(before.visible, true, key + ' 감상 화면에서는 안내 줄이 보인다');

        // 위쪽 '둘러보기' — 둘러보기 화면으로 나간다.
        await h.page.locator('#community-menu').click();
        await h.page.waitForFunction(() => document.body.classList.contains('community-screen')
          && document.querySelectorAll('#community-list .community-card').length > 0
          && location.hash.startsWith('#explore'), null, { timeout: 25000 }).catch(async () => {
          const dump = await h.page.evaluate(() => ({
            hash: location.hash,
            body: document.body.className,
            dialogOpen: document.getElementById('community-panel')?.open,
            cards: document.querySelectorAll('#community-list .community-card').length,
            feedback: document.getElementById('community-feedback')?.textContent,
            captionHidden: document.querySelector('#lt-visitor-caption')?.hidden,
            visitReadOnly: window.LT41?.visitReadOnly
          }));
          assert.fail(key + ' 둘러보기 화면이 열리지 않음: ' + JSON.stringify(dump));
        });
        const after = await h.page.evaluate(() => {
          const caption = document.querySelector('#lt-visitor-caption');
          return {
            hidden: !!caption?.hidden,
            visible: !!caption && caption.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
            visitReadOnly: window.LT41?.visitReadOnly,
            hash: location.hash,
            captionText: caption?.textContent?.trim() || ''
          };
        });
        assert.equal(after.hidden, true, key + ' 둘러보기에서 안내 줄 hidden');
        assert.equal(after.visible, false, key + ' 둘러보기에서 안내 줄이 보이지 않는다');
        assert.equal(after.visitReadOnly, false, key + ' 둘러보기로 나오면 방문 상태가 끝난다');
        assert.match(after.hash, /^#explore/, key + ' 주소는 둘러보기');

        // 쓰기 경로: 누른 카드는 그 트리의 방문 화면으로 간다(#1443 3단계). 방문 화면 '댓글·반응' 창의 ⋯ 안 즐겨찾기 요청이
        // 감상하던 트리(VISIT_ID)가 아니라 카드의 공유 id로 간다.
        await h.page.locator('#community-list .community-card').first().click();
        await h.page.waitForFunction((id) => location.hash.startsWith('#visit/' + id + '/') && window.LT41?.visitReadOnly === true
          && window.LT41?.tree?.id === id && document.querySelector('#lt-visitor-social'), CARD_ID, { timeout: 25000 });
        assert.equal(await h.page.evaluate(() => document.querySelector('#community-preview')?.open === true), false, key + ' 옛 미리보기 창은 열리지 않는다');
        await visitWindowReady(h.page);
        await h.page.click('#lt-visitor-social');
        await h.page.locator('#community-preview[open] .community-more-button').click();
        const favorite = h.page.locator('#community-preview [data-community-action="favorite"]');
        await favorite.waitFor({ state: 'visible', timeout: 10000 });
        await favorite.click();
        await h.page.waitForFunction(() => true);
        await h.page.waitForTimeout(400);
        assert.ok(h.writes.some((path) => path.includes(CARD_ID)), key + ' 즐겨찾기 요청은 누른 카드로 간다: ' + JSON.stringify(h.writes));
        assert.equal(h.writes.some((path) => path.includes(VISIT_ID) || path.endsWith('#wrong-tree')), false,
          key + ' 감상하던 트리로는 쓰기 요청이 가지 않는다: ' + JSON.stringify(h.writes));
        // 창을 닫아 다음 검사에 영향이 없게 한다.
        await h.page.locator('#community-preview .community-preview-close').click();
        await h.page.waitForFunction(() => document.querySelector('#community-preview')?.open !== true, null, { timeout: 10000 });

        // 뒤로 가기 = 감상 화면. 안내 줄이 다시 맞게 나온다.
        // 미리보기 열기·닫기가 기록 한 칸을 남길 수 있어, 감상 주소에 닿을 때까지 뒤로 가기를 되짚는다(최대 4칸).
        let returned = false;
        for (let step = 0; step < 4 && !returned; step += 1) {
          await h.page.goBack();
          returned = await h.page.waitForFunction((id) => location.hash === '#visit/' + id + '/book'
            && document.querySelector('#lt-visitor-caption')?.hidden === false
            && window.LT41?.visitReadOnly === true
            && window.LT41?.tree?.id === 't1', VISIT_ID, { timeout: 8000 }).then(() => true).catch(() => false);
        }
        assert.equal(returned, true, key + ' 뒤로 가기로 감상 화면에 돌아온다(주소: ' + (await h.page.evaluate(() => location.hash)) + ')');
        const back = await h.page.evaluate(() => ({
          caption: document.querySelector('#lt-visitor-caption').textContent.trim(),
          visible: document.querySelector('#lt-visitor-caption').checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        }));
        assert.match(back.caption, /BTS 시험 트리/, key + ' 뒤로 가기 뒤 안내 줄이 그 트리로 돌아온다');
        assert.equal(back.visible, true, key + ' 뒤로 가기 뒤 안내 줄이 보인다');
        console.log('#1765', key, 'PASSED', JSON.stringify({ before, after, back, writes: h.writes }));
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally {
    await browser.close();
  }
});

// #2130: 방문 문패의 'AI 명예회원' 낱말 — 누르거나 초점을 주면 뜻을 한 줄로 보인다(title 속성만 쓰지 않는다).
test('#2130 방문 문패: AI 명예회원 낱말의 뜻을 누르거나 초점으로 본다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const h = await boot(browser, width, height, { theme, aiTester: true });
      const key = width + '/' + theme;
      try {
        await h.page.goto(`${h.base}/v41/#visit/${VISIT_ID}/book`, { waitUntil: 'domcontentloaded' });
        await h.page.waitForFunction(() => !!document.querySelector('#lt-visitor-caption .lt-plate-ai'), null, { timeout: 25000 });
        const ai = h.page.locator('#lt-visitor-caption .lt-plate-ai');
        const meaning = h.page.locator('#lt-plate-ai-meaning');
        assert.equal((await ai.textContent()).trim(), 'AI 명예회원', key + ' AI 표시는 그대로 보인다');
        assert.equal(await meaning.isVisible(), false, key + ' 뜻은 처음에 숨겨 있다');
        await ai.focus();
        assert.equal(await meaning.isVisible(), true, key + ' 초점을 주면 뜻이 보인다');
        assert.match(await meaning.textContent(), /AI 테스터가 써 보는 트리/, key + ' 뜻 문구');
        assert.equal(await ai.getAttribute('aria-expanded'), 'true', key + ' 펼침 상태를 알린다');
        const box = await meaning.boundingBox();
        assert.ok(box && box.height > 0 && box.x >= 0 && box.x + box.width <= width + 1, key + ' 뜻 줄이 화면 안에 있다');
        const fontSize = await meaning.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
        assert.ok(fontSize >= (width >= 1000 ? 14 : 12) - 0.1, key + ' 뜻 글자 크기 ' + fontSize);
        await h.page.evaluate(() => document.activeElement?.blur());
        assert.equal(await meaning.isVisible(), false, key + ' 초점이 나가면 뜻을 거둔다');
        await ai.click();
        assert.equal(await meaning.isVisible(), true, key + ' 눌러서도 뜻이 보인다');
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally {
    await browser.close();
  }
});

test('#1897 공개 책 제목 한 곳, 휴대폰은 두 줄까지', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  const title = '공연이 끝난 뒤에도 오래 남았던 노래와 무대 아래에서 함께 보낸 늦은 밤의 기억';
  try {
    for (const [width, height, theme, owner] of [[390, 740, 'night'], [360, 800, 'garden', { handle: 'test_garden' }]]) {
      const h = await boot(browser, width, height, { tree: { ...visitTree, title }, theme, owner });
      try {
        await h.page.goto(h.base + '/v41/#visit/' + VISIT_ID + '/book', { waitUntil: 'domcontentloaded' });
        await h.page.locator('#lt-visitor-caption .lt-plate-name').waitFor();
        if (owner) await h.page.locator('#lt-visitor-caption .visitor-owner-summary').waitFor();
        const frame = h.page.frameLocator('#view');
        await frame.locator('.lt-toolbar-tree-choice').waitFor({ state: 'attached' });
        assert.equal(await frame.locator('.lt-toolbar-tree-choice:visible').count(), 0, '감상 도구 줄의 복제 제목은 보이지 않는다');
        const caption = await h.page.locator('#lt-visitor-caption .lt-plate-name').evaluate(el => {
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          const row = el.parentElement.getBoundingClientRect();
          const frame = document.getElementById('view');
          return {
            text: el.textContent, lines: Math.round(box.height/parseFloat(style.lineHeight)),
            over: el.scrollWidth-el.clientWidth,
            bottom: row.bottom,
            contentTop: frame.getBoundingClientRect().top + parseFloat(getComputedStyle(frame).paddingTop)
          };
        });
        assert.ok(caption.text.includes(title));
        assert.equal(caption.lines, 2, '긴 감상 제목은 두 줄');
        assert.ok(caption.over <= 1, '감상 제목 가로 넘침 0');
        assert.ok(caption.contentTop >= caption.bottom - 1, '펼쳐진 제목이 프레임을 가리지 않는다');
        const tab = await h.page.locator('#community-menu').evaluate(el => {
          const link = el.getBoundingClientRect();
          const nav = el.closest('nav').getBoundingClientRect();
          return { height: link.height, fits: link.left >= nav.left && link.right <= nav.right };
        });
        assert.ok(tab.height >= 44 && tab.fits, '공개 감상 로고 옆 둘러보기 단추와 글자가 모두 들어간다');
      } finally {
        await h.ctx.close();
        await new Promise(ok => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

// ───────────────────────────────────────────────────────────────────────────
// #1929 방문 화면 — 공유 주소에서 댓글·반응 입구, 주인의 댓글 읽기·지우기, 거절 안내 자리, 안내 화면.
// 진짜 서버 처리기(공유·커뮤니티·내 소식·저장)를 메모리 저장소 위에 올리고(tests/helpers/visit-world-1929.mjs),
// 빌드한 화면을 같은 주소에서 연다. 로그인은 주인·방문자·새 회원·제3자 가짜 쿠키로 나눈다. 운영 주소에는 닿지 않는다.
// ───────────────────────────────────────────────────────────────────────────
const WORLD_TEST = { skip: REQUIRE ? false : skip, timeout: 240000 };
const SCREENS = { book: 'track59-sketchbook.html', tree: 'track61-tree.html', board: 'track58-pinboard.html', map: 'track56-network.html' };

async function worldPage(browser, world, { who = '', width = 1440, height = 900, theme = 'night' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  // 로그인한 브라우저에는 셸이 '들어와 있음' 표시를 남긴다(로그인 확정 때 적는다).
  await ctx.addInitScript(([value, signedIn]) => { try { localStorage.setItem('lt41.theme', value); if (signedIn) localStorage.setItem('lt41.headerAuthHint.v1', 'in'); } catch {} }, [theme, !!who]);
  if (who) await ctx.addCookies([world.cookie(who)]);
  await ctx.route(url => !url.href.startsWith(world.origin) && !url.href.startsWith('data:') && !url.href.startsWith('blob:'), route => route.abort());
  const page = await ctx.newPage();
  const writes = [], errors = [];
  page.on('pageerror', error => errors.push(String(error).slice(0, 200)));
  page.on('request', request => { if (request.url().includes('/api/') && request.method() !== 'GET') writes.push(request.method() + ' ' + new URL(request.url()).pathname); });
  return { ctx, page, writes, errors };
}
const waitBook = page => page.waitForFunction(() => {
  const frame = document.getElementById('view');
  return frame && !frame.hidden && frame.contentDocument?.documentElement?.getAttribute('data-v41-screen') === 'book';
}, null, { timeout: 30000 });
const showScreen = async (page, name) => {
  const file = SCREENS[name];
  await page.evaluate(value => document.querySelector('#tree-views button[data-view="' + value + '"]')?.click(), file);
  await page.waitForFunction(value => { try { const frame = document.getElementById('view'); return !frame.hidden && frame.contentWindow.location.pathname.endsWith('/' + value); } catch { return false; } }, file, { timeout: 30000 });
  await page.waitForTimeout(600);
};
const socialButton = () => {
  const button = document.querySelector('#lt-visitor-social');
  if (!button) return null;
  const r = button.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const parse = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const caption = document.getElementById('lt-visitor-caption');
  const a = lum(parse(getComputedStyle(button).color)), b = lum(parse(getComputedStyle(caption).backgroundColor));
  return { text: button.textContent.trim(), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), hit: !!hit && button.contains(hit), contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), hasDialogPopup: button.getAttribute('aria-haspopup') };
};
const openedWindow = page => page.waitForSelector('#community-preview[open] .community-preview-comments .community-comment-host > .community-comment-form textarea', { timeout: 20000 });
// #1958: '댓글·반응' 단추는 화면에 나온 뒤에도, 창 모듈(community-panel — 늦게 불러온다)이 올라와 'lt41-visit-community'를
// 듣기 시작해야 눌림이 먹는다. 그 전에 누른 신호는 받는 쪽이 없어 그대로 사라지고 창은 끝내 안 열린다. 바쁜 실행기에서는
// 책이 먼저 그려지고 단추를 곧바로 눌러 이 길을 밟았고, 20초 시간 초과로만 보였다(창 모듈을 3초 늦추면 같은 모양으로 재현된다).
// 시험은 단추가 보이는 것이 아니라 듣는 쪽이 붙은 것을 기다린다 — 기다리는 시간을 늘려 덮지 않는다.
async function visitWindowReady(page, timeout = 20000) {
  const cdp = await page.context().newCDPSession(page);
  const deadline = Date.now() + timeout;
  try {
    for (;;) {
      const { result } = await cdp.send('Runtime.evaluate', { expression: 'document', objectGroup: 'visit-window-ready' });
      const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId });
      if (listeners.some(item => item.type === 'lt41-visit-community')) return;
      if (Date.now() > deadline) throw new Error('창 모듈이 ' + timeout + 'ms 안에 \'lt41-visit-community\'를 듣기 시작하지 않음');
      await page.waitForTimeout(50);
    }
  } finally {
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'visit-window-ready' }).catch(() => {});
    await cdp.detach().catch(() => {});
  }
}
const treeForm = '#community-preview .community-preview-comments .community-comment-host > .community-comment-form';

test('#1929 1번: 공유 주소(/t/…)로 들어온 감상 화면에서 댓글·반응 단추로 댓글을 쓰고, 로그아웃이면 로그인 안내로 간다', WORLD_TEST, async () => {
  const { startVisitWorld } = await import('./helpers/visit-world-1929.mjs');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const label = width + '×' + height + ' ' + theme;
      const world = await startVisitWorld();
      try {
        const { ctx, page, errors } = await worldPage(browser, world, { who: 'visitor', width, height, theme });
        try {
          await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
          await waitBook(page);
          await page.waitForSelector('#lt-visitor-social', { state: 'visible', timeout: 20000 });
          const state = await page.evaluate(() => ({ hash: location.hash, visitReadOnly: window.LT41?.visitReadOnly, source: window.LT41?.source }));
          // #1443 3단계(11-27 결정 2): 공유 주소는 들어오는 길로만 — 방문 화면 구조(#visit/…)로 열린다.
          assert.equal(state.hash, '#visit/' + world.shareId + '/book', label + ' 공유 주소는 방문 화면(#visit)으로 열린다');
          assert.equal(state.visitReadOnly, true, label + ' 방문 화면의 읽기 전용 신호가 켜진다');
          // 책·트리·보드·지도 어느 보기에서도 같은 자리에 같은 단추가 보인다(누름 영역 44px·글자 대비 4.5:1·가려지지 않음).
          let first = null;
          for (const name of ['book', 'tree', 'board', 'map']) {
            if (name !== 'book') await showScreen(page, name);
            const box = await page.evaluate(socialButton);
            assert.ok(box, label + ' ' + name + ' 단추가 있다');
            assert.match(box.text, /^💬 댓글/);
            assert.ok(box.w >= 44 && box.h >= 44, label + ' ' + name + ' 누름 영역 ' + box.w + '×' + box.h);
            assert.ok(box.hit, label + ' ' + name + ' 단추 위에 다른 것이 얹히지 않는다');
            assert.ok(box.contrast >= 4.5, label + ' ' + name + ' 글자 대비 ' + box.contrast.toFixed(2));
            if (!first) first = box;
            assert.deepEqual([box.x, box.y, box.w, box.h], [first.x, first.y, first.w, first.h], label + ' ' + name + ' 같은 자리');
          }
          await showScreen(page, 'book');
          // 키보드로 열고, 댓글을 쓰고, Esc 로 닫으면 초점이 그 단추로 돌아온다.
          await visitWindowReady(page);
          await page.focus('#lt-visitor-social');
          await page.keyboard.press('Enter');
          await openedWindow(page);
          await page.fill(treeForm + ' textarea', '공유 주소로 들어와 남긴 댓글');
          await page.click(treeForm + ' button[type=submit]');
          await page.waitForFunction(() => document.querySelector('#community-preview .community-comments')?.innerText.includes('공유 주소로 들어와 남긴 댓글'), null, { timeout: 20000 });
          // 서버 처리기까지: 저장됐고, 주인에게는 지울 수 있는 댓글이고 내 소식에 뜬다.
          const list = await world.ctl.call('GET', '/api/community/shares/' + world.shareId + '/comments', { account: 'owner' });
          assert.equal(list.status, 200);
          assert.equal(list.body.comments.length, 1, label + ' 댓글이 서버에 저장됐다');
          assert.equal(list.body.comments[0].body, '공유 주소로 들어와 남긴 댓글');
          assert.equal(list.body.comments[0].canDelete, true, label + ' 주인은 지울 수 있다');
          const news = await world.ctl.call('GET', '/api/community/my-news', { account: 'owner' });
          assert.ok(news.body.lines.some(line => line.kind === 'comment' && line.shareId === world.shareId), label + ' 주인의 내 소식에 뜬다');
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.querySelector('#community-preview')?.open, null, { timeout: 10000 });
          await page.waitForFunction(() => document.activeElement?.id === 'lt-visitor-social', null, { timeout: 5000 });
          assert.deepEqual(errors, [], label + ' 화면 스크립트 오류 없음');
        } finally { await ctx.close(); }
        // 로그아웃 손님은 방문 화면에서 댓글을 읽을 수 있고(11-27 결정 4), 쓰려 하면 공통 로그인 안내가 뜨고 쓰기 요청은 나가지 않는다.
        const out = await worldPage(browser, world, { who: '', width, height, theme });
        try {
          await out.page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
          await waitBook(out.page);
          await out.page.waitForSelector('#lt-visitor-social', { state: 'visible', timeout: 20000 });
          await visitWindowReady(out.page);
          await out.page.click('#lt-visitor-social');
          await openedWindow(out.page);
          assert.equal(await out.page.locator('#community-preview .community-comment').first().innerText().then(text => text.includes('공유 주소로 들어와 남긴 댓글')), true, label + ' 손님도 댓글을 읽는다');
          await out.page.focus(treeForm + ' textarea');
          await out.page.waitForSelector('#community-preview .lt-login-prompt, #toast .lt-login-action', { state: 'visible', timeout: 10000 });
          assert.match(await out.page.evaluate(() => (document.querySelector('#community-preview .lt-login-prompt') || document.querySelector('#toast')).innerText), /로그인하면 이 기능을 사용할 수 있어요\./);
          assert.deepEqual(out.writes, [], label + ' 쓰기 요청 0건');
        } finally { await out.ctx.close(); }
      } finally { await world.close(); }
    }
  } finally { await browser.close(); }
});

test('#1929 2번: 주인이 내 소식에서 댓글 줄을 누르면 그 순간의 댓글을 읽고 지운다 — 제3자는 지울 수 없다', WORLD_TEST, async () => {
  const { startVisitWorld } = await import('./helpers/visit-world-1929.mjs');
  const browser = await chromium.launch({ headless: true });
  const world = await startVisitWorld();
  try {
    const momentId = world.momentIds[1];
    const post = await world.ctl.call('POST', '/api/community/shares/' + world.shareId + '/moments/' + momentId + '/comments', { account: 'visitor', body: { body: '주인이 읽어야 할 댓글' } });
    assert.equal(post.status, 201);
    const commentId = post.body.comment.id;
    // 제3자는 지울 수 없고 작성자·주인은 지울 수 있다(서버 처리기).
    const third = await world.ctl.call('DELETE', '/api/community/shares/' + world.shareId + '/moments/' + momentId + '/comments/' + commentId, { account: 'third' });
    assert.ok([403, 404].includes(third.status), '제3자 삭제는 거절된다: ' + third.status);
    // 로그인한 주인의 화면 테마는 계정 설정이 정하므로 크기만 바꿔 본다(테마 비교는 방문자 길에서 한다).
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'night']]) {
      const label = width + '×' + height + ' ' + theme;
      const { ctx, page, errors } = await worldPage(browser, world, { who: 'owner', width, height, theme });
      try {
        await page.goto(world.origin + '/v41/?account=1', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.LT41?.source === 'server' && !!window.LT41?.tree, null, { timeout: 30000 });
        // #2542 보충: 좁은 화면에서도 계정 동그라미(C)가 계정 메뉴를 열고 내 글 반응 줄이 거기에 있다.
        await page.click('#account-avatar'); await page.click('#account-my-news');
        await page.waitForSelector('#my-news-list .my-news-line[data-news-comments]', { timeout: 20000 });
        await visitWindowReady(page);
        await page.click('#my-news-list .my-news-line[data-news-comments]');
        // 내 책 화면이 그 순간으로 열리고, 그 위에 댓글·반응 창이 열려 그 순간의 댓글이 바로 보인다.
        // #2614: 순간 목록은 트리 전체라 그 순간의 행으로 좁혀 본다(처음 행은 다른 순간이다).
        const rowSel = `#community-preview .community-moment[data-moment-id="${momentId}"]`;
        await page.waitForSelector(rowSel + ' .community-moment-comments .community-comment', { timeout: 20000 });
        const seen = await page.evaluate(sel => ({ hash: location.hash, text: document.querySelector(sel + ' .community-moment-comments')?.innerText || '', buttons: [...document.querySelectorAll(sel + ' .community-moment-comments .community-comment button')].map(b => b.textContent.trim()) }), rowSel);
        assert.match(seen.hash, /^#my\/book\?/, label + ' 내 책 화면이 그 순간으로 열린다');
        assert.match(seen.text, /주인이 읽어야 할 댓글/, label + ' 댓글이 보인다');
        assert.ok(seen.buttons.includes('삭제'), label + ' 삭제 단추가 있다');
        await page.click(rowSel + ' .community-moment-comments .community-comment .community-comment-tools button:has-text("삭제")');
        await page.waitForFunction(sel => !(document.querySelector(sel + ' .community-moment-comments')?.innerText || '').includes('주인이 읽어야 할 댓글'), rowSel, { timeout: 20000 });
        const after = await world.ctl.call('GET', '/api/community/shares/' + world.shareId + '/moments/' + momentId + '/comments', { account: 'owner' });
        assert.equal(after.body.comments.length, 0, label + ' 서버에서도 지워졌다');
        // Esc 로 닫으면 초점은 화면 안의 보이는 단추로 돌아온다(몸통으로 빠지지 않는다).
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('#community-preview')?.open, null, { timeout: 10000 });
        await page.waitForTimeout(300);
        const focus = await page.evaluate(() => ({ tag: document.activeElement?.tagName, visible: !!document.activeElement?.getClientRects?.().length }));
        assert.ok(focus.tag === 'BUTTON' && focus.visible, label + ' 초점이 보이는 단추로 돌아온다: ' + JSON.stringify(focus));
        assert.deepEqual(errors, [], label + ' 화면 스크립트 오류 없음');
      } finally { await ctx.close(); }
      // 다음 크기에서 다시 읽도록 댓글을 새로 남긴다.
      await world.ctl.call('POST', '/api/community/shares/' + world.shareId + '/moments/' + momentId + '/comments', { account: 'visitor', body: { body: '주인이 읽어야 할 댓글' } });
    }
  } finally { await browser.close(); await world.close(); }
});

test('#1929 3번·7번: 거절 안내는 누른 단추 바로 아래에 보이고, 새 회원의 즐겨찾기 안내에는 투표라는 말이 없다', WORLD_TEST, async () => {
  const { startVisitWorld } = await import('./helpers/visit-world-1929.mjs');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const label = width + '×' + height + ' ' + theme;
      const world = await startVisitWorld();
      try {
        const noteBelow = (page, selector) => page.evaluate(selector => {
          const dialog = document.querySelector('#community-preview'), note = document.querySelector('#community-preview .community-vote-note:not([hidden])');
          const button = document.querySelector(selector), d = dialog.getBoundingClientRect();
          if (!note || !button) return null;
          const n = note.getBoundingClientRect(), b = button.getBoundingClientRect();
          return { text: note.textContent.trim(), gap: Math.round(n.top - b.bottom), inside: n.top >= d.top && n.bottom <= d.bottom && n.bottom <= innerHeight, bottomStatus: document.querySelector('#community-preview [data-community-preview-message]')?.textContent || '' };
        }, selector);
        // 3번: 창을 연 채 주인이 나만 보기로 바꾼다 → 위쪽 즐겨찾기·공감·댓글을 눌러도 눌린 자리 아래에 안내가 보인다.
        const { ctx, page, errors } = await worldPage(browser, world, { who: 'visitor', width, height, theme });
        try {
          await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
          await waitBook(page);
          await visitWindowReady(page);
          await page.click('#lt-visitor-social');
          await openedWindow(page);
          await world.ctl.makePrivate();
          // #1443 3단계(11-27 결정 7): 즐겨찾기는 ⋯ 안 맨 위다.
          await page.click('#community-preview .community-more-button');
          await page.click('#community-preview [data-community-action="favorite"]');
          await page.waitForSelector('#community-preview .community-vote-note:not([hidden])', { timeout: 10000 });
          let near = await noteBelow(page, '#community-preview [data-community-action="favorite"]');
          assert.match(near.text, /나만 보기/, label + ' 거절 이유가 보인다');
          assert.ok(near.gap >= -1 && near.gap <= 24, label + ' 즐겨찾기 단추 바로 아래(' + near.gap + 'px)');
          assert.ok(near.inside, label + ' 창을 내리지 않아도 보이는 자리다');
          assert.equal(near.bottomStatus, '', label + ' 맨 아래 상태 줄에는 같은 말을 되풀이하지 않는다');
          await page.click('#community-preview .community-heart-main');
          await page.waitForTimeout(500);
          near = await noteBelow(page, '#community-preview .community-heart-main');
          assert.ok(near && near.inside && near.text.includes('나만 보기'), label + ' 공감도 같은 자리에 안내한다');
          // 댓글 쓰기 거절은 쓰기 칸 바로 다음에 안내한다.
          await page.fill(treeForm + ' textarea', '거절될 댓글');
          await page.click(treeForm + ' button[type=submit]');
          await page.waitForSelector('#community-preview .community-near-note:not([hidden])', { timeout: 10000 });
          const form = await page.evaluate(selector => { const f = document.querySelector(selector); const n = f.nextElementSibling; return { cls: n?.className, text: n?.textContent.trim(), role: n?.getAttribute('role') }; }, treeForm);
          assert.match(form.cls, /community-near-note/, label + ' 쓰기 칸 바로 다음에 안내한다');
          assert.match(form.text, /나만 보기/);
          assert.equal(form.role, 'status');
          assert.deepEqual(errors, [], label + ' 화면 스크립트 오류 없음');
        } finally { await ctx.close(); }
      } finally { await world.close(); }
    }
    // 7번(#1918 3번, 2026-12-02 CTO 결정): 가입한 지 7일이 안 된 새 회원도 담기는 저장된다.
    // 표는 남고, '많이 담긴 순'·'이번 주 N명'에는 던진 때 기준으로 세지 않는다.
    const world = await startVisitWorld();
    try {
      const saved = await world.ctl.call('PUT', '/api/community/shares/' + world.shareId + '/favorite', { account: 'newbie', body: {} });
      assert.equal(saved.status, 200);
      assert.equal(saved.body.stats.voted, true);
      assert.equal(saved.body.stats.weeklyFavorites, 0);
    } finally { await world.close(); }
  } finally { await browser.close(); }
});

test('#1929 4번·5번: 볼 수 없는 공유 화면 머리에는 로그인한 회원에게 계정 단추가, 거둔 공유 주소에는 안내 화면이 보인다', WORLD_TEST, async () => {
  const { startVisitWorld } = await import('./helpers/visit-world-1929.mjs');
  const browser = await chromium.launch({ headless: true });
  const world = await startVisitWorld();
  try {
    const headerOf = page => page.evaluate(() => ({
      h1: document.querySelector('#empty h1')?.textContent, hash: location.hash,
      login: !document.getElementById('account-entry')?.hidden, avatar: !document.getElementById('account-avatar')?.hidden,
      home: document.body.classList.contains('home-screen')
    }));
    await world.ctl.makePrivate();
    for (const [who, wantAvatar] of [['visitor', true], ['', false]]) {
      const { ctx, page } = await worldPage(browser, world, { who });
      try {
        await page.goto(world.origin + '/v41/#share/' + world.shareId + '/book', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.querySelector('#empty h1')?.textContent === '이 공유는 볼 수 없어요.', null, { timeout: 20000 });
        if (wantAvatar) await page.waitForSelector('#account-avatar:not([hidden])', { timeout: 10000 });
        else await page.waitForTimeout(800);
        const head = await headerOf(page);
        assert.equal(head.avatar, wantAvatar, (who || '로그아웃') + ' 계정 단추');
        assert.equal(head.login, !wantAvatar, (who || '로그아웃') + ' 로그인 단추');
      } finally { await ctx.close(); }
    }
    // 5번: 거둔 공유 주소(/t/…)도 첫 화면이 아니라 같은 안내 화면이다.
    await world.ctl.makePublic();
    assert.equal((await world.ctl.revokeShare()).status, 200);
    for (const who of ['visitor', '']) {
      const { ctx, page } = await worldPage(browser, world, { who });
      try {
        await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.querySelector('#empty h1')?.textContent === '공유가 취소됐어요.', null, { timeout: 20000 });
        const head = await headerOf(page);
        assert.match(head.hash, /^#visit\//, '첫 화면으로 보내지 않고 방문 주소(공유 주소에서 바뀐)에 머문다');
        assert.equal(head.home, false);
        assert.equal(await page.locator('#empty p').first().innerText(), '소유자가 이 공유 주소를 회수했습니다.');
        if (who) { await page.waitForSelector('#account-avatar:not([hidden])', { timeout: 10000 }); }
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await world.close(); }
});

test('#1929 6번: 순간 댓글의 삭제 단추는 트리 댓글처럼 단추 줄에 나란히 선다', WORLD_TEST, async () => {
  const { startVisitWorld } = await import('./helpers/visit-world-1929.mjs');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const label = width + '×' + height + ' ' + theme;
      const world = await startVisitWorld();
      try {
        await world.ctl.call('POST', '/api/community/shares/' + world.shareId + '/comments', { account: 'visitor', body: { body: '트리에 남긴 댓글' } });
        await world.ctl.call('POST', '/api/community/shares/' + world.shareId + '/moments/' + world.momentIds[0] + '/comments', { account: 'visitor', body: { body: '순간에 남긴 댓글' } });
        const { ctx, page, errors } = await worldPage(browser, world, { who: 'visitor', width, height, theme });
        try {
          await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
          await waitBook(page);
          await visitWindowReady(page);
          await page.click('#lt-visitor-social');
          await openedWindow(page);
          // #2614: 순간 목록은 트리 전체이고 처음 보는 순간은 자동으로 열려 있다 — 댓글을 남긴 첫 순간의 행으로 좁혀 본다.
          const momentRowSel = `#community-preview .community-moment[data-moment-id="${world.momentIds[0]}"]`;
          await page.waitForFunction(sel => document.querySelector(sel + ' .community-moment-comments-toggle')?.getAttribute('aria-expanded') === 'true', momentRowSel, { timeout: 20000 });
          await page.waitForSelector(momentRowSel + ' .community-moment-comments .community-comment', { state: 'visible', timeout: 10000 });
          const rows = await page.evaluate(sel => {
            const read = scope => ({
              toolsWidth: Math.round(document.querySelector(scope + ' .community-comment .community-comment-tools')?.getBoundingClientRect().width || 0),
              buttons: [...document.querySelectorAll(scope + ' .community-comment .community-comment-tools button')].map(b => { const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; })
            });
            return { tree: read('#community-preview .community-preview-comments'), moment: read(sel + ' .community-moment-comments') };
          }, momentRowSel);
          const del = scope => scope.buttons.find(b => b.text === '삭제'), reply = scope => scope.buttons.find(b => b.text === '답글');
          assert.ok(del(rows.tree) && del(rows.moment), label + ' 두 삭제 단추가 있다');
          // 줄 밖에 있던 삭제 단추는 줄 너비 전체로 늘어났다(트리 댓글은 수정·삭제·답글이 나란하다).
          // 폭 390 이하에서는 공통 규칙(flex:1 1 auto)이 단추 수대로 나눠 쓴다 — 그래서 너비 대신 줄 안의 몫으로 잰다.
          assert.ok(del(rows.moment).w <= rows.moment.toolsWidth * 0.6, label + ' 순간 댓글 삭제 단추가 줄 너비를 혼자 차지하지 않는다: ' + del(rows.moment).w + '/' + rows.moment.toolsWidth);
          if (width > 390) assert.equal(del(rows.moment).w, del(rows.tree).w, label + ' 순간 댓글의 삭제 단추 너비가 트리 댓글과 같다');
          assert.ok(del(rows.moment).h >= 44, label + ' 누름 영역 44px');
          assert.equal(reply(rows.moment).top, del(rows.moment).top, label + ' 삭제와 답글이 한 줄에 나란하다');
          assert.deepEqual(errors, [], label + ' 화면 스크립트 오류 없음');
        } finally { await ctx.close(); }
      } finally { await world.close(); }
    }
  } finally { await browser.close(); }
});

test('#1929 8번: 방문 화면에서 주소를 #my/shelf 로 바꿔도 빈 흰 화면이 남지 않는다', WORLD_TEST, async () => {
  const { startVisitWorld } = await import('./helpers/visit-world-1929.mjs');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const who of ['owner', 'visitor', '']) {
      const world = await startVisitWorld();
      const { ctx, page } = await worldPage(browser, world, { who });
      try {
        await page.goto(world.origin + '/v41/#visit/' + world.shareId + '/book', { waitUntil: 'domcontentloaded' });
        await waitBook(page);
        await page.evaluate(() => { location.hash = '#my/shelf'; });
        // 4.5초 뒤에도 흰 화면(보이는 빈 프레임)이 아니어야 한다 — 서재가 열리거나 빈 상태 안내가 보인다.
        await page.waitForTimeout(4500);
        const view = await page.evaluate(() => {
          const visible = [...document.querySelectorAll('iframe')].filter(f => !f.hidden && f.getClientRects().length);
          return {
            blank: visible.filter(f => { try { return f.contentWindow.location.href === 'about:blank'; } catch { return false; } }).length,
            shelf: visible.some(f => { try { return /track32-bookshelf/.test(f.contentWindow.location.pathname) && (f.contentDocument.body.innerText || '').trim().length > 0; } catch { return false; } }),
            empty: !document.getElementById('empty').hidden && (document.querySelector('#empty h1')?.textContent || '').length > 0
          };
        });
        const name = who || '로그아웃';
        assert.equal(view.blank, 0, name + ' 보이는 빈 프레임이 없다');
        assert.ok(view.shelf || view.empty, name + ' 서재 또는 안내가 보인다: ' + JSON.stringify(view));
      } finally { await ctx.close(); await world.close(); }
    }
  } finally { await browser.close(); }
});


// ───────────────────────────────────────────────────────────────────────────
// #1443 3단계 — 공유 주소 방문자 보기 합치기, 방문 화면 안 댓글·마음·담기 자리(11-27 결정 2·4·7·8·9), 감상 안내 거두기.
// 진짜 서버 처리기 위에서 본다: 공개한 것만 내려오는지(주인의 나만 보기 트리·이메일·방문 수 없음), 방문 중 기기 저장 읽기·쓰기 0,
// 서버 담기가 내 트리에 새 순간을 만드는지('이미 있음' 포함), 방문을 나가 내 화면으로 가면 감상 안내가 바로 걷히는지.
// ───────────────────────────────────────────────────────────────────────────
const PRIVATE_MARK = 'PRIVATE-1443-나만보기';
async function seed1443(world) {
  const { createTree } = await import('../src/domain.js');
  // 주인의 나만 보기 트리 하나 — 방문 응답 어디에도 나오면 안 된다.
  const owner = await world.ctl.call('GET', '/api/workspace', { account: 'owner' });
  const hidden = createTree({ subject: PRIVATE_MARK, note: PRIVATE_MARK + ' 메모', emotion: '설렘', date: '2026-11-02' }, '2026-11-21T00:00:00.000Z');
  hidden.title = PRIVATE_MARK;
  const saved = await world.ctl.call('PUT', '/api/workspace', { account: 'owner', body: { state: { ...owner.body.state, trees: [...owner.body.state.trees, hidden] }, expectedRevision: owner.body.revision, clientKey: 'seed-1443-owner', expectedSubject: 'owner' } });
  assert.equal(saved.status, 200, '주인 나만 보기 트리 저장');
  assert.equal((await world.ctl.call('PUT', '/api/trees/' + hidden.id + '/visibility', { account: 'owner', body: { visibility: 'private' } })).status, 200);
  // 방문자의 내 트리 하나 — 서버 담기 대상.
  const mine = createTree({ subject: '내 기록', note: '내 첫 순간', emotion: '설렘', date: '2026-11-03' }, '2026-11-21T00:00:00.000Z');
  mine.title = '방문자의 내 트리';
  const own = await world.ctl.call('PUT', '/api/workspace', { account: 'visitor', body: { state: { version: 1, trees: [mine] }, expectedRevision: 0, clientKey: 'seed-1443-visitor', expectedSubject: 'visitor' } });
  assert.equal(own.status, 200, '방문자 내 트리 저장');
  return { hiddenId: hidden.id, mineId: mine.id };
}
// 기기 저장값(lt41.*·lovetree.v41.*)을 저장소 함수(getItem)를 거치지 않고 그대로 읽는다 — 방문 중 막힌 읽기와 상관없이 실제 값.
const deviceStore = () => Object.fromEntries(Object.keys(localStorage).filter(key => /^(lt41\.|lovetree\.v41\.)/.test(key)).sort().map(key => [key, localStorage[key]]));

test('#1443 3단계: 공유 주소는 방문 화면으로 열고 공개한 것만 받는다 — 방문 중 저장 0·기기 저장 그대로, ♡ 하나+⋯ 안 즐겨찾기, 서버 담기, 나가면 감상 안내를 바로 거둔다', WORLD_TEST, async () => {
  const { startVisitWorld } = await import('./helpers/visit-world-1929.mjs');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const label = width + '×' + height + ' ' + theme;
      const world = await startVisitWorld();
      try {
        const { hiddenId, mineId } = await seed1443(world);
        const { ctx, page, writes, errors } = await worldPage(browser, world, { who: 'visitor', width, height, theme });
        try {
          await ctx.addInitScript(() => { window.__ltDeviceBefore = JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(key => /^(lt41\.|lovetree\.v41\.)/.test(key)).sort().map(key => [key, localStorage[key]]))); });
          const publicBodies = [];
          page.on('response', response => { if (/\/api\/public\//.test(response.url())) publicBodies.push(response.text().catch(() => '')); });
          await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
          await waitBook(page);
          await page.waitForSelector('#lt-visitor-social', { state: 'visible', timeout: 20000 });
          const state = await page.evaluate(() => ({ hash: location.hash, visitReadOnly: window.LT41?.visitReadOnly, treeId: window.LT41?.tree?.id, theme: localStorage.getItem('lt41.theme') }));
          assert.equal(state.hash, '#visit/' + world.shareId + '/book', label + ' 공유 주소(/t/…)는 방문 화면 주소로 열린다');
          assert.equal(state.visitReadOnly, true, label + ' 읽기 전용 신호 하나가 켜진다');
          assert.equal(state.treeId, world.shareId, label + ' 트리 아이디는 공유 아이디다(주인 내부 아이디가 아니다)');
          assert.equal(state.theme, null, label + ' 방문 중에는 기기 저장을 읽지 않는다');
          const bodies = (await Promise.all(publicBodies)).join('\n');
          assert.ok(bodies.includes(world.shareId), label + ' 공개 응답을 받았다');
          for (const secret of [PRIVATE_MARK, hiddenId, world.treeId, '@example.test', '"visits"', 'visitCount'])
            assert.equal(bodies.includes(secret), false, label + ' 공개 응답에 없어야 할 값: ' + secret);

          // 방문 화면 안 '댓글·반응' 창 — ♡ 하나가 겉에, 즐겨찾기는 ⋯ 안 맨 위, '내 트리에 담기'가 같은 줄.
          await visitWindowReady(page);
          await page.click('#lt-visitor-social');
          await openedWindow(page);
          const layout = await page.evaluate(() => {
            // 닫힌 ⋯(details) 안은 그려지지 않는다 — 크기 상자가 아니라 보임 여부(checkVisibility)로 본다.
            const dialog = document.querySelector('#community-preview'), shown = node => !!node && node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
            const row = dialog.querySelector('.community-preview-actions');
            return {
              kicker: dialog.querySelector('.community-preview-kicker')?.textContent,
              oldName: dialog.innerText.includes('공개 순간 미리보기'),
              hearts: [...row.querySelectorAll('.community-heart-main')].filter(shown).length,
              favoriteShown: shown(dialog.querySelector('[data-community-action="favorite"]')),
              save: shown(row.querySelector('.community-visit-save')),
              more: shown(row.querySelector('.community-more-button')),
              bad: /undefined|null|NaN/.test(dialog.innerText)
            };
          });
          assert.equal(layout.kicker, '댓글·반응', label + ' 창 이름');
          assert.equal(layout.oldName, false, label + " 옛 '공개 순간 미리보기' 이름이 없다");
          assert.equal(layout.hearts, 1, label + ' 겉에는 ♡ 하나');
          assert.equal(layout.favoriteShown, false, label + ' 즐겨찾기는 겉에 없다');
          assert.equal(layout.save, true, label + " '내 트리에 담기'가 같은 줄에 있다");
          assert.equal(layout.more, true, label + ' ⋯ 단추가 있다');
          assert.equal(layout.bad, false, label + ' 화면 글자에 undefined·null·NaN 없음');
          await page.click('#community-preview .community-more-button');
          const more = await page.evaluate(() => {
            const panel = document.querySelector('#community-preview .community-more-panel'), first = panel.querySelector('button,input,a');
            const box = panel.getBoundingClientRect(), fav = panel.querySelector('[data-community-action="favorite"]').getBoundingClientRect();
            return { first: first?.dataset.communityAction, left: Math.round(box.left), right: Math.round(box.right), favW: Math.round(fav.width), favH: Math.round(fav.height) };
          });
          assert.equal(more.first, 'favorite', label + ' ⋯ 안 맨 위는 즐겨찾기');
          assert.ok(more.left >= 0 && more.right <= width, label + ' ⋯ 판이 화면 안에 있다 ' + JSON.stringify(more));
          assert.ok(more.favW >= 44 && more.favH >= 44, label + ' 즐겨찾기 누름 영역 44px');
          await page.click('#community-preview [data-community-action="favorite"]');
          await page.waitForFunction(() => document.querySelector('#community-preview [data-community-action="favorite"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 10000 });
          assert.equal(await page.evaluate(() => !!document.querySelector('#community-preview .community-more-menu[open]')), true, label + ' 즐겨찾기 뒤에도 ⋯는 열린 채');
          const stats = await world.ctl.call('GET', '/api/community/shares/' + world.shareId + '/stats', { account: 'visitor' });
          assert.equal(stats.body.stats.favored, true, label + ' 즐겨찾기가 서버에 들어갔다');

          // 서버 담기: 내 트리를 골라 담고, 다시 담으면 '이미 있음'을 묻는다.
          await page.click('#community-preview .community-visit-save');
          const choice = page.locator('#community-preview .community-save-choice', { hasText: '방문자의 내 트리' });
          await choice.waitFor({ timeout: 10000 });
          await choice.click();
          await page.waitForFunction(() => /담았어요/.test(document.querySelector('#community-preview .community-save-note')?.textContent || ''), null, { timeout: 10000 });
          const mine = await world.ctl.call('GET', '/api/workspace', { account: 'visitor' });
          const copied = mine.body.state.trees.find(tree => tree.id === mineId).moments.filter(moment => moment.visitSource?.shareId === world.shareId);
          assert.equal(copied.length, 1, label + ' 내 트리에 새 순간 하나');
          await page.click('#community-preview .community-visit-save');
          await page.click('#community-preview .community-visit-save');
          await choice.waitFor({ timeout: 10000 });
          await choice.click();
          await page.waitForFunction(() => /이미 있어요/.test(document.querySelector('#community-preview .community-save-note')?.textContent || ''), null, { timeout: 10000 });
          assert.equal(await page.locator('#community-preview .community-save-note button', { hasText: '그래도 담기' }).count(), 1, label + " '이미 있음'에는 '그래도 담기'를 함께 준다");
          const ownWrites = writes.filter(line => !/\/(favorite|save)$/.test(line));
          assert.deepEqual(ownWrites, [], label + ' 방문 중 내 기록 저장(작업 공간) 호출 0: ' + JSON.stringify(writes));
          assert.ok(writes.some(line => line === 'POST /api/visits/' + world.shareId + '/moments/' + world.momentIds[0] + '/save'), label + ' 담기는 서버 담기 길 하나로 간다');
          const device = await page.evaluate(deviceStore);
          assert.deepEqual(device, JSON.parse(await page.evaluate(() => window.__ltDeviceBefore)), label + ' 방문 전·후 기기 저장값이 같다');
          assert.deepEqual(errors, [], label + ' 화면 스크립트 오류 없음');
        } finally { await ctx.close(); }

        // 감상 안내는 방문을 나가 내 화면(#my/shelf)으로 가면 바로 걷힌다(전에는 약 8초 남았다).
        const again = await worldPage(browser, world, { who: 'visitor', width, height, theme });
        try {
          await again.page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
          await waitBook(again.page);
          await again.page.waitForFunction(() => { const toast = document.getElementById('toast'); return toast && !toast.hidden && toast.hasAttribute('data-visitor-intro') && /공개된 트리를 감상하는 화면이에요/.test(toast.textContent); }, null, { timeout: 15000 });
          await again.page.evaluate(() => { location.hash = '#my/shelf'; });
          await again.page.waitForTimeout(1500);
          const toast = await again.page.evaluate(() => { const node = document.getElementById('toast'); return { shown: !!node && !node.hidden, intro: !!node?.hasAttribute('data-visitor-intro'), text: node?.textContent || '', visit: window.LT41?.visitReadOnly === true }; });
          assert.equal(toast.shown && /공개된 트리를 감상하는 화면이에요/.test(toast.text), false, label + ' 내 화면으로 오면 1.5초 안에 감상 안내가 걷힌다 ' + JSON.stringify(toast));
          assert.equal(toast.visit, false, label + ' 방문 상태도 끝났다');
        } finally { await again.ctx.close(); }
      } finally { await world.close(); }
    }
  } finally { await browser.close(); }
});


// #2015 방문 분위기 시제품은 숨김 스위치(?try=visit-mood, try-flags.mjs) 뒤에 있다(대표 결정 2026-12-03).
// 꺼짐(기본): 방문 화면의 모양과 요청이 스위치가 없던 때와 같다 — 테두리·전환 요소 0개, 감상 띠는 지금 띠 그대로.
// 켜짐: 가장자리 빛 테두리(누름 통과)·문패 띠·나가기, 움직임 줄이기면 문 전환 없음. 스위치는 읽기만 한다(방문 중 기기 저장 0).
const MOOD_NODES_2015 = '#lt-visit-edge,#lt-visit-door';
// 둘러보기 카드를 눌러 방문 화면(책)이 다 그려질 때까지 나가는 자료 요청(같은 출처 /api/ 와 바깥 주소, 겹침 없이). 시제품은 켜도 꺼도 여기에 아무것도 더하지 않는다.
// 방문 흐름 자체가 바뀌어 이 목록이 달라지면(시제품과 무관) 목록을 고친다.
const visitRequests2015 = (width) => [
  'GET /api/account',
  'GET /api/community/shares/' + CARD_ID + '/moments/m1/same-moment',
  // 넓은 화면의 책은 두 쪽을 함께 펴서 둘째 순간의 '같은 순간' 수도 읽는다.
  ...(width >= 1000 ? ['GET /api/community/shares/' + CARD_ID + '/moments/m2/same-moment'] : []),
  'GET /api/public/visits/' + CARD_ID
];
async function visitByCard2015(h, { motion, tryNames = '' }) {
  await h.ctx.addInitScript(() => {
    window.__ltDoor = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) { if (this.id === 'lt-visit-door' || this.id === 'stage') window.__ltDoor.push(this.id); return animate.apply(this, args); };
  });
  await h.page.emulateMedia({ reducedMotion: motion });
  const requests = [];
  h.page.on('request', (request) => {
    const u = new URL(request.url());
    if (u.origin !== h.base || u.pathname.startsWith('/api/')) requests.push(request.method() + ' ' + (u.origin === h.base ? '' : u.origin) + u.pathname + u.search);
  });
  await h.page.goto(h.base + '/v41/' + (tryNames ? '?try=' + tryNames : '') + '#explore', { waitUntil: 'domcontentloaded' });
  await h.page.locator('#community-list .community-card').first().waitFor({ timeout: 25000 });
  // 뒤따르는 읽기가 잦아들 때까지(0.7초 동안 새 요청 없음) 기다린 뒤부터 센다.
  const quiet = async () => { for (let seen = -1, round = 0; round < 12 && seen !== requests.length; round += 1) { seen = requests.length; await h.page.waitForTimeout(700); } };
  await quiet();
  const before = await h.page.evaluate(() => ({ search: location.search, tryRaw: localStorage.getItem('lt41.try') }));
  const from = requests.length;
  await h.page.locator('#community-list .community-card').first().click();
  await h.page.waitForFunction(id => location.hash.startsWith('#visit/' + id + '/') && window.LT41?.visitReadOnly === true
    && document.querySelector('#lt-visitor-caption:not([hidden]) #lt-visitor-social'), CARD_ID, { timeout: 25000 });
  await h.page.waitForFunction(()=>document.querySelector('#view')?.contentWindow?.LTDEMO?.visitReadOnly===true);
  await quiet();
  // 방문 화면에서 순간을 열면 같은 순간 줄이 그 순간을 묻는다 — 요청 목록을 재기 전에 열어 둔다.
  const cards = h.page.frameLocator('#view').locator('.ts-card');
  const cardCount = await cards.count().catch(() => 0);
  if (cardCount) {
    await cards.first().click();
    await h.page.waitForTimeout(400);
    if ((h.page.viewportSize()?.width || 0) >= 1000 && cardCount > 1) { await cards.nth(1).click(); await h.page.waitForTimeout(400); }
    await cards.first().press('Escape').catch(() => {});
    await quiet();
  }
  return { before, requests: [...new Set(requests.slice(from).filter((r) => !/\/moments\/[^/]+$/.test(r)))].sort() };
}

test('#2015 기본 문패와 나가기 및 방문 저장 보호',{skip:REQUIRE?false:skip,timeout:180000},async()=>{
 if(skip)assert.fail(skip);
 const {closeAll}=await import('./helpers/close-all.mjs');
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[1440,900],[390,844]]){
  const h=await boot(browser,width,height,{owner:{handle:'test_garden'}});
  try{
   await h.page.goto(h.base+'/v41/#explore',{waitUntil:'domcontentloaded'});
   await h.page.locator('#community-list .community-card').first().waitFor();
   await h.page.evaluate(()=>localStorage.setItem('lt41.visit.probe','keep'));
   await h.page.locator('#community-list .community-card').first().click();
   await h.page.waitForFunction(()=>window.LT41?.visitReadOnly===true&&!document.querySelector('#lt-visitor-caption')?.hidden);
   assert.equal(await h.page.locator('#lt-visitor-caption .lt-visit-exit').count(),1,'스위치 없이도 문패 나가기 하나');
   const get=()=>{const c=document.querySelector('#lt-visitor-caption'),f=document.querySelector('#view');const rect=e=>e.getBoundingClientRect();const a=[...c.querySelectorAll('a,button')].filter(e=>e.checkVisibility());const pairs=a.flatMap((e,i)=>a.slice(i+1).filter(q=>{const x=rect(e),y=rect(q);return Math.min(x.right,y.right)-Math.max(x.left,y.left)>.5&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>.5}));return {band:rect(c).top,text:c.innerText,exit:rect(c.querySelector('.lt-visit-exit')).height,pairs:pairs.length,edge:!!document.getElementById('lt-visit-edge'),door:!!document.getElementById('lt-visit-door'),readOnly:window.LT41.visitReadOnly,contentTop:rect(f).top+parseFloat(getComputedStyle(f).paddingTop),bottom:rect(c).bottom};};
   const first=await h.page.evaluate(get);
   assert.match(first.text,/다른 공개 트리/);assert.match(first.text,/구경 중/);assert.match(first.text,/순간 2개/);
   assert.equal(first.edge,false);assert.equal(first.door,false);assert.equal(first.pairs,0);assert.ok(first.exit>=44);assert.ok(first.contentTop>=first.bottom-1);
   await h.page.waitForFunction(()=>document.querySelector('#view')?.contentWindow?.LTDEMO?.visitReadOnly===true);
   await h.page.evaluate(()=>{localStorage.setItem('lt41.visit.probe','changed');localStorage.removeItem('lt41.visit.probe');const f=document.querySelector('#view');f.contentWindow.localStorage.setItem('lt41.visit.probe','changed');});
   assert.equal(await h.page.evaluate(()=>localStorage.getItem('lt41.visit.probe')),null,'방문 중 내 기기 저장 읽기 차단');
   await h.page.locator('#lt-visitor-caption .lt-visit-exit').click();
   await h.page.waitForFunction(()=>location.hash==='#explore'&&!window.LT41?.visitReadOnly);
   assert.equal(await h.page.evaluate(()=>localStorage.getItem('lt41.visit.probe')),'keep','방문 뒤 저장값 그대로');
   await h.page.goto(h.base+'/v41/#share/'+VISIT_ID+'/book',{waitUntil:'domcontentloaded'});
   await h.page.locator('#lt-visitor-caption .lt-visit-exit').waitFor();
   assert.equal(await h.page.locator('#lt-visitor-caption .lt-visit-exit').getAttribute('href'),'#explore','직접 연 공유 주소는 둘러보기로');
  }finally{await closeAll(()=>h.ctx.close(),()=>new Promise(r=>h.server.close(r)));}
 }}finally{await closeAll(()=>browser.close());}
});

test('#2015 스위치 꺼짐(기본): 기본 문패 표시 — 테두리·전환 요소 0개, 요청 유지', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    // 'visit-mood-bold' 만 켠 것도 꺼짐이다 — 또렷한 테두리 안은 'visit-mood' 와 함께일 때만 뜻이 있다.
    for (const [width, height, tryNames] of [[1440, 900, ''], [390, 844, 'visit-mood-bold']]) {
      const h = await boot(browser, width, height, { signedIn: true });
      const key = width + (tryNames ? ' ' + tryNames : '');
      try {
        const run = await visitByCard2015(h, { motion: 'no-preference', tryNames });
        const state = await h.page.evaluate((nodes) => {
          const caption = document.getElementById('lt-visitor-caption');
          return { mood: document.querySelectorAll(nodes).length, door: window.__ltDoor, bodyClass: document.body.className, tint: document.body.dataset.ltVisitTint ?? null,
            captionClass: caption.className, caption: caption.innerHTML };
        }, MOOD_NODES_2015);
        assert.equal(state.mood, 0, key + ' 테두리·전환 요소는 하나도 없다');
        assert.deepEqual(state.door, [], key + ' 움직임을 허용해도 문 전환이 없다');
        assert.doesNotMatch(state.bodyClass, /lt-visit-mood/, key + ' body 에 시제품 표시가 없다');
        assert.match(state.tint, /^[1-4]$/, key + ' 문패 표지 색 번호');
        assert.match(state.captionClass, /lt-visit-plate/, key + ' 기본 문패');
        assert.match(state.caption, /lt-plate-name.*다른 공개 트리/);assert.match(state.caption,/구경 중/);assert.match(state.caption,/lt-visit-exit/);
        assert.deepEqual(run.requests, visitRequests2015(width), key + ' 방문에 들어갈 때 나가는 요청이 그대로다');
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

test('#2015 스위치 켜짐(?try=visit-mood): 가장자리 테두리와 문패 띠, 움직임 줄이기면 전환 없음, 스위치는 읽기만, 나가기는 들어오기 전 화면으로', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, motion, tryNames] of [[1440, 900, 'no-preference', 'visit-mood'], [390, 844, 'reduce', 'visit-mood'], [1440, 900, 'reduce', 'visit-mood,visit-mood-bold']]) {
      const h = await boot(browser, width, height, { signedIn: true });
      const key = width + ' ' + motion + ' ' + tryNames;
      const stored = JSON.stringify(tryNames.split(','));
      try {
        const run = await visitByCard2015(h, { motion, tryNames });
        assert.equal(run.before.search, '', key + ' 읽은 뒤 주소에서 try 인자를 뺀다');
        assert.equal(run.before.tryRaw, stored, key + ' 켠 이름을 이 브라우저에 기억한다');
        await h.page.waitForFunction(() => document.body.classList.contains('lt-visit-mood') && document.querySelector('#lt-visitor-caption .lt-visit-exit'), null, { timeout: 15000 });
        const state = await h.page.evaluate(() => {
          const edge = document.getElementById('lt-visit-edge'), plate = document.querySelector('#lt-visitor-caption .lt-plate-words');
          const exit = document.querySelector('#lt-visitor-caption .lt-visit-exit').getBoundingClientRect();
          return { door: window.__ltDoor, edgePointer: getComputedStyle(edge).pointerEvents, edgeOpacity: getComputedStyle(edge).opacity,
            tint: document.body.dataset.ltVisitTint, bold: document.body.classList.contains('lt-visit-mood-bold'), plate: plate.innerText.replace(/\s+/g, ' '), exit: [exit.width, exit.height],
            exitHref: document.querySelector('#lt-visitor-caption .lt-visit-exit').getAttribute('href'), theme: localStorage.getItem('lt41.theme'), tryRaw: localStorage.getItem('lt41.try') };
        });
        assert.deepEqual(state.door, motion === 'reduce' ? [] : ['lt-visit-door', 'stage'], key + ' 문 전환은 한 번, 움직임 줄이기에서는 없다');
        assert.equal(state.edgePointer, 'none', key + ' 테두리는 누름을 통과시킨다');
        assert.equal(state.edgeOpacity, '1', key + ' 방문 중 테두리가 보인다');
        assert.match(state.tint, /^[1-4]$/, key + ' 표지 색 번호');
        assert.equal(state.bold, tryNames.includes('visit-mood-bold'), key + ' 또렷한 테두리 안은 따로 켤 때만(기본은 지금 안)');
        assert.match(state.plate, /구경 중/, key + ' 문패 이름(11-27 결정 1)');
        assert.match(state.plate, /다른 공개 트리/, key + ' 트리 이름');
        assert.match(state.plate, /순간 2개/, key + ' 순간 수');
        assert.ok(state.exit[0] >= 44 && state.exit[1] >= 44, key + ' 나가기 누름 44px');
        assert.equal(state.exitHref, '#explore', key + ' 나가기는 들어오기 전 화면');
        assert.equal(state.theme, null, key + ' 방문 중 기기 저장 읽기 0');
        assert.equal(state.tryRaw, null, key + ' 방문 중에는 스위치 값도 읽히지 않는다(들어오기 전에 읽어 둔 값만 쓴다)');
        assert.deepEqual(run.requests, visitRequests2015(width), key + ' 켜도 방문에 들어갈 때 나가는 요청이 늘지 않는다');
        await h.page.click('#lt-visitor-caption .lt-visit-exit');
        await h.page.waitForFunction(() => location.hash.startsWith('#explore') && !document.body.classList.contains('lt-visit-mood') && window.LT41?.visitReadOnly !== true, null, { timeout: 15000 });
        assert.equal(await h.page.evaluate(() => localStorage.getItem('lt41.try')), stored, key + ' 방문을 다녀와도 스위치 값이 그대로다(읽기만 한다)');
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

// #1443(#1943 13번·29번): 방문 화면의 트리 카드에 그림이 보이고, 주인 줄이 있어도 감상 띠가 화면 위를 덜 차지한다.
// 넓은 화면은 한 줄(제목 · 주인 · 댓글·반응), 좁은 화면은 두 줄(제목 + 댓글·반응 / 주인). 부품·글·누름 크기(44px)는 그대로다.
test('#1443 방문 화면: 트리 카드에 그림이 보이고, 주인 줄이 있어도 감상 띠는 넓은 화면 한 줄·좁은 화면 두 줄', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  const video = (id, title, parentId, videoId) => ({ ...moment(id, title, parentId), note: '', url: 'https://www.youtube.com/watch?v=' + videoId, mediaMetadata: { title, source: 'youtube' } });
  const tree = { ...visitTree, moments: [video('m1', '첫 영상', null, 'dQw4w9WgXcQ'), video('m2', '둘째 영상', 'm1', 'aaaaaaaaaa2'), moment('m3', '글만 남긴 순간', 'm2')], edges: [] };
  try {
    for (const [width, height, theme, ownerTrees] of [[1440, 900, 'night', 1], [390, 844, 'garden', 1], [390, 844, 'night', 3]]) {
      const h = await boot(browser, width, height, { tree, theme, owner: { handle: 'test_garden' }, ownerTrees });
      const key = width + ' ' + theme + ' 공개 트리 ' + ownerTrees + '개';
      try {
        await h.page.goto(h.base + '/v41/#visit/' + VISIT_ID + '/tree', { waitUntil: 'domcontentloaded' });
        await h.page.locator('#lt-visitor-caption .visitor-owner-follow').waitFor({ state: 'visible', timeout: 25000 });
        const frame = h.page.frameLocator('#view');
        await frame.locator('.ts-card[data-kind="moment"]').nth(2).waitFor({ timeout: 25000 });
        await h.page.waitForFunction(() => [...document.querySelector('#view').contentDocument.querySelectorAll('.ts-thumb img')].filter(img => img.naturalWidth > 0).length >= 2, null, { timeout: 25000 });
        const cards = await h.page.evaluate(() => [...document.querySelector('#view').contentDocument.querySelectorAll('.ts-card[data-kind="moment"]')].map(el => ({
          id: el.dataset.id, thumb: !!el.querySelector('.ts-thumb img'), note: el.classList.contains('is-note'), icon: !!el.querySelector('.ts-kind')
        })));
        assert.deepEqual(cards.filter(card => card.thumb).map(card => card.id).sort(), ['m1', 'm2'], key + ' 영상 순간 카드에 그림이 보인다');
        assert.ok(cards.find(card => card.id === 'm3')?.note && cards.find(card => card.id === 'm3')?.icon, key + ' 글만 남긴 순간은 글 카드 그대로다');
        const band = await h.page.evaluate(() => {
          const caption = document.getElementById('lt-visitor-caption');
          const box = (selector) => { const el = caption.querySelector(selector); if (!el || !el.checkVisibility()) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; };
          return { height: caption.getBoundingClientRect().height, width: caption.getBoundingClientRect().width, bottom: caption.getBoundingClientRect().bottom, text: caption.innerText, title: box(':scope > span'), owner: box('.visitor-owner'), summary: caption.querySelector('.visitor-owner-summary')?.textContent || '', summaryBox: box('.visitor-owner-summary'),
            follow: box('.visitor-owner-follow'), social: box('#lt-visitor-social'), note: box('.visitor-owner-note'), link: box('.visitor-owner-link'), overflow: caption.scrollWidth - caption.clientWidth };
        });
        assert.equal(band.summary, '@test_garden · 공개 트리 ' + ownerTrees + '개', key + ' 주인 줄 글은 그대로다');
        assert.ok(band.follow.height >= 44 && band.social.height >= 44, key + ' 팔로우·댓글·반응 누름 44px');
        assert.ok(band.title.bottom <= band.social.bottom + 1 && band.title.top >= band.social.top - 1 && band.title.right <= band.social.left, key + ' 제목과 댓글·반응이 같은 줄에 겹치지 않고 놓인다');
        assert.ok(band.overflow <= 1, key + ' 띠가 가로로 넘치지 않는다');
        if (width >= 1000) {
          assert.ok(band.height <= 56, key + ' 넓은 화면의 감상 띠는 한 줄 높이다: ' + band.height);
          assert.ok(Math.abs(band.owner.top - band.social.top) <= 1 && band.title.right <= band.owner.left && band.owner.right <= band.social.left, key + ' 제목 · 주인 · 댓글·반응이 한 줄에 차례로 놓인다');
          assert.ok(band.note, key + " 넓은 화면에는 '공개 트리가 한 개뿐' 풀이가 그대로 보인다");
        } else {
          assert.ok(band.owner.top >= band.social.bottom - 1, key + ' 주인 줄은 제목 줄 아래에 놓인다');
          if (ownerTrees === 1) {
            // #1843: '공개 트리가 한 개뿐' 풀이 글은 휴대폰 폭에서도 보인다 — 주인 줄 아래 한 줄로 내려가고, 띠는 그 한 줄만큼만 높아진다.
            assert.ok(band.note && band.note.height > 0 && band.note.height <= 18, key + " 휴대폰 폭에서도 '공개 트리가 한 개뿐' 풀이가 한 줄로 보인다");
            assert.match(band.text, /공개 트리가 한 개뿐/, key + ' 풀이 글이 띠의 보이는 글에 들어 있다');
            assert.ok(band.note.top >= Math.max(band.summaryBox.bottom, band.follow.bottom) - 1 && band.note.right <= band.width && band.note.bottom <= band.bottom + 1, key + ' 풀이 글은 주인 글·팔로우 아래, 띠 안에 놓인다');
            assert.ok(band.height <= 100 + band.note.height + 1, key + ' 좁은 화면의 감상 띠는 두 줄에 풀이 한 줄만 더한 높이다: ' + band.height);
          } else {
            assert.ok(band.height <= 100, key + ' 좁은 화면의 감상 띠는 두 줄 높이다: ' + band.height);
            assert.ok(band.link && band.link.height >= 44 && band.link.right <= band.width, key + " '이 사람의 다른 트리'가 주인 줄에 44px 로 보인다");
          }
        }
        // 팔로우 안내 글이 생기면(같은 span 부품) 제목·주인 줄을 덮지 않고 맨 아래 한 줄을 쓴다. 글은 시험이 직접 넣는다.
        const notice = await h.page.evaluate(() => {
          const caption = document.getElementById('lt-visitor-caption'), node = caption.querySelector('.visitor-follow-notice');
          node.textContent = '팔로우했어요. 둘러보기의 팔로우에서 볼 수 있어요.';
          const rect = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
          return { notice: rect(node), title: rect(caption.querySelector(':scope > span')), owner: rect(caption.querySelector('.visitor-owner')), social: rect(caption.querySelector('#lt-visitor-social')), band: rect(caption) };
        });
        assert.ok(notice.notice.bottom > notice.notice.top, key + ' 팔로우 안내 글이 보인다');
        assert.ok(notice.notice.top >= Math.max(notice.title.bottom, notice.owner.bottom, notice.social.bottom) - 1, key + ' 팔로우 안내 글은 제목·주인 줄·댓글·반응 아래에 놓인다');
        assert.ok(notice.notice.bottom <= notice.band.bottom + 1 && notice.notice.right <= notice.band.right + 1, key + ' 팔로우 안내 글이 띠 안에 있다');
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

// #1443: 공유·방문 주소로 바로 들어온 손님의 첫 그림. 방문 머리줄에는 '순간 추가'가 없으므로 첫 그림부터 머리줄 '확인 중'을 걸어
// 그 단추가 보였다 사라지지 않게 하고(8px 넘는 이동 없음 — 기준은 첫 머리줄 시험 #1026 과 같다), 계정 확인이 끝나면 '확인 중'을 풀어
// 로그아웃 손님에게 로그인 단추를 보인다. '확인 중'만 걸고 풀지 않으면 로그인 단추가 끝내 보이지 않는다.
test('#1443 공유·방문 주소 첫 그림: 머리줄 이동 8px 이하, 확인이 끝나면 로그아웃 손님에게 로그인 단추가 3초 안에 보인다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  const cases = [];
  for (const [width, height, theme] of [[1440, 900, 'garden'], [390, 844, 'night']]) {
    for (const hash of ['#share/' + VISIT_ID + '/home', '#share/' + VISIT_ID + '/book', '#visit/' + VISIT_ID + '/book', '#share/none1443zzzzzzzzzzzzzzz/book']) cases.push({ width, height, theme, hash, signedIn: false });
  }
  // 로그인한 방문자: 로그인 흔적이 없는 처음과, 흔적이 있어 '순간 추가' 칸을 미리 잡던 경우(?account=1) 둘 다.
  cases.push({ width: 1440, height: 900, theme: 'night', hash: '#share/' + VISIT_ID + '/book', signedIn: true });
  cases.push({ width: 1440, height: 900, theme: 'night', hash: '#share/' + VISIT_ID + '/home', signedIn: true, query: '?account=1' });
  try {
    for (const { width, height, theme, hash, signedIn, query = '' } of cases) {
      const h = await boot(browser, width, height, { theme, signedIn });
      const key = query + hash + ' ' + width + ' ' + theme + (signedIn ? ' 로그인' : ' 로그아웃');
      try {
        await h.ctx.addInitScript(() => {
          window.__headerFrames = [];
          const names = ['.brand', '.main-nav', '.tree-frame', '.tree-slot', '#tree-views', '#community-menu', '.header-actions', '#theme-toggle', '.account-slot', '#account-entry', '#account-avatar', '#record-menu', '#write-menu', '#mobile-more'];
          const shown = (selector) => {
            const el = document.querySelector(selector);
            if (!el || el.hidden) return false;
            const style = getComputedStyle(el), box = el.getBoundingClientRect();
            return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05 && box.width > 0 && box.height > 0;
          };
          const snap = () => {
            if (!document.querySelector('.app-header')) return;
            const rects = Object.fromEntries(names.map((selector) => { const box = document.querySelector(selector)?.getBoundingClientRect(); return [selector, box && box.width > 0 && box.height > 0 ? [box.x, box.y, box.width, box.height] : null]; }));
            window.__headerFrames.push({ t: performance.now(), rects, login: shown('#account-entry'), avatar: shown('#account-avatar'), write: shown('#write-menu'), more: shown('#mobile-more') });
          };
          const timer = setInterval(snap, 50);
          window.__stopHeaderFrames = () => { clearInterval(timer); snap(); };
        });
        await h.page.goto(h.base + '/v41/' + query + hash, { waitUntil: 'domcontentloaded' });
        await h.page.waitForTimeout(3000);
        const result = await h.page.evaluate(() => {
          window.__stopHeaderFrames();
          return { fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, frames: window.__headerFrames, phase: document.documentElement.dataset.ltAuthPhase, hash: location.hash };
        });
        assert.ok(result.fcp > 0, key + ' 최초 콘텐츠 그림 확인');
        assert.match(result.hash, /^#visit\//, key + ' 방문 화면 주소로 열린다');
        const frames = result.frames.filter(frame => frame.t >= result.fcp), last = frames.at(-1), moves = {};
        assert.ok(last, key + ' 첫 그림 뒤 머리줄을 쟀다');
        for (const frame of frames) for (const [name, rect] of Object.entries(frame.rects)) {
          const end = last.rects[name];
          if (!rect || !end) continue;
          moves[name] = Math.max(moves[name] || 0, Math.max(...rect.map((value, index) => Math.abs(value - end[index]))));
        }
        assert.deepEqual(Object.entries(moves).filter(([, value]) => value > 8), [], key + ' 첫 그림 이후 8px 초과 이동 없음');
        assert.equal(frames.some(frame => frame.write), false, key + " 방문 머리줄에 없는 '순간 추가'가 잠깐도 보이지 않는다");
        assert.equal(result.phase, 'ready', key + " 계정 확인이 끝나면 머리줄 '확인 중'이 풀린다");
        if (width >= 1000) {
          // 넓은 머리줄에는 계정 자리가 있다 — 로그아웃 손님은 로그인 단추, 로그인한 방문자는 계정 동그라미.
          const first = frames.find(frame => (signedIn ? frame.avatar : frame.login));
          assert.ok(first && first.t <= 3000, key + (signedIn ? ' 계정 동그라미' : ' 로그인 단추') + '가 3초 안에 보인다');
          // 로그아웃 손님의 로그인 단추는 방문 읽기·계정 확인을 기다리지 않고 첫 그림부터 보인다.
          if (!signedIn) assert.equal(frames[0].login, true, key + ' 로그인 단추가 첫 그림부터 보인다');
          assert.equal(signedIn ? last.avatar : last.login, true, key + ' 끝까지 보인다');
          assert.equal(signedIn ? last.login : last.avatar, false, key + ' 다른 쪽 계정 표시는 보이지 않는다');
        } else {
          // 좁은 머리줄은 계정 자리를 ☰ 안에 둔다 — ☰ 가 보이면 된다.
          assert.equal(last.more, true, key + ' ☰ 단추가 보인다');
        }
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

// #2271 2단계: 방문 책 첫 그림 칸은 썸네일이 불러와지든, 실패하든, 응답이 보류되든(자동 불러오기 꺼짐 포함) 같은 높이를 지킨다.
// 대체 카드의 날짜는 칸 안에 있고, 재생 표시와 겹치지 않아야 한다. 자동 불러오기 정책은 바꾸지 않는다.
test('#2271 2단계: 방문 책 첫 그림 칸 — 썸네일 있음·실패·보류에서 카드 높이가 같고 날짜가 재생 표시와 겹치지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const THUMBS = { ok: THUMB, fail: route => route.abort(), pending: () => {} };
  const youtubeTree = { ...visitTree, moments: [{ ...visitTree.moments[0], url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, visitTree.moments[1]] };
  const browser = await chromium.launch({ headless: true });
  const out = {};
  try {
    for (const state of Object.keys(THUMBS)) for (const [width, height] of [[390, 844], [1440, 900]]) {
      const h = await boot(browser, width, height, { thumb: THUMBS[state], tree: youtubeTree });
      try {
        await h.page.goto(`${h.base}/v41/#visit/${VISIT_ID}/book`, { waitUntil: 'domcontentloaded' });
        await h.page.locator('#lt-visitor-caption .lt-plate-name').waitFor({ timeout: 25000 });
        const frame = await (await h.page.waitForSelector('#view')).contentFrame();
        await frame.locator('.clipping .yt-play').first().waitFor({ state: 'attached', timeout: 25000 });
        await h.page.waitForTimeout(700);
        out[`${state}-${width}`] = await frame.evaluate(() => {
          const box = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
          const hits = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;
          const play = document.querySelector('.clipping .yt-play');
          const clip = play.closest('.clipping');
          const date = play.querySelector('.lt-fallback-date');
          const card = play.querySelector('.lt-fallback-card');
          const marks = [...clip.querySelectorAll('*')]
            // 배경 배지(칸 전체를 덮는 어두운 자리)는 글자 뒤에서 받쳐주는 레이어라 '겹치는 표시'가 아니다. 재생 표시(▶ 원)는 배지 안에 있어 이 가림을 받지 않는다.
            .filter(el => !(el.classList && el.classList.contains('lt-video-thumb-fallback')))
            .filter(el => !(date && (el === date || el.contains(date) || date.contains(el))) && !(card && card.contains(el)))
            .filter(el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
          return {
            clipH: box(clip).h,
            fallback: !!date,
            dateInYt: date ? hits(box(date), box(play)) : null,
            dateHitsMark: date ? marks.some(m => hits(box(date), box(m))) : false,
            hitNames: date ? marks.filter(m => hits(box(date), box(m))).map(m => (m.tagName + "." + String(m.className)).slice(0, 60)) : []
          };
        });
      } finally {
        await h.ctx.close();
        await new Promise(ok => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
  console.log('#2271-2 ' + JSON.stringify(out));
  for (const w of [390, 1440]) {
    const hs = ['ok', 'fail', 'pending'].map(s => out[`${s}-${w}`].clipH);
    assert.ok(Math.max(...hs) - Math.min(...hs) <= 2, `${w}px 첫 카드 높이 차가 2px 넘는다: ${hs.join('/')}`);
    assert.equal(out[`ok-${w}`].fallback, false, `${w}px 썸네일 있음 상태에 대체 카드가 떴다`);
    assert.equal(out[`pending-${w}`].fallback, false, `${w}px 응답 보류 상태에 대체 카드가 떴다`);
    assert.equal(out[`fail-${w}`].fallback, true, `${w}px 실패 상태에 대체 카드가 없다`);
    assert.equal(out[`fail-${w}`].dateInYt, true, `${w}px 실패 상태 날짜가 영상 칸 밖에 있다`);
    assert.equal(out[`fail-${w}`].dateHitsMark, false, `${w}px 실패 상태 날짜가 재생 표시와 겹친다`);
  }
});

// #2271 글자 대비: 방문 책 자리표시 카드(썸네일 실패)의 감정·날짜·제목·안내 글자는 밤·정원 모두 4.5:1 이상이어야 한다.
// 재생 표시(▶ 원, 배지 안 span)는 자리표시에서만 안 보여야 하고(크기 0 또는 투명), 썸네일 상태에서는 대체 카드가 없어야 한다.
// 날짜·안내 보정은 밤에서만 색과 어두운 받침으로 이루며(정원은 그대로), 이 검사를 되돌리면 밤 날짜·안내가 기준 아래로 떨어진다.
test('#2271 자리표시 카드 글자 대비와 재생 표시 보임', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const youtubeTree = { ...visitTree, moments: [{ ...visitTree.moments[0], url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, visitTree.moments[1]] };
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [theme, width, height] of [['night', 390, 844], ['night', 1440, 900], ['garden', 390, 844], ['garden', 1440, 900]]) {
      const tag = `${theme}-${width}`;
      // 자리표시 상태(썸네일 실패)
      const hf = await boot(browser, width, height, { theme, thumb: (route) => route.abort(), tree: youtubeTree });
      try {
        await hf.page.goto(`${hf.base}/v41/#visit/${VISIT_ID}/book`, { waitUntil: 'domcontentloaded' });
        await hf.page.locator('#lt-visitor-caption .lt-plate-name').waitFor({ timeout: 25000 });
        const frameF = await (await hf.page.waitForSelector('#view')).contentFrame();
        await frameF.locator('.clipping .yt-play').first().waitFor({ state: 'attached', timeout: 25000 });
        await hf.page.waitForTimeout(700);
        const badgeSpans = await frameF.evaluate(() => [...document.querySelectorAll('.lt-video-thumb-fallback > span')].map((s) => {
          const cs = getComputedStyle(s); const r = s.getBoundingClientRect();
          let op = 1; for (let n = s; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity || 1);
          return { text: s.textContent.trim(), display: cs.display, visibility: cs.visibility, opacity: op, w: r.width, h: r.height };
        }));
        assert.ok(badgeSpans.length > 0, `${tag}: 자리표시 상태에서 배지 재생 표시가 있어야 잴 수 있다`);
        for (const s of badgeSpans) {
          const hidden = s.display === 'none' || s.visibility === 'hidden' || s.opacity === 0 || (s.w === 0 && s.h === 0);
          assert.ok(hidden, `${tag}: 자리표시에서 재생 표시(▶ 원)가 보인다 ${JSON.stringify(s)}`);
        }
        // 선택자를 넘겨야 헬퍼가 iframe 여백(padding-top)을 위치에 더한다 — 없으면 위쪽 글자 행이 카드 밖 여백으로 찍힌다.
        const rows = (await scanText(hf.page, { selectors: ['.lt-fallback-emotion', '.lt-fallback-date', '.lt-fallback-title', '.lt-fallback-notice'] })).filter((r) => /lt-fallback-(emotion|date|title|notice)/.test(r.sel) && !r.covered);
        const byKind = {};
        for (const r of rows) {
          const kind = /emotion/.test(r.sel) ? '감정' : /date/.test(r.sel) ? '날짜' : /title/.test(r.sel) ? '제목' : '안내';
          if (!byKind[kind] || r.ratio < byKind[kind]) byKind[kind] = r.ratio;
        }
        for (const kind of ['감정', '날짜', '제목', '안내']) {
          assert.ok(byKind[kind] != null, `${tag}: 자리표시 카드에 ${kind} 글자가 없다`);
          assert.ok(byKind[kind] >= 4.5, `${tag}: 자리표시 ${kind} 글자 대비 ${byKind[kind]} < 4.5`);
        }
        console.log(`#2271-contrast ${tag} ` + JSON.stringify(byKind));
      } finally {
        await hf.ctx.close();
        await new Promise((ok) => hf.server.close(ok));
      }
      // 썸네일 상태(성공): 대체 카드가 없어야 한다
      const ht = await boot(browser, width, height, { theme, thumb: THUMB, tree: youtubeTree });
      try {
        await ht.page.goto(`${ht.base}/v41/#visit/${VISIT_ID}/book`, { waitUntil: 'domcontentloaded' });
        await ht.page.locator('#lt-visitor-caption .lt-plate-name').waitFor({ timeout: 25000 });
        const frameT = await (await ht.page.waitForSelector('#view')).contentFrame();
        await frameT.locator('.clipping .yt-play').first().waitFor({ state: 'attached', timeout: 25000 });
        await ht.page.waitForTimeout(700);
        const hasFallback = await frameT.evaluate(() => !!document.querySelector('.clipping .yt-play .lt-fallback-card'));
        assert.equal(hasFallback, false, `${tag}: 썸네일 있음 상태에 대체 카드가 떴다`);
      } finally {
        await ht.ctx.close();
        await new Promise((ok) => ht.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

// #2347: 안내 줄 공감·댓글 칩과 보드 상세 반응 줄.
const SHARE2347 = 'visit2347aaaaaaaaaaaaaa';
const TIME2347 = '2026-11-28T00:00:00.000Z';
const momentRow2347 = (id, title, parentId = null) => ({
  id, title, date: '2026-11-20', emotion: '설렘', note: title + ' 메모', parentId,
  relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'rose',
  keywords: [], privacy: 'public', createdAt: TIME2347, links: []
});
const visitTree2347 = {
  id: 't2347', title: '시험 공개 트리', subject: '시험', coverMomentId: 'm1', coverDesign: '', inbox: false, openView: 'book',
  createdAt: TIME2347, updatedAt: TIME2347,
  moments: [momentRow2347('m1', '첫 순간'), momentRow2347('m2', '둘째 순간', 'm1'), momentRow2347('m3', '셋째 순간', 'm2')],
  edges: [
    { id: 'e2', kind: 'parent', from: 'm1', to: 'm2', reason: '' },
    { id: 'e3', kind: 'parent', from: 'm2', to: 'm3', reason: '' }
  ]
};

async function boot2347(browser, width, height, { theme = 'night', signedIn = true } = {}) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const calls = [];
  let hearted = false;
  let hearts = 5;
  const treeComments2347 = [];
  const momentComments2347 = [];
  const pubComment2347 = (id, body) => ({ id, parentId: '', deleted: false, body, createdAt: TIME2347, updatedAt: TIME2347, edited: false, mine: true, canDelete: true, canEdit: true, isOwner: false, authorLabel: '나' });
  await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    const method = route.request().method();
    if (u.origin !== base) return route.abort();
    const json = (obj, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    const stats2347 = () => ({ hearts, favorites: 4, comments: treeComments2347.length, reactions: { heart: hearts, like: 0 }, hearted, favored: false, mine: hearted ? ['heart'] : [] });
    if (!u.pathname.startsWith('/api/')) return route.continue();
    calls.push({ method, path: u.pathname });
    if (u.pathname === '/api/public/visits/' + SHARE2347) {
      return json({ ok: true, visit: { shareId: SHARE2347, view: 'book', entryMomentId: 'm1', momentCount: 3, prefs: {}, owner: { handle: 'owner2347', treeCount: 1 } }, tree: visitTree2347, shelf: [{ shareId: SHARE2347, title: visitTree2347.title, openView: 'book', momentCount: 3 }], stats: stats2347() });
    }
    if (u.pathname === '/api/public/shares/' + SHARE2347) {
      return json({ ok: true, share: { id: SHARE2347, view: 'book', entryMomentId: 'm1' }, tree: visitTree2347, stats: stats2347() });
    }
    if (u.pathname === '/api/community/me/public-trees') {
      return json({ ok: true, trees: [{ treeId: 't2347', shareId: SHARE2347 }] });
    }
    if (u.pathname === '/api/community/shares' && method === 'GET') {
      return json({ ok: true, items: [{ shareId: SHARE2347, title: visitTree2347.title, subject: '시험', createdAt: TIME2347, view: 'book', cover: { momentId: 'm1', title: '첫 순간', type: 'memo' }, stats: stats2347(), owner: { handle: 'owner2347', treeCount: 1 } }], totalVisible: 1, nextCursor: '' });
    }
    if (u.pathname === '/api/community/shares/' + SHARE2347 + '/stats' && method === 'GET') return json({ ok: true, stats: stats2347() });
    if (new RegExp('^/api/community/shares/' + SHARE2347 + '/reaction$').test(u.pathname)) {
      if (!signedIn) return json({ ok: false, error: { code: 'login_required', message: '로그인해 주세요.' } }, 401);
      hearted = !hearted;
      hearts += hearted ? 1 : -1;
      return json({ ok: true, stats: stats2347() });
    }
    if (new RegExp('^/api/community/shares/' + SHARE2347 + '/moments/[^/]+/reaction$').test(u.pathname)) {
      if (!signedIn) return json({ ok: false, error: { code: 'login_required', message: '로그인해 주세요.' } }, 401);
      return json({ ok: true, hearts: 4, comments: 1, hearted: true });
    }
    if (new RegExp('^/api/community/shares/' + SHARE2347 + '/moments/[^/]+$').test(u.pathname) && method === 'GET') {
      return json({ ok: true, hearts: 4, comments: momentComments2347.length, hearted: false });
    }
    if (new RegExp('^/api/community/shares/' + SHARE2347 + '/moments/[^/]+/comments$').test(u.pathname)) {
      if (method === 'GET') return json({ ok: true, comments: momentComments2347 });
      let posted = {};
      try { posted = route.request().postDataJSON() || {}; } catch { posted = {}; }
      const comment = pubComment2347('mc2347-' + (momentComments2347.length + 1), String(posted.body || '순간 댓글'));
      momentComments2347.push(comment);
      return json({ ok: true, comment }, 201);
    }
    if (u.pathname === '/api/community/shares/' + SHARE2347 + '/comments') {
      if (method === 'GET') return json({ ok: true, comments: treeComments2347 });
      let posted = {};
      try { posted = route.request().postDataJSON() || {}; } catch { posted = {}; }
      const comment = pubComment2347('tc2347-' + (treeComments2347.length + 1), String(posted.body || '트리 댓글'));
      treeComments2347.push(comment);
      return json({ ok: true, comment }, 201);
    }
    if (u.pathname === '/api/account') {
      return signedIn ? json({ ok: true, subject: 'fixture2347' }) : json({ ok: false }, 401);
    }
    if (u.pathname.startsWith('/api/workspace')) {
      return signedIn ? json({ revision: 1, state: { version: 1, trees: [visitTree2347], prefs: { displayName: '시험 방문자' } }, subject: 'fixture2347', writeSubjectBound: true, savedAt: TIME2347 }) : json({ ok: false }, 401);
    }
    if (u.pathname.includes('/stage') || u.pathname.includes('/same-moment')) return json({ ok: true, stage: null });
    return json({ ok: true, items: [], shares: [] });
  });
  const page = await ctx.newPage();
  return { server, ctx, page, base, calls, state: () => ({ hearted, hearts, treeCommentCount: treeComments2347.length, momentCommentCount: momentComments2347.length }) };
}

async function openVisit2347(page, base, view = 'book') {
  await page.goto(`${base}/v41/#visit/${SHARE2347}/${view}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.LT41?.visitReadOnly === true && !!document.querySelector('#lt-visitor-heart') && !!document.querySelector('#lt-visitor-social'), null, { timeout: 25000 });
  if (view === 'board') {
    await page.waitForFunction(() => [...document.querySelectorAll('#view, #view-next')].some(frame => {
      try { return /track58-pinboard/.test(frame.contentWindow.location.pathname); } catch { return false; }
    }), null, { timeout: 20000 });
  }
  await visitWindowReady(page);
}


test('#2347 안내 줄 공감·댓글 칩 — 첫 화면에 보이고 공감은 바로 켜고 끈다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const theme of ['night', 'garden']) {
        const h = await boot2347(browser, width, height, { theme, signedIn: true });
        const label = `${width}×${height} ${theme}`;
        try {
          await openVisit2347(h.page, h.base, 'book');
          // 안내 줄 높이: 넓으면 50px 이하, 좁으면 지금(94px) 이하.
          const captionH = await h.page.evaluate(() => {
            const c = document.querySelector('#lt-visitor-caption');
            const r = c.getBoundingClientRect();
            return { h: Math.round(r.height), hidden: c.hidden };
          });
          assert.ok(captionH.h <= (width <= 600 ? 103 : 50), `${label} 안내 줄 높이 ${captionH.h}`);
          // 칩 두 개가 첫 화면 안에 있고 누름 영역 44px 이상.
          const chips = await h.page.evaluate(() => {
            const heart = document.querySelector('#lt-visitor-heart');
            const social = document.querySelector('#lt-visitor-social');
            const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent || '').trim(), aria: el.getAttribute('aria-label') || '', pressed: el.getAttribute('aria-pressed') }; };
            return { heart: heart ? box(heart) : null, social: social ? box(social) : null, ih: window.innerHeight, iw: window.innerWidth };
          });
          assert.ok(chips.heart && chips.social, `${label} 칩이 있다 ${JSON.stringify(chips)}`);
          assert.ok(chips.heart.h >= 44 && chips.heart.w >= 28, `${label} 공감 칩 누름 영역 ${JSON.stringify(chips.heart)}`);
          assert.ok(chips.social.h >= 44 && chips.social.w >= 44, `${label} 댓글 칩 누름 영역 ${JSON.stringify(chips.social)}`);
          assert.ok(chips.heart.y >= 0 && chips.heart.y + chips.heart.h <= chips.ih, `${label} 공감 칩 첫 화면`);
          assert.ok(chips.social.y >= 0 && chips.social.y + chips.social.h <= chips.ih, `${label} 댓글 칩 첫 화면`);
          assert.match(chips.heart.aria, /공감/, `${label} 공감 칩 읽을 이름`);
          assert.match(chips.social.aria, /댓글/, `${label} 댓글 칩 읽을 이름`);
          // 공감 칩: 바로 켜고 끈다(대화상자 열지 않음).
          await h.page.click('#lt-visitor-heart');
          await h.page.waitForFunction(() => document.querySelector('#lt-visitor-heart')?.getAttribute('aria-pressed') === 'true', null, { timeout: 15000 });
          assert.equal(await h.page.evaluate(() => document.querySelector('#community-preview')?.open === true), false, `${label} 공감 칩은 창을 열지 않는다`);
          assert.deepEqual(h.state().hearted, true, `${label} 모의 서버 공감 상태`);
          await h.page.click('#lt-visitor-heart');
          await h.page.waitForFunction(() => document.querySelector('#lt-visitor-heart')?.getAttribute('aria-pressed') === 'false', null, { timeout: 15000 });
          assert.deepEqual(h.state().hearted, false, `${label} 다시 누르면 공감 꺼짐`);
          // 댓글 칩: 지금 창이 열린다.
          await h.page.click('#lt-visitor-social');
          await h.page.waitForSelector('#community-preview[open]', { timeout: 20000 });
          console.log('#2347 chips', label, 'PASSED', JSON.stringify({ captionH, hearts: h.state() }));
        } finally {
          await h.ctx.close();
          await new Promise(ok => h.server.close(ok));
        }
      }
    }
  } finally {
    await browser.close();
  }
});


test('#2347 로그인 안 했으면 공감 칩은 공감되지 않고 로그인 안내를 띄운다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot2347(browser, 390, 844, { theme: 'night', signedIn: false });
    try {
      await openVisit2347(h.page, h.base, 'book');
      await h.page.click('#lt-visitor-heart');
      await h.page.waitForTimeout(1200);
      assert.equal(h.state().hearted, false, '로그인 안 했으면 공감되지 않는다');
      const pressed = await h.page.evaluate(() => document.querySelector('#lt-visitor-heart')?.getAttribute('aria-pressed'));
      assert.equal(pressed, 'false', '공감 칩이 눌린 채로 남지 않는다');
      const bodyText = await h.page.evaluate(() => document.body.innerText || '');
      assert.match(bodyText, /로그인/, '로그인 안내가 보인다');
      console.log('#2347 chips guest PASSED', JSON.stringify({ pressed }));
    } finally {
      await h.ctx.close();
      await new Promise(ok => h.server.close(ok));
    }
  } finally {
    await browser.close();
  }
});


test('#2347 보드 상세 판에 반응 줄이 보이고 그 순간에 대해 동작한다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const theme of ['night', 'garden']) {
        const h = await boot2347(browser, width, height, { theme, signedIn: true });
        const label = `${width}×${height} ${theme}`;
        try {
          await openVisit2347(h.page, h.base, 'board');
          const frame = h.page.frame({ url: /track58-pinboard/ });
          assert.ok(frame, `${label} 보드 화면이 열렸다`);
          await frame.waitForSelector('#detail .lt-detail-reactions, #detail.open', { timeout: 20000 }).catch(() => {});
          await frame.waitForSelector('#detail .lt-detail-reactions', { timeout: 20000 });
          try {
            await frame.waitForFunction(() => {
              const heart = document.querySelector('#detail [data-lt-detail-heart]');
              const comments = document.querySelector('#detail [data-lt-detail-comments]');
              if (!heart || !comments) return false;
              const hr = heart.getBoundingClientRect();
              const cr = comments.getBoundingClientRect();
              return hr.width >= 44 && hr.height >= 44 && cr.width >= 44 && cr.height >= 44;
            }, null, { timeout: 20000 });
          } catch {
            const diagnostic = await frame.evaluate(() => {
              const info = (el) => {
                if (!el) return null;
                const cs = getComputedStyle(el);
                return { minHeight: cs.minHeight, height: cs.height, minWidth: cs.minWidth, rectH: Math.round(el.getBoundingClientRect().height) };
              };
              const sheets = [...document.styleSheets].map((sheet) => {
                try { return { href: sheet.href, rules: sheet.cssRules.length }; } catch { return { href: sheet.href, rules: 'denied' }; }
              });
              return {
                heart: info(document.querySelector('#detail [data-lt-detail-heart]')),
                comments: info(document.querySelector('#detail [data-lt-detail-comments]')),
                sheets
              };
            }).catch(() => null);
            assert.fail(`${label} 상세 반응 칩 누름 영역이 안정되지 않았다 ${JSON.stringify(diagnostic)}`);
          }
          const line = await frame.evaluate(() => {
            const row = document.querySelector('#detail .lt-detail-reactions');
            const heart = document.querySelector('#detail [data-lt-detail-heart]');
            const comments = document.querySelector('#detail [data-lt-detail-comments]');
            const box = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent || '').trim() }; };
            const actions = document.querySelector('#detailActions');
            const ar = actions?.getBoundingClientRect();
            return { row: row ? box(row) : null, heart: heart ? box(heart) : null, comments: comments ? box(comments) : null, actionsBottom: ar ? Math.round(ar.bottom) : null, detailOpen: document.querySelector('#detail')?.classList.contains('open') };
          });
          assert.ok(line.row && line.heart && line.comments, `${label} 상세 반응 줄 ${JSON.stringify(line)}`);
          assert.ok(line.heart.w >= 44 && line.heart.h >= 44, `${label} 상세 공감 누름 영역 ${JSON.stringify(line.heart)}`);
          assert.ok(line.comments.w >= 44 && line.comments.h >= 44, `${label} 상세 댓글 누름 영역 ${JSON.stringify(line.comments)}`);
          assert.ok(line.actionsBottom === null || line.row.y >= line.actionsBottom - 4, `${label} 반응 줄은 단추 줄 아래`);
          // 대비: 반응 줄 글자색과 배경.
          const rows = (await scanText(frame.page())).filter(row => row.text && /공감|댓글|♡|💬/.test(row.text));
          console.log('#2347 board detail', label, 'PASSED', JSON.stringify({ line, contrastRows: rows.length }));
        } finally {
          await h.ctx.close();
          await new Promise(ok => h.server.close(ok));
        }
      }
    }
  } finally {
    await browser.close();
  }
});


// 방문 댓글은 트리 번호가 아니라 공유 번호로 가야 하고, 쓴 뒤 칩 수가 바로 오른다(트리 안내 줄·순간 상세 줄 둘 다).
test('#2347 방문 댓글은 공유 번호로 가고 쓴 뒤 칩 수가 바로 오른다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    // 트리 댓글: 안내 줄 댓글 칩에서 미리보기를 열고 남긴다.
    const h = await boot2347(browser, 390, 844, { theme: 'night', signedIn: true });
    try {
      await openVisit2347(h.page, h.base, 'book');
      const chipText = () => h.page.evaluate(() => document.querySelector('#lt-visitor-social')?.textContent.trim() || '');
      assert.equal(await chipText(), '💬 댓글', '처음에는 댓글 수가 없다');
      await h.page.click('#lt-visitor-social');
      await h.page.waitForSelector('#community-preview[open]', { timeout: 20000 });
      await h.page.fill('.community-preview-comments .community-comment-form textarea', '방문 댓글 하나');
      await h.page.click('.community-preview-comments .community-comment-form button[type="submit"]');
      await h.page.waitForFunction(() => (document.querySelector('.community-preview-comments')?.innerText || '').includes('방문 댓글 하나'), null, { timeout: 20000 });
      assert.equal(h.state().treeCommentCount, 1, '모의 서버에 트리 댓글이 쌓였다');
      assert.ok(h.calls.some(c => c.method === 'POST' && c.path === '/api/community/shares/' + SHARE2347 + '/comments'), `공유 번호로 보낸다 ${JSON.stringify(h.calls)}`);
      assert.ok(!h.calls.some(c => c.method === 'POST' && c.path.includes('/shares/t2347/')), `트리 번호로는 보내지 않는다 ${JSON.stringify(h.calls)}`);
      assert.equal(await chipText(), '💬 댓글 1', '쓴 뒤 안내 줄 칩 수가 바로 오른다');
      console.log('#2347 visit tree comment', 'PASSED', JSON.stringify({ chip: await chipText(), state: h.state() }));
    } finally {
      await h.ctx.close();
      await new Promise(ok => h.server.close(ok));
    }
    // 순간 댓글: 보드 상세 반응 줄 댓글 칩에서 미리보기를 열고 그 순간에 남긴다.
    const h2 = await boot2347(browser, 390, 844, { theme: 'night', signedIn: true });
    try {
      await openVisit2347(h2.page, h2.base, 'board');
      const frame = h2.page.frame({ url: /track58-pinboard/ });
      assert.ok(frame, '보드 화면이 열렸다');
      await frame.waitForSelector('#detail [data-lt-detail-comments]', { timeout: 20000 });
      assert.equal(await frame.evaluate(() => document.querySelector('#detail [data-lt-detail-comments]')?.textContent.trim()), '💬 댓글', '처음에는 순간 댓글 수가 없다');
      await frame.click('#detail [data-lt-detail-comments]');
      await h2.page.waitForSelector('#community-preview[open]', { timeout: 20000 });
      await h2.page.waitForSelector('.community-moment-comments-toggle', { timeout: 20000 });
      // #2614: 순간 목록은 트리 전체이고 누른 순간(m1)은 자동으로 열려 있다 — 그 행으로 좁혀 쓴다.
      const m1RowSel = '#community-preview .community-moment[data-moment-id="m1"]';
      await h2.page.waitForFunction(sel => document.querySelector(sel + ' .community-moment-comments-toggle')?.getAttribute('aria-expanded') === 'true', m1RowSel, { timeout: 20000 });
      await h2.page.fill(m1RowSel + ' .community-moment-comments form textarea', '순간에 남긴 댓글');
      await h2.page.click(m1RowSel + ' .community-moment-comments form button[type="submit"]');
      await h2.page.waitForFunction(sel => (document.querySelector(sel + ' .community-moment-comments')?.innerText || '').includes('순간에 남긴 댓글'), m1RowSel, { timeout: 20000 });
      assert.ok(h2.calls.some(c => c.method === 'POST' && c.path === '/api/community/shares/' + SHARE2347 + '/moments/m1/comments'), `공유 번호로 보낸다 ${JSON.stringify(h2.calls)}`);
      await frame.waitForFunction(() => document.querySelector('#detail [data-lt-detail-comments]')?.textContent.trim() === '💬 댓글 1', null, { timeout: 20000 });
      assert.equal(h2.state().momentCommentCount, 1, '모의 서버에 순간 댓글이 쌓였다');
      console.log('#2347 visit moment comment', 'PASSED', JSON.stringify({ state: h2.state() }));
    } finally {
      await h2.ctx.close();
      await new Promise(ok => h2.server.close(ok));
    }
  } finally {
    await browser.close();
  }
});

// 댓글·반응 창은 밤 테마에서 다른 창과 같은 어두운 색이고, 정원에서는 종이색을 유지한다(수치로 잰다).
test('#261210 댓글·반응 창 배경은 밤에 어둡고 정원에 밝다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const lumOf = (rgb) => {
    const m = String(rgb).match(/[\d.]+/g) || [];
    const [r, g, b] = m.slice(0, 3).map(Number);
    const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [theme, dark] of [['night', true], ['garden', false]]) {
      const h = await boot2347(browser, 390, 844, { theme, signedIn: true });
      try {
        await openVisit2347(h.page, h.base, 'book');
        await h.page.click('#lt-visitor-social');
        await h.page.waitForSelector('#community-preview[open]', { timeout: 20000 });
        await h.page.waitForTimeout(600);
        const measured = await h.page.evaluate(() => {
          const preview = document.getElementById('community-preview');
          const cs = getComputedStyle(preview);
          const title = preview.querySelector('h3, .community-preview-kicker');
          const tcs = title ? getComputedStyle(title) : cs;
          return { bg: cs.backgroundColor, fg: tcs.color };
        });
        const bgLum = lumOf(measured.bg);
        const fgLum = lumOf(measured.fg);
        const contrast = (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
        if (dark) assert.ok(bgLum < 0.25, `밤 댓글·반응 창 배경이 어둡다 (휘도 ${bgLum.toFixed(3)}, ${measured.bg})`);
        else assert.ok(bgLum > 0.7, `정원 댓글·반응 창 배경이 종이색 밝기다 (휘도 ${bgLum.toFixed(3)}, ${measured.bg})`);
        assert.ok(contrast >= 4.5, `댓글·반응 창 글자 대비 4.5 이상 (${theme}, ${contrast.toFixed(2)})`);
        console.log('#261210 preview theme', theme, 'PASSED', JSON.stringify({ ...measured, bgLum: Number(bgLum.toFixed(3)), contrast: Number(contrast.toFixed(2)) }));
      } finally {
        await h.ctx.close();
        await new Promise(ok => h.server.close(ok));
      }
    }
  } finally {
    await browser.close();
  }
});

// 내 트리 보드 상세의 댓글 칩도 그 순간의 댓글·답글 창을 연다(주인이 받은 댓글에 답하는 길).
test('#2347 내 트리 보드 상세 댓글 칩으로 순간 댓글·답글 창이 열린다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot2347(browser, 390, 844, { theme: 'night', signedIn: true });
    try {
      await h.page.goto(`${h.base}/v41/#my/board`, { waitUntil: 'load' });
      await h.page.waitForFunction(() => window.LT41?.source === 'server', null, { timeout: 30000 });
      const frame = h.page.frame({ url: /track58-pinboard/ });
      assert.ok(frame, '내 보드 화면이 열렸다');
      await frame.waitForSelector('#cardLayer .card', { timeout: 20000 });
      await frame.click('#cardLayer .card');
      await frame.waitForSelector('#detail [data-lt-detail-comments]', { timeout: 20000 });
      await visitWindowReady(h.page);
      // 카드 클릭 뒤 주소의 moment가 늦게 반영되며 hashchange가 오면 열린 댓글 창이 닫힌다 — 반영을 기다린 뒤에 누른다.
      await h.page.waitForFunction(() => location.hash.includes('moment='), null, { timeout: 10000 }).catch(() => {});
      await h.page.waitForTimeout(500);
      await frame.click('#detail [data-lt-detail-comments]');
      await h.page.waitForSelector('#community-preview[open]', { timeout: 20000 });
      await h.page.waitForSelector('.community-moment-comments-toggle', { timeout: 20000 });
      // 주인 문맥에서는 순간 댓글 폼이 처음부터 펼쳐져 있다(방문 문맥은 토글로 연다).
      await h.page.waitForSelector('.community-moment-comments form textarea', { timeout: 20000 });
      await h.page.fill('.community-moment-comments form textarea', '내 순간에 남긴 답글');
      await h.page.click('.community-moment-comments form button[type="submit"]');
      await h.page.waitForFunction(() => (document.querySelector('.community-moment-comments')?.innerText || '').includes('내 순간에 남긴 답글'), null, { timeout: 20000 });
      assert.ok(h.calls.some(c => c.method === 'POST' && c.path === '/api/community/shares/' + SHARE2347 + '/moments/m1/comments'), `공유 번호로 보낸다 ${JSON.stringify(h.calls)}`);
      assert.equal(h.state().momentCommentCount, 1, '모의 서버에 순간 댓글이 쌓였다');
      console.log('#2347 own moment comment', 'PASSED', JSON.stringify({ state: h.state() }));
    } finally {
      await h.ctx.close();
      await new Promise(ok => h.server.close(ok));
    }
  } finally {
    await browser.close();
  }
});
