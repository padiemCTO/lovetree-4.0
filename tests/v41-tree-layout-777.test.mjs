import './helpers/tree-forty-1605.mjs';
// #777 트리 보기 시안 — 자리 잡기(가변 크기 tidy tree) 단위 시험.
// 화면 없이 숫자로만 본다: 겹침 0, 부모가 항상 아래, 갈림 순서 유지, 접기 개수, 가지가 남의 카드를 지나지 않음.
// 시험 데이터는 시안 페이지가 쓰는 세 벌(10·40·120개) 그대로와, 크기·모양이 제각각인 무작위 나무다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LAYOUT_DEFAULTS, buildHierarchy, visibleChildren, layoutTree, tidyBoxes,
  branchWidth, edgeWidths, branchPoints, branchRibbon
} from '../public/v41/views/tree/tree-layout.mjs';
import { viewRect, windowOf, stillInside, hits, edgeBox, syncOrdered, EDGE_PAD } from '../public/v41/views/tree/tree-window.mjs';
import { DATASETS, EMOTIONS, dataset } from '../tests/fixtures/tree-777-data.mjs';
import { layoutXmasMoments, countXmasCollisions } from '../public/v41/views/tree/xmas-layout.mjs';
import { arrangeOrnaments, ornamentOverlaps } from '../public/v41/views/tree/xmas-ornament-layout.mjs';
import { XMAS_ORNAMENTS } from '../public/v41/views/tree/xmas-ornaments.mjs';
import { xmasPreviewAllowed } from '../public/v41/views/tree/xmas-preview-gate.mjs';
import { EMOTIONS as APP_EMOTIONS } from '../public/v41/domain.mjs';
import { testBackNavigation } from './helpers/history-assert.mjs';

const EPS = 1e-6;
const COUNTS = [10, 40, 120];

test('#1423 크리스마스 층 보기: 10·40·120개 × 두 크기 × 별 2안, 카드 겹침과 최소 누름 영역', () => {
  for (const count of COUNTS) {
    const original = dataset(count);
    for (const narrow of [false, true]) {
      for (const star of ['first', 'recent']) {
        const result = layoutXmasMoments(original, { narrow, star });
        const label = count + ' / ' + (narrow ? '390' : '1440') + ' / ' + star;
        assert.equal(result.cards.length, count, label);
        assert.equal(new Set(result.cards.map(card => card.id)).size, count, label);
        assert.equal(result.hidden, 0, label);
        assert.equal(countXmasCollisions(result.cards), 0, label);
        assert.ok(result.cards.every(card => card.w >= 44 && card.h >= 44), label);
        assert.ok(result.cards.every(card =>
          card.x >= result.bounds.minX && card.x + card.w <= result.bounds.maxX &&
          card.y >= result.bounds.minY && card.y + card.h <= result.bounds.maxY
        ), label + ' bounds');
        assert.equal(result.topId, star === 'first' ? original[0].id : original[original.length - 1].id, label);
        const dates = result.cards.map(card => Date.parse(card.moment.date));
        assert.deepEqual(dates, [...dates].sort((a,b) => star === 'first' ? a-b : b-a), label + ' order');
      }
    }
  }
});

test('#1423 기본 장식 5종·공 틀·바탕 그림 4장은 자체 제작·무료·권리 정보를 갖고, 운영 주소에 보기 표시를 하지 않는다', () => {
  assert.equal(XMAS_ORNAMENTS.length, 10);
  assert.equal(new Set(XMAS_ORNAMENTS.map(item => item.id)).size, 10);
  const plates = XMAS_ORNAMENTS.filter(item => item.id.startsWith('plate-'));
  assert.deepEqual(plates.map(item => item.id).sort(),
    ['plate-phone-garden', 'plate-phone-night', 'plate-wide-garden', 'plate-wide-night']);
  for (const item of plates) {
    assert.match(item.graphic, /^\/v41\/views\/tree\/xmas-plate-(?:wide|phone)-(?:night|garden)\.webp$/);
    assert.equal(item.placement, 'background');
    assert.match(item.source, /직접 그림/);
  }
  for (const item of XMAS_ORNAMENTS) {
    assert.ok(item.name && (item.graphic.startsWith('/v41/views/tree/xmas-ornaments.svg#') || plates.includes(item)));
    assert.ok(item.size.width > 0 && item.size.height > 0);
    assert.ok(['top', 'branch-tip', 'base', 'background'].includes(item.placement));
    assert.ok(item.source && item.rights.owner && item.rights.usage);
    assert.deepEqual(item.price, { type: 'free', amount: 0, currency: 'KRW' });
  }
  for (const host of ['lovetree.padiem.net', 'lovetree-4-0.pages.dev', 'www.lovetree.padiem.net']) {
    assert.equal(xmasPreviewAllowed(host, '?ltxmas=1'), false, host);
  }
  assert.equal(xmasPreviewAllowed('preview123.lovetree-4-0.pages.dev', '?ltxmas=1'), true);
  assert.equal(xmasPreviewAllowed('preview123.lovetree-4-0.pages.dev', ''), false);
  assert.equal(xmasPreviewAllowed('localhost', '?ltxmas=1'), true);
});

test('#1423 오너먼트 2차: 10·40·120개와 두 테마용 배치에 겹침이 없고 공 누름 크기를 지킨다', () => {
  for (const count of COUNTS) {
    const moments = dataset(count);
    for (const narrow of [false, true]) {
      const label = count + ' / ' + (narrow ? '390' : '1440');
      const stageWidth = narrow ? 390 : 1440;
      const stageHeight = narrow ? 688 : 784;
      for (const star of ['first', 'recent']) {
        const layout = arrangeOrnaments(moments,{narrow,stageWidth,stageHeight,star});
        assert.equal(layout.total,count,label);
        assert.equal(layout.visible+layout.hidden,count,label);
        assert.equal(ornamentOverlaps(layout.cards),0,label);
        assert.equal(layout.cards.filter(c=>c.kind==='moment').length,layout.visible,label);
        assert.ok(layout.cards.every(c=>c.w>0&&c.h>0&&
          c.x>=layout.bounds.minX&&c.x+c.w<=layout.bounds.maxX&&
          c.y>=layout.bounds.minY&&c.y+c.h<=layout.bounds.maxY),label);
        assert.ok(layout.touchSize*layout.fitScale>=44,label+' touch target');
        assert.equal(layout.topId,star==='first'?moments[0].id:moments.at(-1).id,label);
        assert.ok(layout.cards[0].isStar,label);
        if(count<=40){
          assert.equal(layout.hidden,0,label);
          assert.equal(layout.gift,null,label);
        }else{
          assert.ok(layout.hidden>0,label+' should bundle small bulbs');
          assert.equal(layout.gift.count,layout.hidden,label);
          assert.ok(layout.diameter*layout.fitScale>=40,label+' visual diameter');
          assert.ok(layout.gift.h*layout.fitScale>=44,label+' gift target');
          const expanded=arrangeOrnaments(moments,{
            narrow,stageWidth,stageHeight,star,expanded:true
          });
          assert.equal(expanded.hidden,0,label);
          assert.equal(expanded.cards.filter(c=>c.kind==='moment').length,120,label);
          assert.ok(expanded.gift.fold,label+' allows folding back');
          assert.equal(ornamentOverlaps(expanded.cards),0,label+' expanded overlaps');
        }
      }
    }
  }
});

// 시안 페이지와 같은 카드 크기 두 벌(넓은 화면·좁은 화면). 뿌리·사진 카드·글 카드·묶음이 서로 다르다.
const SIZES = {
  wide: (it) => (it.kind !== 'moment' ? { w: 80, h: 38 } : it.root ? { w: 132, h: 122 } : it.moment.thumb ? { w: 108, h: 100 } : { w: 108, h: 66 }),
  narrow: (it) => (it.kind !== 'moment' ? { w: 68, h: 34 } : it.root ? { w: 112, h: 106 } : it.moment.thumb ? { w: 92, h: 88 } : { w: 92, h: 60 })
};
// 시안 ①(가는 곡선)·②(굵은 나무)의 가지 설정 — 페이지의 값과 같은 범위에서 가장 굵은 경우로 본다.
const STYLES = [
  { name: '시안 1', bandPad: 12, width: { min: 1.6, max: 8, power: 0.6 }, curve: {} },
  { name: '시안 2', bandPad: 22, width: { min: 2.4, max: 34, power: 0.5 }, curve: { lean: 0.16, k1: 0.42, k2: 0.6 } }
];

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const allFoldable = (root) => {
  const ids = new Set();
  const stack = [root];
  while (stack.length) { const n = stack.pop(); if (n.children.length > LAYOUT_DEFAULTS.foldOver) ids.add(n.id); stack.push(...n.children); }
  return ids;
};

/** 겹치는 쌍과, 가로·세로로 너무 붙은 쌍을 센다. */
function crowding(cards, others, gapX, gapY) {
  let overlap = 0, tightX = 0, tightY = 0;
  const rects = [...cards, ...others];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      const xo = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const yo = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (xo > EPS && yo > EPS) overlap++;
      if (i >= cards.length || j >= cards.length) continue;
      if (yo > EPS && xo <= EPS && -xo < gapX - EPS) tightX++;
      if (xo > EPS && yo <= EPS && -yo < gapY - EPS) tightY++;
    }
  }
  return { overlap, tightX, tightY };
}

function everyLayout(fn) {
  for (const count of COUNTS) {
    const root = buildHierarchy(dataset(count));
    for (const [sizeName, sizeOf] of Object.entries(SIZES)) {
      for (const balance of ['weight', 'middle']) {
        for (const style of STYLES) {
          for (const open of [false, true]) {
            const options = { sizeOf, balance, bandPad: style.bandPad, expanded: open ? allFoldable(root) : new Set() };
            fn(layoutTree(root, options), { count, root, options, style, label: `${count}개·${sizeName}·${balance}·${style.name}·${open ? '펼침' : '접힘'}` });
          }
        }
      }
    }
  }
}

/* ── 시험 데이터 ─────────────────────────────────────────────────────── */

test('#777 시험 데이터 세 벌은 앱의 순간 모양 그대로다(10·40·120개, 시작 순간 하나)', () => {
  assert.deepEqual(EMOTIONS, APP_EMOTIONS, '감정 값은 앱(domain)과 같다');
  for (const count of COUNTS) {
    const moments = dataset(count);
    assert.equal(moments.length, count);
    assert.equal(new Set(moments.map((m) => m.id)).size, count, 'id 는 겹치지 않는다');
    assert.equal(moments.filter((m) => m.parentId === null).length, 1, '시작 순간은 하나');
    const seen = new Set();
    for (const m of moments) {
      assert.deepEqual(Object.keys(m), ['id', 'parentId', 'title', 'date', 'thumb', 'emotion']);
      assert.ok(m.parentId === null || seen.has(m.parentId), '이전 순간이 먼저 만들어져 있다');
      assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(m.thumb === null || m.thumb.startsWith('/v41/example-media/'), '썸네일은 저장소 안 그림만');
      assert.ok(EMOTIONS.includes(m.emotion));
      seen.add(m.id);
    }
    assert.deepEqual(dataset(count), moments, '같은 데이터가 다시 나온다');
  }
  const fan = (count) => Math.max(...flat(buildHierarchy(dataset(count))).map((n) => n.children.length));
  assert.equal(fan(10), 2, '10개: 갈림은 두 갈래까지');
  assert.equal(fan(40), 27, '40개: 한 순간에 갈림 27개');
  assert.equal(flat(buildHierarchy(dataset(10))).filter((n) => n.children.length > 1).length, 2, '10개: 갈림 지점 2곳');
  assert.ok(Object.keys(DATASETS).every((k) => COUNTS.includes(Number(k))));
});

function flat(root) {
  const out = [];
  const stack = [root];
  while (stack.length) { const n = stack.pop(); out.push(n); stack.push(...n.children); }
  return out;
}

test('#777 순간 목록 → 나무: 형제 순서는 만든 순서, 달린 순간 수가 맞고, 깨진 기록도 한 나무로 엮는다', () => {
  for (const count of COUNTS) {
    const moments = dataset(count);
    const root = buildHierarchy(moments);
    assert.equal(root.size, count);
    assert.equal(root.count, count);
    const at = new Map(moments.map((m, i) => [m.id, i]));
    for (const n of flat(root)) {
      const orders = n.children.map((c) => at.get(c.id));
      assert.deepEqual(orders, [...orders].sort((a, b) => a - b), '형제는 배열 순서 그대로');
      assert.equal(n.size, 1 + n.children.reduce((s, c) => s + c.size, 0));
      if (n.parent) assert.equal(n.depth, n.parent.depth + 1);
    }
  }
  assert.equal(buildHierarchy([]), null);
  const broken = buildHierarchy([
    { id: 'a', parentId: null }, { id: 'b', parentId: 'a' },
    { id: 'c', parentId: '없는 순간' }, { id: 'd', parentId: null },
    { id: 'e', parentId: 'f' }, { id: 'f', parentId: 'e' }, { id: 'g', parentId: 'g' }
  ]);
  assert.equal(broken.id, 'a');
  assert.equal(broken.size, 7, '끊기거나 고리를 이룬 기록도 빠지지 않는다');
  assert.equal(flat(broken).length, 7);
});

/* ── 알고리즘 자체 ───────────────────────────────────────────────────── */

