import {clickToolbarTreeChoice,treeChoiceExpanded,treeChoiceFocused} from './helpers/tree-picker-pr3.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { closeAll, closeServer } from './helpers/close-all.mjs';
import { scanText } from './helpers/contrast-scan.mjs';
import { testBackNavigation } from './helpers/history-assert.mjs';
import { clickCommunityTab } from './helpers/community-tab.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_TOPMENU_REQUIRE === '1';
const SHOT = process.env.LT_TOPMENU_SHOT_DIR || '';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 시험을 건너뜀';

function tree(n) {
  let t = createTree({ subject: '시험' + n, title: '시험 트리 ' + n, note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  for (let i = 1; i < 3; i++) t = addMoment(t, { title: '순간 ' + i, note: '', emotion: '설렘', date: '2026-11-1' + i, url: '' }, t.moments[0].id, '2026-11-18T00:0' + i + ':00Z');
  return t;
}

// 닫힘 신호는 목록 숨김과 단추 aria-expanded=false 두 가지다. Esc·Enter가 같은 도우미를 쓴다.
async function waitTreeChoiceClosed(page, timeout) {
  await page.waitForFunction(() => document.getElementById('tree-popover')?.hidden, null, { timeout });
  await page.waitForFunction(() => document.querySelector('iframe#view')?.contentDocument?.querySelector('button.lt-toolbar-tree-choice')?.getAttribute('aria-expanded') === 'false', null, { timeout });
}

const SCREENS = [['shelf', '#my/shelf'], ['book', '#my/book'], ['board', '#my/board'], ['map', '#my/network']];

test('#1885 메뉴와 첫 화면 숫자 줄', { skip: skip || !REQUIRE, timeout: 240000 }, async () => {
  const { openShellState, fixtureTree } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const shots = process.env.LT_1885_SHOT_DIR;
  const feedbackShots = process.env.LT_2132_SHOT_DIR;
  const rows = [];
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    if (shots) mkdirSync(shots,{recursive:true});
    if (feedbackShots) mkdirSync(feedbackShots,{recursive:true});
    for (const [width,height] of [[390,844],[390,740],[360,800],[844,390],[1440,900]]) {
      for (const theme of ['night','garden']) for (const kind of ['guest','member']) {
        const phone = width !== 1440;
        const member = kind === 'member';
        const checkFeedback = member && (width === 1440 || width === 390 && height === 844);
        const key = `${width}x${height}-${theme}-${kind}`;
        // #2022: 보관 파일 창을 여는 단계는 올리기 입구가 있을 때의 동작이다. 메뉴와 첫 화면 숫자는 기본값에서도 같다.
        const { ctx,page,errors } = await openShellState(browser,origin,{
          kind,screen:'home',width,height,theme,touch:phone,uploads:true,account:{admin:theme==='garden'},
          prefs:{displayName:'시험 계정'},extraTrees:[{...fixtureTree(),inbox:true}],stats:{trees:11,moments:42}
        });
        try {
          if(checkFeedback){
            const createdAt='2026-12-05T00:00:00Z';
            await ctx.route('**/api/board/mine',route=>route.fulfill({json:{posts:[{
              id:1,kind:'opinion',status:'received',body:'시험용 의견',createdAt,
              replies:[{id:11,body:'시험 답변 하나',createdAt},{id:12,body:'시험 답변 둘',createdAt}],
            }]}}));
            await ctx.route('**/api/board/journal/today',route=>route.fulfill({json:{journal:{
              title:'시험용 사용 일지',body:'시험용 본문',score:3,
            }}}));
          }
          const more=page.locator('#mobile-more');
          const menu=page.locator('#header-overflow');
          const avatar=page.locator('#account-avatar');
          const trigger=phone?more:avatar;
          const menuId=phone?'header-overflow':member?'account-popover':null;
          const surface=menuId && page.locator('#'+menuId);
          const frame=page.frameLocator('#view');
          const capture=async (name)=>{if(shots)await page.screenshot({path:`${shots}/${key}-${name}.png`,animations:'disabled'});};
          const count=frame.locator('.home-count-name').filter({hasText:/^모두의 순간$/});
          await count.waitFor({state:'visible',timeout:15000});
          await count.scrollIntoViewIfNeeded();
          await page.waitForTimeout(400);
          const stats=await frame.locator('.home-count-item').evaluateAll(elements=>elements.map(el=>{
            const box=el.getBoundingClientRect();
            const shift=frameElement.getBoundingClientRect();
            const notice=parent.document.getElementById('updates-card');
            const band=notice.getBoundingClientRect();
            const top=box.top+shift.top,bottom=box.bottom+shift.top;
            const noticeOverlap=!notice.hidden&&top<band.bottom&&bottom>band.top&&box.right+shift.left>band.left&&box.left+shift.left<band.right;
            return {name:el.querySelector('.home-count-name').textContent,top,bottom,noticeOverlap};
          }));
          if(phone&&height>=740){
            const expected=member?['순간','모아둔 순간','모두의 트리','모두의 순간','내 트리','내 공개 트리']:['모두의 트리','모두의 순간'];
            assert.deepEqual(stats.map(row=>row.name),expected,key);
            // 실행기 글꼴 높이 차이로 줄이 아래로 내려갈 수 있다 — 화면 아래에 닿지 않는지만 보고, 떠 있는 공지 카드와의 겹침은 스크롤로 피하는 것으로 본다.
            assert.ok(stats.every(row=>row.top>=0&&row.bottom<=height-8),`${key} ${JSON.stringify(stats)}`);
          }
          await capture('closed');
          if(width===844&&member&&shots){
            await frame.locator('.home-count-name').last().scrollIntoViewIfNeeded();
            await capture('counts');
            await frame.locator('body').evaluate(()=>window.scrollTo(0,0));
          }
          assert.equal(await more.isVisible(),phone,key);
          if(surface){
            await trigger.click();
            await surface.waitFor({state:'visible',timeout:5000});
          }
          // #2542: 묶음 이름은 없다. 답글 배지는 계정 메뉴(넓은 화면은 그대로, 휴대폰은 동그라미 메뉴)에서 본다.
          if(checkFeedback){
            let badgeSurface=surface;
            if(phone){
              await page.keyboard.press('Escape');
              await avatar.click();
              await page.locator('#account-popover').waitFor({state:'visible',timeout:5000});
              badgeSurface=page.locator('#account-popover');
            }
            const replyBadge=badgeSurface.locator('[data-lt-reply-count]');
            await replyBadge.waitFor({state:'visible',timeout:5000});
            assert.equal(await replyBadge.innerText(),'2',key);
            if(phone){
              await page.keyboard.press('Escape');
              await trigger.click();
              await surface.waitFor({state:'visible',timeout:5000});
            }
          }
          const geometry=await page.evaluate(id=>{
            const e=id && document.getElementById(id);
            const rect=el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};};
            const items=[...(e?.querySelectorAll('[role=menuitem]') ?? [])].filter(item=>item.getClientRects().length).map(item=>({
              name:(item.querySelector('.lt-fold-account-name,.lt-menu-label>span:first-child')?.textContent||
                (item.querySelector('[data-lt-reply-count]')?item.firstChild.textContent:item.innerText.trim())).replace(/\s*🔒\s*$/,''),
              ...rect(item),font:parseFloat(getComputedStyle(item).fontSize),
              hit:item.contains(document.elementFromPoint(item.getBoundingClientRect().x+item.offsetWidth/2,item.getBoundingClientRect().y+item.offsetHeight/2)),
              policy:!!item.closest('.account-menu-policy')
            }));
            const overlap=items.flatMap((a,i)=>items.slice(i+1).filter(b=>Math.min(a.r,b.r)>Math.max(a.x,b.x)&&Math.min(a.b,b.b)>Math.max(a.y,b.y)));
            const header=[...document.querySelectorAll('#mobile-more,.header-actions>button,.account-slot>button,.account-slot>a')]
              .filter(el=>el.checkVisibility({checkVisibilityCSS:true})&&getComputedStyle(el).position!=='fixed')
              .map(el=>({id:el.id,...rect(el)}));
            return {items,overlap:overlap.length,header,box:e?rect(e):null,overflow:document.documentElement.scrollWidth-innerWidth};
          },menuId);
          rows.push({key,buttons:geometry.header.map(({id,w,h})=>[id,w,h]),items:geometry.items.length,overlap:geometry.overlap,overflow:geometry.overflow,menu:geometry.box,countBottom:Math.max(...stats.map(s=>s.bottom))});
          assert.equal(geometry.overlap,0,key);
          assert.equal(geometry.overflow,0,key);
          const labels=geometry.items.map(item=>item.name);
          assert.equal(new Set(labels).size,labels.length,key);
          // #2229: 내용이 화면보다 길면 메뉴 안에서만 스크롤한다 — 보이는 줄은 눌리고, 넘친 줄은 메뉴를 스크롤하면 닿는다.
          assert.ok(geometry.items.every(({w,h,font,policy})=>w>=44&&h>=44&&font>=(policy?12:13)),`${key} ${JSON.stringify(geometry.items)}`);
          assert.ok(geometry.items.filter((item)=>item.b<=geometry.box.b+1).every((item)=>item.hit),`${key} ${JSON.stringify(geometry.items)}`);
          assert.ok(geometry.header.every(({w,h})=>w>=44&&h>=44),key);
          if(!surface){
            assert.ok(await page.locator('#account-entry').isVisible(),key);
            assert.ok(await page.locator('.brand').isVisible(),key);
            assert.ok(await page.locator('#notices-link').isVisible(),key);
            assert.deepEqual(errors,[],key);
            continue;
          }
          assert.ok([geometry.box].every(({x,y,r,b})=>x>=0&&y>=0&&r<=width&&b<=height),key+' 메뉴 상자는 화면 안');
          // #2542: 묶음 이름 없이 구분선만. 휴대폰 이동판에는 계정 줄이 없고(동그라미 메뉴가 맡는다), 시험 보기 스위치는 menuitem이 아니다.
          const activityLabels=member?['내 글 반응','내 의견']:[];
          const trialLabels=member&&theme==='garden'?['운영센터']:[];
          if(phone){
            // #1581 후속: 가로 짧은 화면(844)에서도 계정 단추가 보인다 — 옛 기준은 844에서 계정 단추 없음.
            assert.deepEqual(geometry.header.map(({id})=>id),['mobile-more','assist-toggle','theme-toggle',member?'account-avatar':'account-entry'],key);
            assert.deepEqual(labels,['첫 화면','둘러보기','서재','트리','보드','책','지도','＋ 순간 추가',
              '러브트리 새 소식','공지','도움말','의견 보내기',...trialLabels,'개인정보 처리방침','이용약관'],key);
          } else {
            assert.deepEqual(labels.slice(0,activityLabels.length),activityLabels,key);
            assert.ok(labels.includes('첫 화면으로')&&labels.includes('공지'),key);
            assert.equal(await menu.isHidden(),true,key);
          }
          if(!phone) assert.equal(await page.locator('#account-popover [role="menuitem"]').filter({hasText:/^(내 글 반응|내 의견)/}).count(),activityLabels.length,key);
          const terms=new URL(await surface.getByRole('menuitem',{name:'이용약관',exact:true}).getAttribute('href'));
          assert.equal(terms.origin+terms.pathname,'https://auth.padiem.net/terms',key);
          assert.equal(terms.searchParams.get('theme'),theme,key);
          if(checkFeedback){
            const newsSurface=phone?await (async()=>{ await page.keyboard.press('Escape'); await avatar.click(); await page.locator('#account-popover').waitFor({state:'visible',timeout:5000}); return page.locator('#account-popover'); })():surface;
            const news=newsSurface.getByRole('menuitem',{name:/^내 글 반응/});
            assert.equal(await news.locator('.lt-menu-note').innerText(),'공감·댓글',key);
            const notice=await page.locator('#account-avatar').getAttribute('title');
            assert.match(notice,/새 답글/,key);
            const contrast=await scanText(page,{selectors:[
              '#account-popover #account-my-news .lt-menu-label > span:first-child, #account-popover #account-menu-my-posts-name', '#account-popover [data-lt-reply-count]', '#account-popover .lt-menu-note',
            ]});
            assert.ok(contrast.length>=4,key+' '+JSON.stringify(contrast.map(r=>r.text)));
            assert.ok(contrast.every(row=>!row.covered&&row.ratio>=4.5),`${key} ${JSON.stringify(contrast)}`);
            console.log('#2132 '+key+' 대비 '+Math.min(...contrast.map(row=>row.ratio)));
            if(feedbackShots){
              const background=await surface.evaluate(item=>getComputedStyle(item).backgroundColor);
              await page.screenshot({path:`${feedbackShots}/${width}-${theme}-menu.png`,animations:'disabled',
                mask:[page.locator('#account-email')],maskColor:background});
            }
            if(phone){ await page.keyboard.press('Escape'); await trigger.click(); await surface.waitFor({state:'visible',timeout:5000}); }
          }
          await capture(phone?'menu':'account');
          await page.keyboard.press('Escape');
          assert.equal(await surface.isHidden(),true,key);
          assert.equal(await trigger.evaluate(e=>document.activeElement===e),true,key);
          await trigger.click();
          const themeBefore=await page.locator('html').getAttribute('data-lt-theme');
          await page.locator('#theme-toggle').click();
          assert.equal(await surface.isHidden(),true,key);
          assert.equal(await page.locator('html').getAttribute('data-lt-theme'),themeBefore,key);
          const probe=await frame.locator('body').evaluate(body=>{
            const button=document.createElement('button');button.textContent='시험';
            button.style.cssText='position:fixed;bottom:0;left:0;z-index:99999;width:44px;height:44px';
            button.onclick=()=>body.dataset.probeClicked='yes';body.append(button);
            return {x:22,y:frameElement.getBoundingClientRect().bottom-22};
          });
          await trigger.click();
          if(phone)await page.touchscreen.tap(probe.x,probe.y);else await page.mouse.click(probe.x,probe.y);
          assert.equal(await surface.isHidden(),true,key);
          assert.equal(await frame.locator('body').getAttribute('data-probe-clicked'),null,key);
          if(checkFeedback){
            // #2542: 휴대폰에서도 계정 메뉴는 동그라미(C)가 연다.
            const openAccount=async()=>{
              if(phone){ await avatar.click(); await page.locator('#account-popover').waitFor({state:'visible',timeout:5000}); return page.locator('#account-popover'); }
              await trigger.click(); return surface;
            };
            const acct=await openAccount();
            await acct.getByRole('menuitem',{name:/^내 의견/}).click();
            const posts=page.locator('#myposts-panel');
            await posts.getByText('시험 답변 하나',{exact:true}).waitFor({state:'visible',timeout:5000});
            assert.equal(await surface.isHidden(),true,key);
            await posts.locator('[data-close="myposts-panel"]').click();
            await posts.waitFor({state:'hidden',timeout:5000});
            await page.waitForFunction(id=>document.activeElement?.id===id,'account-avatar',{timeout:5000});

            const acct2=await openAccount();
            assert.equal(await acct2.locator('[data-lt-reply-count]').isVisible(),false,key);
            // #2542: 오늘 사용 일지 줄은 페르소나·관리자만 보인다(정원=관리자 경우만 연다).
            if(await acct2.getByRole('menuitem',{name:'오늘 사용 일지',exact:true}).count()){
              await acct2.getByRole('menuitem',{name:'오늘 사용 일지',exact:true}).click();
              const journal=page.locator('#journal-panel[open]');
              await journal.waitFor({state:'visible',timeout:5000});
              assert.equal(await journal.locator('[name="title"]').inputValue(),'시험용 사용 일지',key);
              assert.equal(await surface.isHidden(),true,key);
              await journal.getByRole('button',{name:'사용 일지 닫기',exact:true}).click();
              await journal.waitFor({state:'hidden',timeout:5000});
              await page.waitForFunction(id=>document.activeElement?.id===id,'account-avatar',{timeout:5000});
            } else {
              await page.keyboard.press('Escape');
            }
          }
          if(phone&&member&&width===390&&height===740){
            await avatar.click();
            await page.locator('#account-open-settings').click();
            await page.locator('#account-settings[open]').waitFor({state:'visible',timeout:10000});
            await page.locator('#settings-tab-account').click();
            await capture('settings');
            const ops=page.locator('#settings-ops-open');
            if(theme==='garden'){
              await ops.waitFor({state:'visible',timeout:10000});
              const popup=page.waitForEvent('popup');
              await ops.click();
              const opened=await popup;
              try {await opened.waitForURL('**/admin.html',{timeout:10000});} finally {await opened.close();}
            }else assert.equal(await ops.isHidden(),true,key);
            await page.locator('#settings-assets-open').click();
            await page.locator('#account-assets[open]').waitFor({state:'visible',timeout:10000});
            await page.locator('[data-close="account-assets"]').click();
            await page.locator('#account-my-posts').click();
            await page.locator('#myposts-panel[open]').waitFor({state:'visible',timeout:10000});
          }
          assert.deepEqual(errors,[],key);
        } finally { await ctx.close(); }
      }
    }
  } finally {
    console.log('#1885 '+JSON.stringify(rows));
    await closeAll(()=>browser?.close(),()=>closeServer(server));
  }
});

