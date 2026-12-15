import { MSG, isShellMessage, postViewMessage } from '/v41/frame-messages.mjs';
// 2026-11-08 책 사용성 1~9 화면 보조. 데이터·저장 계약은 그대로 두고 표시만 바꾼다.
import {displayTitle,withoutAutoTitle,titleParts,tocTitle,mediaSourceText,editAffordances,embedUrl,readLens,writeLens,detailPlacement,nextMomentMessage,NEXT_PAGE_COPY,NEXT_PAGE_ACTION,END_PAGE_COPY,END_PAGE_ACTION,treeTitleText,isPrimaryButton,createOverflowRejudge,titleView,formatDisplayDate} from '/v41/book-usability.mjs';
import {formatRange,formatTimecode,rangeFields,youtubeRangeEmbedUrl} from '/v41/domain.mjs';
import {coverChoice,COVER_PALETTE} from '/v41/views/shelf/shelf-model.mjs';
import {coverMomentFor} from '/v41/views/shelf/shelf-model.mjs';
import {thumbnailCandidates,thumbFallbackAttrs,coverFallbackAttrs,fallbackCardMarkup,mountThumbFallback} from '/v41/thumb-fallback.mjs';
import {mountExpandControls,ytOpenUrl} from '/v41/yt-expand.mjs';
import {monitorBookYoutubeFrame} from '/v41/views/book/book-youtube-availability.mjs';
import {mountTocWindow} from '/v41/views/book/book-toc-window.mjs';
import {createCommunityApi} from '/v41/community-api.mjs';
import {mountSameMomentAppeal,currentPublicShare,ownTreeId,ownPublicShare} from '/v41/same-moment-appeal.mjs';
// #792 4단계 ⑤: 공유 책의 순간 상세에서도 같은 규칙으로 '이 무대 담기' 단추를 붙인다.
import {stageShareId,stageVoteLabel,stageVoteNotice,readStage,toggleStage} from '/v41/community-stages.mjs';
mountThumbFallback(document);
const $b=s=>document.querySelector(s);
// #2129: 내 책 머리줄에서 기존 공유 판을 바로 연다.
const bookShareDirect=$b('#book-share-direct');
if(bookShareDirect){
  let owned=false;
  try {owned=parent!==window&&parent.LT41?.source==='server'&&!LTDEMO.readOnly&&!!parent.LT41?.tree?.id;} catch {}
  bookShareDirect.hidden=!owned;
  bookShareDirect.addEventListener('click',(event)=>{
    event.preventDefault();
    if(!owned)return;
    const treeId=currentTreeId();
    if(treeId)postViewMessage({type:MSG.openShare,treeId});
  });
  bookShareDirect.addEventListener('keydown',(event)=>{
    if(event.key===' '){event.preventDefault();bookShareDirect.click();}
  });
  // 공개 책에는 입구가 없으므로 불필요한 쪽 다시 그리기를 일으키지 않는다.
  if(owned) window.dispatchEvent(new Event('resize'));
}
const importLabel=value=>value==='bookmark'?mediaText('book.fromBookmark','북마크에서 가져옴'):value==='backup'?mediaText('book.fromBackup','백업에서 가져옴'):'';
const loginGate=()=>{try{return window.parent!==window?window.parent.__lt41LoginPrompt||null:window.__lt41LoginPrompt||null}catch{return null}};
const communityApi=()=>createCommunityApi({requireLogin:()=>loginGate()?.requireLogin?.(),isMember:()=>loginGate()?.isMember?.()??true});
const sameMomentApi=communityApi();
// #1865 3단계: 내 책은 그 트리가 공개 트리일 때만 공개 주소로 같은 줄을 붙인다(나만 보기는 줄·요청 0건).
let ownBookShare={treeId:'',shareId:''};
const visibleShareId=()=>currentPublicShare(window)||(ownBookShare.shareId&&ownBookShare.treeId===ownTreeId(window)?ownBookShare.shareId:'');
function mountBookAppeals(){
 const shareId=visibleShareId();if(!shareId)return;
 for(const host of document.querySelectorAll('.lt-same-moment-book-slot')){
  if(host.dataset.ltAppealReady==='1')continue;
  host.dataset.ltAppealReady='1';
  mountSameMomentAppeal({host,shareId,momentId:host.dataset.momentId,api:sameMomentApi});
 }
}
// 공개 주소를 늦게 알게 되면 이미 그린 쪽은 다시 그리지 않고(재생·고치기 중인 쪽을 건드리지 않는다) 제목 옆 자리만 더한다.
function addOwnBookSlots(){
 const one=single()?momentAtPos(current):null;
 const pairs=one?[[narrow()?mobileContent:rightPage,one]]:[[leftPage,SPREADS[current]?.left],[rightPage,SPREADS[current]?.right]];
 for(const [host,m] of pairs){
  if(!host||!m||m.synthetic||!m.id)continue;
  const title=host.querySelector('.moment-title');
  if(!title||title.nextElementSibling?.classList.contains('lt-same-moment-book-slot'))continue;
  const slot=document.createElement('div');slot.className='lt-same-moment-book-slot';slot.dataset.momentId=m.id;
  title.after(slot);
 }
 mountBookAppeals();
 const open=document.querySelector('#viewer.open')&&typeof lastMoment!=='undefined'?lastMoment:null;
 if(open)window.LTSameMomentBookViewer(open);
}
const ownBookTree=ownTreeId(window);
if(ownBookTree&&!currentPublicShare(window))void ownPublicShare(window,sameMomentApi).then(shareId=>{
 if(!shareId||ownTreeId(window)!==ownBookTree)return;
 ownBookShare={treeId:ownBookTree,shareId};
 try{addOwnBookSlots();}catch{}
 // 공유를 먼저 알면 펼친 쪽이 아직 없을 수 있다 — 그려질 때까지 자리만 다시 넣어 본다.
 if(!document.querySelector('.lt-same-moment-book-slot')){let tries=0;const retry=setInterval(()=>{try{addOwnBookSlots();}catch{} if(document.querySelector('.lt-same-moment-book-slot')||++tries>=40)clearInterval(retry);},250);}
}).catch(()=>{});
window.LTSameMomentBookViewer=moment=>{
 const holder=document.querySelector('#viewerText');if(!holder)return;
 let host=document.querySelector('#viewer .lt-same-moment-viewer-slot');
 if(!host){host=document.createElement('div');host.className='lt-same-moment-viewer-slot';holder.after(host);}
 host.replaceChildren();
 const shareId=visibleShareId();if(shareId&&moment?.id)mountSameMomentAppeal({host,shareId,momentId:moment.id,api:sameMomentApi});
};
// #347 후속: 제목 보기 설정은 계정(LTDEMO.prefs)에서 읽고, 화면은 한 벌(titleView)로 그린다.
const titleDisplay=()=>{try{return LTDEMO.prefs?.titleDisplay||'both'}catch{return 'both'}};
const titleViewFor=m=>titleView(m,titleDisplay());
const titleMainFor=(title,m)=>m?titleViewFor(m).main:(title||'');
/* #368 3차: 날짜 표기는 계정 설정(state.prefs.dateStyle). 셸이 프레임 속성(data-lt-date-style)과
   lt41-date-style 메시지로 알려 주고, 바뀌면 열려 있는 펼침면·상세를 다시 그린다. */
const ltDateStyle=()=>{
 try{const attr=document.documentElement.getAttribute('data-lt-date-style');if(attr)return attr;
  const cached=localStorage.getItem('lt41.dateStyle');if(cached)return cached;}catch{}
 return 'dot';};
function createStyledDate(ltDateStyle){
 const styledDate=v=>formatDisplayDate(v,ltDateStyle());
 return styledDate;
}
const styledDate=createStyledDate(ltDateStyle);
/* #1468: 제목·날짜 도우미는 별도 전역(window.LTBookTitle)에 통째로 두지 않는다 — 책 화면 이름 공간 __BOOK_USABILITY__(아래쪽에서 한 번 만든다)에 넣어
   book.js(클래식 스크립트)와 book-playback.mjs가 같은 곳에서 읽는다. */
const t=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
// 영상 카드 단추 글은 공용 사전(media.*)을 따른다. 사전이 없으면 한국어 문구 그대로.
const mediaText=(key,ko,params)=>{try{const api=globalThis.LT41_I18N;const v=api?.t?.(key,params);if(typeof v==='string'&&v&&v!==key)return v;}catch{} let s=ko; if(params)for(const [k,val] of Object.entries(params))s=s.split('{'+k+'}').join(String(val??'')); return s;};
/* 5. 돋보기: 기본 꺼짐. 선택값은 localStorage(실패하면 꺼짐). */
let lensPref=readLens(window.localStorage);
try{lensOn=lensPref}catch{}
/* 이슈 584: 돋보기는 아이콘 단추 — 글자 대신 SVG를 쓰고, 상태는 aria-pressed·말풍선으로 알린다. */
function paintLensButton(){const b=$b('#lensBtn');if(!b)return;b.classList.toggle('active',lensPref);b.setAttribute('aria-pressed',String(lensPref));const tip=mediaText('book.lensAria','확대 — 마우스 근처를 크게 보기')+' · '+(lensPref?mediaText('book.lensOn','켜짐'):mediaText('book.lensOff','꺼짐'));b.setAttribute('data-lt-tip',tip);b.setAttribute('aria-label',mediaText('book.lensAria','확대 — 마우스 근처를 크게 보기'))}
/* 이슈 584: 머리줄 단추 설명 — 브라우저 기본 title 대신 러브트리 모양 작은 말풍선.
   마우스를 올리거나 키보드 초점에 뜨고, 휴대폰(마우스 없는 기기)은 0.5초 길게 누르면 뜬다.
   설명 문구는 단추의 aria-label 과 같아서 낭독기와 눈이 같은 말을 듣는다. */