test('#777 고전 방식(띠 없음) 좌표는 d3-flextree 2.1.2 와 같다 — 고정 사례 4개', () => {
  const { cases } = JSON.parse(readFileSync(new URL('./fixtures/tree-layout-777-flextree.json', import.meta.url), 'utf8'));
  for (const rows of cases) {
    const nodes = rows.map(([, w, h]) => ({ w, h, children: [] }));
    rows.forEach(([parent], i) => { if (parent >= 0) nodes[parent].children.push(nodes[i]); });
    tidyBoxes(nodes[0]);
    const rootCenter = nodes[0].x + nodes[0].w / 2;
    rows.forEach(([, , , cx, y], i) => {
      assert.ok(Math.abs(nodes[i].x + nodes[i].w / 2 - rootCenter - cx) < 1e-3, `${i}번 가로: ${nodes[i].x + nodes[i].w / 2 - rootCenter} ≠ ${cx}`);
      assert.equal(nodes[i].y, y, `${i}번 세로`);
    });
  }
});

test('#777 무작위 상자 나무 300그루: 겹침 0, 형제 순서 유지, 자식은 부모 바로 다음 줄', () => {
  let nodesTotal = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = seeded(seed);
    const n = 2 + Math.floor(r() * 140);
    const nodes = [{ w: 10 + Math.floor(r() * 130), h: 10 + Math.floor(r() * 130), children: [] }];
    while (nodes.length < n) {
      const p = nodes[Math.floor(Math.pow(r(), 0.6) * nodes.length)];
      const c = { w: 10 + Math.floor(r() * 130), h: 10 + Math.floor(r() * 130), children: [], up: p };
      p.children.push(c); nodes.push(c);
    }
    tidyBoxes(nodes[0]);
    nodesTotal += n;
    assert.equal(crowding(nodes, [], 0, 0).overlap, 0, `씨앗 ${seed}: 겹침`);
    for (const p of nodes) {
      for (let i = 0; i < p.children.length; i++) {
        assert.equal(p.children[i].y, p.y + p.h, '자식은 부모 바로 다음');
        if (i) assert.ok(p.children[i].x >= p.children[i - 1].x + p.children[i - 1].w - EPS, `씨앗 ${seed}: 형제 순서`);
      }
    }
  }
  assert.ok(nodesTotal > 15000);
});

test('#777 깊은 나무(한 줄 4,000개)와 넓은 나무(한 순간에 3,000갈림)도 스택 넘침 없이 놓는다', () => {
  const chain = [{ id: 0, parentId: null }];
  for (let i = 1; i < 4000; i++) chain.push({ id: i, parentId: i - 1 });
  const deep = layoutTree(buildHierarchy(chain), { sizeOf: SIZES.wide });
  assert.equal(deep.visible, 4000);
  assert.ok(deep.cards.every((c) => Math.abs(c.cx) < EPS), '한 줄로 이어지면 곧게 위로');
  const wideMoments = [{ id: 0, parentId: null }];
  for (let i = 1; i <= 3000; i++) wideMoments.push({ id: i, parentId: 0 });
  const wideRoot = buildHierarchy(wideMoments);
  const wide = layoutTree(wideRoot, { sizeOf: SIZES.wide, expanded: new Set([0]) });
  assert.equal(wide.visible, 3001);
  const xs = wide.cards.filter((c) => c.kind === 'moment' && !c.root).map((c) => c.x);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] > xs[i - 1], '순서 그대로');
  // 두 층으로 엇갈리므로 같은 층(하나 건너)끼리는 카드 폭 + 틈만큼 떨어진다.
  for (let i = 2; i < xs.length; i++) assert.ok(xs[i] - xs[i - 2] >= 108 + LAYOUT_DEFAULTS.gapX - EPS);
});

/* ── 시안 배치: 겹침·방향·순서 ────────────────────────────────────────── */

test('#777 겹침 0 — 세 데이터 × 카드 크기 두 벌 × 접힘·펼침, 카드 사이 틈도 지킨다', () => {
  let layouts = 0;
  everyLayout((layout, { label, options }) => {
    const { overlap, tightX, tightY } = crowding(layout.cards, [...layout.bands, ...layout.stems], LAYOUT_DEFAULTS.gapX, LAYOUT_DEFAULTS.gapY);
    assert.equal(overlap, 0, `${label}: 카드·가지 띠·대 겹침 ${overlap}쌍`);
    assert.equal(tightX, 0, `${label}: 가로 틈 ${LAYOUT_DEFAULTS.gapX}px 미만 ${tightX}쌍`);
    assert.equal(tightY, 0, `${label}: 세로 틈 ${LAYOUT_DEFAULTS.gapY}px 미만 ${tightY}쌍`);
    assert.deepEqual(layoutTree(buildHierarchy(dataset(layout.total)), options).cards.map((c) => [c.id, c.x, c.y]), layout.cards.map((c) => [c.id, c.x, c.y]), `${label}: 같은 입력이면 같은 자리`);
    layouts++;
  });
  assert.equal(layouts, 3 * 2 * 2 * 2 * 2);
});

test('#777 무작위 순간 나무 200그루(카드 크기 제각각, 큰 갈림 포함): 겹침 0 · 부모 아래 · 순서 유지', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = seeded(seed * 7919);
    const n = 2 + Math.floor(r() * 160);
    const moments = [{ id: 'm0', parentId: null }];
    const hubs = [0, Math.floor(r() * 5), Math.floor(r() * 12)];
    while (moments.length < n) {
      const roll = r();
      const parent = roll < 0.25 ? hubs[Math.floor(r() * hubs.length)] % moments.length
        : roll < 0.7 ? moments.length - 1
          : Math.floor(r() * moments.length);
      moments.push({ id: 'm' + moments.length, parentId: 'm' + parent });
    }
    const dims = new Map(moments.map((m) => [m.id, { w: 40 + Math.floor(r() * 140), h: 30 + Math.floor(r() * 130) }]));
    const sizeOf = (it) => (it.kind === 'moment' ? dims.get(it.id) : { w: 60 + (seed % 40), h: 30 });
    const root = buildHierarchy(moments);
    const expanded = new Set(seed % 3 === 0 ? allFoldable(root) : []);
    for (const balance of ['weight', 'middle']) {
      const layout = layoutTree(root, { sizeOf, balance, expanded, bandPad: 12 + (seed % 12) });
      const c = crowding(layout.cards, [...layout.bands, ...layout.stems], LAYOUT_DEFAULTS.gapX, LAYOUT_DEFAULTS.gapY);
      assert.deepEqual(c, { overlap: 0, tightX: 0, tightY: 0 }, `씨앗 ${seed}·${balance}`);
      checkDirectionAndOrder(layout, root, `씨앗 ${seed}·${balance}`);
      assert.equal(layout.visible + layout.hidden, n);
    }
  }
});

function checkDirectionAndOrder(layout, root, label) {
  const byId = new Map(layout.cards.map((c) => [c.id, c]));
  const kidsOf = new Map();
  for (const c of layout.cards) {
    if (c.parentId === null) continue;
    if (!kidsOf.has(c.parentId)) kidsOf.set(c.parentId, []);
    kidsOf.get(c.parentId).push(c);
  }
  const rootCard = byId.get(root.id);
  assert.ok(rootCard.root, `${label}: 첫 순간이 뿌리`);
  assert.ok(Math.abs(rootCard.y + rootCard.h) < EPS && Math.abs(rootCard.cx) < EPS, `${label}: 뿌리 카드 아래 가운데가 원점`);
  for (const c of layout.cards) {
    assert.ok(c.y + c.h <= rootCard.y + rootCard.h + EPS, `${label}: 뿌리가 맨 아래`);
    if (c.parentId === null) continue;
    const p = byId.get(c.parentId);
    assert.ok(p, `${label}: 부모 카드가 화면에 있다`);
    // 부모가 항상 아래: 자식 카드의 아래 끝이 부모 카드 위 끝보다 가지 띠 높이만큼 위에 있다.
    assert.ok(c.y + c.h <= p.y - (LAYOUT_DEFAULTS.gapY + LAYOUT_DEFAULTS.bandMin) + EPS, `${label}: ${c.id} 가 부모 ${p.id} 위에 있지 않다`);
  }
  const nodeById = new Map(flat(root).map((n) => [n.id, n]));
  for (const [pid, kids] of kidsOf) {
    const p = byId.get(pid);
    const node = nodeById.get(pid);
    // 갈림 순서 유지: 화면의 왼쪽→오른쪽 순서가 데이터 순서와 같고, 묶음·접기 단추는 맨 끝이다.
    const moments = kids.filter((k) => k.kind === 'moment');
    const want = node.children.slice(0, moments.length).map((n) => n.id);
    assert.deepEqual([...moments].sort((a, b) => a.cx - b.cx).map((k) => k.id), want, `${label}: ${pid} 의 갈림 순서`);
    const sorted = [...kids].sort((a, b) => a.cx - b.cx);
    for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].cx > sorted[i - 1].cx + EPS, `${label}: 형제가 같은 자리`);
    for (const extra of kids.filter((k) => k.kind !== 'moment')) assert.equal(sorted[sorted.length - 1], extra, `${label}: 묶음은 맨 끝`);
    // 부모는 첫·끝 자식 사이에 선다. 자식이 하나면 정확히 수직(이어진 순간 = 위로).
    assert.ok(p.cx >= sorted[0].cx - EPS && p.cx <= sorted[sorted.length - 1].cx + EPS, `${label}: ${pid} 가 자식들 밖에 있다`);
    if (sorted.length === 1) assert.ok(Math.abs(p.cx - sorted[0].cx) < EPS, `${label}: 한 줄로 이어진 순간은 곧게 위로`);
  }
}

test('#777 부모가 항상 아래, 뿌리가 맨 아래 — 갈림 순서는 데이터 순서 그대로(왼쪽→오른쪽)', () => {
  everyLayout((layout, { root, label }) => checkDirectionAndOrder(layout, root, label));
});

test('#777 무게 중심: 길게 이어진 쪽이 줄기가 된다 — 10개 데이터의 줄기는 거의 곧고, 한가운데 방식보다 덜 흔들린다', () => {
  const root = buildHierarchy(dataset(10));
  const trunkDrift = (balance) => {
    const layout = layoutTree(root, { sizeOf: SIZES.wide, balance });
    const byId = new Map(layout.cards.map((c) => [c.id, c]));
    let node = root, drift = 0;
    while (node.children.length) {
      const next = node.children.reduce((a, b) => (b.size > a.size ? b : a));
      drift += Math.abs(byId.get(next.id).cx - byId.get(node.id).cx);
      node = next;
    }
    return drift;
  };
  const weight = trunkDrift('weight'), middle = trunkDrift('middle');
  assert.ok(weight < middle * 0.6, `무게 중심 ${weight.toFixed(1)}px, 한가운데 ${middle.toFixed(1)}px`);
  assert.ok(weight < 60, `줄기 가로 흔들림 합 ${weight.toFixed(1)}px`);
});

/* ── 접기 ────────────────────────────────────────────────────────────── */

test('#777 접기 개수: 27갈림 = 3개 + "+24개" 묶음, 누르면(펼침) 27개 모두와 접기 단추', () => {
  const root = buildHierarchy(dataset(40));
  const hub = flat(root).find((n) => n.children.length === 27);
  const folded = layoutTree(root, { sizeOf: SIZES.wide });
  const kids = folded.cards.filter((c) => c.parentId === hub.id);
  assert.equal(kids.filter((c) => c.kind === 'moment').length, 3);
  assert.deepEqual(kids.filter((c) => c.kind === 'moment').map((c) => c.id), hub.children.slice(0, 3).map((n) => n.id), '앞의 세 갈림이 보인다');
  const bundle = kids.find((c) => c.kind === 'bundle');
  assert.equal(bundle.count, 24);
  assert.equal(bundle.size, hub.children.slice(3).reduce((s, n) => s + n.size, 0), '묶음이 숨긴 순간 수');
  assert.equal(bundle.weight, Math.max(...hub.children.slice(3).map((n) => n.size)), '묶음 가지 굵기 = 숨은 갈림 중 가장 큰 것(굵은 가지 하나로 그리지 않는다)');
  assert.equal(folded.cards.find((c) => c.id === hub.id).folded, 24);
  assert.equal(folded.hidden, bundle.size);
  assert.equal(folded.visible, 40 - bundle.size);
  assert.equal(folded.cards.filter((c) => c.kind === 'bundle').length, 1);

  const open = layoutTree(root, { sizeOf: SIZES.wide, expanded: new Set([hub.id]) });
  const openKids = open.cards.filter((c) => c.parentId === hub.id);
  assert.equal(openKids.filter((c) => c.kind === 'moment').length, 27);
  assert.equal(openKids.filter((c) => c.kind === 'fold').length, 1);
  assert.equal(open.cards.filter((c) => c.kind === 'bundle').length, 0);
  assert.equal(open.visible, 40);
  assert.equal(open.hidden, 0);
});

test('#777 접기 경계: 갈림 6개까지는 그대로, 7개부터 3개 + 묶음', () => {
  const star = (n) => buildHierarchy([{ id: 'r', parentId: null }, ...Array.from({ length: n }, (_, i) => ({ id: 'k' + i, parentId: 'r' }))]);
  for (const [n, shown, hidden] of [[1, 1, 0], [6, 6, 0], [7, 3, 4], [27, 3, 24]]) {
    const v = visibleChildren(star(n));
    assert.equal(v.shown.length, shown, `${n}갈림`);
    assert.equal(v.bundle ? v.bundle.count : 0, hidden, `${n}갈림 묶음`);
    const layout = layoutTree(star(n), { sizeOf: SIZES.wide });
    assert.equal(layout.cards.filter((c) => c.kind === 'moment').length, 1 + shown);
    assert.equal(layout.hidden, hidden);
  }
  const custom = visibleChildren(star(10), { foldOver: 4, foldShow: 2 });
  assert.equal(custom.shown.length, 2);
  assert.equal(custom.bundle.count, 8);
  assert.equal(visibleChildren(star(10), {}, new Set(['r'])).shown.length, 10);
  // 120개 데이터: 10갈림 한 곳만 접힌다(3 + 묶음 7), 5갈림은 그대로.
  const big = layoutTree(buildHierarchy(dataset(120)), { sizeOf: SIZES.wide });
  assert.deepEqual(big.cards.filter((c) => c.kind === 'bundle').map((c) => c.count), [7]);
});

