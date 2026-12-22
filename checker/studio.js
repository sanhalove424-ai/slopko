'use strict';
window.createStudio = function({t, ui, $, $$, icon, esc, toast, openDialog, copyText, go}){
  const engine = window.SlopKO, R = window.SlopKORecords, C = window.SlopKOCompare;
  const host = $('#workspace');
  const LIMIT = 50000;
  const SPAN = 6; // sentences of context on each side when a comparison opens
  const txt = {
    tide: {
      ko: '잿빛 들판 끝에서 병사가 걸음을 멈췄다. 비린 쇠 냄새가 코끝을 스쳤다. 이는 마치 다가올 위기를 암시하는 듯한 느낌을 주었다.\n\n검은 물이 차올랐다. 검은 물이 발목을 삼켰고, 검은 물이 무릎을 삼켰다.\n\n병사는 머리 위의 그물이 내려오고 있다는 사실을 깨달았다. 그것이 자신을 노린다는 사실도 깨달았다. 그는 천천히 창대를 움켜쥐었다.',
      en: 'At the edge of the ash field, the soldier stopped. The metallic scent of blood brushed past his nose, sending a shiver down his spine.\n\nBlack water rose. Black water swallowed his ankles, and black water swallowed his knees.\n\nHe realized that the net above him was coming down. He realized, too, that it had come for him. He tightened his grip on the spear.'
    },
    lean: {
      ko: '잿빛 들판 끝에서 병사가 걸음을 멈췄다. 비린 쇠 냄새가 코끝을 스쳤다.\n\n검은 물이 차올랐다. 검은 물이 발목을 삼켰고, 검은 물이 무릎을 삼켰다.\n\n머리 위의 그물이 그를 노리고 내려왔다. 그는 천천히 창대를 움켜쥐었다.',
      en: 'At the edge of the ash field, the soldier stopped. The smell of wet iron reached him.\n\nBlack water rose. Black water swallowed his ankles, and black water swallowed his knees.\n\nAbove him, the net came down for him. He tightened his grip on the spear.'
    },
    essay: {
      ko:'현대 창작 환경에서 AI 도구를 올바르게 활용하는 것은 매우 중요합니다. 다양한 관점에서 볼 때, 생성형 모델은 초안 작성 속도를 획기적으로 높여 줄 수 있습니다. 뿐만 아니라 반복적인 자료 조사 시간을 줄여 준다는 점에서 큰 장점이 있습니다.\n\n결론적으로 작가의 고유한 문체를 유지하면서 기술을 조화롭게 결합하는 것이 핵심이라고 할 수 있습니다.',
      en:'In today’s fast-changing creative landscape, it is important to use AI tools responsibly. Moreover, generative models play a crucial role in speeding up first drafts. It’s worth noting that they can also save time on research.\n\nIn conclusion, writers should delve into new tools while keeping their own voice.'
    }
  };
  function title(k){ return ({
    tide:t('소설 · 검은 물','Fiction · Black water'), lean:t('검은 물 · 퇴고 후','Black water · revised'), essay:t('칼럼 · AI와 글쓰기','Essay · Writing with AI'),mine:t('내 원고','My draft')
  })[k] }
  const actions=['keep','revise','cut','defer'];
  const actIcon={keep:'check',revise:'pencil',cut:'cut',defer:'clock'};
  function actionName(a){return ({keep:t('유지','Keep'),revise:t('다듬기','Revise'),cut:t('덜어내기','Cut'),defer:t('보류','Defer')})[a]}
  function verdictName(v){return ({rejected:t('지적 기각','Flag rejected'),accepted:t('지적 수용','Flag accepted'),deferred:t('미정','Undecided')})[v]}
  function tagName(k){return ({
    'intended-repetition':t('의도한 반복','Intended repetition'),pace:t('속도','Pace'),'character-voice':t('인물 목소리','Character voice'),'pays-off-later':t('나중에 회수','Pays off later'),'just-good':t('그냥 좋음','Just good'),
    'flag-reason-right':t('표시한 이유가 맞음','The flag’s reason is right'),'other-reason':t('다른 이유로 고침','Fixing it for another reason')
  })[k]}
  function scopeName(k){return ({scene:t('이 장면만','This scene only'),character:t('인물 말버릇','A character’s habit'),work:t('작품 전체','The whole work')})[k]}
  const stat = {
    mode:'sample',sample:'tide',sourceLang:'ko',
    cache:new Map(), mine:null, input:'', check:'auto', edit:true, undo:null
  };
  let autoTimer=0, readId=0;
  const detect = (s)=>engine.detectLang(s)||'ko';
  const doclang = (s,mode)=>mode==='auto'?detect(s):mode;
  const langName=lang=>lang==='ko'?t('한국어','Korean'):t('영어','English');
  function checkState(raw,mode,kind,before){
    const s=raw.normalize('NFC'),lang=doclang(s,mode),A=engine.analyze(s,lang);
    const groups=engine.buildGroups(A);
    const order=groups.map(g=>g.i);
    const byLine=Object.create(null);
    groups.forEach(g=>g.rows.forEach(row=>{byLine[row.i]=g.i}));
    const now=new Date().toISOString(),same=before&&R.sameDraft(before.A.sentences,A.sentences);
    const rev=R.revision(same?before.revisions.length+1:1,s,A,groups.length,now);
    let records=R.open(s,groups,rev.id),past=[];
    if(same)({records,past}=R.carry(before.records,before.past,records,s,now,rev.id));
    const firstOpen=order.find(i=>!records[i].decision);
    return {raw,s,A,lang,mode,kind,groups,order,byLine,records,past,rev:rev.id,revisions:same?[...before.revisions,rev]:[rev],
      cursor:firstOpen??order[0]??-1,conceal:false,compare:null,done:false,scroll:0,history:[],
      id:same?before.id:Date.now().toString(36)+'-'+(++readId)};
  }
  // Counts shown on screen: decisions on this revision, notes (memo, tags or scope), older records.
  const decided=d=>d.records.filter(r=>r.decision).length;
  const noted=d=>d.records.filter(R.annotated).length;
  const hasLog=d=>d.past.length>0||d.records.some(R.touched);
  function current(){
    if(stat.mode==='mine')return stat.mine;
    const name=stat.sample,lang=name==='e0'?'ko':stat.sourceLang;
    const k=name+'/'+lang;
    if(!stat.cache.has(k))stat.cache.set(k,checkState(txt[name][lang],lang,name));
    return stat.cache.get(k);
  }
  const ruleNames=()=>({
    X:t('틀에 박힌 대조','Stock contrast'),T:t('의미를 풀어 쓴 표현','Explicit explanation'),V:t('없었던 반응의 나열','Listing what did not happen'),G:t('시선이 훑는 동작','A sweeping glance'),
    P:t('상투 표현 후보','Stock phrase'),O:t('문장 첫머리 반복','Repeated opening'),E:t('문장 끝 반복','Repeated ending'),R:t('문장 안의 구절 반복','Repeated phrase'),D:t('가까이 몰린 표현','Local cluster'),
    OE:t('첫머리와 끝의 반복','Repeated opening and ending'),XT:t('대조 뒤에 붙은 해설','Contrast followed by explanation')
  });
  function prompts(g,d){
    return ({
      XT:t('앞선 동작이나 대사를 이 두 문장이 다시 해설하나요? 가린 뒤에도 독자가 같은 뜻을 짚을 수 있는지 보세요.','Is this pair explaining what the action already showed? Hide it and see what changes.'),
      X:t('대조의 뒤쪽에 새 정보가 있나요? 앞부분이 당연한 말이라면 대조가 필요한지 살펴보세요.','Does the second half add information? Check whether the contrast earns its place.'),
      T:t('이미 보여 준 감정이나 의미를 한 번 더 설명하나요? 가렸을 때 잃는 단서가 있는지 읽어 보세요.','Is this explaining an emotion or idea the scene already conveyed? See if a clue disappears without it.'),
      G:t('이 시선에서 인물이 알아낸 게 있나요? 다음 행동이나 대사가 달라지는지 확인해 보세요.','Does the character learn something from this glance? Check whether it changes what happens next.'),
      V:t('일어나지 않은 일만 나열하고 있나요? 침묵 자체가 반응인지, 필요한 반응이 빠졌는지 살펴보세요.','Is the silence the point, or does a list of absences take the place of a reaction?'),
      P:t('다른 장면에도 그대로 들어갈 만한 말인가요? 가렸을 때 인물이나 분위기의 어떤 부분이 사라지는지 보세요.','Could this phrase fit almost any scene? Check what disappears with it.'),
      O:t('같은 말로 시작할 때마다 새로운 변화가 있나요? 리듬이 살아난다면 지켜도 좋습니다.','Does each new sentence add a beat? A repeated opening can make a rhythm worth keeping.'),
      E:t('끝맺음이 반복됩니다. 소리 내어 읽었을 때 의도한 박자가 들리나요?','Read these endings out loud. Do they give the passage the rhythm you intended?'),
      R:t('같은 구절이 돌아올 때 속도나 긴장이 달라지나요? 반복에 담은 힘이 있다면 남겨 두세요.','Does the repeated phrase change the pace or tension? Keep it if it adds something.'),
      OE:t('같은 틀 안에서 바뀐 말이 더 선명해지나요? 가리기 전후의 리듬을 비교해 보세요.','Do the changes inside the repeated pattern stand out? Compare the rhythm with and without this pair.'),
      D:t('주변 문장에 비슷한 표현이 몰려 있습니다. 말맛을 위한 반복인지, 습관적으로 이어 쓴 것인지 확인하세요.','A pattern recurs nearby. Is it an intentional beat or a habit?')
    })[g.type];
  }
  function phrase(r){
    if(r.rule==='D')return ({none:'없다 / 없었다',neg:'아니다 / 아니라',conj:'그리고 / 다만'})[r.t]+' × '+r.n;
    return r.t.length>56?r.t.slice(0,53)+'…':r.t;
  }
  function options(arr,chosen,labels){
    return arr.map(k=>'<option value="'+k+'"'+(k===chosen?' selected':'')+'>'+esc(labels(k))+'</option>').join('')
  }
  const charCount=str=>Array.from(str).length.toLocaleString(ui()==='ko'?'ko-KR':'en-US')+t('자',' chars');
  const button=(id,txt,iconId,style='')=>'<button type="button" class="'+style+'" data-do="'+id+'">'+(iconId?icon(iconId):'')+esc(txt)+'</button>';
  const announce=msg=>{$('#say').textContent=msg};
  function mode(m,opts={}){
    rememberScroll();
    stat.mode=m;
    if(opts.sample){stat.sample=opts.sample;stat.sourceLang=opts.sample==='e0'?'ko':ui()}
    if(m==='mine'&&!stat.mine)stat.edit=true;
    render();
  }
  function rememberScroll(){const el=$('#manuscript');if(el){const d=current();if(d)d.scroll=el.scrollTop}}
  function inputView(){
    const canCancel=Boolean(stat.mine);
    return '<div class="desk input-mode"><div class="desk-head"><div class="input-title">'+icon('doc')+t('내 원고','My draft')+'</div><div class="input-head-options">'+
    '<label class="check-option"><span>'+t('검사 언어','Check in')+'</span><select id="checkLang">'+options(['auto','ko','en'],stat.check,x=>x==='auto'?t('자동','Auto'):langName(x))+'</select></label>'+
    button('file',t('파일 열기','Open file'),'upload','btn tiny')+'<input type="file" accept=".txt,.md,text/plain,text/markdown" id="openTxt" hidden></div></div>'+
    '<div class="input-body"><textarea id="draft" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="'+t('내 원고 입력','Enter your draft')+'" placeholder="'+t('검사할 문장이나 한 회차를 붙여 넣으세요.\\n텍스트 파일(.txt, .md)도 열 수 있습니다.','Paste a passage or a full chapter here.\\nYou can also open a plain text file (.txt or .md).').replace(/\\n/g,'&#10;')+'"></textarea>'+
    '<div class="input-count"><span id="draftCount"></span><div class="row">'+(stat.undo?button('undoInput',t('이전 원고 복원','Restore previous draft'),'reset','plain'):'')+button('clear',t('원고 지우기','Clear text'),null,'plain')+'</div></div></div>'+
    '<div class="desk-bottom"><div><div id="inputInfo" aria-live="polite"></div><span class="smalltext">'+t('입력한 원고와 판단은 새로고침하면 사라집니다.','Your text and decisions are cleared on refresh.')+'</span></div><div class="row">'+
    (canCancel?button('cancel',t('검사 결과로 돌아가기','Back to results'),null,'plain'):'')+button('check',t('원고 검사하기','Check draft'),'scan','btn main compact')+'</div></div></div>';
  }
  function updateInput(){
    clearTimeout(autoTimer);
    const content=stat.input,empty=!content.trim(),big=content.length>LIMIT;
    const n=$('#draftCount'),info=$('#inputInfo');
    if(!n)return;
    n.textContent=charCount(content)+' / 50,000'+(big?t(' · 검사 범위 초과',' · over limit'):'');
    n.classList.toggle('warn',big);
    $('[data-do="check"]').disabled=empty||big;
    $('[data-do="clear"]').disabled=!content;
    const actual=doclang(content,stat.check);
    info.textContent=big?t('한 번에 5만 자 이내로 나눠서 검사해 주세요.','Check up to 50,000 characters at a time.'):empty?t('원고는 이 탭에서만 처리합니다.','Your text stays in this tab.'):t('검사 언어 ','Language · ')+langName(actual);
    if(!empty&&!big){
      autoTimer=setTimeout(()=>{
        if(!$('#inputInfo'))return;
        const count=engine.buildGroups(engine.analyze(content.normalize('NFC'),actual)).length;
        info.textContent=t('검사 언어 ','Language · ')+langName(actual)+'  ·  '+t('검토할 곳 '+count+'개',count+' passage'+(count===1?'':'s')+' to review');
      },260)
    }
  }
  function setUndo(){
    stat.undo={input:stat.input,check:stat.check,mine:stat.mine,edit:stat.edit};
  }
  function loadInput(text){
    if(stat.input!==text&&(stat.input||stat.mine))setUndo();
    stat.mode='mine';stat.input=text;stat.edit=true;stat.check='auto';stat.mine=null;render();
    $('#draft')?.focus({preventScroll:true});
  }
  function checkInput(){
    if(!stat.input.trim()||stat.input.length>LIMIT)return;
    if(!stat.mine||stat.mine.raw!==stat.input||stat.mine.mode!==stat.check){
      if(stat.mine)stat.undo={input:stat.mine.raw,check:stat.mine.mode,mine:stat.mine,edit:false};
      stat.mine=checkState(stat.input,stat.check,'mine',stat.mine);
      const kept=stat.mine.records.filter(R.touched).length+stat.mine.past.length;
      if(kept)toast(t('앞 판의 기록 '+kept+'건을 이어 왔습니다.',kept+' record'+(kept===1?'':'s')+' carried over from the previous version.'));
    }
    stat.edit=false;render();go('#demo');
    announce(t('검사 완료. 검토할 곳 '+stat.mine.groups.length+'개.','Check complete. '+stat.mine.groups.length+' passages.'));
  }
  function draftHeader(d){
    const isMine=d.kind==='mine';
    let left=isMine?'<span class="source-name">'+icon('doc')+title('mine')+'</span>':
       '<select id="sample" aria-label="'+t('체험할 예시','Select a sample')+'">'+options(Object.keys(txt),stat.sample,title)+'</select>';
    const right=isMine?button('edit',t('원고 편집','Edit draft'),'pencil','plain'):button('clone',t('복사해서 편집','Edit a copy'),'copy','plain');
    const readOnly=isMine?'':t('시연용 예문','Illustrative text');
    return '<div class="desk-head"><div class="source-switch">'+left+(readOnly?'<span class="smalltext">'+readOnly+'</span>':'')+'</div><div class="input-head-options"><span class="lang-size">'+langName(d.lang)+' · '+charCount(d.s)+'</span>'+right+'</div></div>';
  }
  function painted(row,d,group){
    const marks=[...row.marks].sort((a,b)=>a.start-b.start||b.end-a.end);
    const intervals=[];
    for(const m of marks){
      const last=intervals[intervals.length-1];
      if(last&&last.end>=m.start){last.end=Math.max(last.end,m.end);continue}
      intervals.push({start:m.start,end:m.end});
    }
    const ctx=group.type==='XT'||group.type==='T'||group.type==='X'||group.type==='G'||group.type==='V';
    let out='',at=row.start;
    for(const m of intervals){
      out+=esc(d.s.slice(at,m.start))+'<mark class="'+(ctx?'amber':'aqua')+'">'+esc(d.s.slice(m.start,m.end))+'</mark>';
      at=m.end;
    }
    return out+esc(d.s.slice(at,row.end))
  }
  function pageText(d){
    const g=d.groups[d.cursor],rows=d.A.sentences;
    let hide=null;
    if(d.conceal&&g&&!d.done)hide=g;
    let pieces=[],last=-1,selId=new Set();
    for(const row of rows){
      if(hide&&row.i>=hide.from&&row.i<=hide.to)continue;
      if(last>=0)pieces.push(esc(C.gap(d.s,rows,last,row.i)));
      last=row.i;
      const id=d.byLine[row.i];
      if(id==null){pieces.push(esc(row.text));continue}
      const grp=d.groups[id],active=!d.done&&id===d.cursor,action=d.records[id].decision;
      let flags=' class="frag'+(active?' is-current':'')+(action?' judged':'')+'"';
      pieces.push('<span role="button" tabindex="'+(selId.has(id)?'-1':'0')+'" aria-pressed="'+active+'"'+flags+' data-pick="'+id+'">'+painted(row,d,grp)+'</span>');
      selId.add(id);
    }
    if(!pieces.length)return '<span class="blank">'+t('이 대목을 가리면 남는 문장이 없습니다.','Hiding this passage leaves no other sentences.')+'</span>';
    return pieces.join('')
  }
  function passageTools(d){
    const compare=d.A.sentences.length>1?button('compare',t('가린 판 비교','Compare'),'columns','mask-link'):'';
    if(!d.groups.length)return '<div class="paper-tools"><span>'+t('문장 하나를 가린 판과 원래 판을 나란히 읽어 볼 수 있습니다.','Read the text side by side with one sentence hidden.')+'</span>'+compare+'</div>';
    const g=d.groups[d.cursor];
    if(d.done)return '<div class="paper-tools">'+icon('check')+t('검토 완료 · 원문 그대로','Review complete · original intact')+'</div>';
    const n=g.rows.length,mask=d.conceal;
    return '<div class="paper-tools"><span>'+ (mask?t('선택한 '+n+'문장을 잠시 가렸습니다.',n+' sentence'+(n>1?'s':'')+' hidden temporarily.'):t('밑줄 친 문장을 선택해 보세요.','Select an underlined sentence.'))+'</span><div class="mask-actions"><button class="mask-link" aria-pressed="'+mask+'" data-do="hide">'+icon(mask?'eye':'hide')+(mask?t('원문 다시 보기','Restore passage'):t((n===1?'한 문장':n===2?'두 문장':n+'문장')+' 가려 읽기','Hide '+n+' sentence'+(n>1?'s':'')))+'</button>'+compare+'</div></div>'
  }
  const sentenceNo=(from,to)=>from===to?t((from+1)+'번째 문장','Sentence '+(from+1)):t((from+1)+'~'+(to+1)+'번째 문장','Sentences '+(from+1)+'–'+(to+1));
  function openCompare(d){
    // Start from the last sentence of the passage: in a pair, that is usually the one that explains.
    const g=d.groups[d.cursor],at=g?g.to:0;
    d.conceal=false;
    d.compare={from:g?g.from:0,to:at,hide:{from:at,to:at},span:SPAN};
    noteCompare(d);
  }
  function noteCompare(d){
    const rec=d.records[d.cursor],h=d.compare.hide,hidden=[];
    for(let i=h.from;i<=h.to;i++)hidden.push(i+1);
    if(rec)rec.compared={hidden,at:new Date().toISOString(),revision:d.rev};
  }
  function compareView(d){
    const {from,to,hide,span}=d.compare,rows=d.A.sentences,range=C.around(rows.length,from,to,span),g=d.groups[d.cursor];
    const cut=[range.from>0?'<span class="cut" aria-hidden="true">⋯</span>':'',range.to<rows.length-1?'<span class="cut" aria-hidden="true">⋯</span>':''];
    const isHidden=i=>i>=hide.from&&i<=hide.to;
    const full=C.pieces(d.s,rows,range).map(p=>esc(p.gap)+'<span role="button" tabindex="0" class="pick'+(isHidden(p.row.i)?' is-hidden':'')+'" aria-pressed="'+isHidden(p.row.i)+'" data-hide="'+p.row.i+'-'+p.row.i+'">'+esc(p.row.text)+'</span>').join('');
    const masked=C.pieces(d.s,rows,range,hide).map(p=>esc(p.gap)+esc(p.row.text)).join('');
    const ordinals=[t('첫째 문장','First sentence'),t('둘째 문장','Second sentence'),t('셋째 문장','Third sentence'),t('넷째 문장','Fourth sentence')];
    const choice=(a,b,label)=>'<button type="button" class="dot-pick wide" data-hide="'+a+'-'+b+'" aria-pressed="'+(hide.from===a&&hide.to===b)+'">'+esc(label)+'</button>';
    let picks='';
    if(g&&g.to>g.from){
      if(g.rows.length<=ordinals.length)picks+=g.rows.map((r,i)=>choice(r.i,r.i,ordinals[i])).join('');
      picks+=choice(g.from,g.to,t('대목 전체','Whole passage'));
      picks='<div class="compare-picks" role="group" aria-label="'+t('가릴 문장','Sentence to hide')+'">'+picks+'</div>';
    }
    const more=range.from>0||range.to<rows.length-1?button('widen',t('앞뒤 더 보기','Show more context'),null,'plain'):'';
    return '<div class="mask-compare"><div class="compare-head"><h3 id="compareTitle" tabindex="-1">'+t('가린 판 비교','Masked comparison')+'</h3>'+picks+button('closeCompare',t('비교 닫기','Close comparison'),'close','plain')+'</div>'+
      '<div class="compare-panes"><section aria-labelledby="paneFull"><h4 id="paneFull">'+t('원래 판','Original')+'</h4><div class="pane" lang="'+d.lang+'">'+cut[0]+full+cut[1]+'</div></section>'+
      '<section aria-labelledby="paneMasked"><h4 id="paneMasked">'+t('가린 판','Masked')+' <small>'+t(sentenceNo(hide.from,hide.to)+'을 가림',sentenceNo(hide.from,hide.to)+' hidden')+'</small></h4><div class="pane" id="maskedPane" lang="'+d.lang+'">'+(masked?cut[0]+masked+cut[1]:'<span class="blank">'+t('이 문장을 가리면 남는 문장이 없습니다.','Hiding this leaves no other sentences.')+'</span>')+'</div></section></div>'+
      '<div class="compare-foot"><span>'+t('원래 판에서 다른 문장을 누르면 그 문장을 가립니다. 원고는 바뀌지 않습니다.','Select any sentence in the original to hide that one instead. Your text is not changed.')+'</span>'+more+'</div>'+
      (g?'<div class="compare-verdict"><span>'+esc(ruleNames()[g.type])+' · '+t('읽어 보고 정하기','Decide after reading')+'</span>'+choices(d.records[d.cursor])+'</div>':'')+'</div>'
  }
  function choices(rec){
    return '<div class="choices" role="group" aria-label="'+t('작가의 판단','Your decision')+'">'+actions.map(a=>'<button class="choice" data-choose="'+a+'" aria-pressed="'+(a===rec.decision?.action)+'">'+icon(actIcon[a])+actionName(a)+'</button>').join('')+'</div>';
  }
  function noHits(d){
    return '<div class="zero">'+icon('scan')+'<h3>'+t('표시한 문장이 없습니다','No matches')+'</h3><p>'+t('현재 규칙에 걸린 표현이 없습니다. 인물의 동기나 장면의 개연성까지 확인하는 기능은 아직 없습니다.','No current rule matched. This tool cannot assess character motivation or scene logic.')+'</p>'+button(d.kind==='mine'?'edit':'mine',t('다른 원고 검사','Check another draft'),'doc','btn compact')+'</div>'
  }
  function summary(d){
    const badges=actions.map(a=>[a,d.records.filter(rec=>rec.decision?.action===a).length]).filter(c=>c[1]).map(([a,n])=>'<span>'+esc(actionName(a))+' <b>'+n+'</b></span>').join('');
    return '<div class="summary"><div class="summary-head">'+icon('check')+t('검토 완료','Review complete')+'</div><h3>'+t('원문은 그대로입니다.','Your text is untouched.')+'</h3><div class="badges">'+badges+'</div><p>'+t('아래에서 판단 기록을 저장하거나, 문장을 다시 선택해 결정을 바꿀 수 있습니다.','Save your review below or select any line to change your call.')+'</p><div class="summary-actions">'+button('history',t('판단 다시 보기','Review decisions'),'marklist','btn compact')+button(d.kind==='mine'?'edit':'mine',d.kind==='mine'?t('원고 편집','Edit draft'):t('내 원고 검사','Check my draft'),'doc','btn main compact')+'</div></div>'
  }
  function reviewer(d){
    if(!d.groups.length)return noHits(d);
    if(d.done)return summary(d);
    const g=d.groups[d.cursor],pos=d.order.indexOf(d.cursor);
    const rec=d.records[d.cursor],n=d.groups.length;
    const labels=ruleNames();
    const why=[...new Set(g.reasons.map(r=>phrase(r)))];
    const line=sentenceNo(g.from,g.to);
    const crop=why.slice(0,4).map(x=>'<span>'+esc(x)+'</span>').join('');
    const full=why.length>4?'<details class="more-token"><summary>'+t('근거 '+(why.length-4)+'개 더 보기','Show '+(why.length-4)+' more')+'</summary>'+why.slice(4).map(x=>'<span>'+esc(x)+'</span>').join('')+'</details>':'';
    const picks=d.order.length<6&&n>1?'<div class="direct-choice">'+d.order.map((id,i)=>'<button class="dot-pick" data-pick="'+id+'" aria-label="'+esc(labels[d.groups[id].type])+'" title="'+esc(labels[d.groups[id].type])+'" aria-pressed="'+(d.cursor===id)+'">'+(d.records[id].decision?icon('check'):i+1)+'</button>').join('')+'</div>':n>1?button('history',t('목록','List'),'marklist','plain'):'';
    const keyGroup=g.type==='XT'||g.type==='X'||g.type==='T'||g.type==='V'||g.type==='G';
    return '<div class="review-header"><div>'+icon('scan')+t('검토할 곳','Review')+' <b>'+(pos+1)+' / '+n+'</b></div>'+picks+'</div>'+
      '<div class="review-content"><div class="line-no">'+line+'</div><h3>'+esc(labels[g.type])+'</h3><div class="reasons'+(keyGroup?' gold':'')+'" lang="'+d.lang+'">'+crop+full+'</div><p class="prompt">'+esc(prompts(g,d))+'</p></div>'+
      '<div class="verdict"><details class="memo"'+(R.annotated(rec)?' open':'')+'><summary>'+icon('pencil')+t('판단 이유와 적용 범위','Reason and scope')+'</summary>'+reasonFields(rec)+'<textarea id="memo" maxlength="500" rows="2" spellcheck="false" aria-label="'+t('판단 이유','Decision note')+'" placeholder="'+t('예를 들어, 이 반복이 있어야 마지막 대사가 산다.','What would the scene lose?')+'">'+esc(rec.note)+'</textarea></details>'+choices(rec)+
      (rec.decision?'<div class="choice-foot">'+button('unjudge',t('선택 취소','Clear decision'),null,'plain')+button('next',decided(d)===n?t('결과 보기','Summary'):t('다음 표시','Next flag'),null,'plain')+'</div>':'')+'</div>'
  }
  function reasonFields(rec){
    const row=(verdict,label)=>'<div class="tag-row" role="group" aria-label="'+esc(label)+'"><span>'+esc(label)+'</span><div>'+R.TAGS[verdict].map(k=>'<button type="button" class="tag" data-tag="'+k+'" aria-pressed="'+rec.tags.includes(k)+'">'+esc(tagName(k))+'</button>').join('')+'</div></div>';
    return row('rejected',t('남긴다면','If you keep it'))+row('accepted',t('고친다면','If you change it'))+
      '<div class="scope-row"><label><span>'+t('적용 범위','Applies to')+'</span><select id="scope">'+options(R.SCOPES,rec.scope.level,scopeName)+'</select></label>'+
      '<input id="scopeWho" maxlength="40" autocomplete="off" aria-label="'+t('인물 이름','Character name')+'" placeholder="'+t('인물 이름','Character name')+'" value="'+esc(rec.scope.character||'')+'"'+(rec.scope.level==='character'?'':' hidden')+'></div>';
  }
  function bottom(d){
    const n=decided(d);
    const label=t(d.A.stats.sentences+'문장 중 '+d.A.candidates.length+'문장 표시',d.A.candidates.length+' of '+d.A.stats.sentences+' sentences flagged');
    return '<div class="desk-bottom"><div class="bottom-label"><span>'+label+'</span>'+(d.groups.length?'<span class="count">'+t('판단 ','Decisions ')+n+' / '+d.groups.length+'</span>':'')+
      (d.history.length?button('undo',t('되돌리기','Undo'),'reset','plain'):'')+'</div><div class="tools">'+
      (d.groups.length||d.past.length?button('history',t('판단 기록','Review log'),'marklist','plain'):'')+
      (hasLog(d)?button('export',t('기록 저장','Export'),'download','btn tiny'):'')+
      (d.kind!=='mine'&&d.groups.length?button('restart',t('다시 체험','Restart'),'reset','plain'):'')+
      (d.kind==='mine'&&hasLog(d)?button('clearLog',t('판단 기록 지우기','Clear decisions'),'reset','plain'):'')+'</div></div>'
  }
  function render(opt={}){
    clearTimeout(autoTimer);
    $$('.modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===stat.mode?'true':'false'));
    if(stat.mode==='mine'&&stat.edit){
      host.innerHTML=inputView();$('#draft').value=stat.input;updateInput();return
    }
    const d=current();
    if(d.compare){
      host.innerHTML='<div class="desk compare-mode">'+draftHeader(d)+compareView(d)+bottom(d)+'</div>';
      if(opt.focus)host.querySelector(opt.focus)?.focus({preventScroll:true});
      return
    }
    host.innerHTML='<div class="desk">'+draftHeader(d)+'<div class="desk-body"><div class="paper'+(d.conceal&&!d.done?' masked':'')+'">'+passageTools(d)+'<div id="manuscript" tabindex="0" aria-label="'+t('원고 본문','Draft')+'" lang="'+d.lang+'">'+pageText(d)+'</div></div><div class="review" id="review">'+reviewer(d)+'</div></div>'+bottom(d)+'</div>';
    const paper=$('#manuscript');
    paper.scrollTop=d.scroll;
    if(opt.reveal||(!d.conceal&&!d.scroll)){
      const active=paper.querySelector('.is-current');
      if(active){
        const area=paper.getBoundingClientRect(),hit=active.getBoundingClientRect();
        if(hit.top<area.top+6||hit.bottom>area.bottom-8)paper.scrollTop+=hit.top-area.top-50;
      }
    }
    if(opt.focus)host.querySelector(opt.focus)?.focus({preventScroll:true});
  }
  function pick(idx){
    const d=current();if(!d.groups[idx])return;
    rememberScroll();d.cursor=idx;d.conceal=false;d.compare=null;d.done=false;
    render({reveal:true});
    announce(ruleNames()[d.groups[idx].type]);
  }
  function proceed(d){
    d.compare=null;
    if(decided(d)===d.groups.length){d.done=true;d.conceal=false;render({focus:'[data-do="history"]'});announce(t('검토 완료','Review complete'));return}
    const at=d.order.indexOf(d.cursor);
    for(let i=1;i<=d.order.length;i++){
      const key=d.order[(at+i)%d.order.length];
      if(!d.records[key].decision){d.cursor=key;break}
    }
    d.done=false;d.conceal=false;
    render({reveal:true,focus:'[data-choose]'});
  }
  function decide(a){
    const d=current(),rec=d.records[d.cursor],now=new Date().toISOString();
    if(!rec)return;
    rememberScroll();
    d.history.push({i:d.cursor,prev:R.snapshot(rec)});
    if(a==null){R.withdraw(rec,now,d.rev);render();return}
    R.decide(rec,a,now,d.rev);
    announce(actionName(a)+' · '+t('판단 기록됨','Decision saved'));
    proceed(d)
  }

  function exportData(d){
    return R.exportLog({documentId:d.id,kind:d.kind,engineVersion:engine.VERSION,revisions:d.revisions,records:d.records,past:d.past,at:new Date().toISOString()});
  }
  function exportModal(d){
    const json=JSON.stringify(exportData(d),null,2);
    openDialog('export',t('판단 기록 저장','Export your decisions'),
      '<p>'+t('선택한 문장과 메모가 JSON 파일에 포함됩니다. 이 파일을 공유하면 해당 원문도 함께 전달됩니다.','The JSON file includes reviewed passages and notes. Anyone you share it with can read those excerpts.')+(d.past.length?' '+t('앞 판에서 판단했고 지금 원고에는 없는 대목 '+d.past.length+'건도 들어갑니다.','It also includes '+d.past.length+' record(s) from earlier versions that are no longer flagged in this draft.'):'')+'</p><textarea spellcheck="false" id="json" class="json" aria-label="JSON" readonly></textarea><div class="dialog-actions">'+button('saveJson',t('JSON 내려받기','Download JSON'),'download','btn main compact')+button('copyJson',t('JSON 복사','Copy JSON'),'copy','btn compact')+'</div><div class="copy-status" role="status"></div>');
    $('#json').value=json;
    $('[data-do="saveJson"]').onclick=()=>{
      const blob=new Blob([json],{type:'application/json;charset=utf-8'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='SlopKO-'+d.kind+'-'+d.id+'.json';
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
    };
    $('[data-do="copyJson"]').onclick=()=>copyText(json,$('#json'),$('.copy-status'));
  }
  function showLog(d){
    const entry=(rec,label)=>{
      const full=rec.target.text,excerpt=full.length>90?full.slice(0,87)+'…':full;
      const note=[...rec.tags.map(tagName),rec.scope.level==='scene'?'':scopeName(rec.scope.level)+(rec.scope.character?'('+rec.scope.character+')':''),rec.note].filter(Boolean).join(' · ');
      const state=rec.decision?actionName(rec.decision.action)+' · '+verdictName(rec.decision.verdict):t('미검토','Pending');
      return '<span class="entry-top"><span>'+esc(label+ruleNames()[rec.basis.type])+'</span><b>'+esc(state)+(rec.reversal.count?' <i class="turned">'+t('되돌림 '+rec.reversal.count+'회','Reversed ×'+rec.reversal.count)+'</i>':'')+'</b></span><span lang="'+d.lang+'">'+esc(excerpt)+'</span>'+(note?'<span class="log-note">'+icon('pencil')+esc(note)+'</span>':'')
    };
    const items=d.order.map((id,i)=>'<button data-entry="'+id+'" class="log-entry">'+entry(d.records[id],(i+1)+' · ')+'</button>').join('')+
      (d.past.length?'<h3>'+t('앞 판에서 판단한 대목','From earlier versions')+'</h3>'+d.past.map(rec=>'<div class="log-entry past">'+entry(rec,'')+'</div>').join(''):'');
    openDialog('history',t('판단 기록','Review log'),'<p>'+t('한 항목을 선택하면 원문에서 다시 검토할 수 있습니다. 이 탭을 닫거나 새로고침하면 기록이 사라집니다.','Select an entry to revisit it. Closing or refreshing this tab clears the log.')+'</p><div class="log-list">'+items+'</div>'+(hasLog(d)?'<div class="dialog-actions">'+button('export',t('기록 저장','Export'),'download','btn main compact')+'</div>':''));
    $('#modalContent').onclick=e=>{
      const entry=e.target.closest('[data-entry]');
      if(entry){$('#modal').close();pick(+entry.dataset.entry);if(window.innerWidth<=790)go('#demo')}
      else if(e.target.closest('[data-do="export"]'))exportModal(d);
    };
  }
  const pastNote=d=>d.past.length?[', 앞 판의 기록 '+d.past.length+'건',' and '+d.past.length+' record(s) from earlier versions']:['',''];
  function handleTask(id){
    const d=current();
    switch(id){
      case 'mine':mode('mine');go('#demo');break;
      case 'edit':rememberScroll();stat.edit=true;stat.input=d.raw;stat.check=d.mode;render();$('#draft').focus({preventScroll:true});break;
      case 'clone':
        if(stat.input||stat.mine){
          openDialog('confirm',t('예문을 복사할까요?','Edit a copy?'),'<p>'+t('지금 작성 중인 원고 대신 예문으로 새 검사를 엽니다. 이전 원고와 판단은 ‘이전 원고 복원’으로 한 번 돌릴 수 있습니다.','This replaces the active draft with an editable copy of the sample. You can restore the previous draft once.')+'</p><div class="dialog-actions">'+button('yes',t('복사해서 편집','Edit a copy'),'copy','btn main compact')+button('no',t('취소','Cancel'),null,'btn compact')+'</div>');
          $('[data-do="yes"]').onclick=()=>{$('#modal').close();loadInput(d.raw)};
          $('[data-do="no"]').onclick=()=>$('#modal').close();
        }else loadInput(d.raw);
        break;
      case 'hide':
        rememberScroll();d.conceal=!d.conceal;render({focus:'[data-do="hide"]'});
        announce(d.conceal?t('선택한 대목을 가렸습니다.','Selection hidden.'):t('원문으로 돌아왔습니다.','Passage restored.'));break;
      case 'compare':
        rememberScroll();openCompare(d);render({focus:'#compareTitle'});
        announce(t('원래 판과 가린 판을 나란히 놓았습니다.','Original and masked versions side by side.'));break;
      case 'widen':{
        // Text is added above as well: keep the hidden sentence where the reader was looking.
        const top=()=>host.querySelector('.pick.is-hidden')?.getBoundingClientRect().top??0,was=top();
        d.compare.span*=2;render();
        (host.querySelector('[data-do="widen"]')||$('#compareTitle')).focus({preventScroll:true});
        window.scrollBy({top:top()-was,behavior:'instant'});break}
      case 'closeCompare':d.compare=null;render({focus:'[data-do="compare"]'});break;
      case 'check':checkInput();break;
      case 'file':$('#openTxt').click();break;
      case 'cancel':stat.edit=false;stat.input=d.raw;stat.check=d.mode;render();break;
      case 'clear':{
        const wipe=()=>{setUndo();stat.mine=null;stat.input='';stat.edit=true;render();$('#draft').focus({preventScroll:true})};
        const dn=stat.mine?decided(stat.mine):0,mn=stat.mine?noted(stat.mine):0;
        if(!stat.mine||!hasLog(stat.mine)){wipe();break}
        openDialog('confirm',t('원고를 지울까요?','Clear this draft?'),'<p>'+t('원고와 함께 이 원고의 판단 '+dn+'건, 메모 '+mn+'건'+pastNote(stat.mine)[0]+'도 화면에서 지워집니다. ‘이전 원고 복원’으로 한 번 되돌릴 수 있습니다. 판단 기록을 남기려면 먼저 ‘기록 저장’으로 내려받으세요.','Clearing the text also clears '+dn+' decision(s) and '+mn+' note(s) for it'+pastNote(stat.mine)[1]+'. You can restore the previous draft once. Export your decisions first if you want to keep them.')+'</p><div class="dialog-actions">'+button('yes',t('원고 지우기','Clear text'),null,'btn main compact')+button('no',t('취소','Cancel'),null,'btn compact')+'</div>');
        $('[data-do="yes"]').onclick=()=>{$('#modal').close();wipe()};
        $('[data-do="no"]').onclick=()=>$('#modal').close();
        break}
      case 'clearLog':
        openDialog('confirm',t('판단 기록을 지울까요?','Clear your decisions?'),'<p>'+t('이 원고의 판단 '+decided(d)+'건과 메모 '+noted(d)+'건'+pastNote(d)[0]+'을 지웁니다. 원고는 그대로 둡니다. 지운 기록은 되돌릴 수 없으니 필요하면 먼저 ‘기록 저장’으로 내려받으세요.','This clears '+decided(d)+' decision(s) and '+noted(d)+' note(s)'+pastNote(d)[1]+'. Your text stays. This cannot be undone, so export first if you need them.')+'</p><div class="dialog-actions">'+button('yes',t('판단 기록 지우기','Clear decisions'),null,'btn main compact')+button('no',t('취소','Cancel'),null,'btn compact')+'</div>');
        $('[data-do="yes"]').onclick=()=>{$('#modal').close();d.records=R.open(d.s,d.groups,d.rev);d.past=[];d.revisions=d.revisions.slice(-1);d.history=[];d.done=false;d.conceal=false;d.compare=null;d.cursor=d.order[0]??-1;render();announce(t('판단 기록을 지웠습니다. 원고는 그대로입니다.','Decisions cleared. Your text is unchanged.'))};
        $('[data-do="no"]').onclick=()=>$('#modal').close();
        break;
      case 'undoInput':
        if(stat.undo){let previous=stat.undo;setUndo();if(!stat.undo.input&&!stat.undo.mine)stat.undo=null;Object.assign(stat,previous);if(!stat.input&&!stat.mine)stat.undo=null;render();announce(t('원고를 복원했습니다.','Draft restored.'))}
        break;
      case 'restart':stat.cache.delete(d.kind+'/'+d.lang);render();break;
      case 'history':showLog(d);break;
      case 'export':exportModal(d);break;
      case 'next':proceed(d);break;
      case 'unjudge':decide(null);break;
      case 'undo':{
        const item=d.history.pop();if(!item)break;
        Object.assign(d.records[item.i],item.prev);
        pick(item.i);announce(t('직전 판단을 되돌렸습니다.','Last decision undone.'));break
      }
    }
  }
  // On the document, because clicking plain text moves the focus out of the desk.
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&host.querySelector('.mask-compare')&&!$('#modal').open){e.preventDefault();handleTask('closeCompare')}
  });
  function refreshBottom(d){const f=host.querySelector('.desk-bottom');if(f)f.outerHTML=bottom(d)}
  host.addEventListener('click',e=>{
    const b=e.target.closest('[data-do],[data-pick],[data-choose],[data-hide],[data-tag]');
    if(!b||b.disabled)return;
    if(b.hasAttribute('data-pick')){
      if(!b.matches('button')&&String(getSelection()).length)return;
      const isKeyboard=e.detail===0,idx=+b.dataset.pick;pick(idx);
      if(isKeyboard)host.querySelector('[data-pick="'+idx+'"]')?.focus({preventScroll:true});
    }else if(b.dataset.choose)decide(b.dataset.choose);
    else if(b.dataset.hide){
      if(!b.matches('button')&&String(getSelection()).length)return;
      const d=current(),[from,to]=b.dataset.hide.split('-').map(Number),pane=b.matches('.pick');
      d.compare.hide={from,to};noteCompare(d);
      render({focus:(pane?'.pick':'.dot-pick')+'[data-hide="'+b.dataset.hide+'"]'});
      announce(t(sentenceNo(from,to)+'을 가렸습니다.',sentenceNo(from,to)+' hidden.'));
    }else if(b.dataset.tag){
      const d=current(),rec=d.records[d.cursor];
      R.toggleTag(rec,b.dataset.tag);b.setAttribute('aria-pressed',rec.tags.includes(b.dataset.tag));refreshBottom(d);
    }
    else handleTask(b.dataset.do);
  });
  host.addEventListener('keydown',e=>{
    if(e.target.id==='draft'&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();checkInput()}
    if(e.target.matches('.frag,.pick')&&(e.key===' '||e.key==='Enter')){e.preventDefault();e.target.click()}
  });
  host.addEventListener('input',e=>{
    if(e.target.id==='draft'){
      stat.input=e.target.value;updateInput()
    }else if(e.target.id==='memo'){
      const d=current();
      d.records[d.cursor].note=e.target.value.trim()?e.target.value:'';refreshBottom(d)
    }else if(e.target.id==='scopeWho'){
      const d=current();R.setScope(d.records[d.cursor],'character',e.target.value)
    }
  });
  host.addEventListener('change',async e=>{
    const field=e.target;
    if(field.id==='checkLang'){stat.check=field.value;updateInput()}
    else if(field.id==='scope'){
      const d=current(),who=$('#scopeWho');
      R.setScope(d.records[d.cursor],field.value,who.value);
      who.hidden=field.value!=='character';if(!who.hidden)who.focus();
      refreshBottom(d)
    }
    else if(field.id==='sample'){rememberScroll();stat.sample=field.value;stat.sourceLang=ui();render();$('#sample').focus({preventScroll:true})}
    else if(field.id==='openTxt'&&field.files[0]){
      const f=field.files[0];field.value='';
      if(!/\.(txt|md)$/i.test(f.name)||f.size>500000){toast(t('500KB 이하의 UTF-8 TXT 또는 MD 파일을 골라 주세요.','Choose a UTF-8 TXT or MD file up to 500 KB.'));return}
      try{
        const content=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
        if(!field.isConnected)return;
        if(content.includes('\u0000'))throw Error();
        loadInput(content.replace(/\r\n?/g,'\n'));
      }catch{toast(t('UTF-8 형식의 텍스트를 읽을 수 있습니다.','Use a UTF-8 plain text file.'))}
    }
  });
  $$('.modes button').forEach(b=>b.addEventListener('click',()=>mode(b.dataset.mode)));
  $$('[data-start]').forEach(a=>a.addEventListener('click',()=>{
    if(a.dataset.start==='sample'){mode('sample',{sample:'tide'});if(current().done){current().done=false;pick(current().order[0])}}
    else mode('mine');
  }));
  function onLanguage(){
    rememberScroll();
    if(stat.sample!=='e0')stat.sourceLang=ui();
    render();
  }
  function profile(){
    const d=current();
    if(!d||stat.mode==='mine'&&stat.edit)return [];
    return d.records.filter(r=>r.decision).map(r=>({kind:r.basis.type,label:ruleNames()[r.basis.type],action:actionName(r.decision.action),kept:r.decision.action==='keep'}));
  }
  render();
  return {onLanguage,mode,profile,ruleNames};
};

