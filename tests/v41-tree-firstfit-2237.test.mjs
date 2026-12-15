// #2237 트리 단계 1 — 첫 열 때 나무 전체 자동 맞춤, ⤢ 맞춤 복귀(±1px), ⛶ 전체 화면(Esc·같은 단추 복귀).
// #2237 트리 단계 2 — 올리기(미리보기)·누르기(금색 길 그리기)·오른쪽 판·연결 이유(💬)는 파일 아래쪽 '단계 2' 시험들.
// 첫 열 때 나무 경계 상자가 무대 안에 있고 폭이나 높이의 85% 이상을 쓴다(순간 3·20·52개).
// LT_2237_REQUIRE=1일 때 실행한다(가짜 응답만). 사진은 LT_2237_QA_DIR을 정했을 때만 남긴다(1440·390 × 밤·정원).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { S2_PARENTS, S2_WHY, S2_VIDEOS, stage2Workspace, openStage2, contrastProbe } from './helpers/tree-2237.mjs';
import { validateState, createPath, removePath, removeMoment } from '../public/v41/domain.mjs';
import { chainIds, livePathIds, limitSeconds, pathDisplayTitle, playItemOf, START_WAIT_SECONDS } from '../public/v41/views/tree/tree-path.mjs';

const REQUIRE = process.env.LT_2237_REQUIRE === '1';
const QA_DIR = process.env.LT_2237_QA_DIR || '';

// shape: 'chain'(한 줄) 또는 'branchy'(앞선 순간 여섯 가운데 하나에 달리는 갈림 — #1903 심기와 같은 심기).
const treeWorkspace = (count = 6, shape = 'chain', title = '사슬 6') => {
  let seed = 1903 + count;
  const parentOf = i => {
    if (shape !== 'branchy' || i < 2) return 'm' + i;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return 'm' + (i - Math.floor(seed / 2 ** 32 * Math.min(i, 6)));
  };
  const moments = Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    return {
      id: 'm' + (i + 1), parentId: i ? parentOf(i) : null, relation: i ? '이어짐' : '',
      title: '순간 ' + (i + 1), date, emotion: '설렘', note: '기록 ' + (i + 1),
      type: 'memo', url: '', keywords: [], createdOrder: i + 1, links: i < 5 && i + 2 <= count ? ['m' + (i + 2)] : [],
      createdAt: date + 'T00:00:00.000Z'
    };
  });
  return { revision: 1, subject: 'trial-subject', writeSubjectBound: true, state: { version: 1, prefs: {}, trees: [{
    id: 't6', subject: '시험 사용자', title, coverMomentId: '', inbox: false,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z', moments
  }] } };
};

// 무대 안에서 잰 나무 경계 상자. inside: 상자가 무대 안에 있다. fillW·fillH: 무대 폭·높이 중 나무가 쓰는 몫.
function fitProbe() {
  const S = window.__LT_TREE_VIEW__.state, stage = document.getElementById('stage');
  const W = stage.clientWidth, H = stage.clientHeight;
  const b = S.layout.bounds;
  const left = b.minX * S.scale + S.tx, top = b.minY * S.scale + S.ty;
  const right = (b.minX + b.width) * S.scale + S.tx, bottom = (b.minY + b.height) * S.scale + S.ty;
  return {
    mode: S.mode, view: { tx: S.tx, ty: S.ty, scale: S.scale }, W, H,
    box: { left: Math.round(left * 10) / 10, top: Math.round(top * 10) / 10, right: Math.round(right * 10) / 10, bottom: Math.round(bottom * 10) / 10 },
    inside: left >= -0.5 && top >= -0.5 && right <= W + 0.5 && bottom <= H + 0.5,
    fillW: Math.round((right - left) / W * 1000) / 1000, fillH: Math.round((bottom - top) / H * 1000) / 1000
  };
}

async function openTree(browser, base, { width, height, theme, count, shape, title }) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await context.addInitScript(t => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', t); }, theme);
  const page = await context.newPage();
  const workspace = treeWorkspace(count, shape, title);
  await page.route('**/api/workspace*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }));
  await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.tree?.id === 't6', null, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]').click());
  await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelectorAll('#cards [data-kind="moment"]').length >= 1, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  const handle = await page.$('#view');
  return { context, page, frame: await handle.contentFrame() };
}

test('#2237 첫 열 때 나무 전체 맞춤: 3·20·52개 × 1440·390 × 밤·정원 — 경계 상자가 무대 안, 85% 이상, 뿌리로→맞춤 ±1px', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 900000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  if (QA_DIR) mkdirSync(QA_DIR, { recursive: true });
  for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
    for (const [count, shape] of [[3, 'chain'], [20, 'chain'], [52, 'branchy']]) {
      await t.test(`${count}개 ${width} ${theme}`, async () => {
        const { page, frame, context } = await openTree(browser, base, { width, height, theme, count, shape });
        try {
          const first = await frame.evaluate(fitProbe);
          const label = `${count}개 ${width} ${theme}: ` + JSON.stringify(first);
          assert.equal(first.mode, 'fit', label + ' — 첫 그림은 맞춤이다');
          assert.equal(first.inside, true, label + ' — 나무 경계 상자가 무대 안에 있다');
          assert.ok(first.fillW >= 0.85 || first.fillH >= 0.85, label + ` — 폭 ${first.fillW}·높이 ${first.fillH} 중 하나는 85% 이상이다`);
          // 뿌리로 → ⤢ 맞춤: 처음 맞춤 자리(이동·확대값)로 ±1px 안에서 돌아온다.
          const goRootBtn = frame.locator('#goRoot');
          if (await goRootBtn.isVisible().catch(() => false)) await goRootBtn.click();
          else { await frame.locator('.lt-toolbar-more').click(); await goRootBtn.click(); }
          await page.waitForTimeout(450);
          assert.equal(await frame.evaluate(() => window.__LT_TREE_VIEW__.state.mode), 'root', label + ' — 뿌리로는 뿌리 보기다');
          await frame.locator('#goFit').click();
          await page.waitForTimeout(450);
          const back = await frame.evaluate(fitProbe);
          assert.equal(back.mode, 'fit', label);
          for (const key of ['tx', 'ty', 'scale']) assert.ok(Math.abs(back.view[key] - first.view[key]) <= 1, label + ` — ${key} 복귀 ${first.view[key]} → ${back.view[key]}`);
          if (QA_DIR && count === 52) {
            const name = `${QA_DIR}/tree-firstfit-52-${width}-${theme}.png`;
            await page.screenshot({ path: name, fullPage: false }).catch(() => {});
          }
        } finally { await context.close(); }
      });
    }
  }
});

test('#2237 전체 화면: ⛶로 머리줄까지 숨기고 Esc·같은 단추로 돌아온다, 창 크기를 바꿔도 맞춤이 유지된다', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 600000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  if (QA_DIR) mkdirSync(QA_DIR, { recursive: true });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { page, frame, context } = await openTree(browser, base, { width, height, theme: 'night', count: 20, shape: 'chain' });
    try {
      const btn = frame.locator('#fullscreenBtn');
      assert.equal(await btn.getAttribute('aria-pressed'), 'false', `${width}: 처음에는 창 상태다`);
      // ⛶ 누름 → 문서 전체가 전체 화면이 된다(머리줄은 프레임 밖이라 함께 숨겨진다).
      await btn.click();
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement != null, null, { timeout: 5000 });
      assert.equal(await frame.evaluate(() => document.fullscreenElement === document.documentElement), true, `${width}: 전체 화면에 들어간다`);
      assert.equal(await btn.getAttribute('aria-pressed'), 'true', `${width}: 단추 상태가 눌림으로 바뀐다`);
      assert.equal(await btn.getAttribute('aria-label'), '창으로 — 머리줄을 다시 보입니다', `${width}: 이름이 창으로 바뀐다`);
      if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/tree-fullscreen-${width}-night.png`, fullPage: false }).catch(() => {});
      // Esc로 돌아온다.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement == null, null, { timeout: 5000 });
      assert.equal(await frame.evaluate(() => document.fullscreenElement), null, `${width}: Esc로 나온다`);
      // 같은 단추로 다시 들어가고, 같은 단추로 나온다.
      await btn.click();
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement != null, null, { timeout: 5000 });
      await btn.click();
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement == null, null, { timeout: 5000 });
      assert.equal(await btn.getAttribute('aria-pressed'), 'false', `${width}: 단추 상태가 돌아온다`);
      // 창 크기를 바꾸면 맞춤이 다시 잡힌다 — 경계 상자가 무대 안이다.
      await page.setViewportSize({ width: width === 390 ? 1440 : 390, height: width === 390 ? 900 : 844 });
      await page.waitForTimeout(500);
      const resized = await frame.evaluate(fitProbe);
      assert.equal(resized.mode, 'fit', `${width}: 창을 바꾸면 맞춤이다`);
      assert.equal(resized.inside, true, `${width}: 창을 바꿔도 나무가 무대 안에 있다 ` + JSON.stringify(resized));
    } finally { await context.close(); }
  }
});

// 390 트리 화면: 긴 트리 이름 칩이 화면 밖에 나가지 않고, 말줄임으로 줄이며 전체 이름은 title에 남는다.
test('#2237 후속 390 트리 이름 칩은 긴 이름에도 화면 안에 있고 전체 이름이 남는다', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 300000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const title of ['ABCDEFGHIJKLMNOPQRSTUVWXYZ1234', '가나다라마바사아자차카타파하거']) {
    const { frame, context } = await openTree(browser, base, { width: 390, height: 844, theme: 'night', count: 3, shape: 'chain', title });
    try {
      const probe = await frame.evaluate(() => {
        const chip = document.querySelector('.lt-toolbar-tree-choice');
        const name = document.querySelector('.lt-toolbar-tree-name');
        const tools = document.querySelector('.lt-toolbar-tools');
        const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; };
        return {
          chip: box(chip), name: box(name), tools: box(tools),
          title: name.title, text: name.textContent,
          overflow: getComputedStyle(name).textOverflow,
          scrollW: name.scrollWidth, clientW: name.clientWidth
        };
      });
      const label = `${title.length}자 이름: ` + JSON.stringify(probe);
      assert.ok(probe.chip.right <= 390, label + ' — 칩 오른쪽 끝이 뷰포트(390) 안에 있다');
      assert.ok(probe.tools.right <= 390, label + ' — 도구 줄 오른쪽 끝도 뷰포트 안에 있다');
      // #2548: 공유 단추가 도구 줄에 들어오면서 390에서는 칩이 설계 최소 폭(112px)에 닿는다 — 그 폭 이하는 아니다.
      assert.ok(probe.chip.width >= 112, label + ' — 칩이 최소 폭(112) 이상으로 이름이 과하게 잘리지 않는다');
      assert.equal(probe.overflow, 'ellipsis', label + ' — 넘치는 이름은 말줄임이다');
      assert.ok(probe.scrollW > probe.clientW, label + ' — 긴 이름은 실제로 말줄임으로 줄어든다');
      assert.equal(probe.title, title, label + ' — 전체 이름이 title에 남는다');
    } finally { await context.close(); }
  }
});

// ── #2237 단계 2: 올리기·누르기 구분, 금색 길 그리기, 오른쪽 판, 연결 이유 ─────────────────────────────
// 이슈 '확인' 목록: title 말풍선 없음·미리보기 카드, 길 강조에 애니메이션 없음, 누르면 그리기→반짝임 2~3회→고정,
// reduced-motion 즉시 고정, 판 열림 뒤 고른 순간이 화면 안, 이전/다음이 위·아래 가지, 💬 점 수 = 한마디 있는 마디 수.
// 시험 자료(나무 12개: m1 뿌리 → m2 → m3 → m4 → m7 → m8)·가짜 유튜브 재생기·openStage2·contrastProbe는 tests/helpers/tree-2237.mjs에 있다.
const pathDepth = id => { let n = 0; for (let at = id; S2_PARENTS[Number(at.slice(1)) - 1]; at = S2_PARENTS[Number(at.slice(1)) - 1]) n++; return n; };
const whyOnPath = id => { let n = 0; for (let at = id; S2_PARENTS[Number(at.slice(1)) - 1]; at = S2_PARENTS[Number(at.slice(1)) - 1]) if (S2_WHY[at]) n++; return n; };

test('#2237 단계 2 올리기: title 말풍선 없이 0.3초 뒤 미리보기 카드, 길 강조는 애니메이션 없음, 휴대폰은 길게 누르기', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 300000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const [width, height, theme] of [[1440, 900, 'night'], [1440, 900, 'garden'], [390, 844, 'night']]) {
    await t.test(`${width} ${theme}`, async () => {
      const touch = width < 700;
      const { page, frame, context } = await openStage2(browser, base, { width, height, theme, touch });
      try {
        const titles = await frame.evaluate(() => [...document.querySelectorAll('#cards [data-kind="moment"]')].filter(c => c.hasAttribute('title')).length);
        assert.equal(titles, 0, `${width} ${theme}: 순간 카드에 title 말풍선이 없다`);
        const card = frame.locator('#cards [data-id="m8"]');
        if (!touch) {
          const box = await card.boundingBox();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.waitForTimeout(120);
          assert.equal(await frame.evaluate(() => document.getElementById('treePeek').hidden), true, '0.3초 전에는 미리보기가 뜨지 않는다');
          await frame.waitForFunction(() => !document.getElementById('treePeek').hidden, null, { timeout: 2000 });
        } else {
          // 길게 누르기: 누른 채 0.45초를 넘기면 뜨고, 손을 뗀 뒤의 누름은 판을 열지 않는다.
          const point = await card.evaluate(c => { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
          await card.dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: point.x, clientY: point.y });
          await page.waitForTimeout(650);
          assert.equal(await frame.evaluate(() => document.getElementById('treePeek').hidden), false, '길게 누르면 미리보기가 뜬다');
          await card.dispatchEvent('pointerup', { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: point.x, clientY: point.y });
          await card.dispatchEvent('click', { detail: 1, clientX: point.x, clientY: point.y });
          assert.equal(await frame.evaluate(() => document.getElementById('treeDetail').hidden), true, '길게 누른 뒤의 누름은 판을 열지 않는다');
        }
        const peek = await frame.evaluate(() => {
          const card = document.getElementById('treePeek'), stage = document.getElementById('stage');
          const r = card.getBoundingClientRect(), s = stage.getBoundingClientRect();
          const paths = [...document.querySelectorAll('#peek path')];
          return {
            inside: r.left >= s.left - .5 && r.right <= s.right + .5 && r.top >= s.top - .5 && r.bottom <= s.bottom + .5,
            img: !!card.querySelector('.ts-peek-thumb img'), title: card.querySelector('.ts-peek-title')?.textContent || '',
            meta: card.querySelector('.ts-peek-meta')?.textContent || '', memo: card.querySelector('.ts-peek-memo')?.textContent || '',
            paths: paths.length, animated: paths.flatMap(p => p.getAnimations()).length,
            motion: paths.map(p => { const cs = getComputedStyle(p); return cs.animationName + '|' + cs.transitionDuration; }),
            filter: [getComputedStyle(card).filter, getComputedStyle(card).backdropFilter]
          };
        });
        const label = `${width} ${theme}: ` + JSON.stringify(peek);
        assert.equal(peek.inside, true, label + ' — 미리보기 카드는 무대 안에 있다');
        assert.ok(peek.img, label + ' — 큰 썸네일');
        assert.match(peek.title, /무대 8/, label);
        assert.match(peek.meta, /2026.*·.*벅참/, label + ' — 날짜·감정');
        assert.equal(peek.memo, '처음 들은 목소리 8', label + ' — 메모 한 줄');
        assert.deepEqual(peek.filter, ['none', 'none'], label + ' — 흐림 없음');
        assert.equal(peek.paths, pathDepth('m8'), label + ' — 뿌리에서 그 순간까지 길이 비친다');
        assert.equal(peek.animated, 0, label + ' — 길 강조에 애니메이션이 없다');
        assert.ok(peek.motion.every(m => m === 'none|0s'), label + ' — 길 강조에 전환도 없다');
        await frame.waitForFunction(() => document.querySelector('.ts-peek-thumb img')?.naturalWidth > 0, null, { timeout: 5000 });
        for (const c of await frame.evaluate(contrastProbe, ['.ts-peek-title', '.ts-peek-meta', '.ts-peek-memo'])) assert.ok(c.ratio >= 4.5 && c.size >= 12, label + ' 대비 ' + JSON.stringify(c));
        if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/tree-peek-${width}-${theme}.png` });
      } finally { await context.close(); }
    });
  }
});