/* ── 엇갈림·띠 높이 ──────────────────────────────────────────────────── */

test('#777 갈림이 많으면 두 층으로 엇갈린다 — 27갈림을 펼친 폭이 한 줄일 때보다 30% 넘게 줄고 순서는 그대로', () => {
  const root = buildHierarchy(dataset(40));
  const hub = flat(root).find((n) => n.children.length === 27);
  const expanded = new Set([hub.id]);
  const row = layoutTree(root, { sizeOf: SIZES.wide, expanded, staggerOver: 0 });
  const two = layoutTree(root, { sizeOf: SIZES.wide, expanded });
  assert.equal(row.stems.length, 0);
  assert.ok(two.bounds.width < row.bounds.width * 0.7, `한 줄 ${Math.round(row.bounds.width)}px → 두 층 ${Math.round(two.bounds.width)}px`);
  const kids = two.cards.filter((c) => c.parentId === hub.id);
  assert.deepEqual(kids.filter((c) => c.kind === 'moment').map((c) => c.id), hub.children.map((n) => n.id), '왼쪽→오른쪽 순서는 데이터 순서');
  const base = Math.max(...kids.map((c) => c.y + c.h));
  const upper = kids.map((c) => c.y + c.h < base - EPS);
  assert.equal(upper.filter(Boolean).length, two.stems.length, '위층 가지마다 대가 하나');
  for (let i = 1; i < kids.length; i++) assert.ok(upper[i] || upper[i - 1], '아래층 카드가 나란히 붙지 않는다(사이에 위층 가지의 대가 지나간다)');
  hub.children.forEach((n, i) => { if (n.children.length) assert.ok(upper[i], '더 이어지는 갈림은 위층'); });
  for (const e of two.edges.filter((x) => x.from === hub.id)) assert.equal(e.rise > 0, upper[kids.findIndex((c) => c.id === e.to)], '올린 가지에만 곧은 대가 있다');
  // 이어지는 갈림이 없는 27갈림이면 폭이 38% 넘게 준다.
  const star = buildHierarchy([{ id: 'r', parentId: null, thumb: 'x' }, ...Array.from({ length: 27 }, (_, i) => ({ id: 'k' + i, parentId: 'r', thumb: 'x' }))]);
  const starRow = layoutTree(star, { sizeOf: SIZES.wide, expanded: new Set(['r']), staggerOver: 0 });
  const starTwo = layoutTree(star, { sizeOf: SIZES.wide, expanded: new Set(['r']) });
  assert.ok(starTwo.bounds.width < starRow.bounds.width * 0.62, `한 줄 ${Math.round(starRow.bounds.width)}px → 두 층 ${Math.round(starTwo.bounds.width)}px`);
  // 접힌 상태(3개 + 묶음)는 갈림이 4개라 엇갈리지 않는다.
  assert.equal(layoutTree(root, { sizeOf: SIZES.wide }).stems.length, 0);
});

test('#777 가지 띠 높이: 곧게 이어지면 가장 낮고, 옆으로 뻗을수록 높다(위·아래 한계 안)', () => {
  everyLayout((layout, { options, label }) => {
    const pad = options.bandPad;
    const kidsOf = new Map();
    for (const c of layout.cards) if (c.parentId !== null) kidsOf.set(c.parentId, (kidsOf.get(c.parentId) || 0) + 1);
    for (const band of layout.bands) {
      assert.ok(band.h >= LAYOUT_DEFAULTS.bandMin - EPS && band.h <= LAYOUT_DEFAULTS.bandMax + EPS, `${label}: 띠 높이 ${band.h}`);
      if (kidsOf.get(band.parentId) === 1) {
        assert.ok(Math.abs(band.h - LAYOUT_DEFAULTS.bandMin) < EPS, `${label}: 한 줄로 이어지는 띠는 가장 낮다`);
        assert.ok(Math.abs(band.w - pad * 2) < EPS);
      }
    }
  });
  const wideFan = layoutTree(buildHierarchy(dataset(40)), { sizeOf: SIZES.wide, expanded: new Set(['b003']) });
  const chain = layoutTree(buildHierarchy(dataset(10)), { sizeOf: SIZES.wide });
  assert.ok(Math.max(...wideFan.bands.map((b) => b.h)) > Math.max(...chain.bands.map((b) => b.h)) + 40, '27갈림의 띠가 두 갈래 띠보다 훨씬 높다');
});

/* ── 가지 모양 ───────────────────────────────────────────────────────── */

test('#777 가지 굵기: 뿌리 쪽이 굵고 끝으로 갈수록 가늘다', () => {
  for (const style of STYLES) {
    let prev = -Infinity;
    for (let size = 1; size <= 120; size++) {
      const w = branchWidth(size, 120, style.width);
      assert.ok(w >= prev, '달린 순간이 많을수록 굵다');
      prev = w;
    }
    assert.ok(Math.abs(branchWidth(120, 120, style.width) - style.width.max) < EPS);
    assert.ok(branchWidth(1, 120, style.width) < style.width.max / 2);
  }
  everyLayout((layout, { style, label }) => {
    const leafW = branchWidth(1, layout.total, style.width);
    for (const e of layout.edges) {
      const [w0, w1] = edgeWidths(e, layout.total, style.width);
      assert.ok(w0 >= w1 - EPS, `${label}: 가지는 부모 쪽이 굵다`);
      assert.ok(w1 >= leafW - EPS && w0 <= style.width.max + EPS);
      assert.ok(w0 / 2 <= style.bandPad, `${label}: 가지 반폭이 띠 여유보다 크다`);
    }
    const mains = new Map();
    for (const e of layout.edges) if (e.main) mains.set(e.from, (mains.get(e.from) || 0) + 1);
    assert.ok([...mains.values()].every((n) => n === 1), `${label}: 갈림마다 줄기는 하나`);
  });
});

test('#777 가지는 자기 띠 안에서만 휘고, 부모·자식이 아닌 카드에 닿지 않는다', () => {
  let checked = 0;
  everyLayout((layout, { style, label }) => {
    const bandOf = new Map(layout.bands.map((b) => [b.parentId, b]));
    for (const e of layout.edges) {
      const band = bandOf.get(e.from);
      // 중심선: 가로는 띠 안, 세로는 부모 카드 위 끝 ~ 자식 카드 아래 끝.
      for (const [x, y] of branchPoints(e, style.curve)) {
        assert.ok(x >= band.x + style.bandPad - EPS && x <= band.x + band.w - style.bandPad + EPS, `${label}: ${e.to} 가지가 띠 밖으로 나감`);
        assert.ok(y <= e.y0 + EPS && y >= e.y1 - EPS);
      }
      const [w0, w1] = edgeWidths(e, layout.total, style.width);
      const { outline, d } = branchRibbon(e, w0, w1, style.curve);
      assert.ok(d.startsWith('M') && d.endsWith('Z') && !/NaN|undefined|Infinity/.test(d));
      for (const [x, y] of outline) {
        // 굵기를 더한 바깥선도 띠의 가로 범위를 넘지 않는다.
        assert.ok(x >= band.x - 0.5 && x <= band.x + band.w + 0.5, `${label}: ${e.to} 가지 바깥선이 띠 밖`);
        for (const card of layout.cards) {
          if (card.id === e.from || card.id === e.to) continue;
          const inside = x > card.x + 0.5 && x < card.x + card.w - 0.5 && y > card.y + 0.5 && y < card.y + card.h - 0.5;
          assert.ok(!inside, `${label}: ${e.from}→${e.to} 가지가 ${card.id} 카드 위를 지난다`);
        }
        checked++;
      }
    }
  });
  assert.ok(checked > 50000);
});

// #1295 트리 보기 뒤로 가기 — 화면에서 실제로 누르고 돌아온다(390·1440).
let chromium, skip = false;
const REQUIRE = process.env.LT_TREE_777_REQUIRE === '1';
try {
  ({ chromium } = await import('playwright'));
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 트리 보기 뒤로 가기 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 트리 보기 뒤로 가기 시험을 건너뜀'; }

// shape: 'chain'(한 줄) 또는 'branchy'(앞선 순간 여섯 가운데 하나에 달리는 갈림, 씨앗 고정 — #1903 첫 보기).
const treeWorkspace = (count = 6, shape = 'chain') => {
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
      type: 'memo', url: '', keywords: [], createdOrder: i + 1, links: i < 5 ? ['m' + (i + 2)] : [],
      createdAt: date + 'T00:00:00.000Z'
    };
  });
  return { revision: 1, subject: 'trial-subject', writeSubjectBound: true, state: { version: 1, prefs: {}, trees: [{
    id: 't6', subject: '시험 사용자', title: '사슬 6', coverMomentId: '', inbox: false,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z', moments
  }] } };
};

async function routeTreeWorkspace(page, count, title, shape) {
  const workspace = treeWorkspace(count, shape);
  if (title) workspace.state.trees[0].title = title;
  await page.route('**/api/workspace*', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(workspace)
  }));
}

async function openShellTree(browser, base, width, theme = 'night', count = 6, shape = 'chain') {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : width === 844 ? 390 : 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(theme => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', theme); }, theme);
  const page = await context.newPage();
  await routeTreeWorkspace(page, count, undefined, shape);
  await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.tree?.id === 't6', null, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]').click());
  await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelectorAll('#cards [data-kind="moment"]').length >= 6, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  const handle = await page.$('#view');
  return { context, page, frame: await handle.contentFrame() };
}

test('#1295 화면: 트리 보기 동작별 뒤로 가기 기록', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch();
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await browser.close(); server.close(); });
  for (const width of [390, 1440]) {
    const { context, page, frame } = await openShellTree(browser, base, width);
    // 기록함: 카드 누름 → 상세. 한 번 뒤로 가면 닫힌 상태로 돌아온다.
    await testBackNavigation(page, { frame, recorded: true, panels: ['.ts-detail:not([hidden])'], action: () => frame.evaluate(() => document.querySelector('#cards [data-kind="moment"]:not(.is-root)').click()) });
    assert.equal(await frame.evaluate(() => document.querySelectorAll('#cards [data-kind]').length), 6, '뒤로 가기 뒤에도 카드 여섯 장이 보인다');
    // 기록 안 함: 확대·축소, 뿌리로, 전체, 묶음 펼치기 — 여러 번 눌러도 기록이 늘지 않는다.
    await testBackNavigation(page, { frame, recorded: false, action: () => frame.evaluate(() => document.getElementById('zoomIn').click()) });
    await testBackNavigation(page, { frame, recorded: false, action: () => frame.evaluate(() => document.getElementById('zoomOut').click()) });
    await testBackNavigation(page, { frame, recorded: false, action: () => frame.evaluate(() => document.getElementById('goRoot').click()) });
    await testBackNavigation(page, { frame, recorded: false, action: () => frame.evaluate(() => document.getElementById('goFit').click()) });
    await testBackNavigation(page, { frame, recorded: false, action: () => frame.evaluate(() => { const chip = document.querySelector('#cards [data-kind="bundle"]'); if (chip) chip.click(); }) });
    await context.close();
  }
});

test('#1333 화면: 트리 보기에서 고른 순간이 책·보드로 옮겨도 이어진다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch();
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await browser.close(); server.close(); });
  for (const width of [390, 1440]) {
    const { context, page, frame } = await openShellTree(browser, base, width);
    const target = await frame.evaluate(() => {
      const cards = [...document.querySelectorAll('#cards [data-kind="moment"]:not(.is-root)')];
      return cards[0]?.dataset.id || '';
    });
    assert.ok(target, `${width}: 고를 순간이 있다`);
    await frame.evaluate(id => document.querySelector(`#cards [data-id="${id}"]`)?.click(), target);
    await frame.waitForSelector('#treeDetail:not([hidden])', { timeout: 5000 });
    await frame.click('#treeDetailClose');
    assert.equal(await page.evaluate(() => window.LT41?.momentId || ''), target, `${width}: 셸의 현재 순간이 고른 순간이다`);
    await page.evaluate(() => document.querySelector('button[data-view="track59-sketchbook.html"]')?.click());
    await page.waitForFunction(() => /track59-sketchbook/.test(document.querySelector('#view')?.contentWindow?.location?.href || ''), null, { timeout: 20000 });
    const handle = await page.$('#view');
    const book = await handle.contentFrame();
    await book.waitForFunction(() => !!window.LTDEMO, null, { timeout: 20000 });
    assert.equal(await book.evaluate(() => String(window.LTDEMO.get() || '')), target, `${width}: 책에서 방금 고른 순간이 열린다`);
    await context.close();
  }
});


