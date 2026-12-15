// #2521 앞부분: 도우미 판 '이 트리 점검해 줘' — 규칙 검사 결과 카드와 각 고칠 단추가 기존 길을 여는지,
// 다 괜찮으면 '정리가 잘 되어 있어요' 한 줄이 나오는지.
// LT_TREE_CHECK_2521_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패). 창구는 helpers/assist-panel.mjs 가짜 답으로 대신한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {openAssist, assistWorkspace, tidyReply, moreVideosReply} from './helpers/assist-panel.mjs';

const REQUIRE = process.env.LT_TREE_CHECK_2521_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_TREE_CHECK_2521_REQUIRE=1 일 때 실행';

// 태그 없는 순간 11개, m2 아래로 긴 가지(13개), m2·m3 같은 영상 같은 구간 중복.
function messyWorkspace() {
  const patch = {};
  for (let i = 3; i <= 14; i++) patch['m' + i] = {parentId: 'm' + (i - 1)};
  patch.m2 = {parentId: 'm1', url: 'https://www.youtube.com/watch?v=vidA0000001', startSeconds: 30, endSeconds: 40};
  patch.m3 = {parentId: 'm2', url: 'https://www.youtube.com/watch?v=vidA0000001', startSeconds: 32, endSeconds: 44};
  return assistWorkspace({untagged: 11, tagged: 3, patch});
}

async function openTree(run) {
  const {page, frame} = run;
  await frame.waitForFunction(() => document.querySelector('.lt-screen-toolbar .lt-assist-entry'), null, {timeout: 15000});
  const inTools = await frame.evaluate(() => !!document.querySelector('.lt-screen-toolbar .lt-toolbar-tools .lt-assist-entry'));
  if (!inTools) await frame.locator('.lt-toolbar-more').click();
  await frame.locator('.lt-assist-entry').click();
  await page.waitForSelector('#assist-panel[open], #assist-panel:not([hidden])', {timeout: 15000});
  const check = page.locator('#assist-panel button[data-feature="tree_check"]');
  await check.waitFor({state: 'visible', timeout: 15000});
  return check;
}

async function openCheckedCards(run) {
  const check = await openTree(run);
  await check.click();
  await run.page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('태그가 없는 순간'), null, {timeout: 20000});
}

test('#2521 점검 카드: 태그 없음·긴 가지·중복이 차례로 나오고 단추가 기존 길을 연다', {skip: SKIP, timeout: 300000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  const run = await openAssist(browser, base, {
    workspace: messyWorkspace(),
    answers: {'tree-tidy': tidyReply(['m4'])}
  });
  try {
    const {page} = run;
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    const check = await openTree(run);
    await check.click();
    // 결과 카드가 차례로 나온다: 태그 없음 → 긴 가지 → 같은 구간 중복.
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('태그가 없는 순간'), null, {timeout: 20000});
    const logText = await page.evaluate(() => document.querySelector('#assist-panel .lt-assist-log')?.innerText || '');
    assert.match(logText, /너무 긴 가지/, '긴 가지 카드가 있다: ' + logText.slice(0, 300));
    assert.match(logText, /같은 구간/, '같은 구간 중복 카드가 있다: ' + logText.slice(0, 300));
    // '태그 채워 줘' 단추 → 기존 tree_tidy 길(가짜 창구 답 카드까지).
    await page.locator('#assist-panel button', {hasText: '태그 채워 줘'}).first().click();
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('한 번에 저장'), null, {timeout: 30000});
    // '가지 나누기 제안' 단추 → 기존 정리 판이 그 가지 순간으로 열린다.
    await page.locator('#assist-panel button', {hasText: '가지 나누기 제안'}).first().click();
    await page.waitForFunction(() => !!document.querySelector('#cleanup-panel')?.open, null, {timeout: 20000});
    await page.evaluate(() => document.querySelector('#cleanup-panel')?.close?.());
    // '열어 보기' 단추 → 중복 순간이 트리 화면에서 열린다.
    await page.locator('#assist-panel button', {hasText: '열어 보기'}).first().click();
    await page.waitForFunction(() => window.LT41?.momentId === 'm2' || document.querySelector('#view')?.contentWindow?.LT41?.momentId === 'm2', null, {timeout: 20000});
    assert.deepEqual(problems, []);
  } finally {
    await run.context.close();
  }
});