test('상단 메뉴: 같은 글자 크기·테두리 0·세로선 0·현재 탭 1·탭 x 고정', { skip: skip || !REQUIRE ? skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행' : false }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const width of [1440, 390]) {
      for (const theme of ['night', 'garden']) {
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        const state = { version: 1, trees: [tree(1), tree(2)], prefs: {} };
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load', timeout: 60000 });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        const perScreen = {};
        // 대표 11-23: 화면마다 머리줄 높이·단추 줄 높이가 달라 서재·책에서 단추와 아래 선이 내려와 보였다.
        const headerGeom = () => page.evaluate(() => {
          const h = document.querySelector('.app-header') || document.querySelector('header');
          const record = document.getElementById('record-menu');
          const label = document.getElementById('source-label');
          const caret = record?.querySelector('svg');
          const r = record?.getBoundingClientRect();
          return {
            headerH: Math.round(h.getBoundingClientRect().height),
            tops: [...h.querySelectorAll('#tree-views > button, .header-actions > button, .header-actions > .view-toggle, .account-slot > *')]
              .filter((e) => e.getClientRects().length).map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)),
            caretRightGap: r && r.width > 0 && caret ? Math.round((r.right - caret.getBoundingClientRect().right) * 10) / 10 : null,
            labelLeftGap: r && label ? Math.round((label.getBoundingClientRect().left - r.left) * 10) / 10 : null
          };
        });
        const geoms = { home: await headerGeom() };
        for (const [name, hash] of SCREENS) {
          await page.evaluate((h) => { location.hash = h; }, hash);
          await page.waitForTimeout(900);
          geoms[name] = await headerGeom();
          perScreen[name] = await page.evaluate(() => {
            const record = document.getElementById('record-menu');
            const tabs = [...document.querySelectorAll('#tree-views > button')];
            const plain = tabs.filter((b) => b.id !== 'community-menu');
            const borders = (el) => { const cs = getComputedStyle(el); return ['Top', 'Right', 'Bottom', 'Left'].filter((side) => parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Color'] !== 'rgba(0, 0, 0, 0)').length; };
            return {
              recordFont: parseFloat(getComputedStyle(record).fontSize),
              tabFonts: tabs.map((b) => parseFloat(getComputedStyle(b).fontSize)),
              tabBorders: plain.reduce((n, b) => n + borders(b), 0), selectedBorders: plain.filter(b=>b.getAttribute('aria-current')==='true').reduce((n,b)=>n+borders(b),0),
              dividers: [record, ...plain].reduce((n, el) => n + (parseFloat(getComputedStyle(el).borderLeftWidth) > 0 && getComputedStyle(el).borderLeftColor !== 'rgba(0, 0, 0, 0)' && el.getAttribute('aria-current') !== 'true' ? 1 : 0), 0),
              current: tabs.filter((b) => b.getAttribute('aria-current') === 'true').length,
              xs: tabs.map((b) => Math.round(b.getBoundingClientRect().x)),
              recordVisible: !!record && record.getClientRects().length > 0
            };
          });
        }

        // #1367: ???? ?? ??? ??? ?? ??? ?? ?? ??? ???.
        const order = await page.evaluate(() => {
          const nav = document.querySelector('.main-nav');
          const ids = [...nav.querySelectorAll('button')].map((b) => b.id || b.dataset.view);
          const rect = (sel) => {
            const b = document.querySelector(sel)?.getBoundingClientRect();
            return b ? { left: b.left, right: b.right } : null;
          };
          return {
            ids,
            shelf: rect('[data-view="track32-bookshelf.html"]'),
            tree: rect('[data-view="track61-tree.html"]'),
            explore: rect('#community-menu'),
            picker: rect('#record-menu'),
            overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
          };
        });
        assert.deepEqual(order.ids, [
          'community-menu', 'record-menu', 'track32-bookshelf.html',
          'track61-tree.html', 'track58-pinboard.html',
          'track59-sketchbook.html', 'track56-network.html',
        ], width + '/' + theme + ': ??? ?? ??? Tab ?? ??? ??');
        assert.equal(order.overflow, 0, width + '/' + theme + ': ??? ?? ??? ??');
        if (width === 1440) {
          assert.ok(order.explore.right <= order.shelf.left, '????? ?? ????? ?? ??');
          assert.ok(order.tree.left - order.shelf.right >= 8, '??? ?? ?? ?? ??? ?? ??? ??');
        } else {
          await page.locator('#mobile-more').click();
          const folded = await page.locator('#header-overflow [role="menuitem"]').allTextContents();
          const labels = [
            '\uB458\uB7EC\uBCF4\uAE30', '\uC11C\uC7AC', '\uD2B8\uB9AC',
            '\uBCF4\uB4DC', '\uCC45', '\uC9C0\uB3C4',
          ];
          assert.deepEqual(folded.map((x) => x.trim()).filter((x) => labels.includes(x)), labels,
            width + '/' + theme + ': ?? ?? ??? ?? ??? ??');
          await page.keyboard.press('Escape');
        }


        const base = perScreen.shelf;
        const xsStable = SCREENS.every(([name]) => JSON.stringify(perScreen[name].xs) === JSON.stringify(base.xs));
        assert.deepEqual([...new Set([base.recordFont, ...base.tabFonts])].length, 1, '트리 단추·탭 글자 크기 같음');
        assert.equal(base.tabBorders, 4, '고른 탭만 네 변 테두리'); assert.equal(base.selectedBorders,4);
        assert.equal(base.dividers, 0, '세로선 0');
        assert.equal(base.current, 1, '현재 탭 1개');
        assert.equal(base.recordVisible, false, '서재에서 트리 단추 보임');
        assert.equal(xsStable, true, '4화면 탭 x 좌표 동일');
        // 390은 서재·책에서 보기 전환이 둘째 줄로 내려가는 것이 정한 배치라 넓은 화면만 잰다.
        const hs = width < 780 ? [0] : [...new Set(Object.values(geoms).map((g) => g.headerH))];
        assert.equal(hs.length, 1, `${width}/${theme}: 첫 화면·서재·책·보드·지도 머리줄 높이가 같다 ${JSON.stringify(geoms)}`);
        for (const [name, g] of width < 780 ? [] : Object.entries(geoms)) {
          const mids = [...new Set(g.tops)];
          assert.ok(Math.max(...mids) - Math.min(...mids) <= 1, `${width}/${theme}/${name}: 머리줄 탭·단추의 세로 가운데가 한 줄이다 ${JSON.stringify(g.tops)}`);
          if (g.caretRightGap !== null) assert.ok(g.caretRightGap >= 11 && g.caretRightGap <= 15, `${width}/${theme}/${name}: 짧은 트리 이름에서도 ⌄는 단추 오른쪽 끝(여백 13±2) — ${g.caretRightGap}`);
        }
        results.push({ width, theme, ...base, xsStable });
        if (SHOT) {
          mkdirSync(SHOT, { recursive: true });
          await page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });
          await page.screenshot({ path: `${SHOT}/menu-${width}-${theme}.png` });
        }
        await testBackNavigation(page, {
          recorded: true,
          settleMs: 300,
          action: width === 390
            ? async () => {
                await page.locator('#mobile-more').click();
                await page.locator('#header-overflow [role="menuitem"]').filter({ hasText: /\uB458\uB7EC\uBCF4\uAE30/ }).click();
              }
            : () => page.locator('#community-menu').click(),
        });
        await ctx.close();
      }
    }
    console.log(JSON.stringify(results));
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

