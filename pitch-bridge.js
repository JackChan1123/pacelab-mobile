'use strict';
// No storage or network. The same-origin owner supplies an authenticated snapshot.
(() => {
  const $=id=>document.getElementById(id);
  const runtime=window.PitchExplorer;
  let health=null;
  const format=value=>{
    const date=Date.parse(value);
    return Number.isFinite(date)?new Date(date).toLocaleString('sv-SE',{
      timeZone:'Asia/Hong_Kong',dateStyle:'short',timeStyle:'medium'
    })+' HKT':'—';
  };
  function measure(node) {
    if(!node.hasAttribute('data-measure'))return;
    for(const part of node.dataset.measure.split(';')) {
      const match=/^(width|left|right|--density):([0-9.]+(?:e-\d+)?)%$/.exec(part);
      if(match && Number(match[2])<=100)node.style.setProperty(match[1],match[2]+'%');
    }
    node.removeAttribute('data-measure');
  }
  const observer=new MutationObserver(changes=>{
    for(const change of changes)for(const node of change.addedNodes)if(node.nodeType===1){
      measure(node);
      node.querySelectorAll('[data-measure]').forEach(measure);
    }
  });
  observer.observe($('study'),{subtree:true,childList:true});
  function paint(){
    const last=Date.parse(health?.updated);
    const next=Date.parse(health?.next);
    const late=Date.now()>(Number.isFinite(next)?next+90000:last+360000);
    const failed=health?.status==='error'||!!health?.error;
    const status=$('sync-status');
    status.dataset.tone=failed?'bad':health?.active&&!late&&Number.isFinite(last)?'ok':'idle';
    status.textContent=failed?'更新需留意':!health?'已解鎖快照':!health.active?'自動更新暫停':
      late?'更新延遲':health.status==='running'?'正在更新':!health.last_success?'等待首次更新':'自動更新';
    const error=$('sync-error');
    error.textContent=failed?'最近更新未成功，請核對快照日期。':
      health?.active && late?'未在預期時間收到更新，請核對報價有效期。':'';
    error.hidden=!error.textContent;
  }
  $('sync-status').onclick=()=>{
    $('sync-detail').hidden=!$('sync-detail').hidden;
    $('sync-status').setAttribute('aria-expanded',String(!$('sync-detail').hidden));
  };
  function show(data,study,state) {
    if(!runtime?.valid(data) || !runtime.reload(data,study??null))return false;
    window.FOOTBALL=data;
    window.PITCH_RESEARCH=study??null;
    window.PITCH_HEALTH=health=state??null;
    const title=document.createElement('h2'), fields=document.createElement('dl');
    title.textContent='足球更新與封存';
    for(const [label,value] of [
      ['最近檢查',format(health?.updated)],['上次成功',format(health?.last_success)],
      ['下次取價',format(health?.next)],['已封存快照',Number.isInteger(health?.archived)?health.archived.toLocaleString('en-US'):'—']
    ]){
      const group=document.createElement('div');
      const name=document.createElement('dt'),content=document.createElement('dd');
      name.textContent=label; content.textContent=value; group.append(name,content); fields.append(group);
    }
    $('sync-detail').replaceChildren(title,fields);
    paint();
    return true;
  }
  window.PitchBridge=Object.freeze({show});
  setInterval(paint,15000);
})();
