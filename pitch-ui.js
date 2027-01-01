// A private, user-initiated journal. Account and model ledgers never receive user entries.
;(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory;
  } else root.PitchPaper = factory(root,root.PitchAccumulator,root.PitchBuilder);
})(typeof window === 'object' ? window : globalThis,function (root,engine,builder) {
  'use strict';
  const version='PP1', MAX=40, RETAIN=14*86400000, KEY='pacelab.private.slips.1';
  const lines=['odds','sport'];
  const token=t=>typeof t==='string' && /^[a-zA-Z0-9_-]{22}$/.test(t);
  const validText=s=>typeof s==='string'&&s.trim().length>0&&s.length<=250;
  const date=s=>typeof s==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
  const same=(a,b)=>a===b||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&
    Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&
    Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
  const identity=(m,l)=>m.front_id===l.front_id&&m.home===l.home&&m.away===l.away&&
    date(m.kickoff)===date(l.kickoff);
  const getOnly=(a,test)=>{const rows=a.filter(test);return rows.length===1?rows[0]:null;};
  const copy=x=>JSON.parse(JSON.stringify(x));
  const demand=(ok,reason='invalid')=>{if(!ok)throw Error(reason);};
  const expiry=slip=>Math.min(...slip.legs.map(l=>date(l.kickoff)))+RETAIN;
  const sga=root.PitchPaperSGA;
  const fingerprint=s=>sga?.preset(s)?sga.fingerprint(s):JSON.stringify([s.formula,s.stake,s.legs.map(l=>JSON.stringify(
    [l.event,l.market,l.player,l.side,l.price,l.version])).sort()]);
  function validate(s,now) {
    if(sga?.preset(s))return sga.validate(s,now);
    demand(s?.version===version&&Number.isSafeInteger(s.now)&&s.now<=now&&Array.isArray(s.legs)&&
      typeof s.formula==='string'&&Number.isSafeInteger(s.stake)&&s.legs.length>=2&&s.legs.length<=8);
    const keys=new Set();
    for(const l of s.legs){
      demand(token(l.event)&&!keys.has(l.event)&&validText(l.front_id)&&validText(l.home)&&validText(l.away)&&
        (l.market==='AGS'?token(l.player):!l.player&&['F1','F7','F19'].includes(l.version)&&!!l.prices));
      keys.add(l.event);
    }
    const view=engine.evaluate(s.legs,s);
    demand(view.ok&&!lines.some(k=>s.legs.every(l=>l[k]!=null)&&!view[k]));
    return view;
  }
  // Reidentify the complete market and both forecasts at the instant of the tap.
  // Never keep a foreign ID, a raw player key or a reference to the mutable feed.
  function capture(ticket,raw,now=Date.now()){
    demand(ticket&&ticket.now<=now&&now-ticket.now<=2000&&Array.isArray(ticket.legs)&&
      ticket.legs.length>=2&&ticket.legs.length<=8&&Array.isArray(raw?.matches),'stale');
    const legs=ticket.legs.map(l=>{
      const m=getOnly(raw.matches,x=>String(x.id)===String(l.id)&&identity(x,l));
      demand(m&&token(m.paper?.token)&&getOnly(raw.matches,x=>x.paper?.token===m.paper.token),'receipt');
      const ags=l.market==='AGS';
      let quote,player;
      if(ags){
        const o=getOnly(m.ags?.offers||[],x=>x.name_en===l.name_en&&x.name_ch===l.name_ch&&x.side===l.side);
        demand(o&&token(o.token)&&getOnly(m.ags.offers,x=>x.token===o.token),'receipt');
        quote=builder.playerLeg(m,o,l.version,now);
        player=o.token;
      }else{
        demand(Array.isArray(m.paper.markets)&&m.paper.markets.includes(l.market),'receipt');
        quote=builder.catalogue(m,engine,now).get(l.market)?.find(x=>x.side===l.side);
      }
      demand(quote&&['market','side','price','version','captured_at','expires_at','kickoff',...lines,
        ...(ags?['updated_at','source','team','evidence']:['prices'])].every(k=>same(quote[k],l[k])),'stale');
      const out={event:m.paper.token,id:m.paper.token,home:m.home,away:m.away,home_ch:m.home_ch,away_ch:m.away_ch,
        front_id:m.front_id,league:m.league,side:l.side,market:l.market,price:l.price,
        captured_at:l.captured_at,expires_at:l.expires_at,kickoff:l.kickoff,version:l.version,odds:l.odds,sport:l.sport};
      if(ags)Object.assign(out,{player,trial:true,source:'HKJC',team:l.team,name_en:l.name_en,name_ch:l.name_ch,
        updated_at:l.updated_at,evidence:l.evidence});
      else out.prices=l.prices;
      return out;
    });
    const s=copy({version,formula:ticket.formula,stake:ticket.stake,now,legs});
    validate(s,now);
    demand(expiry(s)>Math.max(...s.legs.map(l=>date(l.kickoff)))+2*3600000,'span');
    return s;
  }
  function outcome(l,raw,now){
    const kick=date(l.kickoff);
    const entries=(Array.isArray(raw?.forward?.paper)?raw.forward.paper:[]).filter(x=>x?.token===l.event);
    const changed=(raw?.matches||[]).some(m=>m?.paper?.token===l.event&&!identity(m,l));
    if(changed||entries.length>1)return 'review';
    if(!entries.length)return 'pending';
    const r=entries[0],stamp=date(r.verified_at);
    if(!identity(r,l)||!(kick<stamp&&stamp<=now&&now<kick+RETAIN)||!['settled','partial','review'].includes(r.status))
      return 'review';
    const state=l.market==='AGS'?r.players?.[l.player]:r.outcomes?.[l.market]?.[l.side];
    if(state==null)return r.status==='review'?'review':'pending';
    return (l.market==='AGS'?['win','loss','refund']:['win','half_win','push','half_loss','loss','void']).includes(state)?
      state:'review';
  }
  // Recheck against each new feed, including withdrawals and corrections.
  // Original time and original prices, never the latest quote or the current clock.
  function grade(s,raw,now=Date.now()){
    if(sga?.preset(s))return sga.grade(s,raw,now);
    const view=validate(s,now), statuses=s.legs.map(l=>outcome(l,raw,now));
    const pay=engine.settle(s.legs,statuses,s);
    const result={view,statuses,status:'review',payout:null,profit:null,roi:null};
    if(pay.ok)Object.assign(result,{status:pay.status,payout:pay.payout,profit:pay.profit,roi:pay.roi});
    return result;
  }
  function totals(grades){
    const t={settled:0,pending:0,review:0,void:0,stake:0,payout:0,profit:0,roi:null};
    for(const g of grades){
      if(g.view?.sga)continue;
      t[g.status]++;
      if(g.status==='settled'){t.stake+=g.view.stake;t.payout+=g.payout;}
    }
    t.payout=Math.round(t.payout*10)/10;
    t.profit=Math.round((t.payout-t.stake)*10)/10;
    if(t.stake)t.roi=t.profit/t.stake;
    return t;
  }

  // Independent user-set passphrase. A vault never handles the dashboard password.
  // Only an authenticated envelope is stored, with a different IV on each change.
  const codec = new TextEncoder();
  const prefix = codec.encode('PaceLab private football slips v1');
  const bytes=n=>root.crypto.getRandomValues(new Uint8Array(n));
  function encode(bytes){
    let text='';
    for(let i=0;i<bytes.length;i+=4096)text+=String.fromCharCode(...bytes.subarray(i,i+4096));
    return root.btoa(text);
  }
  function decode(s){
    demand(typeof s==='string'&&s.length<=1800000);
    return Uint8Array.from(root.atob(s),v=>v.charCodeAt(0));
  }
  async function derive(password,salt){
    demand(typeof password==='string'&&password.trim().length>=8&&password.length<=256,'short');
    const api=root.crypto.subtle;
    const base=await api.importKey('raw',codec.encode(password),'PBKDF2',false,['deriveKey']);
    return api.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,
      salt:new Uint8Array([...prefix,...salt])},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  async function openVault(store,password,expected,now=Date.now()){
    demand(store.getItem(KEY)===expected,'conflict');
    const blob=expected===null?null:JSON.parse(expected);
    if(expected!==null)demand(blob?.v===1&&typeof blob.body==='string');
    const salt=blob?decode(blob.s):bytes(16);
    demand(salt.length===16);
    const key=await derive(password,salt);
    let records=[],originalCount=0,current=expected;
    if(blob){
      const iv=decode(blob.iv);
      demand(iv.length===12);
      const buf=await root.crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:prefix},key,decode(blob.body));
      const saved=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));
      demand(Array.isArray(saved)&&saved.length<=MAX);
      for(const slip of saved)validate(slip,now);
      originalCount=saved.length; records=saved.filter(s=>expiry(s)>now);
    }
    function check(){demand(store.getItem(KEY)===current,'conflict');}
    function commit(fn){
      const guarded=async()=>{check();return fn();};
      return root.navigator?.locks?.request?root.navigator.locks.request(KEY,guarded):guarded();
    }
    check();
    return Object.freeze({records,pruned:records.length<originalCount,
      async write(slips,active=()=>true){
        demand(slips.length<=MAX);
        const iv=bytes(12),payload=codec.encode(JSON.stringify(slips));
        demand(payload.length<=1300000);
        const result=await root.crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:prefix},key,payload);
        const next=JSON.stringify({v:1,s:encode(salt),iv:encode(iv),body:encode(new Uint8Array(result))});
        return commit(()=>{
          demand(active(),'closed');
          store.setItem(KEY,next);
          current=next;
        });
      },
      async erase(){return commit(()=>{store.removeItem(KEY);current=null;});}
    });
  }
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct=(p,signed=false)=>Number.isFinite(p)?(signed&&p>0?'+':'')+(100*p).toFixed(2)+'%':'—';
  const hk=t=>new Date(t+28800000).toISOString().slice(5,16).replace('T',' ');
  const money=n=>Number.isFinite(n)?(n<0?'−':'')+'HK$'+Math.abs(n).toLocaleString('en-US',
    {maximumFractionDigits:2,minimumFractionDigits:Number.isInteger(n)?0:2}):'—';
  const statusName={win:'全贏',loss:'全輸',half_win:'贏半',half_loss:'輸半',push:'走盤',refund:'退款',
    void:'退款',pending:'待核',settled:'已核算',review:'待覆核'};
  const button=(key,label,cls='')=>'<button type="button" data-pp="'+key+'" class="'+cls+'">'+label+'</button>';
  const stat=(name,value)=>'<div><small>'+name+'</small><strong>'+value+'</strong></div>';
  const lineName={odds:'有賠率',sport:'無賠率'};
  function forecasts(l){
    return lines.map(k=>{
      const v=l[k],p=typeof v==='number'?v:v?.win??v?.grades?.win??v?.p;
      const g=v?.grades||v;
      return lineName[k]+' '+pct(p)+(v?.refund!=null?' · 退款 '+pct(v.refund):
        g?.half_win?' · 贏半 '+pct(g.half_win):g?.half_loss?' · 輸半 '+pct(g.half_loss):g?.push?' · 走盤 '+pct(g.push):'');
    }).join('　');
  }
  function renderOne(s,g,index,opened,removing){
    if(sga?.preset(s))return sga.render(s,g,index,opened,removing);
    const label=s.formula.replace('x',' 串 '),v=g.view;
    const perLine=lines.map(k=>stat(lineName[k]+'預計 ROI',pct(v[k]?.roi,true))).join('');
    const rows=s.legs.map((l,i)=>{
      const desc=builder.pickLabel(l);
      return '<li><div class="pp-result"><b>'+esc(l.front_id+' · '+(l.home_ch||l.home)+' 對 '+(l.away_ch||l.away))+
        '</b><span>'+statusName[g.statuses[i]]+'</span></div><p>'+esc(desc)+'　× '+l.price.toLocaleString('en-US',
          {minimumFractionDigits:2,maximumFractionDigits:6})+'</p><small>全贏機率　'+forecasts(l)+'</small>'+
        '<small>'+esc(l.version)+' · '+hk(date(l.captured_at))+' 取價 · '+hk(date(l.kickoff))+' 開賽</small></li>';
    }).join('');
    const head=s.legs.map(l=>esc(l.front_id)).join(' × ');
    return '<details class="pp-slip" data-slip="'+index+'"'+(opened?' open':'')+'>'+
      '<summary><span><b>'+label+' · '+money(v.stake)+'</b><small>'+hk(s.now)+' 記錄 · '+head+'</small></span>'+
      '<span class="pp-state">'+statusName[g.status]+(g.status==='settled'?' · '+pct(g.roi,true):'')+'</span></summary>'+
      '<div class="pp-body"><div class="pp-metrics">'+perLine+stat('核實模擬派彩',money(g.payout))+
      stat('模擬淨損益',money(g.profit))+'</div><small>每注 '+money(s.stake)+' · '+v.bets+' 注 · '+
      (g.status==='void'?'全票退款，不計整體 ROI。':g.status==='review'?'賽事或結果待核對，暫不計損益。':
       g.status==='pending'?'等候每一關的正式結果。':'按記錄時賠率及核實賽果計算。')+'</small><ol>'+rows+
      '</ol><div class="pp-actions"><small>'+hk(expiry(s))+' 到期</small>'+
      (removing?button('cancel','取消')+button('delete-'+index,'確定刪除','pp-danger'):button('remove-'+index,'移除這張票'))+
      '</div></div></details>';
  }
  const messages={
    staleSG:'賽前組合、原價或模型資料已變更，請重新核對。',
    dupSG:'這個原價組合已有一張模擬票。切換模型不會另計本金或更改當時的預測。',
    short:'請設定 8 至 256 個字元的獨立密碼。',repeat:'兩次輸入的密碼不同。',
    conflict:'這部裝置的記錄已在另一頁更改。為免覆蓋，請先鎖定，再重新解鎖。',
    stale:'請先選好至少兩場、確認最新盤口及每注金額，再記錄模擬票。',
    receipt:'這個盤口尚未取得可配對的賽前封存。請更新報價後再試。',
    span:'場次相隔接近或超過 14 日，未能在保留期內核算。',
    full:'最多保留 40 張模擬票，請先移除舊票。',
    duplicate:'這個組合、金額、版本和賠率已記錄一次。',
    invalid:'未能核對完整資料，沒有改動記錄。',closed:'記錄已鎖定。'
  };
  function mount(target,raw,ticket){
    const q=s=>target.querySelector(s);
    let storage=null,vault=null,records=[],busy=false,remove=null,dead=false,epoch=0,latest=raw;
    let existing=null;
    try{if(root.crypto?.subtle){storage=root.localStorage;existing=storage.getItem(KEY);}}catch{storage=null;}
    target.classList.add('pitch-paper');
    target.innerHTML='<div class="pp-head"><div><h3>我的模擬票</h3><small>只在這部裝置核算 · 香港時間</small></div>'+
      button('save','記錄多場模擬票','pp-primary')+'</div><p class="pp-note"></p>'+
      '<div class="pp-lock"></div><p class="pp-msg" role="status" aria-live="polite"></p>'+
      '<div class="pp-tickets"></div><details class="pp-guide"><summary>賽後怎樣核算</summary>'+
      '<p>每張票保留選定時的盤線、賠率、模型及金額。更新快照後，逐關核對馬會已確認派彩的結果。改期、缺失或未派彩時不作推算。所有關均核實後，才按原公式逐注計入模擬派彩。</p>'+
      '<p>同場過關按馬會預設組合原價試算，每張 HK$10，和多場過關分開核算。同一原價組合切換模型仍只記一張，保留首次記錄的預測。</p>'+
      '<p>個別球員退款或無效關按一倍計。整張退款、待核及待覆核的金額不計入已核算本金。每張模擬票分別計算，重疊場次會重複承受風險。這些記錄不代表已成交，亦不寫入模型成績。</p>'+
      '<p>每張票由最早開賽起保留 14 日，已鎖定的到期記錄於下次解鎖時清理。上限 40 張，沒有跨裝置同步。</p></details>';
    const msg=t=>{q('.pp-msg').textContent=t;};
    function controls(){
      const mode=vault?'已用獨立密碼加密儲存在此瀏覽器。鎖定或重新開啟後需輸入密碼。':
        '預設只留在目前頁面。關閉、鎖定或重新載入後會清除。';
      q('.pp-note').textContent=mode+' 不會上傳或下注。';
      q('.pp-lock').innerHTML=!storage?'<small>此瀏覽器未提供本機加密儲存。</small>':
        vault?'<div class="pp-actions">'+button('lock','鎖定模擬票')+button('erase','刪除加密記錄','pp-danger')+'</div>':
        '<details><summary>'+(existing!==null?'解鎖這部裝置的記錄':'選擇加密保存，賽後再查看')+'</summary>'+
        '<p>使用獨立的模擬票密碼，請勿輸入網站或投注帳戶密碼。忘記密碼或清除瀏覽資料將無法還原。此頁的臨時模擬票會一併保存。</p>'+
        '<label>模擬票密碼<input type="password" data-field="pass" maxlength="256" autocomplete="new-password" placeholder="至少 8 個字元"></label>'+
        (existing===null?'<label>再次輸入<input type="password" data-field="repeat" maxlength="256" autocomplete="new-password"></label>':'')+
        '<div class="pp-actions">'+button('open',existing===null?'啟用並加密保存':'解鎖並合併記錄','pp-primary')+
        (existing===null?'':button('erase','刪除加密記錄','pp-danger'))+'</div></details>';
    }
    function draw(openFirst=false){
      if(dead)return;
      const pane=q('.pp-tickets'), prior=new Set([...pane.querySelectorAll('details.pp-slip[open]')].map(e=>+e.dataset.slip));
      const now=Date.now();
      records=records.filter(s=>expiry(s)>now);
      const list=records.map(s=>grade(s,latest,now));
      const presets=list.filter(g=>g.view.sga);
      const t=totals(list);
      pane.innerHTML=list.length?(presets.length?sga.summary(presets):'')+
        (presets.length<list.length?'<div class="pp-metrics">'+stat((presets.length?'多場 · ':'')+'已核算 '+t.settled+' 張',money(t.stake))+
        stat('已核算淨損益',t.stake?money(t.profit):'—')+stat('已核算 ROI',pct(t.roi,true))+
        stat('待核及覆核',String(t.pending+t.review)+' 張')+'</div>':'')+
        list.map((g,i)=>renderOne(records[i],g,i,openFirst?i===0:prior.has(i),remove===i)).join(''):'';
    }
    async function write(next){
      demand(next.length<=MAX,'full');
      const rev=epoch;
      if(vault)await vault.write(next,()=>!dead&&rev===epoch);
      demand(!dead&&rev===epoch,'closed');
      records=next;
      remove=null;
    }
    function lock(){
      epoch++;
      root.document?.querySelectorAll('.psg-reply').forEach(el=>el.remove());
      if(vault){records=[];vault=null;}
      try{existing=storage?.getItem(KEY)??null;}catch{storage=null;}
      remove=null;controls();draw();msg('模擬票已鎖定。');
    }
    async function act(cmd,selection){
      if(dead||busy)return;
      busy=true;
      let opening=false;
      try{
        msg('');
        if(cmd==='save'||cmd==='preset'){
          const one=cmd==='preset';
          const s=one?sga.capture(selection,latest):capture(ticket(),latest,Date.now());
          demand(!records.some(x=>fingerprint(s)===fingerprint(x)),one?'dupSG':'duplicate');
          await write([s,...records]);
          draw(true);
          msg(vault?'已加密保存，賽後解鎖可查看核算。':'已記錄在這頁。要留到賽後，請啟用加密保存或保持這頁開啟。');
          if(one)return {ok:true,message:q('.pp-msg').textContent};
        }else if(cmd==='open'){
          const pass=q('[data-field="pass"]'),repeat=q('[data-field="repeat"]');
          const password=pass.value,match=!repeat||repeat.value===password;
          pass.value='';if(repeat)repeat.value='';
          demand(match,'repeat');
          opening=true;
          const rev=epoch;
          const box=await openVault(storage,password,existing);
          const combined=new Map();
          for(const s of [...box.records,...records])if(!combined.has(fingerprint(s)))combined.set(fingerprint(s),s);
          const next=[...combined.values()].sort((a,b)=>b.now-a.now);
          demand(next.length<=MAX,'full');
          if(box.pruned||records.length||existing===null)await box.write(next,()=>!dead&&rev===epoch);
          demand(!dead&&rev===epoch,'closed');
          vault=box;records=next;controls();draw();msg('已解鎖。新增記錄只加密保存在此瀏覽器。');
        }else if(cmd==='lock')lock();
        else if(cmd==='erase'){
          const previous=storage.getItem(KEY);
          if(vault===null)demand(previous===existing,'conflict');
          if(!root.confirm('永久刪除這部裝置的所有加密模擬票？刪除後無法還原。'))return;
          if(vault)await vault.erase();
          else{demand(storage.getItem(KEY)===previous,'conflict');storage.removeItem(KEY);}
          lock();msg('已刪除加密記錄。');
        }else if(cmd==='cancel'){remove=null;draw();}
        else if(cmd.startsWith('remove-')){remove=+cmd.slice(7);draw();}
        else if(cmd.startsWith('delete-')&&remove!==null&&+cmd.slice(7)===remove){
          await write(records.filter((_,i)=>i!==remove));draw();msg('已移除這張模擬票。');
        }
      }catch(e){
        if(!dead)msg(messages[e.message]||(opening?'密碼不符或加密記錄無法讀取，原記錄已保留。':'操作未完成，請檢查瀏覽器的儲存設定。'));
        if(!dead&&cmd==='preset')return {ok:false,duplicate:e.message==='dupSG',message:q('.pp-msg').textContent};
      }finally{busy=false;}
    }
    const click=e=>{const b=e.target.closest?.('button[data-pp]');if(b&&target.contains(b))void act(b.dataset.pp);};
    const key=e=>{if(e.key==='Enter'&&e.target.dataset.field){e.preventDefault();void act('open');}};
    const hide=()=>{if(!dead){records=[];lock();msg('');}};
    const changed=e=>{
      if(e.key!==KEY&&e.key!==null)return;
      if(vault){lock();msg('另一頁已更改記錄，請重新解鎖。');}
      else{existing=storage?.getItem(KEY)??null;controls();}
    };
    root.addEventListener('pagehide',hide);
    root.addEventListener('storage',changed);
    target.addEventListener('click',click);
    target.addEventListener('keydown',key);
    controls();draw();
    return Object.freeze({recordPreset:selection=>act('preset',selection),refresh(data){latest=data;draw();},destroy(){
      dead=true;epoch++;records=[];vault=latest=null;
      root.removeEventListener('pagehide',hide);root.removeEventListener('storage',changed);
      target.removeEventListener('click',click);target.removeEventListener('keydown',key);target.replaceChildren();
    }});
  }
  return Object.freeze({capture,grade,totals,mount,openVault,fingerprint,expiry,KEY});
});