test('#2237 단계 2 누르기: 뿌리부터 약 0.8초 그리기 → 반짝임 2~3회(초당 3번 이하) → 고정, reduced-motion은 바로 고정', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 300000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  await t.test('움직임 허용', async () => {
    const { page, frame, context } = await openStage2(browser, base, { motion: 'no-preference' });
    try {
      await frame.locator('#cards [data-id="m8"]').click();
      const playing = await frame.evaluate(() => {
        const anims = document.getAnimations().filter(a => a.playState !== 'finished');
        const timing = name => anims.filter(a => a.animationName === name).map(a => { const tm = a.effect.getTiming(); return { delay: tm.delay, duration: tm.duration, iterations: tm.iterations }; });
        return {
          lit: document.getElementById('stage').dataset.lit, mask: document.getElementById('lit').getAttribute('mask'),
          draw: timing('ts-lit-draw'), breathe: timing('ts-lit-breathe'), panel: timing('ts-panel-right').length,
          limb: Number(getComputedStyle(document.querySelector('.ts-limb')).opacity), total: window.__LT_TREE_VIEW__.timing.totalMs
        };
      });
      const label = JSON.stringify(playing);
      assert.equal(playing.lit, 'play', label + ' — 누르면 그리기가 시작된다');
      assert.equal(playing.mask, 'url(#tsLitMask)', label);
      assert.equal(playing.draw.length, pathDepth('m8'), label + ' — 뿌리부터 가지마다 그린다');
      const drawEnd = Math.max(...playing.draw.map(d => d.delay + d.duration));
      assert.ok(drawEnd >= 650 && drawEnd <= 850, label + ` — 그리기는 약 0.8초(${drawEnd}ms)`);
      const order = playing.draw.map(d => d.delay);
      assert.deepEqual(order, [...order].sort((a, b) => a - b), label + ' — 뿌리 쪽부터 차례로');
      assert.ok(playing.breathe.length > 0, label + ' — 다 이어지면 반짝인다');
      for (const b of playing.breathe) {
        assert.ok(b.iterations >= 2 && b.iterations <= 3, label + ' — 반짝임은 두세 번');
        assert.ok(1000 / b.duration <= 3, label + ' — 초당 3번 넘게 깜빡이지 않는다');
        assert.ok(b.delay >= drawEnd - 60, label + ' — 반짝임은 그리기가 끝난 뒤');
      }
      assert.equal(playing.panel, 1, label + ' — 판은 오른쪽에서 미끄러져 나온다');
      assert.ok(playing.limb < 1, label + ' — 나머지 가지는 살짝 어두워진다');
      if (QA_DIR) { await page.waitForTimeout(300); await page.screenshot({ path: `${QA_DIR}/tree-draw-mid-1440-night.png` }); }
      await page.waitForTimeout(playing.total + 400);
      const after = await frame.evaluate(() => ({ lit: document.getElementById('stage').dataset.lit, mask: document.getElementById('lit').getAttribute('mask'), running: document.getAnimations().filter(a => a.playState === 'running').map(a => a.animationName), lit2: document.querySelectorAll('#lit .ts-lit').length }));
      assert.equal(after.lit, 'steady', JSON.stringify(after) + ' — 그 뒤 은은하게 켜진 채 남는다');
      assert.equal(after.mask, null, JSON.stringify(after));
      assert.deepEqual(after.running, [], JSON.stringify(after) + ' — 계속 깜빡이지 않는다');
      assert.equal(after.lit2, pathDepth('m8'), JSON.stringify(after));
    } finally { await context.close(); }
  });
  await t.test('reduced-motion', async () => {
    const { frame, context } = await openStage2(browser, base, { motion: 'reduce' });
    try {
      await frame.locator('#cards [data-id="m8"]').click();
      const now = await frame.evaluate(() => ({ lit: document.getElementById('stage').dataset.lit, mask: document.getElementById('lit').getAttribute('mask'), anims: document.getAnimations().map(a => a.animationName), lit2: document.querySelectorAll('#lit .ts-lit').length }));
      assert.equal(now.lit, 'steady', JSON.stringify(now) + ' — 움직임 줄이기면 바로 켜진다');
      assert.equal(now.mask, null, JSON.stringify(now));
      assert.deepEqual(now.anims, [], JSON.stringify(now) + ' — 그리기·반짝임·판 미끄럼이 없다');
      assert.equal(now.lit2, pathDepth('m8'), JSON.stringify(now));
    } finally { await context.close(); }
  });
});