test('#2521 점검 카드: 다 괜찮으면 정리가 잘 되어 있어요 한 줄이 나온다', {skip: SKIP, timeout: 300000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  const run = await openAssist(browser, base, {workspace: assistWorkspace({untagged: 0, tagged: 8})});
  try {
    const {page} = run;
    const check = await openTree(run);
    await check.click();
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('정리가 잘 되어 있어요'), null, {timeout: 20000});
    const logText = await page.evaluate(() => document.querySelector('#assist-panel .lt-assist-log')?.innerText || '');
    assert.equal((logText.match(/태그 채워 줘/g) || []).length, 0, '고칠 단추가 없어야 한다: ' + logText.slice(0, 300));
  } finally {
    await run.context.close();
  }
});

test('#2521 점검 카드 단추 셋: 1440·390 밤·정원에서 같은 44px 이상 테두리 단추다', {skip: SKIP, timeout: 300000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  for (const width of [1440, 390]) for (const theme of ['night', 'garden']) {
    const run = await openAssist(browser, base, {width, height: width === 390 ? 844 : 900, theme, touch: width === 390, workspace: messyWorkspace()});
    try {
      await openCheckedCards(run);
      const styles = await run.page.locator('#assist-panel [data-component-id^="check_btn_"]:not([data-component-id^="check_btn_label_"])').evaluateAll((buttons) => buttons.map((button) => {
        const css = getComputedStyle(button);
        return {
          text: button.textContent.trim(), variant: button.dataset.variant || 'outline',
          height: button.getBoundingClientRect().height,
          borderStyle: css.borderTopStyle, borderWidth: parseFloat(css.borderTopWidth),
          borderRadius: css.borderRadius, background: css.backgroundColor, color: css.color
        };
      }));
      const label = width + ' ' + theme;
      assert.deepEqual(styles.map((style) => style.text), ['태그 채워 줘', '가지 나누기 제안', '열어 보기'], label + ' 단추 셋');
      for (const style of styles) {
        assert.equal(style.variant, 'outline', label + ' ' + style.text + ' 보조 단추');
        assert.equal(style.borderStyle, 'solid', label + ' ' + style.text + ' 테두리 선');
        assert.ok(style.borderWidth >= 1, label + ' ' + style.text + ' 테두리 1px 이상: ' + JSON.stringify(style));
        assert.ok(style.height >= 44, label + ' ' + style.text + ' 높이 44px 이상: ' + JSON.stringify(style));
      }
      for (const style of styles.slice(1)) {
        assert.equal(style.height, styles[0].height, label + ' 셋의 높이가 같다');
        assert.equal(style.borderWidth, styles[0].borderWidth, label + ' 셋의 테두리가 같다');
        assert.equal(style.borderRadius, styles[0].borderRadius, label + ' 셋의 모서리가 같다');
        assert.equal(style.background, styles[0].background, label + ' 셋의 바탕이 같다');
        assert.equal(style.color, styles[0].color, label + ' 셋의 글자색이 같다');
      }
    } finally {
      await run.context.close();
    }
  }
});

test('#2521 390 ⋯ 메뉴: AI 부탁 항목 선택 후 닫힘', {skip: SKIP, timeout: 120000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  const run = await openAssist(browser, base, {width: 390, height: 844, touch: true});
  try {
    const {page, frame} = run;
    await frame.waitForFunction(() => document.querySelector('.lt-toolbar-menu .lt-assist-entry'), null, {timeout: 15000});
    await frame.locator('.lt-toolbar-more').click();
    assert.equal(await frame.locator('.lt-toolbar-menu').evaluate((menu) => menu.hidden), false, '⋯ 메뉴가 열린다');
    const menuItems = (await frame.locator('.lt-toolbar-menu > button').allTextContents()).map((text) => text.trim());
    assert.deepEqual(menuItems.slice(0, 2), ['공유', '✦AI에게 부탁하기'], '공유·AI 부탁 항목');
    assert.ok(menuItems.slice(2).every((text) => text === '뿌리로'), '그 뒤 항목은 접힌 뿌리로뿐이다: ' + menuItems.join(' | '));
    await frame.locator('.lt-toolbar-menu .lt-assist-entry').click();
    await page.waitForSelector('#assist-panel[open], #assist-panel:not([hidden])', {timeout: 15000});
    assert.equal(await frame.locator('.lt-toolbar-menu').evaluate((menu) => menu.hidden), true, '도우미 판 뒤의 ⋯ 메뉴가 닫힌다');
  } finally {
    await run.context.close();
  }
});

