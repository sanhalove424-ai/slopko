'use strict';
// Masked comparison: the same stretch of text with and without one sentence.
// Pure functions; the manuscript itself is never changed.
(function(root){
  // Whitespace to print between two sentences when the ones between them are hidden.
  // The longer break wins, so a hidden sentence does not glue two paragraphs together.
  function gap(text,sentences,prev,next){
    if(next===prev+1)return text.slice(sentences[prev].end,sentences[next].start);
    const before=text.slice(sentences[prev].end,sentences[prev+1].start);
    const after=text.slice(sentences[next-1].end,sentences[next].start);
    return before.length>=after.length?before:after;
  }
  // `span` sentences of context on both sides of from..to.
  function around(total,from,to,span){
    return {from:Math.max(0,from-span),to:Math.min(total-1,to+span)};
  }
  // Pieces of from..to in order, skipping the hidden sentences: [{gap,row}].
  function pieces(text,sentences,range,hide){
    const out=[];let prev=-1;
    for(let i=range.from;i<=range.to;i++){
      if(hide&&i>=hide.from&&i<=hide.to)continue;
      out.push({gap:prev<0?'':gap(text,sentences,prev,i),row:sentences[i]});
      prev=i;
    }
    return out;
  }
  const api={gap,around,pieces};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SlopKOCompare=api;
})(this);