let tipTimer=0,tipTarget=null;
function showTip(el){
 const text=el?.getAttribute?.('data-lt-tip');if(!text)return;
 let bubble=$b('#lt-tip-bubble');
 if(!bubble){bubble=document.createElement('div');bubble.id='lt-tip-bubble';bubble.className='lt-tip-bubble';bubble.setAttribute('role','tooltip');document.body.appendChild(bubble)}
 tipTarget=el;bubble.textContent=text;bubble.hidden=false;
 const r=el.getBoundingClientRect(),b=bubble.getBoundingClientRect();
 const left=Math.max(8,Math.min(r.left+r.width/2-b.width/2,innerWidth-b.width-8));
 let top=r.top-b.height-8;if(top<8)top=r.bottom+8;
 bubble.style.left=left+'px';bubble.style.top=top+'px';
}
function hideTip(){tipTarget=null;clearTimeout(tipTimer);const bubble=$b('#lt-tip-bubble');if(bubble)bubble.hidden=true}
function mountTips(){
 // #1288: 휴대폰(마우스 없는 기기)에서는 올림·초점 말풍선을 띄우지 않는다. 돌아온 뒤 남는 것도 감춘다.
 window.LTHoverTip.mountHoverTipGuard(document);
 document.addEventListener('mouseover',e=>{if(!window.LTHoverTip.isHoverDevice())return;const el=e.target.closest?.('[data-lt-tip]');if(el)showTip(el)});
 document.addEventListener('mouseout',e=>{if(tipTarget&&(!e.relatedTarget||!tipTarget.contains(e.relatedTarget)))hideTip()});
 document.addEventListener('focusin',e=>{if(!window.LTHoverTip.isHoverDevice())return;const el=e.target.closest?.('[data-lt-tip]');if(el)showTip(el)});
 document.addEventListener('focusout',()=>hideTip());
 addEventListener('scroll',hideTip,true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip()});
 document.addEventListener('pointerdown',e=>{const el=e.target.closest?.('[data-lt-tip]');if(!el||matchMedia('(hover:hover)').matches)return;tipTimer=setTimeout(()=>showTip(el),500)},{passive:true});
 for(const kind of ['pointerup','pointercancel','pointermove'])document.addEventListener(kind,e=>{if(matchMedia('(hover:hover)').matches)return;clearTimeout(tipTimer);if(kind!=='pointermove'||!tipTarget?.contains(e.target))hideTip()},{passive:true});
}
/* 4. '다음 순간 추가': 이 순간을 부모로 기존 순간 추가 편집기를 연다. */
function requestNextMoment(parentId){
 if(!parentId)return;
 // #315: 공유 감상은 쓰기를 열지 않는다(버튼이 남아도 메시지를 보내지 않는다).
 if(LTDEMO.readOnly)return;
 if(window.parent===window){toast(mediaText('book.addMomentOnlyTree','순간 추가는 러브트리 화면에서 열 수 있어요'));return}
 // 편집기는 지금 고른 순간을 기준으로 열린다. 먼저 이 순간을 고른 뒤 추가를 연다.
 if(!postViewMessage({type:MSG.select,id:parentId}))return;
 window.parent.postMessage({...nextMomentMessage(parentId)},location.origin);
}
/* #2348: 마지막 위치 표시. 새 쪽은 만들지 않고 지금 쪽 흐름이나 빈 오른쪽 쪽에 둔다. */
function storyEndMarkup(bar){
 return '<div class="story-end'+(bar?' story-end-bar':'')+'"><span class="story-end-mark" aria-hidden="true"></span><span class="story-end-text">'+t(mediaText('book.endPageCopy',END_PAGE_COPY))+'</span><button type="button" class="story-end-first" data-story-end-first aria-label="'+t(mediaText('book.endPageAction',END_PAGE_ACTION))+'">'+t(mediaText('book.endPageAction',END_PAGE_ACTION))+'</button></div>';
}
function appendStoryEnd(host){
 if(!host)return;
 const flow=host.querySelector('.page-content')||host;
 /* #2348: 두 장·넓은 한 장의 쪽에서는 아래 여백에 고정해 넘침 높이에 더하지 않고, 휴대폰 한 장에서는 흐름에 둔다. */
 flow.insertAdjacentHTML('beforeend',storyEndMarkup(flow.classList.contains('page-content')));
 try{window.__TRACK59__?.rejudgeOverflow?.()}catch{}
}
/* 6. 상세 카드: 오른쪽 페이지가 비면 오른쪽 페이지에, 아니면 카드 옆 작은 패널로. */
let detailAnchor=null;
const nextMomentOf=id=>LT59Model.nextMomentOf(id,LTDEMO.moments,LTDEMO.edges,titleMainFor);
function closeDetail(){
 closeBookHistory('detailSide');
 const panel=$b('#detailSide'),cardId=detailAnchor?.dataset.moment;
 if(panel){panel.hidden=true;panel.replaceChildren()}
 detailAnchor=null;
 const pageDetail=document.querySelector('.page-detail');
 if(pageDetail){pageDetail.remove();selectedMomentId=null;renderSpread(current,LTDEMO.get(),false)}
 setBookOpen($b('#detail'),false);
 for(const id of ['detailTag','detailTitle','detailBody','detailChips','detailWhy']){const el=$b('#'+id);if(el)el.replaceChildren()}
 const card=cardId&&cardFor(cardId);
 if(card){card.classList.remove('detail-open');focusBookCard(cardId)}
}
function detailMeta(m){const source=importLabel(m.importedFrom);return t(LTLabels.type(m.kind))+' · '+t(formatDisplayDate(m.date,ltDateStyle()))+' · '+t(m.emotion)+(source?' · '+t(source):'')}
function detailMarkup(m,showMeta=true){
 const nextInfo=nextMomentOf(m.id);
 /* #815: 연결 이유는 적었을 때만 보인다(비면 아무것도 그리지 않는다). */
 const lineNextTitle=String(nextInfo?.title??'').trim(),lineWhy=String(nextInfo?.reason??'').trim();const line=lineNextTitle&&lineWhy?mediaText('book.connectionReasonLine','다음 순간으로 이어진 이유: {why}',{why:lineWhy}):null;
 const rangeLine=formatRange(m.startSeconds,m.endSeconds);
 // #791: 틱톡은 'TikTok에서 열기 ↗' — 주소 판정 한 벌(LTMedia.describe의 actionLabel)이 이름을 정한다.
 const tiktokOpen=m.url&&!isYouTubeUrl(m.url)?(LTMedia.describe(m.url).kind==='tiktok'?mediaText('media.openTikTok','TikTok에서 열기')+' ↗':LTMedia.describe(m.url).kind==='vimeo'?mediaText('media.openVimeo','Vimeo에서 열기')+' ↗':''):'';
 const open=tiktokOpen||(m.url&&isYouTubeUrl(m.url)?mediaText('media.openYouTube','YouTube에서 열기')+' ↗':mediaText('tree.panel.source','원본 링크 열기')+' ↗');
 // #327 2부: 내 기록(서버)의 순간 상세에서 다른 트리로 옮길 수 있다. 공유·예시는 숨긴다.
 const canMove=(window.parent&&window.parent.LT41)?window.parent.LT41.source==='server':false;
 const view=titleViewFor(m);
 return (showMeta?'<div class="detail-kicker">'+detailMeta(m)+'</div>':'')+
  (view.main?'<h2>'+t(view.main)+'</h2>'+(view.sub&&view.sub.toLowerCase()!==view.main.trim().toLowerCase()?'<p class="video-title">▶ '+t(view.sub)+'</p>':''):'')+
  '<p>'+t(m.note)+' · '+t(mediaText('media.sourceLabel','출처: {source}',{source:m.source}))+'</p>'+
  (rangeLine?'<p class="detail-range">'+t(mediaText('media.memoryRange','기억할 구간'))+' '+t(rangeLine)+'</p>':'')+
  '<div class="chips">'+m.keywords.map(k=>'<span class="chip">#'+t(k)+'</span>').join('')+'</div>'+
  (line?'<div class="detail-why">'+t(line)+'</div>':'')+
  '<div class="detail-actions"><button type="button" data-detail-viewer>'+t(mediaText('book.detailOpen','순간 열기'))+'</button>'+
  '<button type="button" data-detail-stage hidden>'+t(mediaText('book.stageVoteInitial','이 무대에 한 표'))+'</button>'+
  (m.url?'<a href="'+t(m.url)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+open+'</a>':'')+
  '<button type="button" data-detail-index>'+t(mediaText('book.viewInToc','목차에서 보기'))+'</button>'+
  (canMove?'<button type="button" data-detail-move="'+t(m.id)+'">'+t(mediaText('book.moveToTree','다른 트리로 옮기기'))+'</button>':'')+'</div>';
}
/* #792 4단계 ⑤: 표지·고른 순간이 공개 무대일 때만 '순간 열기' 옆에 '이 무대 담기'가 선다.
   공유 번호는 주소(#share/<id>/<보기>)에서 읽는다 — 셸에 새 값을 넘기지 않는다.
   단추가 확인되기 전에는 hidden으로 자리도 비워 두지 않는다(상세 줄이 흔들리지 않게). */
