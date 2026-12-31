'use strict';
window.mobileSections=(()=>{
  const nav=document.querySelector('#sections');
  const live=document.querySelector('#live-view');
  const more=document.querySelector('#more-view');
  const items={live:'即場預測',research:'回報與研究',replay:'賽前回顧'};
  let library=null,selection='live',day='',loaded='',epoch=0;
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  function clearPanels(){
    epoch++;
    loaded='';
    window.paceResearch?.clear();
    window.paceReplay?.clear();
    more.replaceChildren();
  }
  function clear(){
    clearPanels();
    library=null;
    day='';
    selection='live';
    nav.replaceChildren();
    more.hidden=true;
    live.hidden=false;
  }
  function choose(key){
    if(key===selection)return;
    selection=key;
    clearPanels();
    live.hidden=key!=='live';
    more.hidden=!live.hidden;
    for(const button of nav.children)button.setAttribute('aria-pressed',String(button.dataset.section===key));
    if(key==='live')window.dispatchEvent(new Event('pace-show-live'));
    else openPanel();
  }
  async function openPanel(){
    const key=selection;
    if(!library||key==='live')return;
    const days=Object.keys(library.replay||{}).sort().reverse();
    if(!days.includes(day))day=days[0]||'';
    const ref=key==='research'?library.research:library.replay?.[day];
    if(ref&&loaded===ref)return;
    clearPanels();
    loaded=ref;
    const token=epoch;
    const title=el('div',null,'archive-title');
    title.append(el('h1',key==='research'?'回報與研究':'賽前回顧'));
    if(key==='replay'&&days.length>1){
      const select=el('select');
      select.setAttribute('aria-label','回顧賽日');
      for(const date of days)select.append(new Option(date.slice(0,10)+' '+(date.endsWith('ST')?'沙田':'跑馬地'),date));
      select.value=day;
      select.onchange=()=>{day=select.value;openPanel();};
      title.append(select);
    }
    const content=el('section');
    const message=el('div',ref?'正在解密'+items[key]+'…':'暫無可用紀錄。','archive-message');
    message.setAttribute('role','status');
    more.append(title,message,content);
    if(!ref)return;
    try{
      const data=await window.vault.archive(key,day);
      if(token!==epoch||selection!==key)return;
      message.remove();
      const view=key==='research'?window.paceResearch:window.paceReplay;
      view.render(content,data);
    }catch{
      if(token!==epoch)return;
      content.replaceChildren();
      const button=el('button','重試');
      button.type='button';
      button.onclick=()=>{loaded='';openPanel();};
      message.replaceChildren(el('span','暫時未能讀取，請檢查網絡。'),button);
      more.insertBefore(message,content);
    }
  }
  function update(snapshot){
    library=snapshot.library||{};
    if(!nav.childElementCount){
      for(const [key,name] of Object.entries(items)){
        const b=el('button',name);
        b.type='button';
        b.dataset.section=key;
        b.setAttribute('aria-pressed',String(key===selection));
        b.onclick=()=>choose(key);
        nav.append(b);
      }
    }
    if(selection!=='live')openPanel();
  }
  return {clear,update};
})();
