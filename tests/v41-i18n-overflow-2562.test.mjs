// #2562 후속: ?lang=en 보드·서재 도구 줄 단추·고르기 칸의 영어 글자 넘침 검사.
// 각 칸마다 ① 글자 사각형과 테두리 사이 좌우 여백 10px 이상 ② scrollWidth가 clientWidth를
// 테두리·글리프 앞나비 차이(최대 4px) 넘게 넘지 않음 ③ 한 줄 유지 ④ 390에서 고르기 칸과
// 옆 ▶·… 단추 겹침 없음을 본다. 한국어 화면은 검사하지 않는다(영어 규칙은 html[lang=en] 한정).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_I18N_OVERFLOW_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 영어 넘침 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 영어 넘침 시험을 건너뜀'; }
if (skip && REQUIRE) throw new Error(skip);

// 프레임 안에서 도구 줄 단추를 재는 함수. 글자 사각형은 첫 텍스트 노드의 Range로 잡는다.
const MEASURE_FN = function measureButtons(selectors) {
  const rows = [];
  for (const sel of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      let textRect = null, rectCount = 0;
      // font-size:0으로 감춘 원래 문구 대신 ::before의 짧은 이름을 보이는 단추는 원래 텍스트 Range를 재지 않는다.
      const replacedByBefore = parseFloat(cs.fontSize) === 0 && getComputedStyle(el, '::before').content !== 'none';
      if (!replacedByBefore) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          if (!node.nodeValue.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const rects = range.getClientRects();
          if (rects.length) { textRect = rects[0]; rectCount = rects.length; }
          break;
        }
      }
      const bl = parseFloat(cs.borderLeftWidth) || 0;
      const br = parseFloat(cs.borderRightWidth) || 0;
      rows.push({
        name: (el.id ? '#' + el.id : el.className.split(' ')[0]) + ' "' + (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30) + '"',
        sw: el.scrollWidth, cw: el.clientWidth,
        gapL: textRect ? Math.round(textRect.left - r.left - bl) : null,
        gapR: textRect ? Math.round(r.right - br - textRect.right) : null,
        lines: rectCount,
        left: Math.round(r.left), right: Math.round(r.right),
      });
    }
  }
  return rows;
};

const BOARD_SELS = [
  '#boardBgBtn',
  '.boardModeSwitch .modeSwitchBtn',
  '.boardModeSwitch>#boardResetOrderBtn',
  '#fitBtn', '#fullscreenBtn', '#cinemaBtn', '#minusBtn', '#plusBtn',
];
const SHELF_SELS = [
  '.shelf-view-inline>button',
  '.shelf-filter-inline>button',
  '.shelf-controls .shelf-filter-inline>button',
  '#shelfNewTree',
];

function checkRows(rows, label, failures) {
  for (const row of rows) {
    if (row.gapL === null) continue; // 글자 없이 그림만 있는 칸(390 영화관 ▶ 등)은 여백 기준에서 제외
    if (row.gapL < 10 || row.gapR < 10) failures.push(`${label} ${row.name}: 좌우 여백 ${row.gapL}/${row.gapR}px (10px 미만)`);
    if (row.sw > row.cw + 4) failures.push(`${label} ${row.name}: scrollWidth ${row.sw} > clientWidth ${row.cw} (테두리·앞나비 4px 허용 초과)`);
    if (row.lines > 1) failures.push(`${label} ${row.name}: ${row.lines}줄로 꺾임`);
  }
}