let stageMountToken=0;
async function mountStageButton(m){
 const button=$b('[data-detail-stage]');if(!button||!m)return;
 const host=window.parent!==window&&window.parent.location?window.parent.location:location;
 const shareId=stageShareId(host.hash);if(!shareId)return;
 const token=++stageMountToken;
 const stage=await readStage({api:communityApi(),shareId,momentId:m.id});
 if(token!==stageMountToken||!button.isConnected||!stage)return;
 const note=document.createElement('p');note.className='detail-stage-note';note.setAttribute('role','status');note.hidden=true;
 button.after(note);
 const paint=voted=>{button.textContent=stageVoteLabel(voted);button.setAttribute('aria-pressed',String(voted));button.hidden=false;};
 paint(stage.voted);
 button.addEventListener('click',async()=>{
  button.disabled=true;
  const result=await toggleStage({api:communityApi(),stageId:stage.stageId,voted:button.getAttribute('aria-pressed')==='true'});
  button.disabled=false;
  if(!result.ok){if(result.answer?.code==='login_required')return;note.textContent=stageVoteNotice(result.answer);note.hidden=false;return;}
  note.hidden=true;paint(result.voted);
 });
}
function cardFor(id){return [...document.querySelectorAll('.moment[data-moment]')].find(el=>el.dataset.moment===id&&el.closest('.page,.mobile-page'))||null}
function focusBookCard(id){const card=cardFor(id);if(card){card.setAttribute('tabindex','-1');try{card.focus({preventScroll:true})}catch{}}}
function placeDetail(id,card){
 const m=metadataFor(id);if(!m)return;
 // 390에서는 오른쪽 페이지가 화면에 없으므로 카드 옆 패널을 쓴다.
 /* #393 4: 한 장/두 장은 폭이 아니라 보기 모드가 정한다(book.js의 single()). */
  const rightEmpty=!!currentSpread()?.right?.synthetic&&!single();
 if(detailPlacement(rightEmpty)==='right-page'){
  rightPage.innerHTML='<div class="page-detail">'+detailMarkup(m)+'</div>';
 }else{
  const panel=$b('#detailSide');if(!panel)return;
  panel.innerHTML='<div class="detail-top"><span class="detail-kicker">'+detailMeta(m)+'</span><button type="button" class="close" data-detail-close aria-label="'+t(mediaText('book.detailCloseAria','상세 닫기'))+'">×</button></div><div class="side-detail">'+detailMarkup(m,false)+'</div>';
  panel.hidden=false;
  if(narrow()){panel.style.top='';}
  else{
  // 카드가 놓인 페이지의 바깥쪽 여백에 세운다. 자리가 없으면 페이지 안쪽으로 붙인다.
  const page=card.closest('.page'),rect=card.getBoundingClientRect();
  const host=panel.offsetParent||document.body,hostRect=host.getBoundingClientRect();
  const pageRect=(page||host).getBoundingClientRect();
  const pw=panel.offsetWidth||280;
  const isLeft=!page||page.classList.contains('left');
  let left=isLeft?pageRect.left-hostRect.left-pw-14:pageRect.right-hostRect.left+14;
  if(left<0||left+pw>hostRect.width)left=Math.max(8,pageRect.left-hostRect.left+10);
  panel.style.left=left+'px';panel.style.right='auto';
  panel.style.top=Math.max(8,Math.round(rect.top-hostRect.top))+'px';
  }
 }
 if(detailAnchor&&detailAnchor!==card)detailAnchor.classList.remove('detail-open');
 detailAnchor=card;
 card.classList.add('detail-open');card.setAttribute('tabindex','-1');
 mountStageButton(m);
 // #2347: 반응 줄은 단추 줄(.detail-actions) 바로 아래 — 공용 한 벌을 쓴다.
 void import('/v41/detail-reactions.mjs').then(({mountDetailReactions})=>{
  const anchor=document.querySelector('.page-detail .detail-actions, #detailSide .detail-actions');
  if(anchor)mountDetailReactions({anchor,momentId:m.id});
 }).catch(()=>{});
}
const originalShowDetail=showDetail;
showDetail=function(id){
 if(!metadataFor(id)||!cardFor(id))return;
 const existing=history.state?.ltBookOverlay==='detailSide';
 if(!existing)recordBookOpen('detailSide');
 bookHistoryTransferring=true;
 try{originalShowDetail(id);
 const m=metadataFor(id);if(m){const view=titleViewFor(m);$b('#detailTitle').textContent=view.main;if(view.sub)$b('#detailTag').textContent+=' · ▶ '+view.sub;}
 setBookOpen($b('#detail'),false);
 const card=cardFor(id);
 if(card){placeDetail(id,card);card.classList.add('focused')}
 }finally{bookHistoryTransferring=false}
};
if(window.__TRACK59__)window.__TRACK59__.showDetail=showDetail;
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(document.querySelector('.lt-lightbox,#viewer.open,#branchModal.open,#archivePanel.open,#playback.open'))return;const panel=$b('#detailSide');if(panel&&!panel.hidden){e.preventDefault();closeDetail();}},true);
function mountBookPlayback(host, frame, videoId, watch, vertical = false) {
 // #2188: 카드가 들어오는 움직임·기울기 전환 중이면 재생 칸이 그 중간 크기(199.99998)로 재어진다.
 // 재생을 시작한 카드는 제자리에 앉힌 뒤 재생 칸을 그린다(영상 칸이 200px 아래로 줄지 않는다).
 host.classList.add('yt-playing');
 const {stage}=mountExpandControls(host,{
  url:watch,openUrl:watch,vertical,
  lightbox:(url,title,isVertical)=>window.LTMedia?.openLightbox(url,title,isVertical),
  restoreInline:(inline,stage)=>{
   if(document.querySelector('iframe.yt-frame'))return;
   stage.append(inline);
   monitorBookYoutubeFrame(inline,stage,videoId,watch);
  }
 });
 stage.append(frame);
 monitorBookYoutubeFrame(frame,stage,videoId,watch);
}
const coverTry=true; // #2017 채택: 표지 고르기 입구는 기본 기능이다.
function closeMomentMenu(){document.getElementById('momentMoreMenu')?.remove()}
function openMomentMenu(button){
 closeMomentMenu();
 const r=button.getBoundingClientRect(),menu=document.createElement('div');
 menu.id='momentMoreMenu';menu.className='moment-more-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',mediaText('book.momentMenuAria','이 순간 메뉴'));
 menu.innerHTML='<button type="button" role="menuitem" data-cover-this="'+t(button.dataset.momentMore)+'">'+t(mediaText('book.setAsCover','이 순간을 표지로'))+'</button>';
 document.body.append(menu);
 const x=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,r.right-menu.offsetWidth));let y=r.bottom+6;
 if(y+menu.offsetHeight>innerHeight-8)y=Math.max(8,r.top-menu.offsetHeight-6);
 menu.style.setProperty('--menu-x',x+'px');menu.style.setProperty('--menu-y',y+'px');
 menu.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();closeMomentMenu();button.focus()}});
 menu.querySelector('button')?.focus();
}
function playInline(yt,media){
 const start=Number(yt.dataset.ytStart||0),end=Number(yt.dataset.ytEnd||0);
 const url=(end>start)?(youtubeRangeEmbedUrl(yt.dataset.ytPlay,start,end,window.LT41_I18N?.getLang?.()||'')+'&autoplay=1'):embedUrl(yt.dataset.ytPlay,start,window.LT41_I18N?.getLang?.()||'');
 if(!url){if(media&&media.openUrl)window.open(media.openUrl,'_blank','noopener');return}
 const frame=document.createElement('iframe');frame.className='yt-frame'+(yt.dataset.ytVertical==='1'?' is-vertical':'');frame.src=url;frame.title=mediaText('book.youtubePlayTitle','YouTube 영상 재생');
 frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';frame.allowFullscreen=true;
 frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
 // 버튼은 썸네일 밖 아래 줄에 있다. 재생기는 이전과 같이 카드 본체를 대체한다.
 const host=yt.closest('.clipping');if(!host)return;
 // #833: 쇼츠는 재생 중 YouTube가 전체 화면 단추를 숨기므로 칸 모서리 단추로 크게 본다(안 되면 덮는 창).
 const watch=(media&&media.openUrl)?media.openUrl:('https://www.youtube.com/watch?v='+yt.dataset.ytPlay);
 const vertical=host.querySelector('.yt-play')?.dataset.ytVertical==='1';
 mountBookPlayback(host,frame,yt.dataset.ytPlay,watch,vertical);
 // #1920 17: 구간(또는 저장한 시작)부터 재생했으면 영상 처음부터 다시 볼 길을 둔다.
 if(start>0||end>start)host.insertAdjacentHTML('beforeend','<button type="button" class="yt-from-start" data-yt-from-start="'+t(yt.dataset.ytPlay)+'"'+(vertical?' data-yt-vertical="1"':'')+'>'+t(mediaText('media.playFromStart','처음부터 보기'))+'</button>');
}
// #791: 책 틱톡 칸 그 자리 재생 — 재생을 누른 뒤에만 틱톡 재생기 틀을 세로 칸에 넣는다. 짧은 주소는
// 서버 조회로 번호를 얻고, 구간 시작·끝은 저장 값을 지킨다. 오류면 썸네일 칸으로 되돌린다.
async function playTiktokInlineBook(btn,fromStart=false){
 const host=btn.closest('.clipping');if(!host)return;
 const box=host.querySelector('.yt-play.is-tiktok-vertical');if(!box||box.querySelector('iframe'))return;
 const start=fromStart?0:Number(btn.dataset.ltStart||0),end=fromStart?0:Number(btn.dataset.ltEnd||0);
 const savedImg=box.querySelector('img');
 const url=btn.dataset.ltTiktokUrl||box.dataset.ltTiktokUrl||'';
 btn.disabled=true;
 let mod;try{mod=await import('/v41/tiktok-player.mjs');}catch{btn.disabled=false;return;}
 if(!host.isConnected||!box.isConnected){btn.disabled=false;return;}
 let videoId=btn.dataset.ltTiktokPlay||box.dataset.ltTiktokPlay||'';
 if(!videoId){try{const found=await mod.fetchTiktokVideo(url);videoId=found?found.videoId:'';}catch{videoId='';}}
 const embed=mod.tiktokEmbedUrl(videoId);
 if(!embed){btn.disabled=false;return;}
 const frame=document.createElement('iframe');frame.className='yt-frame is-vertical';frame.src=embed;frame.title=mediaText('book.tiktokPlayTitle','TikTok 영상 재생');
 frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;
 frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
 box.replaceChildren(frame);
 const session=mod.bindTiktokFrame(frame,{start,end:end>start?end:0,onError:()=>{
  if(!frame.isConnected)return;
  session.destroy();
  if(savedImg)box.replaceChildren(savedImg);else box.replaceChildren();
  btn.disabled=false;
 }});
 const originalRemove=frame.remove.bind(frame);
 frame.remove=()=>{session.destroy();originalRemove();};
 btn.remove();
 if((start>0||end>start)&&!fromStart)host.insertAdjacentHTML('beforeend','<button type="button" class="yt-from-start" data-lt-tiktok-from-start data-lt-tiktok-play="'+t(videoId)+'" data-lt-tiktok-url="'+t(url)+'">'+t(mediaText('media.playFromStart','처음부터 보기'))+'</button>');
}
document.addEventListener('pointerdown',e=>{
 if(!isPrimaryButton(e))return;
 if(e.target.closest&&e.target.closest('[data-lt-title-edit]'))return;
 if(e.target.closest?.('[data-moment-more],#momentMoreMenu')){e.stopPropagation();return}
 const play=e.target.closest?.('button.media-play-btn[data-yt-play],button.media-play-btn[data-lt-tiktok-play-btn],[data-yt-from-start],[data-lt-tiktok-from-start]');
 if(!play||play.closest('.clipping')?.querySelector('.yt-play .lt-fallback-card'))return;
 // 누르는 동안에는 책 제스처로 전달하지 않고, 재생은 단추의 click에서 시작한다.
 e.stopPropagation();
},true);
document.addEventListener('click',e=>{
 if(!isPrimaryButton(e))return;
 const fromStart=e.target.closest?.('[data-yt-from-start]');
 if(fromStart){
  e.preventDefault();e.stopPropagation();
  // #1920 17: 구간 재생기가 떠 있는 채로 누르는 단추다. 예전에는 '재생기가 있으면 그만'이라 늘 아무 일도 없었다 —
  // 지금 재생기를 처음(0초)부터 도는 재생기로 바꾼다(mountBookPlayback이 칸을 통째로 갈아 끼워 이 단추도 함께 걷힌다).
  const host=fromStart.closest('.clipping');
  if(!host)return;
  const videoId=fromStart.dataset.ytFromStart,vertical=fromStart.dataset.ytVertical==='1';
  const frame=document.createElement('iframe');frame.className='yt-frame'+(vertical?' is-vertical':'');frame.src=embedUrl(videoId,0,window.LT41_I18N?.getLang?.()||'');frame.title=mediaText('book.youtubePlayTitle','YouTube 영상 재생');
  frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';frame.allowFullscreen=true;
  frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
  mountBookPlayback(host,frame,videoId,ytOpenUrl(videoId),vertical);
  return;
 }
 // #2017 시제품: 순간 ⋯ 메뉴. 메뉴 단추를 누르면 셸의 표지 고르기 창이 그 순간을 표지로 고른 채 열린다.
 const momentMore=e.target.closest?.('[data-moment-more]');
 if(momentMore){e.preventDefault();e.stopPropagation();openMomentMenu(momentMore);return}
 const coverPick=e.target.closest?.('[data-cover-this]');
 if(coverPick){e.preventDefault();e.stopPropagation();closeMomentMenu();let treeId='';try{treeId=parent.LT41?.tree?.id||''}catch{}if(treeId)postViewMessage({type:MSG.coverPick,treeId,momentId:coverPick.dataset.coverThis});return}
 if(!e.target.closest?.('#momentMoreMenu'))closeMomentMenu();
 const noteMore=e.target.closest&&e.target.closest('[data-note-more]');
 if(noteMore){e.preventDefault();e.stopPropagation();const wrap=noteMore.closest('.moment-note-wrap');if(wrap){const open=wrap.classList.toggle('is-open');noteMore.textContent=open?mediaText('tree.fold','접기'):mediaText('shelf.findMore','더 보기');noteMore.setAttribute('aria-expanded',String(open));}return}
 if(e.target.closest&&e.target.closest('[data-lt-title-edit]'))return;
 // #393 2: 크게 보기 — 어두운 깔개 위 화면 가운데 크게(세로 높이 가득·가로 폭 가득). 바깥 클릭·Esc로 책 복귀.
 const expand=e.target.closest('[data-yt-expand]');
 if(expand){e.preventDefault();e.stopPropagation();const m=metadataFor(expand.dataset.ytExpand);
  if(m&&m.url&&window.LTMedia&&LTMedia.openLightbox)LTMedia.openLightbox(m.url,titleViewFor(m).main,LTMedia.verticalVideo(m.url,m.mediaMetadata),{startSeconds:m.startSeconds,endSeconds:m.endSeconds,thumbnail:m.mediaMetadata?.thumbnail||m.mediaMetadata?.thumbnailUrl||''});return}
 const storyFirst=e.target.closest&&e.target.closest('[data-story-end-first]');
 if(storyFirst){e.preventDefault();e.stopPropagation();goTo(0);return}
 const next=e.target.closest('[data-next-moment]');
 if(next){if(LTDEMO.readOnly)return;e.preventDefault();e.stopPropagation();requestNextMoment(next.dataset.nextMoment||selectedMomentId);return}
 // #393 5: 마지막 장의 다른 트리 표지 — 셸이 이미 듣고 있는 lt41-open-book(view-navigation의 openBook)으로 그 트리 책으로 간다.
 const openTree=e.target.closest('[data-open-tree]');
 if(openTree){e.preventDefault();e.stopPropagation();const momentId=openTree.dataset.openMoment,treeId=openTree.dataset.openTree;if(momentId&&treeId)LTDEMO.openBook(momentId,treeId);return}
 /* 1. YouTube 그 자리 재생: 누른 뒤에만 iframe을 만든다(시작 시점 반영, referrerpolicy 엄격). */
 const yt=e.target.closest('button.media-play-btn[data-yt-play]');
 if(yt){if(yt.closest('.clipping')?.querySelector('.yt-play .lt-fallback-card'))return;e.preventDefault();e.stopPropagation();if(!yt.closest('.clipping')||yt.closest('.clipping').querySelector('iframe.yt-frame'))return;
  const start=Number(yt.dataset.ytStart||0);
  const watch=ytOpenUrl(yt.dataset.ytPlay)+(start?'&t='+start:'');
  playInline(yt,{openUrl:watch});return}
 // #791: 틱톡 그 자리 재생과 처음부터 보기 — 유튜브와 같은 줄에서 시작한다.
 const ttFromStart=e.target.closest('[data-lt-tiktok-from-start]');
 if(ttFromStart){e.preventDefault();e.stopPropagation();const host=ttFromStart.closest('.clipping');const box=host?.querySelector('.yt-play.is-tiktok-vertical');if(host&&box){box.querySelector('iframe')?.remove();playTiktokInlineBook(ttFromStart,true);}return}
 const ttPlay=e.target.closest('button.media-play-btn[data-lt-tiktok-play-btn]');
 if(ttPlay){e.preventDefault();e.stopPropagation();if(ttPlay.closest('.clipping')){ttPlay.closest('.clipping').querySelector('.yt-play.is-tiktok-vertical')?.querySelector('iframe')?null:playTiktokInlineBook(ttPlay);}return}
 /* 책 글자 다듬기(261116) ③: 잘린 제목은 누르면 펼침·다시 누르면 접힌다(✎ 고치기는 그대로). 폰의 길게 누름(0.42초)은
    돋보기에 배정돼 있으므로 누름(탭)에 배정해 충돌이 없다. 펼침은 읽는 동작 — 단추가 있는 책(내 기록)에서만 온다. */
 const titleBtn=e.target.closest&&e.target.closest('.moment-title-button');
 const readOnlyTitle=titleBtn?.hasAttribute('data-title-view');
 const clippedTitle=titleBtn&&(titleBtn.dataset.titleClipped==='true'||titleBtn.scrollHeight>titleBtn.clientHeight+1);
 if(titleBtn&&(titleBtn.classList.contains('title-open')||clippedTitle)){e.preventDefault();e.stopPropagation();
  const titleOpen=!titleBtn.classList.contains('title-open');
  const titleId=titleBtn.dataset.titleView||titleBtn.dataset.titleEdit||'';
  if(titleOpen)openTitles.add(titleId);else openTitles.delete(titleId);
  titleBtn.classList.toggle('title-open',titleOpen);
  titleBtn.setAttribute('aria-expanded',String(titleOpen));
  titleBtn.setAttribute('aria-label',titleOpen?mediaText('book.titleCollapseAria','제목 접기: {title}',{title:titleBtn.textContent}):readOnlyTitle?mediaText('book.titleExpandAria','전체 제목 보기: {title}',{title:titleBtn.textContent}):mediaText('book.titleEditAria','제목 고치기: {title}',{title:titleBtn.textContent}));
  if(readOnlyTitle&&titleOpen)requestAnimationFrame(()=>titleBtn.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'}));
  return}
 const edit=e.target.closest('[data-title-edit],[data-note-edit]');
 if(edit){if(LTDEMO.readOnly)return;e.preventDefault();e.stopPropagation();const id=edit.dataset.titleEdit||edit.dataset.noteEdit||'';if(window.parent===window){toast(mediaText('book.editMomentOnlyTree','이 순간 고치기는 러브트리 화면에서 열 수 있어요'));return}
  if(!postViewMessage({type:MSG.select,id}))return;
  window.parent.postMessage({type:MSG.write,mode:'edit',momentId:id},location.origin);return}
 if(e.target.closest('[data-detail-viewer]')){e.preventDefault();/* #2087: 누른 단추를 그대로 넘겨 닫을 때 초점이 돌아올 자리를 남긴다. */openViewer(e.target.closest('[data-detail-viewer]'));return}
 // #327 2부: 옮기기는 셸 정리 창이 맡는다(여기는 요청만 보낸다).
 const move=e.target.closest('[data-detail-move]');
 if(move){e.preventDefault();e.stopPropagation();parent.postMessage({type:MSG.move,momentId:move.dataset.detailMove},location.origin);return}
 if(e.target.closest('[data-detail-index]')){e.preventDefault();openArchive();return}
 if(e.target.closest('[data-detail-close]')){e.preventDefault();closeDetail();return}
},true);
/* #800: 모든 순간 카드는 정보 줄 → 제목 → 메모 순서로 한 번만 그린다. */
/* 책 글자 다듬기(261116) ③: 펼쳐 둔 제목은 다시 그리기(꼬리표 준비·설정 메시지·보기 바꾸기)에 유지한다 —
   버튼을 다시 그리면 클래스가 지워져 첫 누름이 무시된 것처럼 보였다(390 실측: 누름 70ms 뒤 노드 교체 확인). */
const openTitles=new Set();
function paintTitle(m){
 const source=rawBookMoment(m.id);
 const view=titleViewFor(source||m);
 const parts={main:view.main,note:view.note,media:view.sub};
 const noteText=source?String(source.memo??'').trim():parts.note;
 parts.note=noteText;
 const hands=editAffordances({readOnly:!LTDEMO.writable,synthetic:!!m.synthetic,hasTitle:!!parts.main,hasNote:!!parts.note});
 const date=m.date?formatDisplayDate(m.date,ltDateStyle()):'';
 const range=formatRange(m.startSeconds,m.endSeconds);
 const metaText=[date,range,m.emotion,importLabel(m.importedFrom)].filter(value=>String(value||'').trim()).map(t).join(' · ');
 const edit=LTDEMO.writable&&!m.synthetic?'<button type="button" class="moment-edit" data-title-edit="'+t(m.id)+'"><span aria-hidden="true">✎</span> '+t(mediaText('book.editBtn','고치기'))+'</button>':'';
 // #2017 채택: 보고 있는 쪽(순간)의 ⋯ 메뉴 — '이 순간을 표지로'. 내 트리(쓸 수 있는 기록)의 영상 순간에만 둔다.
 const more=coverTry&&LTDEMO.writable&&!m.synthetic&&/youtu/i.test(String(m.url||''))?'<button type="button" class="moment-more" data-moment-more="'+t(m.id)+'" aria-label="'+t(mediaText('book.momentMenuAria','이 순간 메뉴'))+'" aria-haspopup="menu">⋯</button>':'';
 const meta='<div class="moment-meta"><span class="moment-meta-copy">'+metaText+'</span>'+edit+more+'</div>';
 /* #635: 유튜브 제목이 사용자 제목과 같으면(앞뒤 공백·대소문자 무시) '▶ 제목' 줄은 두 번 보이지 않게 감춘다. */
 const mainText=String(parts.main||'').trim(),mediaTitle=String(parts.media||'').trim(),mediaDup=!!mainText&&(mediaTitle.toLowerCase()===mainText.toLowerCase()||mediaTitle.toLowerCase().startsWith(mainText.toLowerCase()));
 const sub=mediaTitle&&!mediaDup?'<p class="video-title">▶ '+t(parts.media)+'</p>':'';
 const guestTitle=LTDEMO.readOnly&&!m.synthetic;
 const expandedTitle=openTitles.has(m.id);
 const titleLabelKey=expandedTitle?'book.titleCollapseAria':'book.titleEditAria';
 const titleLabelKo=expandedTitle?'제목 접기: {title}':'제목 고치기: {title}';
 const heading=parts.main?(hands.title
  ?'<div class="moment-heading"><button type="button" class="moment-title-button'+(expandedTitle?' title-open':'')+'" data-title-edit="'+t(m.id)+'" aria-label="'+t(mediaText(titleLabelKey,titleLabelKo,{title:parts.main}))+'"'+(expandedTitle?' aria-expanded="true"':'')+'>'+t(parts.main)+'</button></div>'
  :guestTitle?'<h3 class="guest-title-candidate" data-title-view="'+t(m.id)+'">'+t(parts.main)+'</h3>'
  :'<h3>'+t(parts.main)+'</h3>'):'';
 /* #537: 마음 한마디가 비었을 때 '이 순간에 남기고 싶은 마음을 적어 보세요…' 안내를 내용처럼 그리지 않는다.
    (감상 화면에서 안내 글과 실제 마음이 같은 모양이라 내용으로 읽혔다 — 비면 아무것도 그리지 않는다.) */
 const note=noteText?'<div class="moment-note-wrap"><p class="moment-note">'+t(noteText)+'</p>'+(noteText.length>96?'<button type="button" class="moment-note-more" data-note-more aria-expanded="false">'+t(mediaText('shelf.findMore','더 보기'))+'</button>':'')+'</div>':'';
 /* #627: 책 쪽(카드)에도 확정된 꾀리표를 1~3개 작게 보인다(노래 → 멤버 → 무대 순서). 유튜브·링크 쪽은
    book-extra의 momentContent가 paintTitle로 제목 줄을 다시 그리므로 여기에 함께 그린다. 꾀리표가 없으면
    아무것도 더하지 않는다(원본 모양 보존). LTTagLine이 늦게 도착하면 빈 채로 지나가고 다음 그리기에서 붙는다. */
 const tagChips=(window.LTTagLine&&source)?(window.LTTagLine.cardTags(source.keywords||[])||[]):[];
 const tagRow=tagChips.length?'<div class="chips">'+tagChips.map(k=>'<span class="chip lt-tag-chip">'+t(k.value)+'</span>').join('')+'</div>':'';
 /* #2227: 쪽 아래 빈 곳에 '이 순간의 이야기' 칸을 둔다(사진 칸 → 제목 묶음 → 이야기 칸 순서).
    메모가 있으면 명조 계열 기울임으로 적고, 그 아래 꼬리표 작은 칩을 둔다.
    메모가 없으면 내 책에서만 흐린 '이 순간에 한마디 적기'(누르면 고치기와 같은 곳)를 두고,
    손님 책은 칸을 비워 둔다(#537: 안내 글을 내용처럼 그리지 않는다). 동반(합성) 쪽은 원본 모양을 유지한다. */
 const canWrite=!LTDEMO.readOnly&&!m.synthetic;
 const storyInvite=canWrite?'<button type="button" class="moment-story-empty" data-title-edit="'+t(m.id)+'">'+t(mediaText('book.writeNoteInvite','이 순간에 한마디 적기'))+'</button>':'';
 const memoryNotes=(Array.isArray(m.memoryNotes)&&m.memoryNotes.length?m.memoryNotes:Array.isArray(source?.memoryNotes)?source.memoryNotes:[]).filter(item=>item?.date&&String(item.text||'').trim()).slice(-3);
 const memoryHtml=memoryNotes.length?'<div class="memory-notes"><p class="memory-notes-title">'+t(mediaText('book.memoryNotes','다시 남긴 마음'))+'</p><ul>'+memoryNotes.map(item=>'<li><time datetime="'+t(item.date)+'">'+t(formatDisplayDate(item.date,ltDateStyle()))+'</time>'+t(String(item.text).trim())+'</li>').join('')+'</ul></div>':'';
 const story='<div class="moment-story">'+(note||storyInvite)+memoryHtml+tagRow+'</div>';
 // Public counts belong to public books only; private cards retain their original markup.
 return '<div class="moment-title">'+meta+heading+sub+story+'</div>'+
  (!m.synthetic&&m.id&&visibleShareId()?'<div class="lt-same-moment-book-slot" data-moment-id="'+t(m.id)+'"></div>':'');
}
// The public count slot follows the title as a sibling. Every repaint (two-page and single-page,
// phone included) replaces that old slot together with its title, so slots never stack up.
function repaintTitle(old,m){
 if(old.nextElementSibling?.classList.contains('lt-same-moment-book-slot'))old.nextElementSibling.remove();
 old.outerHTML=paintTitle(m);
}
/* 3. 한 페이지에 다 들어오게 + 1. YouTube는 그 자리에서 재생(누르기 전 외부 요청 0). */
function localThumb(m){const src=String(m.image||'');if(src.startsWith('data:image/'))return src;if(src.startsWith('/api/media/'))return src;return ''}
/* #1030: 같은 영상(videoId)은 책 전체에서 하나의 세로 판정을 쓴다.
   주소가 /shorts/인 순간과 watch인 순간이 섞여 있으면 한 쪽만 세로로 잡히고 다른 쪽은 가로 칸이 됐다.
   여기서는 새 판정 없이 이미 있는 LTMedia.verticalVideo 결과만 videoId별로 묶는다(새 판정 함수는 만들지 않는다). */
/* #1871: 쪽을 그릴 때마다 책 전체 순간을 훑지 않는다(순간 3000개에서 쪽 하나마다 0.2초). 같은 영상별 순간 목록은 자료가 바뀔 때만
   (LTDEMO.dataVersion) 한 번 만들고, 세로 판정은 부를 때마다 그 영상의 순간들만 새로 본다 — 실측 결과가 나중에 바뀌어도 그대로 따라간다. */
let verticalIndex=null,verticalIndexVersion=-1,verticalIndexSize=-1;
function sharedVerticalIndex(){
 const moments=LTDEMO.moments||[],version=LTDEMO.dataVersion|0;
 if(verticalIndex&&verticalIndexVersion===version&&verticalIndexSize===moments.length)return verticalIndex;
 const byId=new Map();
 for(const m of moments){
  const info=window.LTMedia?.describe?.(m.url||m.externalUrl||'');
  if(info?.kind!=='youtube')continue;
  const list=byId.get(info.videoId);
  if(list)list.push(m);else byId.set(info.videoId,[m]);
 }
 verticalIndex=byId;verticalIndexVersion=version;verticalIndexSize=moments.length;
 return byId;
}
function sharedVertical(videoId){
 const list=sharedVerticalIndex().get(videoId);
 if(!list)return undefined;
 let any=false;
 for(const m of list)if(window.LTMedia?.verticalVideo?.(m.url||m.externalUrl||'',m.mediaMetadata))any=true;
 return any;
}
const originalMomentContent=momentContent;
momentContent=function(m,compact=false){
 const safe=withoutAutoTitle(m);
 const writableBook=!!LTDEMO.writable;
 if(safe.url&&window.LTMedia&&LTMedia.describe){
  const media=LTMedia.describe(safe.url);
  const ctx=(typeof LTMedia.currentContext==='function')?LTMedia.currentContext():{source:'',owned:false};
  if(media.kind==='youtube'){
   // #327 1부: 내 기록(서버·로그인 소유자)은 썸네일을 처음부터 보여 준다(판정은 media-preview 의
   // autoLoadMedia 한 함수). #635 PR B(대표 결정): 감상 화면의 영상 칸은 빈 크림 상자였다 — 보관된 썸네일을
   // 먼저 보이게 한다(재생 임베드는 여전히 누르기 전까지 없다). 썸네일이 없거나 깨지면 #393 내려가기 틀로
   // 제목 글 카드가 된다(회색·빈 상자 금지). 보관 썸네일(data:·/api/media/)이 있으면 그것이 먼저다.
   const thumb=localThumb(safe);
    // #1030: 같은 영상은 펼침면·한 장 보기·넘기는 면 모두에서 같은 판정을 쓴다.
    const vertical=sharedVertical(media.videoId)??LTMedia.verticalVideo(safe.url,safe.mediaMetadata);
   const defaultThumb=vertical?LTMedia.youtubeThumbUrl(media.videoId,true):media.loadUrl;
   const candidates=thumbnailCandidates(m,{vertical,autoLoad:true});
   const remoteThumb=candidates[0]||defaultThumb;
   const thumbFallback=thumbFallbackAttrs(m,{candidates:candidates.length?candidates:[remoteThumb],vertical,writable:writableBook,videoUnavailable:true,variant:'book',momentId:safe.id});
   // #1920 17: 재생 구간은 순간에 저장한 시작·끝을 먼저 쓴다(주소의 t= 는 저장한 시작이 없을 때만). 예전에는 주소의 시작만 읽어
   // 주소에 t= 없이 구간을 저장한 순간이 처음(0초)부터 재생됐다.
   const range=rangeFields({startSeconds:m.startSeconds,endSeconds:m.endSeconds},safe.url);
   const playStart=Number.isSafeInteger(range.startSeconds)?range.startSeconds:(Number(media.startSeconds)||0);
   const playEnd=Number.isSafeInteger(range.endSeconds)&&range.endSeconds>playStart?range.endSeconds:'';
   // #584: 단추 이름을 '▶ 재생'으로 줄인다. 시작 시점이 있으면 '▶ 재생 · 시작 1:23'.
   const label=playStart?mediaText('media.playStartLabel', '▶ 재생 · 시작 {time}', { time: formatTimecode(playStart) }):mediaText('media.playLabel', '▶ 재생');
   /* #635 PR B: 재생 전 칸이 빈 크림 상자(yt-placeholder)였다 — 감상에서 특히 티가 났다.
      보관된 썸네일(data:·/api/media/)을 먼저 보이고, 없으면 유튜브 보관 썸네일을 부른다(#635 PR B 대표 결정 —
      재생 임베드가 아니라 썸네일 <img> 하나다). 어느 쪽이든 깨지면 #393 내려가기 틀로 제목 글 카드가 된다 —
      빈 상자는 이제 어디에도 나오지 않는다. */
   const face='<img src="'+t(remoteThumb)+'" alt="'+t(safe.title||mediaText('media.youtubeThumbAlt', 'YouTube 영상 썸네일'))+'"'+thumbFallback+' referrerpolicy="no-referrer" loading="lazy" decoding="async">';
   // YouTube 출처는 링크 한 곳에만 남긴다.
   const piece='<div class="clipping moment" data-moment="'+t(safe.id)+'">'+
    '<div class="yt-play'+(vertical?' is-vertical':'')+(vertical&&!thumb?' is-remote-vertical':'')+'"'+' data-lt-thumb-host data-yt-play="'+t(media.videoId)+'" data-yt-start="'+t(playStart)+'" data-yt-end="'+t(playEnd)+'"'+(vertical?' data-yt-vertical="1"':'')+'>'+
    face+
    '</div>'+
    '<div class="media-links"><a class="media-source-link" href="'+t(media.openUrl)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">YouTube ↗</a>'+
    '<button type="button" class="media-play-btn" aria-label="'+t(label)+'" data-yt-play="'+t(media.videoId)+'" data-yt-start="'+t(playStart)+'" data-yt-end="'+t(playEnd)+'">'+t(label)+'</button>'+
    '<button type="button" data-yt-expand="'+t(safe.id)+'">'+t(mediaText('board.openLarge', '크게 보기'))+'</button></div></div>';
   return piece+paintTitle(safe);
  }
  if(media.kind==='tiktok'){
   // #791: 책에서는 유튜브 순간과 같은 모양(세로 칸·아래 줄·제목)으로 그린다. 저장된 썸네일(oEmbed)이
   // 있을 때만 이 모양이고, 없으면 아래 공용 미리보기의 틱톡 링크 상자로 물러난다.
   const storedId=/^\d{19}$/.test(String(safe.videoId||''))&&safe.platform==='tiktok'?String(safe.videoId):'';
   const videoId=media.videoId||storedId||'';
   const candidates=thumbnailCandidates(m,{vertical:true,autoLoad:true});
   const thumb=candidates[0]||'';
   if(thumb){
    const range=rangeFields({startSeconds:m.startSeconds,endSeconds:m.endSeconds},safe.url);
    const playStart=Number.isSafeInteger(range.startSeconds)?range.startSeconds:0;
    const playEnd=Number.isSafeInteger(range.endSeconds)&&range.endSeconds>playStart?range.endSeconds:'';
    const label=playStart?mediaText('media.playStartLabel', '▶ 재생 · 시작 {time}', { time: formatTimecode(playStart) }):mediaText('media.playLabel', '▶ 재생');
    const thumbFallback=thumbFallbackAttrs(m,{candidates,vertical:true,writable:writableBook,videoUnavailable:true,variant:'book',momentId:safe.id});
    const face='<img src="'+t(thumb)+'" alt="'+t(safe.title||mediaText('media.tiktokThumbAlt', 'TikTok 영상 썸네일'))+'"'+thumbFallback+' referrerpolicy="no-referrer" loading="lazy" decoding="async">';
    const piece='<div class="clipping moment" data-moment="'+t(safe.id)+'">'+
     '<div class="yt-play is-vertical is-tiktok-vertical" data-lt-thumb-host data-lt-tiktok-play="'+t(videoId)+'" data-lt-tiktok-url="'+t(safe.url)+'" data-lt-start="'+t(playStart)+'" data-lt-end="'+t(playEnd)+'">'+
     face+
     '</div>'+
     '<div class="media-links"><a class="media-source-link" href="'+t(media.openUrl||safe.url)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">TikTok ↗</a>'+
     '<button type="button" class="media-play-btn" aria-label="'+t(label)+'" data-lt-tiktok-play-btn data-lt-tiktok-play="'+t(videoId)+'" data-lt-tiktok-url="'+t(safe.url)+'" data-lt-start="'+t(playStart)+'" data-lt-end="'+t(playEnd)+'">'+t(label)+'</button>'+
     '<button type="button" data-yt-expand="'+t(safe.id)+'">'+t(mediaText('board.openLarge', '크게 보기'))+'</button></div></div>';
    return piece+paintTitle(safe);
   }
  }
  if(media.kind==='link'&&!localThumb(safe)&&LTMedia.autoLoadMedia(ctx.source,ctx.owned)){
   const piece='<div class="clipping moment" data-moment="'+t(safe.id)+'">'+
    fallbackCardMarkup(m,{writable:writableBook,videoUnavailable:false,variant:'book',momentId:safe.id})+
    '<div class="media-source"><a class="media-source-link" href="'+t(media.openUrl)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+t(mediaText('tree.panel.source', '원본 링크 열기')+' ↗')+'</a></div></div>';
   return piece+paintTitle(safe);
  }
 }
 if(safe.synthetic)return originalMomentContent(safe,compact);
 if(!safe.url&&!safe.image&&['memo','note','text','letter','archive'].includes(String(safe.kind||''))){
  return '<div class="book-card-moment moment" data-moment="'+t(safe.id)+'">'+paintTitle(safe)+'</div>';
 }
 const template=document.createElement('template');
 template.innerHTML=originalMomentContent(safe,compact);
 template.content.querySelector('.moment-title')?.remove();
 const piece=template.content.querySelector('.moment[data-moment]');
 if(!piece)return template.innerHTML+paintTitle(safe);
 const hasVisual=!!piece.querySelector('img,video,iframe,.lt-media,.lt-fallback-card,.collage,.ticket');
 piece.querySelectorAll(':scope > h2,:scope > p,:scope > .photo-caption').forEach(node=>node.remove());
 if(!hasVisual)return '<div class="book-card-moment moment" data-moment="'+t(safe.id)+'">'+paintTitle(safe)+'</div>';
 return template.innerHTML+paintTitle(safe);
};
/* 8. 가운데 머리 표시는 CSS로 지우고, 4. 오른쪽 빈 페이지 문구·버튼을 여기서 만든다. */
const originalRenderSpread=renderSpread;
let renderedDateStyle=null,dateStyleMessages=0; // #1871: 마지막으로 쪽을 그릴 때 쓴 날짜 표기, 셸이 보낸 날짜 표기 알림 수
renderSpread=function(idx,focusId=null,land=true){
 /* #1468: 넘기는 동안에는 book.js가 다시 그리지 않고 false를 돌려준다 — 덧그리기도 하지 않는다(미뤄 둔 요청은 넘김이 끝난 뒤 다시 온다). */
 if(!LTDEMO.moments.length)return false;
 // #1920(#1930): 마지막 순간(오른쪽 쪽이 빈 쪽)의 상세는 오른쪽 쪽 안에 그려진다. 같은 쪽을 다시 그리면(셸이 뜬 뒤 1.6초에 다시 보내는 날짜 표기 알림 등)
 // 그 상세가 '다음 순간' 안내로 덮여 사라졌다 — 다시 그린 뒤 같은 상세를 같은 자리에 다시 놓는다(옆 판 상세는 쪽 밖이라 그대로 남는다).
 const keepPageDetail=!land&&idx===current&&!!rightPage.querySelector('.page-detail')&&!!selectedMomentId;
 // #2049: 같은 쪽을 다시 그릴 때 초점을 받은 카드의 새 요소를 찾는다. 다른 단추로 옮긴 초점은 건드리지 않는다.
 const active=document.activeElement,activeId=active?.dataset?.moment;
 const keepCardFocus=!land&&idx===current&&!keepPageDetail&&$b('#detailSide')?.hidden&&activeId&&cardFor(activeId)===active;
 if(originalRenderSpread(idx,focusId,land)===false)return;
 renderedDateStyle=ltDateStyle();
 // #584: 주소·정보만으로 세로를 못 정한 YouTube 칸을 썸네일 실측으로 올려 고친다.
 //   공유·예시 화면은 누르기 전 외부 요청 0 규칙(#327)을 유지하기 위해 내 기록일 때만 본다.
 if(window.LTMedia?.upgradeVerticals){const ctx=(typeof LTMedia.currentContext==='function')?LTMedia.currentContext():{source:'',owned:false};if(LTMedia.autoLoadMedia(ctx.source,ctx.owned))LTMedia.upgradeVerticals(document);}
 // #537: 한 장은 순간 하나가 한 쪽 전체다 — 그 순간의 제목 한 벌만 다시 그리고, 두 장은 지금처럼 양쪽 페이지를 고친다.
 const one=single()?momentAtPos(current):null;
 if(one){
  const host=narrow()?mobileContent:rightPage;
  const old=host.querySelector('.moment-title');if(old&&!one.synthetic)repaintTitle(old,one);
  /* 마지막 순간 뒤의 '다음 순간' 안내는 그 순간 글 아래에 이어 붙인다(쪽을 덮지 않는다).
     안내를 쪽 위에 겹쳐 놓으면 그 순간의 카드·단추를 가린다 — 순간 내용 상자 안 끝에 놓는다. */
  const spread=currentSpread();
  if(current===pageCount()-1){
   /* #2348: 한 장에서는 마지막 순간 글 아래에 이야기 끝을 두고, 다음 순간 추가 칸이 붙는 경우 그 칸 위에 둔다. */
   appendStoryEnd(host);
   if(spread?.right?.synthetic){
   /* #635: 감상 화면(공유·예시)에서는 '다음 이야기' 안내 자체를 감춘다 — 남의 트리를 보는 사람에게
      다음 순간을 남기라는 말은 맞지 않다. 내 트리에서는 값이 비면 안내 문장+단추를 그대로 둔다. */
   if(!LTDEMO.readOnly){
    const flow=host.querySelector('.page-content')||host;
    flow.insertAdjacentHTML('beforeend','<div class="next-page"><div><b>'+t(mediaText('book.nextPageCopy',NEXT_PAGE_COPY))+'</b></div><button type="button" data-next-moment="'+t(one.id)+'">'+t(mediaText('book.nextPageAction',NEXT_PAGE_ACTION))+'</button>'+otherTreesBlock()+'</div>');
    try{window.__TRACK59__?.rejudgeOverflow?.()}catch{}
   }
   }
  }
 }else{
  for(const [host,side] of [[leftPage,'left'],[rightPage,'right']]){
   const m=SPREADS[current][side];if(!m||m.synthetic)continue;
   const old=host.querySelector('.moment-title');
   if(old)repaintTitle(old,m);
  }
  const right=SPREADS[current].right;
  if(right&&right.synthetic){
   /* #2348: 합성 빈 오른쪽 쪽 가운데에 이야기 끝을 두고, 내 책이면 기존 안내·단추를 그 아래에 그대로 둔다. */
   rightPage.innerHTML=LTDEMO.readOnly
    ?'<div class="story-end-page">'+storyEndMarkup()+'</div>'
    :'<div class="next-page">'+storyEndMarkup()+'<div><b>'+t(mediaText('book.nextPageCopy',NEXT_PAGE_COPY))+'</b></div><button type="button" data-next-moment="'+t(SPREADS[current].left.id)+'">'+t(mediaText('book.nextPageAction',NEXT_PAGE_ACTION))+'</button>'+otherTreesBlock()+'</div>';
  }else if(current===pageCount()-1){
   /* #2348: 두 장 짝수의 마지막은 마지막 순간 글 아래에 작은 이야기 끝 표시를 둔다. */
   appendStoryEnd(rightPage);
  }
 }
 if(keepPageDetail&&!single()&&currentSpread()?.right?.synthetic){const card=cardFor(selectedMomentId);if(card&&metadataFor(selectedMomentId))placeDetail(selectedMomentId,card);}
 paintLensButton();
 mountBookAppeals();
 if(keepCardFocus&&!active.isConnected&&document.activeElement===document.body)focusBookCard(activeId);
};
/* 연결 한마디는 두 페이지의 가운데에 둔다. 빈 관계는 입력 버튼으로, 저장된 관계는 다시 편집할 수 있는 문장으로 보인다. */
const STORY_TIP_KEY='lt41.tips.bookStory';
let storyTipOpen=false,storyRequest=null;
try{storyTipOpen=!LTDEMO.readOnly&&LTDEMO.moments.length>=2&&localStorage.getItem(STORY_TIP_KEY)!=='1';if(storyTipOpen)localStorage.setItem(STORY_TIP_KEY,'1')}catch{storyTipOpen=!LTDEMO.readOnly&&LTDEMO.moments.length>=2}
function storyTipMarkup(){return !LTDEMO.readOnly&&storyTipOpen?'<div class="story-tip" role="note"><span>'+t(mediaText('book.storyTip','두 순간 사이에 한마디를 남기면, 책이 이야기처럼 이어져요. 안 적어도 괜찮아요.'))+'</span><button type="button" data-story-tip-dismiss>'+t(mediaText('book.storyTipDismiss','알겠어요'))+'</button></div>':''}
updateConnectionSummary=function(id){
 const next=nextMomentOf(id),host=$b('#whyMargin'),tipHost=$b('#storyTipHost'),momentId=String(id||'');
 if(!host)return;
 const tip=storyTipMarkup();
 /* #875: 안내 말풍선은 책 바깥 아래 host로 — 책 안에 두면 오른쪽 페이지 아래 글을 가린다. */
 if(tipHost){if(tip){tipHost.hidden=false;tipHost.innerHTML=tip}else{tipHost.hidden=true;tipHost.replaceChildren()}}
 let action='';
 if(next){
  const reason=String(next.reason||'').trim();
  if(LTDEMO.writable){
   const label=reason?'→ '+reason:'＋ '+mediaText('tree.panel.whyInput','두 순간을 잇는 한마디');
   action='<button type="button" class="story-action" data-story-open data-from-moment="'+t(momentId)+'" data-to-moment="'+t(next.id)+'">'+t(label)+'</button>';
  }else if(reason){action='<span class="story-action story-readonly">→ '+t(reason)+'</span>'}
 }
 if(!action){host.hidden=true;host.replaceChildren();return}
 host.hidden=false;
 host.innerHTML='<div class="story-action-wrap">'+action+'</div>';
};
function openStoryEditor(fromMomentId,toMomentId,initial=''){
 const host=$b('#whyMargin');if(!host)return;
 /* #875: 안내는 책 바깥 아래 host로, 편집 칸은 지금 자리(#800)에 둔다. */
 const tip=storyTipMarkup(),tipHost=$b('#storyTipHost');
 if(tipHost){if(tip){tipHost.hidden=false;tipHost.innerHTML=tip}else{tipHost.hidden=true;tipHost.replaceChildren()}}
 host.innerHTML='<form class="story-editor" data-story-form data-from-moment="'+t(fromMomentId)+'" data-to-moment="'+t(toMomentId)+'"><input name="relation" maxlength="100" aria-label="'+t(mediaText('tree.panel.whyInput','두 순간을 잇는 한마디'))+'" placeholder="'+t(mediaText('tree.panel.whyInput','두 순간을 잇는 한마디'))+'" value="'+t(initial)+'"><button type="submit">'+t(mediaText('tree.panel.whySave','저장'))+'</button><button type="button" data-story-cancel>'+t(mediaText('tree.panel.whyCancel','취소'))+'</button></form>';
 host.hidden=false;
 const input=host.querySelector('input[name="relation"]');input?.focus();
}
document.addEventListener('click',e=>{
 const dismiss=e.target.closest?.('[data-story-tip-dismiss]');
 if(dismiss){e.preventDefault();storyTipOpen=false;try{localStorage.setItem(STORY_TIP_KEY,'1')}catch{}updateConnectionSummary(LTDEMO.get());return}
 const open=e.target.closest?.('[data-story-open]');
 if(open){e.preventDefault();e.stopPropagation();const child=LTDEMO.moments.find(item=>item.id===open.dataset.toMoment);openStoryEditor(open.dataset.fromMoment||'',open.dataset.toMoment||'',child?.relation||'');return}
 const cancel=e.target.closest?.('[data-story-cancel]');
 if(cancel){e.preventDefault();updateConnectionSummary(cancel.closest('[data-story-form]')?.dataset.fromMoment||LTDEMO.get());return}
},true);
document.addEventListener('submit',e=>{
 const form=e.target.closest?.('[data-story-form]');if(!form)return;
 e.preventDefault();
 if(!LTDEMO.writable||window.parent===window){toast(mediaText('book.cantSaveHere','저장할 수 없는 화면이에요.'));return}
 const input=form.querySelector('input[name="relation"]'),relation=String(input?.value||'').trim();
 if(relation.length>100){toast(mediaText('tree.panel.whyTooLong','한마디는 100자까지 적을 수 있어요.'));return}
 const fromMomentId=form.dataset.fromMoment||'',momentId=form.dataset.toMoment||'',child=LTDEMO.moments.find(item=>item.id===momentId);
 if(!child||child.parentId!==fromMomentId){toast(mediaText('book.storyTargetMissing','이어진 순간을 찾지 못했어요.'));return}
 storyRequest={treeId:LTDEMO.treeId,fromMomentId,momentId};
 const save=form.querySelector('button[type="submit"]');if(save)save.disabled=true;
 window.parent.postMessage({type:MSG.storySave,treeId:LTDEMO.treeId,fromMomentId,momentId,relation},location.origin);
},true);
addEventListener('message',event=>{
 const data=event.data;
 if(!isShellMessage(event)||data?.type!==MSG.storySaved||!storyRequest)return;
 if(data.treeId!==storyRequest.treeId||data.fromMomentId!==storyRequest.fromMomentId||data.momentId!==storyRequest.momentId)return;
 const request=storyRequest;storyRequest=null;
 if(!data.ok){toast(data.error||mediaText('tree.panel.whyFailed','저장하지 못했어요.'));const save=$b('[data-story-form] button[type="submit"]');if(save)save.disabled=false;return}
 const child=LTDEMO.moments.find(item=>item.id===request.momentId);
 if(child)child.relation=String(data.relation||'');
 const edge=LTDEMO.edges.find(item=>item.kind==='parent'&&item.from===request.fromMomentId&&item.to===request.momentId);
 if(edge)edge.reason=String(data.relation||'');
 updateConnectionSummary(request.fromMomentId);
 /* #905: 자동 저장 성공은 알리지 않는다 — 연결 요약이 바로 바뀐다. */
});
/* #537: 한 장의 작은 '탭하여 보기' 줄은 없앴다(순간마다 한 쪽 전체). 마지막 순간 뒤의 다음 순간 안내는
   renderSpread가 두 장의 빈 오른쪽 페이지와 같은 자리에 붙인다. */
/* #393 5: 다른 트리로 가는 길. 목록 내용·이동 규칙은 셸의 트리 드롭다운을 따른다.
   내용은 셸이 넣어 준 LTDEMO.library(부모 LT41.trees에서 온다)를 그대로 쓰고, 이동은 셸이 이미 듣고 있는
   lt41-open-book 메시지(view-navigation.js의 LTDEMO.openBook)로 한다 — 셸 파일은 고치지 않는다. */
const currentTreeId=()=>{try{return parent.LT41?.tree?.id||''}catch{return ''}};
const orderedTrees=()=>{const list=Array.isArray(LTDEMO.library)?[...LTDEMO.library]:[];return list.sort((a,b)=>Number(b?.inbox===true)-Number(a?.inbox===true))};
// #1871: 첫 열기 미리보기의 겉만 있는 트리(previewStub)는 시작·표지 순간만 들고 있다 — 순간 수는 서버가 센 momentCount를 쓴다(전체 문서가 온 뒤와 같은 글자).
const treeMomentCount=tree=>tree.previewStub===true&&Number.isSafeInteger(tree.momentCount)?tree.momentCount:(tree.moments?.length||0);
// #2135: 다른 화면과 같은 이름(모아둔 순간 N).
const treeCountText=tree=>tree.inbox===true?mediaText('book.inboxCount','모아둔 순간 {count}',{count:treeMomentCount(tree)}):mediaText('book.treeMomentCount','{count}개의 순간',{count:treeMomentCount(tree)});
const treeCoverSpan=(tree,index=0)=>{
 // 표지 판정은 책장과 같은 규칙(shelf-model coverChoice): 표지 사진 > 디자인 표지 > 기본 색.
 const choice=coverChoice(tree,index,COVER_PALETTE);
 const chosen=choice.coverMedia?coverMomentFor(tree):null;
 const coverCands=chosen?thumbnailCandidates(chosen,{autoLoad:true}):(choice.coverMedia?[choice.coverMedia]:[]);
 const thumb=choice.coverMedia?'<img src="'+t(choice.coverMedia)+'"'+coverFallbackAttrs(coverCands)+' alt="" loading="lazy" referrerpolicy="no-referrer">':'';
 const coverIdx=COVER_PALETTE.indexOf(choice.color);
 return '<span class="tree-cover'+(coverIdx>=0?' tree-cover-'+(coverIdx+1):'')+'"'+(choice.design?' data-cover-design="'+t(choice.design)+'"':'')+' aria-hidden="true">'+thumb+'</span>';
};
function otherTreesBlock(){
 if(LTDEMO.readOnly)return '';/* 공유·예시에서는 다른 트리로 갈 수 없다(셸의 이동 규칙도 막힌다) — #635: 빈 문자열을 돌려준다(맨 return은 undefined가 문자열에 그대로 붙었다) */
 const others=orderedTrees().filter(tree=>tree.id!==currentTreeId()).slice(0,3);
 if(!others.length)return '';
 return '<div class="other-trees"><b>'+t(mediaText('book.otherTrees','다른 트리 보기'))+'</b><div class="other-tree-row">'+others.map((tree,index)=>'<button type="button" class="other-tree" data-open-tree="'+t(tree.id)+'" data-open-moment="'+t(tree.moments?.[0]?.id||'')+'">'+treeCoverSpan(tree,index)+'<span class="other-tree-name">'+t(treeTitleText(tree.title))+'</span><small>'+t(treeCountText(tree))+'</small></button>').join('')+'</div></div>';
}
const treeMenu=$b('#treeMenuPanel'),treeTrigger=$b('#bookTitleBtn');
function closeTreeMenu(){if(!treeMenu||treeMenu.hidden)return;treeMenu.hidden=true;treeTrigger.setAttribute('aria-expanded','false')}
function openTreeMenu(){
 if(!treeMenu||LTDEMO.readOnly)return;/* 공유·예시에서는 트리를 고르지 못한다(셸과 같다) */
 const currentId=currentTreeId();
 treeMenu.innerHTML=orderedTrees().map((tree,index)=>'<button type="button" role="menuitemradio" class="tree-item" data-tree-id="'+t(tree.id)+'" aria-checked="'+(tree.id===currentId)+'">'+treeCoverSpan(tree,index)+'<span class="tree-name">'+t(treeTitleText(tree.title))+'</span><span class="tree-count">'+t(treeCountText(tree))+'</span>'+(tree.id===currentId?'<span class="tree-check" aria-hidden="true">✓</span>':'')+'</button>').join('');
 treeMenu.hidden=false;treeTrigger.setAttribute('aria-expanded','true');treeMenu.querySelector('button')?.focus();
}
if(treeTrigger&&treeMenu){
 if(LTDEMO.readOnly){const caret=treeTrigger.querySelector('.book-title-caret');if(caret)caret.hidden=true}
 treeTrigger.addEventListener('click',e=>{e.stopPropagation();if(treeMenu.hidden)openTreeMenu();else closeTreeMenu()});
 treeMenu.addEventListener('click',e=>{
  const row=e.target.closest('[data-tree-id]');if(!row)return;
  closeTreeMenu();
  const id=row.dataset.treeId;if(!id||id===currentTreeId())return;
  const tree=LTDEMO.library.find(tr=>tr.id===id),first=tree?.moments?.[0]?.id;
  if(first)LTDEMO.openBook(first,id);
 });
 document.addEventListener('click',e=>{if(!treeMenu.hidden&&!e.target.closest('.book-title'))closeTreeMenu()});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!treeMenu.hidden){e.preventDefault();e.stopPropagation();closeTreeMenu();treeTrigger.focus();return}
  if(treeMenu.hidden)return;
  const items=[...treeMenu.querySelectorAll('button')],at=items.indexOf(document.activeElement);
  if(at<0)return;
  if(e.key==='ArrowDown'||e.key==='Down'){e.preventDefault();e.stopPropagation();items[(at+1)%items.length].focus()}
  else if(e.key==='ArrowUp'||e.key==='Up'){e.preventDefault();e.stopPropagation();items[(at-1+items.length)%items.length].focus()}
 });
}
/* #393 5: 마지막 장의 다른 트리 표지도 같은 이동 규칙(openBook)으로 간다. */
/* #345: '이어진 순간'(이슈 584에서 '여기까지 온 길'에서 이름을 바꿈) — 처음 순간부터 지금 보는 순간까지의 세로 타임라인.
   칸·단계·일수·감정 색 계산은 LT59Model.journeyTimeline(book-model.js)이 맡고 여기는 그리기만 한다. */