test('#1525 트리 보기 글자·누름 영역·올림·고르기 창 수치', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const width of [390, 844, 1440]) for (const theme of ['night', 'garden']) await t.test(`${width} ${theme}`, async () => {
    const { page, frame, context } = await openShellTree(browser, `http://127.0.0.1:${server.address().port}`, width, theme);
    try {
      const measured = await frame.evaluate(() => {
        const box = element => element.getBoundingClientRect();
        const tools = [...document.querySelectorAll('#goRoot,#goFit,#zoomOut,#zoomIn,#fullscreenBtn')].map(element => {
          const rect = box(element), before = getComputedStyle(element, '::before');
          return { id: element.id, width: rect.width, height: rect.height, folded: !!element.closest?.('.lt-toolbar-menu'), hitWidth: Math.max(rect.width, parseFloat(before.width) || 0), hitHeight: rect.height + Math.max(0, -parseFloat(before.top || 0)) };
        });
        return { titleFont: parseFloat(getComputedStyle(document.querySelector('.ts-title')).fontSize), tools };
      });
      assert.ok(measured.titleFont >= 12, `카드 제목 ${measured.titleFont}px`);
      for (const tool of measured.tools) {
        // 도구 줄이 넘치면 단추가 ⋯ 메뉴로 접힌다(뿌리로만 접힌다) — 접힌 단추는 메뉴 안에서 눌린다.
        if (tool.folded) { assert.equal(tool.id, 'goRoot', `${tool.id} 접힌 도구는 뿌리로뿐이다`); continue; }
        assert.equal(tool.height, 36, `${tool.id} 보이는 높이`);
        assert.ok(tool.hitWidth >= 44 && tool.hitHeight >= 44, `${tool.id} 누름 영역 ${tool.hitWidth}×${tool.hitHeight}`);
      }
      const brand = await page.evaluate(() => {
        const element = document.querySelector('.app-header .brand'), rect = element.getBoundingClientRect(), before = getComputedStyle(element, '::before');
        return { width: rect.width, hitWidth: rect.width + Math.max(0, -parseFloat(before.left || 0)) + Math.max(0, -parseFloat(before.right || 0)) };
      });
      assert.ok(brand.hitWidth >= 44, `390 로고 누름 폭 ${brand.hitWidth}px`);

      const card = frame.locator('#cards [data-kind="moment"]:not(.is-root)').first();
      const cardBefore = await card.evaluate(element => getComputedStyle(element).filter);
      const cardBox = await card.boundingBox();
      await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
      await page.waitForTimeout(50);
      const cardAfter = await card.evaluate(element => getComputedStyle(element).filter);
      assert.notEqual(cardAfter, cardBefore, '카드 마우스 올림이 보이는 변화를 준다');
      const zoom = frame.locator('#zoomOut');
      const zoomBefore = await zoom.evaluate(element => getComputedStyle(element).backgroundColor);
      await zoom.hover();
      const zoomAfter = await zoom.evaluate(element => getComputedStyle(element).backgroundColor);
      assert.notEqual(zoomAfter, zoomBefore, '축소 단추 마우스 올림이 보이는 변화를 준다');
      await zoom.focus();
      assert.ok(parseFloat(await zoom.evaluate(element => getComputedStyle(element).outlineWidth)) >= 2, '초점 테두리 2px 이상');

      await frame.locator('.lt-toolbar-tree-choice').click();
      await page.waitForSelector('body>.tree-popover.lt-toolbar-picker:not([hidden])');
      const picker = await page.evaluate(() => {
        const rect = element => element.getBoundingClientRect();
        const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        const popup = document.querySelector('body>.tree-popover.lt-toolbar-picker');
        const header = document.querySelector('.app-header');
        const mobile = document.querySelector('#mobile-add');
        const mobileRect = mobile?.checkVisibility?.() ? rect(mobile) : null;
        return {
          countFont: parseFloat(getComputedStyle(popup.querySelector('.tree-count')).fontSize),
          headerOverlap: area(rect(popup), rect(header)),
          mobileOverlap: mobileRect ? Math.max(0, ...[...popup.querySelectorAll('.tree-foot button')].map(button => area(rect(button), mobileRect))) : 0
        };
      });
      assert.ok(picker.countFont >= 12, `순간 수 글자 ${picker.countFont}px`);
      assert.equal(picker.headerOverlap, 0, `머리줄 겹침 ${picker.headerOverlap}px²`);
      assert.equal(picker.mobileOverlap, 0, `아래 단추 겹침 ${picker.mobileOverlap}px²`);
    } finally { await context.close(); }
  });
});

// #1903 트리 첫 보기(대표 결정 2026-12-03): 순간 30개 이하는 트리 전체를 한 화면에 맞추고, 31개부터는 최근 순간 쪽에서 연다.
// 카드는 누를 수 있는 크기(#1525: 44px 이상)이고, '전체 보기'(도구 줄 단추, 누름 영역 44×44)를 누르면 전체를 맞춘다. 키보드 0으로는 맞추지 않는다.
function firstViewProbe(newestId) {
  const S = window.__LT_TREE_VIEW__.state, stage = document.getElementById('stage');
  const W = stage.clientWidth, H = stage.clientHeight;
  const inside = c => !!c && c.x * S.scale + S.tx >= -0.5 && c.y * S.scale + S.ty >= -0.5 && (c.x + c.w) * S.scale + S.tx <= W + 0.5 && (c.y + c.h) * S.scale + S.ty <= H + 0.5;
  const moments = S.layout.cards.filter(c => c.kind === 'moment'), b = S.layout.bounds;
  const drawn = [...document.querySelectorAll('#cards [data-kind="moment"]')].map(n => n.getBoundingClientRect()).filter(r => r.width > 0);
  const goFit = document.getElementById('goFit'), r = goFit.getBoundingClientRect(), before = getComputedStyle(goFit, '::before');
  return {
    mode: S.mode, total: moments.length, shown: moments.filter(inside).length,
    topGap: b.minY * S.scale + S.ty,
    newestShown: inside(moments.find(c => c.id === newestId)),
    whole: inside({ x: b.minX, y: b.minY, w: b.width, h: b.height }),
    minCard: Math.min(...drawn.map(q => Math.min(q.width, q.height))),
    view: { tx: S.tx, ty: S.ty, scale: S.scale },
    goFit: { text: goFit.textContent.trim(), label: goFit.getAttribute('aria-label'), visible: r.width > 0 && getComputedStyle(goFit).visibility !== 'hidden', hitWidth: Math.max(r.width, parseFloat(before.width) || 0), hitHeight: r.height + Math.max(0, -parseFloat(before.top || 0)) }
  };
}
test('#2237 트리 첫 보기: 순간 10·30·52·300개 × 390·1440 밤 — 나무 전체 맞춤과 ⤢ 맞춤 단추', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  // #2237(2026-12-09): 첫 보기 규칙이 바뀌었다 — #1903의 "31개부터는 최근 순간 쪽"을 없애고 언제나 나무 전체를 맞춘다.
  // 작은 나무는 최대 2배까지 키워 화면을 채운다(폭이나 높이 85% 이상). 맞춤 배율의 아래 끝 0.04는 #1903 때와 같다.
  // 전체 맞춤이면 카드가 작아지는 것이 정상이라 예전의 "카드 44px" 첫 보기 기준은 첫 그림에서는 보지 않는다(#1525는 도구 줄을 잰다).
  for (const count of [10, 30, 52, 300]) for (const width of [390, 1440]) await t.test(`${count}개 ${width}`, async () => {
    const { page, frame, context } = await openShellTree(browser, base, width, 'night', count, 'branchy');
    try {
      const first = await frame.evaluate(firstViewProbe, 'm' + count);
      const label = `${count}개 ${width}: ` + JSON.stringify({ mode: first.mode, shown: first.shown, total: first.total, whole: first.whole, view: first.view, goFit: first.goFit });
      assert.deepEqual([first.goFit.text, first.goFit.label, first.goFit.visible], ['⤢', '맞춤', true], label + ' — 도구 줄의 ⤢ 맞춤 단추');
      assert.ok(first.goFit.hitWidth >= 44 && first.goFit.hitHeight >= 44, label + ' — 맞춤 누름 영역 44×44');
      assert.equal(first.mode, 'fit', label + ' — 첫 그림은 나무 전체 맞춤이다');
      // 맞춤은 배율을 0.04 아래로 내리지 않는다(#1903 때와 같다) — 그보다 큰 트리는 그 배율에서 가운데에 둔다.
      assert.ok(first.whole || first.view.scale <= 0.0401, label + ' — 트리 전체가 한 화면에 든다(가장 작은 배율이면 그 배율)');
      if (first.whole) assert.equal(first.shown, count, label + ' — 순간 카드가 모두 보인다');
      await frame.locator('#stage').focus();
      await page.keyboard.press('0');
      await page.waitForTimeout(50);
      const afterKey = await frame.evaluate(() => { const S = window.__LT_TREE_VIEW__.state; return { mode: S.mode, tx: S.tx, ty: S.ty, scale: S.scale }; });
      assert.equal(afterKey.mode, 'fit', '키보드 0은 맞춤을 바꾸지 않는다');
      assert.deepEqual([afterKey.tx, afterKey.ty, afterKey.scale], [first.view.tx, first.view.ty, first.view.scale], '키보드 0으로는 보기가 변하지 않는다');
      // 뿌리로 → ⤢ 맞춤: 처음 맞춤 자리(이동·확대값)로 ±1px 안에서 돌아온다(#2237).
      const goRootBtn = frame.locator('#goRoot');
      if (await goRootBtn.isVisible().catch(() => false)) await goRootBtn.click();
      else { await frame.locator('.lt-toolbar-more').click(); await goRootBtn.click(); }
      await page.waitForTimeout(400);
      assert.equal(await frame.evaluate(() => window.__LT_TREE_VIEW__.state.mode), 'root', label + ' — 뿌리로는 뿌리 보기다');
      await frame.locator('#goFit').click();
      await page.waitForTimeout(400);
      const fitted = await frame.evaluate(firstViewProbe, 'm' + count);
      assert.equal(fitted.mode, 'fit', label);
      for (const key of ['tx', 'ty', 'scale']) assert.ok(Math.abs(fitted.view[key] - first.view[key]) <= 1, label + ` — ${key} 복귀 ${first.view[key]} → ${fitted.view[key]}`);
    } finally { await context.close(); }
  });
});

// #1903 사용자 보기: 다시 읽을 때(저장·배경 갱신·미리보기 뒤 전체 문서) 첫 보기는 같은 자리이고, 사용자가 옮긴 보기는 그대로다.
// 옮긴 보기는 트리마다 기억해 다음에 먼저 쓰고, 기억한 자리에 카드가 없으면 그때만 첫 보기 규칙으로 연다(기억한 값은 그대로).
async function shownTreeFrame(page) {
  const handle = await page.waitForFunction(() => {
    const frame = [...document.querySelectorAll('#view, #view-next')].find(f => !f.hidden && f.getClientRects().length > 0);
    return frame?.contentWindow?.__LT_TREE_VIEW__?.state?.layout && frame.contentDocument.querySelector('#cards [data-kind="moment"]') ? frame : false;
  }, null, { timeout: 20000 });
  const frame = await handle.asElement().contentFrame();
  await handle.dispose();
  return frame;
}
test('#1903 트리 보기: 다시 읽어도 같은 자리, 사용자가 옮긴 보기는 그대로이고 다음에 먼저 쓴다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { page, context } = await openShellTree(browser, `http://127.0.0.1:${server.address().port}`, 390, 'night', 52, 'branchy');
  try {
    const viewOf = frame => frame.evaluate(() => { const S = window.__LT_TREE_VIEW__.state, stage = document.getElementById('stage'); return { mode: S.mode, tx: S.tx, ty: S.ty, scale: S.scale, cx: (stage.clientWidth / 2 - S.tx) / S.scale, cy: (stage.clientHeight / 2 - S.ty) / S.scale }; });
    const refresh = () => page.evaluate(() => { const frame = [...document.querySelectorAll('#view, #view-next')].find(f => !f.hidden); frame.contentWindow.postMessage({ type: window.LT41_MSG.momentsSaved }, location.origin); });
    const near = (a, b, keys, label) => { for (const key of keys) assert.ok(Math.abs(a[key] - b[key]) <= 0.5, label + ' ' + key + ': ' + a[key] + ' → ' + b[key]); };
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('lt41.treeView') || '{}').t6 || null);
    let frame = await shownTreeFrame(page);
    const first = await viewOf(frame);
    assert.equal(first.mode, 'fit');
    await refresh();
    await page.waitForTimeout(300);
    const again = await viewOf(frame);
    assert.equal(again.mode, 'fit');
    near(first, again, ['tx', 'ty', 'scale'], '같은 기록을 다시 읽어도 첫 보기 자리가 같다');
    assert.equal(await saved(), null, '첫 보기 규칙이 정한 보기는 기억하지 않는다');

    // 기억하지 못하는 때(저장소 쓰기 실패)에도 다시 읽은 뒤 사용자가 옮긴 보기 그대로다 — 다시 읽기는 첫 보기 규칙을 다시 타지 않는다.
    await frame.evaluate(() => { const original = Storage.prototype.setItem; window.__lt1903SetItem = original; Storage.prototype.setItem = function (key, value) { if (key !== 'lt41.treeView') original.call(this, key, value); }; });
    await frame.locator('#zoomIn').click();
    await page.waitForTimeout(400);
    const unsaved = await viewOf(frame);
    assert.equal(unsaved.mode, 'free');
    await refresh();
    await page.waitForTimeout(300);
    near(unsaved, await viewOf(frame), ['tx', 'ty', 'scale'], '다시 읽어도 사용자가 옮긴 보기 그대로다');
    assert.equal(await saved(), null);
    await frame.evaluate(() => { Storage.prototype.setItem = window.__lt1903SetItem; });

    await frame.locator('#zoomIn').click();
    await page.waitForTimeout(400);
    const moved = await viewOf(frame);
    assert.equal(moved.mode, 'free');
    await refresh();
    await page.waitForTimeout(300);
    near(moved, await viewOf(frame), ['tx', 'ty', 'scale'], '다시 읽어도 사용자가 옮긴 보기 그대로다');
    const remembered = await saved();
    assert.equal(remembered?.mode, 'free', '옮긴 보기를 이 트리에 기억한다 ' + JSON.stringify(remembered));
    near(moved, { cx: remembered.cx, cy: remembered.cy, scale: remembered.z }, ['cx', 'cy', 'scale'], '기억한 값은 옮긴 보기의 가운데·배율이다');

    await page.reload({ waitUntil: 'load' });
    frame = await shownTreeFrame(page);
    const reopened = await viewOf(frame);
    assert.equal(reopened.mode, 'free', '다시 열면 기억한 보기를 먼저 쓴다');
    near(moved, reopened, ['cx', 'cy', 'scale'], '다시 연 보기');

    const away = { mode: 'free', cx: 1e6, cy: 1e6, z: 1, at: 1 };
    await page.evaluate(entry => localStorage.setItem('lt41.treeView', JSON.stringify({ t6: entry })), away);
    await page.reload({ waitUntil: 'load' });
    frame = await shownTreeFrame(page);
    assert.equal((await viewOf(frame)).mode, 'fit', '기억한 자리에 카드가 없으면 이번만 첫 보기 규칙으로 연다');
    assert.deepEqual(await saved(), away, '기억한 값은 그대로 둔다');
  } finally { await context.close(); }
});

