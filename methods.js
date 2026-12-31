'use strict';
// Shared by the local and mobile ranking dialogs. No data, credentials or
// choices are persisted here. Manual selections do not change audit results.
window.paceMethods=function(host,board,multi,stage='audit',opt={}){
  const names={historical:'歷史',recent:'近期',adaptive:'動態加權'};
  if(!board?.checks||!Object.hasOwn(names,board.method))return;
  function tag(type,text,cls) {
    const node=document.createElement(type);
    if(text!=null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  }
  const wrap=tag('section',null,'method-study');
  const times={am:'早市',t60:'T60',t15:'T15',t5:'T5',multi:'早市跨場'};
  const tabs=tag('div',null,'method-tabs method-times');
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','回測時段');
  const title=tag('h3'),firstModel=tag('p');
  const current=multi?'multi':opt.current;
  const studies=opt.studies||{};
  const keys=['am','t60','t15','t5'].filter(h=>studies[h]?.checks&&Object.hasOwn(names,studies[h].method));
  const browse=!multi&&keys.includes(current)&&keys.length===4;
  let horizon=browse&&keys.includes(opt.horizon)?opt.horizon:current;
  if(browse)wrap.append(tabs);
  wrap.append(title,firstModel);
  const bar=tag('div',null,'method-tabs');
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label','比較時期');
  const region=tag('div');
  region.setAttribute('aria-live','polite');
  const notes={
    selection:['前推選擇','每個賽日只用之前的資料排序。按平均 NLL 選方法，同分再看命中率和 ROI。'],
    audit:['留出驗證','最後三個賽日。測試前已鎖定方法和排名。這批賽事曾用於早期研究。'],
    later:['後續重建','12 月 23 日後的賽前盤口，賽後重建。未參與選模或排名。']
  };
  const pct=(x,sign=false)=>Number.isFinite(x)?(sign&&x>0?'+':'')+(100*x).toFixed(1)+'%':'—';
  function show(id){
    const ranking=browse?studies[horizon]:board;
    wrap.dataset.horizon=horizon||'';
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.horizon===horizon));
    title.textContent=(times[horizon]||'有賠率')+' · '+names[ranking.method]+'排名';
    firstModel.textContent='排名首位 · '+(opt.labels?.[ranking.order[0]]||ranking.order[0])+
      (horizon!==current?'。只查看回測，即場仍用'+(times[current]||'當前時段')+'。':'。缺資料時按同線順延。');
    wrap.dataset.stage=id;
    for(const b of bar.children)b.setAttribute('aria-pressed',String(b.dataset.stage===id));
    region.replaceChildren();
    const values=ranking.checks[id];
    if(!values?.length){region.append(tag('p','此時期沒有可核對的共同樣本。'));return;}
    const first=values[0];
    const period=first.start===first.end?first.start:first.start+' 至 '+first.end;
    region.append(tag('p',period+' · '+first.n+(multi?' 組':' 場')+' · '+first.days+' 賽日'+(first.days<10?' · 小樣本':'')));
    const table=tag('table');
    const head=table.createTHead().insertRow();
    for(const label of ['方法','NLL ↓','命中率','淨 ROI'])head.append(tag('th',label));
    const body=table.createTBody();
    for(const key of Object.keys(names)){
      const item=values.find(row=>row.method===key);
      if(!item)continue;
      const row=body.insertRow();
      if(key===ranking.method)row.className='method-choice';
      row.insertCell().textContent=names[key]+(key===ranking.method?' ✓':'');
      row.insertCell().textContent=item.nll.toFixed(5);
      row.insertCell().textContent=pct(item.hit);
      row.insertCell().textContent=pct(item.roi,true);
    }
    region.append(table,tag('p',notes[id][1]));
  }
  if(browse)for(const h of keys){
    const b=tag('button',times[h]);
    b.type='button';b.dataset.horizon=h;b.onclick=()=>{horizon=h;show(wrap.dataset.stage);};
    tabs.append(b);
  }
  for(const [key,[title]] of Object.entries(notes)){
    const b=tag('button',title);
    b.type='button';b.dataset.stage=key;b.onclick=()=>show(key);
    bar.append(b);
  }
  wrap.append(bar,region,tag('p','✓ 自動採用的方法。每次按首選一注 $10 計算，安慰獎只計入回報。'));
  host.append(wrap);
  show(Object.hasOwn(notes,stage)?stage:'audit');
};