function journeyMarkup(item,raw,jump,styledDate){
 const cands=thumbnailCandidates(raw,{autoLoad:true});
 const src=cands[0]||item.thumb;
 const fbAttrs=src?thumbFallbackAttrs(raw,{candidates:cands.length?cands:[src],mode:'thumb-slot'}):'';
 const thumb=src?'<img src="'+t(src)+'"'+fbAttrs+' alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">':'';
 const dateParts=window.LT59Model.journeyDateParts(item,styledDate);
 const emotion=item.emotion?'<span class="journey-emotion"><span class="emotion-dot" data-tone="'+item.tone+'" aria-hidden="true"></span>'+t(item.emotion)+'</span>':'';
 return '<button type="button" class="journey-item'+(item.current?' current':'')+'" data-lt-moment-row data-journey="'+item.index+'" data-jump="'+jump+'" data-focus="'+t(item.id)+'">'+
  '<span class="journey-thumb" data-tone="'+item.tone+'">'+thumb+'</span>'+
  '<span class="journey-node" aria-hidden="true"></span>'+
  '<span class="journey-text"><span class="journey-date">'+(item.spreadNo?mediaText('book.journeySpreadMoment','장 {spread} · 순간 {moment} · ',{spread:item.spreadNo,moment:item.momentNo}):'')+t(dateParts.date)+(dateParts.first?' · '+t(dateParts.first):'')+(dateParts.source?'<span class="lt-import-source"> · '+t(dateParts.source)+'</span>':'')+'</span>'+
  '<span class="journey-title-row"><span class="journey-title">'+t(item.title)+'</span>'+(item.current?'<span class="journey-now">'+t(mediaText('book.nowViewing','지금 보는 순간'))+'</span>':'')+'</span>'+
  '<small class="lt-row-unavailable" data-lt-row-unavailable hidden>'+t(mediaText('book.videoUnavailable','영상을 볼 수 없어요'))+'</small>'+
  emotion+'</span></button>'+
  (item.reason?'<p class="journey-reason">↳ '+t(item.reason)+'</p>':'');
}
/* #1758: '이어진 순서'와 '장별 전체'는 한 창에서 본다. 스크롤 위치는 열린 동안 보기마다 기억한다. */
let tocView='flow',tocWindow;
const tocPositions=new Map();
function clearToc(){
 tocWindow?.close();
 tocWindow=null;
 tocPositions.clear();
}
function renderToc(){
 const flow=$b('#overviewFlow'),spreads=$b('#tocSpreads');if(!flow||!spreads)return;
 const isFlow=tocView==='flow';
 if(tocWindow)tocPositions.set(tocWindow.view,tocWindow.close());
 flow.hidden=!isFlow;spreads.hidden=isFlow;
 $b('#tocFlowBtn')?.setAttribute('aria-pressed',String(isFlow));
 $b('#tocSpreadBtn')?.setAttribute('aria-pressed',String(!isFlow));
 const rowHeight=phoneSession()?70:82;
 const selected=LTDEMO.get(),onePage=single();
 const steps=pageSteps(),order=stepIndex(),byId=rawBookMoments();
 const dateStyle=ltDateStyle(),titleMode=titleDisplay();
 const dateForToc=createStyledDate(()=>dateStyle);
 // 늦게 그리는 줄도 목차를 열 때의 순서와 표기를 쓴다.
 const markup=(item,raw=byId.get(item.id)||item)=>{
  const index=order.get(item.id);
  const jump=onePage?(index??0):(steps[index]?.spread??0);
  return journeyMarkup(item,raw,jump,dateForToc);
 };
 if(isFlow){
  const journey=LT59Model.journeyTimeline(LTDEMO.moments,LTDEMO.edges,selected,titleMainFor);
  tocWindow=mountTocWindow(flow,journey.items,item=>markup(item),rowHeight,tocPositions.get(flow));
  $b('#journeySummary').textContent=journey.days===null?mediaText('book.journeySteps','{count}단계',{count:journey.steps}):mediaText('book.journeySteps','{count}단계',{count:journey.steps})+' · '+(journey.days===0?mediaText('book.journeyFirstDay','첫날'):mediaText('book.journeyDayN','{days}일째',{days:journey.days}));
 }else{
  const first=LTDEMO.moments[0]?.id;
  const renderRow=(step,index)=>{
   const raw=byId.get(step.id);
   return markup({id:step.id,index,title:titleView(raw,titleMode).main,date:String(raw.date??''),emotion:String(raw.emotion??''),thumb:raw.image||'',
    tone:LT59Model.emotionTone(raw.emotion),importedFrom:raw.importedFrom,first:step.id===first,current:step.id===selected,
    spreadNo:step.spread+1,momentNo:index+1},raw);
  };
  tocWindow=mountTocWindow(spreads,steps,renderRow,rowHeight,tocPositions.get(spreads));
  $b('#journeySummary').textContent=mediaText('book.tocMomentsCount','{count}개',{count:steps.length})+' · '+mediaText('book.tocSpreadsCount','{count}장',{count:SPREADS.length});
 }
}
function openJourney(){openArchive()}
function closeJourney(){closeArchive()}
$b('#tocFlowBtn')?.addEventListener('click',()=>{tocView='flow';renderToc()});
$b('#tocSpreadBtn')?.addEventListener('click',()=>{tocView='spreads';renderToc()});
window.__TRACK59__.openOverview=openJourney;
/* 5. 돋보기는 도구 줄에서 켜고 끈다. */
$b('#lensBtn').onclick=()=>{lensPref=!lensPref;/* #537: 단추와 책의 돋보기 상태를 한 값으로 맞춘다(예전에는 단추 글자만 바뀌어 따라오지 않았다). */lensOn=lensPref;writeLens(lensPref,window.localStorage);paintLensButton();if(!lensPref)hideLens()};
paintLensButton();if(!lensPref)hideLens();
/* #212: 책 위쪽 갈래 글자와 목차 머리에 트리 이름을 보여 준다(자동 접미사는 표시 단계에서만 뺀다). */
function paintTreeTitles(){
 const name=treeTitleText(LTDEMO&&LTDEMO.title);
 if(!name)return;
 const titleText=document.getElementById('bookTitleText');
 if(titleText&&titleText.textContent!==name)titleText.textContent=name;
 for(const el of document.querySelectorAll('.crumb')){if(el.textContent!==name)el.textContent=name;}
 const head=document.querySelector('.archive-head');
 if(head){
  let line=head.querySelector('.archive-tree');
  if(!line){line=document.createElement('p');line.className='archive-tree';head.after(line);}
  if(line.textContent!==name)line.textContent=name;
 }
 if(document.body.dataset.treeName!==name)document.body.dataset.treeName=name;
}
paintTreeTitles();
/* #2286: 이름 바꾸기·저장 확인은 공용 저장소 한 신호로 받는다(책 본체의 다시 그리기가 먼저 새로고침한다).
   이름 알림은 저장 전 로컬 값이라 표지는 건드리지 않고 머리글 이름만 다시 쓴다(#984와 같다).
   저장 확인(trees)이면 셸 원본에서 트리 목록을 다시 만들고 표지를 그 값으로 맞춘다. */
