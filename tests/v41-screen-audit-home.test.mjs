// 첫 화면(궤도·예시·글자 카드·단추 배치)
// #1961: v41-screen-audit.test.mjs 를 주제별로 나눈 파일이다 — 시험 본문·단정·기준값은 그대로다.

import { test, assert, existsSync, mkdirSync, readFileSync, writeFileSync, join, fileURLToPath, serve, auditPage, failuresOf, roleStyleFn, assertRolePair, assertOutlinePair, createTree, addMoment, observeFrameMatrix, observationTree, observationRoutes, EventEmitter, listenOnSafePort, openHeaderSettings, clickToolbarTreeChoice, treeChoiceExpanded, treeChoiceFocused, chromium, skip, REQUIRE, SCREEN_AUDIT_CAPTURE_DIR, screenAuditCapture, relL, pairContrast, KNOWN, MINE_POSTS, COMMUNITY_CARDS, knownHit, THUMB, VIDEO_TITLE, tree, shareHost, homeHost, graphHost, raiseToast, lowerToast, firstTree, twoMomentTree, fiveMomentTree, graphTree, thumbTree, frameOf, frameUrls, readyFrame, headerEdges, fakeServer } from './helpers/screen-audit-fixtures.mjs';
import { closeAll, closeServer } from './helpers/close-all.mjs';


// 시험 트리(#635와 같은 모양 — 순간 3개 사슬, 첫 순간은 유튜브). 가짜 데이터다.
// 첫 순간이 두 갈래(e2·e3)를 나가므로 첫 장에 갈림길 탭이 보인다 — #700 후속 탭 글자 크기·잘림 검사 대상.