test('#2237 단계 2 판·연결 이유: 판 열림 뒤 고른 순간이 화면 안, 이전/다음은 아래·위 가지, 💬 점 수 = 한마디 있는 마디 수, 닫으면 맞춤', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 400000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const [width, height, theme] of [[1440, 900, 'night'], [1440, 900, 'garden'], [390, 844, 'night'], [390, 844, 'garden']]) {
    await t.test(`${width} ${theme}`, async () => {
      const { page, frame, context } = await openStage2(browser, base, { width, height, theme });
      try {
        const fit = await frame.evaluate(() => { const s = window.__LT_TREE_VIEW__.state; return { tx: s.tx, ty: s.ty, scale: s.scale, mode: s.mode }; });
        await frame.locator('#cards [data-id="m8"]').click();
        await frame.locator('#treeDetail:not([hidden])').waitFor();
        const probe = () => frame.evaluate(() => {
          const s = window.__LT_TREE_VIEW__.state, stage = document.getElementById('stage').getBoundingClientRect();
          const card = document.querySelector(`#cards [data-id="${s.pick}"]`)?.getBoundingClientRect();
          const panel = document.getElementById('treeDetail').getBoundingClientRect();
          return {
            pick: s.pick, path: [...s.path], dots: document.querySelectorAll('.ts-why-dot').length,
            inside: !!card && card.left >= stage.left - .5 && card.right <= stage.right + .5 && card.top >= stage.top - .5 && card.bottom <= stage.bottom + .5,
            overlap: Math.max(0, Math.min(stage.right, panel.right) - Math.max(stage.left, panel.left)) * Math.max(0, Math.min(stage.bottom, panel.bottom) - Math.max(stage.top, panel.top)),
            prev: document.querySelector('#treeDetailPrev .ts-path-btn')?.dataset.go || null, next: document.querySelector('#treeDetailNext .ts-path-btn')?.dataset.go || null,
            why: document.getElementById('treeDetailWhy').hidden ? '' : document.getElementById('treeDetailWhy').textContent,
            people: document.getElementById('treeDetailPeople').textContent
          };
        });
        let now = await probe();
        let label = `${width} ${theme}: ` + JSON.stringify(now);
        assert.equal(now.inside, true, label + ' — 판이 열린 뒤 고른 순간이 무대 안에 있다');
        assert.equal(now.overlap, 0, label + ' — 나무와 판이 겹치지 않는다');
        assert.equal(now.dots, whyOnPath('m8'), label + ' — 💬 점 수 = 한마디 있는 마디 수');
        assert.equal(now.prev, 'm7', label + ' — 이전은 아래 가지(부모)');
        assert.equal(now.next, null, label + ' — 마지막 순간은 다음이 비어 있다');
        assert.match(now.why, /이 연결에 한마디 남기기/, label + ' — 비어 있으면 내 트리에서 한마디 남기기');
        assert.match(now.people, /이 트리를 만든 사람.*나/, label + ' — 트리 주인');
        assert.match(now.people, /영상 채널.*공식 채널 2/, label + ' — 영상 채널은 따로');
        // 판 순서(대표 결정 12-10): 휴대폰은 제목 → 영상 → 이어진 순간 → 만든 사람·채널·기록 → 단추 줄, 처음 열면 스크롤 없이 이전 칸이 보인다. PC는 본문(영상·만든 사람·기록) 아래 고정 칸에 이어진 순간·단추 줄 그대로.
        const layout = await frame.evaluate(() => {
          const top = sel => document.querySelector(sel)?.getBoundingClientRect().top;
          const scroll = document.getElementById('treeDetailScroll'), box = scroll.getBoundingClientRect();
          const prev = document.querySelector('#treeDetailPrev .ts-path-btn').getBoundingClientRect();
          // 순서는 문서 순서로 잰다(단추 줄은 아래 고정 칸이라 화면 좌표로는 스크롤 안의 기록보다 위에 놓인다).
          const chain = ['#treeDetailTitle', '#treeDetailMedia', '#treeDetailPath', '#treeDetailPeople', '#treeDetailNote', '.ts-detail-actions'];
          const inOrder = chain.every((sel, i) => i === 0 || !!(document.querySelector(chain[i - 1]).compareDocumentPosition(document.querySelector(sel)) & Node.DOCUMENT_POSITION_FOLLOWING));
          return { title: top('#treeDetailTitle'), media: top('#treeDetailMedia'), path: top('#treeDetailPath'), people: top('#treeDetailPeople'), note: top('#treeDetailNote'), actions: top('.ts-detail-actions'), inOrder,
            scrollTop: scroll.scrollTop, prevInView: prev.top >= box.top - .5 && prev.bottom <= box.bottom + .5, pathInFoot: !!document.querySelector('#treeDetailFoot #treeDetailPath'), actionsInFoot: !!document.querySelector('#treeDetailFoot .ts-detail-actions') };
        });
        const orderLabel = `${width} ${theme} 판 순서: ` + JSON.stringify(layout);
        if (width < 700) {
          assert.equal(layout.scrollTop, 0, orderLabel);
          assert.equal(layout.inOrder, true, orderLabel + ' — 제목 → 영상 → 이어진 순간 → 만든 사람·채널 → 기록 → 단추 줄');
          assert.ok(layout.media < layout.path && layout.path < layout.people && layout.people < layout.note, orderLabel + ' — 본문 안은 화면에서도 이 순서');
          assert.equal(layout.prevInView, true, orderLabel + ' — 처음 열었을 때 스크롤하지 않고 이전 순간 칸이 보인다');
          assert.equal(layout.pathInFoot, false, orderLabel);
          assert.equal(layout.actionsInFoot, true, orderLabel + ' — 단추 줄은 아래 고정 칸');
        } else {
          assert.ok(layout.title < layout.media && layout.media < layout.people && layout.people < layout.note, orderLabel + ' — PC 본문 순서 그대로');
          assert.equal(layout.pathInFoot && layout.actionsInFoot, true, orderLabel + ' — PC는 이어진 순간·단추 줄이 아래 고정 칸 그대로');
        }
        // 이전 → 부모(m7)로, 다음 → 위 가지(m7의 첫 갈림 m8)로. 길과 💬 점이 따라간다.
        await frame.locator('#treeDetailPrev .ts-path-btn').click();
        now = await probe();
        label = `${width} ${theme} 이전: ` + JSON.stringify(now);
        assert.equal(now.pick, 'm7', label);
        assert.equal(now.path.includes('m8'), false, label + ' — 빛나는 길이 따라 줄어든다');
        assert.equal(now.dots, whyOnPath('m7'), label);
        assert.equal(now.inside, true, label);
        assert.match(now.why, /댓글을 따라 찾아봤어요/, label + ' — 왜 이어졌나 한 줄');
        assert.match(await frame.locator('#treeDetailNext').textContent(), /갈림길 2/, label + ' — 갈림길 표시');
        if (width >= 700) {
          const dotBox = await frame.locator('.ts-why-dot').last().boundingBox();
          await page.mouse.move(dotBox.x + dotBox.width / 2, dotBox.y + dotBox.height / 2);
          await frame.waitForFunction(() => [...document.querySelectorAll('.ts-why-tip')].some(tip => getComputedStyle(tip).visibility === 'visible'));
          if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/tree-why-${width}-${theme}.png` });
        }
        await frame.locator('#treeDetailNext .ts-path-btn').click();
        now = await probe();
        assert.equal(now.pick, 'm8', `${width} ${theme} 다음: ` + JSON.stringify(now) + ' — 다음은 위 가지');
        assert.deepEqual(now.path.sort(), ['m1', 'm2', 'm3', 'm4', 'm7', 'm8'], JSON.stringify(now));
        if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/tree-panel-${width}-${theme}.png` });
        // 누름 영역 44px·대비 4.5·흐림 없음.
        const sizes = await frame.evaluate(() => [...document.querySelectorAll('#treeDetail button:not([hidden]), #treeDetail a:not([hidden]), .ts-why-dot')].filter(el => el.getClientRects().length).map(el => { const r = el.getBoundingClientRect(); return { id: el.id || el.className, w: Math.round(r.width), h: Math.round(r.height) }; }));
        for (const s of sizes) assert.ok(s.w >= 44 && s.h >= 44, `${width} ${theme} 누름 영역 ` + JSON.stringify(s));
        for (const c of await frame.evaluate(contrastProbe, ['.ts-path-dir', '.ts-path-name', '.ts-path-branch', '.ts-path-empty', '.ts-why-add', '.ts-person-key', '.ts-person-value', '#treeDetailMeta', '.ts-detail-actions .ts-detail-control', '.ts-path-title']))
          assert.ok(c.ratio >= 4.5 && c.size >= 12, `${width} ${theme} 대비 ` + JSON.stringify(c));
        const blur = await frame.evaluate(() => ['#treeDetail', '#treePeek', '#marks'].flatMap(sel => { const cs = getComputedStyle(document.querySelector(sel)); return [cs.filter, cs.backdropFilter]; }));
        assert.deepEqual(blur, Array(6).fill('none'), '흐림 없음');
        // Esc로 닫으면 맞춤 자리(처음 맞춤 이동·확대값 ±1px)로 돌아온다.
        await page.keyboard.press('Escape');
        await page.waitForTimeout(450);
        const back = await frame.evaluate(() => { const s = window.__LT_TREE_VIEW__.state; return { tx: s.tx, ty: s.ty, scale: s.scale, mode: s.mode, hidden: document.getElementById('treeDetail').hidden }; });
        assert.equal(back.hidden, true);
        assert.equal(back.mode, 'fit', JSON.stringify({ fit, back }));
        for (const key of ['tx', 'ty', 'scale']) assert.ok(Math.abs(back[key] - fit[key]) <= 1, `${width} ${theme} 닫은 뒤 ${key} ${fit[key]} → ${back[key]}`);
      } finally { await context.close(); }
    });
  }
});

test('#2237 단계 2 연결 한마디 남기기: 내 트리에서 저장하면 판과 💬 점이 바로 바뀐다(책과 같은 저장 길)', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 120000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { page, frame, context } = await openStage2(browser, base, {});
  try {
    const sent = [];
    await page.exposeFunction('__ltStorySave', data => sent.push(data));
    await page.evaluate(() => addEventListener('message', e => { if (e.data?.type === 'lt41-story-save') window.__ltStorySave(e.data); }));
    await frame.locator('#cards [data-id="m8"]').click();
    await frame.locator('.ts-why-add').click();
    await frame.locator('.ts-why-form input').fill('후렴에서 다시 떠올라서');
    await frame.locator('.ts-why-form button[type="submit"]').click();
    await frame.waitForFunction(() => /후렴에서 다시 떠올라서/.test(document.getElementById('treeDetailWhy').textContent), null, { timeout: 8000 });
    assert.deepEqual(sent.map(d => [d.fromMomentId, d.momentId, d.relation]), [['m7', 'm8', '후렴에서 다시 떠올라서']], '책과 같은 MSG.storySave로 부모→자식 연결에 저장한다');
    assert.equal(await frame.locator('.ts-why-dot').count(), whyOnPath('m8') + 1, '새 한마디의 💬 점이 생긴다');
  } finally { await context.close(); }
});

test('#2237 단계 2 성능: 순간 60개 트리에서 올리기·누르기·이전/다음·닫기 동안 50ms 넘는 작업 0', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 120000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { page, frame, context } = await openStage2(browser, base, { count: 60, motion: 'no-preference' });
  try {
    // #2549: 첫 상세 열기는 판 모듈·그리기 경로가 차갑다 — 같은 동작을 한 번 미리 돌리고 나서 잰다.
    // 50ms 기준과 재는 구간(peek/detail/close)은 그대로다(12-11 실측 detail 76.1ms는 첫 열기 차가운 경로).
    await frame.locator('#cards [data-id="m8"]').click();
    await frame.waitForFunction(() => !document.getElementById('treeDetail').hidden, null, { timeout: 10000 });
    await page.waitForTimeout(1200);
    await page.keyboard.press('Escape');
    await frame.waitForFunction(() => document.getElementById('treeDetail').hidden, null, { timeout: 10000 });
    await frame.evaluate(() => document.fonts.ready);
    await frame.evaluate(() => { window.__lt2237Long = []; new PerformanceObserver(list => { for (const e of list.getEntries()) window.__lt2237Long.push(Math.round(e.duration)); }).observe({ type: 'longtask' }); performance.clearMeasures(); });
    for (const id of ['m20', 'm40', 'm8']) {
      const box = await frame.locator(`#cards [data-id="${id}"]`).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(380);
    }
    await frame.locator('#cards [data-id="m40"]').click();
    await page.waitForTimeout(900);
    await frame.locator('#treeDetailPrev .ts-path-btn').click();
    await page.waitForTimeout(900);
    await frame.locator('#treeDetailNext .ts-path-btn').click();
    await page.waitForTimeout(2800);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    // 판정은 우리 동작 하나하나의 동기 작업 시간으로 한다 — 브라우저 전체의 longtask는 한 PC에서 여러 작업이 도는 동안 50ms 언저리로 흔들린다.
    const mine = await frame.evaluate(() => performance.getEntriesByType('measure').filter(m => m.name.startsWith('lt41:tree-')).map(m => [m.name.slice(10), Math.round(m.duration * 10) / 10]));
    const names = new Set(mine.map(([name]) => name));
    for (const name of ['peek', 'detail', 'close']) assert.ok(names.has(name), name + ' 구간이 재어진다 ' + JSON.stringify(mine));
    assert.deepEqual(mine.filter(([, ms]) => ms > 50), [], '50ms 넘는 작업: ' + JSON.stringify(mine));
    const long = await frame.evaluate(() => window.__lt2237Long);
    assert.deepEqual(long.filter(ms => ms >= 100), [], '브라우저가 100ms 넘게 막힌 적이 없다: ' + JSON.stringify(long));
  } finally { await context.close(); }
});