// #984: 저장이 서버에서 확인되면 책 화면의 트리 표지(트리 메뉴·다른 트리 보기)도 바로 새 값으로 본다.
// 저장 실패 때는 이 신호가 오지 않는다 — 표지는 그대로이고, 셸의 저장 안내 떠가 실패를 알린다.
globalThis.LT41MomentStore?.subscribe?.((change)=>{
 if(change.reason==='renamed'){
  const current=window.parent&&window.parent.LT41?window.parent.LT41.tree:null;
  const fresh=(Array.isArray(change.event?.titles)?change.event.titles:[]).find(t=>t.id===current?.id);
  if(!fresh)return;
  LTDEMO.title=fresh.title;
  paintTreeTitles();
  return;
 }
 if(change.reason!=='trees')return;
 const fresh=window.parent&&window.parent.LT41?window.parent.LT41.trees:null;
 if(!Array.isArray(fresh)||!Array.isArray(LTDEMO.library))return;
 let savedChanged=false;
 for(const t of fresh){
  const lib=LTDEMO.library.find(x=>x.id===t.id);
  if(!lib)continue;
  const next={title:t.title,subject:t.subject,coverMode:t.coverMode||'',coverDesign:t.coverDesign||'',coverMomentId:t.coverMomentId||'',inbox:t.inbox===true};
  if(Object.keys(next).some(k=>lib[k]!==next[k])){Object.assign(lib,next);savedChanged=true;}
 }
 paintTreeTitles();
 if(treeMenu&&!treeMenu.hidden)openTreeMenu();
 if(!savedChanged)return;
 const others=orderedTrees().filter(tree=>tree.id!==currentTreeId()).slice(0,3);
 document.querySelectorAll('.other-tree[data-open-tree]').forEach(btn=>{
  const index=others.findIndex(tree=>tree.id===btn.dataset.openTree);
  if(index<0)return;
  const span=btn.querySelector('.tree-cover');
  if(span)span.outerHTML=treeCoverSpan(others[index],index);
 });
});
mountTips();
/* 원본 화면은 이 모듈보다 먼저 한 번 그린다. 새 규칙으로 다시 그린다(저장·선택은 그대로). */
/* #295 보완: 넘침 판정을 렌더 때만 하면 이미지가 늦게 로드되어 페이지가 나중에 넘칠 때 다시 잘린다.
   book.js(클래식)는 createOverflowRejudge를 못 불러 오므로 여기서 연결하고, 이미지 load·창 크기 변경·
   페이지 크기 변화(ResizeObserver) 뒤에 rAF로 묶어 다시 판정하게 한다. 아래 재그리기 때 관찰이 시작된다. */