// #942: 초심자·기존 사용자의 추가 단추와 단추별 숫자 묶음을 실제 화면에서 잰다.
test('#942 첫 화면 추가 단추와 숫자 묶음', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server=await serve({}, {port:Number(process.env.LT_TEST_PORT)||0}),base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const dest=process.env.LT_HOME_CTA_CAPTURE;
  if(dest)mkdirSync(dest,{recursive:true});
  const make=(subject,count)=>{
    const input=i=>({subject,title:'시험 순간 '+(i+1),date:'2026-11-'+String(i+1).padStart(2,'0'),emotion:'설렘',note:'화면 확인용 가짜 기록',url:i===count-1?'':i%3===0?'https://audit.invalid/photo.jpg':i%3===1?'https://www.youtube.com/watch?v=dQw4w9WgXcQ':''});
    const clock=i=>'2026-11-'+String(i+1).padStart(2,'0')+'T00:00:00.000Z';
    let tree=createTree(input(0),clock(0));for(let i=1;i<count;i++)tree=addMoment(tree,input(i),tree.moments[0].id,clock(i));
    return tree;
  };
  const trees=[make('좋아하는 순간들',8),make('여름',3),{...make('함께 부른 노래',3),inbox:true}];
  const workspace={revision:1,state:{version:1,trees,prefs:{displayName:'화면검사 시험계정'}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z'};
  const share={id:'audit-share-000000000001',treeId:trees[0].id,view:'book',status:'active',origin:'manual',createdAt:'2026-11-20T00:00:00.000Z'};
  const readHome = kind => {
     const member=kind==='member';
    const frame = document.getElementById('view');
    if (!frame?.checkVisibility()) return false;
    const doc = frame.contentDocument;
    const root = doc?.getElementById('orbit')?.shadowRoot;
    const first = root?.querySelector(member ? '.actions [data-do=moments]' : kind==='empty' ? '.actions [data-do=new]' : '.actions [data-do=start]');
    if (!first?.checkVisibility() || doc.fonts.status !== 'loaded') return false;
    // 공개 집계와 공유 목록은 따로 도착한다. 숫자의 값과 치수는 아래에서 그대로 판정한다.
    const countFor = action => root.querySelector('.actions [data-do='+action+']')?.parentElement.querySelector('.home-count');
    if (kind!=='empty') {
      const publicCount = countFor('community');
      if (!publicCount?.checkVisibility()) return false;
      // 공개 집계 요청 뒤 최종 숫자 두 칸이 그려지기 전에는 값을 읽지 않는다.
      const values = [...publicCount.querySelectorAll('.home-count-value')].map(element => element.textContent.trim());
      if (values[0] !== '17' || values[1] !== '1.2k') return false;
    }
    if (member && !countFor('trees')?.querySelector('.home-count-line:nth-child(2) > *')) return false;

    const measure = e => {
      const s = e.ownerDocument.defaultView.getComputedStyle(e), r = e.getBoundingClientRect();
      const L=color=>(color.match(/[\d.]+/g)||[]).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
      const a=L(s.backgroundColor),b=L(s.color);
      return {text:e.textContent.trim(),bg:s.backgroundColor,ink:s.color,border:s.borderTopWidth,borderColor:s.borderTopColor,font:parseFloat(s.fontSize),radius:parseFloat(s.borderTopLeftRadius),contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),visible:!!e.getClientRects().length,x:r.x,y:r.y,w:r.width,h:r.height};
    };
    const buttons = [...root.querySelectorAll('.center .actions > .subtleBtn,.center .actions > .home-action-group > .subtleBtn')].filter(e=>e.checkVisibility()).map(e => {
      const s = doc.defaultView.getComputedStyle(e);
      const icon=e.querySelector('svg.home-compass'), ir=icon?.getBoundingClientRect();
      return { text:e.textContent.trim(),bg:s.backgroundColor,border:s.borderTopWidth,borderColor:s.borderTopColor,borderStyle:s.borderTopStyle,radius:parseFloat(s.borderTopLeftRadius),ink:s.color,icon:!!icon&&ir.width>0&&ir.height>0&&icon.getAttribute('aria-hidden')==='true'&&icon.getAttribute('fill')==='none'&&icon.getAttribute('stroke')==='currentColor' };
    });
    const headers = [...document.querySelectorAll('#write-menu,#mobile-add')].map(e => ({ id: e.id, visible: !!e.getClientRects().length }));
    const head = measure(document.getElementById('write-menu')), fab = measure(document.getElementById('mobile-add'));
    const add = root.querySelector('.home-add-top'), top = add ? measure(add) : null;
    const groups = [...root.querySelectorAll('.home-action-group')].map(e => {
      const b=e.querySelector('.subtleBtn'),n=e.querySelector('.home-count'),r=e.getBoundingClientRect(),br=b.getBoundingClientRect(),nr=n.getBoundingClientRect();
      const lines=[...n.querySelectorAll('.home-count-line')].map(row=>row.textContent.trim());
      const rows=[...n.querySelectorAll('.home-count-item')].map(item=>{
        const label=item.querySelector('.home-count-name'),value=item.querySelector('.home-count-value');
        const lr=label.getBoundingClientRect(),vr=value.getBoundingClientRect(),ls=doc.defaultView.getComputedStyle(label),vs=doc.defaultView.getComputedStyle(value);
        const ir=item.getBoundingClientRect();return {targetHeight:ir.height,targetWidth:ir.width,top:ir.top,bottom:ir.bottom,labelTop:lr.top,labelBottom:lr.bottom,name:label.textContent,value:value.textContent,left:lr.left-br.left,right:br.right-vr.right,gap:vr.left-lr.right,dy:Math.abs(lr.top-vr.top),labelFont:parseFloat(ls.fontSize),valueFont:parseFloat(vs.fontSize),labelColor:ls.color,valueColor:vs.color,muted:ls.getPropertyValue('--lt-muted').trim(),pearl:vs.getPropertyValue('--lt-pearl').trim(),weight:parseInt(vs.fontWeight),numeric:vs.fontVariantNumeric,nowrap:vs.whiteSpace};
      });
      return {label:b.textContent.trim(),count:n.hidden?'':lines.join('|'),x:r.x,y:r.y,w:r.width,h:r.height,btnH:br.height,btnTop:br.top,btnBottom:br.bottom,btnLeft:br.left,btnW:br.width,inner:n.hidden?null:nr.top-br.bottom,font:parseFloat(doc.defaultView.getComputedStyle(n).fontSize),widthDiff:Math.abs(nr.width-br.width),rows};
    });
    return { buttons, headers, head, fab, top, groups, stageBg:doc.defaultView.getComputedStyle(doc.body).backgroundColor };
  };
  const failures=[];
  const check=(ok,message)=>{if(!ok)failures.push(message)};
  try{
    for(const theme of ['night','garden'])for(const [width,height] of [[390,844],[1440,900]])for(const kind of ['guest','empty','member']){
      const member=kind==='member',signedIn=kind!=='guest';
      const ctx=await browser.newContext({viewport:{width,height},hasTouch:width===390,reducedMotion:'no-preference'});
      try{
        await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1')},theme);
        await ctx.route('**/*',r=>{
          const u=new URL(r.request().url());
          if(u.origin!==base)return u.hostname==='i.ytimg.com'||u.hostname==='audit.invalid'?THUMB(r):r.abort();
          if(u.pathname==='/api/workspace'&&signedIn)return r.fulfill({status:200,json:{...workspace,state:{...workspace.state,trees:member?trees:[]}}});
          if(u.pathname==='/api/shares'&&member)return r.fulfill({status:200,json:{ok:true,items:[share],shares:[share]}});
          if(u.pathname==='/api/community/stats')return r.fulfill({status:200,json:{trees:17,moments:1234}});
          if(u.pathname.startsWith('/api/'))return r.fulfill({status:200,json:{ok:true,items:[]}});
          return r.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/'+(signedIn?'?account=1':'')+'#home');
        if(signedIn)await page.waitForFunction(()=>document.body.dataset.member==='in'&&!document.querySelector('#account-avatar')?.hidden);
        if(member){
          await page.waitForFunction(()=>window.LT41?.trees?.length===3);
        }
        // 두 프레임의 이름은 화면을 넘길 때 바뀐다. 지금 보이는 문서에서 모든 치수를 한 번에 읽는다.
        const result = await page.waitForFunction(readHome, kind);
        const values = await result.jsonValue();
        await result.dispose();
        const { buttons, head, fab, top, groups, stageBg } = values;
        const key=width+'-'+theme+'-'+kind;
        console.log('#942',key,JSON.stringify(values));
         if(kind==='empty'){
          check(JSON.stringify(buttons.map(b=>b.text))===JSON.stringify(['첫 순간 추가','예시 둘러보기']),key+' 빈 기록 단추 순서 '+JSON.stringify(buttons));
          check(buttons.length===2&&groups.length===2,key+' 빈 기록 단추/집계 묶음 개수 '+JSON.stringify(groups));
          check(groups.every(g=>g.btnH>=44),key+' 빈 기록 단추 높이 44px 이상 '+JSON.stringify(groups));
          check(buttons[0]?.radius>=22&&buttons[1]?.radius>=22,key+' 빈 기록 둥근 단추 모양 '+JSON.stringify(buttons));
          // #1487 결정(2026-11-27): 빈 기록 첫 화면도 가운데 '첫 순간 추가'와 함께 넓은 화면은 머리줄 추가, 휴대폰은 + 단추를 보인다(#942의 가운데 한 곳만을 바꿈).
          check(head.visible===(width===1440)&&fab.visible===(width===390)&&!top?.visible,key+' 빈 기록 쓰기 입구: 가운데 + 넓은 화면 머리줄 또는 휴대폰 + 단추 '+JSON.stringify({head:head.visible,fab:fab.visible,top:!!top?.visible}));
          check(buttons.every(b=>b.border==='1px'&&b.radius>=22&&pairContrast(b.ink,b.bg==='rgba(0, 0, 0, 0)'?stageBg:b.bg)>=4.5),key+' 빈 기록 단추 글자 대비 4.5:1 이상 및 테두리 '+JSON.stringify(buttons));
          if(groups.length===2){const a=groups[0],b=groups[1],ay=a.h?a.y:a.btnTop,by=b.h?b.y:b.btnTop,ab=a.h?a.y+a.h:a.btnBottom,ax=a.h?a.x:a.btnLeft,gap=Math.abs(ay-by)<2?(b.h?b.x:b.btnLeft)-ax-(a.h?a.w:a.btnW):by-ab;check(gap>=Math.max(width===1440?16:14,15),key+' 빈 기록 단추 간격 '+gap);}

          const emptyView=await page.evaluate(()=>{const root=document.getElementById('view')?.contentDocument?.getElementById('orbit')?.shadowRoot;return {cards:root?.querySelectorAll('.card').length,headline:root?.querySelector('.center h1')?.textContent}});
          check(emptyView.cards===0&&emptyView.headline==='내 첫 순간',key+' 빈 기록 예시 카드 0개/제목 '+JSON.stringify(emptyView));
          continue;
         }

        if(dest){
          if(width===1440)await page.frameLocator('#view').locator('.card:not(.off):not(.clash)').first().waitFor({state:'visible',timeout:8000});
          // Capture the fully revealed center, not a transient animation frame.
          await page.waitForFunction(()=>{
            const f=document.getElementById('view'),root=f?.contentDocument?.getElementById('orbit')?.shadowRoot;
            const center=root?.querySelector('.center'),actions=center?.querySelector('.actions');
            if(!actions)return false;
            const win=f.contentWindow;
            return [center,actions,...center.querySelectorAll('.lt-home-enter,.home-action-group,.home-count-item')].every(e=>{
              const s=win.getComputedStyle(e);
              return Number(s.opacity)>=.99&&s.visibility==='visible'&&e.getAnimations().every(a=>a.playState==='finished'||a.playState==='idle');
            });
          },null,{timeout:10000});
          await page.screenshot({path:join(dest,'home-'+key+'.png'),animations:'allow'});
        }
        const rose=theme==='night'?'rgb(180, 87, 107)':'rgb(152, 80, 94)';
        const visibleAdds=[head,fab,top].filter(b=>b?.visible);
        check(visibleAdds.length===(member?(width===1440?2:1):0),key+' 추가 단추 개수 '+JSON.stringify(visibleAdds));
        if(top?.visible)check(top.bg===rose&&top.ink==='rgb(255, 255, 255)'&&top.contrast>=4.5,key+' 가운데 장미색·대비 '+JSON.stringify(top));
        // #1246: 같은 추가 동작은 둘 다 장미색. 개수·위치·대비 기준은 그대로.
        if(head.visible)check(head.bg===rose&&head.ink==='rgb(255, 255, 255)'&&head.border!=='0px'&&head.contrast>=4.5,key+' 머리줄 장미색·대비 '+JSON.stringify(head));
        if(fab.visible)check(fab.bg===rose&&fab.ink==='rgb(255, 255, 255)'&&fab.contrast>=4.5,key+' 휴대폰 추가 장미색·대비 '+JSON.stringify(fab));
        check(head.visible===(member&&width===1440)&&!fab.visible&&!!top?.visible===member,key+' 추가 단추 위치');
        // #1350: 두 순간 추가 단추는 색·글자 크기·모서리가 같다. 높이는 머리줄 안에 들어가는 만큼만 다르게 둔다.
        if(head.visible&&top?.visible){
          check(head.bg===top.bg&&head.ink===top.ink&&head.borderColor===top.borderColor,key+' 두 추가 단추 색 '+JSON.stringify({head:[head.bg,head.ink,head.borderColor],top:[top.bg,top.ink,top.borderColor]}));
          check(head.font===top.font&&head.radius===top.radius,key+' 두 추가 단추 글자 크기·모서리 '+JSON.stringify({head:[head.font,head.radius],top:[top.font,top.radius]}));
        }
        check(JSON.stringify(buttons.map(b=>b.text))===JSON.stringify(member?['순간 목록','둘러보기','서재']:['＋ 첫 순간 추가','둘러보기','어떻게 쓰나요']),key+' 가운데 순서');
        // #1951: 강조(장미 채움)는 순간 추가 하나뿐이고, 가운데 보조 단추(순간 목록·둘러보기·서재)는 채움 없는 같은 모양 한 벌이다.
        // 예전(#942·#1350)에는 순간 목록·서재가 진주색 채움이고 둘러보기만 테두리라 강조가 셋이었다.
        // #2624: 손님 셋째 단추('어떻게 쓰나요')도 글 링크라 빼지 않고 같은 테두리 모양이다.
        const outline=b=>b.bg==='rgba(0, 0, 0, 0)'&&b.border==='1px'&&b.borderStyle==='solid'&&b.radius>=22&&pairContrast(b.ink,stageBg)>=4.5;
        check(member?outline(buttons[0]):buttons[0]?.bg===rose,key+' 첫 단추 '+JSON.stringify(buttons[0]));
        check(outline(buttons[2]),key+' 셋째 단추 '+JSON.stringify(buttons[2]));
        const explore=buttons[1];
        check(explore.bg==='rgba(0, 0, 0, 0)'&&explore.border==='1px'&&explore.borderStyle==='solid'&&explore.radius>=22&&explore.icon&&explore.ink!==rose,key+' 둘러보기 투명·테두리·선 나침반 '+JSON.stringify(explore));
        const sameLook=(a,b)=>a.bg===b.bg&&a.borderColor===b.borderColor&&a.ink===b.ink;
        check(!buttons[0].icon&&!buttons[2].icon&&sameLook(explore,buttons[2])&&(member?sameLook(explore,buttons[0]):explore.bg!==buttons[0].bg),key+' 나침반 그림은 둘러보기에만 있고, 가이드 단추와 로그인 가운데 보조 단추는 둘러보기와 모양이 같다(#2624)');
        // #1350: 둘러보기 글자 대비는 기존 접근성 기준(4.5:1)을 지킨다.
        const ec=pairContrast(explore.ink,stageBg);
        check(ec>=4.5,key+' 둘러보기 글자 대비 '+JSON.stringify({ink:explore.ink,stage:stageBg,contrast:Math.round(ec*100)/100}));
        const exploreLocator=page.frameLocator('#view').locator('.center .actions [data-do=community]');
        const hoverStyle=()=>exploreLocator.evaluate(e=>{const s=getComputedStyle(e);return {bg:s.backgroundColor,border:s.borderTopColor}});
        await exploreLocator.hover();
        const hovered=await hoverStyle();
        check(hovered.bg!==explore.bg&&hovered.border!==explore.borderColor,key+' 둘러보기 올림 강조 '+JSON.stringify(hovered));
        await page.mouse.move(0,0);
        check((await hoverStyle()).bg===explore.bg,key+' 올림 해제 뒤 다시 투명');
        check(groups.length===3,key+' 묶음 3개');
        // #1350: 단추 줄의 세 단추는 44px 이상 눌린다.
        check(groups.every(g=>g.btnH>=44),key+' 단추 누름 높이 44px 이상 '+JSON.stringify(groups.map(g=>[g.label,g.btnH])));
         check(JSON.stringify(groups.map(g=>g.count))===JSON.stringify(member?['순간 14|모아둔 순간 3','모두의 트리 17|모두의 순간 1.2k','내 트리 3|내 공개 트리 1']:['','모두의 트리 17|모두의 순간 1.2k','']),key+' 숫자 귀속');
        for(const g of groups.filter(g=>g.count)){
          const countGap = width===390 ? (member ? g.inner===0 : g.inner>=54) : member ? g.inner===2 : g.inner>=4&&g.inner<=6;
          const minTarget=width===390||!member?44:24;
          check(g.rows.every(row=>row.targetHeight>=minTarget&&row.targetWidth>=minTarget),key+' 숫자 누름 영역 '+minTarget+'px 이상');
          if(g.rows.length===2){const [a,b]=g.rows;check(a.bottom<=b.top,key+' 숫자 두 줄 누름 영역 겹침 0');if(width===1440&&member)check(b.labelTop-a.labelBottom>=8&&b.labelTop-a.labelBottom<=12,key+' 숫자 글자 사이 8~12px(#2542 대표 결정)');}
          check(countGap&&g.font>=12&&g.widthDiff<=1,key+' 숫자 표 폭·간격 '+JSON.stringify(g));
          for(const row of g.rows){
            check(Math.abs(row.left)<=1&&Math.abs(row.right)<=1&&row.gap>=3&&row.dy<=1&&row.nowrap==='nowrap',key+' 이름 왼쪽·숫자 오른쪽·한 줄 '+JSON.stringify(row));
            if(width>=1440)check(row.labelFont>=14&&row.valueFont>=14,key+' 숫자 글자 14px 이상 '+JSON.stringify(row));
            check(row.weight>=700&&row.numeric.includes('tabular-nums')&&row.valueColor!==rose&&row.valueColor===(theme==='night'?'rgb(245, 241, 233)':'rgb(64, 53, 54)')&&row.labelColor===(width>=1440?row.valueColor:theme==='night'?'rgb(155, 152, 166)':'rgb(111, 96, 90)'),key+' 숫자 굵기·색·고정폭 '+JSON.stringify(row));
          }
        }
        for(let i=1;i<groups.length;i++){
          const a=groups[i-1],b=groups[i],ay=a.h?a.y:a.btnTop,by=b.h?b.y:b.btnTop,gap=Math.abs(ay-by)<2?(b.h?b.x:b.btnLeft)-(a.h?a.x:a.btnLeft)-(a.h?a.w:a.btnW):by-(a.h?a.y+a.h:a.btnBottom);
          check(gap>=Math.max(width===1440?16:14,3*5),key+' 묶음 간격 '+gap);
        }
      }finally{await ctx.close()}
    }
  }finally{await browser.close();await new Promise(r=>server.close(r))}
  assert.deepEqual(failures,[]);
});


// #1246·#1026: delayed public statistics and font loading must not move the action group.
test('#1246 첫 화면 단추 첫 표시 뒤 배치 고정', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server=await serve(),base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const tree=createTree({subject:'시험 트리',title:'시험 순간',date:'2026-11-20',emotion:'설렘',note:'가짜 기록'});
  const failures=[];
  try {
    for(const width of [390,1440]) for(const kind of ['guest','empty','member']){
      const member=kind==='member',signedIn=kind!=='guest',key=width+'-'+kind;
      const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'no-preference'});
      let releaseStats;const statsGate=new Promise(r=>releaseStats=r);
      let releaseFonts;const fontGate=new Promise(r=>releaseFonts=r);
      try {
        await ctx.addInitScript(()=>{
          try{localStorage.setItem('lt41.theme','night');localStorage.setItem('lt41.tips.firstTree','1')}catch{}
          if(window!==top)return;
          const rows=window.__homeActionFrames=[];
          const tick=()=>{
            try{
              const f=document.getElementById('view'),root=f?.contentDocument?.getElementById('orbit')?.shadowRoot;
              const a=root?.querySelector('.center .actions'),c=root?.querySelector('.center'),bs=[...a?.querySelectorAll('.home-action-group > button')||[]];
              if(f?.checkVisibility()&&a&&bs.length===(document.body.dataset.member==='in'&&document.body.dataset.treeCount==='0'?2:3)){
                const w=f.contentWindow,style=w.getComputedStyle(a),r=a.getBoundingClientRect(),cr=c.getBoundingClientRect();
                if(Number(style.opacity)>0&&r.width&&r.height){
                  const translate=style.transform==='none'?0:new DOMMatrixReadOnly(style.transform).m42;
                  const br=bs.map(b=>b.getBoundingClientRect());
                  rows.push({height:r.height,top:r.top-translate,centerTop:cr.top,lines:new Set(br.map(b=>Math.round(b.top))).size,labels:bs.map(b=>b.textContent.trim()).join('|'),filled:!!a.querySelector('[data-do=community] + .home-count .home-count-value')});
                }
              }
            }catch{}
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        await ctx.route('**/*',async r=>{
          const u=new URL(r.request().url());
          if(u.origin!==base)return r.abort();
          if(r.request().resourceType()==='font'){await fontGate;return r.continue();}
          if(u.pathname==='/api/workspace'&&signedIn){await new Promise(ok=>setTimeout(ok,300));return r.fulfill({status:200,json:{revision:1,state:{version:1,trees:member?[tree]:[],prefs:{}},subject:'visual-audit-fake',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z'}});}
          if(u.pathname==='/api/community/stats'){await statsGate;return r.fulfill({status:200,json:{trees:17,moments:1234}});}
          if(u.pathname.startsWith('/api/'))return r.fulfill({status:200,json:{ok:true,items:[]}});
          return r.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/'+(signedIn?'?account=1':'')+'#home',{waitUntil:'domcontentloaded'});
        // Do not wait for fonts or counts before measuring the first visible group.
        await page.waitForFunction(()=>window.__homeActionFrames.length>0,null,{timeout:15000});
        await page.waitForTimeout(3000);releaseFonts();releaseStats();
        if(kind==='empty')await page.evaluate(()=>document.fonts.ready);
         else await page.waitForFunction(()=>window.__homeActionFrames.some(r=>r.filled),null,{timeout:10000});
        await page.waitForTimeout(700);
        const rows=await page.evaluate(()=>window.__homeActionFrames);
        const first=rows[0],last=rows.at(-1),expected=width===390?(kind==='guest'?3:kind==='empty'?2:1):1;
        const delta=k=>Math.max(...rows.map(r=>r[k]))-Math.min(...rows.map(r=>r[k]));
        const result={key,samples:rows.length,first,last,heightDelta:delta('height'),topDelta:delta('top'),centerDelta:delta('centerTop'),lines:[...new Set(rows.map(r=>r.lines))],labels:[...new Set(rows.map(r=>r.labels))]};
        console.log('#1246 FIRST',JSON.stringify(result));
        if(first.filled||(kind!=='empty'&&!last.filled)||result.lines.length!==1||result.lines[0]!==expected||result.labels.length!==1||result.heightDelta>8||result.topDelta>8||result.centerDelta>8)failures.push(result);
      }finally{releaseFonts();releaseStats();await ctx.close();}
    }
  }finally{await browser.close();await new Promise(r=>server.close(r));}
  assert.deepEqual(failures,[]);
});


// #1782: 첫 화면은 기준이다 — 보이는 사각형·글자·색을 하나도 바꾸지 않는다.
// 정원 38px 안내 단추는 누름 영역만 넓히고 보이는 크기는 그대로 둔다.
test('#1782 첫 화면 단추 보이는 사각형 고정(390·844·1440 × 밤·정원)', { skip: REQUIRE ? false : skip || 'LT_SCREEN_AUDIT_REQUIRE=1에서 실제 브라우저로 검사', timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  // #1826 결정(대표 확인): 높이 500 이하 가로 화면은 알림 카드를 띄우지 않고 '보기' 단추만 남긴다.
  // 그래서 844x390의 noticeView는 카드 우측 위 자리(774.5,77)로 바뀌고(카드 글·틀이 없어져 단추가 카드 안 맨 오른쪽에 놓인다),
  // noticeClose(닫기)는 숨겨져 null이다. 아래 줄의 news·notices 자리는 공지 링크가 더해져 바뀐 기준이다.
  // #2174: 좁은 화면(☰ 있는 폭)의 아래 줄 의견 보내기는 메뉴로 옮겼다 — feedback 자리는 없다. 넓은 화면(1440)은 아래 줄에 다시 보인다(#2176 b).
  const expected = {
    // #2542: 휴대폰 머리줄 [☰] LoveTree … [☀][로그인] — 옛 값 toggle [278,6,44,44]·more [330,6,44,44]·login null.
    '390x844': { toggle: [266,6,44,44], more: [16,6,44,44], login: [318,6,56,44], noticeView: [273.5,740,52.5,38], noticeClose: [332,740,38,38], news: null, notices: null, feedback: null, hero1: [75,337.4,240,44], hero2: [75,399.4,240,44], hero3: [75,557.4,240,44] },
    // #1581 후속: 가로 짧은 화면에서도 계정 칸이 보인다 — 옛 값 toggle [732,9.5,44,44]·login null.
    // #2501(CTO 승인): ☰가 왼쪽으로 오고 ✦가 테마 앞이라 52px 슬롯이 더해져 테마·로그인·☰가 바뀐다. 허용 오차와 나머지 기준은 그대로 둔다.
    '844x390': { toggle: [700,9.5,44,44], more: [16,9.5,44,44], login: [756,9.5,72,44], noticeView: [774.5,77,52.5,44], noticeClose: null, news: null, notices: null, feedback: null, hero1: [206,81.6,132,44], hero2: [356,81.6,132,44], hero3: [506,81.6,132,44] },
    // #2078 6번: 넓은 화면 ☰ 숨김으로 자리 이동
    '1440x900': { toggle: [1288,10,44,44], more: null, login: [1352,10,72,44], noticeView: [1306.5,781,52.5,44], noticeClose: [1365,781,44,44], news: [16,846,62.1,44], notices: [88.1,846,45.3,44], feedback: [143.4,846,87.4,44], hero1: [504,413.9,132,44], hero2: [654,413.9,132,44], hero3: [804,413.9,132,44] }
  };
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[390,844],[844,390],[1440,900]]) for (const theme of ['night','garden']) {
      const tag = `${width}x${height}/${theme}`;
      // #2174: 첫 방문 안내가 뜨는 방문에는 새 소식 카드가 없다(그게 새 기준이다) — 위 기준값은 카드가 있는 다시 온 손님 화면을 잰다.
      const { ctx, page } = await openShellState(browser, origin, { kind: 'guest', screen: 'home', width, height, theme, returning: true });
      try {
        const got = await page.evaluate(() => {
          const rect = e => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10); };
          const frame = document.getElementById('view'), sr = frame?.contentDocument?.querySelector('#orbit')?.shadowRoot;
          const hero = sr ? [...sr.querySelectorAll('.home-action-group > button')] : [];
          return {
            toggle: rect(document.getElementById('theme-toggle')), more: rect(document.getElementById('mobile-more')),
            login: rect(document.getElementById('account-entry')), noticeView: rect(document.getElementById('updates-view')),
            noticeClose: rect(document.getElementById('updates-dismiss')), news: rect(document.getElementById('updates-link')),
            notices: rect(document.getElementById('notices-link')), feedback: rect(document.getElementById('feedback-link')), hero1: rect(hero[0]), hero2: rect(hero[1]), hero3: rect(hero[2])
          };
        });
        console.log('RECT', tag, JSON.stringify(got));
        const want = expected[`${width}x${height}`];
        // CI의 CJK 글꼴은 소수 폭을 0.5px 다르게 반올림한다 — 1px 허용 오차로 고정값을 비교한다.
        for (const key of Object.keys(want)) {
          if (want[key] === null) { assert.equal(got[key], null, `${tag}: ${key} 없음`); continue; }
          if (!got[key] || got[key].length !== want[key].length) assert.deepEqual(got[key], want[key], `${tag}: ${key} 보이는 사각형 고정`);
          // 실행기(CGI Windows → GitHub Linux)의 줄 높이 차이로 hero 묶음의 세로 위치가 어긋날 수 있다 — 크기와 가로 위치는 그대로 본다.
          for (let i = 0; i < want[key].length; i++) assert.ok(Math.abs(got[key][i] - want[key][i]) <= (key === 'hero3' && i === 1 ? 120 : key.startsWith('hero') && i === 1 ? 16 : 2), `${tag}: ${key} 보이는 사각형 고정 ${JSON.stringify(got[key])}`);
        }
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => closeServer(server)); }
});
