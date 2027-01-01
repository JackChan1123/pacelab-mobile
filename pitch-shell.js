'use strict';
// Parent owns the vault, activity clock and sport selection. Nothing runs in the
// football document until the user requests it in an unlocked session.
window.pitchShell=(()=>{
  const $=id=>document.getElementById(id);
  const keys=['football','footballStudy'];
  const frameUrl=new URL('./pitch.html?v=16',document.baseURI);
  let refs=null,visible=false,epoch=0,frame=null,ready=null,displayed='',pending='';
  let keepAlive=null,retry=false,raceScroll=0;
  function announce(message='',canRetry=false) {
    $('pitch-message').textContent=message;
    $('pitch-notice').hidden=!message;
    $('pitch-retry').hidden=!canRetry;
    retry=canRetry;
  }
  function dispose() {
    if(frame){
      frame.onload=frame.onerror=null;
      frame.remove();
    }
    frame=ready=null;
    displayed='';
    $('pitch-sync').textContent='';
  }
  function mount() {
    if(ready)return ready;
    const child=document.createElement('iframe');
    frame=child;
    child.title='足球雙線研究';
    child.referrerPolicy='no-referrer';
    child.id='pitch-frame';
    child.src=frameUrl.href;
    ready=new Promise((resolve,reject)=>{
      child.onerror=reject;
      child.onload=()=>{
        if(child!==frame)return;
        try{
          const w=child.contentWindow;
          const url=new URL(w.location.href);
          if(url.origin!==frameUrl.origin || url.pathname!==frameUrl.pathname || !w.PitchBridge)throw Error();
          const doc=child.contentDocument;
          for(const event of ['pointerdown','touchstart','keydown','wheel']){
            doc.addEventListener(event,e=>{
              if(e.isTrusted && visible && child===frame)keepAlive?.();
            },{passive:true,capture:true});
          }
          doc.getElementById('reload').onclick=()=>$('refresh').click();
          resolve();
        }catch{reject(Error('Unavailable view'));}
      };
    });
    $('pitch-mount').replaceChildren(child);
    return ready;
  }
  function syncTime(value) {
    const t=Date.parse(value);
    $('pitch-sync').textContent=Number.isFinite(t)?new Date(t).toLocaleTimeString('en-GB',{
      timeZone:'Asia/Hong_Kong',hour12:false
    }):'';
  }
  async function load(force=false) {
    if(!visible||!refs)return;
    const version=JSON.stringify(refs);
    if(pending===version||(!force&&!retry&&displayed===version))return;
    const token=++epoch;
    const current=()=>visible&&token===epoch&&refs!==null;
    pending=version;
    if(!refs[0]){
      dispose();
      pending='';
      announce('目前尚無足球快照。',true);
      return;
    }
    announce(displayed?'正在更新足球資料…':'正在解鎖足球資料…');
    try {
      const [live,study]=await Promise.allSettled(refs.map((ref,i)=>ref?window.vault.archive(keys[i]):null));
      if(!current())return;
      if(live.status!=='fulfilled')throw Error('Missing data');
      const data=live.value?.football;
      if(!data){
        dispose();
        announce('目前尚無足球快照。',true);
        return;
      }
      if(!Array.isArray(data.matches))throw Error('Invalid data');
      const historical=study.value?.historical;
      const complete=Array.isArray(historical) ? {...data,matches:data.matches.concat(historical)} : data;
      await mount();
      if(!current())return;
      const w=frame.contentWindow;
      if(w.location.origin!==frameUrl.origin||w.location.pathname!==frameUrl.pathname||
          !w.PitchBridge.show(complete,study.value?.research??null,live.value.health??null))throw Error('Invalid view');
      displayed=version;
      syncTime(data.generated);
      if(study.status==='rejected')announce('研究及歷史示例暫未能載入。',true);
      else announce();
    } catch {
      if(!current())return;
      dispose();
      announce('未能讀取足球快照，請重新整理。',true);
    } finally {
      if(current())pending='';
    }
  }
  function select(football) {
    if(football===visible || (football&&!refs))return;
    epoch++;
    pending='';
    if(football)raceScroll=window.scrollY;
    visible=football;
    $('race-shell').hidden=football;
    $('pitch-area').hidden=!football;
    $('screen').classList.toggle('viewing-football',football);
    $('pick-racing').setAttribute('aria-pressed',String(!football));
    $('pick-football').setAttribute('aria-pressed',String(football));
    $('refresh').setAttribute('aria-label',football?'重新整理足球快照':'重新整理賽馬快照');
    if(football){
      window.scrollTo(0,0);
      load();
    } else {
      window.dispatchEvent(new Event('pace-show-live'));
      window.scrollTo(0,raceScroll);
    }
  }
  function clear(){
    epoch++;
    refs=keepAlive=null;
    pending='';
    visible=false;
    raceScroll=0;
    dispose();
    announce();
    $('race-shell').hidden=false;
    $('pitch-area').hidden=true;
    $('screen').classList.remove('viewing-football');
    $('pick-racing').setAttribute('aria-pressed','true');
    $('pick-football').setAttribute('aria-pressed','false');
  }
  function update(library,activity,manual=false) {
    keepAlive=activity;
    refs=keys.map(k=>library?.[k]||null);
    if(visible)load(manual&&retry);
  }
  function offline() {
    if(visible)announce('連線暫時中斷，請核對最後更新時間。',true);
  }
  $('pick-racing').onclick=()=>select(false);
  $('pick-football').onclick=()=>select(true);
  $('pitch-retry').onclick=()=>$('refresh').click();
  return Object.freeze({update,clear,offline,get active(){return visible;}});
})();
