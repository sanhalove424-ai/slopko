'use strict';
// Decision records: what the writer decided about one flagged passage, on what grounds,
// and whether that decision was later turned around. Pure data functions; no DOM, no network.
// The exported shape is described in schema/decision-log.schema.json and docs/decision-log.md.
(function(root){
  const FORMAT='SlopKO/4';
  // The four buttons answer "what happens to the text". The verdict answers
  // "was the flag accepted?", so logs can be compared without knowing the buttons.
  const VERDICT={keep:'rejected',revise:'accepted',cut:'accepted',defer:'deferred'};
  const SCOPES=['scene','character','work'];
  const TAGS={
    rejected:['intended-repetition','pace','character-voice','pays-off-later','just-good'],
    accepted:['flag-reason-right','other-reason']
  };
  const ALL_TAGS=[...TAGS.rejected,...TAGS.accepted];
  const clone=value=>JSON.parse(JSON.stringify(value));

  // Synchronous SHA-256 of the UTF-8 bytes. crypto.subtle is async and is not
  // guaranteed on pages opened as local files.
  const K=[],H0=[];
  for(let n=2;K.length<64;n++){
    let prime=true;
    for(let f=2;f*f<=n;f++)if(n%f===0){prime=false;break}
    if(!prime)continue;
    const frac=x=>((x-Math.floor(x))*0x100000000)|0;
    if(H0.length<8)H0.push(frac(Math.sqrt(n)));
    K.push(frac(Math.cbrt(n)));
  }
  function sha256(text){
    const data=new TextEncoder().encode(text),size=(((data.length+8)>>6)+1)*64;
    const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);
    bytes.set(data);bytes[data.length]=0x80;
    view.setUint32(size-8,Math.floor(data.length/0x20000000));view.setUint32(size-4,(data.length*8)>>>0);
    const h=H0.slice(),w=new Int32Array(64),rot=(x,n)=>(x>>>n)|(x<<(32-n));
    for(let at=0;at<size;at+=64){
      for(let i=0;i<16;i++)w[i]=view.getInt32(at+i*4);
      for(let i=16;i<64;i++){
        const a=w[i-15],b=w[i-2];
        w[i]=(w[i-16]+(rot(a,7)^rot(a,18)^(a>>>3))+w[i-7]+(rot(b,17)^rot(b,19)^(b>>>10)))|0;
      }
      let [a,b,c,d,e,f,g,z]=h;
      for(let i=0;i<64;i++){
        const t1=(z+(rot(e,6)^rot(e,11)^rot(e,25))+((e&f)^(~e&g))+K[i]+w[i])|0;
        const t2=((rot(a,2)^rot(a,13)^rot(a,22))+((a&b)^(a&c)^(b&c)))|0;
        z=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;
      }
      [a,b,c,d,e,f,g,z].forEach((v,i)=>{h[i]=(h[i]+v)|0});
    }
    return 'sha256:'+h.map(v=>(v>>>0).toString(16).padStart(8,'0')).join('');
  }

  function revision(number,text,analysis,passages,at){
    return {id:'r'+number,hash:sha256(text),language:analysis.lang,characters:Array.from(text).length,
      sentences:analysis.sentences.length,flaggedSentences:analysis.candidates.length,passages,checkedAt:at};
  }

  // One blank record per flagged passage. The id depends on the kind of flag and the
  // passage text (plus a counter for identical passages), never on its position.
  function open(text,groups,revisionId){
    const seen=new Map();
    return groups.map(g=>{
      const start=g.rows[0].start,end=g.rows[g.rows.length-1].end,passage=text.slice(start,end),hash=sha256(passage);
      const base=g.type+'-'+hash.slice(7,23),nth=(seen.get(base)||0)+1;
      seen.set(base,nth);
      return {
        id:base+'-'+nth,revision:revisionId,
        target:{hash,sentences:g.rows.map(r=>r.i+1),start,end,text:passage},
        basis:{source:'rule',type:g.type,reasons:g.reasons.map(r=>r.n?{rule:r.rule,match:r.t,count:r.n}:{rule:r.rule,match:r.t})},
        scope:{level:'scene',character:null},tags:[],note:'',
        decision:null,reversal:reversalOf([]),compared:null,history:[]
      };
    });
  }

  // "Reversed" is always derived from the history, so the two cannot disagree.
  //  verdict-changed: accepted <-> rejected (a deferral in between does not count by itself)
  //  withdrawn:       an accepted or rejected decision was cleared and nothing replaced it
  //  text-returned:   the flag was accepted, the passage left the draft, then came back
  function reversalOf(history){
    let held=null,count=0,last=null;
    const turn=(kind,to,e)=>{count++;last={kind,from:held,to,at:e.at,revision:e.revision}};
    history.forEach((e,i)=>{
      if(e.event==='decided'&&e.verdict!=='deferred'){
        if(held&&held!==e.verdict)turn('verdict-changed',e.verdict,e);
        held=e.verdict;
      }else if(e.event==='text-returned'&&held==='accepted'){
        turn('text-returned',null,e);held=null;
      }else if(e.event==='withdrawn'&&held&&!history.slice(i+1).some(x=>x.event==='decided'))turn('withdrawn',null,e);
    });
    return {reversed:count>0,count,last};
  }
  function push(rec,event){rec.history.push(event);rec.reversal=reversalOf(rec.history)}
  function decide(rec,action,at,revisionId){
    const verdict=VERDICT[action];
    if(!verdict)throw new RangeError('Unknown action: '+action);
    rec.decision={verdict,action,at};
    push(rec,{event:'decided',action,verdict,at,revision:revisionId});
  }
  function withdraw(rec,at,revisionId){
    if(!rec.decision)return;
    rec.decision=null;
    push(rec,{event:'withdrawn',at,revision:revisionId});
  }
  // For the Undo button, which treats the last click as a slip: it leaves no trace in the history.
  const snapshot=rec=>clone({decision:rec.decision,reversal:rec.reversal,history:rec.history});

  function toggleTag(rec,tag){
    if(!ALL_TAGS.includes(tag))throw new RangeError('Unknown tag: '+tag);
    rec.tags=ALL_TAGS.filter(x=>x===tag?!rec.tags.includes(x):rec.tags.includes(x));
  }
  function setScope(rec,level,character){
    if(!SCOPES.includes(level))throw new RangeError('Unknown scope: '+level);
    rec.scope={level,character:level==='character'&&character&&character.trim()?character.trim():null};
  }
  const annotated=rec=>Boolean(rec.note||rec.tags.length||rec.scope.level!=='scene');
  // Merely looking at a passage (or comparing it) does not put its text in the export.
  const touched=rec=>Boolean(rec.decision||rec.history.length||annotated(rec));

  // A re-check counts as a new revision of the same draft when at least a third of the
  // shorter version's sentences are still there word for word. Otherwise it is treated as
  // another manuscript, so excerpts of one draft never end up in the log of another.
  function sameDraft(before,after){
    const a=new Set(before.map(s=>s.text)),b=new Set(after.map(s=>s.text));
    if(!a.size||!b.size)return false;
    let shared=0;a.forEach(x=>{if(b.has(x))shared++});
    return shared/Math.min(a.size,b.size)>=1/3;
  }

  // Note in the history when a judged passage leaves the draft or comes back. If the writer
  // had accepted the flag and the old wording is back, the decision is open again.
  function trace(rec,present,at,revisionId){
    const last=rec.history[rec.history.length-1],gone=Boolean(last&&last.event==='text-removed');
    if(present&&gone){
      push(rec,{event:'text-returned',at,revision:revisionId});
      if(rec.decision&&rec.decision.verdict==='accepted')rec.decision=null;
    }else if(!present&&!gone&&rec.decision)push(rec,{event:'text-removed',at,revision:revisionId});
  }
  // Bring decisions from the previous revision to the new one. Matching passages keep their
  // decision; the rest move to `past`. Works on copies: the previous revision can still be
  // restored with its own records.
  function carry(old,past,fresh,text,at,revisionId){
    const waiting=new Map([...past,...old.filter(touched)].map(r=>[r.id,clone(r)]));
    const records=fresh.map(blank=>{
      const prev=waiting.get(blank.id);
      if(!prev)return blank;
      waiting.delete(blank.id);
      const rec={...prev,revision:blank.revision,target:blank.target,basis:blank.basis};
      trace(rec,true,at,revisionId);
      return rec;
    });
    const left=[...waiting.values()];
    left.forEach(rec=>trace(rec,text.includes(rec.target.text),at,revisionId));
    return {records,past:left};
  }

  function exportLog({documentId,kind,engineVersion,revisions,records,past,at}){
    const rows=[...records.filter(touched),...past];
    return clone({format:FORMAT,exportedAt:at,engine:{name:'SlopKO',version:engineVersion},
      document:{id:documentId,kind,offsets:'UTF-16, NFC, zero-based, end exclusive'},
      revisions,records:rows});
  }

  const api={FORMAT,VERDICT,SCOPES,TAGS,sha256,revision,open,decide,withdraw,snapshot,reversalOf,toggleTag,setScope,annotated,touched,sameDraft,carry,exportLog};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SlopKORecords=api;
})(this);