// 실패 순간의 iframe 상태만 수집한다. 기다리는 조건과 10초 제한은 바꾸지 않는다.
// 기다린 장과 지금 보이는 장을 함께 남겨, 화면 교대(#view·#view-next)로 다른 문서를 본 경우를 가른다.
async function reportReloadTimeout(page, theme, wait, error, frame) {
  const waitedFrame = frame ? await frame.evaluate(() => ({
    frameId: (() => { try { return window.frameElement?.id ?? null; } catch { return null; } })(),
    frameHidden: (() => { try { return window.frameElement?.hidden ?? null; } catch { return null; } })(),
    hrefTail: location.href.slice(-160),
    historyLength: history.length,
    historyState: history.state
  })).catch(e => ({ evaluateError: String(e) })) : null;
  const snapshot=await page.evaluate(() => {
    const frameState = el => el ? {
      id: el.id, hidden: !!el.hidden,
      hrefTail: (() => { try { return el.contentWindow?.location?.href?.slice(-160) ?? null; } catch { return null; } })(),
      historyLength: el.contentWindow?.history?.length ?? null,
      historyState: el.contentWindow?.history?.state ?? null
    } : null;
    const view=document.getElementById('view'), inner=view?.contentWindow, doc=view?.contentDocument;
    return {
      refreshDone:inner?.__lt1525RefreshDone ?? null,
      detailOpen:!!doc?.querySelector('#treeDetail:not([hidden])'),
      iframeHistoryLength:inner?.history?.length ?? null,
      iframeHistoryState:inner?.history?.state ?? null,
      iframeUrlTail:inner?.location?.href?.slice(-160) ?? null,
      shellUrlTail:location.href.slice(-160),
      iframeReadyState:doc?.readyState ?? null,
      shellReadyState:document.readyState,
      frameTree:inner?.LTDEMO?.treeId ?? null,
      shellTree:window.LT41?.tree?.id ?? null,
      viewHidden:view?.hidden ?? null,
      cards:doc?.querySelectorAll('#cards [data-kind="moment"]').length ?? null,
      iframeNavIndex:inner?.navigation?.currentEntry?.index ?? null,
      viewFrame: frameState(view),
      nextFrame: frameState(document.getElementById('view-next'))
    };
  }).catch(e=>({snapshotError:String(e)}));
  console.error('TREE_RELOAD_WAIT_TIMEOUT',JSON.stringify({theme,wait,waitedFrame,...snapshot,error:String(error)}));
  throw error;
}

// 셸은 화면 두 장(#view·#view-next)을 번갈아 쓴다. 새로고침 복원의 두 번째 전환이 끝나면
// 숨은 장을 about:blank로 비운다. 그때까지 기다려 '지금 보이는 장'을 잡는다 —
// 전환 도중에 잡은 낡은 장을 기다리면 그 장은 곧 숨고 비워져 깃발을 영영 못 본다(#1525 흔들림).
async function waitForSettledView(page, theme, wait, expectedTitle = null) {
  const handle = await page.waitForFunction(title => {
    const view = document.getElementById('view');
    const next = document.getElementById('view-next');
    const visible = [...document.querySelectorAll('#view, #view-next')].find(f => !f.hidden && f.getClientRects().length > 0);
    if (!view || visible !== view || !next?.hidden) return false;
    // The restored cache can briefly leave the other frame blank before the server render starts.
    if (title && view.contentWindow?.LTDEMO?.title !== title) return false;
    try { return next.contentWindow.location.href === 'about:blank' && view; } catch { return false; }
  }, expectedTitle, { timeout: 10000 }).catch(error => reportReloadTimeout(page, theme, wait, error));
  const frame = await handle.asElement().contentFrame();
  await handle.dispose();
  return frame;
}

async function waitForTreeAfterBack(page, theme, frame) {
  // The iframe can close its detail before the shell finishes showing the restored route.
  const handle = await page.waitForFunction(() => {
    const view = document.getElementById('view');
    const next = document.getElementById('view-next');
    const doc = view?.contentDocument;
    const inner = view?.contentWindow;
    if (!view || view.hidden || !view.getClientRects().length || !next?.hidden) return false;
    if (doc?.readyState !== 'complete' || !inner?.LTDEMO?.refresh) return false;
    if (history.state?.lt41TreeDetail || new URLSearchParams(location.hash.split('?')[1]).get('detail') === '1') return false;
    try {
      if (next.contentWindow.location.href !== 'about:blank') return false;
    } catch { return false; }
    return inner.history.state?.lt41TreePanel !== 'detail' &&
      !doc.querySelector('#treeDetail:not([hidden])') &&
      doc.querySelectorAll('#cards [data-kind="moment"]').length === 6 && view;
  }, null, { timeout: 10000 }).catch(error => reportReloadTimeout(page, theme, 'back', error, frame));
  const visibleFrame = await handle.asElement().contentFrame();
  await handle.dispose();
  return visibleFrame;
}

async function postTreeRefresh(page, frame) {
  const element = await frame.frameElement();
  try {
    return await page.evaluate(el => {
      const inner = el.contentWindow;
      const before = { index: inner.navigation?.currentEntry?.index, length: inner.history.length, pick: inner.history.state?.lt41TreePick };
      inner.__lt1525RefreshDone = false;
      const original = inner.LTDEMO.refresh;
      inner.LTDEMO.refresh = (...args) => {
        inner.LTDEMO.refresh = original;
        const result = original(...args);
        inner.requestAnimationFrame(() => { inner.__lt1525RefreshDone = result; });
        return result;
      };
      inner.postMessage({ type: window.LT41_MSG.momentsSaved }, location.origin);
      return before;
    }, element);
  } finally {
    await element.dispose();
  }
}

test('#1525 상세 창은 새로고침·뒤로 가기·주소 다시 열기 6/6 복원된다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const theme of ['night', 'garden']) await t.test(theme, async () => {
    const { page, context } = await openShellTree(browser, `http://127.0.0.1:${server.address().port}`, 1440, theme);
    try {
      let frame = await waitForSettledView(page, theme, 'initial-settle');
      await frame.locator('#cards [data-kind="moment"]:not(.is-root)').first().click();
      await frame.locator('#treeDetail:not([hidden])').waitFor({ state: 'visible' });
      // 상세 열림과 기록 저장이 끝나야 새로고침 뒤 같은 내용을 찾는다.
      await page.waitForFunction(() => {
        const view = document.getElementById('view'), doc = view?.contentDocument;
        return !view?.hidden && !!doc?.querySelector('#treeDetail:not([hidden])') &&
          !!view.contentWindow?.history.state?.lt41TreePanel &&
          view.contentWindow.history.state.lt41TreePanel === 'detail' &&
          history.state?.lt41TreeDetail === true &&
          new URLSearchParams(location.hash.split('?')[1] || '').get('detail') === '1';
      }, null, { timeout: 10000 }).catch(error => reportReloadTimeout(page, theme, 'detail-before-reload', error));
      const openedUrl = page.url();
      const restoredTitle = '서버에서 복원한 트리';
      await routeTreeWorkspace(page, 6, restoredTitle);
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => {
        const view = document.getElementById('view'), doc = view?.contentDocument;
        return !view?.hidden && doc?.readyState === 'complete' &&
          !!doc.querySelector('#cards [data-kind="moment"]') &&
          !!doc.querySelector('#treeDetail:not([hidden])') &&
          view.contentWindow?.history.state?.lt41TreePanel === 'detail';
      }, null, { timeout: 10000 }).catch(async error => {
        const snapshot=await page.evaluate(() => {
          const view=document.getElementById('view'),doc=view?.contentDocument;
          return {hash:location.hash,shellState:history.state,frameUrl:view?.contentWindow?.location.href,
            viewHidden:view?.hidden,ready:doc?.readyState,cards:doc?.querySelectorAll('#cards [data-kind="moment"]').length,
            detailOpen:!!doc?.querySelector('#treeDetail:not([hidden])'),frameState:view?.contentWindow?.history.state};
        }).catch(e=>({inspectionError:String(e)}));
        console.error('TREE_RELOAD_RESTORE_CHECK',theme,JSON.stringify(snapshot));
        throw error;
      });
      frame = await waitForSettledView(page, theme, 'reload-settle', restoredTitle);
      assert.equal(await frame.locator('#treeDetail:not([hidden])').count(), 1, '새로고침');
      // 상세 기록에서 뒤로 간 뒤 셸 교대가 끝난 트리를 확인한다.
      await page.evaluate(() => {
        const visible = [...document.querySelectorAll('#view, #view-next')].find(f => !f.hidden && f.getClientRects().length > 0);
        visible?.contentWindow?.history.back();
      });
      frame = await waitForTreeAfterBack(page, theme, frame);
      assert.equal(await frame.locator('#treeDetail:not([hidden])').count(), 0, '뒤로 가기');
      await page.goto(openedUrl, { waitUntil: 'load' });
      await page.waitForFunction(() => {
        const view = document.getElementById('view'), doc = view?.contentDocument;
        return !view?.hidden && doc?.readyState === 'complete' &&
          !!doc.querySelector('#cards [data-kind="moment"]') &&
          !!doc.querySelector('#treeDetail:not([hidden])');
      }, null, { timeout: 10000 }).catch(error => reportReloadTimeout(page, theme, 'reopen-address', error));
      frame = await waitForSettledView(page, theme, 'reopen-settle', restoredTitle);
      assert.equal(await frame.locator('#treeDetail:not([hidden])').count(), 1, '주소 다시 열기');
    } finally { await context.close(); }
  });
});