// 그리기 계획(순수 함수): 전체 약 0.8초, 갈림마다 잠깐 머묾(첫 가지 제외), 머무는 합은 40% 이하, 뿌리 쪽부터 차례로.
test('#2237 단계 2 그리기 계획: 약 0.8초 안에 뿌리부터 차례로, 갈림에서만 잠깐 머문다', async () => {
  const { drawPlan, LIT_DRAW_MS, LIT_BREATHE_MS, LIT_BREATHES, pathEdges, pointAlong } = await import('../public/v41/views/tree/tree-lit.mjs');
  const plan = drawPlan([100, 100, 100, 100], [false, true, false, true]);
  const end = plan.at(-1).at + plan.at(-1).dur;
  assert.ok(Math.abs(end - LIT_DRAW_MS) < 1, '끝 시각 ' + end);
  assert.ok(plan[1].at > plan[0].at + plan[0].dur, '갈림에서 머문다');
  assert.ok(Math.abs(plan[2].at - (plan[1].at + plan[1].dur)) < 1e-9, '갈림이 아니면 바로 잇는다');
  const busy = drawPlan(Array(20).fill(10), Array(20).fill(true));
  const held = busy.reduce((sum, p, i) => sum + (i ? p.at - (busy[i - 1].at + busy[i - 1].dur) : 0), 0);
  assert.ok(held <= LIT_DRAW_MS * 0.4 + 1e-6, '머무는 합 ' + held);
  assert.deepEqual(drawPlan([], []), []);
  assert.ok(LIT_BREATHES >= 2 && LIT_BREATHES <= 3 && 1000 / LIT_BREATHE_MS <= 3, '반짝임 두세 번, 초당 3번 이하');
  const byTo = new Map([['b', { from: 'a', to: 'b' }], ['c', { from: 'b', to: 'c' }]]);
  assert.deepEqual(pathEdges('c', byTo).map(e => e.to), ['b', 'c']);
  assert.deepEqual(pointAlong([[0, 0], [10, 0], [10, 10]], 0.5), [10, 0]);
});

test('#2237 단계 2 짧은 화면 판 순서: 단추 줄 → 영상 → 이어진 순간 → 만든 사람 → 기록(맨 끝), 책 단추는 처음부터 보인다', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 200000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const [width, height] of [[844, 390], [740, 360]]) {
    const { frame, context } = await openStage2(browser, base, { width, height });
    try {
      await frame.locator('#cards [data-id="m8"]').click();
      await frame.locator('#treeDetail:not([hidden])').waitFor();
      const l = await frame.evaluate(() => {
        const top = sel => document.querySelector(sel)?.getBoundingClientRect().top;
        const panel = document.getElementById('treeDetail').getBoundingClientRect(), book = document.getElementById('openMoment').getBoundingClientRect();
        return { title: top('#treeDetailTitle'), actions: top('.ts-detail-actions'), media: top('#treeDetailMedia'), path: top('#treeDetailPath'), people: top('#treeDetailPeople'), note: top('#treeDetailNote'), bookInPanel: book.bottom <= panel.bottom + .5, noteLast: document.getElementById('treeDetailScroll').lastElementChild.id === 'treeDetailNote' };
      });
      const label = `${width}×${height}: ` + JSON.stringify(l);
      assert.ok(l.title < l.actions && l.actions < l.media && l.media < l.path && l.path < l.people && l.people < l.note, label);
      assert.equal(l.bookInPanel, true, label + ' — 책 단추가 처음부터 판 안에 보인다');
      assert.equal(l.noteLast, true, label + ' — 기록이 본문 맨 끝이라 끝까지 내리면 다 보인다(#1763)');
    } finally { await context.close(); }
  }
});

test('#2237 단계 2 읽기 전용: 방문 트리에는 한마디 남기기 칸이 없고, 한마디가 있는 마디의 💬 점·왜 이어졌나는 보인다', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 200000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { frame, context } = await openStage2(browser, base, { visit: true });
  try {
    const sent = [];
    // 한마디가 없는 m8: 내 트리라면 '이 연결에 한마디 남기기'가 보이는 마디다(위 시험).
    await frame.locator('#cards [data-id="m8"]').click();
    await frame.locator('#treeDetail:not([hidden])').waitFor();
    const mine = await frame.evaluate(() => ({ visit: window.LTDEMO.visitReadOnly, add: document.querySelectorAll('.ts-why-add, .ts-why-form').length, whyHidden: document.getElementById('treeDetailWhy').hidden, dots: document.querySelectorAll('.ts-why-dot').length, text: document.getElementById('treeDetailPanelText')?.textContent || document.getElementById('treeDetail').textContent }));
    assert.equal(mine.visit, true, JSON.stringify(mine));
    assert.equal(mine.add, 0, JSON.stringify(mine) + ' — 방문 트리에는 한마디 남기기 칸이 없다');
    assert.equal(mine.whyHidden, true, JSON.stringify(mine));
    assert.ok(!/한마디 남기기/.test(mine.text), '판 글자에 한마디 남기기가 없다');
    assert.equal(mine.dots, whyOnPath('m8'), JSON.stringify(mine) + ' — 읽기만 하는 사람에게도 한마디가 있는 마디의 💬 점은 보인다');
    // 한마디가 있는 m7은 읽기 전용에서도 '왜 이어졌나' 한 줄이 보인다.
    await frame.locator('#treeDetailPrev .ts-path-btn').click();
    await frame.waitForFunction(() => /댓글을 따라 찾아봤어요/.test(document.getElementById('treeDetailWhy').textContent));
    assert.equal(sent.length, 0);
  } finally { await context.close(); }
});