test("서재에서 트리를 고르면 서재가 그대로 남고 트리만 바뀐다(#2134)", { skip: skip || !REQUIRE ? skip || "LT_TOPMENU_REQUIRE=1 일 때 실행" : false }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route("**/api/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true,"items":[]}' }));
    // #2134: 고른 트리의 열 화면(openView)이 '책'이어도 서재를 보던 중에는 서재에 남는다.
    const two = [tree(1), {...tree(2), openView:'book'}];
    const state = { version: 1, trees: two, prefs: {} };
    await ctx.route("**/api/workspace**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ revision: 1, state, subject: "시험계정", writeSubjectBound: true, savedAt: "2026-11-18T09:00:00.000Z" }) }));
    const page = await ctx.newPage();
    await page.goto(`${origin}/v41/?account=1`, { waitUntil: "load", timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.evaluate(() => { location.hash = '#my/shelf'; });
    await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some((f) => { try { return /track32-bookshelf/.test(f.contentWindow.location.href) && f.contentDocument.querySelector('.book-card.is-center'); } catch { return false; } }), null, { timeout: 15000 });
    await clickToolbarTreeChoice(page);
    await page.locator(`#tree-popover .tree-list [data-tree-id="${two[1].id}"]`).click();
    await page.waitForFunction((id) => window.LT41?.tree?.id === id &&
      [...document.querySelectorAll('iframe')].some(f => f.id==='view' && /track32-bookshelf/.test(f.contentWindow.location.href)),
      two[1].id, { timeout: 10000 });
    assert.match(await page.evaluate(() => document.getElementById('source-label').textContent), /시험2/);
    console.log('SHELF_TREE_PICK_STAY', two[1].id);
    await ctx.close();
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// #2134: 트리를 바꿔도 보고 있던 화면(트리·책·보드·지도)은 그대로다. 책에서는 새 트리의 책 제목까지 확인한다.
test('#2134 화면을 둔 채 트리 바꾸기: 같은 화면 유지(1440·390 × 밤·정원)', { skip: skip || !REQUIRE ? skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행' : false, timeout: 420000 }, async (t) => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const screens = [
    ['track61-tree.html', '#my/tree', 'tree'],
    ['track59-sketchbook.html', '#my/book', 'book'],
    ['track58-pinboard.html', '#my/board', 'board'],
    ['track56-network.html', '#my/network', 'network']
  ];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      await t.test(width + ' ' + theme, async () => {
        const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript((value) => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        // B의 열 화면은 기본값('트리') — 옛 구조에서는 어느 화면에서 바꿔도 트리 화면으로 밀려났다.
        const two = [tree(1), tree(2)];
        const state = { version: 1, trees: two, prefs: {} };
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        try {
          await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load', timeout: 60000 });
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          for (const [file, hash, name] of screens) {
            await page.evaluate((target) => { location.hash = target; }, hash);
            await page.waitForFunction((want) => [...document.querySelectorAll('iframe')].some((f) => { try { return f.id === 'view' && f.contentDocument?.documentElement?.dataset?.v41Screen === want } catch { return false } }), name, { timeout: 20000 });
            await page.waitForTimeout(400);
            const previousId = await page.evaluate(() => window.LT41?.tree?.id);
            const targetIndex = previousId === two[1].id ? 0 : 1;
            const target = two[targetIndex];
            assert.notEqual(target.id, previousId, name + '에서 다른 트리를 고른다');
            await clickToolbarTreeChoice(page);
            await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
            await page.locator(`#tree-popover .tree-list [data-tree-id="${target.id}"]`).click();
            await page.waitForFunction((id) => window.LT41?.tree?.id === id, target.id, { timeout: 15000 });
            await page.waitForTimeout(600);
            const after = await page.evaluate(() => {
              const f = [...document.querySelectorAll('#view, #view-next')].find((x) => !x.hidden && x.getClientRects().length > 0);
              let href = ''; try { href = f?.contentWindow?.location.href || ''; } catch {}
              return { href, title: f?.contentDocument?.getElementById('bookTitleText')?.textContent?.trim() || '' };
            });
            assert.match(after.href, new RegExp(file.replace('.', '\\.') + '\\?tree='), name + ' 화면이 그대로다: ' + after.href);
            if (file === 'track59-sketchbook.html') assert.ok(after.title.includes('시험' + (targetIndex + 1)), '책에서는 새 트리의 책 제목이 보인다: ' + after.title);
          }
        } finally { await ctx.close(); }
      });
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// #2134: 펼친 책(서재 리더) 머리줄의 트리 고르기 — 리더가 도구 줄을 덮는 동안은 이 입구가 유일하다.
test('#2134 펼친 책 머리줄 트리 고르기: 44px·대비 4.5:1(밤·정원)·누르면 기존 창이 열린다', { skip: skip || !REQUIRE ? skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행' : false, timeout: 300000 }, async (t) => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      await t.test(width + ' ' + theme, async () => {
        const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript((value) => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        const two = [tree(1), tree(2)];
        const state = { version: 1, trees: two, prefs: {} };
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        try {
          await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load', timeout: 60000 });
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.evaluate(() => { location.hash = '#my/shelf'; });
          await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some((f) => { try { return f.id === 'view' && /track32-bookshelf/.test(f.contentWindow.location.href) && f.contentDocument.querySelector('.book-card.is-center'); } catch { return false; } }), null, { timeout: 20000 });
          // 책 표지를 눌러 펼친 책(리더)을 연다.
          await page.frameLocator('iframe#view').locator('.book-card.is-center').click();
          await page.waitForFunction(() => {
            const f = document.querySelector('iframe#view');
            try { return !!f?.contentDocument?.querySelector('.reader-screen.active'); } catch { return false }
          }, null, { timeout: 10000 });
          const bar = await page.evaluate(() => {
            const doc = document.querySelector('iframe#view').contentDocument;
            const bar = doc.querySelector('.lt-screen-toolbar');
            return bar ? doc.defaultView.getComputedStyle(bar).visibility : null;
          });
          assert.equal(bar, 'hidden', '펼친 책에서는 도구 줄이 숨는다(그래서 리더 머리줄이 입구다)');
          const probe = await page.evaluate(() => {
            const doc = document.querySelector('iframe#view').contentDocument;
            const el = doc.querySelector('.reader-tree-host .lt-toolbar-tree-choice');
            if (!el) return { has: false };
            const rect = el.getBoundingClientRect();
            const cs = doc.defaultView.getComputedStyle(el);
            const parse = (c) => (c.match(/[\d.]+/g) || [0, 0, 0, 1]).slice(0, 4).map(Number);
            const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) };
            const fg = parse(cs.color).slice(0, 3);
            const own = parse(cs.backgroundColor);
            const bg = own.length > 3 && own[3] < 0.99 ? null : own.slice(0, 3);
            const ratio = bg ? (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05) : null;
            return { has: true, h: Math.round(rect.height * 10) / 10, ratio: ratio === null ? null : Number(ratio.toFixed(2)) };
          });
          assert.ok(probe.has, '펼친 책 머리줄에 트리 고르기가 있다');
          assert.ok(probe.h >= 44, '누름 높이 44px 이상: ' + probe.h);
          assert.ok(probe.ratio >= 4.5, theme + ' 대비 4.5:1 이상: ' + probe.ratio);
          await page.frameLocator('iframe#view').locator('.reader-tree-host .lt-toolbar-tree-choice').click();
          await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
          await page.locator(`#tree-popover .tree-list [data-tree-id="${two[1].id}"]`).click();
          await page.waitForFunction((id) => window.LT41?.tree?.id === id, two[1].id, { timeout: 15000 });
          const kept = await page.evaluate(() => {
            const f = [...document.querySelectorAll('#view, #view-next')].find((x) => !x.hidden && x.getClientRects().length > 0);
            let href = ''; try { href = f?.contentWindow?.location.href || ''; } catch {}
            return { href, screen: f?.contentDocument?.documentElement?.dataset?.v41Screen || '' };
          });
          assert.match(kept.href, /track32-bookshelf\.html\?tree=/, '펼친 책에서 바꿔도 서재 화면이다');
          assert.equal(kept.screen, 'shelf');
        } finally { await ctx.close(); }
      });
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// 261119 대표 결정 3가지 — 눈이 아니라 숫자로 잰다.
//  ① 트리 선택 단추: 폭은 글자에 맞추고(긴 이름은 말줄임) ⌄는 오른쪽 끝 고정(여백 편차 ±2px).
//  ② 목록 아래 메뉴 순서: ＋ 새 트리 → 이 트리 관리 → 이 트리 공유 → 꼬리표 정리.
//  ② 목록 모양은 계정 메뉴와 같은 규칙: 판은 한 색, 항목 바탕 투명, 강조는 hover·초점과 지금 트리 ✓뿐.
//  ③ 서재·책·보드·지도는 감싸는 판 없이 글자 링크(현재 화면 밑줄 2px·진한 글자, 누름 영역 44px).
test('상단 메뉴 261119: 트리 단추 폭·⌄ 자리·목록 규칙·메뉴 순서·글자 링크 탭', { skip: skip || !REQUIRE ? skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행' : false }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  // createTree는 title을 제목 규칙으로 다시 짓는다 — 표시 이름만 길게 바꿔 말줄임을 잰다.
  const longTree = { ...createTree({ subject: '긴 이름', title: '긴 이름', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z'), title: '아주 아주 긴 이름을 가진 트리 — 스물두 글자를 넘기는 제목' };
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      const state = { version: 1, trees: [tree(1), tree(2), longTree], prefs: {} };
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
      const page = await ctx.newPage();
      // 긴 이름 트리를 지금 트리로 연다 — 말줄임과 ⌄ 자리를 같은 자리에서 함께 잰다.
      await page.goto(`${origin}/v41/?account=1#my/board?tree=${longTree.id}&moment=${longTree.moments[0].id}`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction((expected) => {
          const frame = document.querySelector('iframe#view:not([hidden])');
          const documentReady = frame?.contentDocument?.readyState === 'complete';
          const choice = frame?.contentDocument?.querySelector('button.lt-toolbar-tree-choice');
          const title = choice?.querySelector('.lt-toolbar-tree-name')?.textContent?.trim();
          return !!window.LT41?.tree && window.LT41.tree.title === expected &&
            documentReady && !!choice && !choice.disabled && title === expected;
        }, longTree.title, { timeout: 20000 });
      const bar = await page.evaluate(() => {
        const record = document.querySelector('iframe#view')?.contentDocument?.querySelector('button.lt-toolbar-tree-choice');
        const label = record?.querySelector('.lt-toolbar-tree-name');
        const r = record.getBoundingClientRect();
        const caret = record.querySelector('.lt-toolbar-tree-caret').getBoundingClientRect();
        const frame = document.querySelector('.tree-frame');
        const fcs = getComputedStyle(frame);
        const tabs = [...document.querySelectorAll('#tree-views button[data-view]')];
        const cur = tabs.find((b) => b.getAttribute('aria-current') === 'true') || null;
        const ccs = cur ? getComputedStyle(cur) : null;
        return {
          recordW: Math.round(r.width), recordMax: parseFloat(getComputedStyle(record).maxWidth) || 0,
          recordWidth: parseFloat(getComputedStyle(record).width) || 0,
          paddingRight: parseFloat(getComputedStyle(record).paddingRight) || 0,
          caretRightGap: Math.round((r.right - caret.right) * 10) / 10,
          labelClipped: label.scrollWidth > label.clientWidth + 1,
          frameBg: fcs.backgroundColor, frameBorder: parseFloat(fcs.borderTopWidth) || 0,
          tabsHidden: tabs.every((b) => !b.getClientRects().length),
          currentDeco: ccs ? ccs.textDecorationLine : null,
          currentThickness: ccs ? ccs.textDecorationThickness : null,
          currentBg: ccs ? ccs.backgroundColor : null,
          currentInk: ccs ? ccs.color : null, currentBorder:ccs?.borderTopWidth,currentBorderColor:ccs?.borderTopColor,
          tabHeights: tabs.map((b) => Math.round(b.getBoundingClientRect().height)),
          currentCount: tabs.filter((b) => b.getAttribute('aria-current') === 'true').length
        };
      });
      // ⌄는 단추 오른쪽 끝에 붙는다 — 여백은 그 폭의 단추 안쪽 여백(padding-right)을 따른다.
      // 넓은 화면은 12px(고정 폭 180), 좁은 화면은 8px라서 기대값을 너비마다 따로 잰다.
      assert.ok(bar.caretRightGap >= bar.paddingRight - 1 && bar.caretRightGap <= bar.paddingRight + 3,
        `${width}: ⌄ 오른쪽 여백 ${bar.caretRightGap}px 는 단추 안쪽 여백 ${bar.paddingRight}px 기준`);
      // 넓은 화면은 max-width:none 대신 폭 180px로 고정된다 — 고정 폭이 상한이다.
      const recordLimit = bar.recordMax || bar.recordWidth;
      assert.ok(recordLimit > 0 && bar.recordW <= recordLimit + 1,
        `${width}: 단추 폭 ${bar.recordW} ≤ ${bar.recordMax ? '최대' : '고정 폭'} ${recordLimit}`);
      assert.equal(bar.labelClipped, width === 390, `${width}: 긴 이름은 말줄임(글자가 칸을 넘지 않는다)`);
      assert.equal(bar.frameBg, 'rgba(0, 0, 0, 0)', `${width}: 탭을 감싸는 판 배경 없음`);
      assert.equal(bar.frameBorder, 0, `${width}: 탭을 감싸는 판 테두리 없음`);
      if (width === 1440) {
        assert.equal(bar.tabsHidden, false, '1440: 탭 보임');
        assert.equal(bar.currentDeco, 'none', '고른 탭 밑줄 없음');
        assert.equal(bar.currentBorder,'1px');assert.equal(bar.currentBorderColor,bar.currentInk);
        assert.equal(bar.currentBg, 'rgba(0, 0, 0, 0)', '고른 탭은 투명');
        assert.ok(bar.tabHeights.every((h) => h >= 44), `탭 누름 영역 44px 이상 — ${JSON.stringify(bar.tabHeights)}`);
        assert.equal(bar.currentCount, 1, '현재 화면 표시 1개');
      }

      // 목록: 마우스로 연다 → 초점 테두리 없음, 항목 바탕 투명, 판은 한 색,아래 메뉴 순서 고정.
      await page.mouse.move(10, 300);
      await clickToolbarTreeChoice(page);
      await page.mouse.move(width - 12, width === 390 ? 800 : 860);
      await page.waitForTimeout(200);
      const list = await page.evaluate(() => {
        const pop = document.getElementById('tree-popover');
        const items = [...pop.querySelectorAll('button')];
        const cs = getComputedStyle(pop);
        const firstItem = pop.querySelector('.tree-list [data-tree-id]');
        const first = firstItem ? getComputedStyle(firstItem) : null;
        const checked = items.filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => ({ bg: getComputedStyle(b).backgroundColor, shadow: getComputedStyle(b).boxShadow }));
        const plain = items.filter((b) => b.hasAttribute('data-tree-id') && b.getAttribute('aria-checked') !== 'true').map((b) => getComputedStyle(b).backgroundColor);
        return {
          openedBy: pop.dataset.ltOpenedBy,
          firstOutline: first ? (first.outlineStyle === 'none' || first.outlineColor === 'rgba(0, 0, 0, 0)' ? '0px' : first.outlineWidth) : null,
          popoverBg: cs.backgroundColor,
          foot: [...pop.querySelectorAll('.tree-foot button')].map((b) => { const c = b.cloneNode(true); c.querySelector('.tree-action-icon')?.remove(); return c.textContent.trim(); }),
          checked, plain,
          checkMarks: items.filter((b) => b.querySelector('.tree-check')).length
        };
      });
      assert.equal(list.openedBy, 'mouse', '마우스로 열면 opened-by=mouse');
      assert.equal(list.firstOutline, '0px', `${width}: 마우스로 연 목록 첫 항목에 초점 테두리 없음`);
      assert.ok(!/rgba\(0, 0, 0, 0\)/.test(list.popoverBg), `${width}: 목록 판은 한 색으로 칠한다(${list.popoverBg})`);
      // #2234: 아래는 작은 제목 + '이 트리에서' 4칸 + 모두 보기 한 줄. 새 트리는 목록 맨 끝 줄로 옮겼다.
      assert.deepEqual(list.foot.slice(0, 3), ['이름·표지 바꾸기', '공유하기', '태그 정리'], `${width}: 이 트리에서 칸 순서`);
      assert.match(list.foot[3] || '', /^순간 정리( \(\d+\))?$/, `${width}: 순간 정리 숫자 꼴 — ${JSON.stringify(list.foot)}`);
      assert.deepEqual(list.foot.slice(4), ['✦ 트리 정리', '✦ 소개글 쓰기', '서재', '내 모든 순간'], `${width}: #2501 도우미 입구 둘 + 모두 보기 링크 둘`);
      assert.ok(list.checked.every((c) => c.bg !== 'rgba(0, 0, 0, 0)' && c.shadow === 'none'), `${width}: 지금 트리는 옅은 바탕 + ✓ — ${JSON.stringify(list.checked)}`);
      assert.ok(list.plain.every((bg) => bg === 'rgba(0, 0, 0, 0)'), `${width}: 평상시 항목 바탕 투명 — ${JSON.stringify(list.plain)}`);
      assert.equal(list.checkMarks, 1, `${width}: ✓는 지금 트리 하나`);
      // #2234: 숫자는 모두 'N개', 새 트리는 목록 맨 끝, 4칸 2×2, 모두 보기 둘, 예전 줄 문구 없음, 창은 화면 안.
      const extra = await page.evaluate(() => {
        const pop = document.getElementById('tree-popover');
        const counts = [...pop.querySelectorAll('.tree-list [data-tree-id] .tree-count')].map((el) => el.textContent.trim());
        const rows = [...pop.querySelectorAll('.tree-list > *')];
        const last = rows.at(-1);
        const actions = [...pop.querySelectorAll('.tree-actions button')];
        const rects = actions.map((b) => b.getBoundingClientRect());
        const twoByTwo = actions.length === 4 && Math.abs(rects[0].width - rects[1].width) <= 1 && Math.abs(rects[2].width - rects[3].width) <= 1 && Math.abs(rects[0].height - rects[2].height) <= 1 && Math.abs(rects[0].top - rects[1].top) <= 1 && rects[0].top < rects[2].top;
        const text = pop.textContent;
        const pr = pop.getBoundingClientRect();
        return {
          counts, twoByTwo,
          newRowLast: !!last && last.getAttribute('data-tree-action') === 'new' && /＋/.test(last.textContent || ''),
          heading: (pop.querySelector('.tree-foot-heading')?.textContent || '').trim(),
          views: [...pop.querySelectorAll('.tree-views-links button')].map((b) => b.textContent.trim()),
          oldTexts: ['개의 순간', '정리하기', '서재 전체 보기', '내 순간 전체 보기', '이 트리 관리', '이 트리 공유'].filter((t) => text.includes(t)),
          inScreen: pr.top >= 0 && pr.bottom <= innerHeight
        };
      });
      assert.ok(extra.counts.length > 0 && extra.counts.every((t) => /^[0-9]+개$/.test(t)), `${width}: 숫자 말투 N개 — ${JSON.stringify(extra.counts)}`);
      assert.ok(extra.newRowLast, `${width}: 새 트리는 목록 맨 끝 줄(점선 ＋)`);
      assert.ok(extra.twoByTwo, `${width}: 이 트리에서 4칸 2×2 같은 크기`);
      assert.match(extra.heading, /에서$/, `${width}: 작은 제목 …에서`);
      assert.deepEqual(extra.views, ['서재', '내 모든 순간'], `${width}: 모두 보기 링크 둘`);
      assert.deepEqual(extra.oldTexts, [], `${width}: 예전 줄 문구 없음 ${JSON.stringify(extra.oldTexts)}`);
      assert.ok(extra.inScreen, `${width}: 창이 화면 안 ${JSON.stringify(extra.inScreen)}`);
      if (width === 1440) {
        // 각 칸이 예전 기능을 연다(관리·공유·꼬리표·정리).
        const dialogs = { manage: '#tree-manager', share: '#share-panel', tags: '#tag-panel', cleanup: '#cleanup-panel' };
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
        const closedAfter = [];
        for (const action of ['manage', 'share', 'tags', 'cleanup']) {
          await clickToolbarTreeChoice(page);
          await page.waitForSelector('#tree-popover:not([hidden])', { timeout: 8000 });
          await page.locator(`#tree-popover [data-tree-action="${action}"]`).click();
          await page.waitForSelector(dialogs[action] + '[open]', { timeout: 8000 });
          closedAfter.push(await page.evaluate(() => document.getElementById('tree-popover').hidden));
          await page.evaluate(() => { for (const id of ['tree-manager', 'share-panel', 'tag-panel', 'cleanup-panel']) { const el = document.getElementById(id); if (el?.open) el.close(); } });
          await page.waitForTimeout(120);
        }
        assert.ok(closedAfter.every(Boolean), `1440: 칸을 누르면 목록이 닫힌다 ${JSON.stringify(closedAfter)}`);
      }
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// ─── 이슈 970: 트리 드롭다운을 실제로 열고 닫는 모습을 본다 ───
// 단추 폭·⌄ 자리·목록 아래 메뉴 순서(새 트리 → 관리 → 공유 → 꼬리표 정리)는 위 261119 시험이
// 이미 1440·390에서 잰다. 여기서는 닫힘 길과 키보드를 잰다(#940 결정): Esc·바깥 누르기로 닫히고
// aria-expanded가 false로 돌아오며, Esc에는 초점이 단추로 돌아오고, 키보드로 열어 ↑↓·Home·End로
// 항목을 옮기고 Enter로 그 트리를 연다. LT_970_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
const REQUIRE970 = process.env.LT_970_REQUIRE === '1';

test('970 실행: 트리 드롭다운은 Esc·바깥 누르기로 닫히고, 키보드로 옮기고 Enter로 연다', { skip: skip || !REQUIRE970 ? skip || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      const state = { version: 1, trees: [tree(1), tree(2)], prefs: {} };
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
      const page = await ctx.newPage();
      await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      await page.waitForTimeout(700);

      // 마우스로 열기 → Esc로 닫기: 초점이 단추로 돌아온다.
      await clickToolbarTreeChoice(page);
      await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
      assert.equal(await treeChoiceExpanded(page), 'true', `${width}: 열면 aria-expanded=true`);
      await page.keyboard.press('Escape');
      await waitTreeChoiceClosed(page, 5000);
      const afterEsc = { expanded: await treeChoiceExpanded(page), focus: await treeChoiceFocused(page) };
      assert.equal(afterEsc.expanded, 'false', `${width}: Esc로 닫으면 aria-expanded=false`);
      assert.equal(afterEsc.focus, true, `${width}: Esc로 닫으면 초점이 단추로 돌아온다`);

      // 키보드로 열기(단추에 초점을 남긴 채 Enter) → ↑↓·Home·End로 항목을 옮긴다.
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 5000 });
      assert.equal(await page.evaluate(() => document.getElementById('tree-popover')?.dataset.ltOpenedBy), 'keyboard', `${width}: 키보드로 열면 opened-by=keyboard`);
      const moved = await page.evaluate(async () => {
        const pop = document.getElementById('tree-popover');
        const items = [...pop.querySelectorAll('button')];
        const at = () => items.indexOf(document.activeElement);
        const press = (key) => new Promise((done) => {
          document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
          setTimeout(done, 30);
        });
        const first = at();
        await press('ArrowDown'); const down = at();
        await press('ArrowUp'); const up = at();
        await press('Home'); const home = at();
        await press('End'); const end = at();
        return { count: items.length, first, down, up, home, end, last: items.length - 1 };
      });
      assert.equal(moved.first, 1, `${width}: 열면 첫 항목에 초점`);
      assert.equal(moved.down, 2, `${width}: ↓로 다음 항목`);
      assert.equal(moved.up, 1, `${width}: ↑로 다시 첫 항목`);
      assert.equal(moved.home, 0, `${width}: Home은 첫 항목`);
      assert.equal(moved.end, moved.last, `${width}: End는 마지막 항목`);

      // Enter로 그 트리를 연다: 두 번째 트리 줄에 초점을 옮기고 Enter → 목록이 닫히고 주소가 그 트리를 가리킨다.
      const wantTree = await page.evaluate(() => {
        const row = [...document.querySelectorAll('#tree-popover [data-tree-id]')][1];
        row.focus();
        return row.dataset.treeId;
      });
      await page.keyboard.press('Enter');
      await waitTreeChoiceClosed(page, 10000);
      await page.waitForFunction(() => document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
      await page.waitForFunction(() => document.querySelector('iframe#view')?.contentDocument?.querySelector('button.lt-toolbar-tree-choice')?.getAttribute('aria-expanded') === 'false', null, { timeout: 5000 });
      assert.equal(await treeChoiceExpanded(page), 'false', `${width}: 트리를 고르면 목록이 닫힌다`);
      await page.waitForFunction((id) => /tree=/.test(location.hash) && new URLSearchParams(location.hash.split('?')[1] || '').get('tree') === id, wantTree, { timeout: 15000 });
      assert.ok(page.url().includes(`tree=${wantTree}`), `${width}: Enter로 고른 트리가 열린다(${page.url().split('#')[1] || ''})`);

      // 바깥 누르기로 닫기: aria-expanded가 false로 돌아온다.
      // #2134: 서재에서 트리를 고르면 서재에 남는다 — 트리 화면으로 넘어가지 않는다.
      await page.waitForFunction(() => {
        const frame = document.querySelector('iframe#view');
        return frame?.contentWindow?.location.pathname.endsWith('/track32-bookshelf.html') &&
          !!frame.contentDocument?.querySelector('button.lt-toolbar-tree-choice');
      }, null, { timeout: 5000 });
      await clickToolbarTreeChoice(page);
      await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 5000 });
      // 아이프레임 위 좌표는 부모 문서까지 클릭이 오지 않으므로 부모 머리줄 빈 곳을 누른다.
      await page.click(".app-header", { position: { x: 5, y: 5 } });
      await page.waitForFunction(() => document.getElementById('tree-popover')?.hidden, null, { timeout: 5000 });
      await page.waitForFunction(() => document.querySelector('iframe#view')?.contentDocument?.querySelector('button.lt-toolbar-tree-choice')?.getAttribute('aria-expanded') === 'false', null, { timeout: 5000 });
      assert.equal(await treeChoiceExpanded(page), 'false', `${width}: 바깥을 누르면 닫히고 aria-expanded=false`);
      assert.equal(await page.evaluate(() => document.getElementById('tree-popover')?.contains(document.activeElement)), false, `${width}: 닫힌 목록 안에 초점이 남지 않는다`);
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// #1028: 데스크탑(701px 이상)에서 메뉴 전체 스크롤 0, 목록 칸만 스크롤, 동작 4개 고정,
// 15개에서 트리 찾기·키보드·고른 트리 보이기를 숫자로 잰다. 휴대폰은 모양만 캡처한다.
test('1028 실행: 트리 목록만 스크롤하고 동작 칸은 고정이며 찾기·키보드가 동작한다', { skip: skip || !REQUIRE970 ? skip || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 300000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const numbers = [];
  async function openMenu(width, height, theme, count) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const trees = Array.from({ length: count }, (_, i) => tree(i + 1));
    const state = { version: 1, trees, prefs: {} };
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    const current = trees.at(-1);
    await page.goto(`${origin}/v41/?account=1#my/board?tree=${current.id}&moment=${current.moments[0].id}`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.waitForTimeout(600);
    await clickToolbarTreeChoice(page);
    await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
    return { ctx, page, trees };
  }
  try {
    for (const width of [1440, 1920]) {
      for (const theme of ['night', 'garden']) {
        for (const count of [3, 6, 15]) {
          const { ctx, page, trees } = await openMenu(width, 900, theme, count);
          const m = await page.evaluate(() => {
            const pop = document.getElementById('tree-popover');
            const list = pop.querySelector('.tree-list');
            const search = pop.querySelector('[data-tree-search]');
            const actions = ['new', 'manage', 'share', 'tags'].map((a) => pop.querySelector(`[data-tree-action="${a}"]`));
            const inView = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; };
            const active = pop.querySelector('[data-tree-id][aria-checked="true"]');
            const ar = active?.getBoundingClientRect(), lr = list?.getBoundingClientRect();
            return {
              menuScroll: pop.scrollHeight - pop.clientHeight,
              menuOverflow: getComputedStyle(pop).overflow,
              docScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
              listExists: !!list,
              listOver: list ? list.scrollHeight - list.clientHeight : -1,
              listVisibleRows: list ? [...list.querySelectorAll('[data-tree-id]')].filter((b) => !b.hidden).length : -1,
              searchExists: !!search,
              searchOutsideList: !!search && !search.closest('.tree-list'),
              actionsInView: actions.map((a) => !!a && inView(a)),
              listScrollTop: list ? Math.round(list.scrollTop) : -1,
              chosenInList: !!(lr && ar && ar.top >= lr.top - 1 && ar.bottom <= lr.bottom + 1)
            };
          });
          assert.equal(m.menuScroll, 0, `${width}/${theme}/${count}: 메뉴 바깥 스크롤 ${m.menuScroll}px`);
          assert.ok(/^(visible|hidden)/.test(m.menuOverflow), `${width}/${theme}/${count}: 메뉴 자체 스크롤 없음(${m.menuOverflow})`);
          assert.equal(m.docScroll, 0, `${width}/${theme}/${count}: 문서 스크롤 ${m.docScroll}px`);
          assert.equal(m.listExists, true, `${width}/${theme}/${count}: 목록 칸 존재`);
          assert.deepEqual(m.actionsInView, [true, true, true, true], `${width}/${theme}/${count}: 동작 4개 화면 안`);
          if (count === 15) {
            assert.ok(m.listOver > 0, `${width}/${theme}/15: 목록만 스크롤 가능(${m.listOver}px)`);
            assert.equal(m.searchExists, true, `${width}/${theme}/15: 트리 찾기 칸 존재`);
            assert.equal(m.searchOutsideList, true, `${width}/${theme}/15: 찾기 칸은 스크롤되는 목록 밖에 고정`);
            assert.ok(m.listScrollTop > 0, `${width}/${theme}/15: 고른 트리로 목록이 스크롤됨(${m.listScrollTop}px)`);
            assert.equal(m.chosenInList, true, `${width}/${theme}/15: 고른 트리 줄이 보임`);
            const fixed = await page.evaluate(() => {
              const pop = document.getElementById('tree-popover');
              const list = pop.querySelector('.tree-list');
              const search = pop.querySelector('[data-tree-search]');
              list.scrollTop = list.scrollHeight;
              const s = search.getBoundingClientRect(), p = pop.getBoundingClientRect();
              return { searchTop: Math.round(s.top), menuTop: Math.round(p.top), searchBottom: Math.round(s.bottom), menuBottom: Math.round(p.bottom), listScrollTop: Math.round(list.scrollTop) };
            });
            assert.ok(fixed.searchTop >= fixed.menuTop, `${width}/${theme}/15: 목록 맨 아래에서도 찾기 칸이 메뉴 안(top ${fixed.searchTop} ≥ ${fixed.menuTop})`);
            assert.ok(fixed.searchBottom <= fixed.menuBottom, `${width}/${theme}/15: 찾기 칸 아래쪽도 메뉴 안(bottom ${fixed.searchBottom} ≤ ${fixed.menuBottom})`);
            m.searchFixed = fixed;
            await page.fill('[data-tree-search]', trees.at(-1).subject);
            const found = await page.evaluate(() => [...document.querySelectorAll('#tree-popover [data-tree-id]')].filter((b) => !b.hidden).map((b) => b.querySelector('.tree-name').textContent.trim()));
            assert.deepEqual(found, [trees.at(-1).subject], `${width}/${theme}/15: 찾기로 한 줄만 남음(${JSON.stringify(found)})`);
            m.searchFound = found.length;
            await page.fill('[data-tree-search]', '');
            await page.evaluate(() => document.querySelector('#tree-popover [data-tree-id]')?.focus());
            await page.keyboard.press('ArrowDown');
            m.keyboardDown = await page.evaluate((id) => document.activeElement?.getAttribute('data-tree-id') === id, trees[1].id);
            assert.equal(m.keyboardDown, true, `${width}/${theme}/15: ↓로 두 번째 줄`);
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.getElementById('tree-popover')?.hidden, null, { timeout: 5000 });
            await page.frameLocator('iframe#view').locator('button.lt-toolbar-tree-choice[aria-expanded="false"]').waitFor({state:'attached',timeout:5000});
            m.escapeClosed = await page.evaluate(() => document.querySelector('iframe#view')?.contentDocument?.querySelector('button.lt-toolbar-tree-choice')?.getAttribute('aria-expanded') === 'false');
            assert.equal(m.escapeClosed, true, `${width}/${theme}/15: Esc로 닫힘`);
          } else {
            assert.equal(m.listOver, 0, `${width}/${theme}/${count}: 넘치지 않으면 목록 스크롤 0`);
            assert.equal(m.searchExists, false, `${width}/${theme}/${count}: 8개 미만은 찾기 칸 없음`);
          }
          if (SHOT) {
            mkdirSync(SHOT, { recursive: true });
            if (await page.evaluate(() => document.getElementById('tree-popover')?.hidden)) await clickToolbarTreeChoice(page);
            await page.screenshot({ path: `${SHOT}/desktop-${width}-${theme}-${count}.png` });
          }
          numbers.push({ width, theme, count, ...m });
          await ctx.close();
        }
      }
    }
    // #1079: 휴대폰도 데스크탑과 같은 규칙 — 목록만 스크롤하고 동작 칸·찾기 칸이 고정된다.
    for (const theme of ['night', 'garden']) {
      for (const count of [1, 15]) {
        const { ctx, page, trees } = await openMenu(390, 844, theme, count);
        const m = await page.evaluate(() => {
          const pop = document.getElementById('tree-popover');
          const list = pop.querySelector('.tree-list');
          const search = pop.querySelector('[data-tree-search]');
          const actions = ['new', 'manage', 'share', 'tags'].map((a) => pop.querySelector(`[data-tree-action="${a}"]`));
          const inView = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; };
          const active = pop.querySelector('[data-tree-id][aria-checked="true"]');
          const ar = active?.getBoundingClientRect(), lr = list?.getBoundingClientRect();
          return {
            menuScroll: pop.scrollHeight - pop.clientHeight,
            menuOverflow: getComputedStyle(pop).overflow,
            docScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
            listExists: !!list,
            listOver: list ? list.scrollHeight - list.clientHeight : -1,
            searchExists: !!search,
            searchOutsideList: !!search && !search.closest('.tree-list'),
            actionsInView: actions.map((a) => !!a && inView(a)),
            listScrollTop: list ? Math.round(list.scrollTop) : -1,
            chosenInList: !!(lr && ar && ar.top >= lr.top - 1 && ar.bottom <= lr.bottom + 1)
          };
        });
        assert.equal(m.menuScroll, 0, `390/${theme}/${count}: 메뉴 바깥 스크롤 ${m.menuScroll}px`);
        assert.ok(/^(visible|hidden)/.test(m.menuOverflow), `390/${theme}/${count}: 메뉴 자체 스크롤 없음(${m.menuOverflow})`);
        assert.equal(m.docScroll, 0, `390/${theme}/${count}: 문서 스크롤 ${m.docScroll}px`);
        assert.equal(m.listExists, true, `390/${theme}/${count}: 목록 칸 존재`);
        assert.deepEqual(m.actionsInView, [true, true, true, true], `390/${theme}/${count}: 동작 4개 화면 안`);
        assert.equal(m.searchExists, count >= 8, `390/${theme}/${count}: 찾기 칸 ${count >= 8 ? '있음' : '없음'}`);
        if (count === 15) {
          assert.ok(m.listOver > 0, `390/${theme}/15: 목록만 스크롤 가능(${m.listOver}px)`);
          assert.equal(m.searchOutsideList, true, `390/${theme}/15: 찾기 칸은 목록 밖에 고정`);
          assert.ok(m.listScrollTop > 0 && m.chosenInList, `390/${theme}/15: 고른 트리로 목록이 스크롤됨`);
          await page.fill('[data-tree-search]', trees.at(-1).subject);
          const found = await page.evaluate(() => [...document.querySelectorAll('#tree-popover [data-tree-id]')].filter((b) => !b.hidden).map((b) => b.querySelector('.tree-name').textContent.trim()));
          assert.deepEqual(found, [trees.at(-1).subject], `390/${theme}/15: 찾기로 한 줄만 남음`);
        } else {
          assert.equal(m.listOver, 0, `390/${theme}/1: 넘치지 않으면 목록 스크롤 0`);
        }
        if (SHOT) { mkdirSync(SHOT, { recursive: true }); await page.screenshot({ path: `${SHOT}/phone-390-${theme}-${count}.png` }); }
        numbers.push({ width: 390, theme, count, ...m });
        await ctx.close();
      }
    }
    if (SHOT) writeFileSync(`${SHOT}/numbers.json`, JSON.stringify(numbers, null, 2));
    console.log('MENU_1028_NUMBERS', JSON.stringify(numbers));
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});


// #2234: 창 높이는 목록 길이를 따른다. 짧은 목록은 창도 짧고(목록 끝과 4칸 사이 빈 칸 24px 이하), 긴 목록은 화면 안에서 목록만 스크롤한다.
test('2234 트리 고르기 창: 짧으면 내용 높이, 길면 화면 안에서 목록만 스크롤(390·1440 × 밤·정원)', { skip: skip || !REQUIRE970 ? skip || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 300000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const theme of ['night', 'garden']) {
        for (const count of [2, 12]) {
          const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
          await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
          await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
          const trees = Array.from({ length: count }, (_, i) => tree(i + 1));
          const state = { version: 1, trees, prefs: {} };
          await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
          const page = await ctx.newPage();
          const current = trees.at(-1);
          await page.goto(`${origin}/v41/?account=1#my/board?tree=${current.id}&moment=${current.moments[0].id}`, { waitUntil: 'load', timeout: 60000 });
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.waitForTimeout(600);
          await clickToolbarTreeChoice(page);
          await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, { timeout: 10000 });
          const m = await page.evaluate(() => {
            const pop = document.getElementById('tree-popover');
            const list = pop.querySelector('.tree-list');
            const foot = pop.querySelector('.tree-foot');
            const rows = [...list.children];
            const pr = pop.getBoundingClientRect(), lr = list.getBoundingClientRect(), fr = foot.getBoundingClientRect();
            const lastRow = rows.at(-1).getBoundingClientRect();
            return {
              vh: innerHeight,
              popTop: Math.round(pr.top), popBottom: Math.round(pr.bottom),
              listOver: list.scrollHeight - list.clientHeight,
              gapToFoot: Math.round(fr.top - lastRow.bottom),
              footToBottom: Math.round(pr.bottom - fr.bottom),
              footInPop: fr.bottom <= pr.bottom + 1,
              listBottomVsFoot: Math.round(fr.top - lr.bottom)
            };
          });
          const tag = `${width}/${theme}/${count}`;
          assert.ok(m.popTop >= 0 && m.popBottom <= m.vh, `${tag}: 창이 화면 안(${m.popTop}~${m.popBottom}/${m.vh})`);
          assert.ok(m.footInPop, `${tag}: 4칸·링크 줄이 창 안에 있다`);
          if (count === 2) {
            assert.ok(m.gapToFoot <= 24, `${tag}: 목록 끝과 4칸 사이 빈 칸 ${m.gapToFoot}px(24px 이하)`);
            assert.ok(m.footToBottom <= 24, `${tag}: 4칸 아래 빈 칸 ${m.footToBottom}px(24px 이하)`);
            assert.equal(m.listOver, 0, `${tag}: 짧은 목록은 스크롤 없음`);
          } else {
            assert.ok(m.listOver > 0, `${tag}: 긴 목록은 목록 안쪽만 스크롤(${m.listOver}px)`);
            assert.ok(m.listBottomVsFoot <= 8, `${tag}: 4칸이 목록 바로 아래(${m.listBottomVsFoot}px)`);
          }
          await ctx.close();
        }
      }
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

test('#1246 모든 화면의 순간 추가만 장미색·둘러보기 테두리', {skip: REQUIRE ? false : skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행', timeout:180000}, async()=>{
  if(skip)assert.fail(skip);
  const server=await serve(),base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  try{
    for(const width of [1440,390])for(const theme of ['night','garden']){
      const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
      try{
        await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1')},theme);
        const state={version:1,trees:[tree(1),tree(2)],prefs:{}};
        await ctx.route('**/*',r=>{
          const u=new URL(r.request().url());
          if(u.origin!==base)return r.abort();
          if(u.pathname==='/api/workspace')return r.fulfill({status:200,json:{revision:1,state,subject:'header-color-test',writeSubjectBound:true,savedAt:'2026-11-18T09:00:00Z'}});
          if(u.pathname.startsWith('/api/'))return r.fulfill({status:200,json:{ok:true,items:[],trees:0,moments:0}});
          return r.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/?account=1#home');
        await page.waitForFunction(()=>window.LT41?.trees?.length===2&&document.body.dataset.member==='in');
        const read=()=>page.evaluate(()=>{
          const sample=document.createElement('span');
          sample.style.backgroundColor='var(--lt-cta-rose)';sample.style.color='var(--lt-cta-white)';document.body.append(sample);
          const rose=getComputedStyle(sample).backgroundColor,white=getComputedStyle(sample).color;sample.remove();
          const info=e=>{const s=getComputedStyle(e);return{id:e.id,bg:s.backgroundColor,ink:s.color,selectedView:!!e.dataset.view&&e.getAttribute('aria-current')==='true',visible:e.checkVisibility({checkVisibilityCSS:true})}};
          const explore=document.getElementById('community-menu'),cs=getComputedStyle(explore),er=explore.getBoundingClientRect();
          const icon=explore.querySelector('svg'),ir=icon.getBoundingClientRect(),header=document.querySelector('.app-header').getBoundingClientRect();
          const picker=document.getElementById('record-menu').getBoundingClientRect();
          const hit=document.elementFromPoint(er.x+er.width/2,er.y+er.height/2);
          return {rose,white,head:info(document.getElementById('write-menu')),fab:info(document.getElementById('mobile-add')),
            explore:{...info(explore),current:explore.getAttribute('aria-current')==='true',border:cs.borderTopWidth,borderColor:cs.borderTopColor,borderStyle:cs.borderTopStyle,radius:parseFloat(cs.borderTopLeftRadius),deco:cs.textDecorationLine,weight:cs.fontWeight,icon:ir.width>0&&ir.height>0&&icon.getAttribute('stroke')==='currentColor'&&icon.getAttribute('fill')==='none'&&icon.getAttribute('aria-hidden')==='true',labelVisible:explore.querySelector('.community-menu-label').checkVisibility(),width:er.width,height:er.height,inside:er.left>=header.left&&er.right<=header.right&&er.top>=header.top&&er.bottom<=header.bottom,hit:hit===explore||explore.contains(hit),pickerOverlap:Math.max(0,Math.min(er.right,picker.right)-Math.max(er.left,picker.left))},
            headerHeight:Math.round(header.height),overflow:document.documentElement.scrollWidth-innerWidth,
            tabs:[...document.querySelectorAll('#tree-views button[data-view]')].map(e=>({border:getComputedStyle(e).borderTopWidth,borderColor:getComputedStyle(e).borderTopColor,ink:getComputedStyle(e).color,deco:getComputedStyle(e).textDecorationLine,current:e.getAttribute('aria-current')==='true'})),
            other:[...document.querySelectorAll('.app-header button,.app-header a')].filter(e=>!['write-menu','mobile-add'].includes(e.id)&&e.checkVisibility({checkVisibilityCSS:true})).map(info)};
        });
        let idleExplore;
        for(const [name,hash] of [['home','#home'],...SCREENS,['community','#explore']]){
          if(name==='community'){
            if(width===390){await page.locator('#mobile-more').click();await page.locator('#header-overflow button').filter({hasText:/^둘러보기$/}).click();}
            else await page.locator('#community-menu').click();
          }
          else await page.evaluate(h=>location.hash=h,hash);
          await page.mouse.move(2,300);
          if(name==='community')await page.waitForFunction(()=>document.body.classList.contains('community-screen'));
          else if(name==='home')await page.waitForFunction(()=>document.body.classList.contains('home-existing'));
          else await page.waitForFunction(h=>[...document.querySelectorAll('iframe')].some(f=>f.checkVisibility()&&f.contentWindow?.location.href.includes(h)),({shelf:'track32-bookshelf',book:'track59-sketchbook',board:'track58-pinboard',map:'track56-network'})[name]);
          const m=await read(),key=[width,theme,name].join('/');
          assert.equal(m.head.bg,m.rose,key+' 머리줄 배경');
          assert.equal(m.head.ink,m.white,key+' 머리줄 글자');
          if(width===390){assert.equal(m.fab.bg,m.rose,key+' 휴대폰 배경');assert.equal(m.fab.ink,m.white,key+' 휴대폰 글자');}
          assert.deepEqual(m.other.filter(b=>b.bg===m.rose&&!b.selectedView),[],key+' 다른 머리줄 단추에 장미색 없음');
          if(width===1440)assert.equal(m.head.visible,true,key+' 머리줄 순간 추가 표시');
          else if(!['home','community'].includes(name))assert.equal(m.fab.visible,true,key+' 휴대폰 순간 추가 표시');
          const e=m.explore;
          if(width===390){
            assert.equal(e.visible,false,key+' 둘러보기는 더보기 안으로 접힘');
            await page.locator('#mobile-more').click();
            await page.locator('#header-overflow button').filter({hasText:/^둘러보기$/}).waitFor({state:'visible'});
            await page.locator('#mobile-more').click();
          }else{
          assert.ok(e.visible&&e.icon&&e.inside&&e.hit&&e.pickerOverlap===0,key+' 둘러보기 아이콘·실제 누름 영역·겹침 0 '+JSON.stringify(e));
          assert.ok(e.width>=44&&e.height>=44,key+' 둘러보기 44px 누름 영역');
          assert.equal(e.bg,'rgba(0, 0, 0, 0)',key+' 투명 배경');
          assert.equal(e.border,'1px',key+' 테두리');
          assert.equal(e.borderStyle,'solid',key+' 테두리 모양');
          // #1802 디자인 기준 ⑤(대표 결정 11-30): 둘러보기도 다른 탭과 같은 둥글기 8이다(알약 22+ 아님).
          assert.equal(e.radius,8,key+' 둥글기 8(⑤ 메뉴 탭)');
          assert.equal(e.deco,'none',key+' 밑줄 없음');
          assert.equal(e.labelVisible,width===1440,key+' 넓은 화면만 글자 표시');
          }
          assert.equal(e.current,name==='community',key+' 현재 둘러보기 표시');
          assert.ok(m.tabs.every(t=>t.current?t.border==='1px'&&t.borderColor===t.ink:t.border==='0px'||t.borderColor==='rgba(0, 0, 0, 0)'),key+' 선택 탭만 테두리');
          assert.equal(m.overflow,0,key+' 가로 넘침 0');
          if(width===390)assert.equal(m.headerHeight,57,key+' 머리줄 57px');
          if(name==='home')idleExplore=e;
          if(name==='community'&&width===1440){
            assert.notEqual(e.borderColor,idleExplore.borderColor,key+' 현재 테두리 강조');
            assert.notEqual(e.ink,idleExplore.ink,key+' 현재 글자 강조');
            // #1802: 지금 화면은 금색 테두리·글자로만 표시한다 — 굵기는 여섯 탭 모두 500으로 같다.
            assert.equal(e.weight,idleExplore.weight,key+' 현재 글자 굵기는 다른 탭과 같다');
          }
          console.log(key,JSON.stringify(m));
        }
      }finally{await ctx.close();}
    }
  }finally{await browser.close();await new Promise(r=>server.close(r));}
});

test('#1367 4번: 트리 고르기 목록은 바깥 누름·안쪽 화면 누름·Esc로 닫히고 초점이 돌아온다(390·1440 × 밤·정원)', { skip: skip || !REQUIRE ? skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행' : false, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [1440, 390]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      const state = { version: 1, trees: [tree(1), tree(2)], prefs: {} };
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
      const page = await ctx.newPage();
      try {
        await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load', timeout: 60000 });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        const hidden = () => page.evaluate(() => document.getElementById('tree-popover')?.hidden !== false);
        const open = async () => { assert.equal(await hidden(), true, '처음에는 닫혀 있다'); await clickToolbarTreeChoice(page); await page.waitForFunction(() => !document.getElementById('tree-popover')?.hidden, null, {timeout:5000}); assert.equal(await hidden(), false, '트리 고르기를 누르면 열린다'); };

        // 머리줄 빈 곳(테마 단추)을 눌러도 창을 닫기만 하고 테마는 바뀌지 않는다.
        await open();
        const themeBefore = await page.evaluate(() => localStorage.getItem('lt41.theme'));
        await page.click('#theme-toggle');
        assert.equal(await hidden(), true, `${width}/${theme}: 바깥 누름으로 닫힌다`);
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.theme')), themeBefore, `${width}/${theme}: 바깥 누름이 다른 동작을 실행하지 않는다`);

        // 안쪽 화면(iframe)을 눌러도 닫힌다.
        await open();
        // 목록 아래쪽의 안쪽 화면을 실제 마우스로 누른다(목록은 y≈497에서 끝난다).
        if (width === 1440) {
          await page.mouse.click(width - 40, 700);
        } else {
          const outsidePoint = await page.evaluate(() => {
            const rect = document.querySelector('#tree-popover').getBoundingClientRect();
            if (rect.top <= 4) return null;
            return { x: Math.min(innerWidth - 2, rect.right - 8), y: rect.top / 2 };
          });
          assert.ok(outsidePoint, `${width}/${theme}: sheet has an outside region above it`);
          await page.mouse.click(outsidePoint.x, outsidePoint.y);
        }
        assert.equal(await page.locator('#share-panel').evaluate(dialog => dialog.open), false, `${width}/${theme}: closing press does not open share panel`);
        assert.equal(await hidden(), true, `${width}/${theme}: 안쪽 화면 누름으로 닫힌다`);

        // Esc로 닫고 초점은 트리 고르기 단추로 돌아온다.
        await open();
        await page.keyboard.press('Escape');
        assert.equal(await hidden(), true, `${width}/${theme}: Esc로 닫힌다`);
        await page.waitForFunction(() => document.querySelector('iframe#view')?.contentDocument?.activeElement?.matches('button.lt-toolbar-tree-choice'), null, {timeout:5000});
        assert.equal(await treeChoiceFocused(page), true, `${width}/${theme}: 닫힌 뒤 초점 복귀`);
        if (width === 1440) {
          await page.evaluate(() => {
            const button = document.createElement('button');
            button.id = 'share-under-picker-test';
            button.textContent = '??';
            Object.assign(button.style, { position: 'fixed', right: '30px', bottom: '120px', zIndex: '2147483647' });
            button.onclick = () => document.getElementById('share-menu').click();
            document.body.append(button);
          });
          await open();
          await page.locator('#share-under-picker-test').click();
          assert.equal(await hidden(), true, `${width}/${theme}: ? ??? ??? ???`);
          assert.equal(await page.locator('#share-panel').evaluate(dialog => dialog.open), false, `${width}/${theme}: ? ??? ?? ?? ??? ???`);
          await page.locator('#share-under-picker-test').click();
          await page.locator('#share-panel[open]').waitFor({state:'visible',timeout:5000});
          assert.equal(await page.locator('#share-panel').evaluate(dialog => dialog.open), true, `${width}/${theme}: ? ?? ?? ??? ????`);
          await page.locator('#share-panel [data-close="share-panel"]').click();
          await page.locator('#share-panel').waitFor({state:'hidden',timeout:5000});
          await page.locator('#share-under-picker-test').evaluate(button => button.remove());
        }
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
});


// #1350: 실제 머리줄에서 상태별 간격과 가로 넘침, 로그인 확정 CLS를 검증한다.
const REQUIRE_GAP = process.env.LT_HEADER_GAP_REQUIRE === '1' || REQUIRE;
test('#1350 머리줄 오른쪽 간격: 390·844·1440 × 밤·정원 × 로그인·로그아웃·확인 중', {
  skip: skip || !REQUIRE_GAP ? skip || '간격 시험을 실행하도록 설정하지 않음' : false,
  timeout: 240000
}, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const measurements = [];
  try {
    for (const width of [390, 844, 1440]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : width === 844 ? 390 : 900 },
        reducedMotion: 'reduce'
      });
      try {
        await ctx.route('**/api/**', route => route.fulfill({ status: 200,
          contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        const page = await ctx.newPage();
        await page.goto(base + '/v41/#home', { waitUntil: 'load' });
        await page.waitForSelector('#theme-toggle');
        for (const auth of ['로그아웃', '로그인', '확인 중']) {
          const result = await page.evaluate(async ({ theme, auth }) => {
            const root = document.documentElement;
            root.dataset.ltTheme = theme;
            root.dataset.ltAuthPhase = auth === '확인 중' ? 'pending' : 'ready';
            root.dataset.ltAuthHint = auth === '로그아웃' ? 'out' : 'in';
            document.body.dataset.member = auth === '로그아웃' ? 'out' : 'in';
            const write = document.getElementById('write-menu');
            write.hidden = auth !== '로그인';
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            const themeButton = document.getElementById('theme-toggle').getBoundingClientRect();
            const slot = document.querySelector('.header-actions > .account-slot').getBoundingClientRect();
            const more = document.getElementById('mobile-more').getBoundingClientRect();
            return { gap: Math.round((slot.left - themeButton.right) * 100) / 100,
              slotWidth: Math.round(slot.width), menuGap: Math.round((more.left - themeButton.right)*100)/100,
              overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
          }, { theme, auth });
          const label = width + '/' + theme + '/' + auth;
          if (width === 1440) {
            const expected = auth === '로그아웃' ? 12 : 146;
            assert.equal(result.gap, expected, label + ': 테마와 계정 사이 간격');
            assert.equal(result.slotWidth, 80, label + ': 계정 칸 폭');
          } else if (width === 390) {
            // #2542: 휴대폰 계정 칸은 보인다 — 테마와 칸 사이 8px, 칸 폭은 상태별 실제 단추 폭(로그아웃 56·로그인/확인 중 44).
            assert.equal(result.gap, 8, label + ': 휴대폰 테마와 계정 칸 사이 8px');
            assert.equal(result.slotWidth, auth === '로그아웃' ? 56 : 44, label + ': 휴대폰 계정 칸 폭');
          } else {
            // #1581 후속: 가로 짧은 화면에서도 계정 칸은 보인다 — 테마와 칸 사이 8px, 칸 폭은 상태별 실제 단추 폭(로그아웃 76·로그인/확인 중 44).
            assert.equal(result.gap, 8, label + ': 가로 작은 화면 테마와 계정 칸 사이 8px');
            assert.equal(result.slotWidth, auth === '로그아웃' ? 76 : 44, label + ': 가로 작은 화면 계정 칸 폭');
          }
          assert.equal(result.overflow, 0, label + ': 가로 넘침 0');
          measurements.push({ width, theme, auth, ...result });
          if (process.env.LT_HEADER_GAP_SHOT_DIR &&
              (auth === '로그인' || auth === '로그아웃')) {
            mkdirSync(process.env.LT_HEADER_GAP_SHOT_DIR, { recursive: true });
            await page.screenshot({ path: process.env.LT_HEADER_GAP_SHOT_DIR +
              '/머리줄-' + width + '-' + theme + '-' + auth + '.png' });
          }
        }

        // #1350: 로그인 흔적이 없는 확인 중 상태에서는 hidden 속성이 늦어도 예약 칸이 없어야 한다.
        const noHint = await page.evaluate(async () => {
          const root = document.documentElement;
          const write = document.getElementById('write-menu');
          document.body.dataset.member = 'out';
          root.dataset.ltAuthPhase = 'pending';
          delete root.dataset.ltAuthHint;
          write.hidden = false;
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          const gap = () => {
            const a = document.getElementById('theme-toggle').getBoundingClientRect();
            const slot = document.querySelector('.header-actions > .account-slot');
            const b = (slot.getClientRects().length ? slot : document.getElementById('mobile-more')).getBoundingClientRect();
            return Math.round((b.left - a.right) * 100) / 100;
          };
          const before = gap();
          let cls = 0;
          const observer = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) if (!entry.hadRecentInput) cls += entry.value;
          });
          observer.observe({ type: 'layout-shift', buffered: false });
          root.dataset.ltAuthPhase = 'ready';
          root.dataset.ltAuthHint = 'out';
          write.hidden = true;
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          observer.disconnect();
          return { before, after: gap(), cls };
        });
        const compactGap = width === 1440 ? 12 : 8;
        assert.equal(noHint.before, compactGap,
          width + '/' + theme + ': 로그인 흔적이 없으면 확인 중에도 예약 칸을 두지 않는다');
        assert.equal(noHint.after, compactGap,
          width + '/' + theme + ': 로그아웃 확정 후 같은 간격을 유지한다');
        assert.ok(noHint.cls <= 0.01,
          width + '/' + theme + ': 로그인 흔적 없는 상태의 로그아웃 확정 CLS 0.01 이하');
        measurements.push({ width, theme, auth: '로그인 흔적 없는 확인 중', ...noHint });
        const cls = await page.evaluate(async () => {
          const root = document.documentElement;
          const write = document.getElementById('write-menu');
          document.body.dataset.member = 'in';
          root.dataset.ltAuthPhase = 'pending';
          root.dataset.ltAuthHint = 'in';
          write.hidden = true;
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          let total = 0;
          const observer = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) if (!entry.hadRecentInput) total += entry.value;
          });
          observer.observe({ type: 'layout-shift', buffered: false });
          root.dataset.ltAuthPhase = 'ready';
          write.hidden = false;
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          observer.disconnect();
          return total;
        });
        assert.ok(cls <= 0.01, width + '/' + theme + ': 로그인 확정 CLS ' + cls + ' ≤ 0.01');
        measurements.push({ width, theme, auth: '확정 전환', cls });
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
  console.log('#1350 머리줄 측정 결과', JSON.stringify(measurements));
});

// #1488 3·4·5·7번(공통 틀 #1452 점검): 390 머리줄 오른쪽 세 단추(테마·계정·☰) 간격 8px로 같게, 보기 탭·로고 누름 44px,
// '+ 순간 추가' 마우스 올림 변화(--lt-role-hover-* 토큰), 공개 감상 '둘러보기'는 로고 바로 뒤·390 글자 12px 이상·390 탭은 내 트리 390 규칙.
test('#1488 머리줄: 390 오른쪽 간격 8px·누름 44px·순간 추가 올림 변화·공개 감상 둘러보기 자리', { skip: skip || !REQUIRE ? skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행' : false, timeout: 420000 }, async () => {
  const { openShellState, BOX_FN } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  const header = (page) => page.evaluate((boxSrc) => {
    const box = new Function('return ' + boxSrc)();
    const vis = (id) => box('#' + id);
    const account = vis('account-avatar') || vis('account-entry');
    const theme = vis('theme-toggle'), more = vis('mobile-more');
    const tabs = [...document.querySelectorAll('#tree-views button[data-view]')].map((b) => ({ t: b.textContent.trim(), b: box(b) })).filter((x) => x.b);
    const label = document.querySelector('#community-menu .community-menu-label');
    return { theme, account, more, brand: box('.app-header .brand'), community: box('#community-menu'), labelSize: label && label.getClientRects().length ? parseFloat(getComputedStyle(label).fontSize) : null, tabs: tabs.map((x) => ({ t: x.t, w: x.b.w, h: x.b.h, x: x.b.x })) };
  }, BOX_FN.toString());
  try {
    // 3번: 390 로그인·로그아웃 모두 테마→계정 단추 간격이 8px로 같다(#2542: 계정 단추가 오른쪽에 붙는다).
    for (const theme of ['night', 'garden']) for (const kind of ['member', 'guest']) {
      const { ctx, page } = await openShellState(browser, origin, { kind, screen: kind === 'member' ? 'book' : 'home', width: 390, height: 844, theme });
      try {
        const h = await header(page);
        const gap = Math.round((h.account.x - h.theme.r) * 10) / 10;
        rows.push({ case: '390-gap', theme, kind, gap, account: h.account });
        assert.ok(h.account, '휴대폰에서도 계정 단추(동그라미·로그인)가 보인다(#2542)');
        assert.ok(Math.abs(gap - 8) <= 0.5, `390 ${theme} ${kind}: 테마→계정 ${gap}px — 8px`);
        assert.ok(h.more.x < h.brand.x, '☰가 로고보다 왼쪽에 있다');
        assert.ok(h.more.w >= 44 && h.more.h >= 44, '메뉴 단추 누름 44px 이상');
        assert.ok(h.brand.h >= 44, `390 로고 링크 높이 44px 이상(${h.brand.h})`);
      } finally { await ctx.close(); }
    }
    // 4번: 보기 탭(책 포함)과 로고 링크의 누름 크기 44px 이상.
    const memberHeaders = {};
    for (const [width, height] of [[844, 390], [1440, 900], [2560, 1440]]) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'member', screen: 'book', width, height });
      try {
        const h = await header(page);
        memberHeaders[width] = h;
        rows.push({ case: 'taps', width, brand: h.brand, tabs: h.tabs });
        assert.equal(h.tabs.length, 5, width + ': 보기 탭 다섯');
        for (const t of h.tabs) assert.ok(t.w >= 44 && t.h >= 44, `${width} '${t.t}' 탭 누름 ${t.w}×${t.h} — 44px 이상`);
        assert.ok(h.brand.h >= 44, `${width} 로고 링크 높이 44px 이상(${h.brand.h})`);
        if (width === 1440) {
          // 5번: '+ 순간 추가'에 마우스를 올리면 바탕·테두리가 바뀐다(탭 올림과 같은 역할 토큰).
          for (const theme of ['night', 'garden']) {
            await page.evaluate((t) => { document.documentElement.dataset.ltTheme = t; }, theme);
            await page.mouse.move(5, 300);
            await page.waitForTimeout(200);
            // 계산값 글자가 아니라 실제로 그려진 화소로 본다 — 단추와 둘레 6px의 화소가 올림 전후로 달라져야 한다(두 테마 모두).
            const btn = await page.evaluate(BOX_FN, '#write-menu');
            const clip = { x: btn.x - 6, y: btn.y - 6, width: btn.w + 12, height: btn.h + 12 };
            const before = await page.screenshot({ clip });
            await page.hover('#write-menu');
            await page.waitForTimeout(300);
            const after = await page.screenshot({ clip });
            // 두 캡처를 브라우저 캔버스로 읽어 화소마다 RGB 차(합 24 초과)를 센다.
            const changed = await page.evaluate(async ([a, b]) => {
              const load = (src) => new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = 'data:image/png;base64,' + src; });
              const [ia, ib] = await Promise.all([load(a), load(b)]);
              const read = (im) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };
              const da = read(ia), db = read(ib);
              let diff = 0;
              for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 24) diff++;
              return diff / (ia.width * ia.height);
            }, [before.toString('base64'), after.toString('base64')]);
            rows.push({ case: 'hover-add', theme, changed });
            assert.ok(changed >= 0.05, `${theme}: '+ 순간 추가' 올림에 보이는 변화가 있다(바뀐 화소 ${Math.round(changed * 1000) / 10}%)`);
          }
        }
      } finally { await ctx.close(); }
    }
    // 7번: 공개 감상 '둘러보기'는 로고 바로 뒤(내 트리와 같은 자리), 390 글자 12px 이상, 390 탭은 내 트리 390과 같은 규칙.
    for (const [width, height] of [[844, 390], [1440, 900], [2560, 1440]]) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen: 'book', width, height });
      try {
        const h = await header(page);
        const own = memberHeaders[width];
        rows.push({ case: 'public-order', width, brand: h.brand, community: h.community, tabs: h.tabs, ownCommunity: own.community });
        assert.ok(h.community, width + ': 공개 감상 둘러보기가 보인다');
        assert.ok(h.tabs.every((t) => t.x > h.community.r), `${width}: 둘러보기가 보기 탭보다 앞(로고 바로 뒤)`);
        assert.ok(Math.abs((h.community.x - h.brand.r) - (own.community.x - own.brand.r)) <= 1, `${width}: 로고→둘러보기 간격이 내 트리와 같다(${h.community.x - h.brand.r} / ${own.community.x - own.brand.r})`);
      } finally { await ctx.close(); }
    }
    {
      const own = await openShellState(browser, origin, { kind: 'member', screen: 'book', width: 390, height: 844 });
      const ownTabs = (await header(own.page)).tabs.map((t) => t.t);
      await own.ctx.close();
      for (const theme of ['night', 'garden']) {
        const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen: 'book', width: 390, height: 844, theme });
        try {
          const h = await header(page);
          rows.push({ case: 'public-390', theme, labelSize: h.labelSize, tabs: h.tabs.map((t) => t.t), ownTabs, community: h.community });
          assert.ok(h.community, '390 공개 감상 둘러보기가 보인다');
          assert.ok(h.labelSize >= 12, `390 ${theme} 둘러보기 글자 12px 이상(${h.labelSize})`);
          assert.deepEqual(h.tabs.map((t) => t.t), ownTabs, '390 공개 감상 보기 탭은 내 트리 390과 같다');
        } finally { await ctx.close(); }
      }
    }
  } finally {
    console.log('#1488 머리줄', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1802: 위쪽 공통 메뉴는 여섯 탭(둘러보기·서재·트리·보드·책·지도)이 화면·상태마다 같은 모양·같은 자리이고,
// '지금 화면'은 한 가지 방식으로 정확히 하나만 켜진다. 1440은 머리줄, 390은 ☰ 메뉴 안에서 잰다.
test('#1802 위쪽 공통 메뉴: 여섯 탭 같은 모양·같은 자리, 지금 화면 하나(1440·390 × 밤·정원)', { skip: skip || !REQUIRE ? skip || 'LT_TOPMENU_REQUIRE=1 일 때 실행' : false, timeout: 600000 }, async () => {
  const { openShellState, SCREEN_FILES } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  const LABELS = ['둘러보기', '서재', '트리', '보드', '책', '지도'];
  const measure = (page) => page.evaluate((labels) => {
    const shape = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        // #2542: 로그아웃 이동판 항목에는 자물쇠(🔒)가 붙는다 — 이름은 자물쇠를 떼고 본다.
        label: el.textContent.trim().replace(/🔒$/, ''), x: Math.round(r.left * 10) / 10, y: Math.round(r.top * 10) / 10,
        w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
        radius: Math.round(parseFloat(cs.borderTopLeftRadius) * 10) / 10,
        size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight),
        ink: cs.color, bg: cs.backgroundColor, border: parseFloat(cs.borderTopWidth),
        borderColor: cs.borderTopColor, deco: cs.textDecorationLine,
        current: el.getAttribute('aria-current') === 'true'
      };
    };
    const top = [...document.querySelectorAll('#community-menu, #tree-views button[data-view]')].filter((el) => el.getClientRects().length);
    const menu = [...document.querySelectorAll('#header-overflow [role="menuitem"]')];
    const six = labels.map((label) => menu.find((b) => b.textContent.trim().startsWith(label))).filter(Boolean);
    // ☰ 메뉴 항목은 따로 센다(menuCurrent) — 머리줄 자체의 표시만 본다.
    const current = [...document.querySelectorAll('.app-header [aria-current]:not([aria-current="false"])')].filter((b) => !b.closest('#header-overflow'));
    const brand = document.querySelector('.app-header .brand');
    return {
      tabs: top.map(shape), six: six.map(shape),
      menuCurrent: menu.filter((b) => b.getAttribute('aria-current') === 'true').map((b) => b.textContent.trim()),
      headerCurrent: current.map((b) => b.textContent.trim().slice(0, 12)),
      brandCurrent: brand?.getAttribute('aria-current') || null,
      brand: brand ? shape(brand) : null,
      // #1802: 로고는 좌우 8px를 덮는 ::after로 누름 영역을 넓힌다 — 보이는 글자가 줄어도 실제로 눌리는 폭을 잰다.
      brandHit: (() => {
        if (!brand) return null;
        const r = brand.getBoundingClientRect();
        const inside = (x) => { const el = document.elementFromPoint(x, r.top + r.height / 2); return !!el && (el === brand || brand.contains(el)); };
        // 좌우 8px 띠는 ::after가 덮는다 — 띠 안쪽(-7.5px)에서 실제로 눌리는지 본다.
        const left = inside(r.left - 7.5) ? r.left - 8 : r.left;
        const right = inside(r.right + 7.5) ? r.right + 8 : r.right;
        return { w: Math.round((right - left) * 10) / 10, h: Math.round(r.height * 10) / 10 };
      })(),
      headerHeight: Math.round(document.querySelector('.app-header').getBoundingClientRect().height),
      // #1802 대표 결정: 휴대폰 쇼츠는 머리줄을 숨긴다 — 그 화면의 로고 누름 영역은 재지 않는다.
      headerHidden: getComputedStyle(document.querySelector('.app-header')).visibility === 'hidden'
    };
  }, LABELS);

  try {
    for (const width of [1440, 390]) {
      const height = width === 390 ? 844 : 900;
      for (const theme of ['night', 'garden']) {
        const label = `${width}/${theme}`;
        const { ctx, page } = await openShellState(browser, origin, { kind: 'member', screen: 'home', width, height, theme });
        try {
          const seen = {};
          const openMenu = async () => {
            if (width > 780) return;
            if (await page.locator('#header-overflow').isVisible()) return;
            // #1802 대표 결정: 390 쇼츠는 머리줄을 숨긴다 — 그 화면에서는 쇼츠 줄 끝의 ☰로 같은 메뉴를 연다.
            const inShorts = await page.locator('.moments-menu-button').isVisible();
            await page.locator(inShorts ? '.moments-menu-button' : '#mobile-more').click();
            await page.locator('#header-overflow.is-open').waitFor({ state: 'visible', timeout: 10000 });
          };
          const snap = async (name) => {
            await openMenu();
            const m = await measure(page);
            rows.push({ width, theme, name, tabs: m.tabs, six: m.six, headerCurrent: m.headerCurrent, menuCurrent: m.menuCurrent, brandCurrent: m.brandCurrent, brand: m.brand, headerHeight: m.headerHeight });
            seen[name] = m;
            if (width <= 780) await page.keyboard.press('Escape');
            return m;
          };
          const goto = async (screen, hash) => {
            await page.evaluate((h) => { location.hash = h; }, hash);
            await page.waitForFunction((file) => {
              const v = document.querySelector('#view:not([hidden])');
              const p = v?.contentWindow?.location?.pathname || '';
              return v?.contentDocument?.readyState === 'complete' && (p.endsWith(file) || (file === 'src064-orbit.html' && p.endsWith('/home.html')));
            }, SCREEN_FILES[screen], { timeout: 20000 });
            await page.waitForTimeout(350);
          };

          await snap('home');
          for (const [screen, hash] of [['shelf', '#my/shelf'], ['tree', '#my/tree'], ['board', '#my/board'], ['book', '#my/book'], ['map', '#my/network']]) {
            await goto(screen, hash);
            await snap(screen);
          }
          // 둘러보기: 실제 누르는 길(1440은 머리줄 탭, 390은 ☰ 메뉴)로 연다 — 이전 화면(지도)의 표시가 남는지 잰다.
          if (width > 780) await page.locator('#community-menu').click();
          else {
            await openMenu();
            await page.locator('#header-overflow [role="menuitem"]').filter({ hasText: /^둘러보기$/ }).click();
          }
          await page.waitForFunction(() => document.getElementById('community-panel')?.open && location.hash === '#explore', null, { timeout: 20000 });
          await page.waitForTimeout(400);
          await snap('explore');
          await clickCommunityTab(page,'moments');
          await page.waitForFunction(() => location.hash.startsWith('#explore/moments') && !document.getElementById('community-moments-panel')?.hidden, null, { timeout: 20000 });
          await page.waitForTimeout(500);
          await snap('moments');
          // 설정: 화면 위에 창이 열린 상태에서도 머리줄 메뉴는 같은 모양·같은 자리다.
          await goto('book', '#my/book');
          // 설정 창은 모달이라 ☰를 먼저 열어 두고 창을 띄운다(뒤에서 메뉴는 그대로 잰다).
          await openMenu();
          await page.evaluate(() => { const d = document.getElementById('account-settings'); if (d && !d.open) d.showModal(); });
          await page.waitForTimeout(300);
          await snap('settings');
          await page.evaluate(() => document.getElementById('account-settings').close());
          if (width <= 780) await page.keyboard.press('Escape');

          const base = seen.home;
          const sixOf = (m) => (width > 780 ? m.tabs : m.six);
          const geom = (m) => JSON.stringify(sixOf(m).map((t) => [t.label, t.x, t.y, t.w, t.h]));
          for (const [name, m] of Object.entries(seen)) {
            const six = sixOf(m);
            assert.deepEqual(six.map((t) => t.label), LABELS, `${label}/${name}: 여섯 탭이 모두 보인다`);
            if (width > 780) {
              for (const t of six) {
                assert.equal(t.h, 44, `${label}/${name}/${t.label}: 높이 44 (${t.h})`);
                assert.equal(t.radius, 8, `${label}/${name}/${t.label}: 둥글기 8 (${t.radius})`);
                assert.equal(t.size, 14, `${label}/${name}/${t.label}: 글자 14px (${t.size})`);
                assert.equal(t.weight, 500, `${label}/${name}/${t.label}: 글자 굵기 500 (${t.weight})`);
              }
            } else {
              // #2542: 휴대폰 이동판 항목은 여섯이 서로 같은 모양(같은 진하기·크기·둥글기)이면 된다.
              for (const t of six) assert.ok(t.h >= 44, `${label}/${name}/${t.label}: 높이 44 이상 (${t.h})`);
              const first = six[0];
              for (const t of six) assert.deepEqual([t.size, t.weight, t.radius], [first.size, first.weight, first.radius], `${label}/${name}/${t.label}: 이동판 항목 모양이 첫 항목과 같다`);
            }
            assert.equal(geom(m), geom(base), `${label}/${name}: 메뉴 크기·자리가 첫 화면과 같다`);
            if (name === 'home') {
              assert.equal(m.brandCurrent, 'page', `${label}: 첫 화면은 로고가 지금 화면`);
              assert.equal(six.filter((t) => t.current).length, 0, `${label}: 첫 화면에는 켜진 탭이 없다`);
            } else {
              assert.equal(m.brandCurrent, null, `${label}/${name}: 첫 화면이 아니면 로고 표시를 내린다`);
              assert.equal(six.filter((t) => t.current).length, 1, `${label}/${name}: 지금 화면 탭은 정확히 하나`);
              if (name === 'explore' || name === 'moments') assert.equal(six.find((t) => t.current)?.label, '둘러보기', `${label}/${name}: 둘러보기가 지금 화면`);
            }
            if (width > 780) assert.equal(m.headerCurrent.length, 1, `${label}/${name}: 머리줄의 지금 화면 표시 하나 (${JSON.stringify(m.headerCurrent)})`);
            else assert.equal(m.menuCurrent.length, 1, `${label}/${name}: ☰ 메뉴의 지금 화면 표시 하나 (${JSON.stringify(m.menuCurrent)})`);
            // #1802 390: 보이는 로고 글자는 LT로 줄어도 실제 누름 영역은 44×44 이상이어야 한다.
            // 머리줄 자체를 숨기는 화면(390 쇼츠)은 ☰ 메뉴로 재므로 로고 검사에서 뺄다.
            if (width <= 780 && m.brandHit && !m.headerHidden && name !== 'settings') assert.ok(m.brandHit.w >= 44 && m.brandHit.h >= 44, `${label}/${name}: 로고 누름 영역 44px 이상 (${JSON.stringify(m.brandHit)})`);
          }
          // 표시 방식(글자·테두리·바탕·밑줄·굵기)도 한 가지다 — 화면마다 같은 계산값.
          const style = (m) => { const t = sixOf(m).find((x) => x.current); return t ? JSON.stringify([t.ink, t.bg, t.border, t.borderColor, t.deco, t.weight, t.radius]) : null; };
          const styles = Object.values(seen).map(style).filter((x) => x !== null);
          assert.equal(new Set(styles).size, 1, `${label}: 지금 화면 표시 스타일이 하나 (${JSON.stringify([...new Set(styles)])})`);
        } finally {
          await ctx.close();
        }

        const share = await openShellState(browser, origin, { kind: 'share', screen: 'book', width, height, theme });
        try {
          if (width <= 780) { await share.page.locator('#mobile-more').click(); await share.page.locator('#header-overflow.is-open').waitFor({ state: 'visible', timeout: 10000 }); }
          const m = await measure(share.page);
          rows.push({ width, theme, name: 'share', tabs: m.tabs, six: m.six, headerCurrent: m.headerCurrent, menuCurrent: m.menuCurrent, brandCurrent: m.brandCurrent, brand: m.brand, headerHeight: m.headerHeight });
          const six = width > 780 ? m.tabs : m.six;
          assert.deepEqual(six.map((t) => t.label), LABELS, `${label}/share: 공개 감상에도 여섯 탭이 모두 보인다`);
          if (width > 780) {
            for (const t of six) {
              assert.equal(t.h, 44, `${label}/share/${t.label}: 높이 44`);
              assert.equal(t.radius, 8, `${label}/share/${t.label}: 둥글기 8`);
              assert.equal(t.size, 14, `${label}/share/${t.label}: 글자 14px`);
              assert.equal(t.weight, 500, `${label}/share/${t.label}: 굵기 500`);
            }
          } else {
            for (const t of six) assert.ok(t.h >= 44, `${label}/share/${t.label}: 높이 44 이상 (${t.h})`);
            const first = six[0];
            for (const t of six) assert.deepEqual([t.size, t.weight, t.radius], [first.size, first.weight, first.radius], `${label}/share/${t.label}: 이동판 항목 모양이 첫 항목과 같다`);
          }
          assert.equal(width > 780 ? m.headerCurrent.length : m.menuCurrent.length, 1, `${label}/share: 지금 화면 표시 하나 (${JSON.stringify(width > 780 ? m.headerCurrent : m.menuCurrent)})`);
          assert.equal(six.filter((t) => t.current).length, 1, `${label}/share: 켜진 탭 하나`);
        } finally {
          await share.ctx.close();
        }
      }
    }
    console.log('#1802 위쪽 공통 메뉴', JSON.stringify(rows));
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