test('#1525 상세 재적재는 뒤로 가기 기록을 중복 생성하지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async t => {
  if (skip) assert.fail(`필수 화면 시험 환경 누락: ${skip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const browser = await chromium.launch({headless:true});
  t.after(async () => { await browser.close(); server.close(); });
  for (const theme of ['night','garden']) await t.test(theme, async () => {
    const {page,context}=await openShellTree(browser,`http://127.0.0.1:${server.address().port}`,1440,theme);
    try {
      let frame = await waitForSettledView(page, theme, 'initial-settle');
      await frame.locator('#cards [data-kind="moment"]:not(.is-root)').first().click();
      await page.waitForFunction(() => {
        const view=document.getElementById('view');
        return !view?.hidden && !!view.contentDocument?.querySelector('#treeDetail:not([hidden])') &&
          view.contentWindow?.history.state?.lt41TreePanel==='detail' &&
          history.state?.lt41TreeDetail === true;
      },null,{timeout:10000});
      const restoredTitle = '서버에서 복원한 트리';
      await routeTreeWorkspace(page, 6, restoredTitle);
      await page.reload({waitUntil:'load'});
      await page.waitForFunction(() => {
        const view=document.getElementById('view');
        return !view?.hidden && !!view.contentDocument?.querySelector('#treeDetail:not([hidden])') &&
          view.contentWindow?.history.state?.lt41TreePanel==='detail' &&
          new URL(view.contentWindow.location.href).searchParams.has('open');
      },null,{timeout:10000});
      // 복원된 iframe의 초기 그림만으로 셸 계정 문서 준비를 단정하지 않는다.
      await page.waitForFunction(() => {
        const inner=document.getElementById('view')?.contentWindow;
        return inner?.LTDEMO?.treeId && window.LT41?.tree?.id===inner.LTDEMO.treeId;
      },null,{timeout:10000});
      frame = await waitForSettledView(page, theme, 'reload-settle', restoredTitle);
      const before = await postTreeRefresh(page, frame);
      await page.waitForFunction(() => {
        const view=document.getElementById('view');
        const visible=[...document.querySelectorAll('#view, #view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
        return visible===view && view.contentWindow?.__lt1525RefreshDone===true;
      },null,{timeout:10000})
        .catch(error=>reportReloadTimeout(page,theme,'open-detail',error,frame));
      frame = await page.locator('#view').elementHandle().then(handle => handle.contentFrame());
      const after=await frame.evaluate(() => ({index:window.navigation?.currentEntry?.index,length:history.length,panel:history.state?.lt41TreePanel,pick:history.state?.lt41TreePick}));
      assert.equal(after.index ?? after.length,before.index ?? before.length,'같은 상세 재적재는 기록을 늘리지 않는다');
      assert.equal(after.panel,'detail','재적재 뒤 상세 기록 유지');
      assert.equal(after.pick,before.pick,'재적재 뒤 선택한 순간 유지');
      assert.equal(await frame.locator('#treeDetail:not([hidden])').count(),1,'재적재 뒤 상세 창 유지');
      await page.evaluate(() => {
        const visible=[...document.querySelectorAll('#view, #view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
        visible?.contentWindow?.history.back();
      });
      frame = await waitForTreeAfterBack(page, theme, frame);
      // A frame revealed by Back has a new document, so install its refresh hook here.
      const closed = await postTreeRefresh(page, frame);
      await page.waitForFunction(() => {
        const view=document.getElementById('view');
        const visible=[...document.querySelectorAll('#view, #view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
        return visible===view && view.contentWindow?.__lt1525RefreshDone===true;
      },null,{timeout:10000})
        .catch(error=>reportReloadTimeout(page,theme,'after-back',error,frame));
      frame = await page.locator('#view').elementHandle().then(handle => handle.contentFrame());
      assert.equal(await frame.locator('#treeDetail:not([hidden])').count(),0,'뒤로 간 상세는 재적재에도 닫힌 상태');
      assert.equal(await frame.evaluate(() => window.navigation?.currentEntry?.index ?? history.length),
        closed.index ?? closed.length,'닫힌 상세의 재적재는 기록 추가 없음');
    } finally { await context.close(); }
  });
});

/* #1368: 트리 상세는 DOM [open]뿐 아니라 실제 픽셀에서도 글자가 읽혀야 한다. */
test('#1368 트리 상세 판 글자 대비 — 390·1440 밤·정원', {
  skip: REQUIRE ? false : skip, timeout: 180000
}, async (t) => {
  if (skip) assert.fail(`필수 화면 시험 환경 누락: ${skip}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
    await t.test(`${width} ${theme} 상세 판 실제 픽셀`, async () => {
      const { page, frame, context } = await openShellTree(browser, `http://127.0.0.1:${server.address().port}`, width, theme);
      try {
        const card = frame.locator('#cards [data-kind="moment"]:not(.is-root)').first();
        const rect = await card.boundingBox();
        assert.ok(rect && rect.width > 0, '실제 누를 카드가 있다');
        await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
        const dialog = frame.locator('#treeDetail:not([hidden])');
        await dialog.waitFor({ state: 'visible' });
        for (const selector of ['#treeDetailTitle', '#treeDetailNote', '#treeDetailClose', '#openMoment']) {
          assert.ok(await frame.locator(selector).isVisible(), `${selector} 화면에 표시`);
        }
        const png = await dialog.screenshot({
          path: process.env.LT_DETAIL_1368_SHOTS ? `${process.env.LT_DETAIL_1368_SHOTS}/tree-${width}-${theme}.png` : undefined
        });
        // PNG의 제목 글자 영역을 캔버스로 읽어, 계산된 색만 정상인 가림 현상을 잡는다.
        const pixels = await page.evaluate(async data => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + data;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0);
          const { width, data: rgb } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let min = 255, max = 0, changed = 0;
          const lum = i => .2126 * rgb[i] + .7152 * rgb[i + 1] + .0722 * rgb[i + 2];
          const base = lum((Math.min(10, canvas.height - 1) * width + 5) * 4);
          for (let y = 15; y < Math.min(48, canvas.height); y++) for (let x = 16; x < Math.min(150, width); x++) {
            const l = lum((y * width + x) * 4);
            min = Math.min(min, l); max = Math.max(max, l);
            if (Math.abs(l - base) >= 80) changed++;
          }
          return { min, max, contrast: max - min, changed };
        }, png.toString('base64'));
        assert.ok(pixels.contrast >= 125 && pixels.changed >= 20,
          `${width} ${theme}: 상세 판 제목 실제 픽셀 대비가 충분해야 함 ${JSON.stringify(pixels)}`);
      } finally { await context.close(); }
    });
  }
});

test('#1762 썸네일 없는 순간 칸은 종류 아이콘과 제목, 읽기 이름에는 전체 제목', { skip: skip || !REQUIRE ? skip || ' LT_TREE_777_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve({}, { port: 0 });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const full = '아주 긴 전체 제목이 읽기 이름에 들어간다';
  try {
    for (const width of [390, 844, 1440]) {
      const height = width === 390 ? 844 : width === 844 ? 390 : 900;
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await context.addInitScript(() => { try { localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} });
      const moments = Array.from({ length: 4 }, (_, i) => ({
        id: 'm' + (i + 1), parentId: i ? 'm' + i : null, relation: i ? '이어짐' : '',
        title: '순간 ' + (i + 1), date: '2026-01-0' + (i + 1), emotion: '설렘', note: '기록 ' + (i + 1),
        type: i === 0 ? 'video' : 'memo', url: i === 0 ? 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' : '', keywords: [], links: [], createdAt: '2026-01-0' + (i + 1) + 'T00:00:00.000Z',
        ...(i === 1 ? { mediaMetadata: { title: full } } : {})
      }));
      const workspace = { revision: 1, subject: 'trial', writeSubjectBound: true, state: { version: 1, prefs: {}, trees: [{ id: 't6', subject: '시험', title: '사슬 4', coverMomentId: '', inbox: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z', moments }] } };
      await context.route('**/api/workspace*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }));
      await context.route('**/api/account', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"subject":"trial"}' }));
      const page = await context.newPage();
      await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.tree?.id === 't6', null, { timeout: 20000 });
      await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]')?.click());
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelectorAll('#cards [data-kind="moment"]').length >= 4, null, { timeout: 20000 });
      const cards = await page.evaluate(() => [...document.querySelector('#view').contentDocument.querySelectorAll('#cards [data-kind="moment"]')].map(el => ({
        id: el.dataset.id, thumb: !!el.querySelector('.ts-thumb img'), icon: !!el.querySelector('.ts-kind'), aria: el.getAttribute('aria-label') || ''
      })));
      assert.ok(cards.find(c => c.id === 'm1')?.thumb, `${width}: 첫 순간은 썸네일 유지`);
      const notes = cards.filter(c => !c.thumb);
      assert.ok(notes.length >= 2 && notes.every(c => c.icon), `${width}: 썸네일 없는 순간에 종류 아이콘 ${JSON.stringify(cards)}`);
      assert.ok(notes.find(c => c.id === 'm2')?.aria.includes(full), `${width}: 읽기 이름에 전체 제목 ${JSON.stringify(cards)}`);
      await context.close();
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});


const panelVideo = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const panelLink = 'https://example.com/moment';

async function openTreePanelFixture(context, base, path, theme, note, thumbnails = null) {
  const workspace = treeWorkspace();
  const tree = workspace.state.trees[0];
  Object.assign(tree.moments[0], { type: 'video', url: panelVideo, startSeconds: 12, endSeconds: 24 });
  Object.assign(tree.moments[1], { type: 'link', url: panelLink });
  if (note) tree.moments[0].note = note;
  await context.addInitScript(theme => {
    localStorage.setItem('lt41.tips.firstTree', '1');
    localStorage.setItem('lt41.theme', theme);
  }, theme);
  await context.addInitScript(() => {
    window.__lt1763DateStyles = 0;
    addEventListener('message', event => {
      if (event.data?.type === 'lt41-date-style') window.__lt1763DateStyles += 1;
    });
  });
  const publicVisit = path === 'visit';
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.youtube-nocookie.com') return route.fulfill({ contentType: 'text/html', body: '<title>시험 재생기</title>' });
    if (url.hostname.endsWith('.ytimg.com')) {
      if (thumbnails && (thumbnails === 'all-missing' || !url.pathname.endsWith('/mqdefault.jpg'))) {
        return route.fulfill({ status: 404, body: '' });
      }
      return route.fulfill({ path: 'public/og/lovetree-card.png' });
    }
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/api/workspace' && !publicVisit) return route.fulfill({ json: workspace });
    if (url.pathname.startsWith('/api/public/visits/')) {
      return route.fulfill({ json: {
        visit: { shareId: 'panel-test', view: 'tree', entryMomentId: 'm1', prefs: {} },
        tree: { ...tree, id: 'panel-test' }, shelf: []
      } });
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
      return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } });
    }
    return route.continue();
  });
  const page = await context.newPage();
  await page.goto(base + (publicVisit ? '/v41/#visit/panel-test/tree' : '/v41/?account=1'));
  if (!publicVisit) {
    await page.waitForFunction(() => window.LT41?.tree?.id === 't6');
    await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]').click());
  }
  await page.waitForFunction(publicVisit => {
    const view = document.querySelector('#view');
    return !view?.hidden && view?.contentDocument?.querySelector('#cards [data-id="m2"]')
      && Boolean(view.contentWindow.LTDEMO?.visitReadOnly) === publicVisit;
  }, publicVisit);
  const frame = await (await page.$('#view')).contentFrame();
  // 셸은 첫 값과 같은 날짜 표기를 1600ms 뒤 한 번 더 보낸다. 같은 값이어도 트리는 카드 DOM을 다시 만들어
  // 그 사이의 닫기·자판 순서가 초점을 잃을 수 있으므로, 이 시험의 사용자 동작은 두 신호를 받은 안정 상태에서 시작한다.
  await frame.waitForFunction(() => window.__lt1763DateStyles >= 2, null, { timeout: 10000 });
  return { page, frame };
}

