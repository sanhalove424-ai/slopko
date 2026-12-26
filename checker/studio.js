'use strict';
window.createStudio = function({t, ui, $, $$, icon, esc, toast, openDialog, copyText, go}){
  const engine = window.SlopKO;
  const host = $('#workspace');
  const LIMIT = 50000;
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
  const stat = {
    prior:null,pending:null,mode:'sample',sample:'tide',sourceLang:'ko',
    cache:new Map(), mine:null, input:'', check:'auto', edit:true, undo:null, on:[]
  };
  // 작가 판정에서 실제로 걸린 곳이 드물었던 표시는 처음에 꺼 둔다. stat.on에는 작가가 켠 것만 들어간다.
  const OPTIONAL=engine.OPTIONAL,offRules=on=>OPTIONAL.filter(k=>!on.includes(k));
  const optionalName=k=>({E:t('문장 끝 반복','Repeated endings'),N:t('‘…가 아니라’ 대조','Contrasts with “…가 아니라”')})[k];
  // 문장보다 인물의 처지를 먼저 묻는다. state: null 아직, ok 답함, hold 막힘(문장 표시를 접음), skip 건너뜀.
  const newScene=()=>({who:'',why:'',stake:'',state:null,at:null});
  const answered=d=>Boolean(d&&(d.scene.why.trim()||d.scene.stake.trim()));
  const holding=d=>d.kind==='mine'&&d.scene.state!=='ok'&&d.scene.state!=='skip';
  let autoTimer=0, readId=0;
  const detect = (s)=>engine.detectLang(s)||'ko';
  const doclang = (s,mode)=>mode==='auto'?detect(s):mode;
  const langName=lang=>lang==='ko'?t('한국어','Korean'):t('영어','English');
  function checkState(raw,mode,kind,on=stat.on){
    const s=raw.normalize('NFC'),lang=doclang(s,mode),A=engine.analyze(s,lang,offRules(on));
    const groups=engine.buildGroups(A);
    const order=groups.map(g=>g.i);
    const byLine=Object.create(null);
    groups.forEach(g=>g.rows.forEach(row=>{byLine[row.i]=g.i}));
    return {raw,s,A,lang,mode,kind,on:[...on],scene:newScene(),groups,order,byLine,dec:new Map(),memo:new Map(),past:new Map(),orphans:[],cursor:order[0]??-1,
      conceal:false,done:false,scroll:0,history:[],id:Date.now().toString(36)+'-'+(++readId)};
  }
  const scopes=['scene','character','work'],tags=['repeat','pace','voice','payoff','like'];
  const scopeName=k=>({scene:t('이 장면만','This scene'),character:t('인물 말버릇','Character voice'),work:t('작품 전체','Whole work')})[k];
  const tagName=k=>({repeat:t('의도한 반복','Intended repeat'),pace:t('속도','Pace'),voice:t('인물 목소리','Voice'),payoff:t('나중에 회수','Pays off later'),like:t('그냥 좋음','I like it')})[k];
  const newId=()=>'p-'+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
  const cutText=(d,g)=>g.text??(g.text=d.s.slice(g.rows[0].start,g.rows[g.rows.length-1].end));
  const nearText=(d,g)=>[d.A.sentences[g.from-1]?.text||'',d.A.sentences[g.to+1]?.text||''];
  const around=(d,text)=>d.groups.filter(g=>cutText(d,g)===text);
  const reasonsOf=g=>g.reasons.map(r=>({rule:r.rule,match:r.t,count:r.n||undefined}));
  // D는 여덟 문장 안의 밀집이라 다른 문장을 고쳐도 붙거나 빠진다. 이 문장의 규칙이 바뀐 것으로 치지 않는다.
  const ruleSet=rs=>[...new Set(rs.map(r=>r.rule).filter(k=>k!=='D'))].sort().join(',');
  const sameRules=(x,g)=>x.type===g.type&&(!x.reasons?.length||ruleSet(x.reasons)===ruleSet(g.reasons));
  // 같은 구절이 여럿이면 몇 번째 것이었는지와 나머지의 앞뒤 문장도 적어 둔다. 판단하지 않은 구절과 섞이지 않게 하려는 것이다.
  const toRecord=(d,g)=>{
    const [prev,next]=nearText(d,g),text=cutText(d,g),all=around(d,text);
    return {text,prev,next,same:all.length>1?all.map(x=>nearText(d,x)):undefined,nth:all.length>1?all.indexOf(g):undefined,
      type:g.type,reasons:reasonsOf(g),dec:d.dec.get(g.key)||null,past:d.past.get(g.key)||undefined,note:d.memo.get(g.key)||''}
  };
  const touched=(d,g)=>d.dec.has(g.key)||d.memo.has(g.key)||d.past.has(g.key);
  const records=d=>d.groups.filter(g=>touched(d,g)).map(g=>toRecord(d,g)).concat(d.orphans);
  // 새 원고에서 구절의 앞 세 문장과 뒤 세 문장. 바로 곁이 가장 센 근거이고, 사이에 문장이 끼었으면 약한 근거다.
  const sides=(d,g)=>[[1,2,3].map(k=>d.A.sentences[g.from-k]?.text||''),[1,2,3].map(k=>d.A.sentences[g.to+k]?.text||'')];
  function near([p,n],[before,after],lines){
    if(p===before[0]&&n===after[0])return 4;
    const a=!p?+!before[0]:p===before[0]?2:+before.includes(p),b=!n?+!after[0]:n===after[0]?2:+after.includes(n);
    if(a===2||b===2)return a+b;
    return a&&b?2:p&&a&&n&&!lines.has(n)||n&&b&&p&&!lines.has(p)?1:0;
  }
  // 편집 직전과 직후의 단락만 메모리에서 대조한다. 단락 본문을 기록 파일에 추가하지 않는다.
  function paragraphKey(d,g){
    const start=g.rows[0].start,end=g.rows[g.rows.length-1].end;
    const a=d.s.lastIndexOf('\n',start-1)+1,b=d.s.indexOf('\n',end);
    return (start-a)+'/'+d.s.slice(a,b<0?d.s.length:b);
  }
  function uniqueBest(scores){
    let top=0,index=-1;
    scores.forEach((v,i)=>{
      if(v>top){top=v;index=i}
      else if(v===top)index=-1;
    });
    return index;
  }
  // 먼저 양쪽에서 유일한 단락을 고정한다. 나머지는 본문 앞뒤 근거가 양방향으로 유일해야 한다.
  function align(a,b,lines,oldKeys,newKeys){
    const fit=a.map(()=>-1),used=new Set();
    oldKeys.forEach((key,i)=>{
      const j=newKeys.indexOf(key);
      if(j>=0&&newKeys.lastIndexOf(key)===j&&oldKeys.indexOf(key)===oldKeys.lastIndexOf(key)){
        fit[i]=j;used.add(j);
      }
    });
    const weights=a.map((pair,i)=>fit[i]>=0?null:b.map((side,j)=>used.has(j)?0:near(pair,side,lines)));
    weights.forEach((row,i)=>{
      if(!row)return;
      const j=uniqueBest(row);
      if(j>=0&&uniqueBest(weights.map(w=>w?.[j]||0))===i)fit[i]=j;
    });
    return fit;
  }
  // 따로 남긴 기록과 같은 판단인지. 같은 기록 파일을 다시 불러와도 겹쳐 쌓이지 않게 하려는 것이다.
  const twin=(a,b)=>['text','type','prev','next','nth','note'].every(k=>a[k]===b[k])&&['pid','action','scope','tag'].every(k=>a.dec?.[k]===b.dec?.[k])&&a.past?.pid===b.past?.pid&&steps(a).join()===steps(b).join();
  const logOf=x=>x.dec?.log||x.past?.log||[],step=h=>h.action+' '+h.at,steps=x=>logOf(x).map(step);
  const sameCall=(a,b)=>Boolean(a&&b&&a.pid===b.pid&&a.action===b.action);
  // 지금 이 자리에 있는 것이 불러온 기록을 다 담고 있는지. 메모, 적용 범위, 이유 태그, 바꾼 이력 가운데 하나라도 새것이면 아니다.
  function covers(d,g,x){
    const dec=d.dec.get(g.key),had=steps({dec,past:d.past.get(g.key)});
    return (!x.note||x.note===d.memo.get(g.key))&&(!x.dec||sameCall(dec,x.dec)&&dec.scope===x.dec.scope&&(!x.dec.tag||x.dec.tag===dec.tag))&&steps(x).every(h=>had.includes(h));
  }
  const placed=(d,x)=>x.dec&&d.groups.some(g=>covers(d,g,x));
  // 이미 판단이나 메모가 있는 자리에 기록을 더한다. 비어 있던 메모와 이유 태그를 채우고 바꾼 이력을 합친다. 서로 다른 값이 하나라도 있으면 지금 것에 손대지 않는다.
  function fill(d,g,x){
    const dec=d.dec.get(g.key),note=d.memo.get(g.key);
    if(x.past||x.note&&note&&x.note!==note)return false;
    if(x.dec){
      if(!sameCall(dec,x.dec)||dec.scope!==x.dec.scope||x.dec.tag&&dec.tag&&x.dec.tag!==dec.tag)return false;
      const had=steps({dec}),log=[...x.dec.log.filter(h=>!had.includes(step(h))),...dec.log];
      if(log.every(h=>h.at))log.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0);
      d.dec.set(g.key,{...dec,tag:dec.tag||x.dec.tag,log});
    }
    if(x.note)d.memo.set(g.key,x.note);
    return true;
  }
  // 문장 번호가 아니라 구절 원문과 앞뒤 문장으로 판단을 옮긴다. 자리가 분명하지 않으면 옮기지 않고 따로 남긴다.
  function attach(d,recs,{source,exact=false}={}){
    let moved=0,same=0,fresh=0;const left=[],lines=new Set(d.A.sentences.map(x=>x.text));
    const texts=[...new Set(recs.map(x=>x.text))];
    texts.forEach(text=>{
      const spots=around(d,text),where=spots.map(g=>sides(d,g)),mine=recs.filter(x=>x.text===text);
      const live=mine.filter(x=>!x.why),known=live.find(x=>x.same)?.same,list=known||live.map(x=>[x.prev,x.next]);
      const prior=source&&live.length&&(known||spots.length>1)?around(source,text):[];
      const keys=prior.length===list.length?prior.map(g=>paragraphKey(source,g)):[];
      const fit=align(list,where,lines,keys,keys.length?spots.map(g=>paragraphKey(d,g)):[]);
      mine.forEach(x=>{
        let j=-1;
        if(x.why){
          // 따로 남긴 판단은 같은 구절이 모두 판단할 때 모습으로 돌아왔고 그 자리가 하나로 가려질 때만 되돌린다.
          const was=x.same||[[x.prev,x.next]],own=was.filter(p=>p[0]===x.prev&&p[1]===x.next);
          if(own.length===1&&spots.length===was.length&&was.every((p,k)=>near(p,where[k],lines)===4)&&(x.same||x.why!=='ambiguous'))j=was.indexOf(own[0]);
          else if(x.why==='ambiguous'||x.why==='rules'){left.push(x);return}
        }
        else{
          const i=known?x.nth??-1:live.indexOf(x);j=fit[i]??-1;
          // 같은 원문을 복원할 때만 순번을 믿는다. 해시가 없는 외부 기록은 해당하지 않는다.
          if(exact&&known&&spots.length===known.length&&where[i]&&near([x.prev,x.next],where[i],lines)===4)j=i;
          // 옛 원고에도 새 원고에도 하나뿐인데 앞뒤가 다 바뀐 경우. 옛 앞뒤 문장이 다른 곳에 남아 있으면 원래 자리는 지워졌거나 고쳐 쓴 것이다.
          if(j<0&&list.length===1&&spots.length===1&&!lines.has(x.prev)&&!lines.has(x.next))j=0;
        }
        const g=spots[j];
        if(g&&!sameRules(x,g)){if(!x.why&&(x.dec||x.note))fresh++;left.push({...x,why:'rules'});return}
        if(g&&touched(d,g)){
          if(covers(d,g,x)){same++;return}
          // 따로 남긴 기록으로는 채우지 않는다. 작가가 지운 메모가 다시 검사할 때 되살아나지 않게 하려는 것이다.
          if(!x.why&&fill(d,g,x)){moved++;return}
        }
        if(!g||touched(d,g)){if(!x.why&&(x.dec||x.note))fresh++;left.push({...x,why:!spots.length?(d.s.includes(text)?'recheck':'gone'):!g?'ambiguous':sameCall(d.dec.get(g.key),x.dec)?'differs':'taken'});return}
        if(x.dec)d.dec.set(g.key,x.dec);if(x.past)d.past.set(g.key,x.past);if(x.note)d.memo.set(g.key,x.note);
        if(x.dec||x.note)moved++;
      });
    });
    const kept=left.filter((x,i)=>!placed(d,x)&&![...d.orphans,...left.slice(0,i)].some(y=>twin(x,y))),count=a=>a.filter(x=>x.dec||x.note).length;
    d.orphans=d.orphans.concat(kept);return {moved,same:same+count(left)-count(kept),left:count(kept),fresh};
  }
  // 두 글에 똑같이 남은 문장의 수.
  function overlap(a,b){
    const count=new Map();let hit=0;b.A.sentences.forEach(x=>count.set(x.text,(count.get(x.text)||0)+1));
    a.A.sentences.forEach(x=>{const n=count.get(x.text)||0;if(n){hit++;count.set(x.text,n-1)}});
    return hit;
  }
  // 고친 원고인지 다른 원고인지. 분명할 때만 스스로 정하고 나머지는 작가에게 묻는다.
  // 아주 짧은 글은 한두 문장만 겹쳐도 절반이 넘는다. 세 문장이 못 되게 겹치면 긴 쪽에서도 절반이 넘어야 고친 원고로 본다.
  function relation(a,b){
    const hit=overlap(a,b),sizes=[a,b].map(d=>d.A.sentences.length),short=Math.max(1,Math.min(...sizes));
    if(hit>=short/2&&(hit>=3||hit>Math.max(...sizes)/2))return 'same';
    return hit<=short/10&&short>=10?'other':'ask';
  }
  // 불러온 기록이 이 원고의 것으로 보이는지. 구절만 같아서는 모자라고 바로 앞이나 뒤 문장도 함께 남아 있어야 한다.
  // few: 자리를 찾은 기록이 절반이 안 됨, thin: 구절은 있으나 앞뒤 문장이 다름, 빈 문자열: 이 원고의 기록.
  function doubt(d,recs){
    const live=recs.filter(x=>!x.why),found=live.filter(x=>around(d,x.text).length);
    if(found.length*2<live.length)return 'few';
    const known=found.filter(x=>x.prev||x.next);
    // 0.1.0 기록에는 앞뒤 문장이 없다. 서로 다른 구절이 둘 이상 맞을 때만 묻지 않는다.
    if(!known.length)return new Set(found.map(x=>x.text)).size>1?'':'thin';
    const near=known.filter(x=>around(d,x.text).some(g=>{const [p,n]=nearText(d,g);return x.prev&&x.prev===p||x.next&&x.next===n}));
    return near.length*2>=known.length?'':'thin';
  }
  // 이 탭 안에서만 버틴다(새로고침·이동). 탭을 닫으면 사라진다.
  const KEY='slopko/4';
  const pack=d=>d&&{raw:d.raw,mode:d.mode,id:d.id,parent:d.parent,on:d.on,scene:d.scene,recs:records(d)};
  // 같은 글에 그대로 되살린다. 자리를 못 찾았던 기록은 다시 붙이지 않고 그대로 둔다.
  const revive=(d,recs)=>{attach(d,recs.filter(x=>!x.why),{exact:true});d.orphans.push(...recs.filter(x=>x.why));return d};
  // on·scene이 없으면 0.1.1에서 하던 검토다. 보던 표시를 그대로 두고 인물 질문으로 끊지 않는다.
  const unpack=v=>v?Object.assign(revive(checkState(v.raw,v.mode,'mine',v.on||OPTIONAL),v.recs),{id:v.id,parent:v.parent,scene:v.scene||{...newScene(),state:'skip'}}):null;
  function save(){try{
    if(!stat.input&&!stat.mine&&!stat.prior&&!stat.pending){sessionStorage.removeItem(KEY);return}
    sessionStorage.setItem(KEY,JSON.stringify({input:stat.input,check:stat.check,edit:stat.edit,on:stat.on,mine:pack(stat.mine),prior:pack(stat.prior),pending:stat.pending}))
  }catch{}}
  function restore(){try{
    const v=JSON.parse(sessionStorage.getItem(KEY)||'null');if(!v)return;
    stat.input=v.input||'';stat.check=v.check||'auto';stat.edit=v.edit!==false;stat.on=v.on||(v.mine||v.prior?[...OPTIONAL]:[]);
    stat.mine=unpack(v.mine);stat.prior=unpack(v.prior);stat.pending=v.pending||null;
  }catch{}}
  // http로 연 페이지처럼 crypto.subtle이 없으면 해시만 비우고 나머지는 그대로 동작한다.
  const sha=async x=>!crypto.subtle?null:[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  const cacheKey=(name,lang)=>name+'/'+lang+'/'+stat.on.join('');
  function current(){
    if(stat.mode==='mine')return stat.mine;
    const name=stat.sample,lang=name==='e0'?'ko':stat.sourceLang;
    const k=cacheKey(name,lang);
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
    button('file',t('파일 열기','Open file'),'upload','btn tiny')+'<input type="file" accept=".txt,.md,text/plain,text/markdown" id="openTxt" hidden>'+button('loadLog',t('기록 불러오기','Import log'),'download','btn tiny')+'<input type="file" accept=".json,application/json" id="openLog" hidden></div></div>'+
    '<div class="input-body"><textarea id="draft" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="'+t('내 원고 입력','Enter your draft')+'" placeholder="'+t('검사할 문장이나 한 회차를 붙여 넣으세요.\\n텍스트 파일(.txt, .md)도 열 수 있습니다.','Paste a passage or a full chapter here.\\nYou can also open a plain text file (.txt or .md).').replace(/\\n/g,'&#10;')+'"></textarea>'+
    '<div class="input-count"><span id="draftCount"></span><div class="row">'+(stat.undo?button('undoInput',t('이전 원고 복원','Restore previous draft'),'reset','plain'):'')+button('rules',t('표시 고르기','Choose flags'),null,'plain')+button('clear',t('원고 지우기','Clear text'),null,'plain')+'</div></div></div>'+
    '<div class="desk-bottom"><div><div id="inputInfo" aria-live="polite"></div><span class="smalltext">'+t('원고와 판단, 메모는 이 탭을 닫으면 사라집니다.','Your text, decisions and notes are cleared when you close this tab.')+'</span></div><div class="row">'+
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
        const count=engine.buildGroups(engine.analyze(content.normalize('NFC'),actual,offRules(stat.on))).length;
        info.textContent=t('검사 언어 ','Language · ')+langName(actual)+'  ·  '+t('검토할 곳 '+count+'개',count+' passage'+(count===1?'':'s')+' to review');
      },260)
    }
  }
  function setUndo(){
    stat.undo={input:stat.input,check:stat.check,mine:stat.mine,prior:stat.prior,edit:stat.edit};
  }
  function loadInput(text){
    if(stat.mine&&stat.input===text){stat.mode='mine';stat.edit=true;render();return}
    if(stat.input||stat.mine)setUndo();
    stat.prior=stat.mine||stat.prior;
    stat.mode='mine';stat.input=text;stat.edit=true;stat.check='auto';stat.mine=null;render();
    $('#draft')?.focus({preventScroll:true});
  }
  // 단추를 누르지 않고 Esc나 닫기로 나가면 onClose를 부른다.
  const ask=(title,body,yes,no,onYes,onNo,onClose)=>{
    openDialog('confirm',title,'<p>'+body+'</p><div class="dialog-actions">'+button('yes',yes,null,'btn main compact')+button('no',no,null,'btn compact')+'</div>');
    const box=$('#modal');let picked=false;
    const pickOne=f=>()=>{picked=true;box.close();f()};
    $('[data-do="yes"]').onclick=pickOne(onYes);
    $('[data-do="no"]').onclick=pickOne(onNo);
    // close 이벤트는 늦게 온다. 그 사이 다음 질문이 열렸으면 그 창이 닫힐 때까지 기다린다.
    const closed=()=>{if(box.open)return;box.removeEventListener('close',closed);if(!picked)onClose()};
    box.addEventListener('close',closed);
  };
  function checkInput(){
    if(!stat.input.trim()||stat.input.length>LIMIT)return;
    if(stat.mine&&stat.mine.raw===stat.input&&stat.mine.mode===stat.check&&stat.mine.on.join()===stat.on.join()){showResult();return}
    const next=checkState(stat.input,stat.check,'mine'),before=stat.mine||stat.prior,kept=before?records(before):[],n=kept.filter(x=>x.dec||x.note).length;
    const told=answered(before),kin=kept.length||told?relation(before,next):'other';
    if(kin!=='ask'||!n&&!told){adopt(next,before,kin==='same',n);return}
    ask(t('앞 원고를 고친 글인가요?','Is this a revision of the last draft?'),
      t('앞 원고에 남긴 '+[n?'판단과 메모 '+n+'건':'',told?'인물 질문의 답':''].filter(Boolean).join(', ')+'이 있습니다. 고친 글이면 이어 가고, 다른 글이면 새로 시작합니다. 새로 시작해도 ‘이전 원고 복원’으로 한 번 돌아갈 수 있습니다.','The last draft has '+[n?n+' decision(s) or note(s)':'',told?'answers about the character':''].filter(Boolean).join(' and ')+'. Carry them over if this is a revision, or start fresh if it is a different text. You can still restore the previous draft once.'),
      t('고친 글, 이어 가기','Revision, carry over'),t('다른 글, 새로 시작','Different, start fresh'),()=>adopt(next,before,true,n),()=>adopt(next,before,false,n),
      ()=>{if(stat.pending)toast(t('불러온 기록은 아직 붙이지 않았습니다. 원고를 검사하면 이어서 붙습니다.','The imported log has not been placed yet. It will be placed when you check a draft.'))});
  }
  function adopt(next,before,same,n){
    if(before)stat.undo={input:before.raw,check:before.mode,mine:before,prior:null,edit:false};
    stat.mine=next;stat.prior=null;
    if(before&&same){
      // 막혀서 고치러 갔던 원고면 인물 질문부터 다시 본다.
      next.scene={...before.scene,state:before.scene.state==='hold'?null:before.scene.state};
      const r=attach(next,records(before),{source:before,exact:before.s===next.s});next.id=before.id;next.parent=before.parent;
      if(before.s!==next.s)sha(before.s).then(h=>{next.parent=h;save()});
      if(n)toast(t((r.moved?'판단과 메모 '+r.moved+'건을 이어 왔습니다. ':'')+(r.left?'다시 확인할 '+r.left+'건은 판단 기록에 따로 남겼습니다.':''),r.moved+' carried over.'+(r.left?' '+r.left+' without a place kept in the review log.':'')));
    }else if(n)toast(t('다른 원고로 보고 새로 시작했습니다. 앞 원고의 판단 '+n+'건은 원고 편집의 ‘이전 원고 복원’으로 볼 수 있습니다.','Started fresh as a different text. Use “Restore previous draft” in the editor to get back '+n+' decision(s).'));
    showResult();
  }
  function showResult(){
    stat.edit=false;render();go('#demo');
    announce(holding(stat.mine)?t('문장을 보기 전에 인물부터 묻습니다.','Before the sentences, a question about the character.'):t('검사 완료. 검토할 곳 '+stat.mine.groups.length+'개.','Check complete. '+stat.mine.groups.length+' passages.'));
    if(stat.pending)mergeLog();
  }
  // 불러온 기록을 붙인다. 지금 판단이 먼저이고, 기록에 적힌 원고 해시가 다르면 알린다.
  async function mergeLog(){
    const file=stat.pending,d=stat.mine,hash=await sha(d.s);if(stat.mine!==d||stat.pending!==file)return;
    const trial=checkState(d.raw,d.mode,'mine'),own=records(d);
    const exact=!!hash&&file.doc.hash===hash;
    revive(trial,own);const r=attach(trial,file.recs,{exact}),n=r.moved+r.left;
    const skipped=file.skipped?t(' 읽지 못한 '+file.skipped+'건은 건너뛰었습니다.',' Skipped '+file.skipped+' unreadable.'):'';
    const theirs=file.doc.scene,told=!answered(d)&&theirs,mine=own.length||answered(d);
    const kept=theirs&&!told&&['who','why','stake'].some(k=>theirs[k].trim()!==d.scene[k].trim());
    const done=()=>{
      trial.scene=told?{...theirs,state:d.scene.state||theirs.state}:d.scene;
      Object.assign(trial,{id:mine?d.id:file.doc.id||d.id,parent:mine?d.parent:exact?file.doc.parent:file.doc.hash||d.parent,history:d.history,cursor:d.cursor,scroll:d.scroll});
      stat.mine=trial;stat.pending=null;render();
      const placedNote=!n?(told?t('인물 질문의 답을 불러왔습니다.','Answers about the character loaded.'):kept?'':t('이미 모두 들어 있는 기록입니다.','Every record in this log is already here.')):t('기록 '+n+'건 가운데 '+r.moved+'건을 붙였습니다.'+(r.left?' '+r.left+'건은 판단 기록에 따로 남겼습니다.':'')+(exact||!file.doc.hash?'':' 기록을 저장한 뒤에 원고가 바뀌었습니다.'),r.moved+' of '+n+' record(s) placed.'+(r.left?' '+r.left+' kept in the review log.':'')+(exact||!file.doc.hash?'':' The draft has changed since this log was saved.'));
      toast((placedNote+(kept?t(' 인물 질문은 지금 답을 그대로 두었습니다.',' Your current answers about the character were kept.'):'')+skipped).trim());
    };
    const drop=()=>{stat.pending=null;save();toast(t('기록을 불러오지 않았습니다.','The log was not imported.'))};
    // 해시나 원고 ID가 같으면 이 원고의 기록이다. 새로 붙일 것이 없을 때도 묻지 않는다.
    const why=exact||file.doc.id&&file.doc.id===d.id||!n&&!told?'':file.recs.some(x=>!x.why)?doubt(d,file.recs):'scene';
    if(!why){done();return}
    ask(why==='few'?t('다른 원고의 기록 같습니다','This log may be from another draft'):t('이 원고의 기록이 맞나요?','Is this log from this draft?'),
      (why==='few'?t('기록 '+n+'건 가운데 '+r.moved+'건만 이 원고에서 자리를 찾았습니다. 그래도 불러오면 나머지는 판단 기록에 따로 남습니다.','Only '+r.moved+' of '+n+' record(s) match this draft. If you import anyway, the rest stay in the review log.')
      :why==='thin'?t('판단한 구절은 이 원고에도 있지만 앞뒤 문장이 달라, 우연히 같은 문장일 수 있습니다. 이 원고의 기록일 때만 불러오세요.','The reviewed passage appears in this draft, but the sentences around it differ. Import only if this log belongs to this draft.')
      :t('판단한 구절로는 어느 원고의 기록인지 가릴 수 없습니다. 이 원고의 기록일 때만 불러오세요.','The log has no passage that shows which draft it came from. Import only if it belongs to this draft.'))+esc(skipped),
      why==='few'?t('그래도 불러오기','Import anyway'):t('이 원고의 기록, 불러오기','Yes, import'),t('불러오지 않기','Do not import'),done,drop,drop);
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
    if(holding(d))return esc(d.s);
    const g=d.groups[d.cursor],rows=d.A.sentences;
    let hide=null;
    if(d.conceal&&g&&!d.done)hide=g;
    let pieces=[],last=-1,selId=new Set();
    for(const row of rows){
      if(hide&&row.i>=hide.from&&row.i<=hide.to)continue;
      if(last>=0){
        const end=rows[last].end;
        if(row.i===last+1)pieces.push(esc(d.s.slice(end,row.start)));
        else{
          const before=d.s.slice(end,rows[last+1].start),after=d.s.slice(rows[row.i-1].end,row.start);
          pieces.push(esc(before.length>=after.length?before:after))
        }
      }
      last=row.i;
      const id=d.byLine[row.i];
      if(id==null){pieces.push(esc(row.text));continue}
      const grp=d.groups[id],active=!d.done&&id===d.cursor,action=d.dec.get(grp.key)?.action;
      let flags=' class="frag'+(active?' is-current':'')+(action?' judged':'')+'"';
      pieces.push('<span role="button" tabindex="'+(selId.has(id)?'-1':'0')+'" aria-pressed="'+active+'"'+flags+' data-pick="'+id+'">'+painted(row,d,grp)+'</span>');
      selId.add(id);
    }
    if(!pieces.length)return '<span class="blank">'+t('이 대목을 가리면 남는 문장이 없습니다.','Hiding this passage leaves no other sentences.')+'</span>';
    return pieces.join('')
  }
  function comparePanes(d){
    const g=d.groups[d.cursor],S=d.A.sentences,a0=g.rows[0].start,b0=g.rows[g.rows.length-1].end;
    const a=d.s.lastIndexOf('\n',Math.max(0,S[Math.max(0,g.from-6)].start-1))+1;
    const e=d.s.indexOf('\n',S[Math.min(S.length-1,g.to+6)].end),b=e<0?d.s.length:e;
    const L=d.s.slice(a,a0),R=d.s.slice(b0,b),l=L.trimEnd(),r=R.trimStart(),gl=L.slice(l.length),gr=R.slice(0,R.length-r.length);
    const pane=(id,name,html)=>'<section class="pane" aria-labelledby="'+id+'"><h4 id="'+id+'">'+name+'</h4><div class="pane-text" lang="'+d.lang+'">'+html+'</div></section>';
    return '<div class="panes">'+pane('pOrig',t('원본','Original'),esc(L)+'<mark class="aqua">'+esc(d.s.slice(a0,b0))+'</mark>'+esc(R))+
      pane('pMask',t('가린 판','Without it'),esc(l)+'<i class="seam" role="img" aria-label="'+t('가린 자리','Hidden here')+'"></i>'+esc(l&&r?(gl.length>=gr.length?gl:gr):'')+esc(r))+'</div>'
  }
  function passageTools(d){
    if(holding(d))return '<div class="paper-tools"><span>'+t('문장 표시는 인물 질문 다음에 나옵니다.','Sentence flags come after the question about the character.')+'</span></div>';
    if(!d.groups.length)return '';
    const g=d.groups[d.cursor];
    if(d.done)return '<div class="paper-tools">'+icon('check')+t('표시 확인 완료 · 원문 그대로','All flags reviewed · original intact')+'</div>';
    const n=g.rows.length,mask=d.conceal;
    return '<div class="paper-tools"><span>'+ (mask?t('선택한 '+n+'문장을 잠시 가렸습니다.',n+' sentence'+(n>1?'s':'')+' hidden temporarily.'):t('밑줄 친 문장을 선택해 보세요.','Select an underlined sentence.'))+'</span><span class="mask-pair"><button class="mask-link wide-only" aria-pressed="'+!!d.compare+'" data-do="compare">'+(d.compare?t('비교 닫기','Close'):t('나란히 비교','Compare'))+'</button><button class="mask-link" aria-pressed="'+mask+'" data-do="hide">'+icon(mask?'eye':'hide')+(mask?t('원문 다시 보기','Restore passage'):t((n===1?'한 문장':n===2?'두 문장':n+'문장')+' 가려 읽기','Hide '+n+' sentence'+(n>1?'s':'')))+'</button></span></div>'
  }
  function noHits(d){
    const off=d.lang==='ko'?offRules(d.on):[];
    return '<div class="zero">'+sceneLine(d)+icon('scan')+'<h3>'+t('표시한 문장이 없습니다','No matches')+'</h3><p>'+t('문제가 없다는 뜻은 아닙니다. 등록된 표현과 반복만 찾았고, 인물의 동기나 장면의 개연성은 판단하지 않았습니다.','This does not mean the draft has no problems. Only listed phrases and repetition were checked, not character motivation or scene logic.')+'</p>'+
      (off.length?'<p class="off-note">'+t('꺼 둔 표시: ','Turned off: ')+esc(off.map(optionalName).join(', '))+' '+button('rules',t('표시 고르기','Choose flags'),null,'plain')+'</p>':'')+button(d.kind==='mine'?'edit':'mine',t('다른 원고 검사','Check another draft'),'doc','btn compact')+'</div>'
  }
  function summary(d){
    const badges=actions.map(a=>[a,[...d.dec.values()].filter(rec=>rec.action===a).length]).filter(c=>c[1]).map(([a,n])=>'<span>'+esc(actionName(a))+' <b>'+n+'</b></span>').join('');
    return '<div class="summary"><div class="summary-head">'+icon('check')+t('표시 확인 완료','All flags reviewed')+'</div><h3>'+t('원문은 그대로입니다.','Your text is untouched.')+'</h3><div class="badges">'+badges+'</div><p>'+t('표시한 문장만 모두 확인했습니다. 표시가 없던 문장과 장면, 인물까지 본 것은 아닙니다. 아래에서 판단 기록을 저장하거나, 문장을 다시 선택해 결정을 바꿀 수 있습니다.','You have reviewed every flagged line. Unflagged lines, scenes and characters were not assessed. Save your review below or select any line to change your call.')+'</p><div class="summary-actions">'+button('history',t('판단 다시 보기','Review decisions'),'marklist','btn compact')+button(d.kind==='mine'?'edit':'mine',d.kind==='mine'?t('원고 편집','Edit draft'):t('내 원고 검사','Check my draft'),'doc','btn main compact')+'</div></div>'
  }
  // 답한 내용은 문장을 볼 때도 위에 남겨 두고, 누르면 질문으로 돌아간다.
  function sceneLine(d){
    if(d.kind!=='mine')return '';
    const s=d.scene,text=answered(d)?(s.who.trim()?s.who.trim()+' · ':'')+(s.why.trim()||s.stake.trim()):'';
    return '<button type="button" class="scene-line" data-do="sceneEdit"><b>'+t('인물','Character')+'</b><span>'+(text?esc(text):t('건너뛴 인물 질문에 답하기','Answer the question you skipped'))+'</span></button>'
  }
  function sceneStep(d){
    const s=d.scene,head='<div class="review-header"><div>'+icon('eye')+t('문장보다 먼저, 인물','Character before sentences')+'</div></div>';
    if(s.state==='hold')return head+'<div class="review-content scene-step"><h3>'+t('문장 표시를 접어 두었습니다','Sentence flags are folded away')+'</h3>'+
      '<p class="prompt">'+t('인물의 처지가 바뀌면 고칠 문장도 달라집니다. 원고를 먼저 고치고 다시 검사하면 이 질문부터 이어집니다.','If the character’s situation changes, so will the lines worth fixing. Revise the draft first; the next check starts from this question again.')+'</p>'+
      '<div class="scene-actions">'+button('edit',t('원고 고치기','Revise the draft'),'pencil','btn main compact')+button('sceneEdit',t('답 다시 쓰기','Change my answers'),null,'btn compact')+button('sceneSkip',t('그래도 문장 보기','Show the flags anyway'),null,'plain')+'</div></div>';
    const area=(id,key,label,hint)=>'<label for="'+id+'">'+label+'</label><textarea id="'+id+'" data-scene="'+key+'" maxlength="500" rows="2" spellcheck="false" placeholder="'+hint+'">'+esc(s[key])+'</textarea>';
    return head+'<div class="review-content scene-step">'+
      '<p class="prompt">'+t('장면 하나, 인물 하나를 골라 답해 보세요. 답이 막히면 문장보다 인물의 처지를 먼저 고칠 때일 수 있습니다.','Pick one scene and one character. If you cannot answer, the situation may need work before the sentences do.')+'</p>'+
      '<label for="sceneWho">'+t('누구의 어떤 장면인가요?','Whose scene is it?')+'</label><input id="sceneWho" data-scene="who" maxlength="80" autocomplete="off" spellcheck="false" placeholder="'+t('예: 검은 물 앞에 선 병사','e.g. the soldier facing the black water')+'" value="'+esc(s.who)+'">'+
      area('sceneWhy','why',t('이 사람은 지금 왜 이렇게 하나요?','Why is this person doing this now?'),t('예: 물러서면 뒤의 마을이 잠긴다.','e.g. If he steps back, the village behind him floods.'))+
      area('sceneStake','stake',t('안 하면 무엇을 잃나요?','What do they lose by not doing it?'),t('예: 지키겠다고 한 약속과 동생.','e.g. A promise, and his brother.'))+
      '<div class="scene-actions">'+button('sceneOk',t('답했어요, 문장 보기','Answered, show the flags'),null,'btn main compact')+button('sceneHold',t('막혀요, 표시 접어 두기','Stuck, fold the flags away'),null,'btn compact')+button('sceneSkip',t('건너뛰기','Skip'),null,'plain')+'</div>'+
      '<p class="scene-fine">'+t('답을 채점하지 않습니다. 답은 이 탭에만 있고, 기록을 저장하면 함께 들어갑니다.','Your answers are not scored. They stay in this tab and are included when you export.')+'</p></div>'
  }
  function reviewer(d){
    if(holding(d))return sceneStep(d);
    if(!d.groups.length)return noHits(d);
    if(d.done)return summary(d);
    const g=d.groups[d.cursor],pos=d.order.indexOf(d.cursor);
    const rec=d.dec.get(g.key),memo=d.memo.get(g.key)||'',n=d.groups.length;
    const labels=ruleNames();
    const why=[...new Set(g.reasons.map(r=>phrase(r)))];
    const line=g.from===g.to?t((g.from+1)+'번째 문장', 'Sentence '+(g.from+1)):t((g.from+1)+'~'+(g.to+1)+'번째 문장','Sentences '+(g.from+1)+'–'+(g.to+1));
    const crop=why.slice(0,4).map(x=>'<span>'+esc(x)+'</span>').join('');
    const full=why.length>4?'<details class="more-token"><summary>'+t('근거 '+(why.length-4)+'개 더 보기','Show '+(why.length-4)+' more')+'</summary>'+why.slice(4).map(x=>'<span>'+esc(x)+'</span>').join('')+'</details>':'';
    const picks=d.order.length<6&&n>1?'<div class="direct-choice">'+d.order.map((id,i)=>'<button class="dot-pick" data-pick="'+id+'" aria-label="'+esc(labels[d.groups[id].type])+'" title="'+esc(labels[d.groups[id].type])+'" aria-pressed="'+(d.cursor===id)+'">'+(d.dec.has(d.groups[id].key)?icon('check'):i+1)+'</button>').join('')+'</div>':n>1?button('history',t('목록','List'),'marklist','plain'):'';
    const keyGroup=g.type==='XT'||g.type==='X'||g.type==='T'||g.type==='V'||g.type==='G';
    return sceneLine(d)+'<div class="review-header"><div>'+icon('scan')+t('검토할 곳','Review')+' <b>'+(pos+1)+' / '+n+'</b></div>'+picks+'</div>'+
      '<div class="review-content"><div class="line-no">'+line+'</div><h3>'+esc(labels[g.type])+'</h3><div class="reasons'+(keyGroup?' gold':'')+'" lang="'+d.lang+'">'+crop+full+'</div><p class="prompt">'+esc(prompts(g,d))+'</p></div>'+
      '<div class="verdict"><details class="memo"'+(memo?' open':'')+'><summary>'+icon('pencil')+t('판단 이유 메모','Note your reason')+'</summary><textarea id="memo" maxlength="500" rows="2" spellcheck="false" aria-label="'+t('판단 이유','Decision note')+'" placeholder="'+t('예를 들어, 이 반복이 있어야 마지막 대사가 산다.','For example: the last line needs this repetition.')+'">'+esc(memo)+'</textarea></details>'+
      '<div class="choices" role="group" aria-label="'+t('작가의 판단','Your decision')+'">'+actions.map(a=>'<button class="choice" data-choose="'+a+'" aria-pressed="'+(a===rec?.action)+'">'+icon(actIcon[a])+actionName(a)+'</button>').join('')+'</div>'+
      (rec?.action==='keep'?'<div class="why-keep"><div role="group" aria-label="'+t('살린 이유','Why keep it')+'">'+tags.map(k=>'<button type="button" class="tag" data-tag="'+k+'" aria-pressed="'+(rec.tag===k)+'">'+tagName(k)+'</button>').join('')+'</div><label>'+t('적용','Applies to')+' <select id="scope">'+options(scopes,rec.scope,scopeName)+'</select></label></div>':'')+
      (rec?'<div class="choice-foot">'+button('unjudge',t('선택 취소','Clear decision'),null,'plain')+button('next',d.dec.size===n?t('결과 보기','Summary'):t('다음 표시','Next flag'),null,'plain')+'</div>':'')+'</div>'
  }
  function bottom(d){
    const n=d.dec.size;
    const label=holding(d)?t(d.A.stats.sentences+'문장 · 표시 접어 둠',d.A.stats.sentences+' sentences · flags folded'):t(d.A.stats.sentences+'문장 중 '+d.A.candidates.length+'문장 표시',d.A.candidates.length+' of '+d.A.stats.sentences+' sentences flagged');
    return '<div class="desk-bottom"><div class="bottom-label"><span>'+label+'</span>'+(d.groups.length&&!holding(d)?'<span class="count">'+t('판단 ','Decisions ')+n+' / '+d.groups.length+'</span>':'')+
      (d.history.length&&!holding(d)?button('undo',t('되돌리기','Undo'),'reset','plain'):'')+'</div><div class="tools">'+
      (d.kind==='mine'&&!holding(d)?button('rules',t('표시 고르기','Choose flags'),null,'plain'):'')+
      ((d.groups.length||d.orphans.length)&&!holding(d)?button('history',t('판단 기록','Review log'),'marklist','plain'):'')+
      (n||d.memo.size||d.orphans.length||answered(d)?button('export',t('기록 저장','Export'),'download','btn tiny'):'')+
      (d.kind!=='mine'&&d.groups.length?button('restart',t('다시 체험','Restart'),'reset','plain'):'')+
      (d.kind==='mine'&&(n||d.memo.size||d.orphans.length)?button('clearLog',t('판단 기록 지우기','Clear decisions'),'reset','plain'):'')+'</div></div>'
  }
  function render(opt={}){
    clearTimeout(autoTimer);save();
    $$('.modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===stat.mode?'true':'false'));
    if(stat.mode==='mine'&&stat.edit){
      host.innerHTML=inputView();$('#draft').value=stat.input;updateInput();return
    }
    const d=current();
    host.innerHTML='<div class="desk">'+draftHeader(d)+'<div class="desk-body"><div class="paper'+(d.conceal&&!d.done&&!holding(d)?' masked':'')+'">'+passageTools(d)+'<div id="manuscript" tabindex="0" aria-label="'+t('원고 본문','Draft')+'" lang="'+d.lang+'"'+(d.compare&&!d.done&&!holding(d)?' hidden':'')+'>'+pageText(d)+'</div>'+(d.compare&&!d.done&&!holding(d)?comparePanes(d):'')+'</div><div class="review" id="review">'+reviewer(d)+'</div></div>'+bottom(d)+'</div>';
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
    rememberScroll();d.cursor=idx;d.conceal=false;d.done=false;
    render({reveal:true});
    announce(ruleNames()[d.groups[idx].type]);
  }
  function proceed(d){
    if(d.dec.size===d.groups.length){d.done=true;d.conceal=false;render({focus:'[data-do="history"]'});announce(t('표시 확인 완료','All flags reviewed'));return}
    const at=d.order.indexOf(d.cursor);
    for(let i=1;i<=d.order.length;i++){
      const key=d.order[(at+i)%d.order.length];
      if(!d.dec.has(d.groups[key].key)){d.cursor=key;break}
    }
    d.done=false;d.conceal=false;
    render({reveal:true,focus:'[data-choose]'});
  }
  function decide(a){
    const d=current(),g=d.groups[d.cursor];
    if(!g)return;
    rememberScroll();
    const was=d.dec.get(g.key),past=d.past.get(g.key),at=new Date().toISOString();
    d.history.push({i:d.cursor,prev:was,past});
    if(a==null){
      if(was){d.dec.delete(g.key);d.past.set(g.key,{pid:was.pid,log:[...was.log,{action:'clear',at}]})}
      render();return
    }
    d.past.delete(g.key);
    d.dec.set(g.key,{pid:was?.pid||past?.pid||newId(),action:a,scope:was?.scope||'scene',tag:a==='keep'?was?.tag||null:null,seen:d.compare?'compare':d.conceal?'hide':'text',at,log:[...(was?.log||past?.log||[]),{action:a,at}]});
    announce(actionName(a)+' · '+t('판단 기록됨','Decision saved'));
    if(a==='keep'&&d.kind==='mine')render({focus:'[data-tag]'});else proceed(d)
  }

  async function exportData(d){
    const entry=async(x,g)=>({passageId:x.dec?.pid||x.past?.pid||null,textHash:await sha(x.text),prevHash:x.prev?await sha(x.prev):null,nextHash:x.next?await sha(x.next):null,
      sentences:g?g.rows.map(r=>r.i+1):null,from:g?g.rows[0].start:null,to:g?g.rows[g.rows.length-1].end:null,
      text:x.text,prev:x.prev,next:x.next,samePassages:x.same&&{index:x.nth,context:x.same},type:x.type,reasons:x.reasons,
      decision:x.dec?.action||null,scope:x.dec?.scope||null,reasonTag:x.dec?.tag||null,seen:x.dec?.seen||null,note:x.note,decidedAt:x.dec?.at||null,history:x.dec?.log||x.past?.log||[],unplaced:x.why||undefined});
    const live=d.groups.filter(g=>touched(d,g));
    return {format:'SlopKO/4',version:engine.VERSION,exportedAt:new Date().toISOString(),
      document:{id:d.id,textHash:await sha(d.s),previousTextHash:d.parent||null,hash:'SHA-256 of UTF-8, NFC, LF',kind:d.kind,language:d.lang,offsets:'UTF-16, NFC, LF, zero-based, end exclusive',characters:Array.from(d.s).length,sentences:d.A.sentences.length,flaggedSentences:d.A.candidates.length,passages:d.groups.length,decisions:d.dec.size,optionalRules:d.on,scene:answered(d)?{who:d.scene.who,why:d.scene.why,stake:d.scene.stake,state:d.scene.state,answeredAt:d.scene.at}:undefined},
      entries:[...await Promise.all(live.map(g=>entry(toRecord(d,g),g))),...await Promise.all(d.orphans.map(x=>entry(x,null)))]}
  }
  // 깨진 항목은 건너뛰고 몇 건인지 센다. 하나 때문에 파일 전체를 버리지 않는다.
  function importRecords(json){
    const v=JSON.parse(json);
    if(!/^SlopKO\/[34]$/.test(v?.format)||!Array.isArray(v.entries))throw Error();
    const str=x=>typeof x==='string'?x:'',recs=[];
    v.entries.slice(0,5000).forEach(e=>{
      if(!e||!str(e.text))return;
      const log=(Array.isArray(e.history)?e.history:[]).filter(h=>h&&(actions.includes(h.action)||h.action==='clear')).map(h=>({action:h.action,at:str(h.at)}));
      const ok=actions.includes(e.decision),note=str(e.note).slice(0,500),at=str(e.decidedAt);
      if(ok&&log[log.length-1]?.action!==e.decision)log.push({action:e.decision,at});
      const past=!ok&&e.decision==null&&log.length&&str(e.passageId)?{pid:e.passageId,log}:undefined;
      if(!ok&&!note&&!past)return;
      const c=e.samePassages?.context,same=Array.isArray(c)&&c.length>1&&c.every(p=>Array.isArray(p)&&p.length===2)&&Number.isInteger(e.samePassages.index)&&e.samePassages.index>=0&&e.samePassages.index<c.length;
      const reasons=Array.isArray(e.reasons)?e.reasons.filter(r=>str(r?.rule)).map(r=>({rule:r.rule,match:str(r.match),count:Number.isInteger(r.count)?r.count:undefined})):undefined;
      recs.push({text:e.text,prev:str(e.prev),next:str(e.next),same:same?c.map(p=>p.map(str)):undefined,nth:same?e.samePassages.index:undefined,why:str(e.unplaced)||undefined,type:str(e.type),reasons,note,past,
        dec:ok?{pid:str(e.passageId)||newId(),action:e.decision,scope:scopes.includes(e.scope)?e.scope:'scene',tag:tags.includes(e.reasonTag)?e.reasonTag:null,seen:str(e.seen)||'text',at,log}:null});
    });
    const q=v.document?.scene,part=(x,n)=>str(x).slice(0,n);
    const scene=q&&(str(q.why).trim()||str(q.stake).trim())?{who:part(q.who,80),why:part(q.why,500),stake:part(q.stake,500),state:['ok','hold','skip'].includes(q.state)?q.state:null,at:str(q.answeredAt)||null}:null;
    return {recs,skipped:v.entries.length-recs.length,doc:{scene,id:str(v.document?.id),hash:str(v.document?.textHash),parent:str(v.document?.previousTextHash)}}
  }
  async function exportModal(d){
    const json=JSON.stringify(await exportData(d),null,2);
    openDialog('export',t('판단 기록 저장','Export your decisions'),
      '<p>'+t('선택한 문장과 메모, 인물 질문의 답이 JSON 파일에 포함됩니다. 이 파일을 공유하면 해당 원문도 함께 전달됩니다.','The JSON file includes reviewed passages, notes and your answers about the character. Anyone you share it with can read those excerpts.')+'</p><textarea spellcheck="false" id="json" class="json" aria-label="JSON" readonly></textarea><div class="dialog-actions">'+button('saveJson',t('JSON 내려받기','Download JSON'),'download','btn main compact')+button('copyJson',t('JSON 복사','Copy JSON'),'copy','btn compact')+'</div><div class="copy-status" role="status"></div>');
    $('#json').value=json;
    $('[data-do="saveJson"]').onclick=()=>{
      const blob=new Blob([json],{type:'application/json;charset=utf-8'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='SlopKO-'+d.kind+'-'+d.id+'.json';
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
    };
    $('[data-do="copyJson"]').onclick=()=>copyText(json,$('#json'),$('.copy-status'));
  }
  function unplacedItem(x,i,gone){
    const act=(id,name)=>'<button type="button" class="plain" data-drop="'+i+'" aria-label="'+esc(name+': '+x.text.slice(0,30))+'">'+icon(id)+esc(name)+'</button>';
    if(gone)return '<div class="log-entry" data-dropped><span class="entry-top"><span>'+t('목록에서 뺐습니다.','Removed from the list.')+'</span>'+act('reset',t('되돌리기','Undo'))+'</span><span>'+esc(x.text.slice(0,90))+'</span></div>';
    const reason=x.why==='rules'
      ?t('검출 규칙이 달라졌습니다. 현재 표시를 다시 판단해 주세요.','The rules changed. Review the current flag again.')
      :x.why==='ambiguous'
      ?t('같은 구절이 있어 원래 위치를 확인할 수 없습니다.','Repeated text makes the original location unclear.')
      :x.why==='differs'
      ?t('지금 원고에 같은 판단이 있지만 메모나 적용 범위, 이유가 다릅니다. 지금 것은 그대로 두었습니다.','The draft has the same decision with a different note, scope or reason. The current one was kept.')
      :t('지금 원고에 적용하지 않은 기록입니다.','This entry was not applied to the current draft.');
    const label=x.dec?actionName(x.dec.action):x.note?t('메모','Note'):t('선택 취소','Cleared');
    const extra=x.why==='differs'&&x.dec?[scopeName(x.dec.scope),x.dec.tag&&tagName(x.dec.tag)].filter(Boolean).join(' · '):'';
    return '<div class="log-entry" data-unplaced="'+esc(x.why)+'"><span class="entry-top"><span>'+esc(ruleNames()[x.type]||'')+'</span><b>'+esc(label)+'</b></span>'+
      '<span>'+esc(x.text.slice(0,90))+'</span><span class="log-note">'+esc(reason)+'</span>'+(extra?'<span class="log-note">'+esc(extra)+'</span>':'')+
      (x.note?'<span class="log-note">'+icon('pencil')+esc(x.note)+'</span>':'')+act('check',t('목록에서 빼기','Remove from list'))+'</div>';
  }
  function showLog(d){
    const held=[...d.orphans],gone=new Set();
    const items=d.order.map((id,i)=>{
      const g=d.groups[id],rec=d.dec.get(g.key);
      const full=g.rows.map(r=>r.text).join(' ');
      const excerpt=full.length>90?full.slice(0,87)+'…':full;
      const note=d.memo.get(g.key);
      return '<button data-entry="'+id+'" class="log-entry"><span class="entry-top"><span>'+(i+1)+' · '+esc(ruleNames()[g.type])+'</span><b>'+esc(rec?actionName(rec.action):t('미검토','Pending'))+'</b></span><span lang="'+d.lang+'">'+esc(excerpt)+'</span>'+(note?'<span class="log-note">'+icon('pencil')+esc(note)+'</span>':'')+'</button>'
    }).join('')+(held.length?'<h3>'+t('다시 확인할 판단','Decisions to review')+'</h3><p>'+t('다 확인한 판단은 목록에서 뺄 수 있습니다. 이 창을 닫기 전까지 되돌릴 수 있습니다.','Remove a decision once you have checked it. You can undo this until you close this window.')+'</p>'+held.map((x,i)=>unplacedItem(x,i)).join(''):'');
    openDialog('history',t('판단 기록','Review log'),'<p>'+t('한 항목을 선택하면 원문에서 다시 검토할 수 있습니다. 이 탭을 닫으면 기록이 사라집니다.','Select an entry to revisit it. Closing this tab clears the log.')+'</p><div class="log-list">'+items+'</div>'+((d.dec.size||d.memo.size||d.orphans.length)?'<div class="dialog-actions">'+button('export',t('기록 저장','Export'),'download','btn main compact')+'</div>':''));
    $('#modalContent').onclick=e=>{
      const entry=e.target.closest('[data-entry]'),drop=e.target.closest('[data-drop]');
      if(drop){
        const i=+drop.dataset.drop,x=held[i];
        // 아래 줄을 새로 그리면 창을 연 단추가 바뀌므로, 닫을 때 초점을 돌려줄 곳을 정해 둔다.
        if(!gone.size&&d.orphans.length===held.length)$('#modal').addEventListener('close',()=>host.querySelector('.desk-bottom [data-do="history"]')?.focus({preventScroll:true}),{once:true});
        if(!gone.delete(x))gone.add(x);
        d.orphans=held.filter(y=>!gone.has(y));save();
        drop.closest('.log-entry').outerHTML=unplacedItem(x,i,gone.has(x));
        $('#modalContent [data-drop="'+i+'"]').focus({preventScroll:true});
        const f=host.querySelector('.desk-bottom');if(f)f.outerHTML=bottom(d);
        announce(gone.has(x)?t('목록에서 뺐습니다.','Removed from the list.'):t('목록에 되돌렸습니다.','Put back on the list.'))
      }
      else if(entry){$('#modal').close();pick(+entry.dataset.entry);if(window.innerWidth<=790)go('#demo')}
      else if(e.target.closest('[data-do="export"]'))exportModal(d);
    };
  }
  function chooseRules(){
    openDialog('confirm',t('표시 고르기','Choose flags'),'<p>'+t('작가 한 명의 판정에서 잘 맞지 않았던 표시라 처음에는 꺼 둡니다. 한국어 원고에만 쓰입니다.','In one writer’s review these rarely pointed at a real problem, so they start turned off. They apply to Korean drafts only.')+'</p>'+
      '<div class="rule-picks">'+OPTIONAL.map(k=>'<label><input type="checkbox" value="'+k+'"'+(stat.on.includes(k)?' checked':'')+'><span><b>'+esc(optionalName(k))+'</b><small>'+({E:t('이웃한 문장의 끝 세 글자가 같을 때','When neighboring sentences share their last three characters'),N:t('‘겁이 아니라’처럼 앞말을 부정하고 이어 갈 때','When a phrase is negated before the real point')})[k]+'</small></span></label>').join('')+'</div>'+
      '<div class="dialog-actions">'+button('yes',t('적용','Apply'),null,'btn main compact')+button('no',t('취소','Cancel'),null,'btn compact')+'</div>');
    $('[data-do="yes"]').onclick=()=>{const on=$$('.rule-picks input').filter(x=>x.checked).map(x=>x.value);$('#modal').close();setRules(on)};
    $('[data-do="no"]').onclick=()=>$('#modal').close();
  }
  function setRules(on){
    rememberScroll();stat.on=on;
    const d=stat.mine;
    if(d&&d.on.join()!==on.join()){
      const next=checkState(d.raw,d.mode,'mine'),r=attach(next,records(d),{source:d,exact:true});
      stat.mine=Object.assign(next,{id:d.id,parent:d.parent,scene:d.scene,scroll:d.scroll});
      if(r.fresh)toast(t('표시가 달라진 판단 '+r.fresh+'건은 판단 기록에 따로 남겼습니다.',r.fresh+' decision(s) whose flags changed are kept in the review log.'));
    }
    render();
  }
  function handleTask(id){
    const d=current();
    switch(id){
      case 'mine':mode('mine');go('#demo');break;
      case 'rules':chooseRules();break;
      case 'sceneOk':case 'sceneHold':case 'sceneSkip':
        d.scene.state=id==='sceneHold'?'hold':id==='sceneOk'&&answered(d)?'ok':'skip';
        d.scene.at=new Date().toISOString();
        if(id==='sceneHold')render({focus:'.scene-actions button'});else render({reveal:true,focus:'.review [data-choose],.review .btn'});
        announce(id==='sceneHold'?t('문장 표시를 접어 두었습니다.','Sentence flags folded away.'):t('검토할 곳 '+d.groups.length+'개.',d.groups.length+' passages.'));break;
      case 'sceneEdit':rememberScroll();d.scene.state=null;render({focus:'#sceneWhy'});break;
      case 'edit':rememberScroll();stat.edit=true;stat.input=d.raw;stat.check=d.mode;render();$('#draft').focus({preventScroll:true});break;
      case 'clone':
        if(stat.input||stat.mine){
          openDialog('confirm',t('예문을 복사할까요?','Edit a copy?'),'<p>'+t('지금 작성 중인 원고 대신 예문으로 새 검사를 엽니다. 이전 원고와 판단은 ‘이전 원고 복원’으로 한 번 돌릴 수 있습니다.','This replaces the active draft with an editable copy of the sample. You can restore the previous draft and its decisions once.')+'</p><div class="dialog-actions">'+button('yes',t('복사해서 편집','Edit a copy'),'copy','btn main compact')+button('no',t('취소','Cancel'),null,'btn compact')+'</div>');
          $('[data-do="yes"]').onclick=()=>{$('#modal').close();loadInput(d.raw)};
          $('[data-do="no"]').onclick=()=>$('#modal').close();
        }else loadInput(d.raw);
        break;
      case 'hide':
        rememberScroll();d.conceal=!d.conceal;render({focus:'[data-do="hide"]'});
        announce(d.conceal?t('선택한 대목을 가렸습니다.','Selection hidden.'):t('원문으로 돌아왔습니다.','Passage restored.'));break;
      case 'check':checkInput();break;
      case 'file':$('#openTxt').click();break;
      case 'loadLog':$('#openLog').click();break;
      case 'compare':rememberScroll();d.compare=!d.compare;d.conceal=false;render({reveal:true,focus:'[data-do="compare"]'});break;
      case 'cancel':{
        const back=()=>{stat.edit=false;stat.input=d.raw;stat.check=d.mode;render()};
        if(stat.input===d.raw){back();break}
        openDialog('confirm',t('고친 내용을 버릴까요?','Discard your edits?'),'<p>'+t('검사 결과로 돌아가면 방금 고친 글은 사라집니다.','Going back discards the edits you just made.')+'</p><div class="dialog-actions">'+button('yes',t('버리고 돌아가기','Discard'),null,'btn main compact')+button('no',t('계속 편집','Keep editing'),null,'btn compact')+'</div>');
        $('[data-do="yes"]').onclick=()=>{$('#modal').close();back()};
        $('[data-do="no"]').onclick=()=>$('#modal').close();
        break}
      case 'clear':{
        const wipe=()=>{setUndo();stat.mine=stat.prior=stat.pending=null;stat.input='';stat.edit=true;render();$('#draft').focus({preventScroll:true})};
        const cur=stat.mine||stat.prior,dn=cur?cur.dec.size+cur.orphans.filter(x=>x.dec).length:0,mn=cur?cur.memo.size:0;
        const told=answered(cur);
        if(!dn&&!mn&&!told){wipe();break}
        openDialog('confirm',t('원고를 지울까요?','Clear this draft?'),'<p>'+t('원고와 함께 이 원고의 판단 '+dn+'건, 메모 '+mn+'건'+(told?', 인물 질문의 답':'')+'도 화면에서 지워집니다. ‘이전 원고 복원’으로 한 번 되돌릴 수 있습니다. 판단 기록을 남기려면 먼저 ‘기록 저장’으로 내려받으세요.','Clearing the text also clears '+dn+' decision(s) and '+mn+' note(s)'+(told?', and your answers about the character,':'')+' for it. You can restore the previous draft once. Export your decisions first if you want to keep them.')+'</p><div class="dialog-actions">'+button('yes',t('원고 지우기','Clear text'),null,'btn main compact')+button('no',t('취소','Cancel'),null,'btn compact')+'</div>');
        $('[data-do="yes"]').onclick=()=>{$('#modal').close();wipe()};
        $('[data-do="no"]').onclick=()=>$('#modal').close();
        break}
      case 'clearLog':
        openDialog('confirm',t('판단 기록을 지울까요?','Clear your decisions?'),'<p>'+t('이 원고의 판단 '+d.dec.size+'건과 메모 '+d.memo.size+'건'+(d.orphans.length?', 따로 남긴 판단 '+d.orphans.length+'건':'')+'을 지웁니다. 원고'+(answered(d)?'와 인물 질문의 답':'')+'는 그대로 둡니다. 지운 기록은 되돌릴 수 없으니 필요하면 먼저 ‘기록 저장’으로 내려받으세요.','This clears '+d.dec.size+' decision(s), '+d.memo.size+' note(s)'+(d.orphans.length?' and '+d.orphans.length+' decision(s) kept aside':'')+'. Your text stays. This cannot be undone, so export first if you need them.')+'</p><div class="dialog-actions">'+button('yes',t('판단 기록 지우기','Clear decisions'),null,'btn main compact')+button('no',t('취소','Cancel'),null,'btn compact')+'</div>');
        $('[data-do="yes"]').onclick=()=>{$('#modal').close();const old=stat.undo?.mine;[d,...(old&&old.id===d.id?[old]:[])].forEach(x=>{x.dec.clear();x.memo.clear();x.past.clear();x.orphans=[];x.history=[]});d.done=false;d.conceal=false;d.cursor=d.order[0]??-1;render();announce(t('판단 기록을 지웠습니다. 원고는 그대로입니다.','Decisions cleared. Your text is unchanged.'))};
        $('[data-do="no"]').onclick=()=>$('#modal').close();
        break;
      case 'undoInput':
        if(stat.undo){let previous=stat.undo;setUndo();if(!stat.undo.input&&!stat.undo.mine)stat.undo=null;Object.assign(stat,previous,{pending:null});if(!stat.input&&!stat.mine)stat.undo=null;render();announce(t('원고를 복원했습니다.','Draft restored.'))}
        break;
      case 'restart':stat.cache.delete(cacheKey(d.kind,d.lang));render();break;
      case 'history':showLog(d);break;
      case 'export':exportModal(d);break;
      case 'next':proceed(d);break;
      case 'unjudge':decide(null);break;
      case 'undo':{
        const item=d.history.pop();if(!item)break;
        const g=d.groups[item.i];if(item.prev)d.dec.set(g.key,item.prev);else d.dec.delete(g.key);
        if(item.past)d.past.set(g.key,item.past);else d.past.delete(g.key);
        pick(item.i);announce(t('직전 판단을 되돌렸습니다.','Last decision undone.'));break
      }
    }
  }
  host.addEventListener('click',e=>{
    const b=e.target.closest('[data-do],[data-pick],[data-choose],[data-tag]');
    if(!b||b.disabled)return;
    if(b.hasAttribute('data-pick')){
      if(!b.matches('button')&&String(getSelection()).length)return;
      const isKeyboard=e.detail===0,idx=+b.dataset.pick;pick(idx);
      if(isKeyboard)host.querySelector('[data-pick="'+idx+'"]')?.focus({preventScroll:true});
    }else if(b.dataset.tag){const d=current(),x=d.dec.get(d.groups[d.cursor].key);x.tag=x.tag===b.dataset.tag?null:b.dataset.tag;render({focus:'[data-do="next"]'})
    }else if(b.dataset.choose)decide(b.dataset.choose);
    else handleTask(b.dataset.do);
  });
  host.addEventListener('keydown',e=>{
    if(e.target.id==='draft'&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();checkInput()}
    if(e.target.matches('.frag')&&(e.key===' '||e.key==='Enter')){e.preventDefault();e.target.click()}
  });
  host.addEventListener('input',e=>{
    if(e.target.id==='draft'){
      stat.input=e.target.value;updateInput();save()
    }else if(e.target.dataset.scene){
      const d=current();d.scene[e.target.dataset.scene]=e.target.value;save();
      const f=host.querySelector('.desk-bottom');if(f)f.outerHTML=bottom(d)
    }else if(e.target.id==='memo'){
      const d=current(),g=d.groups[d.cursor];
      if(e.target.value.trim())d.memo.set(g.key,e.target.value);else d.memo.delete(g.key);save();
      const f=host.querySelector('.desk-bottom');if(f)f.outerHTML=bottom(d)
    }
  });
  host.addEventListener('change',async e=>{
    const field=e.target;
    if(field.id==='scope'){const d=current();d.dec.get(d.groups[d.cursor].key).scope=field.value;save()}
    else if(field.id==='checkLang'){stat.check=field.value;updateInput()}
    else if(field.id==='sample'){rememberScroll();stat.sample=field.value;stat.sourceLang=ui();render();$('#sample').focus({preventScroll:true})}
    else if(field.id==='openLog'&&field.files[0]){
      const f=field.files[0];field.value='';
      try{
        if(f.size>5e6)throw Error();
        const file=importRecords(await f.text());
        if(!file.recs.length&&!file.doc.scene)throw Error();
        // 꺼 둔 표시에 남긴 판단이 있으면 그 표시를 켜서 제자리에 붙인다. 규칙이 달라져 따로 남긴 판단 때문에는 켜지 않는다.
        const need={E:x=>x.type==='E'||x.type==='OE',N:x=>/^XT?$/.test(x.type)&&/아니라/.test(x.text)};
        stat.on=OPTIONAL.filter(k=>stat.on.includes(k)||file.recs.some(x=>x.why!=='rules'&&need[k](x)));
        stat.pending=file;save();
        if(stat.input.trim())checkInput();else toast(t((file.recs.length?'기록 '+file.recs.length+'건을':'인물 질문의 답을')+' 읽었습니다. 같은 원고를 붙여 넣고 검사하면 제자리에 붙습니다.',file.recs.length+' record(s) loaded. Paste the same draft and check it.'))
      }catch{toast(t('SlopKO에서 저장한 JSON만 불러올 수 있습니다.','Only JSON saved from SlopKO can be imported.'))}
    }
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
    return d.groups.filter(g=>d.dec.has(g.key)).map(g=>({kind:g.type,label:ruleNames()[g.type],action:actionName(d.dec.get(g.key).action),kept:d.dec.get(g.key).action==='keep'}));
  }
  restore();render();
  return {onLanguage,mode,profile,ruleNames};
};