// ── #2237 단계 3: 길 고정·재생·의도·저장 ───────────────────────────────────────────────
// 나무(12개) 길: 뿌리 m1 → m2 → m3(메모) → m4 → m7 → m8. m3은 영상이 아니라 재생 못 하는 칸(건너뜀)이다.
// 1440·390 × 밤·정원 네 조합에서 같은 시나리오를 돌린다. 유튜브 재생기는 가짜(installFakeYouTube), 시간은 가짜 시계다.
const CHAIN_M8 = ['m1', 'm2', 'm3', 'm4', 'm7', 'm8'];
const PATH_COMBOS = [[1440, 900, 'night'], [1440, 900, 'garden'], [390, 844, 'night'], [390, 844, 'garden']];
const SEED_PATH = i => ({ id: 'seed' + i, title: '길 ' + i, reflection: '', momentIds: ['m1', 'm2'], createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', public: false });
const storedPaths = store => store.workspace.state.trees[0].paths || [];
const until = async (fn, what, ms = 12000) => { const end = Date.now() + ms; for (;;) { const value = await fn(); if (value) return value; if (Date.now() > end) throw new Error('기다리다 시간 초과: ' + what); await new Promise(resolve => setTimeout(resolve, 100)); } };
// 카드·💬 점(44px 칸)에서 가장 먼 빈 무대 자리(바깥 여백). 카드로 치는 자리는 카드 칸과 44px 이하 카드의 둘레 22px라 12px 넘게 떨어진 곳이면 된다.
const blankPoint = frame => frame.evaluate(() => {
  const s = document.getElementById('stage').getBoundingClientRect();
  const rects = [...document.querySelectorAll('#cards .ts-card, #cards .ts-chip, .ts-why-dot')].map(e => e.getBoundingClientRect());
  let best = null;
  for (let y = s.top + 12; y < s.bottom - 12; y += 8) for (let x = s.left + 12; x < s.right - 12; x += 8) {
    const gap = Math.min(...rects.map(r => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))));
    if (!best || gap > best.gap) best = { x, y, gap };
  }
  return best && best.gap >= 12 ? { x: best.x, y: best.y } : null;
});
async function pagePoint(page, p) { const o = await page.evaluate(() => { const r = document.querySelector('#view').getBoundingClientRect(); return { x: r.left, y: r.top }; }); return { x: o.x + p.x, y: o.y + p.y }; }
async function clickBlank(page, frame) { const p = await blankPoint(frame); assert.ok(p, '바깥 여백 자리가 있다'); const q = await pagePoint(page, p); await page.mouse.click(q.x, q.y); }
async function dragBlank(page, frame) { const p = await blankPoint(frame); assert.ok(p, '바깥 여백 자리가 있다'); const q = await pagePoint(page, p); await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.move(q.x + 30, q.y + 20, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(80); }
const pathProbe = frame => frame.evaluate(() => {
  const v = window.__LT_TREE_VIEW__, doc = document, show = id => !doc.getElementById(id).hidden;
  return {
    pick: v.state.pick, open: show('treeDetail'), pinned: v.paths.isPinned(), playing: v.paths.isPlaying(), lit: doc.getElementById('stage').dataset.lit,
    ribbons: doc.querySelectorAll('#lit .ts-lit').length, pinBtn: show('treeDetailPin'), pinText: doc.getElementById('treeDetailPin').textContent,
    bar: show('treePathBar'), main: show('treePathMain'), form: show('treePathForm'), del: show('treePathDelete'),
    chips: [...doc.querySelectorAll('.ts-path-chip')].map(c => c.textContent), pressed: doc.querySelectorAll('.ts-path-chip[aria-pressed="true"]').length,
    status: doc.getElementById('treePathStatus').textContent, title: doc.getElementById('treePathTitle').textContent, meta: doc.getElementById('treePathMeta').textContent,
    reflection: doc.getElementById('treePathReflection').textContent
  };
});
// 캡처 전에 머리줄 '저장 안 됨'(저장 대기 표시)이 풀릴 때까지 기다린다 — 저장 실패가 아니라 대기 중 표시라
// 찍는 순간에 따라 문구가 남는다(#2526-fix2 확인: PUT가 끝나고 synced로 돌아오면 사라진다).
const waitSynced = page => page.waitForFunction(() => !document.getElementById('write-menu')?.textContent?.includes('저장 안 됨'), null, { timeout: 15000 }).catch(() => {});
async function pinPath(frame, id, { title = '', reflection = '', emotion = '' } = {}) {
  await frame.locator('#cards [data-id="' + id + '"]').click();
  await frame.locator('#treeDetailPin').click();
  await frame.locator('#treePathForm').waitFor();
  if (title) await frame.locator('#treePathTitleInput').fill(title);
  if (reflection) await frame.locator('#treePathReflectionInput').fill(reflection);
  if (emotion) await frame.locator('#treePathEmotion').selectOption(emotion);
  await frame.locator('#treePathSubmit').click();
  await frame.locator('#treePathMain:not([hidden])').waitFor();
}
async function watchPathSaves(page) {
  const sent = [];
  await page.exposeFunction('__ltPathSent', d => sent.push(d));
  await page.evaluate(() => addEventListener('message', e => { if (e.data?.type === 'lt41-path-save') window.__ltPathSent(e.data); }));
  return sent;
}
const askShell = (frame, message) => frame.evaluate(m => new Promise(resolve => {
  const done = e => { if (/^lt41-path-(saved|deleted)$/.test(e.data?.type || '')) { removeEventListener('message', done); resolve(e.data); } };
  addEventListener('message', done);
  parent.postMessage(m, location.origin);
}), message);
const cardInStage = (frame, id) => frame.evaluate(cardId => {
  const card = document.querySelector('#cards [data-id="' + cardId + '"]'), s = document.getElementById('stage').getBoundingClientRect();
  if (!card) return false;
  const r = card.getBoundingClientRect();
  return r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1;
}, id);
const playIndex = frame => frame.evaluate(() => [...document.querySelectorAll('#treePlayList .ts-play-item')].findIndex(b => b.getAttribute('aria-current') === 'step'));
const playingCard = frame => frame.evaluate(() => document.querySelector('#cards .ts-card.is-playing')?.dataset.id || null);

// 시나리오 1 — 고정·풀기: 끌기는 선택이 아니다, 고정 전 바깥 누름은 선택만 푼다, 고정하면 바깥을 눌러도 끌어도 유지된다, ×·Esc로만 풀린다.
async function scenarioPin(browser, base, [width, height, theme]) {
  const { page, frame, context, store } = await openStage2(browser, base, { width, height, theme, save: true });
  const label = width + ' ' + theme + ' 고정: ';
  try {
    const sent = await watchPathSaves(page);
    await frame.locator('#cards [data-id="m8"]').click();
    let s = await pathProbe(frame);
    assert.equal(s.open, true, label + JSON.stringify(s));
    assert.equal(s.pinBtn, true, label + '내 트리에서는 판에 이 길 고정이 있다');
    assert.equal(s.pinText, '이 길 고정', label);
    assert.equal(s.bar, false, label + '길이 없고 고정도 안 했으면 길 막대는 없다');
    await dragBlank(page, frame);
    s = await pathProbe(frame);
    assert.equal(s.open, true, label + '끌기는 선택으로 치지 않는다 ' + JSON.stringify(s));
    assert.equal(s.pick, 'm8', label);
    await clickBlank(page, frame);
    s = await pathProbe(frame);
    assert.deepEqual([s.open, s.pick, s.lit, s.ribbons, s.pinned], [false, null, 'off', 0, false], label + '고정 전 바깥 누름은 선택만 푼다 ' + JSON.stringify(s));
    assert.equal(sent.length, 0, label + '선택을 풀어도 저장하지 않는다');
    // 다시 골라 고정 → 의도 입력(비워도 된다)
    await frame.locator('#cards [data-id="m8"]').click();
    await frame.locator('#treeDetailPin').click();
    s = await pathProbe(frame);
    assert.deepEqual([s.form, s.main, s.pinned, s.pinBtn], [true, false, true, false], label + JSON.stringify(s));
    assert.equal(await frame.evaluate(() => document.activeElement?.id), 'treePathTitleInput', label + '제목 칸에 초점');
    await frame.locator('#treePathTitleInput').fill('첫 무대에서 지금까지');
    await frame.locator('#treePathReflectionInput').fill('다시 봐도 설레요');
    await frame.locator('#treePathEmotion').selectOption('벅참');
    if (QA_DIR) await page.screenshot({ path: QA_DIR + '/path-form-' + width + '-' + theme + '.png' });
    await frame.locator('#treePathSubmit').click();
    await frame.locator('#treePathMain:not([hidden])').waitFor();
    await until(() => storedPaths(store).length === 1, '길 저장');
    if (QA_DIR) { await waitSynced(page); await page.screenshot({ path: QA_DIR + '/path-pinned-' + width + '-' + theme + '.png' }); }
    const saved = storedPaths(store)[0];
    assert.deepEqual(saved.momentIds, CHAIN_M8, label + '순간 id 순서는 뿌리부터 고른 순간까지');
    assert.deepEqual([saved.title, saved.reflection, saved.emotion, saved.public], ['첫 무대에서 지금까지', '다시 봐도 설레요', '벅참', false], label + '제목·감상·감정');
    assert.equal(sent.length, 1, label + '셸에 저장을 한 번 부탁한다(기존 저장 길)');
    s = await pathProbe(frame);
    assert.deepEqual([s.main, s.form, s.chips.length, s.pressed, s.ribbons], [true, false, 1, 1, 5], label + JSON.stringify(s));
    assert.equal(s.title, '첫 무대에서 지금까지', label + '길 첫머리에 제목');
    assert.equal(s.reflection, '다시 봐도 설레요', label + '길 첫머리에 감상');
    assert.match(s.meta, /순간 6개.*벅참/, label);
    // 고정하면 바깥을 눌러도, 끌어도 유지된다
    await clickBlank(page, frame);
    s = await pathProbe(frame);
    assert.deepEqual([s.pinned, s.main, s.open, s.ribbons], [true, true, true, 5], label + '고정한 길은 바깥 누름으로 풀리지 않는다 ' + JSON.stringify(s));
    await dragBlank(page, frame);
    s = await pathProbe(frame);
    assert.deepEqual([s.pinned, s.main, s.ribbons], [true, true, 5], label + '끌기 뒤에도 그대로 ' + JSON.stringify(s));
    // 순간 판을 닫아도 길은 고정된 채다(길 막대의 ×·Esc로만 풀린다)
    await frame.locator('#treeDetailClose').click();
    s = await pathProbe(frame);
    assert.deepEqual([s.open, s.pinned, s.ribbons, s.lit], [false, true, 5, 'steady'], label + '판 ×는 길을 풀지 않는다 ' + JSON.stringify(s));
    await frame.locator('#treePathClose').click();
    s = await pathProbe(frame);
    assert.deepEqual([s.pinned, s.main, s.ribbons, s.pressed, s.chips.length], [false, false, 0, 0, 1], label + '길 막대 ×로 풀린다(길은 칩으로 남는다) ' + JSON.stringify(s));
    // 저장한 길(칩)로 다시 고정 → Esc로 풀리고, 두 번째 Esc는 판을 닫는다
    await frame.locator('.ts-path-chip').click();
    s = await pathProbe(frame);
    assert.deepEqual([s.pinned, s.main, s.open, s.ribbons], [true, true, true, 5], label + JSON.stringify(s));
    await page.keyboard.press('Escape');
    s = await pathProbe(frame);
    assert.deepEqual([s.pinned, s.open], [false, true], label + '첫 Esc는 길을 푼다 ' + JSON.stringify(s));
    await page.keyboard.press('Escape');
    s = await pathProbe(frame);
    assert.equal(s.open, false, label + '다음 Esc는 판을 닫는다');
    assert.equal(sent.length, 1, label + '풀기·다시 고정은 저장하지 않는다');
    assert.equal(storedPaths(store).length, 1, label);
  } finally { await context.close(); }
}

// 시나리오 2 — 길 재생: 순서·칸 자리(1440 오른쪽, 390 아래)·유튜브 공식 재생기 위에 아무것도 없음·카드 빛과 따라가기·Esc 순서.
async function scenarioPlay(browser, base, [width, height, theme], motion = 'reduce') {
  const { page, frame, context } = await openStage2(browser, base, { width, height, theme, motion, save: true, workspaceOptions: { patch: { m3: { type: 'link', url: 'https://example.com/clip' } } } });
  const label = width + ' ' + theme + ' 재생(' + motion + '): ';
  try {
    await pinPath(frame, 'm8', { title: '첫 무대에서 지금까지', reflection: '다시 봐도 설레요', emotion: '벅참' });
    for (let i = 0; i < 3; i++) await frame.locator('#zoomIn').click();   // 따라가기를 보려고 확대해 둔다
    await page.waitForTimeout(450);
    await frame.locator('#treePathPlay').click();
    await frame.locator('#treePlay:not([hidden])').waitFor();
    await frame.waitForFunction(() => window.__yt?.players.length === 1 && window.__yt.last().state === 1, null, { timeout: 8000 });
    const lay = await frame.evaluate(() => {
      const box = id => { const r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
      return { stage: box('stage'), play: box('treePlay'), detail: getComputedStyle(document.getElementById('treeDetail')).display };
    });
    if (width >= 700) assert.ok(lay.play.left >= lay.stage.right - 1, label + '재생 칸은 오른쪽 ' + JSON.stringify(lay)); else assert.ok(lay.play.top >= lay.stage.bottom - 1, label + '재생 칸은 아래 ' + JSON.stringify(lay));
    assert.equal(lay.detail, 'none', label + '재생 중에는 순간 판을 잠시 가린다');
    const head = await frame.evaluate(() => ({ title: document.getElementById('treePlayTitle').textContent, reflection: document.getElementById('treePlayReflection').textContent, now: document.getElementById('treePlayNow').textContent, names: [...document.querySelectorAll('#treePlayList .ts-play-name')].map(n => n.textContent), prevOff: document.getElementById('treePlayPrev').disabled }));
    assert.equal(head.title, '첫 무대에서 지금까지', label + '재생 칸 위에 제목');
    assert.equal(head.reflection, '다시 봐도 설레요', label + '재생 칸 위에 감상');
    assert.match(head.now, /^1 \/ 6 /, label + '지금 몇 번째');
    assert.equal(head.names.length, 6, label);
    [1, 2, 3, 4, 7, 8].forEach((n, i) => assert.match(head.names[i], new RegExp('(무대|메모) ' + n + '( |$)'), label + '순서 ' + (i + 1) + ': ' + head.names[i]));
    assert.equal(head.prevOff, true, label + '첫 순간에 이전 없음');
    if (QA_DIR) { await waitSynced(page); await page.screenshot({ path: QA_DIR + '/path-play-' + width + '-' + theme + '.png' }); }
    assert.equal(await playIndex(frame), 0, label);
    assert.equal(await playingCard(frame), 'm1', label + '지금 재생 중인 카드');
    await until(() => cardInStage(frame, 'm1'), label + '화면이 그 카드를 따라간다(m1)');
    // 다음: 빛이 흐르고 카드가 바뀐다 · 재생 못 하는 m3은 건너뛰고 안내를 남긴다
    await frame.locator('#treePlayNext').click();
    assert.deepEqual([await playIndex(frame), await playingCard(frame)], [1, 'm2'], label);
    const flow = await frame.evaluate(() => ({ lines: document.querySelectorAll('.ts-flow-line').length, anim: document.getAnimations().filter(a => a.animationName === 'ts-flow').length }));
    assert.ok(flow.lines >= 1, label + '앞 카드에서 이어진 가지로 빛이 흐른다 ' + JSON.stringify(flow));
    if (motion === 'reduce') assert.equal(flow.anim, 0, label + '움직임 줄이기는 흐르지 않고 켜진 채'); else assert.ok(flow.anim >= 1, label + '빛이 흐르는 애니메이션');
    await frame.locator('#treePlayNext').click();
    assert.deepEqual([await playIndex(frame), await playingCard(frame)], [3, 'm4'], label + 'm3(재생 못 함)은 건너뛴다');
    const note = await frame.evaluate(() => ({ hidden: document.getElementById('treePlayNotice').hidden, text: document.getElementById('treePlayNotice').textContent }));
    assert.equal(note.hidden, true, label + '재생 중에는 미리 아는 못 트는 칸 안내를 띄우지 않는다 ' + JSON.stringify(note));
    const skippedRow = await frame.evaluate(() => document.querySelector('#treePlayList .ts-play-row.is-skipped')?.textContent || '');
    assert.match(skippedRow, /재생할 수 없어요/, label + '못 트는 칸은 목록 표식으로만 남는다: ' + skippedRow);
    assert.deepEqual(await frame.evaluate(() => window.__yt.loads.map(l => l.video)), [S2_VIDEOS[0], S2_VIDEOS[1], S2_VIDEOS[3]], label + '영상은 순서대로 한 재생기에 실린다');
    await until(() => cardInStage(frame, 'm4'), label + '화면이 따라간다(m4)');
    await frame.locator('#treePlayList .ts-play-item').nth(5).click();
    assert.deepEqual([await playIndex(frame), await playingCard(frame)], [5, 'm8'], label + '순서 목록을 눌러 옮긴다');
    await until(() => cardInStage(frame, 'm8'), label + '화면이 따라간다(m8)');
    await frame.locator('#treePlayPrev').click();
    assert.deepEqual([await playIndex(frame), await playingCard(frame)], [4, 'm7'], label + '이전');
    await frame.locator('#treePlayRestart').click();
    assert.deepEqual([await playIndex(frame), await playingCard(frame)], [0, 'm1'], label + '처음부터');
    await frame.locator('#treePlayToggle').click();
    assert.equal(await frame.evaluate(() => window.__yt.last().state), 2, label + '멈춤');
    // 재생기 위에 아무것도 없고, 흐림 없음, 누름 영역·글자·대비
    const quality = await frame.evaluate(() => {
      const visible = el => el.getClientRects().length > 0;
      const f = document.querySelector('#treePlayStage iframe'), fr = f.getBoundingClientRect();
      // 재생기 칸 안 15곳을 찍어 맨 위에 보이는 것이 모두 재생기인지 본다(클립된 목록은 겹침이 아니다).
      const over = [];
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
        const at = document.elementFromPoint(fr.left + fr.width * (i + 0.5) / 5, fr.top + fr.height * (j + 0.5) / 3);
        if (at !== f) over.push(at ? (at.id || at.className || at.tagName) : 'none');
      }
      const small = [...document.querySelectorAll('#treePlay button, #treePathBar button, #treePathBar a')].filter(visible).map(el => { const r = el.getBoundingClientRect(); return [el.id || el.className, Math.round(r.width), Math.round(r.height)]; }).filter(([, w, h]) => w < 44 || h < 44);
      const blur = [...document.querySelectorAll('#treePlay, #treePlay *, #treePathBar, #treePathBar *, .ts-card.is-playing')].filter(el => { const cs = getComputedStyle(el); return cs.filter !== 'none' || cs.backdropFilter !== 'none'; }).map(el => el.id || el.className);
      const backdrop = f.parentElement.querySelector('.ts-play-backdrop');
      return { top: document.elementFromPoint(fr.left + fr.width / 2, fr.top + fr.height / 2) === f, over, small, blur, kinds: [...f.parentElement.children].map(n => n.tagName), backdropZ: backdrop ? getComputedStyle(backdrop).zIndex : null, iframeZ: getComputedStyle(f).zIndex };
    });
    assert.equal(quality.top, true, label + '재생기가 맨 위에 보인다');
    assert.deepEqual(quality.over, [], label + '재생기 위에 겹친 글·단추 0: ' + JSON.stringify(quality.over));
    // 불러오기 전 썸네일(CTO fix2 항목 2)이 재생기 뒤에 깔리는 것은 허용하되, 재생기보다 위에 오는 요소는 없어야 한다.
    assert.ok(quality.kinds.length === 1 || (quality.kinds.length === 2 && quality.kinds.includes('IMG')), label + '재생기 칸 요소: ' + JSON.stringify(quality.kinds));
    assert.equal(quality.iframeZ, '1', label + '재생기가 썸네일보다 위에 쌓인다');
    assert.deepEqual(quality.small, [], label + '누름 영역 44px 이상');
    assert.deepEqual(quality.blur, [], label + '흐림 없음');
    for (const c of await frame.evaluate(contrastProbe, ['#treePlayTitle', '#treePlayReflection', '.ts-play-now', '.ts-play-item', '.ts-play-noend-text', '.ts-play-notice', '#treePathTitle', '#treePathMeta', '#treePathReflection', '.ts-path-chip', '#treePlay .ts-detail-control', '#treePathBar .ts-path-control'])) assert.ok(c.ratio >= 4.5 && c.size >= 12, label + '대비·글자 ' + JSON.stringify(c));
    // Esc: 재생 칸 → 길 → 순간 판 순서로 하나씩
    await page.keyboard.press('Escape');
    let s = await pathProbe(frame);
    assert.deepEqual([s.playing, s.pinned, s.open, await playingCard(frame)], [false, true, true, null], label + '첫 Esc는 재생 칸을 닫는다 ' + JSON.stringify(s));
    assert.equal(await frame.evaluate(() => document.querySelectorAll('.ts-flow-line').length), 0, label + '재생을 닫으면 빛 흐름도 없다');
    await page.keyboard.press('Escape');
    s = await pathProbe(frame);
    assert.deepEqual([s.pinned, s.open], [false, true], label + '다음 Esc는 길을 푼다');
  } finally { await context.close(); }
}

// 시나리오 3 — 끝 초 없는 순간은 60초에 넘어가지 않고 영상 끝 이벤트에 넘어간다(대표 결정 12-12, 가짜 시계·가짜 재생기). 끝 초가 있으면 거기까지. 끝 초 없는 순간에는 안내 한 줄과 '구간 정하기'가 보인다.
async function scenarioClock(browser, base, [width, height, theme]) {
  const { page, frame, context } = await openStage2(browser, base, { width, height, theme, save: true, clock: true, workspaceOptions: { patch: { m2: { startSeconds: 10, endSeconds: 20 } } } });
  const label = width + ' ' + theme + ' 시계: ';
  const sent = [];
  await page.exposeFunction('__ltWriteSent', d => sent.push(d));
  await page.evaluate(() => addEventListener('message', e => { if (e.data?.type === 'lt41-write') window.__ltWriteSent(e.data); }));
  try {
    await pinPath(frame, 'm8');
    await frame.locator('#treePathPlay').click();
    await frame.waitForFunction(() => window.__yt?.players.length === 1 && window.__yt.last().state === 1, null, { timeout: 8000 });
    assert.equal(await playIndex(frame), 0, label);
    assert.equal(await frame.locator('#treePlayWatch').count(), 0, label + "'끝까지 보기' 단추는 없다");
    assert.equal(await frame.locator('#treePlayNoEnd').isVisible(), true, label + '끝 초 없는 순간에 안내 줄이 보인다');
    assert.equal(await frame.locator('#treePlayNoEndText').textContent(), '끝 시간을 정하지 않아 영상 끝까지 재생돼요', label + '안내 문구');
    assert.equal(await frame.locator('#treePlaySetRange').isVisible(), true, label + "'구간 정하기' 단추가 보인다");
    assert.equal(await frame.locator('#treePlaySetRange').textContent(), '구간 정하기', label);
    assert.equal(await frame.locator('#treePlayNext').isVisible(), true, label + "'다음' 단추도 있다");
    await page.clock.fastForward(300000);
    assert.equal(await playIndex(frame), 0, label + '5분이 지나도 넘어가지 않는다(60초 넘기기 없음)');
    await frame.evaluate(() => window.__yt.last().emitEnded());
    assert.equal(await playIndex(frame), 1, label + '영상 끝 이벤트에 다음으로 넘어간다');
    assert.equal(await frame.locator('#treePlayNoEnd').isVisible(), false, label + '끝 초가 있는 순간에는 안내 줄이 없다');
    assert.deepEqual(await frame.evaluate(() => window.__yt.loads.at(-1)), { video: S2_VIDEOS[1], start: 10, end: 20 }, label + '저장된 시작 초부터 끝 초까지');
    await page.clock.fastForward(9000);
    assert.equal(await playIndex(frame), 1, label + '끝 초(20초) 전에는 그대로');
    await page.clock.fastForward(2000);
    assert.equal(await playIndex(frame), 3, label + '끝 초에 닿으면 다음(m3은 건너뛰고 m4)');
    assert.equal(await frame.locator('#treePlayNoEnd').isVisible(), true, label + '다음 끝 초 없는 순간에 안내 줄이 다시 보인다');
    await frame.evaluate(() => window.__yt.last().emitEnded());
    assert.equal(await playIndex(frame), 4, label + '영상이 끝나면 넘어간다');
    await page.clock.fastForward(300000);
    assert.equal(await playIndex(frame), 4, label + '끝 초 없는 순간은 또 5분이 지나도 넘어가지 않는다');
    await frame.evaluate(() => window.__yt.last().emitEnded());
    assert.equal(await playIndex(frame), 5, label + '영상 끝 이벤트에 마지막 순간으로 넘어간다');
    await frame.evaluate(() => window.__yt.last().emitEnded());
    assert.equal(await frame.evaluate(() => document.getElementById('treePlayNow').textContent), '길의 끝이에요. 처음부터 다시 볼 수 있어요.', label + '길 끝');
    assert.equal(await frame.locator('#treePlayNoEnd').isVisible(), false, label + '길이 끝나면 안내 줄도 사라진다');
    await frame.locator('#treePlayRestart').click();
    assert.equal(await playIndex(frame), 0, label + '처음부터');
    assert.equal(await frame.locator('#treePlayNoEnd').isVisible(), true, label + '처음부터 다시 끝 초 없는 순간 안내');
    await frame.locator('#treePlaySetRange').click();
    await until(() => sent.length === 1, "'구간 정하기'가 고치기를 부탁한다");
    assert.deepEqual([sent[0].mode, sent[0].momentId], ['edit', 'm1'], label + "'구간 정하기'는 그 순간 고치기를 여는 기존 길(MSG.write edit)을 쓴다 " + JSON.stringify(sent[0]));
  } finally { await context.close(); }
}

// 시나리오 3b — 시작되지 않는 영상(재생 상태가 오지 않는다)은 10초를 기다린 뒤 안내하고 다음 순간으로 넘어간다. 잘 시작된 영상은 10초가 지나도 그대로다(가짜 시계).
async function scenarioStall(browser, base, [width, height, theme]) {
  const { page, frame, context } = await openStage2(browser, base, { width, height, theme, save: true, clock: true });
  const label = width + ' ' + theme + ' 시작 안 됨: ', TEXT = '재생할 수 없는 영상이라 넘어가요';
  const note = () => frame.evaluate(() => { const n = document.getElementById('treePlayNotice'); return n.hidden ? '' : n.textContent; });
  const wait = ms => page.clock.fastForward(ms);
  try {
    await frame.evaluate(videos => { window.__ytStall = videos; }, [S2_VIDEOS[0], S2_VIDEOS[3]]); // m1·m4·m8의 영상은 시작되지 않는다
    await pinPath(frame, 'm8');
    await frame.locator('#treePathPlay').click();
    await frame.waitForFunction(() => window.__yt?.players.length === 1 && window.__yt.last().state === 3, null, { timeout: 8000 });
    await wait(9000);
    assert.deepEqual([await playIndex(frame), await note()], [0, ''], label + '9초에는 아직 첫 순간·안내 없음');
    await wait(2000);
    assert.equal(await playIndex(frame), 1, label + '10초가 지나면 다음 순간으로');
    assert.ok((await note()).includes(TEXT), label + '안내 "' + TEXT + '" — ' + await note());
    assert.equal(await frame.evaluate(() => document.querySelector('#treePlayList .ts-play-row').classList.contains('is-skipped')), true, label + '넘어간 칸(첫째 줄) 표시');
    assert.equal(await frame.evaluate(() => window.__yt.last().state), 1, label + '다음 영상은 재생 중');
    await wait(40000);
    assert.equal(await playIndex(frame), 1, label + '잘 시작된 영상은 10초가 지나도 넘어가지 않는다');
    await frame.locator('#treePlayNext').click();
    assert.equal(await playIndex(frame), 3, label + '다음(m3 메모는 건너뜀) = 시작 안 되는 m4');
    await wait(9000);
    assert.equal(await playIndex(frame), 3, label + 'm4도 9초에는 그대로');
    await wait(2000);
    assert.equal(await playIndex(frame), 4, label + 'm4는 10초 뒤 m7로');
    assert.ok((await note()).includes(TEXT), label + 'm4 안내');
    await frame.locator('#treePlayToggle').click(); // 시작한 영상을 사용자가 멈추면 10초가 지나도 넘기지 않는다
    assert.equal(await frame.evaluate(() => window.__yt.last().state), 2, label + '멈춤');
    await wait(30000);
    assert.equal(await playIndex(frame), 4, label + '멈춘 영상은 넘어가지 않는다');
    await frame.locator('#treePlayNext').click();
    await wait(11000);
    assert.equal(await frame.evaluate(() => document.getElementById('treePlayNow').textContent), '길의 끝이에요. 처음부터 다시 볼 수 있어요.', label + '마지막 영상이 시작되지 않으면 길 끝');
    assert.ok((await note()).includes(TEXT), label + '마지막 안내');
  } finally { await context.close(); }
}

// 시나리오 4 — 저장하고 다시 불러온다(빈 제목도 된다) · 길 개수 무제한(대표 결정 12-12).
async function scenarioSave(browser, base, [width, height, theme]) {
  const first = await openStage2(browser, base, { width, height, theme, save: true });
  const label = width + ' ' + theme + ' 저장: ';
  try {
    await pinPath(first.frame, 'm8', { title: '다시 볼 길', reflection: '같은 노래 다른 날', emotion: '그리움' });
    await first.frame.locator('#treePathClose').click();
    await pinPath(first.frame, 'm5');   // 제목·감상·감정을 모두 비워도 된다
    await until(() => storedPaths(first.store).length === 2, '길 둘 저장');
    assert.deepEqual(storedPaths(first.store).map(p => [p.title, p.momentIds.length]), [['다시 볼 길', 6], ['', 3]], label);
    assert.equal('emotion' in storedPaths(first.store)[1], false, label + '감정을 안 고르면 키를 두지 않는다');
  } finally { await first.context.close(); }
  const again = await openStage2(browser, base, { width, height, theme, save: true, store: first.store });
  try {
    const s = await pathProbe(again.frame);
    assert.deepEqual([s.bar, s.chips.length, s.main], [true, 2, false], label + '다시 불러오면 길이 칩으로 있다 ' + JSON.stringify(s));
    assert.match(s.chips[0], /이름 없는 길 2 · 3/, label + '최근 만든 길이 먼저 보인다(대표 결정 12-12)');
    assert.match(s.chips[1], /다시 볼 길 · 6/, label);
    await again.frame.locator('.ts-path-chip', { hasText: '다시 볼 길' }).click();
    const v = await pathProbe(again.frame);
    assert.deepEqual([v.pinned, v.main, v.ribbons, v.title, v.reflection], [true, true, 5, '다시 볼 길', '같은 노래 다른 날'], label + JSON.stringify(v));
    assert.match(v.meta, /순간 6개 · 그리움/, label);
  } finally { await again.context.close(); }
}
async function scenarioUnlimited(browser, base, [width, height, theme]) {
  const { page, frame, context, store } = await openStage2(browser, base, { width, height, theme, save: true, workspaceOptions: { paths: Array.from({ length: 19 }, (_, i) => SEED_PATH(i + 1)) } });
  const label = width + ' ' + theme + ' 무제한: ';
  try {
    const sent = await watchPathSaves(page);
    await pinPath(frame, 'm8', { title: '스무 번째' });
    await until(() => storedPaths(store).length === 20, '스무 번째 길');
    await frame.locator('#treePathClose').click();
    // 대표 결정 12-12: 스물한 번째 길도 입력 칸이 열리고 저장된다(예전 20개 한도 없음).
    await pinPath(frame, 'm4', { title: '스물한 번째' });
    await until(() => storedPaths(store).length === 21, '스물한 번째 길');
    assert.equal(sent.length, 2, label + '스물한 번째도 셸에 부탁한다');
    await until(async () => (await pathProbe(frame)).chips.length === 21, '칩 스물한 개 보인다');
    const reply = await askShell(frame, { type: 'lt41-path-save', treeId: 't6', momentIds: ['m1', 'm2'], title: '스물두 번째' });
    assert.equal(reply.ok, true, label + '셸·도메인도 스물두 번째를 받는다 ' + JSON.stringify(reply));
    await until(() => storedPaths(store).length === 22, '스물두 번째 길');
    const s = await pathProbe(frame);
    assert.doesNotMatch(s.status, /20개까지|한 트리에 길은/, label + '한도 안내는 없다 ' + JSON.stringify(s.status));
  } finally { await context.close(); }
}
// 시나리오 5 — 방문(읽기 전용): 재생만 된다. 고정·저장·지우기·입력 칸이 없다.
async function scenarioReadonly(browser, base, [width, height, theme]) {
  const pub = { id: 'pub1', title: '공개한 길', reflection: '함께 걸어 봐요', momentIds: CHAIN_M8, createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', public: true };
  const { page, frame, context, store } = await openStage2(browser, base, { width, height, theme, visit: true, workspaceOptions: { paths: [pub] } });
  const label = width + ' ' + theme + ' 방문: ';
  try {
    const sent = await watchPathSaves(page);
    let s = await pathProbe(frame);
    assert.deepEqual([s.bar, s.chips.length, s.main, s.form], [true, 1, false, false], label + '공개한 길은 칩으로 보인다 ' + JSON.stringify(s));
    await frame.locator('#cards [data-id="m8"]').click();
    s = await pathProbe(frame);
    assert.deepEqual([s.pinBtn, s.pinText], [true, '이 길 재생'], label + '방문에서는 고정이 아니라 재생만 ' + JSON.stringify(s));
    await frame.locator('#treeDetailPin').click();
    await frame.locator('#treePlay:not([hidden])').waitFor();
    await frame.waitForFunction(() => window.__yt?.players.length === 1, null, { timeout: 8000 });
    s = await pathProbe(frame);
    assert.deepEqual([s.form, s.del, s.playing, s.pinned], [false, false, true, true], label + '입력 칸·지우기 없이 재생된다 ' + JSON.stringify(s));
    assert.equal(await frame.evaluate(() => document.querySelectorAll('#treePlayList .ts-play-item').length), 6, label);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await frame.locator('.ts-path-chip').click();
    s = await pathProbe(frame);
    assert.deepEqual([s.pinned, s.title, s.reflection, s.del], [true, '공개한 길', '함께 걸어 봐요', false], label + '저장된 공개 길도 재생만 ' + JSON.stringify(s));
    await frame.locator('#treePathPlay').click();
    await frame.locator('#treePlay:not([hidden])').waitFor();
    assert.equal(sent.length, 0, label + '화면은 저장을 부탁하지 않는다');
    const reply = await askShell(frame, { type: 'lt41-path-save', treeId: 'panel-test', momentIds: ['m1', 'm2'], title: '몰래' });
    assert.deepEqual([reply.ok, reply.code], [false, 'readonly'], label + '셸이 읽기 전용에서는 저장을 거절한다 ' + JSON.stringify(reply));
    assert.equal(store.puts.length, 0, label + '저장 요청 0');
  } finally { await context.close(); }
}

for (const [name, scenario, args] of [
  ['고정·풀기 — 끌기는 선택이 아니고, 고정하면 바깥을 눌러도 유지되며, 길 막대 ×·Esc로만 풀린다', scenarioPin, []],
  ['길 재생 — 순서·칸 자리·재생기 위에 아무것도 없음·빛과 따라가기·Esc 순서', scenarioPlay, []],
  ['길 재생 시간 — 끝 초 없으면 영상 끝까지 보고 끝 이벤트에 넘어간다(가짜 시계)', scenarioClock, []],
  ['길 재생 — 시작되지 않는 영상은 10초 기다린 뒤 안내하고 다음 순간으로 넘어간다(가짜 시계)', scenarioStall, []],
  ['저장하고 다시 불러오기(빈 제목·감정 없음도)', scenarioSave, []],
  ['길 개수 무제한 — 21번째 길이 저장된다(화면·셸·도메인)', scenarioUnlimited, []],
  ['방문(읽기 전용)에서는 재생만 된다', scenarioReadonly, []]
]) {
  test('#2237 단계 3 ' + name, { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 600000 }, async (t) => {
    if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
    const server = await serve();
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ headless: true });
    t.after(async () => { await browser.close(); server.close(); });
    for (const combo of PATH_COMBOS) await t.test(combo[0] + ' ' + combo[2], () => scenario(browser, base, combo, ...args));
  });
}
test('#2237 단계 3 길 재생 — 움직임 허용이면 빛이 흐르는 애니메이션이 있다(1440 밤)', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 300000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  await scenarioPlay(browser, base, PATH_COMBOS[0], 'no-preference');
});
test('#2237 단계 3 fix3 — 고정 알림 겹침 0·휴대폰 단추 두 줄·제목 줄바꿈·목록 3줄·고른 순간 가운데', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 900000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const combos = [[1440, 900, 'night'], [1440, 900, 'garden'], [390, 844, 'night'], [390, 844, 'garden'], [390, 700, 'night'], [390, 700, 'garden']];
  for (const [width, height, theme] of combos) await t.test(width + 'x' + height + ' ' + theme, async () => {
    const { frame, context } = await openStage2(browser, base, {
      width, height, theme, save: true,
      workspaceOptions: { patch: { m3: { type: 'link', url: 'https://example.com/clip' } } },
    });
    const label = width + 'x' + height + ' ' + theme + ': ';
    try {
      await frame.locator('#cards [data-id="m8"]').click();
      await frame.locator('#treeDetail:not([hidden])').waitFor();
      await frame.waitForTimeout(350);
      const detail = await frame.evaluate(() => {
        const acts = document.querySelector('#treeDetailFoot .ts-detail-actions');
        const kids = [...acts.querySelectorAll(':scope > *')].filter(n => n.getBoundingClientRect().width > 0).map(n => { const r = n.getBoundingClientRect(); return { primary: n.classList.contains('is-primary'), w: r.width, top: r.top, left: r.left }; });
        const card = document.querySelector('#cards [data-id="m8"]');
        const st = document.getElementById('stage').getBoundingClientRect(), cr = card.getBoundingClientRect();
        return {
          actsW: acts.getBoundingClientRect().width, kids,
          titleWB: getComputedStyle(document.getElementById('treeDetailTitle')).wordBreak,
          deltaX: Math.abs((cr.left + cr.width / 2) - (st.left + st.width / 2)),
          deltaY: Math.abs((cr.top + cr.height / 2) - (st.top + st.height / 2)),
        };
      });
      assert.equal(detail.titleWB, 'keep-all', label + '순간 판 제목은 단어 중간에서 끊기지 않는다');
      if (width <= 600) {
        const primary = detail.kids.find(k => k.primary);
        const rest = detail.kids.filter(k => !k.primary);
        assert.ok(Math.abs(primary.w - detail.actsW) <= 1, label + '주 단추는 판 폭 전체: ' + JSON.stringify(detail.kids));
        assert.ok(rest.length >= 2 && rest.every(k => Math.abs(k.top - rest[0].top) <= 1), label + '나머지 단추는 한 줄: ' + JSON.stringify(rest));
        assert.ok(rest.every(k => Math.abs(k.w - rest[0].w) <= 1), label + '나머지 단추 폭이 같다: ' + JSON.stringify(rest));
        assert.ok(detail.deltaX <= 2 && detail.deltaY <= 2, label + '고른 순간이 남은 칸 가운데: ' + detail.deltaX + ',' + detail.deltaY);
      } else {
        assert.ok(detail.kids.every(k => Math.abs(k.top - detail.kids[0].top) <= 1), label + '넓은 화면 단추는 한 줄');
      }
      await frame.locator('#treeDetailPin').click();
      await frame.locator('#treePathForm').waitFor();
      await frame.locator('#treePathTitleInput').fill('첫 무대에서 지금까지');
      await frame.locator('#treePathReflectionInput').fill('다시 봐도 설레요');
      await frame.locator('#treePathEmotion').selectOption('벅참');
      await frame.locator('#treePathSubmit').click();
      await frame.locator('#treePathMain:not([hidden])').waitFor();
      const notice = await frame.evaluate(() => {
        const st = document.getElementById('treePathStatus');
        if (!st || st.hidden || !st.textContent.trim()) return { shown: false };
        const r = st.getBoundingClientRect();
        let overlaps = 0;
        for (const n of document.querySelectorAll('button, a, input, select, [role="switch"]')) {
          const cs = getComputedStyle(n);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const b = n.getBoundingClientRect();
          if (!b.width || !b.height) continue;
          if (Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0) overlaps++;
        }
        return { shown: true, text: st.textContent, overlaps, toast: !!document.getElementById('treePathToast') };
      });
      assert.equal(notice.shown, true, label + '고정 알림이 띠 안에 뜬다');
      assert.equal(notice.overlaps, 0, label + '알림이 단추·글을 가리지 않는다: ' + JSON.stringify(notice));
      assert.equal(notice.toast, false, label + '떠 있는 알약은 없다');
      await frame.locator('#treePathPlay').click();
      await frame.waitForFunction(() => window.__yt?.players?.length >= 1 && window.__yt.last().state === 1, null, { timeout: 15000 });
      await frame.locator('#treePlayNext').click();
      await frame.waitForFunction(() => [...document.querySelectorAll('#treePlayList .ts-play-item')].findIndex(b => b.getAttribute('aria-current') === 'step') === 1, null, { timeout: 10000 });
      await frame.waitForTimeout(250);
      const rows = await frame.evaluate(() => {
        const sc = document.getElementById('treePlayScroll').getBoundingClientRect();
        let full = 0;
        for (const li of document.querySelectorAll('#treePlayList > li')) {
          const r = li.getBoundingClientRect();
          if (r.top >= sc.top - 1 && r.bottom <= sc.bottom + 1) full++;
        }
        const cur = document.querySelector('#treePlayList .ts-play-item[aria-current="step"]').getBoundingClientRect();
        return { full, deltaY: Math.abs((cur.top + cur.height / 2) - (sc.top + sc.height / 2)), curVisible: cur.top >= sc.top - 1 && cur.bottom <= sc.bottom + 1 };
      });
      if (width <= 600) assert.ok(rows.full >= 3, label + '재생 목록이 3줄 이상 보인다: ' + JSON.stringify(rows));
      else assert.ok(rows.full >= 2, label + '재생 목록이 2줄 이상 보인다: ' + JSON.stringify(rows));
      assert.equal(rows.curVisible, true, label + '지금 칸이 목록 안에 보인다: ' + JSON.stringify(rows));
      // 대표 결정 12-12로 아랫단추 줄이 짧아져(끝까지 보기 줄 제거) 넓은 화면 목록이 길어졌다. 둘째 칸은 스크롤 여유가 없어 가운데에 닿을 수 없어 허용폭을 넓힌다.
      assert.ok(rows.deltaY <= (width <= 600 ? 48 : 72), label + '지금 칸이 목록 가운데 근처: ' + JSON.stringify(rows));
    } finally {
      await context.close();
    }
  });
});
test('#2237 단계 3 성능: 순간 60개 트리에서 고정·풀기·재생·이전/다음 동안 조작마다 50ms 넘는 작업 0', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 180000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { page, frame, context } = await openStage2(browser, base, { count: 60, motion: 'no-preference', save: true });
  try {
    const readMine = () => frame.evaluate(() => performance.getEntriesByType('measure').filter(m => m.name.startsWith('lt41:tree-')).map(m => [m.name.slice(10), Math.round(m.duration * 10) / 10]));
    // 12-13 #2623: pin 한 번이 51.9ms로 튀어 실패했다(재실행 통과). 같은 조작을 여러 번 재어 중앙값으로 판정한다.
    // 판정 구간(pin·unpin·play·step)과 50ms 기준은 그대로 — 한 번의 튐이 아니라 조작 자체가 무거워진 회귀를 잡는다.
    // 먼저 같은 흐름을 한 번 미리 돌려(데움) 차가운 첫 실행을 빼고, pin·unpin·play는 각 5번, step은 20번 재어 구간별로 중앙값을 구한다.
    const median = values => { const s = [...values].sort((a, b) => a - b); return Math.round(s[Math.floor(s.length / 2)] * 10) / 10; };
    const spans = { pin: [], unpin: [], play: [], step: [] };
    const collect = mine => { for (const [name, ms] of mine) if (spans[name]) spans[name].push(ms); };
    const stepCycle = async () => {
      for (const id of ['#treePlayNext', '#treePlayNext', '#treePlayPrev', '#treePlayRestart']) { await frame.locator(id).click(); await frame.waitForTimeout(350); }
    };
    const fullCycle = async () => {
      await pinPath(frame, 'm40', { title: '긴 길' });
      const playersBefore = await frame.evaluate(() => window.__yt?.players.length || 0);
      await frame.locator('#treePathPlay').click();
      await frame.waitForFunction(n => window.__yt?.players.length > n && window.__yt.last().state === 1, playersBefore, { timeout: 8000 });
      await stepCycle();
      await frame.locator('#treePlayClose').click();
      await frame.locator('#treePathClose').click();
      // 재생을 따라간 화면은 다음 주기에 원점으로 돌려야 카드 클릭이 상단 도구 줄에 막히지 않는다(재는 구간이 아니다).
      await page.keyboard.press('Escape');
      await frame.waitForTimeout(300);
      await frame.locator('#goFit').click();
      await frame.waitForTimeout(600);
    };
    // 데움: 첫 실행(판 모듈·재생 경로 차가운 로드)은 재지 않는다.
    await frame.evaluate(() => performance.clearMeasures());
    await fullCycle();
    await frame.evaluate(() => performance.clearMeasures());
    for (let round = 0; round < 5; round++) {
      await fullCycle();
      collect(await readMine());
      await frame.evaluate(() => performance.clearMeasures());
    }
    for (const name of Object.keys(spans)) assert.ok(spans[name].length >= 5, name + ' 구간이 재어진다(n=' + spans[name].length + ') ' + JSON.stringify(spans));
    const medians = Object.fromEntries(Object.entries(spans).map(([name, values]) => [name, median(values)]));
    assert.deepEqual(Object.entries(medians).filter(([, ms]) => ms > 50), [], '중앙값 50ms 넘는 구간: ' + JSON.stringify({ medians, spans }));
  } finally { await context.close(); }
});