;
// Offline PaceLab match explorer. Keep both model outputs unchanged. Prices
// enter the paper-return calculation only after the probabilities are read.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const icons = {
    pitch:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M12 4v16M2 9h3v6H2 M22 9h-3v6h3 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    chart:'M4 20V9m5 11V4m6 16v-7m5 7V6',
    list:'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
    clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
    book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    sun:'M17 12a5 5 0 1 1-10 0a5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    moon:'M21 13a9 9 0 1 1-10-10 7.4 7.4 0 0 0 10 10Z',
    refresh:'M20 8a9 9 0 0 0-16 1m0 7a9 9 0 0 0 16-1M20 3v5h-5M4 21v-5h5',
    download:'M4 16v4h16v-4M12 3v13m-5-5 5 5 5-5',
  };
  const icon = k => `<svg class="icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`;
  document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
  function theme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('theme').innerHTML = icon(dark ? 'sun' : 'moon');
  }
  let dark = false;
  try { dark = localStorage.getItem('pacelab-theme') === 'dark'; } catch {}
  theme(dark);
  $('theme').onclick = () => {
    theme(dark = !dark);
    try { localStorage.setItem('pacelab-theme',dark ? 'dark' : 'light'); } catch {}
  };
  let controller, source, study, division, builder, journal;
  const routes=new Map([['#football','match'],['#upcoming','match'],['#same','same'],['#multi','multi'],['#scorers','scorers']]);
  const memories=new Map();
  const live = m => !!m.kickoff || m.status?.startsWith('賽前') || !!m.expires_at || !!m.captured_at;
  const extended = m => m.group==='extended';
  const other = m => m.scope==='other' || m.group==='other';
  const groupOf = m => other(m)?'other':extended(m)?'extended':'main';
  const byGroup = {main:'F1',extended:'F7',other:'F19'};
  const editionOf = m => byGroup[groupOf(m)];
  const versionGroup = id => id==='F19'||crossVersion(id)?'other':['F7','F30-EXT','F34'].includes(id)?'extended':'main';
  const crossNames={F21:'跨聯賽攻守計數',F28:'序列比分網絡'};
  const crossVersion=id=>Object.hasOwn(crossNames,id);
  const crossNotice='只供觀察。海外訓練結果尚未在足智彩驗證，不列入首選或多場試算。';
  const gapNames={history:'賽前往績不足',price:'缺少所需報價',audit:'資料未通過核對',recent:'近期往績待覆核'};
  function crossGap(m,id,line) {
    const kind=m.cross_gaps?.[id]?.[line];
    return typeof kind==='string'&&Object.hasOwn(gapNames,kind)?gapNames[kind]:'';
  }
  const crossMarket=(id,k)=>['HAD','FHA','HIL:2.5'].includes(k) ||
    (id==='F21'?['FHL:1.5','CHL:10.5','FCH:4.5'].includes(k):k.split(':')[0]==='HDC');
  function crossForecast(m,id) {
    if(!crossVersion(id)||m.scope!=='other')return;
    const proof=m.cross?.[id],v=m.versions?.[id];
    const clock=t=>typeof t==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(t)?Date.parse(t):NaN;
    const time=clock(proof?.cutoff),capture=clock(m.captured_at),start=clock(m.kickoff);
    // An archived calendar day must have ended in Hong Kong. Compact feeds
    // may omit fractions of a second but never permit a later second.
    if(!v||!proof?.lines||!/^\d{4}-\d\d-\d\d$/.test(proof.through)||
      !(Date.parse(proof.through+'T00:00:00+08:00')+86400000<=time&&
        Math.floor(time/1000)<=Math.floor(Math.min(capture,start-3600000)/1000)))return;
    if(['captured_at','kickoff','expires_at'].some(k=>Object.hasOwn(v,k)&&clock(v[k])!==clock(m[k])))return;
    const predictions={},splits={};
    let asian;
    const valid=(dist,sides)=>dist&&Object.keys(dist).length===sides.length&&
      sides.every(k=>Number.isFinite(dist[k])&&dist[k]>=0&&dist[k]<=1)&&
      Math.abs(sides.reduce((a,k)=>a+dist[k],0)-1)<1e-6;
    for(const line of ['odds','sport']){
      const info=proof.lines[line];
      if(crossGap(m,id,line)||info?.price_transfer!==(line==='odds')||
        typeof info.transfer!=='boolean'||(line==='sport'&&info.transfer))continue;
      const result={};
      for(const [k,p] of Object.entries(v.predictions?.[line]||{})){
        if(crossMarket(id,k)&&!k.startsWith('HDC')&&valid(p,['HAD','FHA'].includes(k)?['H','D','A']:['O','U']))result[k]=p;
      }
      if(!result.HAD)continue;
      predictions[line]=result;
      const apply=(k,base,bucket)=>{
        if(!base||!crossMarket(id,k)||!exactSplit(m,base,bucket)||!Number.isFinite(base.line)||
          k!=='HDC'&&Number(k.split(':')[1])!==base.line)return;
        const sides=k.startsWith('HDC')?['H','A']:['O','U'],q=bucket[line];
        const grades=['win','half_win','push','half_loss','loss'];
        if(!q||!sides.every(s=>q[s]&&valid(Object.fromEntries(grades.map(t=>[t,q[s][t]])),grades)))return;
        const row=k==='HDC'?(asian??={...base,sport:null,odds:null}):(splits[k]??={...base,sport:null,odds:null});
        row[line]=q;
      };
      if(id==='F28'&&!info.cold)apply('HDC',m.asian,v.asian);
      for(const [k,b] of Object.entries(v.splits||{})){
        if(!info.cold||!k.startsWith('HDC'))apply(k,m.splits?.[k],b);
      }
    }
    if(Object.keys(predictions).length)return {predictions,splits,asian};
  }
  const cornerVersion = id => ['F30','F30-EXT','F34'].includes(id);
  const halfCorner = k => ['FCH','CFH','CFA','FHC'].includes(k.split(':')[0]);
  const cornerMarket = k => ['CHD','FHC','CHL','CHH','CHA','FCH','CFH','CFA'].includes(k.split(':')[0]);
  function exactSplit(m,offer,prediction) {
    if (!offer||!prediction) return false;
    if (!live(m)) return prediction.line==null||prediction.line===offer.line;
    const sides=Object.keys(offer.prices||{});
    return Number.isFinite(offer.line)&&prediction.line===offer.line&&sides.length===2&&
      Object.keys(prediction.prices||{}).length===sides.length&&
      sides.every(k=>Number.isFinite(offer.prices[k])&&offer.prices[k]>1&&prediction.prices[k]===offer.prices[k])&&
      ['captured_at','expires_at','kickoff'].every(k=>!Object.hasOwn(prediction,k)||Date.parse(prediction[k])===Date.parse(m[k]));
  }
  const cohort = id => id.endsWith('-XI') || ['F6','F7','F9','F11','F14','F18','F19','F22'].includes(id)?id:'main';
  const pending = m => live(m) && (!Number.isFinite(Date.parse(m.kickoff)) || Date.parse(m.kickoff)>Date.now());
  const trial = {id:'F19',title:'市場基準／球隊往績試驗，未驗證',
    description:'有賠率線以各盤馬會報價去水作市場參考。無賠率線按賽前往績推算入球，半場及角球須有足夠資料。這些低信心試算尚未驗證，不列入跨場首選。',
    models:{odds:'有賠率 · 馬會去水基準',sport:'無賠率 · 球隊往績試驗'}};
  const isImpact=id=>id==='F11'||id==='F11-XI';
  const mainScoreMarkets=new Set(['HAD','HDC','HHA','CRS','HIL','HLH','HLA','TTG','OOE','BTTS']);
  const rotationModel=id=>id==='F22'||id==='F22-XI';
  const scoreOnly=(id,k)=>id==='F17'||rotationModel(id)||(id==='F20'&&!['CHL:10.5','FOUL:24.5'].includes(k));
  const exploratory=id=>id==='F20'||rotationModel(id)||cornerVersion(id);
  const postTitles={F20:'聯賽攻守後驗與和局傾向',F22:'正選輪換與比分','F22-XI':'已公布正選與比分',
    F30:'F1 角球風險校準','F30-EXT':'F7 角球風險校準',F34:'擴充聯賽半場角球'};
  function limitedMarkets(id) {
    if (['F8','F16'].includes(id)) return ['HAD','FHA','HFT','HIL:2.5','CHL:10.5','FOUL:24.5'];
    return ['F9','F11','F11-XI','F12','F13','F14','F18'].includes(id)?['HAD']:null;
  }
  function impactWeight(v,line,key) {
    const value=v?.adjustment?.[line]?.[key]?.weight;
    return Number.isFinite(value)&&value>=0&&value<=1?value:null;
  }
  const valid = raw => raw && Array.isArray(raw.matches) && Array.isArray(raw.metrics) && raw.models && raw.markets;
  // Only a fixed tab can enter here. Neither the search string nor arbitrary
  // fragment content ever becomes a selector, a match, a filter or a ticket.
  function openRoute(fragment,initial=false) {
    const mode=routes.get(fragment);
    if(!mode||!controller)return false;
    const nearest=fragment==='#upcoming';
    if(nearest&&(!initial||division!=='all')||division!=='all'&&source.matches.some(pending)){
      reload(source,study,'all',nearest?{reset:true}:null);
    }
    controller.switchBoard(mode,mode!=='match');
    if(nearest)$('matches').scrollIntoView({block:'start'});
    else if(mode==='match')window.scrollTo(0,0);
    return true;
  }
  function reload(raw=source, updated=study, wanted=division, request=null) {
    if (!valid(raw)) return false;
    const initial=!controller;
    const main=raw.matches.filter(m=>groupOf(m)==='main'), extra=raw.matches.filter(extended), rest=raw.matches.filter(other);
    const upcoming=raw.matches.filter(pending);
    const available=id=>updated?.versions?.some(v=>v.id===id)||raw.forward?.groups?.some(g=>g.version===id);
    const extraAvailable=extra.length || available('F7'), otherAvailable=rest.length||available('F19');
    const full=!!(extraAvailable||otherAvailable||upcoming.some(m=>m.front_id));
    const target=wanted || (full&&upcoming.length?'all':!main.length&&extraAvailable?'extended':'main');
    const combined=target==='all', isOther=target==='other';
    const changed=target!==division;
    if (controller) memories.set(division,controller.state());
    let state=memories.get(target);
    const prior=memories.get(division);
    if (changed && !request && ['same','multi','scorers'].includes(prior?.boardMode)) {
      state={...state,boardMode:prior.boardMode};
    }
    if (request?.reset) state=undefined;
    else if (request?.id) state={...state,match:request.id,market:request.market||'HAD',phase:'live',search:'',boardMode:'match',
      controls:{...state?.controls,league:'',availability:'','live-version':request.version||byGroup[target]}};
    const isExtra=target==='extended'||isOther;
    $('competition').hidden=!full && !combined && !isExtra;
    const lists={all:upcoming,main,extended:extra,other:rest};
    for (const [key,list] of Object.entries(lists)) {
      const b=$('competition-tabs').querySelector('[data-competition="'+key+'"]');
      b.setAttribute('aria-pressed',String(key===target));
      b.hidden=key!==target && (key==='other'?!otherAvailable:key==='extended'?!extraAvailable:false);
      $(key+'-games').textContent=list.filter(pending).length+' 場';
    }
    $('nearest').disabled=!upcoming.length;
    $('offers').hidden=!upcoming.length&&$('competition').hidden&&!builder&&!window.PitchPaper;
    $('nearest').onclick=()=>{
      reload(source,study,'all',{reset:true});
      if (location.hash!=='#matches') location.hash='matches';
      $('matches').scrollIntoView({block:'start'});
    };
    $('competition-tabs').onclick=e=>{
      const next=e.target.closest('[data-competition]')?.dataset.competition;
      if (next && next!==division) reload(source,study,next);
    };
    if (changed || request) {
      $('search').value=state?.search||'';
      $('squad').hidden=true;
      $('squad-toggle').setAttribute('aria-expanded','false');
      $('release-note').hidden=true;
    }
    const scroll = [window.scrollX, window.scrollY];
    const anchor = [...document.querySelectorAll('#study>section,#matches')].find(el=>!el.hidden && el.getBoundingClientRect().bottom>0);
    const y = anchor?.getBoundingClientRect().top;
    const current = document.activeElement;
    const opened = [...document.querySelectorAll('#study details[open]')].map(d=>d.id||d.parentElement.id);
    const offsets = [...document.querySelectorAll('#study .tablewrap,#fixtures,#shortcuts')].map(el=>[el.id||el.className,el.scrollLeft,el.scrollTop]);
    const belongs=id=>combined||versionGroup(id)===target;
    const versions=(updated?.versions||[]).filter(v=>belongs(v.id));
    const subset=isExtra?{versions,external_roi:updated?.external_roi}:{...updated,versions};
    const ledger=raw.forward, byVersion=g=>belongs(g.version);
    const groups=ledger?.groups?.filter(byVersion);
    const movement=ledger?.movement?{...ledger.movement,groups:(ledger.movement.groups||[]).filter(byVersion)}:null;
    const forward=groups?.length?{...ledger,groups,recent:ledger.recent?.filter(byVersion),movement}:
      (isExtra||ledger?.groups?.length)?null:ledger;
    const now=Date.now(), phase=m=>!live(m)?2:Date.parse(m.kickoff)<now?1:0;
    const when=m=>Date.parse(m.kickoff||m.date)||0;
    const selected=lists[target];
    selected.sort((a,b)=>phase(a)-phase(b) || (live(a)?1:-1)*(when(a)-when(b)) ||
      String(a.front_id||a.id).localeCompare(String(b.front_id||b.id),'en',{numeric:true}));
    const nextKickoff=Math.min(...upcoming.map(m=>Date.parse(m.kickoff)).filter(Number.isFinite));
    if (upcoming.length||builder||window.PitchPaper) {
      builder=window.PitchBuilder.mount($('builder'),raw,{onRefresh:()=>$('reload').click(),systems:updated?.f37});
      if (journal) journal.refresh(raw);
      else if (window.PitchPaper) journal=window.PitchPaper.mount($('private-slips'),raw,()=>builder.ticket());
    }
    controller=mount({...raw,matches:selected,forward},subset,state,isExtra,!$('competition').hidden,target,nextKickoff);
    window.PitchAccReview?.create($('acc-review'),raw.forward?.accumulator);
    window.PitchSystemStudy?.mount($('system-study'),updated?.f37);
    window.PitchAttribution?.mount($('ticket-attribution'),updated?.f42);
    window.PitchGraph?.mount($('graph-study'),updated?.f40);
    window.PitchEleven?.mount($('eleven-study'),updated?.f41);
    window.PitchWeather?.mount($('weather-study'),updated?.f43);
    window.PitchRoles?.mount($('roles-study'),updated?.f44);
    window.PitchFinishers?.mount($('finishers-study'),updated?.f46);
    window.PitchPaths?.mount($('paths-study'),updated?.f47);
    window.PitchReplayStudy?.minutes($('minutes-study'),updated?.f48);
    window.PitchReplayStudy?.cross($('cross-study'),updated?.f50);
    window.PitchReplayStudy?.monthly?.($('monthly-study'),updated?.f52);
    const halves=$('halves-report');
    if(halves) {
      const keep=Array.from(halves.querySelectorAll('details'),d=>d.open);
      halves.innerHTML=window.PaceHalvesStudy?.html?.(updated?.f54)||'';
      halves.hidden=!halves.firstElementChild;
      halves.querySelectorAll('details').forEach((d,i)=>{if(keep[i])d.open=true;});
    }
    window.PitchReplayStudy?.reprice?.($('reprice-study'),updated?.f55);
    window.PitchReplayStudy?.selection?.($('selection-study'),updated?.f53);
    window.PitchReplayStudy?.shape?.($('shape-study'),updated?.f51);
    window.PitchTail?.mount($('tail-study'),updated?.f45);
    window.PitchStudies?.mount($('football-studies'),updated||{});
    division=target;
    const added = versions.filter(v=>v.metrics?.length && !study?.versions?.some(old=>old.id===v.id && old.metrics?.length));
    const extendedReports=versions.filter(v=>v.next?.metrics?.length && !study?.versions?.some(old=>old.id===v.id && old.next?.metrics?.length));
    if (!isExtra && updated?.next?.metrics?.length && !study?.next?.metrics?.length) extendedReports.unshift({id:'F1'});
    if (state && (added.length||extendedReports.length)) {
      const note = $('release-note');
      const editions=items=>items.map(v=>v.id).join('、');
      const fresh=extendedReports.filter(v=>!exploratory(v.id)),review=extendedReports.filter(v=>exploratory(v.id));
      note.textContent = [added.length?'新增研究 '+editions(added):'',fresh.length?'新增季中外推 '+editions(fresh):'',
        review.length?'新增解封後探索 '+editions(review):'']
        .filter(Boolean).join(' · ')+'，查看回測 ↓';
      note.hidden = false;
      note.onclick = ()=>{
        note.hidden=true;
        $('test-version').value=(added.at(-1)||extendedReports.at(-1)).id;
        $('test-window').value=added.length?'base':'next';
        $('test-market').value='HAD';
        $('test-model').value=$('test-league').value='';
        reload();
        location.hash='research';
        $('research').scrollIntoView({block:'start'});
      };
    }
    source = raw;
    study = updated;
    if (state && !changed && !request) {
      for (const d of document.querySelectorAll('#study details')) d.open = opened.includes(d.id||d.parentElement.id);
      for (const el of document.querySelectorAll('#study .tablewrap,#fixtures,#shortcuts')) {
        const position = offsets.find(([key])=>key===(el.id||el.className));
        if (position) { el.scrollLeft = position[1]; el.scrollTop = position[2]; }
      }
      if (current?.id) $(current.id)?.focus({preventScroll:true});
      if (scroll[1] && anchor && !anchor.hidden) scroll[1] += anchor.getBoundingClientRect().top-y;
      window.scrollTo(...scroll);
    }
    if(initial)openRoute(location.hash,true);
    return true;
  }
  window.PitchExplorer = {reload,valid,openRoute};
  const tick = ()=>controller?.checkQuotes();
  setInterval(tick,1000);
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pageshow',tick);
  if (!reload(window.FOOTBALL,window.PITCH_RESEARCH)) {
    $('loading').textContent = '請從 PaceLab 解鎖後選擇足球。';
  }

  function mount(data, research, saved, isExtra, divided, target, nextKickoff) {
    const combined=target==='all',isOther=target==='other';
    const first=byGroup[target]||'F1';
    const allVersions = new Map([[first,isOther?trial:isExtra?{id:first,title:'擴充聯賽'}:
      {...data,id:'F1',title:'基準研究',policy:research?.policy||data.policy,next:research?.next||data.next}]]);
    if (combined && data.matches.some(other)) allVersions.set('F19',trial);
    if (combined && data.matches.some(extended)) allVersions.set('F7',{id:'F7',title:'擴充聯賽'});
    for (const v of research?.versions || []) if (v.id) allVersions.set(v.id,{...allVersions.get(v.id),...v});
    for (const m of data.matches) for (const id of Object.keys(m.versions||{}))
      if ((combined||versionGroup(id)===target) && !allVersions.has(id)) allVersions.set(id,{id});
    for(const [id,title] of Object.entries(crossNames))if(allVersions.has(id))
      allVersions.set(id,{...allVersions.get(id),title:title+' · 觀察'});
    let liveId = combined?'F1':saved?.controls['live-version'] || first;
    if(crossVersion(liveId)&&!isOther)liveId=first;
    const watching=crossVersion(liveId);
    const testId = saved?.controls['test-version'] || (combined&&data.matches.length?editionOf(data.matches[0]):null) ||
      [...allVersions.values()].filter(v=>v.metrics?.length&&!crossVersion(v.id)).at(-1)?.id || first;
    for (const id of [liveId,testId]) if (!allVersions.has(id)) allVersions.set(id,{id,title:'暫缺'});
    for (const [id,title] of Object.entries(postTitles)) if (allVersions.has(id) && !allVersions.get(id).title)
      allVersions.set(id,{...allVersions.get(id),title});
    const nextWindow = saved?.controls['test-window']==='next';
    const postReview=nextWindow&&exploratory(testId);
    const studyBlock = version => nextWindow ? version.next || {} : version;
    const test = studyBlock(allVersions.get(testId));
    let fixtureVersion = allVersions.get(liveId);
    function ready(m,id) {
      if (isImpact(id) && m.versions?.[id]?.impact?.availability?.core===false) return false;
      if (id==='F14' && (!['E0','英超'].includes(m.league) || m.versions?.F14?.exposure?.availability?.core===false)) return false;
      if (!live(m)) return true;
      if (id==='F6') {
        const news=m.versions?.F6?.news;
        return ['E0','英超'].includes(m.league) && news?.source==='FPL' &&
          Number.isFinite(news.age_hours) && news.age_hours>0 && news.age_hours<=120 &&
          ['confirmed','partial'].includes(window.PitchSquadState(m));
      }
      if (!id.endsWith('-XI')) return true;
      if (window.PitchSquadState(m)!=='confirmed') return false;
      if (id==='F22-XI') {
        const status=m.versions?.[id]?.rotation;
        return status?.xi===true&&[status.home_matched,status.away_matched].every(n=>Number.isInteger(n)&&n>=9&&n<=11);
      }
      if (id==='F11-XI') return m.versions?.[id]?.impact?.availability?.xi!==false;
      const coverage=m.player_coverage;
      return id!=='F4-XI' || !coverage || (coverage.confirmed===true && !coverage.identity_conflict &&
        ['home','away'].every(s=>coverage[s]?.matched>=9 && coverage[s].matched<=11));
    }
    // F9's overseas prices and sport forecast expire independently. F10
    // inherits the inputs of each corresponding F8 line, including for splits.
    function blockedLine(m,id,line) {
      if (!live(m)) return false;
      if (id==='F9' && line==='odds') return window.PitchPeerState(m)!=='ok';
      if (id==='F18' && line==='odds' && window.PitchPeerState(m)!=='ok') return true;
      const v=m.versions?.[id];
      const extra=v?.impact?.[line]?.news ?? (v?.impact?.availability?.reported===true &&
        impactWeight(allVersions.get(id),line,'reported')!==0);
      const news=v?.dependency?.[line]?.news===true || extra ||
        (v?.exposure?.[line]?.news??v?.exposure?.availability?.news)===true ||
        (id==='F15' && m.versions?.F10?.dependency?.[line]?.news===true) ||
        (['F9','F10','F11','F11-XI','F13','F14','F15'].includes(id) && m.versions?.F8?.dependency?.[line]?.news===true);
      return news && !['confirmed','partial'].includes(window.PitchSquadState(m));
    }
    const inputState=m=>Number(blockedLine(m,liveId,'odds'))*2+Number(blockedLine(m,liveId,'sport'));
    const staleMinutes=m=>liveId==='F14' && live(m) && m.versions?.F14?.exposure?.availability?.news===true &&
      !['partial','confirmed'].includes(window.PitchSquadState(m));
    const minutesValidity=data.matches.map(staleMinutes);
    const disabled=data.matches.map(inputState);
    const eligibility=data.matches.map(m=>ready(m,liveId));
    const metrics = test.metrics || [], markets = {...data.markets,...test.markets,...fixtureVersion.markets};
    const matches = data.matches.map((m,i)=>{
      const edition=combined?editionOf(m):liveId;
      if (edition==='F1') return m;
      let v = eligibility[i]?(crossVersion(edition)?crossForecast(m,edition):m.versions?.[edition]):null;
      if (!v && edition==='F22-XI') m={...m,versions:{...m.versions,[edition]:null}};
      if (v && disabled[i]) {
        const keep=block=>block && Object.fromEntries(Object.entries(block)
          .filter(([key])=>!(disabled[i]&({odds:2,sport:1}[key]||0))));
        v={...v,predictions:keep(v.predictions||{odds:v.odds,sport:v.sport}),dependency:keep(v.dependency),directions:keep(v.directions),rotation:keep(v.rotation),
          model_sd:keep(v.model_sd),calibration_sd:keep(v.calibration_sd),asian:keep(v.asian),
          splits:Object.fromEntries(Object.entries(v.splits||{}).map(([key,split])=>[key,keep(split)]))};
        m={...m,versions:{...m.versions,[liveId]:v}};
      }
      // Only dimensions of observed prices may be shared. Never borrow grades,
      // rates or a prediction from another version, even on incomplete inputs.
      const clone = (base,p) => {
        if (!base) return;
        if (!exactSplit(m,base,p)) p=null;
        return {prices:base.prices,line:base.line,odds:p?.odds,sport:p?.sport};
      };
      const splits = Object.fromEntries(Object.entries(m.splits||{}).map(([k,a])=>[k,clone(a,v?.splits?.[k])]));
      return {...m,predictions:v?.predictions||{odds:v?.odds,sport:v?.sport},asian:clone(m.asian,v?.asian),splits};
    });
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const finite = Number.isFinite;
    const number = (n,d=2) => finite(n) ? n.toFixed(d) : '—';
    const pct = (x,d=1) => finite(x) ? number(x * 100,d)+'%' : '—';
    const signed = (x,d=1) => finite(x) ? (x>0 ? '+' : x<0 ? '−' : '') + pct(Math.abs(x),d) : '—';
    const evText = x => `<span class="${x>0?'pos':x<0?'neg':''}">${signed(x)}</span>`;
    const count = n => finite(n) ? n.toLocaleString('en-US') : '—';
    const roi = r => r?.bets===0 ? null : r?.roi;
    const splitNames = {HDC:'讓球',FHH:'半場讓球',CHD:'角球讓球',FHC:'半場角球讓球',HIL:'入球大細',
      FHL:'半場入球大細',HLH:'主隊入球大細',HLA:'客隊入球大細',FLH:'半場主隊入球大細',FLA:'半場客隊入球大細',
      CHL:'角球大細',CHH:'主隊角球大細',CHA:'客隊角球大細',FCH:'半場角球大細',CFH:'半場主隊角球大細',CFA:'半場客隊角球大細'};
    function marketName(k) {
      const [kind, line] = k.split(':');
      return markets[k] || (splitNames[kind] ? [splitNames[kind],line].filter(Boolean).join(' ') : k);
    }
    const modelName = k => test.models?.[k] || lineLabels[k] || k;
    const activeName = k => fixtureVersion.models?.[k] || lineLabels[k] || k;
    const lineLabels = {odds:'有賠率',sport:'無賠率'};
    const lines = Object.keys(lineLabels);
    const option = (k,label) => `<option value="${esc(k)}">${esc(label)}</option>`;
    const values = (keys,label) => keys.map(k => option(k,label(k))).join('');
    const unique = list => [...new Set(list)];
    const tournaments=new Map(matches.filter(m=>m.tournament_ch).map(m=>[m.league,m.tournament_ch]));
    const leagueName = k => tournaments.get(k)||allVersions.get('F7')?.competitions?.[k] || ({E0:'英超',SP1:'西甲',I1:'意甲',F1:'法甲',D1:'德甲',E1:'英冠',E2:'英甲',
      E3:'英乙',SC0:'蘇超',SP2:'西乙',F2:'法乙',P1:'葡超',D2:'德乙',I2:'意乙',N1:'荷甲',B1:'比甲',T1:'土超',G1:'希超'})[k] || k;
    const rivals = {H:'主', D:'和', A:'客'};
    function label(m,k) {
      if (m === 'HFT' && /^[HDA]{2}$/.test(k)) return rivals[k[0]]+'／'+rivals[k[1]];
      if (m === 'OOE') return ({O:'單',E:'雙'})[k] || k;
      if (m === 'FTS') return ({H:'主隊',A:'客隊',N:'無入球'})[k] || k;
      if (m === 'TTG' && /^\d+\+?$/.test(k)) return k === '7+' ? '7 球或以上' : k+' 球';
      return ({H:'主勝',A:'客勝',D:'和局',Y:'是',N:'否',O:'大',U:'細',HO0:'主其他 · 客無入球',
        HO1:'主其他 · 客有入球',AO0:'客其他 · 主無入球',AO1:'客其他 · 主有入球',DO:'其他和局'})[k] || k;
    }
    const table = (columns,rows,cls='') => `<div class="tablewrap ${cls}" tabindex="0"><table><thead><tr>${columns.map(c=>`<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    const cell = text => `<td>${text}</td>`;
    const row = (header, rest, cls='') => `<tr class="${cls}"><th scope="row">${header}</th>${rest.map(cell).join('')}</tr>`;
    const dash = msg => `<p class="blank">${esc(msg)}</p>`;
    const restore = id => {
      const el = $(id), value = saved?.controls?.[id];
      if (value!=null && [...el.options].some(o=>o.value===value)) el.value=value;
    };
    $('test-version').innerHTML = values([...allVersions.keys()].filter(id=>!cornerVersion(id)&&!crossVersion(id)),id=>[id,nextWindow&&exploratory(id)?'解封後探索':'',allVersions.get(id).title,
      !studyBlock(allVersions.get(id)).metrics?.length ? '未有成績' : ''].filter(Boolean).join(' · '));
    $('test-version').value = testId;
    $('live-version').innerHTML=values([...allVersions.keys()],k=>k);
    $('live-version').value=liveId;
    $('sample-control').hidden=!nextWindow && ![...allVersions.values()].some(v=>v.next);
    $('test-window').querySelector('option[value="next"]').textContent=exploratory(testId)?'解封後探索':'季中外推';
    $('test-window').value=nextWindow?'next':'base';
    $('test-window').onchange = $('test-version').onchange = ()=>reload();
    $('live-version').onchange=()=>combined?reload(source,study,groupOf(matches[active]),
      {id:matches[active].id,market,version:$('live-version').value}):reload();
    $('idea-version').textContent = combined?'按場次採用 F1 或 F7 · F19 只供參考':liveId;
    function mixture(v) {
      if (!v?.weights) return '';
      const entries=lines.map(line=>{
        const w=v.weights[line];
        return lineLabels[line]+' '+(finite(w)&&w>=0&&w<=1?pct(w,0):'暫缺');
      });
      return 'F8 權重　'+entries.join('　·　');
    }
    const blend=testId==='F10'?mixture(test):'';
    const basis=blend?blend+'。權重由驗證季選定，應用於半全場及三組大細合計 72 格。0% 只取 F5，100% 只取 F8。格內細分仍沿用 F5。':'';
    const shared=testId==='F15'?'主客和與 F10 相同，兩者屬同一份預測，不可重複計算。':'';
    function shrinkage(v,id) {
      if (!isImpact(id)) return [];
      const areas={core:'球員歷史',reported:'傷停',...(id.endsWith('-XI')?{xi:'正選'}:{})};
      const detail=lines.map(line=>{
        const entries=Object.entries(areas).map(([key,label])=>{
          const w=impactWeight(v,line,key);
          return finite(w)?label+' '+pct(w,0)+(w===0?'（不修正）':''):'';
        }).filter(Boolean);
        return entries.length?lineLabels[line]+'線修正權重　'+entries.join('　·　'):'';
      });
      if (finite(v.reported)) detail.push('本版測試中有 '+count(v.reported)+' 場配對英超傷停記錄。');
      return detail;
    }
    const xg=testId==='F17'&&test.metrics?.length&&!test.description?.includes('Understat')?
      '歷史預期入球（xG）由 Understat 提供，經 xGTables 配對。只作訓練時的輔助目標。推算時不讀取該場賽後 xG。':'';
    $('version-info').innerHTML = [test.description,test.note,basis,shared,xg,...shrinkage(test,testId)].filter(v=>v&&(testId!=='F1'||nextWindow)).map(v=>`<p>${esc(v)}</p>`).join('');
    if (postReview) $('version-info').insertAdjacentHTML('afterbegin','<p class="review-flag">2026/27 · 解封後探索　設計 '+esc(testId)+' 前已檢視這段賽果，無法當作獨立盲測。</p>');
    const date = new Date(data.generated);
    $('generated').textContent = isNaN(date) ? '' : '足球快照　'+date.toLocaleString('sv-SE',{timeZone:'Asia/Hong_Kong',dateStyle:'short',timeStyle:'short'})+' HKT';
    const preGames=matches.filter(live).length;
    const observed=unique(matches.filter(live).map(m=>leagueName(m.league)));
    const supported=Object.values(fixtureVersion.competitions||{});
    $('competition-note').hidden=!isExtra&&!combined;
    $('competition-note').textContent=combined?'五大聯賽 F1 · 擴充聯賽 F7 · 其他賽事 F19。按最近開賽排列，選組別可切換模型與回測。':
      watching?crossNotice:isOther?trial.description:isExtra ? (observed.length?'本次馬會快照涵蓋 '+observed.join('、')+'。':'本次尚未有可配對的馬會快照。')+
      (supported.length?'海外研究涵蓋 '+count(supported.length)+' 個聯賽。':'')+'只有能核對聯賽及球隊的馬會賽事才提供賽前預測。':'';
    $('description').textContent = combined?'馬會未開賽 '+count(preGames)+' 場 · 全部受注賽事 · 香港時間':
      watching?liveId+' 其他賽事 · '+count(preGames)+' 場 · '+crossNames[liveId]+'觀察':
      isOther?'F19 其他賽事 · '+count(preGames)+' 場 · 市場基準／球隊往績試驗，未驗證':
      divided ? (isExtra?'F7 擴充聯賽':'五大聯賽')+' · 馬會賽前快照 '+count(preGames)+' 場 · 歷史示例 '+count(matches.length-preGames)+' 場' :
      data.description?.replace(/\s*·\s*/g,' · ') || '有賠率與無賠率模型的逐場預測及樣本外回測';
    const origin=fixtureVersion.source==='extended'?'擴充聯賽歷史重建採用 Football-Data 的 Bet365 非收市價。':fixtureVersion.source;
    $('notes').innerHTML = (watching?[crossNotice]:isOther?[trial.description]:isExtra?[origin,supported.length?'海外研究聯賽包括 '+supported.join('、')+'。':'',
      '擴充聯賽採用 F7 的獨立樣本和預測。只列該場所支援的盤口。半場角球或犯規等記錄不足時保留缺值。']:[data.source,data.note])
      .filter(Boolean).map(s=>`<p>${esc(s)}</p>`).join('');
    $('period').textContent = [['訓練',test.train],['驗證',test.validation],['測試',test.test]].filter(([,v])=>v).map(([k,v])=>k+' '+v).join('　·　');
    $('loading').hidden = true;
    $('study').hidden = false;

    let active = Math.max(0,matches.findIndex(m=>m.id===saved?.match)), market = saved?.market||'HAD', showResult = false, showAll = false, pricesView = saved?.pricesView||false, phase = saved?.phase||'all';
    let ticketView=saved?.ticketView??true, boardMode=saved?.boardMode||'match', boardPage=saved?.boardPage||0;
    const searchKey = s => s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f\s]/g,'');
    const teamName = (m,side) => m[side+'_ch'] || m[side];
    let limited=limitedMarkets(liveId);
    const supportedMarket=k=>watching?crossMarket(liveId,k):liveId==='F34'?halfCorner(k):cornerVersion(liveId)?cornerMarket(k):scoreOnly(liveId,k)?mainScoreMarkets.has(k.split(':')[0]):!limited||limited.includes(k);
    const hkTime = stamp => new Date(stamp).toLocaleString('sv-SE',{timeZone:'Asia/Hong_Kong',dateStyle:'short',timeStyle:'short'});
    const searchIndex = matches.map(m => searchKey([m.home,m.away,m.home_ch,m.away_ch,m.front_id,m.league,leagueName(m.league),m.date,
      m.tournament_ch,finite(Date.parse(m.kickoff))?hkTime(m.kickoff):'',editionOf(m)].join(' ')));
    const hasQuote=m=>m.quoted??!!(Object.keys(m.prices||{}).length||m.asian?.prices||Object.keys(m.splits||{}).length);
    const crossTrial=m=>other(m)&&!!m.source?.includes('跨賽事');
    const stale = m => {
      if (!live(m)) return false;
      const [capture,deadline,kickoff] = [m.captured_at,m.expires_at,m.kickoff].map(x=>Date.parse(x));
      const now = Date.now();
      return !(capture<=now && now<deadline && now<kickoff);
    };
    const panels = window.PitchPanels({$,data,research,esc,pct,count,signed,finite,number,evText,option,values,unique,table,row,dash,
      lines,lineLabels,leagueName,marketName,teamName,hkTime,restore});
    const gaps = window.PitchPriceAudit({$,data,isExtra,esc,pct,count,signed,finite,number,option,table,row,dash,
      teamName,hkTime,stale,blockedLine,saved});
    const diagnostics=data.forward?.risk;
    const risk=window.PitchForwardRisk?.($('forward-risk'),diagnostics&&{...diagnostics,
      groups:(diagnostics.groups||[]).filter(r=>combined||versionGroup(r.version)===target)},saved?.risk);
    const exposure=data.forward?.exposure;
    const cohorts=exposure?.groups?.filter(r=>versionGroup(r.version)===target);
    window.PitchExposure?.mount($('forward-exposure'),combined?exposure:
      cohorts?.length?{...exposure,groups:cohorts}:undefined);
    let blocked = false, freshness = '';
    function checkQuotes() {
      if (Date.now()>=nextKickoff) { reload(); return; }
      gaps.refresh();
      if (boardMode==='same') same.check();
      if (boardMode==='scorers') scorers.check();
      if (data.matches.some((m,i)=>eligibility[i]!==ready(m,liveId) || disabled[i]!==inputState(m) ||
          minutesValidity[i]!==staleMinutes(m))) {
        reload();
        return;
      }
      if (!$('detail').hidden && matches[active] && blocked!==stale(matches[active])) renderMatch();
      if (!$('detail').hidden && matches[active]) panels.checkLineup(matches[active]);
      const current = matches.map(m=>live(m)&&!stale(m)?'1':'0').join('');
      if (freshness !== current) {
        freshness = current;
        for (const span of $('fixtures').querySelectorAll('[data-state-for]')) {
          const m = matches[+span.dataset.stateFor];
          span.textContent = matchStatus(m);
        }
        renderShortlist();
        if (boardMode==='all'||boardMode==='best') drawBoard();
      }
    }
    $('league').innerHTML = option('','全部聯賽') + values(unique(matches.map(m=>m.league)).sort((a,b)=>leagueName(a).localeCompare(leagueName(b),'zh-HK')),leagueName);
    restore('league');
    const availability=$('availability');
    availability.value='';
    restore('availability');
    $('phase').hidden=combined||isOther;
    if (combined||isOther) phase='all';
    const cornerFilter=!combined&&cornerVersion(liveId);
    const grades = p => ['win','half_win','push','half_loss','loss'].map(f=>p?.[f]);
    const validGrades = p => grades(p).every(x=>finite(x)&&x>=0&&x<=1) && Math.abs(grades(p).reduce((x,y)=>x+y)-1)<0.001;
    const filterLabel=cornerFilter?(liveId==='F34'?'半場角球預測':'角球預測'):'主客和預測';
    $('current-model').textContent=(combined?'':liveId+' · ')+filterLabel;
    availability.setAttribute('aria-label','按'+filterLabel+'篩選賽事');
    const hasLine=(m,line)=>cornerFilter?
      Object.keys(m.predictions?.[line]||{}).some(k=>supportedMarket(k)&&Object.keys(probability(m,line,k)).length===2)||
      Object.entries(m.splits||{}).some(([k,g])=>supportedMarket(k)&&Object.keys(g[line]||{}).length===2&&
        Object.values(g[line]).every(validGrades)):
      ['H','D','A'].every(k=>finite(m.predictions?.[line]?.HAD?.[k])) && Object.keys(probability(m,line,'HAD')).length===3;
    const presence=matches.map(m=>{
      const odds=hasLine(m,'odds'), sport=hasLine(m,'sport');
      return {odds,sport,both:odds&&sport};
    });
    $('empty').querySelector('h2').textContent=matches.length?'找不到賽事':'這組聯賽尚未有逐場資料';
    $('empty').querySelector('p').textContent=matches.length?'請更改聯賽、'+filterLabel+'篩選，或清除搜尋條件。':'如有已發布的研究成績，可直接查看下方回測。';
    $('reset').hidden=!matches.length;

    const priceState=m=>!hasQuote(m)?'未有報價':stale(m)?'過期':'有報價';
    const matchStatus = m=> leagueName(m.league)+(live(m) ? ' · '+priceState(m) : '');
    function renderList() {
      const query = searchKey($('search').value);
      const league = $('league').value;
      for (const b of $('phase').children) b.setAttribute('aria-pressed',String(b.dataset.phase===phase));
      const subset = matches.map((_,i)=>i).filter(i=>(!league || league===matches[i].league) &&
        (phase==='all' || live(matches[i])===(phase==='live')) && searchIndex[i].includes(query));
      for (const opt of availability.options) {
        const key=opt.value;
        if (!key) continue;
        const label=key==='both'?'兩線齊備':lineLabels[key]+'線';
        opt.textContent=label+' · '+count(subset.filter(i=>presence[i][key]).length);
      }
      const ids=availability.value?subset.filter(i=>presence[i][availability.value]):subset;
      $('count').textContent = count(ids.length)+' 場';
      $('fixtures').innerHTML = ids.map(i => {
        const m = matches[i];
        const time=live(m)&&finite(Date.parse(m.kickoff))?hkTime(m.kickoff).slice(5):m.date;
        return `<button data-match="${i}" aria-pressed="false"><small><span data-state-for="${i}">${esc(matchStatus(m))}</span><time>${esc(time)}</time></small>
          ${live(m)&&m.front_id?'<span class="fixture-id">'+esc(m.front_id)+' · '+esc(combined?editionOf(m):liveId)+'</span>':''}
          <span>${esc(teamName(m,'home'))} <i>對</i> ${esc(teamName(m,'away'))}</span></button>`;
      }).join('');
      $('detail').hidden = !ids.length;
      $('empty').hidden = !!ids.length;
      if (!ids.length) { panels.renderJoint(null); panels.renderDistribution(null,liveId); panels.renderDirections(null,liveId); return; }
      selectMatch(ids.includes(active) ? active : ids[0]);
    }
    $('availability').onchange = $('league').onchange = $('search').oninput = renderList;
    $('phase').onclick = e => {
      if (e.target.dataset.phase) { phase=e.target.dataset.phase; renderList(); }
    };
    $('reset').onclick = () => { phase = 'all'; availability.value=$('league').value = $('search').value = ''; renderList(); };
    $('fixtures').onclick = e => {
      const button = e.target.closest('[data-match]');
      if (button) selectMatch(+button.dataset.match);
    };
    function selectMatch(i) {
      active = i;
      const m = matches[i];
      if (combined) {
        liveId=editionOf(m);
        fixtureVersion=allVersions.get(liveId);
        limited=limitedMarkets(liveId);
      }
      showResult = showAll = false;
      const list = $('fixtures');
      list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      const item = list.querySelector(`[data-match="${i}"]`);
      item.setAttribute('aria-pressed','true');
      if (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop - 5;
      if (item.offsetLeft < list.scrollLeft || item.offsetLeft + item.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = item.offsetLeft - 5;
      const when = live(m) && finite(Date.parse(m.kickoff)) ? hkTime(m.kickoff)+' HKT' : m.date;
      $('match-date').textContent = [m.front_id,leagueName(m.league),when,m.status].filter(Boolean).join('　·　');
      $('teams').innerHTML = `<span><small>主隊</small>${esc(teamName(m,'home'))}</span><b>VS</b><span><small>客隊</small>${esc(teamName(m,'away'))}</span>`;
      panels.renderLineup(m);
      panels.renderJoint(m);
      panels.renderDirections(m,liveId);
      panels.renderDistribution(m,liveId);
      const published=lines.flatMap(line=>Object.keys(m.predictions?.[line]||{}));
      const keys = limited || unique([...Object.keys(markets),...published,...Object.keys(m.prices||{}),...(m.asian ? ['HDC'] : []),...Object.keys(m.splits||{}),'HAD'])
        .filter(k=>supportedMarket(k)&&(k==='HDC'?m.asian:!(isExtra||combined||cornerVersion(liveId)) || k==='HAD' || published.includes(k) || m.splits?.[k] || m.prices?.[k]));
      if (cornerVersion(liveId)) {
        const supported=k=>published.includes(k)||lines.some(line=>!!m.splits?.[k]?.[line]);
        keys.sort((a,b)=>Number(supported(b))-Number(supported(a)));
        if (!keys.length) keys.push(liveId==='F34'?'FCH:4.5':'CHL:10.5');
      }
      $('market').innerHTML = values(keys,k=>k==='HDC' ? '讓球 · 主 '+handicap(m.asian.line) : marketName(k));
      $('all-lines').hidden=!pending(m);
      $('see-same').hidden=!pending(m)||!m.same_game?.offers?.length;
      $('see-scorers').hidden=!pending(m)||!m.ags?.offers?.length;
      $('add-multi').hidden=!pending(m)||!hasQuote(m)||stale(m)||liveId!==editionOf(m);
      $('add-multi').textContent='到多場選盤';
      const quick = cornerVersion(liveId)?keys.slice(0,5):limited || (liveId==='F20'?['HAD','HDC','HIL:2.5','CRS','CHL:10.5','FOUL:24.5']:
        liveId==='F17'||rotationModel(liveId)?['HAD','HDC','HIL:2.5','CRS','TTG','OOE','BTTS']:
        ['HAD','HDC','HIL:2.5','CRS','HFT','CHL:10.5','FOUL:22.5']).filter(k=>keys.includes(k));
      $('shortcuts').innerHTML = quick.map(k=>`<button data-market="${esc(k)}">${esc(({HDC:'讓球','HIL:2.5':'入球大細','CHL:10.5':'角球','FOUL:22.5':'犯規','FOUL:24.5':'犯規'})[k]||marketName(k))}</button>`).join('');
      selectMarket(keys.includes(market) ? market : keys[0]);
    }
    function selectMarket(k) {
      market = k;
      showAll = false;
      $('market').value = k;
      for (const b of $('shortcuts').children) b.setAttribute('aria-pressed',String(b.dataset.market===k));
      renderMatch();
      if (testMarkets.includes(k)) {
        $('test-market').value = k;
        renderResearch();
      }
    }
    $('shortcuts').onclick = e => { if (e.target.dataset.market) selectMarket(e.target.dataset.market); };
    $('market').onchange = e => selectMarket(e.target.value);
    $('breakdown').onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.legLink)return useLink(b,detailLinks);
      if (b.id === 'result') showResult = !showResult;
      else if (b.id === 'all') showAll = !showAll;
      else if (b.dataset.view) {
        ticketView=b.dataset.view==='ticket';
        pricesView=b.dataset.view==='prices';
      }
      else return;
      renderMatch();
      $(b.id)?.focus({preventScroll:true});
    };

    function top(keys,fn) {
      let value = -Infinity, key;
      for (const k of keys) {
        const x = fn(k);
        if (finite(x) && x > value) { key = k; value = x; }
      }
      return key;
    }
    function probability(m,line,key,id=liveId) {
      if (blockedLine(m,id,line)) return {};
      const p = m.predictions?.[line]?.[key];
      if (!p || !Object.values(p).every(x=>finite(x)&&x>=0&&x<=1)) return {};
      return Math.abs(Object.values(p).reduce((a,b)=>a+b,0)-1)<0.001 ? p : {};
    }
    const splitFor = (m,k) => k==='HDC' ? m.asian : m.splits?.[k];
    const isHandicap = k => ['HDC','FHH','CHD','FHC'].includes(k.split(':')[0]);
    const handicap = x => (x>0 ? '+' : '')+number(x);
    const splitSide = (key,a,side) => isHandicap(key) ? rivals[side]+' '+handicap(side==='H'?a.line:-a.line) : label(key,side)+' '+number(a.line);

    // The table and shortlist share a price gate. Missing or stale prices must
    // never become a zero return or a suggestion on a different line.
    function analysisFor(m,key,id=liveId) {
      const split = splitFor(m,key);
      const a = split && {...split,odds:blockedLine(m,id,'odds')?undefined:split.odds,
        sport:blockedLine(m,id,'sport')?undefined:split.sport};
      const p = a || {odds:probability(m,'odds',key,id),sport:probability(m,'sport',key,id)};
      const book=(a ? a.prices : m.prices?.[key]) || {};
      const keys = a ? (isHandicap(key)?['H','A']:['O','U']) : unique([...Object.keys(p.odds),...Object.keys(p.sport),...Object.keys(book)]);
      const prices = stale(m) || m.quoted===false ? {} : book;
      const valid = k => finite(prices[k]) && prices[k]>1;
      const hasPrices = keys.length>0 && keys.every(valid);
      const ev = (line,k) => {
        if (!hasPrices || !p[line] || !ready(m,id)) return null;
        const v = p[line][k];
        if (!a) return finite(v) ? v*prices[k]-1 : null;
        if (!finite(a.line) || !keys.every(s=>validGrades(p[line][s]))) return null;
        return (v.win+v.half_win/2)*(prices[k]-1)-v.loss-v.half_loss/2;
      };
      const pick = line => {
        if (id==='F34'||crossVersion(id)) return null;
        const k = top(keys,k=>ev(line,k));
        return k != null && ev(line,k)>=0.05 ? k : null;
      };
      return {a,p,keys,prices,valid,hasPrices,ev,pick,observation:id==='F34'||crossVersion(id)?id:''};
    }
    // In the all-markets browser, identify the separate observation explicitly.
    // Never mix grades or fill a single missing F7 line from another model.
    function halfObservation(m,key,view) {
      if (!halfCorner(key)||editionOf(m)!=='F7'||!pending(m)||
          (!combined&&liveId!=='F7')||lines.some(l=>Object.keys(view.p[l]||{}).length)) return;
      const v=m.versions?.F34;
      if (!v) return;
      const a=m.splits?.[key];
      if (a&&!exactSplit(m,a,v.splits?.[key])) return;
      const sample={...m,predictions:v.predictions,splits:v.splits};
      const alt=analysisFor(sample,key,'F34');
      if (alt.keys.some(k=>lines.some(l=>finite(chance(alt,l,k))))) return alt;
    }
    function showCornerReview(m,key) {
      const panel=$('corner-review');
      if (!panel) return;
      panel.hidden=true;
      const summary=panel.firstElementChild, body=panel.lastElementChild;
      summary.textContent=body.textContent='';
      if (!cornerMarket(key)||!live(m)||other(m)||stale(m)) return;
      const parent=editionOf(m), id=parent==='F7'?'F30-EXT':'F30';
      if (![parent,id].includes(liveId)||!m.versions?.[id]) return;
      // Use the observed line and prices for both views. Never borrow grades.
      const quote=splitFor(m,key);
      const read=version=>{
        const v=version==='F1'?m:m.versions?.[version];
        const grade=v&&splitFor(v,key);
        const book=quote&&{line:quote.line,prices:quote.prices};
        if (book&&exactSplit(m,quote,grade)) {
          book.sport=grade.sport;
          book.odds=grade.odds;
        }
        return analysisFor({...m,predictions:v?.predictions||v,splits:{[key]:book}},key,version);
      };
      const base=read(parent), calibrated=read(id);
      if (!base.hasPrices||!calibrated.hasPrices) return;
      let lowered=false, count=0;
      const cards=base.keys.map(k=>{
        const rows=lines.map(line=>{
          const before=base.ev(line,k), after=calibrated.ev(line,k);
          const valid=finite(before)&&finite(after);
          if (valid) count++;
          const warn=valid&&before>=.05&&after<.05;
          lowered=lowered||warn;
          const result=view=>finite(view.ev(line,k))?
            pct(chance(view,line,k))+' · '+signed(view.ev(line,k),2):'暫缺';
          return '<div><span>'+esc(lineLabels[line])+'</span><span>'+result(base)+'</span><span'+
            (warn?' class="neg"':'')+'>'+result(calibrated)+'</span></div>';
        });
        return '<article><b>'+esc(selection(key,base,k))+' @ '+number(base.prices[k])+'</b>'+
          '<div><small>模型</small><small>'+parent+'</small><small>'+id+'</small></div>'+rows.join('')+'</article>';
      });
      if (!count) return;
      summary.textContent='角球校準比較　'+(lowered?'有候選跌穿 +5%，宜觀望':parent+' 與 '+id);
      summary.classList.toggle('neg',lowered);
      body.innerHTML=cards.join('')+'<p>同一報價下的'+(quote?'全贏率及預計 ROI，計入走盤和半注':'命中率及預計 ROI')+
        '。校準只供研究，過往缺少同期馬會盤價。</p>';
      panel.hidden=false;
    }
    // Use the same quote, split-stake and expiry checks for every display.
    const ticketNote=watching?'每注 HK$10。只按有效報價顯示預計淨 ROI，分注計入贏半、走盤及輸半。'+crossNotice:
      '按一注 HK$10 試算預期淨損益。公平價為打和所需賠率，分注盤列全贏率，預計淨 ROI 計入贏半、走盤及輸半。+5% 是試算門檻，未確認可否單注，並無盈利保證。';
    const selection=(key,view,k)=>view.a?splitSide(key,view.a,k):label(key,k);
    function chance(view,line,k) {
      const p=view.p[line]?.[k];
      if (!view.a) return finite(p)?p:null;
      return validGrades(p)?p.win:null;
    }
    function fairPrice(view,line,k) {
      const p=view.p[line]?.[k];
      if (!view.a) return p>0?1/p:null;
      if (!validGrades(p) || p.win+p.half_win===0) return null;
      return 1+(p.loss+p.half_loss/2)/(p.win+p.half_win/2);
    }
    function reason(m,view,line,k) {
      if (!finite(chance(view,line,k))) return watching&&crossGap(m,liveId,line)||'暫缺模型';
      if (stale(m)) return '報價過期';
      if (!view.valid(k)) return '未有報價';
      if (!view.hasPrices) return '報價未齊';
      if (view.observation) return view.observation+' 觀察';
      if (other(m)) return line==='odds'?'市場參考':'低信心試算';
      const edge=view.ev(line,k);
      if (!finite(edge)) return '資料不足';
      if (edge<.05) return '未達 +5%';
      return view.pick(line)===k?'試算候選':'非本盤首選';
    }
    function guidance(m,key,view,line) {
      const k=top(view.keys,s=>chance(view,line,s));
      const title=watching?lineLabels[line]+(view.a?' · 全贏率':' · 機率'):
        other(m)?(line==='odds'?'有賠率 · 市場去水':'無賠率 · 低信心試算'):lineLabels[line]+(view.a?' · 全贏率':' · 機率首選');
      const head='<article class="'+line+'"><p>'+title+'</p>';
      if (k==null) return head+'<div><b>暫缺</b></div><small>'+
        (watching?crossGap(m,liveId,line)||'未有此線預測':other(m)&&line==='sport'&&key==='HAD'?'暫缺足夠賽前往績':'未有此線預測，暫不建議')+'</small></article>';
      const best=view.pick(line), q=view.valid(k)?number(view.prices[k]):stale(m)?'過期':'暫缺';
      const action=watching?(stale(m)?'報價過期，停算回報':!view.hasPrices?'未有完整報價，停算回報':'只供觀察'):
        stale(m)?'報價過期，暫不建議':!view.hasPrices?'未有完整報價，暫不建議':
        other(m)?(line==='odds'?'市場參考，沒有獨立投注優勢':'低信心，僅試算，不列候選'):
        view.observation?'觀望　F34 尚在驗證，不列首選':
        best!=null?'試算候選　'+esc(selection(key,view,best))+' @ '+number(view.prices[best])+' · '+evText(view.ev(line,best)):
        '觀望　'+(finite(view.ev(line,k))?'預計淨 ROI 未達 +5%':'資料不足');
      return head+'<div><b>'+esc(selection(key,view,k))+'</b><strong>'+pct(chance(view,line,k))+'</strong></div>'+
        '<small>馬會 '+q+' · 公平 '+number(fairPrice(view,line,k))+' · 淨 ROI '+signed(view.ev(line,k))+'</small>'+
        '<small class="guidance">'+(watching?'':'建議　')+action+'</small></article>';
    }
    let slipId=0,changedSlip=false;
    const detailLinks=new Map(),boardLinks=new Map();
    function addButton(m,key,view,side,across=false) {
      const v=combined?editionOf(m):liveId;
      if (!builder?.offer||!view.hasPrices||view.observation||v!==editionOf(m)||!pending(m)||
          stale(m)||!lines.some(t=>finite(view.ev(t,side)))||
          lines.some(t=>view.p[t]?.[side]!=null&&blockedLine(m,v,t)))return '';
      const quote=builder.offer({match:data.matches[matches.indexOf(m)],id:m.id,key,side,version:v,
        prices:view.prices,price:view.prices[side],line:view.a?.line,
        sport:view.p.sport?.[side],odds:view.p.odds?.[side]});
      if(!quote)return '';
      const i=String(++slipId);
      (across?boardLinks:detailLinks).set(i,quote);
      const label={add:'＋ 加入多場',replace:'替換此場',review:'檢查原票',same:'✓ 已加入'}[quote.action];
      const title=[label,m.front_id,v,quote.label].join(' · ');
      return '<button class="leg-link" type="button" data-leg-link="'+i+'" aria-label="'+esc(title)+'">'+label+'</button>';
    }
    function useLink(b,links) {
      const i=b.dataset.legLink, quote=links.get(i);
      if(!quote||!b.isConnected)return;
      const holder=b.closest('th');
      const origin=holder.querySelector('.leg-link');
      const msg=holder.querySelector('.leg-reply');
      if (b.dataset.reply==='cancel'){
        msg.remove();origin.focus({preventScroll:true});return;
      }
      const confirm=b.dataset.reply==='confirm';
      if (quote.action==='replace'&&!confirm) {
        if(msg){msg.remove();return;}
        const reply=type=>' type="button" data-leg-link="'+i+'" data-reply="'+type+'"';
        holder.insertAdjacentHTML('beforeend','<div class="leg-reply" role="group" aria-label="更換同場選項">'+
          '<b>同場只可選一項</b><p>原選 '+esc(quote.before)+'</p><p>改為 '+esc(quote.label)+'</p>'+
          '<button'+reply('cancel')+'>保留原選</button><button'+reply('confirm')+'>確認替換</button></div>');
        holder.querySelector('[data-reply="cancel"]').focus({preventScroll:true});
        return;
      }
      if (!quote.apply(confirm)) {
        msg?.remove();
        holder.insertAdjacentHTML('beforeend','<div class="leg-reply" role="status">未能加入。請核對最新報價及原票，最多選八場。</div>');
        return;
      }
      switchBoard('multi');
      const slip=$('builder').querySelector('.pb-slip');
      (slip||$('offers')).scrollIntoView({block:'start'});
    }
    function offerTable(items,across=false) {
      const pair=fn=>lines.map(line=>'<span class="ticket-value">'+fn(line)+'</span>').join('');
      const rows=items.map(({m,key,view,k},index)=>{
        const price=view.valid(k)?number(view.prices[k]):stale(m)?'過期':'未報價';
        const quote='<b>'+esc(selection(key,view,k))+'</b> <span>馬會 '+price+'</span>';
        const sides=pair(l=>'<b class="'+l+'">'+lineLabels[l]+'</b>');
        const name=teamName(m,'home')+' 對 '+teamName(m,'away');
        const game=across?'<button class="text" data-ticket="'+index+'">'+esc(name)+' ↗</button><small>'+
          esc([m.front_id,hkTime(m.kickoff).slice(5),view.observation?view.observation+' 觀察':combined?editionOf(m):liveId,
            liveId==='F22'&&m.versions?.F22?.rotation?.source==='missing'?'僅球隊基準':'',marketName(key)].filter(Boolean).join(' · '))+'</small>':'';
        const point=l=>view.ev(l,k);
        const profit=l=>finite(point(l))?(point(l)>0?'+':point(l)<0?'−':'')+'$'+number(Math.abs(point(l)*10)):'—';
        const add=addButton(m,key,view,k,across);
        const state=l=>watching&&across&&finite(chance(view,l,k))?reason(m,view,l,k)+' · '+transferRisks(m,liveId,l,key):reason(m,view,l,k);
        return row(game+'<div class="leg-option"><div>'+quote+'</div>'+add+'</div>',[sides,pair(l=>pct(chance(view,l,k))),pair(l=>number(fairPrice(view,l,k))),
          pair(l=>other(m)?signed(point(l)):evText(point(l))),pair(profit),pair(l=>esc(state(l)))]);
      });
      const cols=[across?'賽事及選項':'投注選項','模型','機率','公平價','預計淨 ROI','每注損益',watching?'狀態':'建議'];
      return table(cols,rows,'ticket-grid');
    }
    function historicalReturns(key) {
      if(watching)return '';
      const found = lines.map(line=>fixtureVersion.metrics?.find(r=>r.market===key && r.model===line));
      if (!found.some(r=>finite(roi(r))||r?.bets===0)) return '<p class="prior">這個盤口尚無可核對的歷史回報。</p>';
      return `<p class="prior"><span>${esc(liveId)} · 海外報價回測 · ${esc(marketName(key))} ROI</span>${found.map((r,i)=>
        `<span>${lineLabels[lines[i]]} <span class="${roi(r)<0?'neg':roi(r)>0?'pos':''}">${signed(roi(r),2)}</span>${finite(r?.bets)?'（'+count(r.bets)+' 注）':''}</span>`).join('')}</p>`;
    }
    const hadTest = lines.map(line=>allVersions.get(first).metrics?.find(r=>r.market==='HAD' && r.model===line));
    $('caution').hidden = true;
    $('caution').replaceChildren();
    if (hadTest.every(r=>finite(r?.roi))) {
      $('caution').hidden = false;
      const result = hadTest.every(r=>r.roi<0) ? '主客和兩線回測均虧損' : '主客和歷史回測';
      $('caution').innerHTML = `<strong>${first} · ${result}</strong>　海外報價 ROI　有賠率 ${signed(hadTest[0].roi,2)}　無賠率 ${signed(hadTest[1].roi,2)}<br>估算回報為正也可能虧損。海外回測不能代表足智彩回報。`;
    } else if (isOther) {
      $('caution').hidden=false;
      $('caution').textContent=watching?liveId+' · '+crossNotice:trial.title+'。賽前試算沒有已驗證的回報。';
    } else if (isExtra) {
      $('caution').hidden=false;
      $('caution').textContent='F7 擴充聯賽獨立試算，估算回報為正也可能虧損。海外回測不能代表足智彩回報。';
    }
    const probabilityBar = (p,cls) => `<span class="prob ${cls}"><i><i data-measure="width:${finite(p)?p*100:0}%"></i></i>${pct(p)}</span>`;
    function transferRisks(m,id,line,key) {
      const info=m.cross[id].lines[line];
      const trial=Array.isArray(info.exploration)&&info.exploration.some(k=>k===key||k==='HDC'&&key.startsWith('HDC:'));
      return [info.price_transfer?'海外訓練，轉用馬會報價':'獨立運動資料',info.transfer?'跨聯賽代碼':'',
        info.cold?'冷啟動':'',info.unknown_league?'訓練未涵蓋此賽事':'',info.unseen?'新球隊':'',trial?'此盤僅在探索期評估':''].filter(Boolean).join(' · ');
    }
    function evidence(m,supported) {
      let card=$('cross-evidence');
      const gaps=[];
      for (const id of Object.keys(crossNames)) {
        if(liveId!=='F19'&&liveId!==id)continue;
        const [a,b]=lines.map(line=>crossGap(m,id,line));
        if(a||b)gaps.push(id+' '+(a===b?'兩線'+a:
          lines.map((line,i)=>[a,b][i]?lineLabels[line]+[a,b][i]:'').filter(Boolean).join('、')));
      }
      if(!watching){
        if(card)card.hidden=true;
        if(gaps.length)$('version-note').append('　觀察版暫缺 · '+gaps.join('。'));
        return;
      }
      if(!card){
        card=document.createElement('div');
        card.id='cross-evidence';
        $('match-tools').after(card);
      }
      $('squad-toggle').hidden=$('squad').hidden=true;
      const valid=crossForecast(m,liveId),info=m.cross?.[liveId];
      card.hidden=!valid;
      if(!valid){
        card.replaceChildren();
        $('version-note').textContent='此場缺少可核對的 '+liveId+' 預測，請手動選擇其他版本。'+gaps.join('。');
        return;
      }
      $('version-note').textContent=crossNames[liveId]+' · '+(supported.length?'僅供觀察':'此盤未有可核實的預測');
      card.innerHTML='<strong>往績至 '+esc(info.through)+' · 資料截至 '+esc(hkTime(info.cutoff))+' HKT</strong><div>'+
        lines.map(line=>'<p><b class="'+line+'">'+lineLabels[line]+'</b>'+
          (supported.includes(line)?esc(transferRisks(m,liveId,line,market)):valid.predictions[line]?'此盤暫缺':crossGap(m,liveId,line)||'本場暫缺')+'</p>').join('')+
        '</div><small>'+crossNotice+'</small>';
    }
    function versionOptions() {
      const m = data.matches[active];
      const available = id=>{
        if (!ready(m,id)) return [];
        const v = id==='F1' ? m : crossVersion(id)?crossForecast(m,id):m.versions?.[id];
        const graded = splitFor(m,market);
        return lines.filter(line=>!blockedLine(m,id,line) &&
          (graded ? !!(v && exactSplit(m,graded,splitFor(v,market)) && splitFor(v,market)?.[line]) :
          !!(v?.predictions||v)?.[line]?.[market]));
      };
      const visible=[...allVersions.keys()].filter(id=>(!combined||versionGroup(id)===groupOf(m))&&
        (!crossVersion(id)||crossForecast(m,id)));
      $('live-version').innerHTML = visible.map(id=>{
        const ok = available(id);
        const subset=limitedMarkets(id);
        const note=id==='F34'&&!halfCorner(market)?'僅半場角球':cornerVersion(id)&&!cornerMarket(market)?'僅角球':scoreOnly(id,market)&&!mainScoreMarkets.has(market.split(':')[0])?(id==='F20'?'未涵蓋此盤':'全場入球玩法'):
          subset&&!subset.includes(market)?(subset.length===1?'僅主客和':'限六項玩法'):
          !ok.length?'暫缺':ok.length===1?'僅'+lineLabels[ok[0]]:'';
        const title=id===liveId?'':allVersions.get(id).title;
        return option(id,[id,title,note].filter(Boolean).join(' · '));
      }).join('');
      if(watching&&!visible.includes(liveId)){
        const missing=new Option('本場缺少所選版本','');
        missing.disabled=true;
        $('live-version').prepend(missing);
      }
      $('live-version').value = watching&&!visible.includes(liveId)?'':liveId;
      const supported = available(liveId);
      $('version-note').textContent = !ready(m,liveId)?(liveId==='F6'?'須有有效及已配對的英超 FPL 賽前傷停資料。':
        liveId==='F11'?'兩隊均需有可核實的球員歷史記錄。':
        liveId==='F14'?'只限兩隊都有足夠近期上陣記錄的英超賽事。':'須有仍有效的確認正選，兩隊各配對至少 9 人。'):
        !supported.length?'這個版本未有本場此玩法的預測，可切換版本查看。':
        liveId.endsWith('-XI')&&!live(m)?'歷史正選於賽後還原，沒有公布時間，只供研究。':
        liveId==='F6'&&!live(m)?'英超 FPL 歷史快照回放，與足智彩賽前封存分開。':fixtureVersion.title || liveId;
      if (cornerVersion(liveId)) $('version-note').textContent=supported.length?
        fixtureVersion.title+' · 同價試算，過往只驗證角球機率。過關仍按原版本選注。':
        '此盤缺少可校準的角球預測。可切換版本或查看其他盤口。';
      if (liveId==='F34') $('version-note').textContent=supported.length?
        'F34 觀察 · 兩線各按自身全場角球分布推算。校準期均選用訓練期半場佔比 45.93%，改善尚未確定，暫不列首選或過關。':
        'F34 只在有核實賽果樣本及同線 F7 分布的聯賽提供半場角球試算。';
      if (liveId==='F7'&&!supported.length&&halfObservation(m,market,analysisFor(m,market))) {
        const link=document.createElement('button');
        link.id='see-half-corners';link.className='text';
        link.textContent='查看 F34 半場角球觀察 ↗';
        link.onclick=()=>reload(source,study,'extended',{id:m.id,market,version:'F34'});
        $('version-note').append('　',link);
      }
      $('cross-form').hidden=!(liveId==='F19'&&crossTrial(m));
      if (liveId==='F19') {
        const c=m.form_counts;
        const reason={divisions:'兩隊分屬不同級別，未有可比的聯賽往績。',schedule:'外部賽程與本場未能核對。',
          divisions_schedule:'兩隊分屬不同級別，外部賽程也未能核對。',coverage:'同級別賽事或共同對手的往績不足。'};
        $('version-note').textContent='市場基準／球隊往績試驗，未驗證。無賠率線低信心，僅試算。'+(c?'主隊 '+count(c.home_games)+' 場，客隊 '+count(c.away_games)+' 場。':'')+
          (!m.versions?.F19?.predictions?.sport?.HAD?(Object.hasOwn(reason,m.sport_gap)?reason[m.sport_gap]:'暫缺足夠賽前往績。'):'')+
          (['FHH:0.75','FHH:-0.75'].includes(market)?'半場讓球參考以同時段主客和與讓球兩盤估算贏半、輸半，不代表可獲利。':'');
        $('squad-toggle').hidden=$('squad').hidden=true;
      }
      panels.renderNews(m,liveId==='F6' && ready(m,liveId) && live(m));
      const peer=liveId==='F9'||liveId==='F18';
      panels.renderPeers(m,peer,live(m));
      gaps.link(m,peer);
      panels.renderImpact(matches[active],liveId,live(m),ready(m,liveId));
      panels.renderExposure(matches[active],liveId==='F14' && ready(m,liveId),live(m),minutesValidity[active]);
      panels.renderRotation(matches[active],liveId,live(m),ready(m,liveId));
      if (rotationModel(liveId) && ready(m,liveId) && supported.length) {
        const r=matches[active].versions?.[liveId]?.rotation;
        if (liveId==='F22-XI') $('version-note').textContent=live(m)?'按已核實正選重算，雙方各配對至少 9 人。':'歷史正選由賽後資料還原，無法當作當時可用的名單。';
        else if (r?.source==='missing') $('version-note').textContent='缺球員往績，只用各自同線球隊基準，未作輪換調整。';
        else $('version-note').textContent='公布正選前推算 · 按多種可能陣容的機率加總。';
      }
      if (['F11','F11-XI','F13','F14'].includes(liveId) && ready(m,liveId) && disabled[active])
        $('version-note').textContent='傷停快照已過期，暫停依賴該快照的預測。';
      if (liveId==='F9' && (disabled[active]&1))
        $('version-note').textContent='F8 所用的傷停快照已過期，暫停 F9 無賠率線試算。';
      if (liveId==='F10') {
        const weights=mixture(m.versions?.F10)||mixture(fixtureVersion);
        if (weights) $('version-note').textContent+='　'+weights;
      }
      if (liveId==='F15' && market==='HAD') $('version-note').textContent+=' · 主客和沿用 F10，勿作重複選票。';
      else if (liveId==='F15' && mainScoreMarkets.has(market.split(':')[0]))
        $('version-note').textContent+=' · 此玩法沿用 F10 的全場比分分布。';
      if (liveId==='F18' && live(m) && disabled[active]) {
        const issues=[];
        if (window.PitchPeerState(m)!=='ok') issues.push('海外報價未核實或已過期，暫停有賠率線。');
        if (!['confirmed','partial'].includes(window.PitchSquadState(m)) &&
          lines.some(l=>m.versions?.F18?.dependency?.[l]?.news)) issues.push('傷停快照已過期，暫停依賴該快照的預測。');
        if (issues.length) $('version-note').textContent=issues.join('');
      } else if (liveId!=='F18' && m.versions?.[liveId]?.dependency && live(m)) {
        const v=m.versions?.[liveId];
        if (liveId==='F17') $('version-note').textContent+=' · 預期入球（xG）只作訓練目標。';
        if (disabled[active]) $('version-note').textContent='傷停快照已過期，暫停依賴該快照的預測。';
        const total=v?.dependency?.odds?.with_total;
        if (v?.predictions?.odds && (total===false || total==null&&!m.prices?.['HIL:2.5']))
          $('version-note').textContent+=' · 未採用 2.5 大細報價。';
      }
      evidence(m,supported);
      if (!combined && !$('competition').hidden && !$('nearest').disabled) {
        const shortcut=document.createElement('button');
        shortcut.id='nearest-match';
        shortcut.className='text';
        shortcut.textContent='回到最近開賽 ↑';
        shortcut.onclick=()=>$('nearest').click();
        $('version-note').append('　',shortcut);
      }
    }
    function renderMatch() {
      detailLinks.clear();
      const m = matches[active];
      const block = $('breakdown');
      versionOptions();
      blocked = stale(m);
      const capture = live(m) && finite(Date.parse(m.captured_at)) ? '快照 '+hkTime(m.captured_at)+' HKT' : '';
      const availability = live(m)&&!hasQuote(m)?'未有報價':blocked ? '報價已失效，只供回顧' : live(m) ? '有報價 · 有效至 '+hkTime(m.expires_at)+' HKT' : '';
      $('origin').innerHTML = [watching?'馬會 · '+liveId+' 觀察':m.source,capture,availability].filter(Boolean).map(s=>`<span>${esc(s)}</span>`).join('') || '未有已核實報價';
      const view = analysisFor(m,market);
      showCornerReview(data.matches[active],market);
      $('live-glance').hidden=!live(m);
      $('live-glance').innerHTML=!live(m)?'':lines.map(line=>{
        const k=top(view.keys,s=>chance(view,line,s));
        const lead=esc(lineLabels[line]+' · '+(watching?liveId+' 觀察':other(m)?line==='odds'?'市場參考':'低信心試算':marketName(market)));
        if (k==null) return '<div>'+lead+'<b>暫缺模型</b></div>';
        const quote=view.valid(k)?'馬會 '+number(view.prices[k]):stale(m)?'已過期':'未報價';
        return '<div>'+lead+'<b>'+esc(selection(market,view,k))+' '+pct(chance(view,line,k))+'</b>'+
          quote+' · ROI '+signed(view.ev(line,k))+'</div>';
      }).join('');
      if (view.a) { block.innerHTML = splitView(view,m); return; }
      const {p,keys,prices,valid,hasPrices,ev,pick} = view;
      const name = k => esc(label(market,k));
      const leaders = lines.map(line=>top(keys,k=>p[line][k]));
      const different = leaders.every(Boolean) && leaders[0] !== leaders[1];
      const actual = m.actual?.[market];
      const result = actual == null ? '' : `<button id="result" class="outline" aria-pressed="${showResult}">${showResult ? '賽果　'+name(String(actual))+'　×' : '查看賽果'}</button>`;
      const title = `<div class="panel-head"><h2>${esc(marketName(market))}${different?'<span class="differ">'+(watching?'機率分歧':'首選分歧')+'</span>':''}</h2>${result}</div>`+
        (keys.length && leaders.every(k=>k==null)?'<p class="table-note">兩線均缺少本場預測，暫停建議及預計 ROI。</p>':'');
      if (!keys.length) {
        block.innerHTML = title + dash(liveId==='F19'?'未有完整主客和報價。無賠率線暫缺足夠賽前往績。':'有賠率及無賠率線均缺少本場預測。');
        return;
      }
      const cards = lines.map((line,i)=>{
        if (live(m)) return guidance(m,market,view,line);
        const k = leaders[i];
        const bet = pick(line);
        const lowConfidence=liveId==='F19'&&crossTrial(m);
        const advice = !hasPrices ? '報價未齊，暫不試算' : bet != null ?
          (lowConfidence?'低信心試算　':'試算候選　')+`${name(bet)} @ ${number(prices[bet])}　${lowConfidence?signed(ev(line,bet)):evText(ev(line,bet))}` : '觀望　估算回報未達 +5%';
        return `<article class="${line}"><p>${esc(activeName(line))}</p>${k!=null ?
          `<div><b>${name(k)}</b><strong>${pct(p[line][k])}</strong></div><small>${advice}</small>` :
          '<div><b>暫缺</b></div><small>'+(liveId==='F19'&&line==='sport'?'暫缺足夠賽前往績':'此線沒有完整預測')+'</small>'}</article>`;
      }).join('');
      const ticket=live(m)&&ticketView;
      const tabs = `<div class="panel-head tabs"><h3>逐項比較 <small>${keys.length} 項</small></h3><div class="seg">
        ${live(m)?'<button id="ticket-tab" data-view="ticket" aria-pressed="'+ticket+'">一注試算</button>':''}
        <button id="prob-tab" data-view="prob" aria-pressed="${!ticket&&!pricesView}">機率</button>
        <button id="price-tab" data-view="prices" aria-pressed="${pricesView}">賠率與回報</button></div></div>`;
      if (keys.length > 6) keys.sort((a,b)=>(p.odds[b] ?? p.sport[b])-(p.odds[a] ?? p.sport[a]));
      const overround = hasPrices ? keys.reduce((s,k)=>s+1/prices[k],0) : null;
      const calibrated=liveId==='F13';
      const spread = market==='HAD'&&!pricesView && m.versions?.[liveId]?.[calibrated?'calibration_sd':'model_sd'];
      const dispersion=(line,k)=>Array.isArray(spread?.[line])?spread[line]['HDA'.indexOf(k)]:spread?.[line]?.[k];
      const withSD = spread && lines.some(line=>keys.some(k=>finite(dispersion(line,k)) && finite(p[line][k])));
      function probabilityCell(line,k) {
        const sd = withSD && finite(p[line][k]) ? dispersion(line,k) : null;
        return probabilityBar(p[line][k],line)+(finite(sd)&&sd>=0?'<small>'+(calibrated?'校準':'')+'標準差 '+number(sd*100)+'</small>':'');
      }
      const columns = pricesView ? ['選項','報價','去水機率','有賠率打和','估算回報','無賠率打和','估算回報'] : ['選項','有賠率','無賠率','差距','報價'];
      const rows = (showAll ? keys : keys.slice(0,8)).map(k=>{
        const gap = (p.sport[k]-p.odds[k])*100;
        const quote = valid(k) ? number(prices[k]) : '—';
        return row(name(k)+(showResult && String(actual)===k ? ' ✓' : '')+
          (!ticket?addButton(m,market,view,k):''), pricesView ?
          [quote,hasPrices?pct(1/prices[k]/overround):'—',...lines.flatMap(line=>[number(1/p[line][k]),(watching?signed:evText)(ev(line,k))])] :
          [probabilityCell('odds',k),probabilityCell('sport',k),finite(gap) ? (gap>0?'+':'')+number(gap,1) : '—',quote],
          showResult && String(actual)===k ? 'outcome' : '');
      });
      const more = keys.length>8 ? `<button class="more text" id="all" aria-expanded="${showAll}">${showAll?'只看前 8 項':'展開全部 '+keys.length+' 項'}</button>` : '';
      const note = pricesView ? '去水機率按各項報價倒數歸一。打和為收支平衡所需的十進制賠率。' : '差距為無賠率減有賠率，單位為百分點。';
      const order = keys.length>6 ? '按'+(leaders[0]?'有賠率':'無賠率')+'機率排列。' : '';
      const analysis = (withSD?(calibrated?'標準差只反映校準參數的不確定度，單位為百分點，不含賽果隨機性。':
        '標準差反映同一線內各模型的機率分歧，單位為百分點，不能解讀為置信區間。'):'')+
        (hasPrices ? `報價倒數合計 ${pct(overround)}。` : '未有完整對應報價。');
      const instant=ticket?offerTable((showAll?keys:keys.slice(0,8)).map(k=>({m,key:market,view,k}))):'';
      block.innerHTML = title+`<div class="duo">${cards}</div>`+tabs+(ticket?instant:table(columns,rows,pricesView?'prices':'probs'))+more+
        `<p class="table-note">${ticket?ticketNote:note}${order}${analysis}</p>`+(hasPrices?historicalReturns(market):'');
    }

    function splitView(view,m) {
      const {a,keys,hasPrices,prices,ev,pick}=view;
      if (!finite(a.line)) return dash('本場沒有已核實的盤口。');
      const title = splitNames[market.split(':')[0]] || marketName(market);
      const sub = isHandicap(market) ? '主隊 '+handicap(a.line) : number(a.line);
      const columns = ['選項','全贏','贏半','走盤','輸半','全輸','打和','報價','估算回報'];
      const rows = lines.flatMap(line=>keys.map(k=>{
        const p = a[line]?.[k];
        const quote = hasPrices ? number(prices[k]) : '—';
        const text = `<span class="${line}">${lineLabels[line]}</span>　${esc(splitSide(market,a,k))}`;
        if (!validGrades(p)) return row(text,['暫缺','—','—','—','—','—',quote,'—']);
        return row(text,[...grades(p).map(v=>pct(v)),number(p.fair),quote,(watching?signed:evText)(ev(line,k))]);
      }));
      const tips = lines.map(line=>{
        if (live(m)) return guidance(m,market,view,line);
        const k = pick(line), side = top(keys,s=>a[line]?.[s]?.win);
        if (side==null || !keys.every(s=>validGrades(a[line]?.[s]))) return `<article class="${line}"><p>${esc(activeName(line))}</p><div><b>暫缺</b></div><small>此線沒有完整預測</small></article>`;
        const advice = !hasPrices ? '報價未齊，暫不試算' : k!=null ?
          `試算候選　${esc(splitSide(market,a,k))} @ ${number(prices[k])}　${evText(ev(line,k))}` : '觀望　估算回報未達 +5%';
        return `<article class="${line}"><p>${esc(activeName(line))} · 全贏</p><div><b>${esc(splitSide(market,a,side))}</b><strong>${pct(a[line][side].win)}</strong></div><small>${advice}</small></article>`;
      }).join('');
      return `<div class="panel-head"><h2>${esc(title)}　${sub}</h2></div><div class="duo">${tips}</div>`+
        (live(m)?offerTable(keys.map(k=>({m,key:market,view,k})))+'<p class="table-note">'+ticketNote+'</p>':'')+
        (hasPrices?historicalReturns(market):'')+table(columns,rows,'asian')+
        '<p class="table-note">走盤退回本金，贏半或輸半只結算半注。打和賠率按全贏加一半贏半的機率及全輸加一半輸半的機率計算。</p>';
    }

    const quotedMarkets = m => unique([...Object.keys(m.prices||{}),...(m.asian?['HDC']:[]),...Object.keys(m.splits||{})])
      .filter(k=>(combined||supportedMarket(k))&&(k!=='HDC'||m.asian));
    // The cross-match list is paged and evaluated only while visible.
    const poolNames={HAD:'主客和',FHA:'半場主客和',HHA:'讓球主客和',HDC:'讓球',FHH:'半場讓球',
      HIL:'入球大細',FHL:'半場入球大細',CRS:'波膽',FCS:'半場波膽',HFT:'半全場',TTG:'總入球',
      FTS:'第一隊入球',OOE:'入球單雙',BTTS:'兩隊入球',FOUL:'犯規大細',...splitNames};
    const poolKey=(m,k)=>k==='HDC'&&finite(m.asian?.line)?'HDC:'+m.asian.line:k;
    const poolLabel=k=>k.startsWith('HDC:')?'讓球 · 主 '+handicap(Number(k.split(':')[1])):marketName(k);
    const scope=$('board-scope'), pool=$('board-pool'), lineFilter=$('board-line'), coverage=$('board-coverage'), rule=$('board-rule');
    const pendingGames=matches.map((m,i)=>({m,i})).filter(x=>pending(x.m));
    const boardSize=12;
    let boardData,boardRows=[],visibleRows=[];
    function initBoard() {
      if (boardData) return;
      const keys=new Set();
      boardData=pendingGames.map(({m,i})=>{
        const list=unique(['HAD',...quotedMarkets(m),...lines.flatMap(l=>Object.keys(m.predictions?.[l]||{}))])
          .filter(k=>combined||supportedMarket(k));
        for(const key of list) keys.add(poolKey(m,key));
        return {m,i,list};
      });
      const choices=[...keys];
      scope.innerHTML=option('','全部場次')+boardData.map(({m})=>option(m.id,[m.front_id,teamName(m,'home')+' 對 '+teamName(m,'away')].filter(Boolean).join(' · '))).join('');
      const families=unique(choices.map(k=>k.split(':')[0]));
      pool.innerHTML=option('','全部玩法')+values(families,k=>poolNames[k]||marketName(k));
      rule.value='either';coverage.value='quoted';
      for (const id of ['board-scope','board-pool','board-rule','board-coverage']) restore(id);
      function updateLines() {
        const list=choices.filter(k=>!pool.value||k.split(':')[0]===pool.value);
        list.sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
        lineFilter.innerHTML=option('','全部盤線')+values(list,poolLabel);
        lineFilter.hidden=list.length<2;
      }
      updateLines();restore('board-line');
      pool.onchange=()=>{updateLines();boardPage=0;drawBoard();};
      for (const f of [lineFilter,scope,coverage,rule]) f.onchange=()=>{boardPage=0;drawBoard();};
    }
    function showBoardPage() {
      boardLinks.clear();
      const pages=Math.ceil(boardRows.length/boardSize);
      boardPage=Math.max(0,Math.min(boardPage,pages-1));
      visibleRows=boardRows.slice(boardPage*boardSize,(boardPage+1)*boardSize);
      $('board-rows').innerHTML=visibleRows.length?offerTable(visibleRows,true):
        dash(boardMode==='best'?'未有符合條件的獨立模型首選。可選「全部盤口」核對機率及觀望原因。':'未有符合篩選的盤口。可選「包括無報價」檢查其餘預測。');
      $('board-pages').hidden=pages<2;
      $('board-prev').disabled=boardPage===0;
      $('board-next').disabled=boardPage>=pages-1;
      $('board-page').textContent=(boardPage+1)+' / '+pages;
    }
    function drawBoard() {
      const best=boardMode==='best';
      initBoard();
      $('board-rows').classList.toggle('observing',watching);
      rule.hidden=!best;
      coverage.hidden=best;
      $('board-heading').textContent=best?'跨場首選':'全部盤口';
      $('board-risk').hidden=!best;
      let fixtures=0,eligible=0,reference=0,offers=0;
      boardRows=[];
      for(const {m,i,list} of boardData) {
        if (!pending(m)||scope.value&&String(m.id)!==scope.value) continue;
        const picked=[];
        let any=false;
        for(const key of list) {
          if(pool.value&&key.split(':')[0]!==pool.value || lineFilter.value&&poolKey(m,key)!==lineFilter.value) continue;
          const original=analysisFor(m,key);
          const view=best?original:halfObservation(m,key,original)||original;
          if(!view.keys.length) continue;
          if (!best) {
            const n=boardRows.length;
            for(const k of view.keys) {
              if(coverage.value==='quoted'&&!view.valid(k) || coverage.value==='unpriced'&&view.valid(k) ||
                 coverage.value==='missing'&&lines.every(l=>finite(chance(view,l,k)))) continue;
              boardRows.push({m,i,key,view,k});
            }
            if (boardRows.length>n) { any=true;offers++; }
          } else if(view.hasPrices) {
            any=true;
            if (other(m)) continue;
            offers++;
            const a=view.pick('odds'),b=view.pick('sport');
            const candidates=rule.value==='both'?(a===b?[a]:[]):rule.value==='either'?unique([a,b]):[view.pick(rule.value)];
            for (const k of candidates) {
              if (k==null) continue;
              const ev=lines.map(l=>view.ev(l,k)).filter(finite);
              const score=rule.value==='both'?Math.min(...ev):rule.value==='either'?Math.max(...ev):view.ev(rule.value,k);
              picked.push({m,i,key,view,k,score});
            }
          }
        }
        if (any) { fixtures++; if (other(m)) reference++; }
        if (best && picked.length) { eligible+=picked.length; boardRows.push(picked.reduce((a,b)=>a.score>=b.score?a:b)); }
      }
      const action=best?count(offers)+' 個完整報價盤 · '+count(eligible)+' 項達標 · 每場最多一項，共 '+count(boardRows.length)+' 項':
        count(offers)+' 盤 · '+count(boardRows.length)+' 個選項';
      $('board-summary').textContent=count(fixtures)+' 場 · '+action+
        (watching?' · '+liveId+' 僅供觀察，未列首選。':reference?' · F19 有 '+count(reference)+' 場僅供試算，未列首選。':'')+' 按香港開賽時間排列，點球隊查看詳情。';
      $('board-note').textContent=(best?'按選定玩法比較每場最高預計淨 ROI。兩線同選按較低值，任一線按較高值。高賠率對機率誤差尤其敏感。':'馬會實價取自各場有效快照，無報價不以模型補值。')+ticketNote;
      if(watching)$('board-note').textContent=ticketNote;
      showBoardPage();
    }
    function openFromMarket(id) {
      const index=matches.findIndex(m=>String(m.id)===String(id));
      if (index<0 || !pending(matches[index])) {switchBoard(boardMode);return;}
      $('league').value=availability.value=$('search').value='';
      phase='all';active=index;market='HAD';showAll=true;
      switchBoard('match');renderList();renderMatch();
      $('detail').scrollIntoView({block:'start'});
    }
    const history=data.forward?.sg_before;
    window.PitchSgBefore?.mount($('sg-before'),!history||combined?history:{
      ...history,events:history.events.filter(event=>event.views?.some(v=>versionGroup(v.version.split('-').at(-1))===target))
    });
    const same=window.PitchSameGame.create(matches,openFromMarket,saved?.same,
      (data.forward?.same_game||[]).filter(r=>combined||versionGroup(r.model.split('-').at(-1))===target),
      data.forward?.sg_history,{
        save:request=>journal?.recordPreset(request),
        show:()=>{
          switchBoard('multi',true);
          $('private-slips').scrollIntoView({block:'start'});
        }
      });
    const scorers=window.PitchScorers({root:$('scorers'),matches,pending,stale,hkTime,teamName,
      agsHistory:combined||target==='main'?data.forward?.ags_history:undefined,
      forward:combined||target==='main'?data.forward?.ags||[]:[],open:openFromMarket,
      addPlayer:builder?.addPlayer?(id,o,v)=>{
        if (!builder.addPlayer(id,o,v)) return false;
        switchBoard('multi',true);return true;
      }:null},saved?.scorers);
    function switchBoard(mode,scroll=false,initial=false) {
      boardMode=$('offers').hidden?'match':mode;
      const match=boardMode==='match';
      const board=boardMode==='best'||boardMode==='all';
      $('live-board').hidden=!board;
      $('same-game').hidden=boardMode!=='same';
      $('scorers').hidden=boardMode!=='scorers';
      $('multi-game').hidden=boardMode!=='multi';
      if (!initial||!location.hash||['#offers','#matches'].includes(location.hash)||routes.has(location.hash)) {
        for (const link of document.querySelectorAll('nav a')) link.setAttribute('aria-current',link.hash===(match?'#matches':'#offers')?'page':'false');
      }
      $('study').classList.toggle('board-open',!match);
      for(const b of $('offer-switch').children) b.setAttribute('aria-pressed',String(b.dataset.offer===boardMode));
      if (board) drawBoard();
      else { $('board-rows').replaceChildren(); boardRows=[];visibleRows=[]; }
      if (boardMode==='same') same.draw();
      if (boardMode==='scorers') scorers.draw();
      if (boardMode==='multi') {builder?.refresh();changedSlip=true;}
      if (match&&changedSlip&&!$('detail').hidden) {changedSlip=false;renderMatch();}
      if (scroll) $('offers').scrollIntoView({block:'start'});
    }
    function openBoard(mode,fixture) {
      boardPage=0;
      initBoard();
      scope.value=fixture?.id||'';
      if (fixture) { pool.value='';lineFilter.value='';coverage.value='any'; }
      switchBoard(mode,true);
      if(fixture) pool.onchange();
    }
    $('offer-switch').onclick=e=>{
      const mode=e.target.closest('[data-offer]')?.dataset.offer;
      if (!mode || mode===boardMode) return;
      if (mode==='best'||mode==='all') openBoard(mode); else switchBoard(mode);
    };
    $('all-lines').onclick=()=>openBoard('all',matches[active]);
    $('see-same').onclick=()=>{
      same.select(matches[active]?.id);
      switchBoard('same',true);
    };
    $('see-scorers').onclick=()=>{
      scorers.select(matches[active]?.id);
      switchBoard('scorers',true);
    };
    $('add-multi').onclick=()=>{
      builder?.add(matches[active]?.id);
      switchBoard('multi',true);
    };
    for (const [id,d] of [['board-prev',-1],['board-next',1]]) $(id).onclick=()=>{
      boardPage+=d;drawBoard();$('offers').scrollIntoView({block:'start'});
    };
    $('board-rows').onclick=e=>{
      const leg=e.target.closest('[data-leg-link]');
      if (leg)return useLink(leg,boardLinks);
      const button=e.target.closest('[data-ticket]');
      if (!button) return;
      const selected=visibleRows[Number(button.dataset.ticket)];
      if (!selected || !pending(selected.m)) {drawBoard();return;}
      if (selected.view.observation==='F34') {
        reload(source,study,'extended',{id:selected.m.id,market:selected.key,version:'F34'});
        $('detail').scrollIntoView({block:'start'});return;
      }
      $('league').value=availability.value=$('search').value='';
      phase='all';active=selected.i;market=selected.key;pricesView=false;ticketView=true;
      switchBoard('match');renderList();showAll=true;renderMatch();
      $('detail').scrollIntoView({block:'start'});
    };
    document.querySelector('nav a[href="#offers"]').onclick=e=>{
      e.preventDefault();
      if ($('offers').hidden) { $('ideas').scrollIntoView({block:'start'});return; }
      openBoard('best');
    };
    document.querySelector('nav a[href="#matches"]').onclick=e=>{
      e.preventDefault();
      switchBoard('match');
      ($('offers').hidden?$('matches'):$('offers')).scrollIntoView({block:'start'});
    };
    $('idea-market').innerHTML = option('','全部玩法')+values(unique(matches.flatMap(quotedMarkets)),marketName);
    $('scope').value='live';
    $('agreement').value='both';
    for (const id of ['idea-market','agreement','scope']) restore(id);
    $('scope').hidden=combined||isOther;
    if (combined||isOther) $('scope').value='live';
    else if (!matches.some(live)) $('scope').value = 'history';
    let shortlist = [];
    function renderShortlist() {
      if(watching){shortlist=[];$('shortlist').innerHTML=dash(liveId+' · '+crossNotice);return;}
      const mode = $('agreement').value, pre = $('scope').value==='live', selected = $('idea-market').value;
      const seen = [];
      matches.forEach((m,i)=>{
        if (live(m)!==pre || stale(m) || other(m)) return;
        for (const key of quotedMarkets(m)) {
          if (selected && selected!==key) continue;
          const {a,hasPrices,prices,pick,ev} = analysisFor(m,key);
          if (!hasPrices) continue;
          const odds = pick('odds'), sport = pick('sport');
          const options = mode==='either' ? unique([odds,sport]) : [mode==='both' ? (odds===sport ? odds : null) : pick(mode)];
          for (const k of options) {
            if (k==null) continue;
            const paired = lines.map(line=>ev(line,k));
            const score = mode==='both' ? Math.min(...paired) : mode==='either' ? Math.max(...paired.filter(finite)) : ev(mode,k);
            const outcome = a ? splitSide(key,a,k) : label(key,k);
            const marketLabel = a ? (splitNames[key.split(':')[0]] || marketName(key)) : marketName(key);
            seen.push({i,key,marketLabel,outcome,quote:prices[k],paired,score});
          }
        }
      });
      shortlist = seen.sort((a,b)=>b.score-a.score).slice(0,10);
      const scope = pre ? '賽前快照' : '歷史重建樣本';
      const rule = mode==='both' ? '兩線須同選，以較低的估算回報排序。' :
        mode==='either' ? '任一線符合門檻便列出，以較高的估算回報排序。' : '依所選線的估算回報排序。';
      const note = `<p class="table-note">${scope}共 ${count(seen.length)} 項符合條件，最多列出 10 項。每線每場每盤只選估算回報最高且達 +5% 的單項。${rule}估算淨回報並無保證。下方回測按個別模型及歷史報價另計，沒有評估這份候選名單。</p>`;
      if (!shortlist.length) {
        $('shortlist').innerHTML = dash(pre ? '未有符合條件且報價有效的賽前試算。' : '歷史樣本未有符合條件的選項。')+note;
        return;
      }
      const rows = shortlist.map(({i,marketLabel,outcome,quote,paired},n)=>{
        const m = matches[i];
        return row(`<button class="text" data-idea="${n}">${esc(teamName(m,'home'))} 對 ${esc(teamName(m,'away'))} ↗</button><small>${combined?editionOf(m)+' · ':''}${crossTrial(m)?'低信心試算 · ':''}${esc(m.date)}　${esc(m.source)}</small>`,
          [esc(marketLabel),esc(outcome),number(quote),...paired.map(x=>crossTrial(m)?signed(x):evText(x))]);
      });
      const warning = selected&&!combined ? historicalReturns(selected) : '<p class="prior">按模型估算排序。高賠率選項對機率偏差尤其敏感。</p>';
      $('shortlist').innerHTML = warning+table(['球隊及報價來源','玩法','選項','報價','有賠率估算','無賠率估算'],rows,'candidates')+note;
    }
    for (const id of ['scope','idea-market','agreement']) $(id).onchange = renderShortlist;
    $('shortlist').onclick = e => {
      const btn = e.target.closest('[data-idea]');
      if (!btn) return;
      const {i,key,paired} = shortlist[+btn.dataset.idea];
      if (stale(matches[i]) || lines.some((line,j)=>finite(paired[j])&&blockedLine(matches[i],liveId,line))) {
        renderShortlist(); return;
      }
      availability.value=$('search').value = $('league').value = '';
      phase = 'all';
      active = i;
      market = key;
      switchBoard('match');
      ticketView = false;
      pricesView = true;
      renderList();
      location.hash = 'matches';
      $('detail').scrollIntoView({block:'start'});
      $('market').focus({preventScroll:true});
    };

    // Keep the complete test population separate from the selected match sample.
    const testMarkets = unique(metrics.map(r=>r.market));
    const testModels = unique(metrics.map(r=>r.model));
    const leagues = Array.isArray(test.leagues) ? test.leagues : [];
    $('test-league').innerHTML = option('','全部聯賽') + values(unique(leagues.map(r=>r.venue)),leagueName);
    $('test-market').innerHTML = values(testMarkets,marketName);
    $('test-model').innerHTML = option('','全部模型')+values(testModels,modelName);
    let exportRows = [],sortBy = saved?.sortBy || 'nll';
    const ranks = {nll:'NLL',brier:'Brier',top1:'命中率',roi:'淨 ROI'};
    function pairedNLL() {
      const delta = n => (n>0 ? '+' : '')+number(n,5);
      const contrasts = Object.entries(test.contrasts || {}).filter(([k,v])=>k.includes(' minus ') && finite(v?.[0]));
      const hasN = contrasts.some(([,v])=>finite(v?.[2]));
      const rows = contrasts.map(([k,[change,ci,n]])=>{
        const [a,b] = k.split(' minus ').map(x=>esc(modelName(x)));
        const interval = Array.isArray(ci) && ci.length===2 && ci.every(finite);
        const sign = !interval ? '—' : ci[1]<0 ? '前者較低' : ci[0]>0 ? '前者較高' : '包含零';
        return row(`${a}　−　${b}`,[...(hasN?[count(n)]:[]),delta(change),interval ? ci.map(delta).join(' 至 ') : '—',sign]);
      });
      $('paired').innerHTML = '';
      if (!rows.length) return;
      $('paired').innerHTML = '<details><summary>主客和 · 同場 NLL 差距及區間</summary>'+
        table(['模型比較',...(hasN?['共同場次']:[]),'平均差距','95% 區間','區間位置'],rows,'paired-scores')+
        '<p class="table-note">前者減後者，負值表示前者平均 NLL 較低。區間按比賽日重抽樣，包含零時，未能確定哪一個模型較佳。這項比較只評估機率預測。</p></details>';
    }
    pairedNLL();
    const calibrations = Object.keys(test.calibration||{}).filter(k=>test.calibration[k]?.bins?.length);
    $('cal-model').innerHTML=values(calibrations,modelName);
    restore('cal-model');
    function calibrate() {
      const report = test.calibration?.[$('cal-model').value];
      if (!report) return;
      $('cal-error').textContent = '加權平均絕對差 '+number(100*report.ece,2)+' 個百分點';
      const bins=report.bins.map(b=>{
        const label = number(b.bin*10,0)+'–'+number((b.bin+1)*10,0)+'%';
        const delta=(b.forecast-b.actual)*100;
        return row(label,[count(b.n),pct(b.forecast),pct(b.actual),(delta>0?'+':'')+number(delta)]);
      });
      $('cal-detail').innerHTML=table(['機率範圍','項目數','平均預測','實際比例','差距'],bins,'calibration')+
        '<p class="table-note">每場主、和、客三項分別按模型機率分組。差距為平均預測減實際比例，單位為百分點。正數表示該組整體高估。加權平均絕對差按各組項目數計算。</p>';
    }
    $('cal-model').onchange = calibrate;
    panels.renderLedger(data.forward);
    panels.renderMovement(data.forward?.movement);
    panels.diagnose();
    panels.renderPolicy(test,testId);
    panels.renderRolling();
    panels.renderStress();
    panels.renderDependenceScores(test,testId);
    panels.renderPeerScores(test);
    panels.renderMix(test,testId);
    panels.renderTransfer(test,testId);
    panels.renderPool(test,testId);
    panels.renderAnnual(test,testId);
    panels.renderPlayerScores(test,testId);
    panels.renderPaths(test,testId);
    panels.renderQuality(test,testId);
    panels.renderStack(test,testId);
    panels.renderExternal(testId,allVersions);
    panels.renderPosterior(test,testId,postReview);
    panels.renderRotationStudy(test,testId,postReview);
    function compareEditions(k) {
      const rows=[];
      const sizes=lines.map(line=>metrics.find(r=>r.market===k && r.model===line)?.n);
      for (const [id,meta] of allVersions) {
        if (crossVersion(id)||cohort(id)!==cohort(testId)) continue;
        if (nextWindow && exploratory(id)!==exploratory(testId)) continue;
        if (id==='F15' && mainScoreMarkets.has(k.split(':')[0]) && allVersions.has('F10')) continue;
        const version=studyBlock(meta);
        const results = lines.map(key=>version.metrics?.find(r=>r.market===k && r.model===key));
        if (!results.every((r,i)=>finite(sizes[i]) && sizes[i]>0 && r?.n===sizes[i])) continue;
        const cells = results.flatMap(r=>[count(r?.n),number(r?.nll,4),evText(roi(r))]);
        rows.push(row(`<button class="text" data-version="${esc(id)}">${esc(id)} ↗</button>`,
          [esc(version.test||'—'),...cells], id===testId?'outcome':''));
      }
      $('version-contrast').hidden = rows.length<2;
      $('editions').innerHTML=table(['版本','測試期','場數','有賠率 NLL','淨 ROI','場數','無賠率 NLL','淨 ROI'],rows,'editions')+
        `<p class="table-note">${esc(marketName(k))}只列同組別、兩線場數分別與所選版本相同的版本。使用各自發布的整體樣本，不跟隨上方聯賽和模型篩選。場數相同也可能涵蓋不同賽事，未作配對前只宜參考。</p>`;
    }
    $('editions').onclick = e=>{
      const version=e.target.closest('[data-version]')?.dataset.version;
      if (!version || !allVersions.has(version)) return;
      $('test-version').value=version;
      reload();
    };
    function renderResearch() {
      const k = $('test-market').value, model = $('test-model').value;
      if (k) compareEditions(k);
      else $('version-contrast').hidden=true;
      $('test-league').hidden = k!=='HAD' || !leagues.length;
      const venue = $('test-league').hidden ? '' : $('test-league').value;
      $('paired').hidden = !!venue || k!=='HAD' || !!model;
      $('calibration').hidden = !!venue || k!=='HAD' || !calibrations.length || (!!model && !calibrations.includes(model));
      if (!$('calibration').hidden) {
        if (model) $('cal-model').value=model;
        calibrate();
      }
      const rows = venue ? leagues.filter(r=>r.venue===venue).map(r=>({...r,market:k})) : metrics.filter(r=>r.market===k);
      const full = !venue || rows.some(r=>finite(r.brier));
      if (!full && sortBy==='brier') sortBy = 'nll';
      const visible = rows.filter(r=>!model || r.model===model);
      const color = key => /(^|_)sport($|_)/.test(key) || ['core_ml','dynamic','xg'].includes(key) ? 'sport' :
        /(^|_)odds($|_)/.test(key) || ['cross','power','anchor','three','average','cal'].includes(key) ? 'odds' : 'control';
      const order = ['nll','brier'].includes(sortBy) ? 1 : -1;
      visible.sort((a,b)=>finite(a[sortBy]) && finite(b[sortBy]) ? order*(a[sortBy]-b[sortBy]) : Number(finite(b[sortBy]))-Number(finite(a[sortBy])));
      exportRows = visible;
      if (!visible.length) {
        $('bench').innerHTML = dash(nextWindow&&!metrics.length?(postReview?'此版本尚未發布解封後探索結果。':'此版本尚未發布季中外推結果。'):'所選玩法及模型沒有已發布的測試成績。');
        return;
      }
      function scoreColumn(key) {
        return `<button data-sort="${key}" class="${sortBy===key?'sorted':''}">${ranks[key]}${sortBy===key ? (order>0?' ↑':' ↓') : ''}</button>`;
      }
      const interval = r => finite(roi(r)) && Array.isArray(r.ci) && r.ci.length===2 && r.ci.every(finite) && r.ci[1]>=r.ci[0];
      const scale = Math.max(.01,...rows.filter(interval).flatMap(r=>[...r.ci,r.roi].map(Math.abs)));
      function ciPlot(r) {
        if (!interval(r)) return '—';
        const at = v => (50+49*v/scale).toFixed(2)+'%';
        return `<div class="interval"><i aria-hidden="true"><i data-measure="left:${at(r.ci[0])};right:${at(-r.ci[1])}"></i><b data-measure="left:${at(r.roi)}"></b></i><span>${r.ci.map(v=>signed(v)).join(' 至 ')}</span></div>`;
      }
      const columns = ['模型','場次',scoreColumn('nll'),...(full?[scoreColumn('brier')]:[]),scoreColumn('top1'),'注數',scoreColumn('roi'),...(full?['ROI 95% 區間']:[])];
      const tr = visible.map(r=>{
        return row(`<span class="${color(r.model)}">${esc(modelName(r.model))}</span>`,
          [count(r.n),number(r.nll,4),...(full?[number(r.brier,4)]:[]),pct(r.top1),count(r.bets),evText(roi(r)),...(full?[ciPlot(r)]:[])]);
      });
      const target = k==='HDC'?'讓球按主隊全贏、贏半、走盤、輸半、全輸五類評分。':!full?'此聯賽只列主客和，分聯賽表沒有 Brier 及區間。':'';
      const plotNote = visible.some(interval)?'區間圖中央直線為零，點表示模擬淨 ROI。':'';
      $('bench').innerHTML = table(columns,tr,'scores')+
        `<p class="table-note">${target}回測按所選範圍的完整測試樣本統計，與上方選例及候選篩選分開。按欄名可排序。NLL 和 Brier 愈低愈好，命中率按第一選擇計算。只宜比較同一批場次。${plotNote}破折號代表缺資料或沒有可結算的試算。</p>`;
      const headers = [...$('bench').querySelectorAll('thead th')].map(th=>th.textContent.replace(/[↑↓]/g,'').trim());
      for (const td of $('bench').querySelectorAll('tbody td')) td.dataset.label=headers[td.cellIndex];
    }
    $('test-model').onchange = $('test-market').onchange = $('test-league').onchange = renderResearch;
    $('bench').onclick = e => {
      const key = e.target.closest('[data-sort]')?.dataset.sort;
      if (key && Object.hasOwn(ranks,key)) {
        sortBy = key;
        const oldLeft = $('bench').firstElementChild.scrollLeft;
        renderResearch();
        $('bench').querySelector('[data-sort="'+key+'"]').focus({preventScroll:true});
        $('bench').firstElementChild.scrollLeft = oldLeft;
      }
    };
    function updateNav() {
      for (const link of document.querySelectorAll('nav a'))
        link.setAttribute('aria-current',link.hash===(location.hash||'#matches') ? 'page' : 'false');
    }
    window.onhashchange = ()=>{if(!openRoute(location.hash))updateNav();};
    updateNav();
    renderList();
    if (saved && matches[active]?.id===saved.match && !$('detail').hidden) {
      showResult = saved.showResult;
      showAll = saved.showAll;
      renderMatch();
    }
    for (const id of ['test-market','test-model','test-league']) restore(id);
    renderResearch();
    renderShortlist();
    switchBoard(boardMode,false,true);
    function state() {
      const controls = Object.fromEntries([...document.querySelectorAll('#study select')].map(el=>[el.id,el.value]));
      if (!controls['live-version']) controls['live-version']=liveId;
      return {match:matches[active]?.id,market,phase,showResult,showAll,pricesView,ticketView,boardMode,boardPage,
        same:same.state(),scorers:scorers.save(),risk:risk?.save(),controls,sortBy,search:$('search').value};
    }
    return {state,checkQuotes,switchBoard};
  }
})();