// #2521 2단계 B: '추가할 만한 영상 찾아 줘' — 후보 카드(썸네일·종류·체크), 체크한 것만 골라서 담기, 결과 없음 한 줄.
const MORE_CANDIDATES = [
  {kind: 'same_song', videoId: 'summ1111111', url: 'https://www.youtube.com/watch?v=summ1111111', title: '슈퍼샤이 무대 A', channel: '채널A', thumbnail: 'https://i.ytimg.com/vi/summ1111111/mqdefault.jpg'},
  {kind: 'fan_scene', videoId: 'long1111111', url: 'https://www.youtube.com/watch?v=long1111111', title: '콘서트 실황 전체', channel: '채널L', thumbnail: 'https://i.ytimg.com/vi/long1111111/mqdefault.jpg', startSeconds: 103, fanCount: 3}
];

test('#2521B 추가할 만한 영상: 후보 카드에서 체크한 것만 담고 결과 없음은 한 줄 안내', {skip: SKIP, timeout: 300000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  const run = await openAssist(browser, base, {
    answers: {'more-videos': moreVideosReply({candidates: MORE_CANDIDATES, findEnabled: true})}
  });
  try {
    const {page, record} = run;
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await openTree(run);
    const more = page.locator('#assist-panel button[data-feature="more_videos"]');
    assert.equal(await more.count(), 1, '트리 판에 추가할 만한 영상 단추가 있다');
    assert.equal((await more.textContent()).trim(), '추가할 만한 영상 찾아 줘');
    await more.click();
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('슈퍼샤이 무대 A'), null, {timeout: 20000});
    const logText = await page.evaluate(() => document.querySelector('#assist-panel .lt-assist-log')?.innerText || '');
    assert.match(logText, /추가할 만한 영상이 2개/, '후보 수를 알린다: ' + logText.slice(0, 300));
    assert.match(logText, /같은 노래 다른 무대/, '같은 노래 종류 표시: ' + logText.slice(0, 300));
    assert.match(logText, /팬이 많이 담은 장면/, '팬 장면 종류 표시: ' + logText.slice(0, 300));
    assert.match(logText, /말로 찾기/, 'find가 켜져 있을 때 안내가 남는다');
    const thumbs = await page.locator('#assist-panel .lt-a2ui-image').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src') || ''));
    assert.equal(thumbs.length, 2, '후보마다 썸네일 그림이 있다');
    assert.ok(thumbs.every((src) => src.includes('ytimg.com')), '썸네일 주소: ' + JSON.stringify(thumbs));
    assert.deepEqual(record.assistCalls.filter((c) => c.lane === 'more-videos').map((c) => c.body), [{tree_id: 't1'}], '한 번만, 트리 번호만 보낸다');
    const applyBtn = page.locator('#assist-panel button[data-component-id="save"]');
    assert.equal(await applyBtn.isDisabled(), true, '체크 전에는 골라서 담기가 꺼져 있다');
    const before = await page.evaluate(() => (window.LT41?.trees?.find((t) => t.id === 't1') || window.LT41?.tree)?.moments?.length ?? -1);
    await page.locator('#assist-panel [data-component-id="more_pick_0"] input').click();
    assert.equal(await applyBtn.isDisabled(), false, '체크하면 켜진다');
    await applyBtn.click();
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('1개를 담았어요'), null, {timeout: 20000});
    // 저장은 델타 PATCH로 갈 수 있어 화면 모델이 최종 기준이다.
    await page.waitForFunction((url) => {
      const lt = window.LT41;
      const tree = lt?.trees?.find((t) => t.id === 't1') || lt?.tree;
      return Array.isArray(tree?.moments) && tree.moments.some((m) => m.url === url);
    }, 'https://www.youtube.com/watch?v=summ1111111', {timeout: 20000});
    const afterUrls = await page.evaluate(() => {
      const lt = window.LT41;
      const tree = lt?.trees?.find((t) => t.id === 't1') || lt?.tree;
      return (tree?.moments || []).map((m) => m.url || '');
    });
    assert.equal(afterUrls.length, before + 1, '체크한 후보 하나만 담긴다: ' + JSON.stringify(afterUrls));
    assert.ok(!afterUrls.includes('https://www.youtube.com/watch?v=long1111111'), '체크하지 않은 후보는 담지 않는다');
    assert.deepEqual(problems, []);
  } finally {
    await run.context.close();
  }

  const empty = await openAssist(browser, base, {
    answers: {'more-videos': moreVideosReply({status: 'nothing', candidates: []})}
  });
  try {
    await openTree(empty);
    await empty.page.locator('#assist-panel button[data-feature="more_videos"]').click();
    await empty.page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('지금은 추천할 영상이 없어요'), null, {timeout: 20000});
    assert.equal(empty.record.assistCalls.filter((c) => c.lane === 'more-videos').length, 1, '한 번만 묻고 안내로 끝난다');
  } finally {
    await empty.context.close();
  }
});