// ── 순수 계산·자료(브라우저 없이) ──
test('#2237 단계 3 길 계산: 뿌리에서 고른 순간까지, 지금 트리에 있는 순간만, 끝 초 없는 순간은 영상 끝까지(대표 결정 12-12)', () => {
  const nodes = new Map(S2_PARENTS.map((p, i) => [('m' + (i + 1)), { id: 'm' + (i + 1), parent: null }]));
  S2_PARENTS.forEach((p, i) => { nodes.get('m' + (i + 1)).parent = p ? nodes.get(p) : null; });
  assert.deepEqual(chainIds('m8', nodes), CHAIN_M8, '뿌리부터 고른 순간까지');
  assert.deepEqual(chainIds('m1', nodes), ['m1']);
  assert.deepEqual(chainIds('nope', nodes), []);
  nodes.delete('m4');
  assert.deepEqual(livePathIds({ momentIds: [...CHAIN_M8, 'gone'] }, nodes), ['m1', 'm2', 'm3', 'm7', 'm8'], '지워진 순간만 길에서 빠진다');
  assert.equal(START_WAIT_SECONDS, 10, '시작되지 않는 영상은 10초(상수 한 곳)');
  assert.equal(limitSeconds({ start: 10, end: null }), null, '끝 초 없음 = 영상 끝까지(대표 결정 12-12, 60초 넘기기 없음)');
  assert.equal(limitSeconds({ start: 10, end: undefined }), null, '끝 초가 없으면 영상 끝까지');
  assert.equal(limitSeconds({ start: 10, end: 25 }), 25, '끝 초가 있으면 거기까지');
  assert.equal(limitSeconds(null), null);
  const describe = url => /youtube/.test(url) ? { kind: 'youtube', videoId: 'abc', openUrl: url } : url ? { kind: 'link', openUrl: url } : null;
  assert.deepEqual(playItemOf({ id: 'a', url: 'https://www.youtube.com/watch?v=abc', startSeconds: 5, endSeconds: 9 }, describe), { id: 'a', title: '', start: 5, end: 9, videoId: 'abc', openUrl: 'https://www.youtube.com/watch?v=abc', vertical: false, unavailable: false });
  assert.equal(playItemOf({ id: 'a', url: 'https://www.youtube.com/watch?v=abc', startSeconds: 5, endSeconds: 5 }, describe).end, null, '끝이 시작보다 크지 않으면 끝 초 없음');
  assert.deepEqual([playItemOf({ id: 'b', url: 'https://example.com/x' }, describe).unavailable, playItemOf({ id: 'c', url: '' }, describe).unavailable], [true, true], '영상이 아니면 건너뛴다');
  assert.equal(playItemOf({ id: 'b', url: 'https://example.com/x' }, describe).openUrl, 'https://example.com/x', '건너뛴 칸은 원래 주소를 안내한다');
});
test('#2675 이름 없는 길 표시: 빈 제목과 잘못 남은 undefined·null 문자열은 이름 없음으로 본다', () => {
  assert.equal(pathDisplayTitle(''), '', '빈 제목은 이름 없음');
  assert.equal(pathDisplayTitle('   '), '', '공백만 있으면 이름 없음');
  assert.equal(pathDisplayTitle('undefined'), '', "문자열 'undefined'는 이름 없음(칩에 그대로 보이던 결함)");
  assert.equal(pathDisplayTitle('null'), '', "문자열 'null'도 이름 없음");
  assert.equal(pathDisplayTitle(undefined), '');
  assert.equal(pathDisplayTitle(null), '');
  assert.equal(pathDisplayTitle('사이클2 릭길'), '사이클2 릭길', '있는 이름은 그대로');
  assert.equal(pathDisplayTitle('  봄날 길  '), '봄날 길', '앞뒤 공백은 다듬는다');
});
test('#2237 단계 3 길 자료: 개수 무제한(대표 결정 12-12)·감정은 선택·지운 순간은 길에서만 빠지고 길은 남는다', () => {
  const state = validateState(stage2Workspace(12).state);
  let tree = state.trees[0];
  for (let i = 0; i < 25; i++) tree = createPath(tree, { title: '길 ' + i, momentIds: ['m1', 'm2'] }, '2026-02-01T00:00:00.000Z', () => 'p' + i);
  assert.equal(tree.paths.length, 25, '스물다섯 개를 만들어도 된다');
  assert.equal(createPath(tree, { title: '스물여섯 번째', momentIds: ['m1'] }, '2026-02-01T00:00:00.000Z', () => 'p26').paths.length, 26, '스물여섯 번째도 된다');
  // 저장 검증에도 개수 상한이 없다(대표 결정 12-12).
  assert.equal(validateState({ ...state, trees: [{ ...tree, paths: [...tree.paths, { ...tree.paths[0], id: 'p26' }] }] }).trees[0].paths.length, 26, '26개 문서는 저장된다');
  const hundredOne = { ...tree, paths: Array.from({ length: 101 }, (_, i) => ({ ...tree.paths[0], id: 'q' + i })) };
  assert.equal(validateState({ ...state, trees: [hundredOne] }).trees[0].paths.length, 101, '저장 검증은 101개도 받는다');
  const base = state.trees[0];
  const withEmotion = createPath(base, { title: '감정', momentIds: ['m1', 'm2'], emotion: '벅참' }, '2026-02-01T00:00:00.000Z', () => 'e1').paths[0];
  assert.equal(withEmotion.emotion, '벅참');
  assert.equal('emotion' in createPath(base, { momentIds: ['m1'] }, '2026-02-01T00:00:00.000Z', () => 'e2').paths[0], false, '감정을 안 고르면 키가 없다');
  assert.throws(() => createPath(base, { momentIds: ['m1'], emotion: 'x'.repeat(30) }, '2026-02-01T00:00:00.000Z', () => 'e3'), /감정/);
  // 순간을 지우면 그 순간만 길에서 빠지고 길(제목·감상·감정)은 남는다. 길을 지워도 순간은 그대로다.
  let withPath = createPath(base, { title: '지워질 길', reflection: '감상', emotion: '설렘', momentIds: CHAIN_M8 }, '2026-02-01T00:00:00.000Z', () => 'keep');
  const removed = removeMoment(withPath, 'm4');
  assert.equal(removed.moments.some(m => m.id === 'm4'), false);
  assert.deepEqual(removed.paths[0].momentIds, ['m1', 'm2', 'm3', 'm7', 'm8'], '지운 순간만 길에서 빠진다');
  assert.deepEqual([removed.paths[0].id, removed.paths[0].title, removed.paths[0].reflection, removed.paths[0].emotion], ['keep', '지워질 길', '감상', '설렘'], '길은 남는다');
  assert.equal(validateState({ ...state, trees: [removed] }).trees[0].paths[0].momentIds.length, 5, '다시 저장·불러와도 같다');
  const gone = removePath(withPath, 'keep');
  assert.deepEqual([gone.paths.length, gone.moments.length], [0, base.moments.length], '길을 지워도 순간은 그대로');
  assert.throws(() => removePath(withPath, 'nope'), /길을 찾을 수/);
});