test('#1763 트리와 순간이 한 화면에 있고 선택·재생·닫기가 이어진다', {
  skip: REQUIRE ? false : skip || 'LT_TREE_777_REQUIRE=1 일 때 실행', timeout: 180_000
}, async t => {
  if (skip) assert.fail(skip);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [2560, 1440]]) {
      for (const path of ['own', 'visit']) await t.test(`${path} ${width}×${height}`, async () => {
        const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
        try {
          const { page, frame } = await openTreePanelFixture(context, base, path, path === 'own' ? 'night' : 'garden');
          const stage = frame.locator('#stage');
          if (width === 844 && path === 'visit') {
            await frame.evaluate(async () => {
              await document.fonts.ready;
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            });
          }
          const closedBox = await stage.boundingBox();
          const first = frame.locator('#cards [data-id="m1"]');
          const second = frame.locator('#cards [data-id="m2"]');
          const panel = frame.locator('#treeDetail');
          await first.click();
          if (width === 844 && path === 'visit') {
            await panel.waitFor({ state: 'visible' });
            await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          }
          assert.equal(await panel.isVisible(), true);
          const openBox = await stage.boundingBox();
          const panelBox = await panel.boundingBox();
          const toolbarBox = await frame.locator('.lt-screen-toolbar').boundingBox();
          if (width === 844 && path === 'visit') {
            assert.ok(panelBox.x >= -1 && panelBox.y >= -1 &&
              panelBox.x + panelBox.width <= width + 1 && panelBox.y + panelBox.height <= height + 1,
              '?? ?? ???? ?? ?? ?? ??? ??? ???');
          }
          const overlap = Math.max(0, Math.min(openBox.x + openBox.width, panelBox.x + panelBox.width) - Math.max(openBox.x, panelBox.x))
            * Math.max(0, Math.min(openBox.y + openBox.height, panelBox.y + panelBox.height) - Math.max(openBox.y, panelBox.y));
          assert.equal(overlap, 0, '트리와 순간 판의 겹침은 0');
          assert.ok(panelBox.y >= toolbarBox.y + toolbarBox.height, '순간 판은 도구 줄보다 아래');
          const styles = await frame.evaluate(() => ({
            filters: ['#stage', '#world', '#treeDetail'].flatMap(id => {
              const style = getComputedStyle(document.querySelector(id));
              return [style.filter, style.backdropFilter];
            }),
            overflow: Math.max(document.documentElement.scrollWidth - innerWidth, ...['treeDetail', 'treeDetailScroll'].map(id => {
              const element = document.getElementById(id);
              return element.scrollWidth - element.clientWidth;
            }))
          }));
          assert.deepEqual(styles.filters, Array(6).fill('none'), '흐림 효과 없음');
          assert.equal(styles.overflow, 0, '가로로 넘치지 않음');
          if (width === 390) {
            assert.ok(panelBox.y >= openBox.y + openBox.height, '순간은 트리 아래');
            assert.equal(panelBox.width, closedBox.width);
          } else {
            assert.ok(panelBox.x >= openBox.x + openBox.width, '순간은 트리 오른쪽');
            assert.equal(panelBox.y, openBox.y);
            assert.equal(panelBox.height, openBox.height);
          }

          const close = frame.getByRole('button', { name: '순간 닫기', exact: true });
          // #2237 단계 2: 판 단추 줄은 첫 화면 자세히 창(#2230)과 같은 이름 '책에서 이어 보기'다.
          const bookButton = panel.getByRole('button', { name: '책에서 이어 보기' });
          const bookBox = await bookButton.boundingBox();
          assert.ok(bookBox.y + bookBox.height <= panelBox.y + panelBox.height, '책에서 이어 보기 단추가 판 안에 보인다');
          const closeBox = await close.boundingBox();
          assert.equal(closeBox.width, 44);
          assert.equal(closeBox.height, 44);
          assert.equal(await first.getAttribute('aria-pressed'), 'true');
          assert.equal(await panel.locator('iframe').count(), 0, '재생을 누르기 전에는 재생기가 없음');
          const play = panel.getByRole('button', { name: '영상 재생', exact: true });
          for (const control of [close, play, bookButton]) {
            const style = await control.evaluate(node => {
              const { color, backgroundColor, fontSize } = getComputedStyle(node);
              const luminance = css => css.match(/\d+/g).slice(0, 3).map(Number)
                .map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
                .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
              const light = [luminance(color), luminance(backgroundColor)].sort((a, b) => b - a);
              return { contrast: (light[0] + .05) / (light[1] + .05), fontSize: parseFloat(fontSize) };
            });
            assert.ok(style.contrast >= 4.5 && style.fontSize >= 12, JSON.stringify(style));
          }
          await play.click();
          const player = panel.locator('iframe');
          await player.waitFor();
          if (width === 390 && path === 'own') {
            const mobileAdd = page.locator('#mobile-add');
            if (await mobileAdd.isVisible()) {
              const playerBox = await player.boundingBox();
              const addBox = await mobileAdd.boundingBox();
              assert.ok(playerBox.x + playerBox.width <= addBox.x, '재생기가 아래 순간 추가 단추에 가리지 않는다');
            }
          }
          const embed = new URL(await player.getAttribute('src'));
          assert.equal(embed.hostname, 'www.youtube-nocookie.com');
          assert.equal(embed.searchParams.get('start'), '12');
          assert.equal(embed.searchParams.get('end'), '24');

          const panelElement = await panel.elementHandle();
          const historyLength = await frame.evaluate(() => history.length);
          await second.click();
          assert.equal(await frame.evaluate(() => history.length), historyLength, '순간 교체는 같은 열린 판의 기록을 갱신');
          assert.equal(await panel.evaluate((current, original) => current === original, panelElement), true);
          assert.deepEqual(await panel.boundingBox(), panelBox, '다른 순간을 열어도 판 위치는 그대로');
          assert.equal(await panel.locator('#treeDetailTitle').textContent(), '순간 2');
          assert.equal(await panel.locator('iframe').count(), 0, '다른 순간을 고르면 앞 영상이 멈춤');
          assert.equal(await panel.getByRole('button', { name: '영상 재생' }).count(), 0);
          assert.equal(await panel.getByRole('link', { name: '원본 링크 열기' }).getAttribute('href'), panelLink);
          assert.equal(await first.getAttribute('aria-pressed'), 'false');
          assert.equal(await second.getAttribute('aria-pressed'), 'true');
          await close.click();
          await frame.waitForFunction(() => document.getElementById('treeDetail').hidden && document.activeElement?.dataset.id === 'm2');
          assert.equal(await panel.isVisible(), false);
          assert.deepEqual(await stage.boundingBox(), closedBox, '닫으면 트리가 전체 폭으로 돌아옴');
          assert.equal(await second.evaluate(node => node === document.activeElement), true, '닫은 뒤 마지막으로 고른 칸에 초점');

          await first.press('Enter');
          await panel.waitFor({ state: 'visible' });
          await frame.waitForFunction(() => document.activeElement?.id === 'treeDetailClose');
          await page.keyboard.press('Escape');
          await frame.waitForFunction(() => document.getElementById('treeDetail').hidden && document.activeElement?.dataset.id === 'm1');
          assert.equal(await panel.isVisible(), false);
          assert.equal(await first.evaluate(node => node === document.activeElement), true, 'Esc로 닫은 뒤 첫 칸에 초점');
          await second.click();
          await bookButton.click();
          await page.waitForFunction(() => location.hash.includes('/book') && window.LT41?.momentId === 'm2');
        } finally {
          await context.close();
        }
      });
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#2648 날짜 표기를 두 번 받아도 카드를 다시 그리지 않고, 값이 바뀌면 새 표기로 그리고 초점을 돌려준다', {
  skip: REQUIRE ? false : skip || 'LT_TREE_777_REQUIRE=1 일 때 실행', timeout: 120_000
}, async () => {
  if (skip) assert.fail(skip);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const sendDateStyle = (page, value) => page.evaluate(v => {
      document.querySelector('#view').contentWindow.postMessage({ type: 'lt41-date-style', value: v }, location.origin);
    }, value);
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const label = width + '×' + height;
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        const { page, frame } = await openTreePanelFixture(context, base, 'own', 'night');
        // 셸이 뜰 때 보내는 두 번째 알림(1.6초 뒤)이 먼저 지나간 뒤에 잰다.
        await frame.waitForTimeout(2000);
        const card = frame.locator('#cards [data-id="m2"]');
        await card.focus();
        assert.equal(await frame.evaluate(() => document.activeElement?.dataset?.id), 'm2', label + ' — 시험 시작: 둘째 카드 초점');
        assert.ok((await card.textContent()).includes('2026. 01. 02'), label + ' — 처음 표기는 점 표기');
        await frame.evaluate(() => { window.__lt2648Card = document.querySelector('#cards [data-id="m2"]'); });
        await sendDateStyle(page, 'dot');
        await sendDateStyle(page, 'dot');
        await frame.waitForTimeout(200);
        assert.equal(await frame.evaluate(() => document.querySelector('#cards [data-id="m2"]') === window.__lt2648Card), true, label + ' — 같은 표기를 두 번 받아도 카드 DOM이 바뀌지 않음');
        assert.equal(await frame.evaluate(() => document.activeElement === window.__lt2648Card), true, label + ' — 같은 표기 뒤에도 카드 초점 유지');
        await sendDateStyle(page, 'dash');
        await frame.waitForTimeout(200);
        assert.ok((await card.textContent()).includes('2026-01-02'), label + ' — 값이 바뀌면 날짜가 새 표기로 바뀜');
        assert.equal(await frame.evaluate(() => document.activeElement?.dataset?.id === 'm2' && document.activeElement?.classList.contains('ts-card')), true, label + ' — 다시 그린 뒤 초점이 카드에 돌아옴');
        await frame.evaluate(() => { window.__lt2648Card = document.querySelector('#cards [data-id="m2"]'); });
        await sendDateStyle(page, 'dash');
        await frame.waitForTimeout(200);
        assert.equal(await frame.evaluate(() => document.querySelector('#cards [data-id="m2"]') === window.__lt2648Card), true, label + ' — 바뀐 표기를 또 받아도 카드 DOM이 바뀌지 않음');
        assert.equal(await frame.evaluate(() => document.activeElement === window.__lt2648Card), true, label + ' — 바뀐 표기 뒤에도 카드 초점 유지');
      } finally { await context.close(); }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1763 짧은 순간 판은 머리를 고정한 채 마지막 기록까지 스크롤된다', {
  skip: REQUIRE ? false : skip || 'LT_TREE_777_REQUIRE=1 일 때 실행', timeout: 120_000
}, async t => {
  if (skip) assert.fail(skip);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const note = '기억하고 싶은 장면\n처음 들은 목소리\n함께 따라 부른 후렴\n마지막 인사까지';
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[844, 390], [740, 360]]) {
      for (const path of ['own', 'visit']) for (const theme of ['night', 'garden']) await t.test(`${path} ${width}×${height} ${theme}`, async () => {
        const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
        try {
          const { page, frame } = await openTreePanelFixture(context, base, path, theme, note);
          await frame.locator('#cards [data-id="m1"]').click();
          const body = frame.locator('#treeDetailScroll');
          const header = frame.locator('.ts-detail-header');
          const close = frame.getByRole('button', { name: '순간 닫기' });
          const record = frame.locator('#treeDetailNote');
          const before = await body.boundingBox();
          const headerBox = await header.boundingBox();
          const closeBox = await close.boundingBox();
          const recordBox = await record.boundingBox();
          assert.ok(recordBox.y + recordBox.height > before.y + before.height,
            '시험 자료의 끝부분은 처음에 스크롤 아래에 있다');

          await page.mouse.move(before.x + before.width - 28, before.y + 30);
          await page.mouse.wheel(0, 600);
          await frame.waitForFunction(() => {
            const body = document.getElementById('treeDetailScroll');
            return body.scrollTop > 0 && body.scrollHeight - body.clientHeight - body.scrollTop <= 1;
          });
          assert.deepEqual(await header.boundingBox(), headerBox, '휠로 내려도 머리가 움직이지 않는다');
          assert.deepEqual(await close.boundingBox(), closeBox, '닫기 단추가 머리에 계속 보인다');

          await close.focus();
          await page.keyboard.press('Tab');
          assert.equal(await body.evaluate(node => node === document.activeElement), true, '닫기 다음에 본문 스크롤에 초점을 둘 수 있다');
          await page.keyboard.press('Home');
          await frame.waitForFunction(() => document.getElementById('treeDetailScroll').scrollTop === 0);
          await page.keyboard.press('End');
          await frame.waitForFunction(() => {
            const body = document.getElementById('treeDetailScroll');
            const record = document.getElementById('treeDetailNote');
            const box = body.getBoundingClientRect();
            const last = record.getBoundingClientRect();
            return body.scrollTop > 0 && last.top >= box.top - 1 && last.bottom <= box.bottom + 1;
          });
          assert.match(await record.textContent(), /2026.*설렘[\s\S]*마지막 인사까지/);
          assert.deepEqual(await header.boundingBox(), headerBox, '키보드로 끝까지 내려도 머리가 움직이지 않는다');
          const add = page.locator('#mobile-add');
          if (await add.isVisible()) {
            const end = await record.boundingBox();
            const fab = await add.boundingBox();
            assert.ok(end.x + end.width <= fab.x || end.y + end.height <= fab.y || end.y >= fab.y + fab.height,
              '끝까지 내려도 순간 추가 단추에 기록이 가려지지 않는다');
          }
          await page.keyboard.press('Escape');
          assert.equal(await close.isVisible(), false, '본문에 초점이 있어도 이스케이프로 닫힌다');
        } finally {
          await context.close();
        }
      });
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1805 트리 카드와 순간 판은 첫 썸네일이 404면 다음 후보를 쓰고 모두 404면 영상 아이콘을 그린다', {
  skip: REQUIRE ? false : skip || 'LT_TREE_777_REQUIRE=1 일 때 실행', timeout: 60_000
}, async () => {
  if (skip) assert.fail(skip);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const thumbnails of ['first-missing', 'all-missing']) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      try {
        const requests = new Set();
        context.on('request', request => {
          const url = new URL(request.url());
          if (url.hostname.endsWith('.ytimg.com')) requests.add(url.pathname);
        });
        const { frame } = await openTreePanelFixture(context, base, 'own', 'night', null, thumbnails);
        const card = frame.locator('#cards [data-id="m1"]');
        await card.click();
        for (const host of [card.locator('.ts-thumb'), frame.locator('#treeDetailMedia .ts-poster')]) {
          if (thumbnails === 'first-missing') {
            await host.locator('img[src$="/mqdefault.jpg"].lt-video-thumb-image').waitFor({ state: 'visible', timeout: 5000 });
            assert.ok(await host.locator('.lt-video-thumb-backdrop').isVisible());
          } else {
            const fallback = host.getByRole('img', { name: '썸네일을 불러오지 못했어요' });
            await fallback.waitFor({ state: 'visible', timeout: 5000 });
            assert.equal(await fallback.textContent(), '▶');
            const backdrop = await fallback.evaluate(el => {
              const css = getComputedStyle(el, '::before');
              return { filter: css.filter, background: css.backgroundImage };
            });
            assert.match(backdrop.filter, /blur\(/);
            assert.notEqual(backdrop.background, 'none');
            assert.equal(await host.locator('img:visible').count(), 0);
          }
        }
        assert.ok([...requests].some(path => path.endsWith('/hqdefault.jpg')));
        assert.ok([...requests].some(path => path.endsWith('/mqdefault.jpg')));
      } finally { await context.close(); }
    }
  } finally {
    await browser?.close();
    await new Promise(ok => server.close(ok));
  }
});

/* ── #1871 보이는 범위만 그리기 도우미(tree-window.mjs) ─────────────────────────────
   tree.js 연결은 아직 하지 않았다. 순수 계산이라 화면 없이 숫자로 시험한다. */

test('#1871 창 계산: 화면 사각형은 세계↔화면 변환과 맞고, 여분 창과 다시 맞출 때를 가린다', () => {
  for (const [tx, ty, scale, w, h] of [[720, 800, 1, 1440, 900], [-300, 40, 0.5, 390, 844], [100, -2000, 2.5, 1440, 900], [0, 0, 0.04, 740, 360]]) {
    const view = viewRect({ tx, ty, scale }, w, h);
    // 화면 = 세계 × scale + (tx, ty): 화면 모서리 네 점이 사각형의 모서리다.
    assert.ok(Math.abs(view.x0 * scale + tx) < 1e-9 && Math.abs(view.y0 * scale + ty) < 1e-9);
    assert.ok(Math.abs(view.x1 * scale + tx - w) < 1e-9 && Math.abs(view.y1 * scale + ty - h) < 1e-9);
    const win = windowOf(view);
    assert.ok(win.x0 < view.x0 && win.y0 < view.y0 && win.x1 > view.x1 && win.y1 > view.y1, '사방으로 여분이 있다');
    assert.ok(Math.min(w, 600) <= (win.x1 - win.x0 - (view.x1 - view.x0)) * scale / 2 + 1e-6 || w >= 600, '작은 화면도 여분은 600px 이상이다');
  }
  const view = viewRect({ tx: 720, ty: 800, scale: 1 }, 1440, 900);
  assert.equal(stillInside(null, view), false, '처음에는 맞춰야 한다');
  assert.equal(stillInside(view, view), true);
  assert.equal(stillInside(view, viewRect({ tx: 720 - view.mx / 3, ty: 800, scale: 1 }, 1440, 900)), true, '여분의 절반보다 덜 움직였다');
  assert.equal(stillInside(view, viewRect({ tx: 720 - view.mx * 0.8, ty: 800, scale: 1 }, 1440, 900)), false, '여분의 절반보다 더 움직였다');
  assert.equal(stillInside(view, viewRect({ tx: 720, ty: 800, scale: 0.5 }, 1440, 900)), false, '보이는 크기가 크게 바뀌었다');
  assert.equal(stillInside(view, viewRect({ tx: 720, ty: 800, scale: 0.9 }, 1440, 900)), true, '조금 바뀐 것은 그대로 둔다');
});

