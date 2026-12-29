'use strict';
// Local page glue for the SlopKO checker. Adapted from the cheonralabs.kr v0.3 app.js:
// only the parts the checker needs (language, dialogs, copy, rules) are kept.
// Nothing here sends text anywhere; the page has no network code.
(() => {
  let language='ko',studio,toastTimer;
  const ui=()=>language, t=(ko,en)=>language==='ko'?ko:en;
  const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const icon=(name)=>'<svg class="ico" aria-hidden="true"><use href="#'+name+'"/></svg>';
  const go=(id)=>{$(id)?.scrollIntoView({block:'start'})};
  const modal=$('#modal'),content=$('#modalContent');
  const translations=$$('[data-en]').map(el=>[el,el.textContent,el.dataset.en]);
  const labels=$$('[data-label]').map(el=>[el,el.getAttribute('aria-label'),el.dataset.label]);
  function toast(message){
    const node=$('#toast');clearTimeout(toastTimer);
    node.textContent=message;node.hidden=false;
    toastTimer=setTimeout(()=>{node.hidden=true},Math.max(3800,message.length*90))
  }
  function openDialog(type,title,body){
    content.onclick=null;modal.dataset.type=type;
    content.innerHTML='<h2 id="modalTitle">'+esc(title)+'</h2>'+body;
    if(!modal.open){modal.showModal();document.body.classList.add('modal-open')}
    modal.scrollTop=0;$('#closeModal').focus({preventScroll:true})
  }
  $('#closeModal').onclick=()=>modal.close();
  modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
  modal.addEventListener('close',()=>{if(modal.open)return;document.body.classList.remove('modal-open');content.onclick=null;content.replaceChildren()});
  async function copyText(raw,field,status,success){
    let ok=false;
    try{await navigator.clipboard.writeText(raw);ok=true}catch{}
    if(!ok){
      field.value=raw;field.hidden=false;field.focus();field.select();
      try{ok=document.execCommand('copy')}catch{}
      if(!ok)field.select()
    }
    status.textContent=ok?(success||t('복사했습니다.','Copied.')):t('자동 복사가 차단됐습니다. 선택된 내용을 직접 복사해 주세요.','Automatic copying is blocked. Please copy the selected text.')
  }
  function rules(){
    const labels=studio.ruleNames(),engine=window.SlopKO;
    const rows=[
      ['P','KO · EN',t('목록에 등록한 표현과 일치합니다. 한국어 '+engine.PHRASES.ko.length+'개, 영어 '+engine.PHRASES.en.length+'개 패턴을 씁니다.','Matches a listed phrase. '+engine.PHRASES.ko.length+' Korean and '+engine.PHRASES.en.length+' English patterns.')],
      ['O','KO · EN',t('연속한 두 문장이 같은 어절로 시작합니다. 한국어는 첫 어절 두 글자 이상, 영어는 관사와 일부 대명사를 뺀 네 글자 이상입니다. 두 어절 이상이 같으면 길이와 무관합니다.','Consecutive sentences share their first word (Korean 2+ characters, English 4+ excluding articles and common pronouns) or, at any length, their first two or more words.')],
      ['E','KO',t('이웃한 문장의 마지막 어절에서 끝 세 글자가 같습니다. 어미 분석은 하지 않습니다. 처음에는 꺼 두며 ‘표시 고르기’에서 켭니다.','The final three characters of the last word match across adjacent sentences. No morphology is inferred. Off until you turn it on under “Choose flags.”')],
      ['R','KO · EN',t('한 문장에서 두 어절 이상, 합계 네 글자 이상인 구절이 겹치지 않고 반복됩니다. 영어 기능어만 이어진 구절 등은 제외합니다.','A non-overlapping phrase of at least two words and four characters repeats within a sentence. Some short or function-word-only matches are excluded.')],
      ['D','KO',t('여덟 문장 이내에 ‘없다·없었다’ 종결이나 부정 표현이 각각 세 번 이상, 또는 문두의 ‘그리고·다만’이 두 번 이상 나옵니다.','Within eight sentences, a sentence ending in “was not there” recurs three or more times, a negation (“is not”) recurs three or more times, or an “and / however” opening recurs twice or more.')],
      ['X','KO · EN',t('‘단순한 … 아니었다’, ‘…가 아니라’, “not just”와 같은 대조를 표시합니다. ‘…가 아니라’는 처음에는 꺼 두며 ‘표시 고르기’에서 켭니다.','Flags forms like “not just” or “it wasn’t simply.” The Korean “…가 아니라” form is off until you turn it on.')],
      ['T','KO · EN',t('‘…을 의미했다’, ‘…라는 사실을 깨달았다’, “a silent expression of” 같은 해설의 형태를 찾습니다.','Looks for phrases such as “it meant that,” “she realized that” and “a silent expression of.”')],
      ['V','KO',t('‘바람도, 물새 울음소리도 없었다’처럼 부재를 나란히 열거한 표현입니다.','Two absent things or reactions are listed together, as in “no wind, no cry of a gull.”')],
      ['G','KO',t('‘시선·얼굴·소매’ 등과 ‘훑다·스쳐 갔다’ 등의 조합을 찾습니다. 그 행동이 실제로 필요했는지는 작가가 판단합니다.','Pairs a gaze or body cue with a scanning action. Only the writer can assess its purpose.')]
    ];
    const table=rows.map(([id,lang,desc],i)=>(i===5?'<h3>'+t('실험 규칙','Experimental rules')+'</h3>':'')+'<div class="rule-row"><div><strong>'+esc(labels[id])+'</strong><small>'+lang+'</small></div><p>'+esc(desc)+'</p></div>').join('');
    openDialog('rules',t('무엇을 표시하나요?','What gets flagged?'),
      '<p>'+t('한국어 9종과 영어 5종의 정규식 규칙을 이 브라우저 탭에서 실행합니다. 옆 문장과 반복되거나 대조 다음에 해설이 이어지면 한 대목으로 묶습니다.','Nine Korean and five English regex rules run in this browser tab. Linked repetitions and explanation pairs are grouped for review.')+'</p>'+
      '<div class="rule-list"><h3>'+t('기존 표현·반복 규칙','Phrase and repetition rules')+'</h3>'+table+'</div>'+
      '<details class="patterns"><summary>'+t('상투 표현 목록 열기','Show phrase patterns')+'</summary>'+['ko','en'].map(k=>'<h4>'+k.toUpperCase()+'</h4><code>'+esc(engine.PHRASES[k].join(' · '))+'</code>').join('')+'</details>'+
      '<p class="fine">'+t('표시한 말이 틀렸는지, 글을 AI가 썼는지, 장면이 설정에 맞는지, 글이 좋은지는 판정하지 않습니다. 문장 부호와 줄바꿈으로 문장을 나누며, 대사나 약어·혼합 언어에서 잘못 나눌 수 있습니다. 실험 규칙은 따옴표로 시작하는 문장과 아직 닫히지 않은 따옴표 안의 문장을 건너뜁니다.','Flags do not prove a defect, AI authorship, a continuity error or the quality of a text. Punctuation and line breaks approximate sentences. Dialogue, abbreviations and mixed languages may confuse the rules. The experimental cues skip sentences that begin with, or are still inside, common dialogue marks.')+'</p>')
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-dialog]');if(btn&&btn.dataset.dialog==='rules')rules()
  });
  function syncLanguageURL(){
    if(!/^https?:$/.test(location.protocol))return;
    try{
      const url=new URL(location.href);
      url.searchParams.set('lang',language);
      history.replaceState(history.state,'',url);
    }catch{}
  }
  $('#lang').onclick=event=>{
    language=t('en','ko');document.documentElement.lang=language;
    if(event.isTrusted)syncLanguageURL();
    document.title=t('SlopKO 로컬 검사기 v0.1.4','SlopKO local checker v0.1.4');
    translations.forEach(([node,ko,en])=>node.textContent=t(ko,en));
    labels.forEach(([node,ko,en])=>node.setAttribute('aria-label',t(ko,en)));
    $('#lang span').textContent=t('EN','KO');
    studio.onLanguage()
  };
  studio=window.createStudio({t,ui,$,$$,icon,esc,toast,openDialog,copyText,go});
  const params=new URLSearchParams(location.search);
  const initial=params.get('lang')||navigator.languages?.[0]||navigator.language||'en';
  if(!/^ko(?:-|$)/i.test(initial))$('#lang').click();
  if(params.get('mode')==='mine')studio.mode('mine');
})();