window.__TRACK59__.overflowRejudge=createOverflowRejudge({judge:()=>window.__TRACK59__.rejudgeOverflow(),raf:f=>requestAnimationFrame(f),cancelRaf:id=>cancelAnimationFrame(id),addDocListener:(t,f,o)=>document.addEventListener(t,f,o),addWinListener:(t,f)=>addEventListener(t,f),ResizeObserver:typeof ResizeObserver==='undefined'?null:ResizeObserver,isPageImage:n=>n instanceof HTMLImageElement&&!!n.closest('.page-content,.mobile-content')});
/* #1468: 제목·날짜 도우미(titleView·date)는 이 이름 공간 하나에 둔다 — 바로 아래 첫 다시 그리기보다 먼저 만들어 그 그리기부터 한 벌 규칙을 쓴다. */
window.__BOOK_USABILITY__={titleParts,tocTitle,closeDetail,closeJourney,placeDetail,nextMomentOf,paintTitle,openJourney,renderToc,clearToc,titleView:titleViewFor,date:styledDate,get lensPref(){return lensPref}};
// #1871: 여기서 한 번 그리고 아래에서 같은 그림을 또 그리던 것을 아래 한 번으로 줄였다(그 사이에는 이벤트 등록뿐이라 그릴 입력이 같고,
// 아래 renderSpread가 돋보기 복사본(syncLensClone)까지 다시 만든다). 첫 그림 앞의 쪽 그리기가 한 번 줄어든다.

