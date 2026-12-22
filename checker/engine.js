(function(root){
'use strict';
var VERSION='0.1.2';
var TERM='.!?。…！？';
var CLOSE='"\'”’」』)]›»';
var ABBR=new Set(['mr','mrs','ms','dr','prof','sr','jr','st','mt','vs','etc','e.g','i.e','u.s','u.k','no','fig','inc','ltd','co','capt','gen','lt','col','sgt','rev','approx','dept','est','ave','p.m','a.m']);
var WORD=/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu;
var ART=new Set(['the','a','an']);
var PRON=new Set(['he','she','it','they','we','i','you','his','her','its','their','this','that','there']);
var STOP=new Set(['the','a','an','of','to','in','on','at','and','or','but','for','with','his','her','its','their','was','is','it','he','she','they','as','by','from','that','this','be','had','has','have','not']);

var PHRASES={
  ko:['하는 것이 중요합니다','매우 중요합니다','결론적으로','다양한 (?:측면|관점)에서','뿐만 아니라','라고 할 수 있습니다','깊이 깨달았','사실[을도] 깨달았','느낌을 주었','암시하는 듯한','마치 [^.!?。\\n]{1,24}(?:듯한|것 같은) (?:느낌|기분)','획기적으로','조화롭게','이루 말할 수 없','묘한 (?:감정|기분|느낌)','알 수 없는 (?:감정|기분|느낌)'],
  en:["it is important to","in today's","moreover","plays? a crucial role","it's worth noting","seamlessly","in conclusion","delv(?:e|es|ed|ing)","a testament to","a sense of","couldn't help but","shiver(?:s)? down","tapestry","navigat(?:e|ing) the complexities"]
};
var RX={
  ko:PHRASES.ko.map(function(p){return new RegExp(p,'g')}),
  en:PHRASES.en.map(function(p){return new RegExp('(?<![\\p{L}\\p{N}_])(?:'+p.replace(/ /g,'\\s+')+')(?![\\p{L}\\p{N}_])','giu')})
};

// A bare ellipsis inside a line is a pause, not an ending ("그게…… 사실은 말이야").
// It ends a sentence only after a finished Korean predicate ("모르겠다…… 그는").
// In Latin text it stays a pause when the next word is lower case.
function isPause(before,run,after){
  if(!/^(?:…+|\.{2,})$/.test(run)||!/^[^\S\n]+\S/.test(after))return false;
  if(/[A-Za-z]$/.test(before))return /^\s+["“‘']?[a-z]/.test(after);
  return !/(?:[가-힣](?:어|아|해|세|예|에|네|지|까|나|군)요|[가-힣]죠|[가-힣]다)$/.test(before)||/(?:보|마)다$/.test(before);
}
function splitSentences(text){
  var out=[],start=0,n=text.length;
  function push(s,e){while(s<e&&/\s/.test(text[s]))s++;while(e>s&&/\s/.test(text[e-1]))e--;if(e>s)out.push({start:s,end:e,text:text.slice(s,e)})}
  for(var i=0;i<n;i++){
    var c=text[i];
    if(c==='\n'){push(start,i);start=i+1;continue}
    if(TERM.indexOf(c)<0)continue;
    if(c==='.'){
      if(i+1<n&&/[A-Za-z0-9]/.test(text[i-1]||'')&&/[A-Za-z0-9]/.test(text[i+1]))continue;
      var m=text.slice(Math.max(start,i-22),i).match(/([A-Za-z][A-Za-z.]*)$/);
      if(m&&(ABBR.has(m[1].toLowerCase())||/^[A-Z]$/.test(m[1])))continue;
    }
    var j=i+1;
    while(j<n&&TERM.indexOf(text[j])>=0)j++;
    if(isPause(text.slice(start,i),text.slice(i,j),text.slice(j,j+40))){i=j-1;continue}
    while(j<n&&CLOSE.indexOf(text[j])>=0)j++;
    if(j>=n||/\s/.test(text[j])||c==='。'){push(start,j);start=j;i=j-1}
  }
  push(start,n);
  return out;
}
// Mark sentences that begin inside dialogue, including the second and later
// sentences of one quotation. A quote never runs past its paragraph.
function markSpeech(text,S){
  var OPEN='“「『',SHUT='”」』',depth=0,straight=false,at=0;
  S.forEach(function(s){
    for(;at<s.start;at++)step(text[at]);
    s.speech=depth>0||straight||OPEN.indexOf(text[s.start])>=0||text[s.start]==='"';
    for(;at<s.end;at++)step(text[at]);
  });
  function step(c){
    if(c==='\n'){depth=0;straight=false}
    else if(c==='"')straight=!straight;
    else if(OPEN.indexOf(c)>=0)depth++;
    else if(SHUT.indexOf(c)>=0&&depth)depth--;
  }
}
function words(s){var r=[],m;WORD.lastIndex=0;while((m=WORD.exec(s.text)))r.push({w:m[0],s:s.start+m.index,e:s.start+m.index+m[0].length});return r}
function detectLang(text){
  var h=(text.match(/[\uAC00-\uD7A3\u1100-\u11FF]/g)||[]).length,l=(text.match(/[A-Za-z]/g)||[]).length;
  if(!h&&!l)return null;
  return h>=l*0.25?'ko':'en';
}
// `off` lists cues to leave out: 'E' (repeated endings), 'N' (contrasts closing on “…가 아니라”).
var OPTIONAL=['E','N'];
function analyze(text,lang,off){
  lang=lang==='en'?'en':'ko';off=off||[];
  var norm=lang==='en'?function(w){return w.toLowerCase().replace(/’/g,"'")}:function(w){return w};
  var S=splitSentences(text).map(function(s,i){return{i:i,start:s.start,end:s.end,text:s.text,words:words(s),marks:[],reasons:[]}});
  markSpeech(text,S);
  function mark(si,a,b,rule){S[si].marks.push({start:a,end:b,rule:rule})}
  function why(si,rule,t,extra){var R=S[si].reasons;var k=rule+'|'+norm(t);var set=S[si]._reasonSet||(S[si]._reasonSet=new Set());if(set.has(k))return;set.add(k);R.push({k:k,rule:rule,t:t,n:extra||0})}
  var src=lang==='en'?text.replace(/[’‘]/g,"'"):text;
  // P: listed stock phrases
  S.forEach(function(s){
    var seg=src.slice(s.start,s.end);
    RX[lang].forEach(function(re){
      re.lastIndex=0;var m;
      while((m=re.exec(seg))){if(!m[0].length){re.lastIndex++;continue}
        var a=s.start+m.index,b=a+m[0].length;mark(s.i,a,b,'P');}
    });
    // one reason per phrase span: drop listed phrases that sit inside a longer hit
    var P=s.marks.filter(function(m){return m.rule==='P'});
    var covered=-1;P.sort(function(a,b){return a.start-b.start||b.end-a.end}).filter(function(m){if(m.end<=covered)return false;covered=m.end;return true})
     .forEach(function(m){why(s.i,'P',text.slice(m.start,m.end))});
  });
  // O: repeated opening (consecutive sentences)
  for(var k=1;k<S.length;k++){
    var A=S[k-1].words,B=S[k].words;if(!A.length||!B.length)continue;
    var n=0;while(n<Math.min(A.length,B.length,4)&&norm(A[n].w)===norm(B[n].w))n++;
    if(!n)continue;
    var ok;
    if(lang==='en'){var w0=norm(A[0].w);ok=n>=2||(w0.length>=4&&!PRON.has(w0)&&!ART.has(w0))}
    else ok=n>=2||A[0].w.length>=2;
    if(!ok)continue;
    var t=text.slice(B[0].s,B[n-1].e);
    mark(k-1,A[0].s,A[n-1].e,'O');mark(k,B[0].s,B[n-1].e,'O');why(k-1,'O',t);why(k,'O',t);
  }
  // E: repeated sentence ending (Korean): last 3 chars of last eojeol
  if(lang==='ko'&&off.indexOf('E')<0)for(k=1;k<S.length;k++){
    var a=S[k-1].words[S[k-1].words.length-1],b=S[k].words[S[k].words.length-1];
    if(!a||!b||a.w.length<3||b.w.length<3)continue;
    if(a.w.slice(-3)!==b.w.slice(-3))continue;
    var tail=b.w.slice(-3);
    mark(k-1,a.e-3,a.e,'E');mark(k,b.e-3,b.e,'E');why(k-1,'E',tail);why(k,'E',tail);
  }
  // R. Index two-word starts. Use bounded extensions to avoid scanning every
  // pair when someone pastes a whole chapter without punctuation.
  S.forEach(function(s){
    var W=s.words.map(function(x){return norm(x.w)}),L=W.length,first=new Map(),covered=-1,seen=new Set();
    for(var j=0;j<L-1;j++){
      var key=W[j]+'\x00'+W[j+1];
      if(!first.has(key)){first.set(key,j);continue}
      var i=first.get(key);
      if(j-i<2||j<covered)continue;
      var n=2;
      while(n<18&&j+n<L&&i+n<j&&W[i+n]===W[j+n])n++;
      var ph=W.slice(i,i+n);
      if(lang==='en'&&ph.every(function(w){return STOP.has(w)}))continue;
      if(lang==='ko'&&!ph.some(function(w){return w.length>=2}))continue;
      if(ph.join('').length<4)continue;
      var prefix=i+'-'+n;
      if(!seen.has(prefix)){mark(s.i,s.words[i].s,s.words[i+n-1].e,'R');seen.add(prefix)}
      mark(s.i,s.words[j].s,s.words[j+n-1].e,'R');
      why(s.i,'R',text.slice(s.words[j].s,s.words[j+n-1].e));
      covered=j+n;
    }
  });
  // Experimental surface cues. These expressions locate questions, never infer
  // a character's intention, the author's identity or the merit of a passage.
  var cues=lang==='ko'?[
    ['X',/(?:단순(?:한|히)|그저|고작|비단)\s*[^.!?。…\n]{1,32}?아니(?:었(?:다|고|지|으나)|라|다|고|야|지만)|[가-힣]{1,15}(?:이|가|만이|뿐만이)\s+아니라(?=\s|,|$)/gu],
    ['T',/(?:[가-힣]{1,15}[을를]\s*의미(?:했(?:다|고|으|지)|하(?:는|고|며)|한다)|(?:무언의|분명한|명백한|확실한|강력한|상징적인|또\s*다른)\s+[^.!?。…\n]{0,16}?(?:증거|표현|상징|신호|징표)(?:이었|였|이|라|인)|(?:라는|다는|이란)\s*사실[을도]\s*(?:깨달|실감|알게\s*되|이해))/gu],
    ['V',/[가-힣]{1,15}도(?:\s*[,、]\s*|\s+)[^.!?。…\n]{1,32}?도\s*(?:전혀\s*|하나\s*|조차\s*)?없(?:었)?다/gu],
    ['G',/(?:시선|눈길|눈동자|얼굴|소매|어깨선|위아래|머리끝|발끝)[^.!?。…\n]{0,40}?(?:훑(?:어(?:보|봤|본|볼|보고|지나|가|내리)?|고|었|는|다|으며)|스쳐\s*(?:갔|지나갔)|쓸고\s*지나갔)/gu]
  ]:[
    ['X',/\b(?:was(?:n't| not)|is(?:n't| not)|were(?:n't| not)|not)\s+(?:just|merely|simply|only)\b/giu],
    ['T',/\b(?:it (?:meant|signified|symbolized|revealed) that|(?:a |an |the )?(?:silent|unspoken|clear|powerful|stark|poignant|undeniable) (?:sign|expression|reminder|testament|symbol|indication|proof) (?:that|of)|(?:she|he|i|they) (?:finally |suddenly )?realized that)\b/giu]
  ];
  S.forEach(function(s){
    var seg=src.slice(s.start,s.end);
    // Dialogue is not used as evidence for the new narrative cues.
    if(s.speech)return;
    cues.forEach(function(pair){
      var re=pair[1],m;re.lastIndex=0;
      while((m=re.exec(seg))){
        if(pair[0]==='X'&&/아니라$/.test(m[0])&&off.indexOf('N')>=0)continue;
        var a=s.start+m.index,b=a+m[0].length;
        mark(s.i,a,b,pair[0]);why(s.i,pair[0],text.slice(a,b));
      }
    });
  });
  // D: density signals (Korean), any 8 consecutive sentences
  if(lang==='ko'&&S.length){
    var F=S.map(function(s){
      var w=s.words,last=w[w.length-1];
      var neg=null;for(var x=0;x<w.length;x++){if(/아니(?:다|었다|라|야|었고|지만)$/.test(w[x].w)){neg=w[x];break}}
      return{none:last&&/없(?:다|었다)$/.test(last.w)?last:null,neg:neg,conj:w[0]&&/^(?:그리고|다만)$/.test(w[0].w)?w[0]:null};
    });
    [['none',3],['neg',3],['conj',2]].forEach(function(cfg){
      var key=cfg[0],min=cfg[1],hit=new Set(),best=new Map();
      var last=Math.max(0,S.length-8);
      for(var st=0;st<=last;st++){
        var idx=[];for(var q=st;q<Math.min(S.length,st+8);q++)if(F[q][key])idx.push(q);
        if(idx.length>=min)idx.forEach(function(q){hit.add(q);best.set(q,Math.max(best.get(q)||0,idx.length))});
      }
      hit.forEach(function(q){var w=F[q][key];mark(q,w.s,w.e,'D');why(q,'D',key,best.get(q))});
    });
  }
  var all=[],uniq=new Set(),chars=0;
  S.forEach(function(s){chars+=s.text.length;s.words.forEach(function(w){var v=norm(w.w);all.push(v);uniq.add(v)})});
  var cands=S.filter(function(s){return s.marks.length});
  return{version:VERSION,lang:lang,sentences:S,candidates:cands,stats:{sentences:S.length,avgChars:S.length?Math.round(chars/S.length):0,diversity:all.length?Math.round(uniq.size/all.length*100):0,flagged:S.length?Math.round(cands.length/S.length*100):0,words:all.length}};
}

// Pair adjacent matches that share a reason so a writer can read the original
// against the same paragraph with the whole passage temporarily hidden.
function buildGroups(A){
  var groups=[];
  function has(s,code){return s.reasons.some(function(r){return r.rule===code})}
  A.candidates.forEach(function(s){
    var last=groups[groups.length-1],prev=last&&last.rows[last.rows.length-1];
    var couple=prev&&s.i===prev.i+1&&(
      (has(prev,'X')&&has(s,'T'))||
      s.reasons.some(function(r){return (r.rule==='O'||r.rule==='E')&&prev.reasons.some(function(t){return r.k===t.k})})
    );
    if(!couple){last={rows:[],reasons:[],from:s.i,to:s.i,marks:[]};groups.push(last)}
    last.rows.push(s);last.to=s.i;
    s.marks.forEach(function(m){last.marks.push(m)});
    s.reasons.forEach(function(r){if(!last.reasons.some(function(o){return o.k===r.k}))last.reasons.push(r)});
  });
  groups.forEach(function(g,i){
    var rs=new Set(g.reasons.map(function(r){return r.rule}));
    g.key=g.from+'-'+g.to;g.i=i;
    g.type=rs.has('X')&&rs.has('T')?'XT':rs.has('V')?'V':rs.has('G')?'G':rs.has('X')?'X':rs.has('T')?'T':rs.has('O')&&rs.has('E')?'OE':rs.has('O')?'O':rs.has('E')?'E':rs.has('R')?'R':rs.has('P')?'P':'D';
  });
  return groups;
}
var api={buildGroups:buildGroups,VERSION:VERSION,OPTIONAL:OPTIONAL,PHRASES:PHRASES,splitSentences:splitSentences,detectLang:detectLang,analyze:analyze};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SlopKO=api;
})(this);
