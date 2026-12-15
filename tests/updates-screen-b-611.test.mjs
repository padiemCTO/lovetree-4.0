// #611 B: 새 소식 목록→버전 페이지 화면 — 목록 5개씩, 카드 눌러 버전만, 묶음 접기, 안 본 최신 먼저 열기, 주소 버전.
// LT_UPDATES_B_611_REQUIRE=1일 때만 실행한다(건너뜀=실패).
import {listenOnSafePort} from './helpers/safe-port.mjs';
import {latestEntry} from '../public/v41/updates.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
const UPDATES_JSON = JSON.parse(readFileSync(path.join(ROOT, 'v41/updates.json'), 'utf8'));
const LATEST_VERSION = latestEntry(UPDATES_JSON).version;
const REQUIRE = process.env.LT_UPDATES_B_611_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({chromium} = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE && skip) throw new Error(`LT_UPDATES_B_611_REQUIRE=1 인데 실행 시험을 건너뛴다: ${skip}`);

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json'};
function hostHtml() {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="/v41/shell.css"><link rel="stylesheet" href="/v41/identity.css"></head><body>
<button type="button" class="account-avatar" id="account-avatar">나</button>
<button type="button" id="account-updates">새 소식</button>
<button type="button" id="settings-updates-open">새 소식 보기</button>
<div id="updates-card" class="updates-card" role="status" hidden><p class="updates-card-text" id="updates-card-text"></p><div class="updates-card-actions"><button type="button" id="updates-view">보기</button><button type="button" id="updates-dismiss" aria-label="새 소식 알림 닫기">×</button></div></div>
<dialog id="updates-panel" data-lt-panel="card" data-lt-news-overlay="" aria-labelledby="updates-title"><div class="panel-heading"><div><span class="eyebrow">새 소식</span><h2 id="updates-title">새 소식</h2></div><button type="button" id="updates-close" class="close" aria-label="새 소식 닫기">×</button></div>
<div id="updates-list" class="updates-list"></div>
<details id="eras" class="eras" hidden><summary class="eras-summary" aria-expanded="false"><span class="eras-summary-label">러브트리가 걸어온 길</span><span class="eras-summary-state" aria-hidden="true"><span class="eras-caret-closed">▾</span><span class="eras-caret-open">▴</span></span></summary><ol id="eras-list" class="eras-list"></ol></details>
<div class="updates-foot"><button type="button" id="updates-foot-close">닫기</button></div></dialog>
<script type="module">
import { mountUpdates } from '/v41/updates.mjs';
const $ = id => document.getElementById(id);
const mount = mountUpdates({ $, showPanel: id => $(id).showModal(), onDot: unread => $('account-avatar').classList.toggle('has-dot', !!unread) });
$('account-updates').onclick = () => mount.openUpdates();
$('updates-close').onclick = () => $('updates-panel').close();
$('updates-foot-close').onclick = () => $('updates-panel').close();
window.__mount = mount;
</script></body></html>`;
}
let server = null;
async function serve() {
  server = createServer(async (req, res) => {
    const url = req.url || '/';
    if (url.startsWith('/host611b')) {
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
      res.end(hostHtml());
      return;
    }
    const clean = decodeURIComponent(url.split('?')[0]);
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (!file.startsWith(ROOT)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'}); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1');
  return 'http://127.0.0.1:' + server.address().port;
}
function watchLayout() {
  window.__shifts = [];
  const o = new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shifts.push(e.value); });
  o.observe({type: 'layout-shift', buffered: true});
}

test('#611 B: 목록 5개, 버전 화면, 묶음 접기, 안 본 최신 먼저, 주소 버전, CLS', {skip: REQUIRE ? false : 'LT_UPDATES_B_611_REQUIRE=1 일 때 실행', timeout: 300000}, async () => {
  if (skip) return;
  const base = await serve();
  const browser = await chromium.launch({headless: true});
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'});
      try {
        await ctx.addInitScript(({ t, seen }) => {
          try {
            localStorage.setItem('lt41.theme', t);
            localStorage.setItem('lt41.updatesSeen', seen);
            localStorage.removeItem('lt41.updatesCardDay');
          } catch {}
        }, { t: theme, seen: LATEST_VERSION });
        await ctx.addInitScript(watchLayout);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
        await page.goto(base + '/host611b', {waitUntil: 'load'});
        await page.evaluate(t => { document.documentElement.dataset.ltTheme = t; }, theme);
        // 다 봤으면 목록이 열린다: 카드 5개
        await page.locator('#account-updates').click();
        await page.locator('.updates-version-card').first().waitFor({state: 'visible', timeout: 15000});
        const firstCount = await page.locator('.updates-version-card').count();
        console.log('LIST w=' + width + ' theme=' + theme + ' firstPage=' + firstCount);
        assert.equal(firstCount, 5, width + 'px ' + theme + ': 목록 첫 페이지는 카드 5개');
        assert.equal(await page.locator('.updates-version-card').first().getAttribute('data-updates-version'), LATEST_VERSION);
        // 페이지 넘김
        await page.locator('.updates-page-btn[data-updates-page="2"]').first().click();
        await page.waitForTimeout(400);
        const secondFirst = await page.locator('.updates-version-card').first().getAttribute('data-updates-version');
        console.log('PAGE2 w=' + width + ' theme=' + theme + ' first=' + secondFirst);
        assert.notEqual(secondFirst, LATEST_VERSION);
        // 카드 누르면 그 버전만 보인다
        await page.locator('.updates-version-card').first().click();
        await page.waitForTimeout(400);
        const only = await page.locator('.updates-version').count();
        assert.equal(only, 1, width + 'px ' + theme + ': 버전 화면은 하나만 보인다');
        const ver = await page.locator('.updates-version').getAttribute('data-updates-version');
        assert.equal(ver, secondFirst);
        // 묶음 접기: 6개 넘는 묶음은 6개만, 더 보기로 모두 (4.1.19는 묶음이 크다)
        await page.evaluate(() => window.__mount?.openUpdates('4.1.19'));
        await page.waitForTimeout(600);
        assert.equal(await page.locator('.updates-version').getAttribute('data-updates-version'), '4.1.19');
        const newCount = await page.locator('.updates-kind').first().locator('li').count().catch(() => 0);
        const moreBtn = page.locator('[data-updates-expand]').first();
        assert.ok(await moreBtn.count(), width + 'px ' + theme + ': 접힌 묶음에 더 보기 단추가 있어야 한다');
        assert.ok(newCount <= 6, width + 'px ' + theme + ': 접힌 묶음은 6개만 보인다 (보인 것 ' + newCount + '개)');
        await moreBtn.click();
        await page.waitForTimeout(400);
        const after = await page.locator('.updates-kind').first().locator('li').count();
        assert.ok(after > 6, width + 'px ' + theme + ': 더 보기로 모두 보인다');
        // 목록으로·이전·다음
        await page.locator('[data-updates-back]').first().click();
        await page.waitForTimeout(400);
        assert.ok(await page.locator('.updates-version-card').count() >= 1);
        // 안 본 최신 버전: seen 없던 새 맥락
        const ctx2 = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'});
        try {
          await ctx2.addInitScript(t => { try { localStorage.setItem('lt41.theme', t); localStorage.removeItem('lt41.updatesSeen'); } catch {} }, theme);
          const page2 = await ctx2.newPage();
          await page2.goto(base + '/host611b', {waitUntil: 'load'});
          await page2.evaluate(t => { document.documentElement.dataset.ltTheme = t; }, theme);
          await page2.locator('#account-updates').click();
          await page2.locator('.updates-version').waitFor({state: 'visible', timeout: 15000});
          const opened = await page2.locator('.updates-version').getAttribute('data-updates-version');
          console.log('UNSEEN w=' + width + ' theme=' + theme + ' opened=' + opened);
          assert.equal(opened, LATEST_VERSION, width + 'px ' + theme + ': 안 본 최신 버전이 바로 열린다');
          // 주소 버전으로 바로 들어가면 그 버전이 열린다
          await page2.evaluate(() => { const d = document.querySelector('#updates-panel'); if (d && d.open) d.close(); });
          await page2.goto(base + '/host611b#updates/4.1.19', {waitUntil: 'load'});
          await page2.locator('#account-updates').click();
          await page2.locator('.updates-version').waitFor({state: 'visible', timeout: 15000});
          const byHash = await page2.locator('.updates-version').getAttribute('data-updates-version');
          assert.equal(byHash, '4.1.19', width + 'px ' + theme + ': 주소 버전이 열린다');
        } finally { await ctx2.close(); }
        const cls = await page.evaluate(() => (window.__shifts || []).reduce((a, b) => a + b, 0));
        console.log('CLS_B w=' + width + ' theme=' + theme + ' ' + cls);
        assert.ok(cls <= 0.01, width + 'px ' + theme + ': 첫 진입 CLS ' + cls + '는 0.01 이하여야 한다');
        // 누름 영역 44px 이상
        const minH = await page.evaluate(() => {
          const btns = [...document.querySelectorAll('.updates-version-card,.updates-page-btn,.updates-back-btn,.updates-nav-btn,.updates-more-btn')];
          return btns.length ? Math.min(...btns.map(b => b.getBoundingClientRect().height)) : 999;
        });
        assert.ok(minH >= 44, width + 'px ' + theme + ': 누름 영역 최소 높이 ' + minH + 'px는 44px 이상이어야 한다');
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), []);
        const capture = process.env.LT_UPDATES_B_CAPTURE || '';
        if (capture) {
          mkdirSync(capture, {recursive: true});
          await page.screenshot({path: path.join(capture, 'updates-b-' + width + '-' + theme + '.png')});
        }
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    if (server) await new Promise(r => server.close(r));
  }
});