// #347 후속: 계정 제목 보기 설정이 바뀌면 지금 펼침면·상세를 다시 그린다.
addEventListener('message',e=>{if(e.data?.type!==MSG.titleDisplay||!isShellMessage(e))return;try{LTDEMO.prefs={...(LTDEMO.prefs||{}),titleDisplay:e.data.value}}catch{}try{renderSpread(current,LTDEMO.get(),false)}catch{}if($b('#detail')?.classList.contains('open')&&selectedMomentId)showDetail(selectedMomentId);});
// #368 2차: 설정의 페이지 넘김(종이처럼/부드럽게)이 바뀌면 다음 넘김부터 적용한다. book.js가 노출한
// setPageTurnMode로만 값을 바꾼다(모르는 값은 book.js 쪽 기본 규칙으로 돌아간다).
addEventListener('message',e=>{if(e.data?.type!==MSG.pageTurn||!isShellMessage(e))return;if(typeof window.setPageTurnMode==='function')window.setPageTurnMode(e.data.value);});
addEventListener('message',e=>{if(e.data?.type!==MSG.dateStyle||!isShellMessage(e))return;const nextStyle=e.data.value==='dash'||e.data.value==='long'?e.data.value:'dot';try{document.documentElement.setAttribute('data-lt-date-style',nextStyle)}catch{}/* #1871: 뜰 때 셸이 보내는 첫 알림은 대개 지금 그린 표기와 같다 — 그 첫 알림만, 마지막으로 그릴 때 쓴 표기와 같으면 다시 그리지 않는다(첫 그림 앞의 한 번).
   1.6초 뒤에 다시 오는 알림과 설정에서 바꾼 알림은 전과 같이 다시 그린다. */if(dateStyleMessages++===0&&renderedDateStyle===nextStyle)return;const keepY=window.scrollY;try{renderSpread(current,LTDEMO.get(),false)}catch{}try{window.scrollTo({top:keepY,behavior:'auto'})}catch{}if($b('#detail')?.classList.contains('open')&&selectedMomentId)showDetail(selectedMomentId);});
