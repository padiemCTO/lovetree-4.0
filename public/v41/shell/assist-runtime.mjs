// #2501: AI 도우미 연결 — 머리줄 ✦ 단추·트리 메뉴 입구·작은 대화창 단추를 도우미 판(assist/)에 잇는다.
// 도우미 모듈은 처음 쓸 때만 불러온다(셸 첫 그림에 보태지 않는다). 저장은 기존 길(shellTags.saveMoments, member.apply)만 쓴다.
import { t } from '../i18n/index.mjs';
import { displayTreeTitle } from '../tree-name.mjs';
import { latestMomentId } from '../domain.mjs';

export function createAssistRuntime(ctx) {
  let loading = null;
  let subject = '';
  // #2502: 말로 찾기 스위치 상태 — 상태 읽기(/api/ai-assist/status)에서 확인한다. 꺼져 있으면 입구가 숨는다.
  let findEnabled = false;
  // #2521 2단계 A: 분류 점검 스위치 상태도 같은 읽기에 실린다. 꺼져 있으면 입구가 숨는다.
  let reviewEnabled = false;
  let screenContextEnabled = false;
  let findStatusSubject = null;
let statusPromise = null;
  // 마지막 입력 방식 — 처음 여는 판의 제목 테두리를 가를 기준(도우미 모듈은 늦게 불러와 이쪽에서 미리 잰다).
  let inputModality = 'pointer';

  function context() {
    const lt = window.LT41;
    const snapshot = ctx.member?.snapshot?.() || {};
    const trees = Array.isArray(ctx.model?.trees) ? ctx.model.trees : [];
    const tree = lt?.tree?.id ? trees.find((item) => item.id === lt.tree.id) : null;
    const owned = ctx.source === 'server' && !!snapshot.owned;
    return {
      // #2614: 방문(둘러보기) 화면에서는 내 작업공간 스냅샷이 남의 트리를 가리켜 owned가 아니지만,
      // 로그인한 방문자라면 visitorAccount가 계정 확인을 마친 방문자이다(navigation-runtime의 getViewer와 같은 기준).
      // 이게 없으면 로그인 상태에서도 판 대신 로그인 안내가 떴다. 손님은 여전히 빈 값이라 안내가 그대로다.
      // #2640: /api/account 응답에는 subject가 없어 visitorAccount.subject는 비지만, 계정 확인이 끝난
      // 방문자 객체 자체가 로그인 회원 증거다 — subject 문자열을 게이트로 쓰지 않고 객체 존재로 판단한다.
      subject: snapshot.owned ? snapshot.subject || '' : (ctx.visitorAccount ? (ctx.visitorAccount.subject || 'visitor') : ''),
      current: ctx.current,
      source: ctx.source,
      owned,
      writable: owned && !!snapshot.writable,
      findEnabled,
      reviewEnabled,
      screenContextEnabled,
      hasMoments: owned ? trees.some(t => t.moments?.length || t.momentCount > 0) : undefined,
      shareId: ctx.activeShareId || lt?.shareId || '',
      accountId: ctx.visitorAccount?.handle || snapshot.subject || '',
      treeId: tree?.id || '',
      treeTitle: tree ? displayTreeTitle(tree.title || tree.subject || '') : '',
      // #2688: ask next_action의 scope 'collected'는 모아둔 순간 트리를 가리킨다.
      inboxTreeId: trees.find((item) => item.inbox === true)?.id || '',
      treeOf: (id) => trees.find((item) => item.id === id) || null,
      momentOf: (treeId, momentId) => trees.find((item) => item.id === treeId)?.moments?.find((moment) => moment.id === momentId) || null,
      saveTags: ({ treeId, moments }) => ctx.shellTags.saveMoments({ treeId, moments }),
      // #2521 2단계 A: 가지 옮기기 — 보드 저장이 이미 받는 parentId 병합(boardSync)으로 부모만 바꾼다.
      moveMoments: ({ treeId, moments }) => {
        if (!snapshot.owned || !snapshot.writable) return { ok: false, error: 'readonly' };
        try {
          ctx.member.apply('boardSync', { moments: moments.map((moment) => ({ id: moment.id, parentId: moment.parentId })) }, { treeId });
          return { ok: true };
        } catch (error) { return { ok: false, error: error?.message || 'failed' }; }
      },
      // #2521 점검 카드 단추 길: 기존 셸 길만 쓴다(순간 열기·옮기기 고르기·정리 판).
      openMoment: ({ momentId }) => { try { ctx.choose?.(tree?.id || '', momentId); } catch {} },
      openMove: ({ momentId }) => { try { ctx.shellCleanup?.openMove?.({ momentId }); } catch {} },
      openCleanup: ({ momentId }) => { try { ctx.shellCleanup?.open?.({ momentId }); } catch {} },
      saveBlurbs({ treeId, input }) {
        try { ctx.member.apply('editTreeBlurbs', input, { treeId }); window.dispatchEvent(new CustomEvent('lt41-blurbs-saved', { detail: { treeId } })); return { ok: true }; }
        catch (error) { return { ok: false, error: error?.message || 'failed' }; }
      },
      // #2521 2단계 B: 고른 영상을 기존 담기 길(member.apply 'add')로 차례로 잇는다 — 북마크 가져오기와 같은 체이닝이다.
      // 하나가 실패해도 나머지는 담고, 실제로 담은 수만 센다. 화면 다시 그리기는 다 담은 뒤 한 번으로 맡긴다.
      addVideos({ treeId, items }) {
        if (!snapshot.owned || !snapshot.writable) return { ok: false, error: 'readonly' };
        const target = trees.find((item) => item.id === treeId);
        if (!target || !Array.isArray(items) || !items.length) return { ok: false, error: 'failed' };
        let parentId = latestMomentId(target) || '';
        let count = 0;
        for (const item of items) {
          const input = { url: item.url, title: item.title || '' };
          const mediaMetadata = {};
          if (item.title) mediaMetadata.title = item.title;
          if (item.channel) mediaMetadata.channel = item.channel;
          if (Object.keys(mediaMetadata).length) input.mediaMetadata = mediaMetadata;
          if (Number.isSafeInteger(item.startSeconds)) input.startSeconds = item.startSeconds;
          try {
            const result = ctx.member.apply('add', input, { treeId, momentId: parentId }, { moment: true, story: true });
            parentId = result.momentId;
            count += 1;
          } catch { /* 하나가 막혀도 나머지는 이어서 담는다 */ }
        }
        return count ? { ok: true, count } : { ok: false, error: 'failed' };
      }
    };
  }

  async function load() {
    loading ??= import('../assist/assist-boot.mjs').then((boot) => {
      subject = context().subject;
      return boot.createAssist({
        getContext: context, t, toggleButton: ctx.$('assist-toggle'), subject,
        storage: (() => { try { return globalThis.sessionStorage; } catch { return null; } })()
      });
    });
    const loaded = await loading;
    const next = context().subject;
    if (next !== subject) {
      loaded.engine.cancel();
      loaded.engine.resetConversation();
      loaded.ui.resetComposer();
      loaded.store.bindSubject(next);
      subject = next;
    }
    if (findStatusSubject !== next) {
      findStatusSubject = next;
      findEnabled = false;
      reviewEnabled = false;
      screenContextEnabled = false;
      // #2718: 판은 상태 응답보다 먼저 열어야 한다 — 상태 조회는 바로 시작하되
      // 빠르게 오면 기다려서 그리고, 늦으면(응답을 붙잡은 경우) 판을 먼저 연다. 도착하면 다시 그린다.
      statusPromise = (async () => {
        try {
          const { fetchAiAssistStatus } = await import('../ai-assist.mjs');
          const state = await fetchAiAssistStatus();
          if (findStatusSubject === next) {
            findEnabled = state.findEnabled === true;
            reviewEnabled = state.reviewEnabled === true;
            screenContextEnabled = state.screenContextEnabled === true;
            loaded.ui.render();
          }
        } catch { /* 상태 실패는 꺼짐으로 닫는다 */ }
      })();
      await Promise.race([statusPromise, new Promise(resolve => setTimeout(resolve, 250))]);
    }
    return loaded;
  }

  /** initialContent: { type, id, title, text }. 판만 열고, 이 내용은 질문을 보낼 때 붙인다. */
  async function openPanel({ from = null, focusFeature = '', initialContent, card } = {}) {
    if (!context().subject) { ctx.loginPrompt?.requireLogin({ force: true }); return; }
    const { ui } = await load();
    ui.openPanel({ from, initialContent, card, keyboardFocus: inputModality === 'keyboard' });
    if (card) return ui;
    if (focusFeature) ui.elements().panel?.querySelector('button[data-feature="' + focusFeature + '"]:not(:disabled)')?.focus({ preventScroll: true });
  }

  // 도우미 판 바깥 틀만 맡는다: 붙인 쪽·폭·떠 있기·마지막 모양 기억. 대화 그리기(assist-ui)는 건드리지 않는다.
  // 폭 최소 300은 입력칸 줄(추천 단추 44 + 입력 + 보내기 44 + 여백)이 들어가고 메시지 줄바꿈 여유가 남는 값,
  // 최대 560은 1440 폭에서 본문이 880 남게 하는 값이다. 좁은 화면 경계 1100은 assist.css와 같은 값이다.
  const LAYOUT_MIN_W = 300, LAYOUT_MAX_W = 560, LAYOUT_DEFAULT_W = 400;
  const FLOAT_MIN_W = 280, FLOAT_MIN_H = 240;
  const LAYOUT_KEY = 'lt41.assistLayout';
  const narrowMq = globalThis.matchMedia?.('(max-width: 1099px)');
  const layoutStorage = () => { try { return globalThis.localStorage; } catch { return null; } };
  const clampDockWidth = (w) => Math.round(Math.max(LAYOUT_MIN_W, Math.min(LAYOUT_MAX_W, (globalThis.innerWidth || 1440) - 320, w)));
  function loadLayout() {
    const d = { mode: 'dock', side: 'right', width: LAYOUT_DEFAULT_W, float: null };
    try {
      const raw = layoutStorage()?.getItem(LAYOUT_KEY);
      if (!raw) return d;
      const p = JSON.parse(raw);
      if (p?.mode === 'dock' || p?.mode === 'float') d.mode = p.mode;
      if (p?.side === 'left' || p?.side === 'right') d.side = p.side;
      if (Number.isFinite(p?.width)) d.width = clampDockWidth(p.width);
      if (p?.float && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(p.float[k]))) d.float = { x: p.float.x, y: p.float.y, w: p.float.w, h: p.float.h };
    } catch { /* 저장 읽기 실패는 기본값으로 동작한다 */ }
    return d;
  }
  const layout = loadLayout();
  const saveLayout = () => { try { layoutStorage()?.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch { /* 저장 실패해도 기본값으로 동작한다 */ } };
  const isNarrow = () => !!narrowMq?.matches;
  let layoutPanel = null, layoutBar = null, layoutSideBtn = null, layoutFloatBtn = null, layoutResize = null, layoutCorner = null;

  function clampFloat(f) {
    const vw = globalThis.innerWidth || 1440, vh = globalThis.innerHeight || 900;
    f.w = Math.round(Math.max(FLOAT_MIN_W, Math.min(f.w, Math.max(FLOAT_MIN_W, vw - 16))));
    f.h = Math.round(Math.max(FLOAT_MIN_H, Math.min(f.h, Math.max(FLOAT_MIN_H, vh - 48))));
    f.x = Math.round(Math.max(0, Math.min(f.x, Math.max(0, vw - f.w))));
    f.y = Math.round(Math.max(0, Math.min(f.y, Math.max(0, vh - f.h))));
    return f;
  }
  function defaultFloatRect(panel) {
    const vw = globalThis.innerWidth || 1440, vh = globalThis.innerHeight || 900;
    const rect = panel && !panel.hidden ? panel.getBoundingClientRect() : null;
    if (rect && rect.width > 0 && rect.height > 0) return clampFloat({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
    const w = clampDockWidth(layout.width);
    return clampFloat({ x: vw - w - 24, y: 80, w, h: Math.min(560, Math.max(FLOAT_MIN_H, vh - 160)) });
  }
  function applyLayout() { if (applyLayout.busy) return; applyLayout.busy = true; try { applyLayoutInner(); } finally { applyLayout.busy = false; } }
  function applyLayoutInner() {
    const panel = layoutPanel;
    if (!panel) return;
    const floating = layout.mode === 'float' && !isNarrow();
    document.documentElement.style.setProperty('--lt-assist-w', `${clampDockWidth(layout.width)}px`);
    if (document.body.dataset.ltAssistSide !== layout.side) document.body.dataset.ltAssistSide = layout.side;
    panel.dataset.side = layout.side;
    if (floating) {
      layout.float = clampFloat(layout.float || defaultFloatRect(panel));
      panel.dataset.float = '';
      document.body.classList.add('lt-assist-floating');
      panel.style.left = `${layout.float.x}px`;
      panel.style.top = `${layout.float.y}px`;
      panel.style.width = `${layout.float.w}px`;
      panel.style.height = `${layout.float.h}px`;
    } else {
      panel.removeAttribute('data-float');
      document.body.classList.remove('lt-assist-floating');
      panel.style.left = ''; panel.style.top = ''; panel.style.width = ''; panel.style.height = '';
    }
    layoutBar?.toggleAttribute('data-float', floating);
    if (layoutSideBtn) {
      layoutSideBtn.textContent = t(layout.side === 'left' ? 'assist.layout.toRight' : 'assist.layout.toLeft');
      layoutSideBtn.setAttribute('aria-pressed', String(layout.side === 'left'));
    }
    if (layoutFloatBtn) {
      layoutFloatBtn.textContent = t(floating ? 'assist.layout.dock' : 'assist.layout.float');
      layoutFloatBtn.setAttribute('aria-pressed', String(floating));
    }
    if (layoutResize) {
      const w = floating ? layout.float.w : clampDockWidth(layout.width);
      layoutResize.setAttribute('aria-valuenow', String(w));
      layoutResize.setAttribute('aria-valuemin', String(floating ? FLOAT_MIN_W : LAYOUT_MIN_W));
      layoutResize.setAttribute('aria-valuemax', String(floating ? Math.max(FLOAT_MIN_W, (globalThis.innerWidth || 1440) - 16) : LAYOUT_MAX_W));
    }
    if (layoutCorner) layoutCorner.hidden = !floating;
  }
  function dragWith(target, pointerId, onMove, onDone) {
    const move = (e) => { if (e.pointerId === pointerId) onMove(e); };
    const up = (e) => {
      if (e.pointerId !== pointerId) return;
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      onDone?.();
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  }
  function attachLayout(panel) {
    if (!panel || panel.dataset.ltDockbar) { if (panel) layoutPanel = panel; return; }
    layoutPanel = panel;
    panel.dataset.ltDockbar = '1';
    const bar = document.createElement('div');
    bar.className = 'lt-assist-dockbar';
    layoutSideBtn = document.createElement('button');
    layoutSideBtn.type = 'button';
    layoutFloatBtn = document.createElement('button');
    layoutFloatBtn.type = 'button';
    const grip = document.createElement('span');
    grip.className = 'lt-assist-dock-grip';
    bar.append(layoutSideBtn, layoutFloatBtn, grip);
    panel.prepend(bar);
    layoutBar = bar;
    layoutResize = document.createElement('div');
    layoutResize.className = 'lt-assist-resize';
    layoutResize.setAttribute('role', 'separator');
    layoutResize.setAttribute('aria-orientation', 'vertical');
    layoutResize.tabIndex = 0;
    layoutResize.setAttribute('aria-label', t('assist.layout.resize'));
    layoutCorner = document.createElement('div');
    layoutCorner.className = 'lt-assist-corner';
    panel.append(layoutResize, layoutCorner);

    layoutSideBtn.addEventListener('click', () => {
      layout.side = layout.side === 'left' ? 'right' : 'left';
      applyLayout(); saveLayout();
    });
    layoutFloatBtn.addEventListener('click', () => {
      if (layout.mode === 'float') { layout.mode = 'dock'; }
      else { layout.mode = 'float'; layout.float = clampFloat(layout.float || defaultFloatRect(panel)); }
      applyLayout(); saveLayout();
    });
    layoutResize.addEventListener('pointerdown', (e) => {
      if (isNarrow() || e.button !== 0) return;
      e.preventDefault();
      layoutResize.setPointerCapture?.(e.pointerId);
      const startX = e.clientX;
      if (layout.mode === 'float' && panel.dataset.float !== undefined) {
        const f0 = { ...layout.float }, right = f0.x + f0.w;
        dragWith(layoutResize, e.pointerId, (ev) => {
          layout.float.w = Math.round(Math.max(FLOAT_MIN_W, Math.min(f0.w - (ev.clientX - startX), Math.max(FLOAT_MIN_W, (globalThis.innerWidth || 1440) - 16))));
          layout.float.x = Math.round(right - layout.float.w);
          clampFloat(layout.float);
          applyLayout();
        }, saveLayout);
      } else {
        const startW = clampDockWidth(layout.width);
        dragWith(layoutResize, e.pointerId, (ev) => {
          const dx = ev.clientX - startX;
          layout.width = clampDockWidth(layout.side === 'left' ? startW + dx : startW - dx);
          applyLayout();
        }, saveLayout);
      }
    });
    layoutResize.addEventListener('keydown', (e) => {
      const keys = { ArrowLeft: -16, ArrowRight: 16, Home: -10000, End: 10000 };
      if (!(e.key in keys)) return;
      e.preventDefault();
      const step = keys[e.key];
      const effective = (layout.mode === 'float' || layout.side === 'right') ? -step : step;
      if (layout.mode === 'float' && panel.dataset.float !== undefined) {
        const f = clampFloat(layout.float || defaultFloatRect(panel));
        const right = f.x + f.w;
        f.w = Math.round(Math.max(FLOAT_MIN_W, Math.min(f.w + effective, Math.max(FLOAT_MIN_W, (globalThis.innerWidth || 1440) - 16))));
        f.x = Math.round(right - f.w);
        layout.float = clampFloat(f);
      } else {
        layout.width = clampDockWidth(layout.width + effective);
        if (e.key === 'Home') layout.width = clampDockWidth(LAYOUT_MIN_W);
        if (e.key === 'End') layout.width = clampDockWidth(LAYOUT_MAX_W);
      }
      applyLayout(); saveLayout();
    });
    layoutCorner.addEventListener('pointerdown', (e) => {
      if (isNarrow() || e.button !== 0 || layout.mode !== 'float' || panel.dataset.float === undefined) return;
      e.preventDefault();
      layoutCorner.setPointerCapture?.(e.pointerId);
      const f0 = { ...clampFloat(layout.float || defaultFloatRect(panel)) };
      const startX = e.clientX, startY = e.clientY;
      dragWith(layoutCorner, e.pointerId, (ev) => {
        layout.float = clampFloat({ ...f0, w: f0.w + (ev.clientX - startX), h: f0.h + (ev.clientY - startY) });
        applyLayout();
      }, saveLayout);
    });
    bar.addEventListener('pointerdown', (e) => {
      if (isNarrow() || e.button !== 0 || layout.mode !== 'float' || panel.dataset.float === undefined) return;
      if (e.target.closest?.('button')) return;
      e.preventDefault();
      bar.setPointerCapture?.(e.pointerId);
      const f0 = { ...layout.float };
      const startX = e.clientX, startY = e.clientY;
      dragWith(bar, e.pointerId, (ev) => {
        layout.float = clampFloat({ ...f0, x: f0.x + (ev.clientX - startX), y: f0.y + (ev.clientY - startY) });
        applyLayout();
      }, saveLayout);
    });
    applyLayout();
  }
  function watchLayout() {
    const stage = document.getElementById('stage');
    if (stage) new MutationObserver(() => {
      const p = stage.querySelector(':scope > .lt-assist-panel');
      if (p) attachLayout(p);
    }).observe(stage, { childList: true });
    // 본문 속성 관찰은 판 쪽(applyMode)과 서로 되먹여 무한 루프가 될 수 있어 두지 않는다. 열림/닫힘 뒤 적용은 판 생성 시점·리사이즈·중간화면 변화로 맡긴다.
    globalThis.addEventListener('resize', () => applyLayout());
    narrowMq?.addEventListener?.('change', () => applyLayout());
  }

  return {
    mount() {
      watchLayout();
      document.addEventListener('pointerdown', () => { inputModality = 'pointer'; }, true);
      document.addEventListener('keydown', (event) => { if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ') inputModality = 'keyboard'; }, true);
      ctx.openAssistPanel = openPanel;
      const toggle = ctx.$('assist-toggle');
      if (!toggle) return;
      toggle.setAttribute('aria-label', t('assist.open'));
      toggle.querySelector('.lt-assist-toggle-label').textContent = t('assist.title');
      toggle.addEventListener('click', async () => {
        if (!context().subject) { ctx.loginPrompt?.requireLogin({ force: true }); return; }
        const { ui } = await load();
        ui.togglePanel(toggle, inputModality === 'keyboard');
      });
      // 트리 메뉴 입구: 판을 열고 그 제안 단추에 초점을 둔다(요청은 사용자가 단추를 눌러야 시작한다).
      window.addEventListener('lt41-assist-open', (event) => {
        void openPanel({ from: event.detail?.from || toggle, focusFeature: event.detail?.feature || '', initialContent: event.detail?.initialContent });
      });
      // 어느 자리에든 data-assist-mini 단추를 두면 그 옆에 작은 대화창이 뜬다. data-assist-features="intro,tree_tidy"로 제안을 좁힌다.
      document.addEventListener('click', async (event) => {
        const anchor = event.target.closest?.('[data-assist-mini]');
        if (!anchor) return;
        event.preventDefault();
        const { ui } = await load();
        if (ui.isMiniOpen()) { ui.closeMini({ restoreFocus: false }); }
        ui.openMini({
          anchor,
          features: anchor.dataset.assistFeatures ? anchor.dataset.assistFeatures.split(',').map((item) => item.trim()).filter(Boolean) : null,
          // 모달 창 안의 단추라면 그 창이 판을 가리지 않게 먼저 닫는다.
          onExpand: (from) => { const dialog = from?.closest?.('dialog[open]'); if (dialog?.id) ctx.shellDialogs?.requestClose?.(dialog.id); }
        });
      });
    },
    openPanel,
    load
  };
}