test('#2562 영어 보드·서재 도구 줄 글자 넘침 없음 (390·1440)', { skip }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  try {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
      const page = await ctx.newPage();
      // 보드
      await page.goto(`${origin}/v41/?lang=en#board`, { waitUntil: 'load', timeout: 60000 });
      let boardFrame = null;
      for (let i = 0; i < 80 && !boardFrame; i++) {
        boardFrame = page.frames().find((f) => /track58-pinboard/.test(f.url()));
        if (!boardFrame) await page.waitForTimeout(250);
      }
      assert.ok(boardFrame, '보드 프레임을 찾지 못했다');
      await boardFrame.waitForFunction(() => !!document.querySelector('.boardModeSwitch .modeSwitchBtn'), null, { timeout: 30000 });
      await page.waitForTimeout(1200);
      checkRows(await boardFrame.evaluate(MEASURE_FN, BOARD_SELS), `보드 ${width}`, failures);
      // 머리줄 탭(Library 포함)은 셸 문서에서 잰다. 고른 탭도 안쪽 여백 10px 이상.
      checkRows(await page.evaluate(MEASURE_FN, ['.tree-views>button[data-view]']), `머리줄 탭(보드) ${width}`, failures);
      // 도구 줄 요약·모바일 이름표는 영어로 나온다.
      const metaText = await boardFrame.evaluate(() => document.querySelector('.lt-toolbar-meta')?.textContent || '');
      assert.match(metaText, /^\d+ moments?( · last .+)?$/, `${width} 도구 줄 요약 영어: ${metaText}`);
      const pickerCaption = await boardFrame.evaluate(() => {
        if (typeof window.LTMobileMoments !== 'function') return null;
        window.LTMobileMoments({ moments: [{ id: 'x', title: 'X' }], selected: 'x', onSelect: () => {}, onOpen: () => {}, openLabel: 'Open' });
        return document.querySelector('.lt-moment-picker span')?.textContent || null;
      });
      assert.equal(pickerCaption, 'Selected moment', `${width} 모바일 이름표 영어`);
      // 390: ⋯ 메뉴 안으로 접힌 단추(배경)도 연다
      if (width === 390) {
        const more = boardFrame.locator('.lt-toolbar-more').first();
        if (await more.isVisible().catch(() => false)) {
          await more.click().catch(() => {});
          await page.waitForTimeout(900);
          checkRows(await boardFrame.evaluate(MEASURE_FN, BOARD_SELS), `보드 ${width} 메뉴`, failures);
          await more.click().catch(() => {});
          await page.waitForTimeout(500);
        }
        // 고르기 칸과 옆 단추(▶·…) 겹침 없음
        const rects = await boardFrame.evaluate(() => {
          const q = (s) => {
            const el = document.querySelector(s);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return r.width ? { left: r.left, right: r.right } : null;
          };
          return { sw: q('.boardModeSwitch'), cinema: q('#cinemaBtn'), more: q('.lt-toolbar-more') };
        });
        const inTools = (r) => r && r.left >= 0;
        if (inTools(rects.sw) && inTools(rects.cinema) && rects.sw.right > rects.cinema.left + 1) {
          failures.push(`보드 ${width}: 배치 고르기가 ▶ 단추와 겹침 (switch right ${Math.round(rects.sw.right)} > cinema left ${Math.round(rects.cinema.left)})`);
        }
        if (inTools(rects.sw) && inTools(rects.more) && rects.sw.right > rects.more.left + 1) {
          failures.push(`보드 ${width}: 배치 고르기가 … 단추와 겹침`);
        }
      }
      // 서재 (같은 페이지에서 해시만 바꿔 연다)
      await page.goto(`${origin}/v41/?lang=en#shelf`, { waitUntil: 'load', timeout: 60000 });
      let shelfFrame = null;
      for (let i = 0; i < 80 && !shelfFrame; i++) {
        shelfFrame = page.frames().find((f) => /track32-bookshelf/.test(f.url()));
        if (!shelfFrame) await page.waitForTimeout(250);
      }
      assert.ok(shelfFrame, '서재 프레임을 찾지 못했다');
      await shelfFrame.waitForFunction(() => !!document.querySelector('.shelf-view-inline>button'), null, { timeout: 30000 });
      await page.waitForTimeout(1200);
      checkRows(await shelfFrame.evaluate(MEASURE_FN, SHELF_SELS), `서재 ${width}`, failures);
      // 서재에서 고른 탭은 Library다. 그 여백도 10px 이상이어야 한다.
      checkRows(await page.evaluate(MEASURE_FN, ['.tree-views>button[data-view]']), `머리줄 탭(서재) ${width}`, failures);
      if (width === 390) {
        const more = shelfFrame.locator('.lt-toolbar-more').first();
        if (await more.isVisible().catch(() => false)) {
          await more.click().catch(() => {});
          await page.waitForTimeout(900);
          checkRows(await shelfFrame.evaluate(MEASURE_FN, SHELF_SELS), `서재 ${width} 메뉴`, failures);
        }
      }
      // 트리: 도구 줄·아래 상태 줄·접힌 알약이 영어로 나오고 넘치지 않는다.
      await page.goto(`${origin}/v41/?lang=en#tree`, { waitUntil: 'load', timeout: 60000 });
      let treeFrame = null;
      for (let i = 0; i < 80 && !treeFrame; i++) {
        treeFrame = page.frames().find((f) => /track61-tree/.test(f.url()));
        if (!treeFrame) await page.waitForTimeout(250);
      }
      assert.ok(treeFrame, '트리 프레임을 찾지 못했다');
      await treeFrame.waitForFunction(() => !!document.querySelector('#goRoot'), null, { timeout: 30000 });
      await page.waitForTimeout(1200);
      checkRows(await treeFrame.evaluate(MEASURE_FN, ['#goRoot']), `트리 도구 줄 ${width}`, failures);
      assert.equal(await treeFrame.locator('#goRoot').textContent(), 'To the root', `${width} 뿌리로 단추 영어`);
      assert.equal(await treeFrame.locator('#fullscreenBtn').getAttribute('aria-label'), 'Fullscreen', `${width} 전체 화면 이름 영어`);
      const noteText = await treeFrame.evaluate(() => document.getElementById('note')?.textContent || '');
      assert.match(noteText, /^\d+\/\d+ moments?( · \d+ folded moments?)?$/, `${width} 상태 줄 영어: ${noteText}`);
      assert.doesNotMatch(noteText, /[\uAC00-\uD7A3]/, `${width} 상태 줄에 한국어 없음: ${noteText}`);
      const pills = await treeFrame.evaluate(() => [...document.querySelectorAll('.ts-chip')].map((el) => ({ text: el.textContent, aria: el.getAttribute('aria-label') })));
      for (const pill of pills) {
        assert.match(pill.text, /^(\+\d+|Collapse)$/, `${width} 접힌 알약 영어: ${pill.text}`);
        assert.doesNotMatch(pill.aria || '', /[\uAC00-\uD7A3]/, `${width} 접힌 알약 이름 영어: ${pill.aria}`);
      }
      // 둘러보기: 트리 탭·정렬·지역 고르기·빈 안내가 영어로 나오고 넘치지 않는다.
      const exploreMoment = { id: 'First moment', videoId: 'a1111111111', shareId: 'public-tree-1441', treeTitle: 'Wind Garden', ownerName: '공개 사용자', owner: { handle: 'wind_garden' }, title: 'First moment', date: '2026-11-03', parentId: null, keywords: [], url: 'https://www.youtube.com/shorts/a1111111111', thumbnail: 'https://i.ytimg.com/vi/a1111111111/hqdefault.jpg' };
      const exploreTrees = [
        { shareId: 'public-tree-1441', title: 'Wind Garden', isPublic: true, momentCount: 1, owner: { handle: 'wind_garden' }, cover: { title: 'First moment', emotion: '', url: 'https://www.youtube.com/watch?v=a1111111111' }, stats: { comments: 0, hearts: 0, favorites: 0, weeklyFavorites: 0 }, saveCount: 1, aiTester: false, createdAt: '2026-11-03', emotions: [] },
        { shareId: 'public-tree-1442', title: 'Paper Boat', isPublic: true, momentCount: 3, owner: { handle: 'paper_boat' }, cover: { title: 'Third moment', emotion: '', url: 'https://www.youtube.com/watch?v=b2222222222' }, stats: { comments: 0, hearts: 0, favorites: 0, weeklyFavorites: 0 }, saveCount: 0, aiTester: false, createdAt: '2026-11-01', emotions: [] }
      ];
      const exploreReply = (route, data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
      await ctx.route(/\/api\/community\/shares/, (route) => exploreReply(route, { items: exploreTrees, totalVisible: exploreTrees.length, groups: [] }));
      await ctx.route(/\/api\/public\/moments/, (route) => exploreReply(route, { items: [exploreMoment], total: 1, groups: [] }));
      await ctx.route(/\/api\/public\/shares\//, (route) => exploreReply(route, { tree: { title: 'Wind Garden', moments: [exploreMoment] } }));
      await ctx.route(/\/api\/community\/me\/viewer-hides/, (route) => exploreReply(route, { ok: true, items: [] }));
      await ctx.route(/youtube-nocookie\.com|youtube\.com\/embed/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>mock video</body></html>' }));
      await ctx.route(/i\.ytimg\.com/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#526177"/></svg>' }));
      await page.goto(`${origin}/v41/?lang=en#explore`, { waitUntil: 'load', timeout: 60000 });
      await page.locator('#community-panel[open]').waitFor({ state: 'visible', timeout: 30000 });
      await page.locator('.community-card').first().waitFor({ state: 'visible', timeout: 30000 });
      await page.waitForTimeout(800);
      checkRows(await page.evaluate(MEASURE_FN, ['#community-tab-trees', '#community-tab-moments', '#community-sort', '.community-region-trigger']), `둘러보기(트리 탭) ${width}`, failures);
      const headingText = await page.locator('#community-title').innerText();
      assert.doesNotMatch(headingText, /[가-힣]/, `${width} 둘러보기 머리줄 영어: ${headingText}`);
      assert.match(headingText, /Slow down and enjoy/, `${width} 둘러보기 머리줄 영어: ${headingText}`);
      const noteText2 = await page.locator('#community-note-text').textContent();
      assert.equal(noteText2.trim(), 'Public trees with at least 2 moments', `${width} 둘러보기 안내 줄 영어: ${noteText2}`);
      const placeholder = await page.locator('#community-query').evaluate((el) => el.placeholder);
      assert.ok(placeholder.length > 0, `${width} 검색칸 안내 글 있음`);
      assert.doesNotMatch(placeholder, /[가-힣]/, `${width} 검색칸 안내 글 영어: ${placeholder}`);
      const feedback = await page.locator('#community-feedback').textContent();
      assert.match(feedback, /^Found 2 public trees\./, `${width} 둘러보기 찾음 줄 영어: ${feedback}`);
      assert.doesNotMatch(feedback, /[가-힣]/, `${width} 둘러보기 찾음 줄에 한국어 없음: ${feedback}`);
      const badges = await page.locator('.community-cover-badge').allTextContents();
      assert.ok(badges.some((b) => b.includes('1 moment')), `${width} 카드 이름표 단수: ${badges.join(' | ')}`);
      assert.ok(badges.some((b) => b.includes('3 moments')), `${width} 카드 이름표 복수: ${badges.join(' | ')}`);
      const countLabels = (kind) => page.locator(`.community-card-count[data-count-kind="${kind}"]`).evaluateAll(els => els.map(el => el.getAttribute('aria-label') || ''));
      const saves = await countLabels('save');
      assert.ok(saves.some((s) => s.includes('1 save')), `${width} 카드 담기 수 단수: ${saves.join(' | ')}`);
      const hearts = await countLabels('heart');
      assert.ok(hearts.every((s) => /hearts/i.test(s)), `${width} 공감 이름표는 복수 Hearts: ${hearts.join(' | ')}`);
      assert.ok(hearts.every((s) => !/\b1 heart\b/.test(s)), `${width} 공감 이름표에 단수형 Heart만 남지 않음: ${hearts.join(' | ')}`);
      if (width > 780) {
        assert.equal((await page.locator('#community-tab-trees').textContent()).trim(), 'Trees', `${width} 트리 탭 영어`);
        assert.equal((await page.locator('#community-tab-moments').textContent()).trim(), 'Moments', `${width} 순간 탭 영어`);
      } else {
        const mobileTab = await page.locator('.community-mobile-tabs-button').textContent();
        assert.match(mobileTab, /Trees/, `${width} 모바일 탭 단추 영어: ${mobileTab}`);
      }
      const sortOptions = await page.locator('#community-sort option').allTextContents();
      assert.deepEqual(sortOptions.map((s) => s.trim()), ['Newest', 'Most saved'], `${width} 정렬 고르기 영어: ${sortOptions.join(', ')}`);
      const regionTrigger = await page.locator('.community-region-trigger').textContent();
      assert.doesNotMatch(regionTrigger, /[가-힣]/, `${width} 지역 고르기 영어: ${regionTrigger}`);
      // 순간 탭: 범위 단추·끝 단추·방향·도구 줄이 영어로 나온다.
      if (width <= 780) {
        await page.locator('.community-mobile-tabs-button').click();
        await page.locator('.community-mobile-tabs-menu .community-sort-option[data-tab="moments"]').click();
      } else {
        await page.locator('#community-tab-moments').click();
      }
      await page.waitForFunction(() => !!document.querySelector('.moments-stage')?.dataset.ltMomentsId, null, { timeout: 20000 });
      await page.waitForTimeout(600);
      const scopeText = await page.locator('.moments-scope-trigger').textContent();
      assert.doesNotMatch(scopeText, /[가-힣]/, `${width} 범위 단추 영어: ${scopeText}`);
      assert.match(scopeText, /All moments/, `${width} 범위 단추 영어: ${scopeText}`);
      const topRowLabels = await page.locator('.community-top-row button').evaluateAll((nodes) => nodes.filter((n) => {
        const r = n.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden';
      }).map((n) => ({
        text: n.innerText || n.textContent || '',
        before: getComputedStyle(n, '::before').content.replace(/^["']|["']$/g, ''),
        aria: n.getAttribute('aria-label') || '', title: n.getAttribute('title') || ''
      })));
      for (const label of topRowLabels) {
        assert.doesNotMatch([label.text, label.before, label.aria, label.title].join(' '), /[가-힣]/, `${width} 위쪽 줄 단추·생성 글자·읽기 이름에 한국어 없음: ${JSON.stringify(label)}`);
      }
      if (width === 390) {
        const scopeCompact = topRowLabels.find((label) => label.aria.includes('Viewing:'));
        assert.ok(scopeCompact, '390 범위 단추 읽기 이름이 현재 범위를 알림');
        assert.equal(scopeCompact.before, 'Scope', '390 범위 단추의 생성 글자 영어');
        assert.equal(scopeCompact.title, scopeCompact.aria, '390 범위 단추 title도 현재 범위를 알림');
      }
      const railLabels = await page.locator('.moments-rail button').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label') || ''));
      for (const label of railLabels) assert.doesNotMatch(label, /[가-힣]/, `${width} 순간 도구 줄 영어: ${label}`);
      const endToggle = await page.locator('.moments-end-toggle').textContent().catch(() => '');
      assert.doesNotMatch(endToggle, /[가-힣]/, `${width} 끝 단추 영어: ${endToggle}`);
      checkRows(await page.evaluate(MEASURE_FN, ['.moments-scope-trigger', '.moments-end-toggle', '.moments-orientation-option']), `둘러보기(순간 탭) ${width}`, failures);
      const previewHeads = await page.locator('.moments-preview-heading').allTextContents().catch(() => []);
      for (const head of previewHeads) assert.doesNotMatch(head, /[가-힣]/, `${width} 옆칸 머리말 영어: ${head}`);
      if (width === 1440) {
        const sideHeading = page.locator('.moments-preview-previous .moments-preview-heading');
        const sideTitle = await sideHeading.locator('h2').textContent().catch(() => '');
        assert.equal(sideTitle.trim(), 'Trees containing this scene', `${width} 왼쪽 칸 머리말 영어: ${sideTitle}`);
        const sideLayout = await sideHeading.evaluate((heading) => {
          const title = heading.querySelector('h2');
          const note = heading.querySelector('.moments-preview-note');
          const range = document.createRange();
          range.selectNodeContents(note);
          const hr = heading.getBoundingClientRect(), tr = title.getBoundingClientRect(), nr = note.getBoundingClientRect();
          return {
            titleBottom: tr.bottom, noteTop: nr.top,
            headingLeft: hr.left, headingRight: hr.right, noteLeft: nr.left, noteRight: nr.right,
            noteLines: range.getClientRects().length,
            below: getComputedStyle(heading).flexDirection === 'column'
          };
        });
        assert.equal(sideLayout.below, true, `${width} 왼쪽 칸 설명은 머리말 아래 별도 줄`);
        assert.ok(sideLayout.noteTop >= sideLayout.titleBottom, `${width} 왼쪽 칸 머리말과 설명이 겹치지 않음: ${JSON.stringify(sideLayout)}`);
        assert.ok(sideLayout.noteLeft >= sideLayout.headingLeft && sideLayout.noteRight <= sideLayout.headingRight, `${width} 왼쪽 칸 설명이 좁은 옆칸에 갇히지 않음: ${JSON.stringify(sideLayout)}`);
        assert.ok(sideLayout.noteLines >= 1 && sideLayout.noteLines <= 2, `${width} 왼쪽 칸 설명은 한 줄 또는 두 줄: ${sideLayout.noteLines}`);
      }
      // 빈 안내: 목록이 비면 빈 안내 줄이 영어로 나온다.
      await ctx.route(/\/api\/community\/shares/, (route) => exploreReply(route, { items: [], totalVisible: 0, groups: [] }));
      await page.reload({ waitUntil: 'load', timeout: 60000 });
      await page.locator('#community-panel[open]').waitFor({ state: 'visible', timeout: 30000 });
      if (width <= 780) {
        await page.locator('.community-mobile-tabs-button').click();
        await page.locator('.community-mobile-tabs-menu .community-sort-option[data-tab="trees"]').click();
      } else {
        await page.locator('#community-tab-trees').click();
      }
      await page.waitForFunction(() => (document.querySelector('#community-feedback')?.textContent || '').startsWith('No public trees yet'), null, { timeout: 20000 });
      const emptyText = await page.locator('#community-feedback').textContent();
      assert.equal(emptyText.trim(), 'No public trees yet. Trees you make public will appear here.', `${width} 빈 안내 영어: ${emptyText}`);
      await ctx.close();
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  assert.deepEqual(failures, [], '영어 글자 넘침:\n' + failures.join('\n'));
});

// 영상 카드 공용(media-preview.js) 화면 글은 영어 화면에서 영어로 나와야 한다: 재생 단추·상태 안내에 한글 없음 + 단추 넘침 없음.
test('#2592 계열 영어 영상 카드: 재생 단추·상태 안내가 영어로 나오고 넘치지 않는다 (390·1440, 보드·책)', { skip }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const HANGUL = /[가-힣]/;
  const collect = (frame) => frame.evaluate(() => {
    const pick = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.getBoundingClientRect().width > 0).map((el) => ({
      text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim(),
      aria: el.getAttribute('aria-label') || ''
    }));
    return {
      play: pick('[data-lt-play], .media-play-btn'),
      load: pick('[data-lt-load]'),
      expand: pick('[data-lt-expand], [data-yt-expand]'),
      status: pick('.lt-media-status'),
      originLinks: pick('.lt-media a')
    };
  });
  try {
    const { openShellState } = await import('./helpers/shell-states.mjs');
    for (const width of [390, 1440]) {
      const height = width === 390 ? 844 : 900;
      // 손님 데모 보드는 공용 영상 카드(LTMedia)를 쓰지 않으므로 시험 회원 workspace로 연다.
      const boardSession = await openShellState(browser, origin, { kind: 'member', screen: 'board', width, height, theme: 'night' });
      const ctx = boardSession.ctx;
      const page = boardSession.page;
      try {
        await page.goto(`${origin}/v41/?lang=en&account=1#my/board`, { waitUntil: 'load' });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        let boardFrame = null;
        for (let i = 0; i < 80 && !boardFrame; i++) {
          boardFrame = page.frames().find((f) => /track58-pinboard/.test(f.url()));
          if (!boardFrame) await page.waitForTimeout(250);
        }
        assert.ok(boardFrame, '보드 프레임을 찾지 못했다');
        await boardFrame.waitForFunction(() => !!document.querySelector('.card'), null, { timeout: 30000 });
        await page.waitForTimeout(1000);
        // 첫 카드는 사진 순간일 수 있어, 영상 카드(LTMedia 단추)가 있는 상세가 나올 때까지 차례로 연다.
        let boardMedia = { play: [], load: [], expand: [], status: [], originLinks: [] };
        const cardCount = await boardFrame.locator('.card').count();
        for (let i = 0; i < Math.min(cardCount, 10) && !boardMedia.play.length && !boardMedia.load.length; i++) {
          await boardFrame.locator('.card').nth(i).click().catch(() => {});
          await boardFrame.waitForSelector('#detail.open', { timeout: 8000 }).catch(() => {});
          await page.waitForTimeout(900);
          boardMedia = await collect(boardFrame);
          if (!boardMedia.play.length && !boardMedia.load.length) await boardFrame.locator('#detailClose').click().catch(() => {});
        }
        const boardBtns = [...boardMedia.play, ...boardMedia.load];
        assert.ok(boardBtns.length > 0, `보드 ${width} 영상 카드에 재생/불러오기 단추가 있다: ` + JSON.stringify(boardMedia));
        for (const b of boardMedia.play) {
          assert.match(b.text, /Play/, `보드 ${width} 재생 단추 영어: ${b.text}`);
          assert.ok(b.aria === 'Play now' || b.aria === 'Watch video large', `보드 ${width} 재생 단추 aria 영어: ${b.aria}`);
        }
        for (const group of [boardMedia.play, boardMedia.load, boardMedia.expand, boardMedia.status, boardMedia.originLinks]) {
          for (const item of group) assert.equal(HANGUL.test(item.text + ' ' + item.aria), false, `보드 ${width} 영상 카드에 한글 없음: ${item.text} / ${item.aria}`);
        }
        checkRows(await boardFrame.evaluate(MEASURE_FN, ['[data-lt-play]', '[data-lt-load]', '[data-lt-expand]']), `보드 영상 카드 ${width}`, failures);
      } finally { await ctx.close().catch(() => {}); }
      // 책 영상 카드
      const bookSession = await openShellState(browser, origin, { kind: 'member', screen: 'book', width, height, theme: 'night' });
      const bctx = bookSession.ctx;
      const bpage = bookSession.page;
      try {
        await bpage.goto(`${origin}/v41/?lang=en&account=1#my/book`, { waitUntil: 'load' });
        await bpage.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        let bookFrame = bpage.frames().find((f) => /track59/.test(f.url()));
        for (let i = 0; i < 80 && !bookFrame; i++) {
          bookFrame = bpage.frames().find((f) => /track59/.test(f.url()));
          if (!bookFrame) await bpage.waitForTimeout(250);
        }
        assert.ok(bookFrame, '책 프레임을 찾지 못했다');
        await bookFrame.waitForFunction(() => document.documentElement.lang === 'en' && !!document.querySelector('.media-play-btn, [data-lt-play], [data-lt-load]'), null, { timeout: 30000 });
        await bpage.waitForTimeout(1000);
        const bookMedia = await collect(bookFrame);
        const bookBtns = [...bookMedia.play, ...bookMedia.load];
        assert.ok(bookBtns.length > 0, `책 ${width} 영상 카드에 재생/불러오기 단추가 있다: ` + JSON.stringify(bookMedia));
        for (const group of [bookMedia.play, bookMedia.load, bookMedia.expand, bookMedia.status, bookMedia.originLinks]) {
          for (const item of group) assert.equal(HANGUL.test(item.text + ' ' + item.aria), false, `책 ${width} 영상 카드에 한글 없음: ${item.text} / ${item.aria}`);
        }
        checkRows(await bookFrame.evaluate(MEASURE_FN, ['[data-lt-play]', '[data-lt-load]', '[data-lt-expand]', '.media-play-btn', '[data-yt-expand]']), `책 영상 카드 ${width}`, failures);
      } finally { await bctx.close().catch(() => {}); }
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  assert.deepEqual(failures, [], '영어 영상 카드 넘침:\n' + failures.join('\n'));
});

// 영어 화면에서도 크게 보기 창(빛상자)이 열려야 한다. 빛상자는 esc(mt(...))로 aria를 만들므로,
// html-escape 정본이 늦게 오는 프레임에서도 예외 없이 열려야 한다(#2599 회귀).
test('#2599 영어 크게 보기 창: 보드·책에서 빛상자가 영어로 열린다 (390)', { skip }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const HANGUL = /[가-힣]/;
  const readLightbox = (frame) => frame.evaluate(() => {
    const box = document.querySelector('.lt-lightbox');
    if (!box) return null;
    const close = box.querySelector('.lt-lightbox-close');
    return {
      aria: box.getAttribute('aria-label') || '',
      closeAria: close?.getAttribute('aria-label') || '',
      closeTitle: close?.getAttribute('title') || '',
      iframeTitle: box.querySelector('iframe')?.getAttribute('title') || ''
    };
  });
  try {
    const { openShellState } = await import('./helpers/shell-states.mjs');
    // 보드: 영상 카드 상세를 열고 크게 보기 단추를 누른다.
    const bs = await openShellState(browser, origin, { kind: 'member', screen: 'board', width: 390, height: 844, theme: 'night' });
    try {
      await bs.page.goto(`${origin}/v41/?lang=en&account=1#my/board`, { waitUntil: 'load' });
      await bs.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      let bf = null;
      for (let i = 0; i < 80 && !bf; i++) { bf = bs.page.frames().find((f) => /track58-pinboard/.test(f.url())); if (!bf) await bs.page.waitForTimeout(250); }
      assert.ok(bf, '보드 프레임을 찾지 못했다');
      await bf.waitForFunction(() => !!document.querySelector('.card'), null, { timeout: 30000 });
      const count = await bf.locator('.card').count();
      let opened = false;
      for (let i = 0; i < Math.min(count, 10) && !opened; i++) {
        await bf.locator('.card').nth(i).click().catch(() => {});
        await bf.waitForSelector('#detail.open', { timeout: 8000 }).catch(() => {});
        await bs.page.waitForTimeout(800);
        const hasExpand = await bf.evaluate(() => !!document.querySelector('#detail.open [data-lt-play]'));
        if (!hasExpand) { await bf.locator('#detailClose').click().catch(() => {}); continue; }
        await bf.locator('#detail button', { hasText: 'View large' }).first().click();
        await bf.waitForSelector('.lt-lightbox', { timeout: 8000 });
        opened = true;
      }
      assert.ok(opened, '보드에서 크게 보기 창이 열렸다');
      const bl = await readLightbox(bf);
      assert.ok(bl, '보드 빛상자가 있다');
      // iframe 제목은 순간 제목(사용자 글)이라 한글일 수 있다 — 화면 글인 aria·닫기 안내만 본다.
      for (const v of [bl.aria, bl.closeAria, bl.closeTitle]) assert.equal(HANGUL.test(v), false, `보드 빛상자 글에 한글 없음: ${v}`);
      assert.match(bl.closeAria, /clos/i, `보드 빛상자 닫기 aria 영어: ${bl.closeAria}`);
      await bs.page.keyboard.press('Escape').catch(() => {});
    } finally { await bs.ctx.close().catch(() => {}); }
    // 책: 영상 카드의 크게 보기 단추를 누른다.
    const ks = await openShellState(browser, origin, { kind: 'member', screen: 'book', width: 390, height: 844, theme: 'night' });
    try {
      await ks.page.goto(`${origin}/v41/?lang=en&account=1#my/book`, { waitUntil: 'load' });
      await ks.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      let kf = null;
      for (let i = 0; i < 80 && !kf; i++) { kf = ks.page.frames().find((f) => /track59/.test(f.url())); if (!kf) await ks.page.waitForTimeout(250); }
      assert.ok(kf, '책 프레임을 찾지 못했다');
      await kf.waitForFunction(() => document.documentElement.lang === 'en' && !!document.querySelector('[data-yt-expand]'), null, { timeout: 30000 });
      await kf.locator('[data-yt-expand]').first().click();
      await kf.waitForSelector('.lt-lightbox', { timeout: 8000 });
      const kl = await readLightbox(kf);
      assert.ok(kl, '책 빛상자가 있다');
      for (const v of [kl.aria, kl.closeAria, kl.closeTitle]) assert.equal(HANGUL.test(v), false, `책 빛상자 글에 한글 없음: ${v}`);
      assert.match(kl.closeAria, /clos/i, `책 빛상자 닫기 aria 영어: ${kl.closeAria}`);
    } finally { await ks.ctx.close().catch(() => {}); }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
});

// #2603: 크게 보기 창 영상 칸이 화면 안에 있어야 한다(책·보드·트리 390·1440). 좌우 여백이 같고(8px 이상),
// 닫기 단추는 영상 칸과 겹치지 않는다. 공용 규칙만 쓰는 프레임에서 94vw가 여백 상자보다 넓어 잘리던 회귀를 막는다.
test('#2603 크게 보기 창 영상 칸이 화면 안에 있고 닫기 단추와 겹치지 않는다 (책·보드·트리)', { skip }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const SCREENS = [['book', /track59/], ['board', /track58-pinboard/], ['tree', /track61-tree/]];
  try {
    const { openShellState } = await import('./helpers/shell-states.mjs');
    for (const width of [390, 1440]) {
      for (const [screen, pat] of SCREENS) {
        const s = await openShellState(browser, origin, { kind: 'member', screen, width, height: width === 390 ? 844 : 900, theme: 'night' });
        try {
          await s.page.goto(`${origin}/v41/?account=1#my/${screen}`, { waitUntil: 'load' });
          await s.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 30000 });
          let fr = null;
          for (let i = 0; i < 80 && !fr; i++) { fr = s.page.frames().find((f) => pat.test(f.url())); if (!fr) await s.page.waitForTimeout(250); }
          assert.ok(fr, `${screen} ${width} 프레임을 찾지 못했다`);
          await s.page.waitForTimeout(2000);
          // 프레임이 다시 그려지면 참조가 낡는다 — LTMedia가 보일 때까지 프레임을 새로 찾는다.
          for (let i = 0; i < 40; i++) {
            const f2 = s.page.frames().find((f) => pat.test(f.url()));
            if (f2) fr = f2;
            const ok = await fr.evaluate(() => !!window.LTMedia?.openLightbox).catch(() => false);
            if (ok) break;
            await s.page.waitForTimeout(400);
          }
          const m = await fr.evaluate(async () => {
            window.LTMedia.openLightbox('https://www.youtube.com/watch?v=v0000000001', '시험 영상');
            await new Promise((r) => setTimeout(r, 1000));
            const box = document.querySelector('.lt-lightbox');
            const media = box?.querySelector('.lt-lightbox-media');
            const close = box?.querySelector('.lt-lightbox-close');
            if (!box || !media || !close) return null;
            const mr = media.getBoundingClientRect(), cr = close.getBoundingClientRect();
            const overlap = !(cr.right <= mr.left || cr.left >= mr.right || cr.bottom <= mr.top + 1 || cr.top >= mr.bottom);
            return { vw: document.documentElement.clientWidth, left: mr.left, right: mr.right, leftMargin: mr.left, rightMargin: document.documentElement.clientWidth - mr.right, overlap };
          });
          assert.ok(m, `${screen} ${width} 빛상자 영상 칸을 재지 못했다`);
          assert.ok(m.left >= 0 && m.right <= m.vw, `${screen} ${width} 영상 칸이 화면 안: left ${m.left} right ${m.right} vw ${m.vw}`);
          assert.ok(m.leftMargin >= 8 && m.rightMargin >= 8, `${screen} ${width} 좌우 여백 8px 이상: ${m.leftMargin}/${m.rightMargin}`);
          assert.ok(Math.abs(m.leftMargin - m.rightMargin) <= 2, `${screen} ${width} 좌우 여백이 같다: ${m.leftMargin}/${m.rightMargin}`);
          assert.equal(m.overlap, false, `${screen} ${width} 닫기 단추와 영상 칸이 겹치지 않음`);
        } finally { await s.ctx.close().catch(() => {}); }
      }
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
});

// #2562 후속: 영어 책 화면 도구 줄·넘김 막대·빈 안내와 서재 선반 안내가 영어로 나오고 넘치지 않는다.
// 넘김 화살표(←·→)는 글리프 폭 때문에 scrollWidth가 한국어에서도 칸보다 넓어(#2606 실측 41>34) 여백·줄 수만 본다.
test('#2562 후속 영어 책·서재: 도구 줄·넘김·빈 안내·선반 안내 넘침 없음 (390·1440)', { skip }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const HANGUL = /[가-힣]/;
  const BOOK_TOOLBAR_SELS = ['#book-display-inline>button', '#book-view-toggle>button', '#playAllBtn', '#book-share-direct', '#lensBtn'];
  const findFrame = async (page, pattern) => {
    let frame = null;
    for (let i = 0; i < 80 && !frame; i++) {
      frame = page.frames().find((f) => pattern.test(f.url()));
      if (!frame) await page.waitForTimeout(250);
    }
    return frame;
  };
  try {
    const { openShellState, fixtureTree } = await import('./helpers/shell-states.mjs');
    for (const width of [390, 1440]) {
      const height = width === 390 ? 844 : 900;
      // 책: 도구 줄과 넘김 막대
      const bs = await openShellState(browser, origin, { kind: 'member', screen: 'book', width, height, theme: 'night' });
      try {
        await bs.page.goto(`${origin}/v41/?lang=en&account=1#my/book`, { waitUntil: 'load' });
        await bs.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        let fr = await findFrame(bs.page, /track59/);
        assert.ok(fr, '책 프레임을 찾지 못했다');
        await fr.waitForFunction(() => document.documentElement.lang === 'en' && !!document.querySelector('#singleViewBtn'), null, { timeout: 30000 });
        await bs.page.waitForTimeout(1500);
        fr = (await findFrame(bs.page, /track59/)) || fr;
        checkRows(await fr.evaluate(MEASURE_FN, BOOK_TOOLBAR_SELS), `책 도구 줄 ${width}`, failures);
        if (width === 390) {
          const more = fr.locator('.lt-toolbar-more').first();
          if (await more.isVisible().catch(() => false)) {
            await more.click().catch(() => {});
            await bs.page.waitForTimeout(900);
            fr = (await findFrame(bs.page, /track59/)) || fr;
            checkRows(await fr.evaluate(MEASURE_FN, BOOK_TOOLBAR_SELS), `책 도구 줄 ${width} 메뉴`, failures);
          }
        }
        assert.equal(await fr.locator('#prevBtn').getAttribute('aria-label'), 'Previous', `${width} 이전 쪽 이름 영어`);
        assert.equal(await fr.locator('#nextBtn').getAttribute('aria-label'), 'Next', `${width} 다음 쪽 이름 영어`);
        // 가장자리 넘김 영역은 포인터 보조라 접근성 그림이 이름을 일부러 지운다(view-a11y): 이름 없음 + aria-hidden.
        assert.equal(await fr.locator('#prevEdge').getAttribute('aria-label'), null, `${width} 이전 가장자리 이름 없음(설계)`);
        assert.equal(await fr.locator('#prevEdge').getAttribute('aria-hidden'), 'true', `${width} 이전 가장자리 숨김(설계)`);
        assert.equal(await fr.evaluate(() => document.title), 'LoveTree 4.1 · Book', `${width} 책 문서 제목 영어`);
        const pageLabel = await fr.evaluate(() => document.querySelector('#pageLabel')?.textContent || '');
        assert.match(pageLabel, /^\d+ \/ \d+$/, `${width} 쪽 번호: ${pageLabel}`);
        for (const row of await fr.evaluate(MEASURE_FN, ['#prevBtn', '#nextBtn'])) {
          assert.ok(row.gapL >= 10 && row.gapR >= 10, `책 넘김 단추 ${width} ${row.name}: 좌우 여백 ${row.gapL}/${row.gapR}px`);
          assert.equal(row.lines, 1, `책 넘김 단추 ${width} ${row.name}: 한 줄`);
        }
        const overlaps = await fr.evaluate(() => {
          const rectOf = (sel) => {
            const el = document.querySelector(sel);
            if (!el || el.hidden) return null;
            const r = el.getBoundingClientRect();
            return r.width && r.height ? { sel, left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
          };
          const inPill = (sel) => document.querySelector(sel)?.parentElement?.classList?.contains('nav-pill');
          const items = [rectOf('#prevBtn'), rectOf('#pageLabel'), rectOf('#nextBtn'), inPill('#playAllBtn') ? rectOf('#playAllBtn') : null, rectOf('#branchTab')].filter(Boolean);
          const hits = [];
          for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
            const a = items[i], b = items[j];
            if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) hits.push(a.sel + ' ↔ ' + b.sel);
          }
          return hits;
        });
        assert.deepEqual(overlaps, [], `책 ${width} 넘김 막대 겹침: ${overlaps.join(', ')}`);
        const chrome = await fr.evaluate(() => [...document.querySelectorAll('#book-display-inline>button, #book-view-toggle>button, #playAllBtn, #book-share-direct, #lensBtn, #prevBtn, #nextBtn')]
          .filter((el) => el.getBoundingClientRect().width > 0)
          .map((el) => (el.innerText || el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('data-lt-tip') || ''))
          .join(' | '));
        assert.equal(HANGUL.test(chrome), false, `책 ${width} 도구 줄·넘김에 한글 없음: ${chrome}`);
      } finally { await bs.ctx.close().catch(() => {}); }
      // 책 빈 안내: 순간이 없는 트리
      const es = await openShellState(browser, origin, { kind: 'member', screen: 'book', width, height, theme: 'night', tree: { ...fixtureTree(), moments: [] } });
      try {
        await es.page.goto(`${origin}/v41/?lang=en&account=1#my/book`, { waitUntil: 'load' });
        await es.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        let ef = await findFrame(es.page, /track59/);
        assert.ok(ef, '빈 책 프레임을 찾지 못했다');
        await ef.waitForFunction(() => document.querySelector('.book-empty')?.textContent === 'This tree has no moments yet.', null, { timeout: 30000 });
      } finally { await es.ctx.close().catch(() => {}); }
      // 서재: 선반 안내와 검색 빈 안내
      const sh = await openShellState(browser, origin, { kind: 'member', screen: 'shelf', width, height, theme: 'night' });
      try {
        await sh.page.goto(`${origin}/v41/?lang=en&account=1#my/shelf`, { waitUntil: 'load' });
        await sh.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        let sf = await findFrame(sh.page, /track32-bookshelf/);
        assert.ok(sf, '서재 프레임을 찾지 못했다');
        await sf.waitForFunction(() => !!document.querySelector('.shelf-view-inline>button'), null, { timeout: 30000 });
        await sh.page.waitForTimeout(1500);
        sf = (await findFrame(sh.page, /track32-bookshelf/)) || sf;
        checkRows(await sf.evaluate(MEASURE_FN, SHELF_SELS), `서재 ${width}`, failures);
        if (width === 390) {
          const more = sf.locator('.lt-toolbar-more').first();
          if (await more.isVisible().catch(() => false)) {
            await more.click().catch(() => {});
            await sh.page.waitForTimeout(900);
            sf = (await findFrame(sh.page, /track32-bookshelf/)) || sf;
            checkRows(await sf.evaluate(MEASURE_FN, SHELF_SELS), `서재 ${width} 메뉴`, failures);
          }
        }
        const guide = await sf.evaluate(() => ({
          view: [...document.querySelectorAll('.shelf-view-inline>button')].map((el) => (el.innerText || '').trim()),
          filter: [...document.querySelectorAll('.shelf-filter-inline>button')].map((el) => (el.innerText || '').trim()),
          hero: document.querySelector('[data-i18n="shelf.heroIntro"]')?.textContent || '',
          placeholder: document.querySelector('#searchInput')?.getAttribute('placeholder') || '',
        }));
        assert.ok(guide.view.includes('Shelf') && guide.view.includes('Carousel'), `서재 ${width} 선반 보기 이름 영어: ${guide.view.join(',')}`);
        assert.ok(guide.filter.includes('All') && guide.filter.includes('Public only'), `서재 ${width} 보기 필터 영어: ${guide.filter.join(',')}`);
        assert.ok(guide.hero === 'Pick a book from your trees and open its cover.' || guide.hero === 'Tap a book to open it where you left off.', `서재 ${width} 선반 안내 영어: ${guide.hero}`);
        assert.equal(guide.placeholder, 'Search people or moments', `서재 ${width} 검색 칸 안내 영어`);
        assert.equal(HANGUL.test(JSON.stringify(guide)), false, `서재 ${width} 안내에 한글 없음`);
        await sf.locator('#searchInput').fill('zzzznomatch999');
        await sf.waitForFunction(() => document.querySelector('.empty strong')?.textContent === 'No books found.', null, { timeout: 10000 });
        const emptyGuide = await sf.evaluate(() => document.querySelector('.empty')?.innerText || '');
        assert.match(emptyGuide, /Search by tree name/, `서재 ${width} 검색 빈 안내 영어: ${emptyGuide}`);
      } finally { await sh.ctx.close().catch(() => {}); }
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  assert.deepEqual(failures, [], '영어 책·서재 넘침:\n' + failures.join('\n'));
});

// #2606 후속: 서재 검색 범위 단추와 PC 머리줄 순간 추가 단추는 한국어·영어 모두
// 글자가 한 줄로 들어가고 좌우 안쪽 여백을 지킨다. 390의 머리줄 단추는 원래 숨김이다.
test('#2606 서재 검색 범위·머리줄 순간 추가 글자 잘림 없음 (ko·en, 390·1280·1440)', { skip }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const measurements = [];
  const failures = [];
  try {
    const { openShellState, fixtureTree } = await import('./helpers/shell-states.mjs');
    const tree = fixtureTree();
    tree.moments = tree.moments.map((moment) => ({ ...moment, url: '' }));
    for (const width of [390, 1280, 1440]) {
      for (const lang of ['ko', 'en']) {
        const session = await openShellState(browser, origin, { kind: 'member', screen: 'shelf', width, height: width === 390 ? 844 : 900, theme: 'night', prefs: { theme: 'night' }, tree });
        try {
          await session.page.goto(`${origin}/v41/?lang=${lang}&account=1#my/shelf`, { waitUntil: 'load' });
          await session.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          let frame = null;
          for (let i = 0; i < 80 && !frame; i++) {
            frame = session.page.frames().find((f) => /track32-bookshelf/.test(f.url()));
            if (!frame) await session.page.waitForTimeout(250);
          }
          assert.ok(frame, `${lang} ${width} 서재 프레임을 찾지 못했다`);
          await frame.waitForFunction(() => !!document.querySelector('#shelfMomentLaunch'), null, { timeout: 30000 });
          await session.page.waitForFunction(({ language, desktop }) => {
            const text = document.querySelector('#write-menu')?.textContent || '';
            return document.body.dataset.member === 'in' && (!desktop || (language === 'en' ? text.includes('Add a moment') : text.includes('순간 추가')));
          }, { language: lang, desktop: width >= 1280 }, { timeout: 20000 });
          await session.page.evaluate(() => document.fonts?.ready);
          await session.page.waitForTimeout(300);
          const scope = await frame.evaluate(() => {
            const button = document.querySelector('#shelfMomentLaunch');
            const input = document.querySelector('#searchInput');
            const br = button.getBoundingClientRect(), ir = input.getBoundingClientRect();
            const cs = getComputedStyle(button), range = document.createRange();
            range.selectNodeContents(button.firstChild);
            const tr = range.getBoundingClientRect();
            return {
              text: button.textContent.trim(), sw: button.scrollWidth, cw: button.clientWidth,
              gapL: Math.round(tr.left - br.left - parseFloat(cs.borderLeftWidth)),
              gapR: Math.round(br.right - parseFloat(cs.borderRightWidth) - tr.right),
              lines: range.getClientRects().length,
              inputPaddingRight: parseFloat(getComputedStyle(input).paddingRight),
              launchWidth: br.width, insideInput: br.left >= ir.left && br.right <= ir.right + 1,
            };
          });
          const header = await session.page.evaluate(() => {
            const button = document.querySelector('#write-menu');
            if (!button || !button.getClientRects().length) return { hidden: true };
            const br = button.getBoundingClientRect(), cs = getComputedStyle(button), range = document.createRange();
            range.selectNodeContents(button.firstChild);
            const tr = range.getBoundingClientRect();
            const overlaps = [...document.querySelectorAll('.app-header button,.app-header a')].filter((other) => {
              if (other === button || button.contains(other) || other.contains(button) || !other.getClientRects().length) return false;
              const r = other.getBoundingClientRect();
              return br.left < r.right - 1 && r.left < br.right - 1 && br.top < r.bottom - 1 && r.top < br.bottom - 1;
            }).map((el) => '#' + el.id);
            return {
              hidden: false, text: button.textContent.trim(), sw: button.scrollWidth, cw: button.clientWidth,
              gapL: Math.round(tr.left - br.left - parseFloat(cs.borderLeftWidth)),
              gapR: Math.round(br.right - parseFloat(cs.borderRightWidth) - tr.right),
              lines: range.getClientRects().length, overlaps,
            };
          });
          const label = `${lang} ${width}`;
          measurements.push({ lang, width, scope, header });
          if (scope.sw > scope.cw) failures.push(`${label} 범위 단추 scrollWidth ${scope.sw} > clientWidth ${scope.cw}`);
          if (scope.gapL < 10 || scope.gapR < 10) failures.push(`${label} 범위 단추 좌우 여백 ${scope.gapL}/${scope.gapR}px`);
          if (scope.lines !== 1) failures.push(`${label} 범위 단추 ${scope.lines}줄`);
          if (!scope.insideInput) failures.push(`${label} 범위 단추가 검색 칸 밖으로 나감`);
          if (scope.inputPaddingRight + 1 < scope.launchWidth) failures.push(`${label} 검색 칸 오른쪽 여백 ${scope.inputPaddingRight} < 범위 단추 폭 ${scope.launchWidth}`);
          if (width >= 1280) {
            if (header.hidden) failures.push(`${label} PC 머리줄 순간 추가 단추가 숨겨짐`);
            else {
              if (header.sw > header.cw) failures.push(`${label} 순간 추가 scrollWidth ${header.sw} > clientWidth ${header.cw}`);
              if (header.gapL < 12 || header.gapR < 12) failures.push(`${label} 순간 추가 좌우 여백 ${header.gapL}/${header.gapR}px`);
              if (header.lines !== 1) failures.push(`${label} 순간 추가 ${header.lines}줄`);
              if (header.overlaps.length) failures.push(`${label} 순간 추가와 머리줄 단추 겹침: ${header.overlaps.join(',')}`);
            }
          } else if (!header.hidden) failures.push(`${label} 390 머리줄 순간 추가 단추는 숨겨야 함`);
        } finally { await session.ctx.close().catch(() => {}); }
      }
    }
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
  console.log('I18N_TARGET_MEASURE', JSON.stringify(measurements));
  assert.deepEqual(failures, [], '검색 범위·순간 추가 글자 잘림:\n' + failures.join('\n'));
});