// book-extra는 book.js 뒤에 불러오므로, 첫 렌더 제목을 한 벌 규칙으로 다시 그린다.
// #2562 후속: 펼침면의 화면 글(눈썹 줄·이유·동반 쪽·갈래 이름)은 classic 스크립트 때 사전보다 먼저 굳을 수 있어, 사전을 읽을 수 있는 이 자리에서 한 번 다시 만든다.
try{const rebuiltSpreads=LT59Model.buildSpreads(LTDEMO.moments);SPREADS.length=0;for(const sp of rebuiltSpreads)SPREADS.push(sp);spreadsVersion++}catch{}
const bookEmptyNote=document.querySelector('.book-empty');if(bookEmptyNote)bookEmptyNote.textContent=mediaText('book.emptyTree','이 트리에 아직 순간이 없어요.');
// #379 후속: 재그림은 현재 선택 순간(LTDEMO.get())을 유지해, 펼침면 오른쪽 페이지의 순간을 열면
// 왼쪽 페이지 순간으로 선택이 돌아가는 문제를 막는다(renderSpread의 land가 기본 true여 focusId 없으면 left.id로 재선택).
try{renderSpread(current,LTDEMO.get(),false)}catch{}
updateConnectionSummary(LTDEMO.get());
globalThis.LT41_viewPainted?.('book', visible => {
  if ($b('#archivePanel')?.classList.contains('open')) return visible('.journey-item, .book-empty');
  const selected = LTDEMO.get();
  return selected ? visible('.moment[data-moment="' + CSS.escape(selected) + '"]') : visible('.book-empty');
});
/* 책 글자 다듬기(261116) ③: 잘림은 폭·글꼴이 정하므로 그려진 뒤 실제 측정으로 단추의 낭독 이름·펼침 상태를 맞춘다 —
   접힌 제목이 '고치기'로 읽히면 누른 결과(펼침)와 낭독 이름이 어긋난다. 다 그린 뒤와 다시 그릴 때마다 맞춘다. */
function titleAriaSync(){
 for(const label of document.querySelectorAll('h3.guest-title-candidate[data-title-view]')){
  if(label.scrollHeight<=label.clientHeight+1)continue;
  const id=label.dataset.titleView||'';
  const button=document.createElement('button');
  button.type='button';
  button.className='moment-title-button guest-title-button';
  button.dataset.titleView=id;
  button.textContent=label.textContent;
  if(openTitles.has(id))button.classList.add('title-open');
  label.replaceWith(button);
 }
 for(const btn of document.querySelectorAll('.moment-title-button')){
  const open=btn.classList.contains('title-open');
  const guest=btn.hasAttribute('data-title-view');
  const clipped=btn.scrollHeight>btn.clientHeight+1;
  if(clipped)btn.dataset.titleClipped='true';
  if(open){btn.setAttribute('aria-expanded','true');btn.setAttribute('aria-label',mediaText('book.titleCollapseAria','제목 접기: {title}',{title:btn.textContent}));}
  else if(clipped||btn.dataset.titleClipped==='true'){btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label',guest?mediaText('book.titleExpandAria','전체 제목 보기: {title}',{title:btn.textContent}):mediaText('book.titleEditAria','제목 고치기: {title}',{title:btn.textContent}));}
  else{delete btn.dataset.titleClipped;btn.removeAttribute('aria-expanded');btn.setAttribute('aria-label',guest?mediaText('book.titleAria','제목: {title}',{title:btn.textContent}):mediaText('book.titleEditAria','제목 고치기: {title}',{title:btn.textContent}));}
 }
}
const titleAriaObserver=new MutationObserver(()=>requestAnimationFrame(titleAriaSync));
titleAriaObserver.observe(document.getElementById('book')||document.body,{childList:true,subtree:true});
titleAriaSync();
document.fonts?.ready?.then(titleAriaSync);