test('#1871 가지 상자: 모든 배치(10·40·120개 × 크기 × 시안 × 접힘·펼침)에서 가지 중심선과 끝점을 덮는다', () => {
  let edges = 0;
  everyLayout((layout, { label, style }) => {
    for (const e of layout.edges) {
      const box = edgeBox(e);
      const padded = { x0: box.x - EDGE_PAD, x1: box.x + box.w + EDGE_PAD, y0: box.y - 1e-6, y1: box.y + box.h + 1e-6 };
      const points = [[e.x0, e.y0 - (e.stem || 0)], [e.x0, e.y0], [e.x1, e.y1], [e.x1, e.y1 + (e.rise || 0)], ...branchPoints(e, style.curve, 14)];
      for (const [px, py] of points) {
        assert.ok(px >= padded.x0 && px <= padded.x1 && py >= padded.y0 && py <= padded.y1, `${label}: 가지 ${e.from}→${e.to} 점 (${px.toFixed(1)}, ${py.toFixed(1)})가 상자 밖`);
      }
      edges++;
    }
  });
  assert.ok(edges > 500);
});

test('#1871 보이는 범위: 한 줄 2,000개 트리는 화면을 훑는 어느 자리에서도 카드가 150개 안쪽이고, 훑으면 모든 카드를 한 번은 만난다', () => {
  const chain = [{ id: 0, parentId: null }];
  for (let i = 1; i < 2000; i++) chain.push({ id: i, parentId: i - 1 });
  const layout = layoutTree(buildHierarchy(chain), { sizeOf: SIZES.wide });
  assert.equal(layout.cards.length, 2000);
  const { minY, maxY } = layout.bounds;
  const seen = new Set();
  let most = 0;
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    seen.clear();
    // 화면 한 장씩 위로 훑는다(세계 y를 화면 높이만큼씩 옮긴다). 배율 1.
    for (let top = minY - h; top < maxY + h; top += h) {
      const win = windowOf(viewRect({ tx: w / 2, ty: -top, scale: 1 }, w, h));
      const inside = layout.cards.filter(card => hits(card, win));
      most = Math.max(most, inside.length);
      for (const card of inside) seen.add(card.id);
    }
    assert.equal(seen.size, 2000, `${w}×${h}: 훑으면 카드를 하나도 놓치지 않는다`);
  }
  assert.ok(most <= 150, `한 번에 그리는 카드 최대 ${most}개`);
  // 같은 자리에서 가지도 같은 범위로 걸러진다.
  const win = windowOf(viewRect({ tx: 720, ty: -layout.bounds.maxY + 450, scale: 1 }, 1440, 900));
  const edgesInside = layout.edges.filter(e => hits(edgeBox(e), win));
  assert.ok(edgesInside.length > 0 && edgesInside.length < layout.edges.length / 5);
});

/** 가짜 DOM 마디: syncOrdered가 쓰는 insertBefore·remove·nextSibling·firstChild만 흉내 낸다. */
function fakeContainer() {
  const container = { first: null, last: null };
  const attach = (node, ref) => {
    if (node.parent) detach(node);
    node.parent = container;
    node.prev = ref ? ref.prev : container.last;
    node.next = ref || null;
    if (node.prev) node.prev.next = node; else container.first = node;
    if (node.next) node.next.prev = node; else container.last = node;
  };
  const detach = (node) => {
    if (node.prev) node.prev.next = node.next; else container.first = node.next;
    if (node.next) node.next.prev = node.prev; else container.last = node.prev;
    node.parent = node.prev = node.next = null;
  };
  Object.defineProperty(container, 'firstChild', { get: () => container.first });
  container.insertBefore = (node, ref) => attach(node, ref);
  container.ids = () => { const ids = []; for (let n = container.first; n; n = n.next) ids.push(n.id); return ids; };
  container.make = (id) => { const node = { id, parent: null, prev: null, next: null }; Object.defineProperty(node, 'nextSibling', { get: () => node.next }); node.remove = () => detach(node); return node; };
  return container;
}

test('#1871 순서 유지 동기화: 창이 옮겨 가도 노드는 늘 전체 순서이고, 있던 노드는 다시 만들지 않으며 벗어난 노드는 떼어 낸다', () => {
  const container = fakeContainer();
  const store = new Map();
  let created = 0;
  const create = (id) => { created++; return [container.make(id)]; };
  const all = Array.from({ length: 60 }, (_, i) => i);
  const sync = (from, to, extra = []) => syncOrdered(container, all.filter(id => (id >= from && id < to) || extra.includes(id)), id => id, store, create);
  sync(0, 20);
  assert.deepEqual(container.ids(), all.slice(0, 20));
  const firstNode = store.get(5)[0];
  created = 0;
  sync(10, 30);
  assert.deepEqual(container.ids(), all.slice(10, 30), '창이 옮겨도 전체 순서의 부분 목록이다');
  assert.equal(created, 10, '새로 들어온 것만 만든다');
  assert.equal(firstNode.parent, null, '벗어난 노드는 떼어 냈다');
  const keep = store.get(15)[0];
  created = 0;
  sync(12, 28, [3, 59]);
  assert.deepEqual(container.ids(), [3, ...all.slice(12, 28), 59], '맨 앞·맨 뒤에 끼워도 순서가 맞다');
  assert.equal(store.get(15)[0], keep, '있던 노드는 그대로다');
  assert.equal(created, 2);
  sync(0, 0);
  assert.deepEqual(container.ids(), []);
  assert.equal(store.size, 0);
});

test('#1871 화면: 순간 300개 트리는 보이는 카드만 그리고 끝까지 스크롤·Tab·고르기·끌기가 그대로 된다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch();
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await browser.close(); server.close(); });
  const { context, page, frame } = await openShellTree(browser, base, 1440, 'night', 300);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(String(error?.message || error)));
  try {
    const audit = () => frame.evaluate(() => {
      const S = window.__LT_TREE_VIEW__.state, stage = document.getElementById('stage');
      const W = stage.clientWidth, H = stage.clientHeight;
      const drawn = new Set([...document.querySelectorAll('#cards [data-id]')].map(n => n.dataset.id));
      let visible = 0, missing = 0;
      for (const c of S.layout.cards) {
        const left = c.x * S.scale + S.tx, top = c.y * S.scale + S.ty;
        if (left + c.w * S.scale < 0 || left > W || top + c.h * S.scale < 0 || top > H) continue;
        visible++;
        if (!drawn.has(c.id)) missing++;
      }
      return { total: S.layout.cards.length, drawn: drawn.size, windowed: S.windowed, visible, missing };
    });
    const settle = () => frame.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const press = (key, times) => frame.evaluate(([key, times]) => {
      const stage = document.getElementById('stage');
      for (let i = 0; i < times; i++) stage.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true, cancelable: true }));
    }, [key, times]);

    // #1903: 순간이 많은 트리는 최근 순간 쪽(한 줄 트리의 맨 위)에서 열린다. 이 시험은 뿌리에서 맨 위까지 오르내리므로 뿌리로 옮긴 뒤 시작한다.
    await frame.locator('#goRoot').click();
    await settle();
    const first = await audit();
    assert.equal(first.windowed, true, '순간이 150개를 넘는 트리는 창 방식이다');
    assert.ok(first.drawn < first.total / 2, `처음 그린 카드 ${first.drawn}개 / 전체 ${first.total}개`);
    assert.equal(first.missing, 0, '처음 화면에 보이는 카드는 모두 그려져 있다');

    let deepestSeen = 0, reached = false, climbed = 0;
    for (let step = 0; step < 400 && !reached; step++) {
      await press('ArrowUp', 2);
      climbed += 2;
      await settle();
      const now = await audit();
      assert.equal(now.missing, 0, `위로 ${step + 1}번째 화면: 보이는 카드 누락 0`);
      assert.ok(now.drawn < 100, `위로 ${step + 1}번째 화면: 그린 카드 ${now.drawn}개`);
      deepestSeen = Math.max(deepestSeen, now.drawn);
      reached = await frame.evaluate(() => {
        const S = window.__LT_TREE_VIEW__.state, stage = document.getElementById('stage');
        const deepest = S.layout.cards.reduce((a, b) => (b.depth > a.depth ? b : a));
        const left = deepest.x * S.scale + S.tx, top = deepest.y * S.scale + S.ty;
        const onScreen = left + deepest.w * S.scale > 0 && left < stage.clientWidth && top + deepest.h * S.scale > 0 && top < stage.clientHeight;
        return onScreen && !!document.querySelector(`#cards [data-id="${CSS.escape(deepest.id)}"]`);
      });
    }
    assert.ok(reached, '아래로 내려가면 맨 아래 순간 카드가 보이고 그려진다 ' + JSON.stringify(await frame.evaluate(() => {
      const S = window.__LT_TREE_VIEW__.state;
      const d = S.layout.cards.reduce((a, b) => (b.depth > a.depth ? b : a));
      return { depth: d.depth, x: d.x, y: d.y, w: d.w, h: d.h, tx: S.tx, ty: S.ty, scale: S.scale, bounds: S.layout.bounds, mode: S.mode, W: document.getElementById('stage').clientWidth, H: document.getElementById('stage').clientHeight, cards: S.layout.cards.length };
    })) + ' climbed=' + climbed);

    await press('ArrowDown', climbed);
    await settle();
    const top = await audit();
    assert.equal(top.missing, 0, '뿌리 쪽으로 다시 내려와도 보이는 카드 누락 0');
    assert.equal(await frame.evaluate(() => !!document.querySelector('#cards [data-id="' + window.__LT_TREE_VIEW__.state.layout.cards[0].id + '"]')), true, '뿌리 카드는 다시 그려진다');

    const hop = await frame.evaluate(() => {
      const S = window.__LT_TREE_VIEW__.state;
      for (const n of document.querySelectorAll('#cards [data-id]')) {
        const i = S.layout.cards.findIndex(c => c.id === n.dataset.id);
        const next = S.layout.cards[i + 1];
        if (next && !document.querySelector(`#cards [data-id="${CSS.escape(next.id)}"]`)) {
          n.focus({ preventScroll: true });
          return next.id;
        }
      }
      return '';
    });
    assert.ok(hop, '다음 카드가 그려지지 않은 자리가 있다');
    await page.keyboard.press('Tab');
    await settle();
    assert.equal(await frame.evaluate(() => document.activeElement?.dataset?.id || ''), hop, 'Tab은 창 밖의 다음 카드로 간다');
    assert.equal((await audit()).missing, 0, 'Tab으로 간 카드는 그려지고 보이는 자리로 옮겨진다');

    const picked = await frame.evaluate(() => {
      const stage = document.getElementById('stage').getBoundingClientRect();
      const card = [...document.querySelectorAll('#cards [data-kind="moment"]:not(.is-root)')].find(n => {
        const r = n.getBoundingClientRect();
        return r.left > stage.left + 20 && r.right < stage.right - 20 && r.top > stage.top + 20 && r.bottom < stage.bottom - 20;
      });
      return card?.dataset.id || '';
    });
    assert.ok(picked, '화면 안에 고를 순간이 있다');
    await frame.evaluate(id => document.querySelector(`#cards [data-id="${CSS.escape(id)}"]`).click(), picked);
    await frame.waitForSelector('#treeDetail:not([hidden])', { timeout: 5000 });
    assert.equal(await frame.evaluate(id => document.querySelector(`#cards [data-id="${CSS.escape(id)}"]`)?.getAttribute('aria-pressed'), picked), 'true', '고른 카드는 눌린 상태다');
    await press('ArrowDown', 100);
    await settle();
    assert.ok(await frame.evaluate(id => !!document.querySelector(`#cards [data-id="${CSS.escape(id)}"]`), picked), '고른 카드는 화면을 옮겨도 남는다');
    await frame.click('#treeDetailClose');
    await settle();
    assert.equal(await frame.evaluate(() => document.activeElement?.dataset?.id || ''), picked, '상세를 닫으면 고른 카드로 돌아가 초점을 받는다');
    assert.equal((await audit()).missing, 0, '고른 카드로 돌아간 뒤 보이는 카드 누락 0');

    const box = await (await page.$('#view')).boundingBox();
    const stage = await frame.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const x0 = box.x + stage.x + stage.w * 0.5, y0 = box.y + stage.y + stage.h * 0.5;
    const before = await frame.evaluate(() => window.__LT_TREE_VIEW__.state.ty);
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(x0, y0 - i * 20);
    await page.mouse.up();
    await settle();
    assert.ok(Math.abs((await frame.evaluate(() => window.__LT_TREE_VIEW__.state.ty)) - before) > 100, '끌면 화면이 옮겨 간다');
    assert.equal((await audit()).missing, 0, '끌기 뒤 보이는 카드 누락 0');
    assert.ok(deepestSeen < 100, `끌기·스크롤 내내 그린 카드 최대 ${deepestSeen}개`);
    assert.deepEqual(pageErrors, [], '쪽 오류가 없다');
  } finally {
    await context.close();
  }
});
