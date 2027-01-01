/* Same-game presets are payable as a single outcome. Never multiply component prices. */
;(function (root) {
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct=p=>Number.isFinite(p)?(p*100).toFixed(Math.abs(p)<.01?2:1)+'%':'—';
  const signed=p=>(p>0?'+':'')+pct(p);
  const money=p=>Number.isFinite(p)?(p>=0?'+':'−')+'$'+Math.abs(p).toFixed(2):'—';
  const date=x=>Date.parse(x);
  const hk=x=>new Date(date(x)+28800000).toISOString().slice(5,16).replace('T',' ');
  const label=m=>(m.home_ch||m.home)+' 對 '+(m.away_ch||m.away);
  const valid=t=>Number.isFinite(t)&&t>0&&t<=1;
  const lines=['odds','sport'];
  const labels={odds:'有賠率',sport:'無賠率'};
  const playerFields={F27:'player_deep',F26:'player',F36:'player_joint'};
  const playerNames={F26:'F26 固定權重',F27:'F27 出場與入球',F36:'F36 入球歸屬'};
  const jointStatus={
    forward_candidate:'僅限這組玩法及相同盤線作前瞻觀察。',
    unverified:'這組玩法及盤線的歷史檢驗未達標。',
    other:'這組玩法或盤線不屬原驗證模板。'
  };
  const goalLegs=new Set('HAD FHA HHA FTS BTTS CRS FCS HFT OOE TTG HIL FHL HLH HLA FLH FLA'.split(' '));
  const cornerLegs=new Set('CHL CHH CHA FCH CFH CFA'.split(' '));
  const halfLeagues=new Set('D2 E1 N1 P1 SP2 德乙 英冠 荷甲 葡超 西乙'.split(' '));
  const size=12;
  const timeOk=(m,now)=>m.same_game?.source==='HKJC' && m.same_game?.schema==='SG1' &&
    date(m.captured_at)<=date(m.same_game.captured_at) && date(m.same_game.captured_at)<=now &&
    now<Math.min(date(m.kickoff),date(m.expires_at),date(m.same_game.expires_at),date(m.captured_at)+900000);
  function playerStat(player,line,price) {
    const d=player?.[line];
    if(!d||![d.win,d.loss,d.refund].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||
       Math.abs(d.win+d.loss+d.refund-1)>1e-7) return;
    const active=1-d.refund, conditional=active>1e-12?d.win/active:null;
    if(conditional!==null && (!Number.isFinite(d.conditional)||d.conditional<0||d.conditional>1||
        Math.abs(d.conditional*active-d.win)>1e-7)) return;
    return {p:d.win,ev:d.win*price+d.refund-1,loss:d.loss,refund:d.refund,
      conditional,fair:d.win>1e-12?active/d.win:null};
  }
  const participant=(m,x,version,now)=>m.same_game.version==='F1' && x?.version===version &&
    date(m.same_game.captured_at)<=date(x.captured_at) && date(x.captured_at)<=now &&
    now<date(x.expires_at) && date(x.expires_at)<=date(m.same_game.expires_at);
  // F36 changes scorer attribution only. Eligibility and the refund distribution
  // must agree with F27 on this exact preset and line, not with another quote.
  function retainedRole(d) {
    const std=v=>Number.isFinite(v)&&v>=0&&v<=.5;
    return d && Math.abs(d.win+d.loss+d.refund-1)<=1e-8 &&
      std(d.win_std)&&std(d.refund_std)&&(d.conditional_std===null||std(d.conditional_std)) &&
      (d.fair===null?d.win<=1e-8:Number.isFinite(d.fair)&&d.fair>=1&&Math.abs(1/d.fair-d.conditional)<=1e-7);
  }
  function playerModels(m,o,now) {
    const models={};
    for(const [version,key] of Object.entries(playerFields)) {
      const x=o[key];
      if (!participant(m,x,version,now)) continue;
      const deep=models.F27?.source;
      if(version==='F36' && (!deep || !['E0','英超'].includes(m.league) || m.group==='extended' || m.scope==='other' ||
         o.legs!==null || ![1,2].includes(x.count) || typeof x.news!=='boolean' ||
         !Number.isInteger(x.confirmed)||x.confirmed<0||x.confirmed>x.count ||
         ['count','confirmed','news','captured_at'].some(k=>x[k]!==deep[k]) ||
         date(x.expires_at)>Math.min(date(deep.expires_at),date(o.expires_at)))) continue;
      const stats={};
      for(const line of lines) {
        const v=playerStat(x,line,o.price);
        if(!v) continue;
        if(version==='F36' && (!models.F27.stats[line]||!retainedRole(x[line])||!retainedRole(deep[line])||
           ['refund','refund_std'].some(k=>Math.abs(x[line][k]-deep[line][k])>1e-10))) continue;
        stats[line]=v;
      }
      if(stats.sport||stats.odds) models[version]={source:x,stats};
    }
    return models;
  }
  function mixedEstimate(m,o,stats) {
    if (o.cross!==true || o.joint?.version!=='F33' || o.reason ||
        !['F1','F7'].includes(m.same_game.version) || !Array.isArray(o.legs) ||
        ![2,3].includes(o.legs.length)) return null;
    const kinds=o.legs.map(x=>Array.isArray(x)&&x.length===2&&typeof x[0]==='string'?x[0].split(':')[0]:'');
    if (!kinds.every(k=>goalLegs.has(k)||cornerLegs.has(k)) ||
        !kinds.some(k=>goalLegs.has(k)) || !kinds.some(k=>cornerLegs.has(k))) return null;
    if (m.same_game.version==='F7' && kinds.some(k=>['FCH','CFH','CFA'].includes(k))) return null;
    const joint={};
    for (const line of lines) {
      const base=stats[line],x=o.joint[line];
      if (!base || !Number.isFinite(x?.p) || x.p<0 || x.p>1 ||
          typeof x.status!=='string' || !Object.hasOwn(jointStatus,x.status)) continue;
      const limit=Math.min(...o[line].marginals);
      if (base.p>limit+1e-8 || x.p>limit+1e-9) continue;
      const p=x.p,ev=Number(p.toFixed(9))*o.price-1;
      const fair=p>0 && Number.isFinite(1/p)?1/p:null;
      joint[line]={p,ev,fair,status:x.status,deltaP:p-base.p,deltaEV:ev-base.ev,
        deltaFair:fair===null?null:fair-1/base.p};
    }
    return Object.keys(joint).length?joint:null;
  }
  function halfEstimate(m,o) {
    const h=o.half,legs=o.legs;
    if (h?.version!=='F34'||m.same_game.version!=='F7'||(m.group&&m.group!=='extended')||
        m.scope==='other'||(m.league&&!halfLeagues.has(m.league))||
        o.reason||!Array.isArray(legs)||![2,3].includes(legs.length)) return null;
    const kinds=[];
    for (const pair of legs) {
      if (!Array.isArray(pair)||pair.length!==2||!pair.every(s=>typeof s==='string'&&s.length)) return null;
      const [market,side]=pair,k=market.split(':')[0];
      if (cornerLegs.has(k)) {
        if (!/^[A-Z]{3}:\d+\.5$/.test(market)||!['O','U'].includes(side)) return null;
      } else if (!goalLegs.has(k)) return null;
      kinds.push(k);
    }
    if (!kinds.some(k=>['FCH','CFH','CFA'].includes(k))||
        new Set(legs.map(([k])=>k)).size!==legs.length||
        h.cross!==kinds.some(k=>goalLegs.has(k))||(o.cross!=null&&o.cross!==h.cross)) return null;
    const half={cross:h.cross};
    const prob=x=>Number.isFinite(x)&&x>=0&&x<=1;
    for (const line of lines) {
      // Preserve the original SG1 decision, even when its supplied data are invalid.
      if (o[line]!=null) continue;
      const x=h[line],a=x?.marginals;
      if (!prob(x?.p)||!prob(x.independent)||!Array.isArray(a)||a.length!==legs.length||
          !a.every(prob)||x.p>Math.min(...a)+1e-8||x.p<a.reduce((s,p)=>s+p,1-a.length)-1e-8||
          Math.abs(x.independent-a.reduce((s,p)=>s*p,1))>1e-8) continue;
      const p=x.p;
      half[line]={p,marginals:a,independent:x.independent,ev:Number(p.toFixed(9))*o.price-1,
        fair:p>0&&Number.isFinite(1/p)?1/p:null};
    }
    return half.odds||half.sport?half:null;
  }
  function score(m,o,now,version=o.player_deep?'F27':'F26') {
    if (!timeOk(m,now)||!(date(o.updated_at)<=date(m.same_game.captured_at)&&now<date(o.expires_at))||
        !Number.isFinite(o.price)||o.price<=1) return;
    const reference=m.same_game.version==='F19';
    const named=o.reason==='player';
    const players=named?playerModels(m,o,now):{};
    const active=Object.hasOwn(players,version);
    const stats=active?players[version].stats:{};
    const picked=named&&Object.hasOwn(playerFields,version)?o[playerFields[version]]:null;
    const alternate=Object.keys(players).find(k=>k!==version);
    const compare=alternate?players[alternate].source:null;
    if(!named) for(const line of lines) {
      const e=o[line];
      if ((reference&&line==='odds')||!valid(e?.p)||!o.legs?.length||e.marginals?.length!==o.legs.length) continue;
      if (!e.marginals.every(v=>valid(v)&&v>=e.p-1e-7)) continue;
      stats[line]={p:e.p,ev:Number(e.p.toFixed(9))*o.price-1};
    }
    const complete=!!(stats.odds && stats.sport);
    const both=complete?Math.min(stats.odds.ev,stats.sport.ev):null;
    const chance=complete?Math.min(stats.odds.p,stats.sport.p):null;
    // Baseline goal and corner paths can share match conditions. Do not
    // promote an apparent edge that requires independence across families.
    const eligible=['F1','F7'].includes(m.same_game.version)&&!named&&o.cross===false;
    const pass=lines.filter(k=>eligible&&stats[k]?.ev>=.05);
    const qualifies=pass.length===2;
    const advice=qualifies?'雙線候選':!stats.odds&&!stats.sport?'只列原價':
      named?'球員試算':reference?'往績試算':o.cross?'跨類試算':pass.length?labels[pass[0]]+'達標':!complete?'缺一線':'觀望';
    // Compare a sealed mixed estimate only after freezing every SG1 decision.
    const joint=mixedEstimate(m,o,stats);
    return {m,o,stats,complete,both,chance,qualifies,advice,named,active,pass,picked,compare,version,players,joint,
      half:halfEstimate(m,o)};
  }
  const opt=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
  function drawLine(row,line) {
    const x=row.stats[line];
    if (row.half) {
      const h=row.half[line],d=h||x;
      const title=labels[line]+'<small>'+(x?'SG1':'F34')+'</small>';
      return '<div class="sg-metric sg-half-line '+line+'"><b>'+title+'</b>'+
        (d?'<span>全中率 <strong>'+pct(d.p)+'</strong></span>'+
          '<span>公平賠率 <strong>'+fixed(x?1/x.p:h.fair)+'</strong></span>'+
          '<span>預計 ROI <strong>'+signed(d.ev)+'</strong></span>':'<span>未有估算</span>')+'</div>';
    }
    if (!x) return '<div class="sg-metric '+line+'"><b>'+labels[line]+'</b><span>未有估算</span></div>';
    return '<div class="sg-metric '+line+'"><b>'+labels[line]+'</b><span>'+(row.named?'全中機率':'機率')+' <strong>'+pct(x.p)+'</strong></span>'+
      '<span>預計 ROI <strong class="'+(x.ev>=0?'pos':'neg')+'">'+signed(x.ev)+'</strong></span>'+
      '<span>每 $10 <strong>'+money(10*x.ev)+'</strong></span></div>';
  }
  const fixed=n=>Number.isFinite(n)?n.toFixed(2):'—';
  const delta=n=>!Number.isFinite(n)?'—':Math.abs(n)<.005?'0.00':(n>0?'+':'−')+fixed(Math.abs(n));
  function jointLine(row,line) {
    const a=row.stats[line],b=row.joint[line];
    const status=!a?'未有同線 SG1 估算，暫不比較。':!b?'未有 F33 同線估算。':jointStatus[b.status];
    const cells=(tag,p,fair,roi)=>'<tr><th scope="row">'+tag+'</th><td>'+p+'</td><td>'+fair+'</td><td>'+roi+'</td></tr>';
    return '<div class="sg-joint-line '+line+'"><b>'+labels[line]+'</b>'+
      '<table aria-label="'+labels[line]+'同價比較"><thead><tr><th scope="col">版本</th><th scope="col">全中率</th>'+
      '<th scope="col">公平賠率</th><th scope="col">預計 ROI</th></tr></thead><tbody>'+
      cells('SG1',pct(a?.p),a?fixed(1/a.p):'—',signed(a?.ev))+
      cells('F33',pct(b?.p),fixed(b?.fair),signed(b?.ev))+
      cells('差異',delta(b?.deltaP*100),delta(b?.deltaFair),delta(b?.deltaEV*100))+
      '</tbody></table><p>'+status+'</p></div>';
  }
  function jointPanel(row,id,open,paper) {
    if (!row.joint) return '';
    const changes=lines.filter(k=>row.joint[k]).map(k=>'<i>'+labels[k]+' '+delta(row.joint[k].deltaP*100)+'</i>').join('　');
    return '<details class="sg-joint" id="'+esc(id)+'"'+(open?' open':'')+'>'+
      '<summary>F33 同價對照 <span>全中率差異（百分點）　'+changes+'</span></summary>'+
      '<div class="sg-joint-head"><strong>馬會原價 '+fixed(row.o.price)+'</strong>'+
      '<span>入球與角球 · 只供觀察，不列建議</span></div>'+
      '<div class="sg-joint-grid">'+lines.map(k=>jointLine(row,k)).join('')+'</div>'+
      (paper?.button(row,'joint')||'')+
      '<p>差異為 F33 減 SG1，全中率和預計 ROI 以百分點計。公平賠率為全中率的倒數，機率為零時留空。兩版均按同一組合原價試算。</p></details>';
  }
  function playerTable(row) {
    const {players,version,o}=row;
    const names=Object.keys(playerNames).filter(k=>players[k]||k===version);
    const headings=['全中','落空','退款','公平賠率','預計 ROI'];
    const tables=lines.map(line=>{
      const entries=names.map(k=>{
        const d=players[k]?.stats[line];
        const cells=d?[pct(d.p),pct(d.loss),pct(d.refund),fixed(d.fair),signed(d.ev)]:null;
        return '<tr'+(k===version?' class="sg-current"':'')+'><th scope="row">'+playerNames[k]+'</th>'+
          (cells?cells.map((v,i)=>'<td data-sg-label="'+headings[i]+'">'+v+'</td>').join(''):
            '<td colspan="5">未有同線估算</td>')+'</tr>';
      }).join('');
      const a=players.F27?.stats[line],b=players.F36?.stats[line];
      return '<div class="'+line+'"><b>'+labels[line]+'</b><table aria-label="'+labels[line]+'球員同價比較">'+
        '<thead><tr><th scope="col">模型</th>'+headings.map(k=>'<th scope="col">'+k+'</th>').join('')+
        '</tr></thead><tbody>'+entries+'</tbody></table>'+
        (a&&b?'<p>F36 減 F27 · 全中 '+delta(100*(b.p-a.p))+'、預計 ROI '+delta(100*(b.ev-a.ev))+' 個百分點。</p>':'')+'</div>';
    }).join('');
    return '<div class="sg-compare"><strong>同價比較 · 馬會組合原價 '+fixed(o.price)+'</strong>'+
      '<div class="sg-scorer-grid">'+tables+'</div></div>';
  }
  function detail(row,displays,expand,paper) {
    const {m,o,stats,picked,compare,version,players}=row;
    const hasPlayer=row.named&&(stats.sport||stats.odds);
    const note=hasPlayer?playerNames[version]+' · '+(picked.news?'已納入傷停消息':'暫無有效傷停消息')+' · '+
      (!picked.confirmed?'正選待確認':esc(picked.confirmed)+' 人已確認正選，共指定 '+esc(picked.count)+' 人')+
      '。任一指定球員沒有上場則整組退款。只供研究。':
      row.named?(version==='F36'?'F36 未有有效的同線出勤及入球估算。保留馬會原價。'+(compare?'展開可比較其他版本。':''):
        picked&&!row.active?'球員資料已失效。保留有效組合報價。':compare?esc(version)+' 暫無估算，展開可看其他版本。':'指定球員的身分或近期上陣紀錄不足，暫無估算。'):
      row.half?'F34 半場角球 · 按 F7 全場角球分布及歷史半場比例估計。條件分配調節未通過驗證。'+
        (row.half.cross?'入球與角球之間仍假設獨立。':'')+'回測證據有限，只供研究，不列建議。':
      o.reason?'個別關次未能完整核實。':!stats.sport&&!stats.odds?'未有足夠資料估計全部關次。':
      m.same_game.version==='F19'?'球隊往績試算。馬會單項去水價不足以估計完整路徑。':
      row.joint?'主列為 SG1，入球與角球假設獨立。F33 另估計兩類之間的關聯。':
      o.cross?'入球與角球分開估計，兩類之間暫假設獨立。只供研究。':'';
    let body='';
    for (const line of lines) if(stats[line]||row.half?.[line]) {
      if (row.half) {
        const h=row.half[line],d=h||o[line];
        body+='<div class="sg-detail '+line+'"><b>'+(h?'F34':'SG1')+' · '+labels[line]+'</b>'+
          '<span>各關機率依次為 '+d.marginals.map(pct).join('、')+'。</span>'+
          '<span>假設各關獨立時全中率 '+pct(d.independent)+' · 模型全中率 '+pct(d.p)+'</span></div>';
        continue;
      }
      if(row.named) {
        const d=stats[line];
        body+='<div class="sg-detail '+line+'"><b>'+labels[line]+'</b>'+
          (compare?'':'<span>全中 '+pct(d.p)+' · 落空 '+pct(d.loss)+' · 退款 '+pct(d.refund)+'</span>')+
          '<span>不退款時命中率 '+pct(d.conditional)+(compare?'':' · 公平賠率 '+fixed(d.fair))+
          ' · 打和所需全中率 '+pct((1-d.refund)/o.price)+'</span></div>';
        continue;
      }
      const d=o[line],delta=(d.p-d.independent)*100;
      body+='<div class="sg-detail '+line+'"><b>'+labels[line]+'</b>'+
        '<span>各關機率按原序為 '+d.marginals.map(pct).join('、')+'。假設獨立時為 '+pct(d.independent)+
        '，聯合估計 '+pct(d.p)+'，相差 '+(delta>0?'+':'')+delta.toFixed(2)+' 個百分點。</span>'+
        '<span>公平賠率 '+(1/d.p).toFixed(2)+' · 預計 ROI 達 +5% 所需賠率 '+(Math.ceil(105/d.p-1e-8)/100).toFixed(2)+'</span></div>';
    }
    if(compare) body+=playerTable(row);
    if(players.F36) {
      body+='<p>F36 保留同線 F27 的出勤和退款機率，按 F35 的同隊近六場威脅、創造力及撲救紀錄調整入球歸屬。多名球員按同一比賽路徑聯合估計，不能直接相乘。</p>';
    }
    const uncertainty=[];
    for(const key of ['F27','F36']) if(players[key]) {
      const model=players[key];
      uncertainty.push(key+' '+lines.filter(k=>model.stats[k]).map(k=>labels[k]+' '+pct(model.source[k].win_std)).join('、'));
    }
    if(uncertainty.length) body+='<p>三次訓練的全中機率標準差為 '+uncertainty.join('，')+'。只反映訓練差異，未涵蓋資料與模型偏差。</p>';
    if(hasPlayer||compare) body+='<p>預計 ROI ＝ 全中機率 × 組合賠率 ＋ 退款機率 − 1。歷史 FPL 記錄為零分鐘，仍可能在補時入替。球員估算到期時間為 '+
      Object.entries(players).map(([k,v])=>k+' '+hk(v.source.expires_at)).join('、')+'。</p>';
    const id='sgd-'+encodeURIComponent([m.id,o.key,o.name_ch].join('|'));
    const jointId='sgj-'+id.slice(4);
    return '<article class="sg-row">'+
      '<div class="sg-item"><div class="sg-meta"><b>'+esc(m.front_id)+'</b> · '+hk(m.kickoff)+' · '+esc(m.same_game.version)+' · '+esc(o.key)+'</div>'+
      '<button type="button" class="text" data-sg-match="'+esc(m.id)+'">'+esc(label(m))+' ↗</button>'+
      '<div class="sg-desc">'+esc(o.name_ch).replaceAll(' &amp; ',' <em>＋</em> ')+'</div></div>'+
      '<div class="sg-price"><span>馬會組合賠率</span><strong>'+o.price.toFixed(2)+'</strong><span>'+(row.named?'有效注打和 ':'打和 ')+pct(1/o.price)+'</span></div>'+
      '<div class="sg-prob">'+lines.map(t=>drawLine(row,t)).join('')+'</div>'+
      '<div class="sg-outcome"><b class="'+(row.qualifies?'pass':'')+'">'+(row.half?'F34 觀望':row.advice)+'</b></div>'+
      (note?'<p class="sg-note">'+note+'</p>':'')+
      (paper?.button(row)||'')+(row.half&&paper?paper.button(row,'half'):'')+
      jointPanel(row,jointId,displays[jointId]??expand,paper)+
      '<details id="'+esc(id)+'"'+(row.named?' class="sg-player-detail"'+(displays[id]?' open':''):'')+'><summary>'+
      (compare?'同價比較與聯合機率':body?'拆解聯合機率':'報價資料')+' · '+hk(m.same_game.captured_at).slice(-5)+' 擷取</summary>'+
      body+'<p>香港時間 '+hk(m.same_game.captured_at)+' 擷取 · 最遲 '+hk(m.same_game.expires_at)+' 失效。'+
      (row.half?'預計 ROI ＝ 全中率 × 馬會組合賠率 − 1。':'每 $10 欄為模型平均淨盈虧。')+'</p></details></article>';
  }
  function archive(rows,settings,history) {
    const pane=$('sg-archive'),version=$('sg-version'),cut=$('sg-window'),box=$('sg-results');
    if(!pane||!version||!cut||!box) return ()=>({});
    const titles={'SG1-F1':'主要聯賽 · F1','SG1-F7':'擴充聯賽 · F7',
      'SG1-F19':'其他賽事 · F19','F26-F1':'球員入球 · F26','F27-F1':'球員入球 · F27',
      'F36-F1':'球員組合 · F36-F1',
      'F33-F1':'混合入球與角球 · F33-F1','F33-F7':'混合入球與角球 · F33-F7',
      'F34-F7':'擴充聯賽半場角球 · F34-F7'};
    const windows={first:'首次封存',t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘'};
    const menu=(node,map,values,preferred)=>{
      node.innerHTML=Object.keys(map).filter(k=>values.has(k)).map(k=>opt(k,map[k])).join('');
      if(values.has(preferred)) node.value=preferred;
    };
    const preferred=!settings.version&&root.PitchSGHistory?.first(history,rows);
    menu(version,titles,new Set(rows.map(r=>r.model)),settings.version||preferred?.model);
    let detail;
    pane.open=!!settings.expanded;
    pane.querySelector('.actions').hidden=!version.value;
    const fmt=x=>Number.isFinite(x)?x.toFixed(4):'—';
    function render(){
      const r=rows.find(x=>x.model===version.value&&x.horizon===cut.value);
      detail=root.PitchSGHistory?.mount($('sg-history'),history,{
        model:r?.model,cut:r?.horizon,saved:detail?.save()||settings.history});
      if(!r) {box.innerHTML='<p>此範圍尚未有符合時點的賽前封存。</p>';return;}
      const player=['F26-F1','F27-F1','F36-F1'].includes(r.model),binary=['F33-F1','F33-F7','F34-F7'].includes(r.model);
      const observe=player||binary||r.model==='SG1-F19';
      const metrics=['both','odds','sport'].map(k=>r.metrics.find(v=>v.rule===k)).filter(Boolean)
        .filter(x=>!observe||x.rule==='sport'||((binary||player)&&x.rule==='odds'));
      const advice=player?(r.model==='F36-F1'?'F36 按同線 F27 出勤估計調整入球歸屬。':'')+
        '球員模型按全中、落空及退款三種結果評分。已核實退款納入三態評分，待核及有爭議的組合不計。以馬會逐項派彩為準，零分鐘無法確定沒有後備上陣。':
        binary?(r.model==='F34-F7'?'F34 半場角球':'F33')+' 只按全中及落空兩種結果評分。正式退款及尚未核實的組合均排除，沒有選注或投注回報。':
        observe?'F19 只評估無賠率線的預測。':'候選門檻為該線預計 ROI 至少 +5%，雙線需同時達標。兩類統計有重疊，請分開比較。';
      box.innerHTML='<p><strong>'+r.matches+' 場 · '+r.targets+' 項有預測</strong>，其中 '+r.verified+
        ' 項已核實輸贏，'+r.refunds+' 項退款。'+(Number.isInteger(r.review)&&r.review>0?
        '另有 '+r.review+' 項賽果記錄有分歧，暫不計分或計入回報。':'')+
        (Number.isSafeInteger(r.legacy_unscored)&&r.legacy_unscored>0?
        '舊合計無法拆分，另有 '+r.legacy_unscored+' 項暫不計分或計入回報。':'')+
        (observe?'只作觀察，沒有入選回報。':
          r.frozen+' 場在封存時已鎖定篩選規則。較早紀錄只評估預測。')+'</p>'+
        '<div class="sg-scorecards">'+metrics.map(x=>'<div class="'+x.rule+'"><b>'+(labels[x.rule]||'雙線同選')+'</b>'+
          (observe?'':'<span>入選 '+x.selected+' · 已結 '+x.bets+' · 中 '+x.won+'</span>'+
          '<span>實際 ROI <strong>'+signed(x.roi)+'</strong> · 原預計 '+signed(x.avg_ev)+'</span>'+
          '<span>淨盈虧 '+(x.bets?money(x.profit*10):'—')+'（每項 $10）</span>')+
          ((binary&&x.n>r.verified)||(player&&x.n>r.verified+r.refunds)?'<span>核實數目不一致，暫不列評分。</span>':
           x.n?'<span>'+(player?'三態評分 ':'全部 ')+x.n+' 項 · 預測'+(player?'全中 ':' ')+pct(x.forecast)+' · 實中 '+pct(x.actual)+'</span>'+
          '<span>NLL '+fmt(x.nll)+' · Brier '+fmt(x.brier)+'</span>':
            x.rule==='both'?'':'<span>待核實賽果</span>')+'</div>').join('')+'</div>'+
        '<p>'+advice+(binary||player?'':' 未核實或全退的項目不計入投注 ROI。')+'各個時點分開統計。</p>';
    }
    function options(preferred) {
      menu(cut,windows,new Set(rows.filter(r=>r.model===version.value).map(r=>r.horizon)),preferred);render();
    }
    version.onchange=()=>options(cut.value);
    cut.onchange=render;
    options(settings.cut||preferred?.horizon);
    return ()=>({version:version.value,cut:cut.value,expanded:pane.open,history:detail?.save()});
  }
  function create(matches,open,settings={},history=[],events,controls) {
    const paper=root.PitchPaperSGA?.selector(controls);
    const fixture=$('sg-fixture'),filter=$('sg-filter'),sort=$('sg-order'),model=$('sg-model');
    const review=archive(history,settings,events);
    const list=$('sg-rows'), today=()=>Date.now();
    const games=matches.filter(m=>m.same_game?.offers?.length && Number.isFinite(date(m.kickoff)))
      .sort((a,b)=>date(a.kickoff)-date(b.kickoff));
    let page=settings.page||0, next=0;
    let lastFilter=settings[filter.id],drawn=false;
    const expanded=()=>Object.fromEntries([...list.querySelectorAll('.sg-joint,.sg-player-detail')].map(el=>[el.id,el.open]));
    fixture.innerHTML=opt('','全部場次')+games.map(m=>opt(m.id,[m.front_id,hk(m.kickoff),label(m)].filter(Boolean).join(' · '))).join('');
    if (![...filter.options].some(o=>o.value==='joint')) filter.insertAdjacentHTML('beforeend',opt('joint','F33 同價對照'));
    if (![...filter.options].some(o=>o.value==='half')) filter.insertAdjacentHTML('beforeend',opt('half','F34 半場角球'));
    if (![...model.options].some(o=>o.value==='F36')) model.insertAdjacentHTML('beforeend',opt('F36','F36 · 入球歸屬'));
    $('sg-model-choice').querySelector('span').textContent='展開組合可按馬會原價比較 F26、F27、F36。缺資料的版本及預測線留空。';
    filter.value='all';
    sort.value='date';
    model.value=games.some(m=>m.same_game.offers.some(o=>o.player_deep))?'F27':'F26';
    for (const el of [fixture,filter,sort,model]) {
      if (settings[el.id]!==undefined && [...el.options].some(o=>o.value===settings[el.id])) el.value=settings[el.id];
      el.onchange=()=>{page=0;draw();};
    }
    function draw() {
      const now=today(),rows=[];
      const displays=lastFilter===filter.value?(drawn?expanded():settings.jointDetails||{}):{};
      lastFilter=filter.value;
      drawn=true;
      next=Infinity;
      let stale=0,events=0;
      for (const m of games) {
        if (fixture.value&&String(m.id)!==fixture.value) continue;
        if (!timeOk(m,now)) { stale++;continue; }
        next=Math.min(next,date(m.expires_at),date(m.kickoff),date(m.same_game.expires_at),date(m.captured_at)+900000);
        const group=m.same_game.offers.map(o=>score(m,o,now,model.value)).filter(Boolean);
        for (const row of group) {
          next=Math.min(next,date(row.o.expires_at));
          for(const entry of Object.values(row.players)) next=Math.min(next,date(entry.source.expires_at));
        }
        if (group.length) {events++;rows.push(...group);}
      }
      const shown=rows.filter(r=>({both:r.qualifies,sport:r.pass.includes('sport'),odds:r.pass.includes('odds'),
        priced:r.complete,missing:!r.complete,joint:!!r.joint,half:!!r.half,
        player:r.named,two:(r.o.legs?.length||r.o.name_ch?.split(' & ').length)===2,
        three:(r.o.legs?.length||r.o.name_ch?.split(' & ').length)===3,all:true})[filter.value]);
      if (sort.value!=='date') {
        const key=sort.value;
        const val=r=>{
          if (filter.value!=='half') return (key==='both'||key==='chance'?r[key]:r.stats[key]?.ev)??-Infinity;
          // Never rank an F34 research pair using an SG1 value from the missing line.
          const {odds,sport}=r.half;
          if (key==='both'||key==='chance') {
            const k=key==='both'?'ev':'p';
            return odds&&sport?Math.min(odds[k],sport[k]):-Infinity;
          }
          return r.half[key]?.ev??-Infinity;
        };
        shown.sort((a,b)=>val(b)-val(a));
      }
      const pages=Math.ceil(shown.length/size);
      page=Math.max(0,Math.min(page,pages-1));
      const complete=rows.filter(t=>t.complete).length,good=rows.filter(t=>t.qualifies).length;
      const jointCount=rows.filter(t=>t.joint).length,halfCount=rows.filter(t=>t.half).length;
      $('sg-model-choice').hidden=!rows.some(t=>t.named&&(t.o.player||t.o.player_deep||t.o.player_joint))||
        ['sport','odds','both','joint','half'].includes(filter.value);
      filter.querySelector('[value="missing"]').textContent=halfCount?'缺少預測（不計 F34）':'缺少預測';
      filter.querySelector('[value="priced"]').textContent=halfCount?'有完整雙線（不計 F34）':'有完整雙線';
      $('sg-overview').innerHTML='<div><strong>'+events+'</strong> 場 · <strong>'+rows.length+'</strong> 組在售 · '+complete+
        ' 組有雙線'+(halfCount?'（不計 F34）':'')+'<br>雙線同選 <strong>'+good+'</strong> · 僅有賠率線達標 '+rows.filter(t=>t.pass.length===1&&t.pass[0]==='odds').length+
        ' · 僅無賠率線達標 '+rows.filter(t=>t.pass.length===1&&t.pass[0]==='sport').length+
        (stale?' · 已隱藏 '+stale+' 場過期報價':'')+
        (jointCount?'<br><button type="button" class="text" id="sg-joint-filter">'+
          (filter.value==='joint'?'顯示所有組合':'查看 '+jointCount+' 組 F33 同價對照')+'</button>':'')+
        (halfCount?'<br><button type="button" class="text" id="sg-half-filter">'+
          (filter.value==='half'?'顯示所有組合':'查看 '+halfCount+' 組 F34 半場角球')+'</button>':'')+'</div>'+
        '<p>按同一條半場至全場比賽路徑估計各關。預計 ROI 達 +5% 為單線達標，兩線均達標才列雙線候選。球員入球、跨入球與角球、F19 及 F34 只供參考。尚未驗證可獲利。</p>';
      for (const k of ['joint','half']) {
        const shortcut=$('sg-'+k+'-filter');
        if (shortcut) shortcut.onclick=()=>{filter.value=filter.value===k?'all':k;filter.onchange();};
      }
      paper?.clear();
      list.innerHTML=shown.slice(page*size,(page+1)*size).map(r=>detail(r,displays,filter.value==='joint',paper)).join('')||
        '<p class="blank">'+(rows.length?'沒有符合篩選的組合，請更改篩選條件。':'這個範圍暫無有效同場過關報價。可切換至全部賽事或稍後更新。')+'</p>';
      $('sg-pages').hidden=pages<=1;
      $('sg-page').textContent=(page+1)+' / '+pages+'　共 '+shown.length+' 組';
      $('sg-prev').disabled=page<=0;
      $('sg-next').disabled=page+1>=pages;
    }
    list.onclick=e=>{
      const button=e.target.closest('[data-psg]');
      if(button){void paper?.click(button);return;}
      const b=e.target.closest('[data-sg-match]');if (b) open(b.dataset.sgMatch);
    };
    for(const [id,n] of [['sg-prev',-1],['sg-next',1]]) $(id).onclick=()=>{
      page+=n;draw();$('offers').scrollIntoView({block:'start'});
    };
    return {draw,select(id){fixture.value=id||'';filter.value='all';sort.value='date';page=0;},
      check(){if(today()>=next)draw();},
      state(){return {...review(),page,jointDetails:drawn?expanded():settings.jointDetails||{},
        [filter.id]:filter.value,[fixture.id]:fixture.value,[sort.id]:sort.value,[model.id]:model.value};}};
  }
  root.PitchSameGame={create,score};
})(typeof window==='undefined'?globalThis:window);

;
/* HKJC AGS. One offered player is one observation. Never combine or renormalise players.
 * No network, timers, persistent storage, or conversion to a betting slip. */
;(function (global) {
  'use strict';
  const versions=['F27','F35'];
  const lines=['odds','sport'];
  const label={odds:'有賠率',sport:'無賠率',both:'雙線同選'};
  const times={first:'首次封存',t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘'};
  const pageSize=12;
  const ttl=15*60*1000;
  const finite=Number.isFinite;
  const count=x=>Number.isSafeInteger(x)&&x>=0;
  const prob=x=>finite(x)&&x>=0&&x<=1;
  const num=x=>count(x)?x.toLocaleString('en-US'):'—';
  const fixed=(x,n=2)=>finite(x)?x.toFixed(n):'—';
  const pct=x=>finite(x)&&finite(x*100)?fixed(x*100,x&&Math.abs(x)<.01?2:1)+'%':'—';
  const signed=x=>(finite(x)&&x>0?'+':'')+pct(x);
  const price=x=>Number.isInteger(x*100)||Math.abs(Math.round(x*100)-x*100)<1e-9?fixed(x):String(x);
  const text=x=>typeof x==='string'&&!!x.trim()&&!/[\x00-\x1f\x7f]/.test(x);
  const instant=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const option=(value,title)=>'<option value="'+esc(value)+'">'+esc(title)+'</option>';
  const normalize=s=>String(s).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\s.-]+/g,'');
  const id=m=>String(m.id);
  const nameKey=o=>[o.side,normalize(o.name_en),normalize(o.name_ch)];
  const frequency=xs=>{const table=new Map();for(const x of xs)table.set(x,1+(table.get(x)||0));return table;};
  const identity=o=>['H','A'].includes(o?.side)&&text(o.name_en)&&/\p{L}/u.test(o.name_en)&&
    (text(o.name_ch)||o.name_ch==='')&&!/AGS:/i.test(o.name_en+o.name_ch);
  function stats(x,quote) {
    if (!x||![x.win,x.loss,x.refund,x.appearance].every(prob)||!(finite(quote)&&quote>1)) return null;
    const sum=x.win+x.loss+x.refund;
    if (Math.abs(sum-1)>1e-8||Math.abs(x.appearance+x.refund-1)>1e-8||
        Math.abs(x.win+x.loss-x.appearance)>1e-8) return null;
    const a=x.appearance,w=x.win;
    // Public fields can be rounded to nine decimals. Check products rather than
    // dividing a tiny rounded probability and rejecting the original fair quote.
    if (a>1e-12 ? !prob(x.conditional)||Math.abs(x.conditional*a-w)>1e-8 : x.conditional!==null) return null;
    if (w>1e-12 ? !prob(x.conditional)||!finite(x.fair)||x.fair<1||
        Math.abs(x.conditional-1/x.fair)>1e-8||Math.abs(x.fair*w-a)>1e-8+6e-10*x.fair : x.fair!==null) return null;
    if (!finite(x.expected_goals)||x.expected_goals<0||x.expected_goals+1e-8<w) return null;
    if (['win_std','refund_std','conditional_std'].some(k=>!prob(x[k])||x[k]>.5)) return null;
    // AGS-1 compares gross returns on the frozen three-state distribution.
    const gross=(w/sum)*quote+x.refund/sum;
    if (!finite(gross)||!finite(gross*100)) return null;
    return {win:w,loss:x.loss,refund:x.refund,appearance:a,conditional:x.conditional,fair:x.fair,
      expected_goals:x.expected_goals,win_std:x.win_std,refund_std:x.refund_std,
      conditional_std:x.conditional_std,ev:gross-1,pass:gross>=1.05};
  }
  function clock(m,now) {
    const r=m?.ags;
    if (r?.source!=='HKJC'||r.market!=='AGS'||!Array.isArray(r.offers)) return null;
    const start=instant(m.captured_at),end=instant(m.expires_at),kick=instant(m.kickoff);
    const captured=instant(r.captured_at),expires=instant(r.expires_at);
    const stop=Math.min(end,kick,expires,start+ttl,captured+ttl);
    if (!(start<=captured&&captured<=now&&now<stop&&expires<=end&&expires<=kick&&expires<=start+ttl)) return null;
    const proof=instant(r.evidence?.captured_at),until=instant(r.evidence?.expires_at);
    const covered=['E0','英超'].includes(m.league)&&m.scope!=='other'&&m.group!=='extended';
    return {captured,expires,stop,evidence:covered&&captured<=proof&&proof<=now&&now<until&&until<=expires,
      expired:covered&&captured<=proof&&proof<until&&until<=now,proof,until};
  }
  function player(m,o,version,c) {
    if (!c||!identity(o)||!(instant(o.updated_at)<=c.captured&&instant(o.expires_at)===c.expires)||
        !(finite(o.price)&&o.price>1&&finite(o.price*100))) return null;
    const source=c.evidence&&o.models?.[version];
    const odds=stats(source?.odds,o.price),sport=stats(source?.sport,o.price);
    const both=!!(odds&&sport),pass=!!(odds?.pass&&sport?.pass);
    const decision=pass?'雙線同選':odds?.pass?'有賠率達標':sport?.pass?'無賠率達標':
      both?'觀望':odds||sport?'缺一線':'待核實';
    return {m,o,version,clock:c,key:JSON.stringify([id(m),...nameKey(o)]),starter:c.evidence&&o.starter===true,
      odds,sport,both,pass,decision};
  }
  function pool(m,version,now) {
    const c=clock(m,now);
    if (!c) return [];
    const offers=m.ags.offers.filter(identity);
    const key=o=>JSON.stringify(nameKey(o)),unique=frequency(offers.map(key));
    return offers.filter(o=>unique.get(key(o))===1).map(o=>player(m,o,version,c)).filter(Boolean);
  }

  function metric(k,x) {
    const title='<b>'+label[k]+'</b>';
    if (!x) return '<div class="ags-metric '+k+'">'+title+'<span class="ags-none">未有有效估算</span></div>';
    const cell=(name,value)=>'<span>'+name+'<strong>'+value+'</strong></span>';
    return '<div class="ags-metric '+k+'">'+title+cell('入球',pct(x.win))+cell('出場無入球',pct(x.loss))+
      cell('退款',pct(x.refund))+cell('公平賠率',fixed(x.fair))+cell('預計淨 ROI',signed(x.ev))+
      '<span class="ags-mobile-appearance">出場<strong>'+pct(x.appearance)+'</strong></span></div>';
  }
  function detail(k,x) {
    if (!x) return '';
    return '<div class="ags-law '+k+'"><b>'+label[k]+'</b>'+
      '<span>出場 '+pct(x.appearance)+' · 出場後入球 '+pct(x.conditional)+' · 預期入球 '+fixed(x.expected_goals,3)+'</span>'+
      '<span>不同訓練的標準差　入球 '+pct(x.win_std)+' · 退款 '+pct(x.refund_std)+
      ' · 出場後入球 '+pct(x.conditional_std)+'</span></div>';
  }
  function missingInfo(m,c) {
    if(c.evidence) return '';
    if(!['E0','英超'].includes(m.league)) return '這個聯賽尚未有球員入球模型。';
    if(m.ags?.gap==='expired') return '球員名單或賽程的核實資料已過 15 分鐘時限。';
    if(c.expired) return '這次球員身分核實已過期。';
    if(m.ags?.gap==='clock') return '未能核對英超名單或賽程的資料時間。';
    if(m.ags?.gap==='fixture') return '未能核對英超本輪賽程及球隊。';
    return '暫無有效球員資料。';
  }
  function card(row,format,expanded,index) {
    const {o,m,version,clock:c}=row;
    const has=row.sport||row.odds;
    const evidence=c.evidence?'球員資料於 '+format(m.ags.evidence.captured_at)+' 核實，最遲 '+
      format(new Date(Math.min(c.until,c.stop)).toISOString())+' 失效。':
      missingInfo(m,c)+'只顯示仍然有效的馬會報價。';
    return '<article class="ags-player">'+
      '<div class="ags-person"><strong>'+esc(o.name_ch||o.name_en)+'</strong>'+
      (o.name_ch?'<span lang="en">'+esc(o.name_en)+'</span>':'')+
      '<small>'+(row.starter?'已確認正選':'正選待核實')+'</small></div>'+
      '<div class="ags-quote"><small>馬會賠率</small><strong>'+price(o.price)+'</strong></div>'+
      '<div class="ags-probs">'+lines.map(k=>metric(k,row[k])).join('')+'</div>'+
      '<div class="ags-decision"><b>'+row.decision+'</b>'+
      (has&&index!=null?'<button type="button" class="text" data-ags-leg="'+index+'" aria-label="加入多場過關 · '+
        esc(o.name_ch||o.name_en)+' · '+version+'">＋ 多場過關</button>':'')+'</div>'+
      '<details data-player="'+esc(row.key)+'"'+(expanded?' open':'')+'><summary>'+
      (has?version+' · 出場與入球估算':'報價資料')+'</summary>'+
      lines.map(k=>detail(k,row[k])).join('')+
      (has?'<p>標準差只反映不同訓練之間的差異，未涵蓋球員識別、上陣及模型偏差。</p>':'')+
      '<p>'+evidence+' 馬會於 '+format(o.updated_at)+' 更新，'+format(m.ags.captured_at)+
      ' 擷取，最遲 '+format(new Date(c.stop).toISOString())+' 失效。時間為香港時間。</p></details></article>';
  }
  function scorecard(x,r) {
    const k=x.rule;
    const valid=hasCounts(x,['selected','bets','won','refunds','pending','review'])&&x.bets<=x.selected&&x.won<=x.bets;
    const returns=valid&&x.bets>0&&finite(x.roi)&&finite(x.profit)&&Math.abs(x.profit/x.bets-x.roi)<1e-7;
    const scores=k!=='both'&&count(x.n)&&x.n>0&&x.n<=r.verified+r.refunds&&
      [x.forecast,x.actual,x.forecast_refund,x.actual_refund].every(prob)&&
      finite(x.nll)&&x.nll>=0&&finite(x.brier)&&x.brier>=0&&x.brier<=2+1e-8;
    return '<section class="ags-score '+k+'"><b>'+label[k]+'</b>'+
      (valid?'<span>紙上入選 '+num(x.selected)+' · 已結 '+num(x.bets)+' · 中 '+num(x.won)+'</span>'+
        '<span>退款 '+num(x.refunds)+' · 待核 '+num(x.pending)+' · 待覆核 '+num(x.review)+'</span>':'<span>入選資料待核實</span>')+
      '<span>紙上 ROI <strong>'+(returns?signed(x.roi):'—')+'</strong> · 原估 '+(returns?signed(x.avg_ev):'—')+'</span>'+
      '<span>淨盈虧 '+(returns?fixed(x.profit)+' 單位':'—')+'</span>'+
      (scores?'<div>全部已核實 '+num(x.n)+' 項（含退款）</div>'+
        '<span>入球　預測 '+pct(x.forecast)+' · 實際 '+pct(x.actual)+'</span>'+
        '<span>退款　預測 '+pct(x.forecast_refund)+' · 實際 '+pct(x.actual_refund)+'</span>'+
        '<span>NLL '+fixed(x.nll,4)+' · Brier '+fixed(x.brier,4)+'</span>':
        k==='both'?'':'<div>待核實三態評分</div>')+'</section>';
  }
  const hasCounts=(x,fields)=>fields.every(k=>count(x[k]));
  function archive(box,forward,saved) {
    const rows=(Array.isArray(forward)?forward:[]).filter(r=>versions.includes(r?.model)&&
      Object.hasOwn(times,r.horizon)&&Array.isArray(r.metrics)&&hasCounts(r,['matches','verified','refunds','targets']));
    const version=box.querySelector('[data-ags="historyModel"]'),horizon=box.querySelector('[data-ags="horizon"]');
    const result=box.querySelector('.ags-results');
    box.open=!!saved.historyOpen;
    version.parentElement.hidden=!rows.length;
    const menu=(node,entries,initial)=>{
      node.innerHTML=entries.map(([k,t])=>option(k,t)).join('');
      if (entries.some(([k])=>k===initial)) node.value=initial;
    };
    menu(version,versions.filter(v=>rows.some(r=>r.model===v)).map(v=>[v,'球員入球 · '+v]),saved.historyModel);
    const draw=()=>{
      const group=rows.filter(r=>r.model===version.value&&r.horizon===horizon.value);
      if (group.length!==1) {
        result.innerHTML='<p>暫無可核實的賽前封存。當下報價不會補入過往紀錄。</p>';
        return;
      }
      const r=group[0];
      const cards=['both','odds','sport'].map(k=>r.metrics.filter(x=>x?.rule===k))
        .filter(a=>a.length===1).map(a=>scorecard(a[0],r)).join('');
      result.innerHTML='<p><strong>'+num(r.matches)+' 場 · '+num(r.offered)+' 項報價 · '+num(r.targets)+' 項有估算</strong>'+
        (count(r.frozen)?'　'+num(r.frozen)+' 場已鎖定紙上選項。':'')+
        '　核實勝負 '+num(r.verified)+' · 退款 '+num(r.refunds)+' · 待核 '+num(r.pending)+' · 待覆核 '+num(r.review)+'</p>'+
        '<div class="ags-scores">'+cards+'</div>'+
        '<p>按封存時的同版預測，每項紙上記一單位。雙線同選採兩線較低的預計回報，與單線紀錄重疊。'+
        '淨盈虧、紙上 ROI 和原估只計馬會已核實勝負。三態評分涵蓋該線全部已核實預測，包括正式退款。'+
        '各時點分開核算，未有賽果不作輸計。</p>';
    };
    const cuts=preferred=>{
      menu(horizon,Object.entries(times).filter(([k])=>rows.some(r=>r.horizon===k&&r.model===version.value)),preferred);
      draw();
    };
    version.onchange=()=>cuts(horizon.value);
    horizon.onchange=draw;
    cuts(saved.horizon);
    return ()=>({historyOpen:box.open,historyModel:version.value,horizon:horizon.value});
  }
  const markets={
    all:'所有球員',estimated:'有估算',raw:'純報價',starter:'已確認正選',both:'雙線同選',
    odds:'有賠率線達標',sport:'無賠率線達標',paired:'有完整雙線',missing:'未齊雙線'
  };
  const sorts={estimated:'有估算優先',date:'開賽時間',price:'馬會賠率由低至高',min:'雙線較低淨 ROI',odds:'有賠率淨 ROI',sport:'無賠率淨 ROI'};
  const selectBox=(key,title,items={})=>'<select data-ags="'+key+'" aria-label="'+title+'">'+
    Object.entries(items).map(([k,v])=>option(k,v)).join('')+'</select>';
  const shell='<div class="ags-shell">'+
    '<div class="panel-head"><h2>球員入球 <small>任何時間 · AGS</small></h2>'+
    selectBox('model','球員入球模型',{F27:'F27 · 出場與入球',F35:'F35 · 個人入球'})+'</div>'+
    '<div class="ags-tools">'+selectBox('fixture','球員入球場次')+
    selectBox('team','球隊篩選',{all:'主客兩隊',H:'主隊',A:'客隊'})+
    selectBox('filter','球員入球篩選',markets)+selectBox('order','球員入球排序',sorts)+
    '<input type="search" data-ags="search" placeholder="搜尋球員或球隊" aria-label="搜尋球員或球隊" autocomplete="off" maxlength="80">'+
    '</div><div class="ags-overview" role="status"></div><div class="agh-entry" hidden></div>'+
    '<div class="ags-notes"><p>只供觀察。每名球員獨立計算，可能多人入球。'+
    '預計淨 ROI 達 +5% 為紙上達標，兩線各自達標才列雙線同選。未驗證可獲利。</p>'+
    '<details><summary>出場、退款與公平賠率</summary>'+
    '<p>現時只為有足夠資料的英超球員估算。正選待核實不代表後備。歷史訓練以 FPL 正分鐘代表出場，可能漏計補時短暫入替。'+
    '未出場以退款估計，正式結果以馬會逐人派彩為準。</p>'+
    '<p>入球率是至少入一球的機率，已計及未必出場。公平賠率 ＝ 出場率 ÷ 入球率。預計淨 ROI ＝ 入球率 × 馬會賠率 ＋ 退款率 − 1。'+
    '無賠率線在預測完成後才用馬會報價試算。兩個模型及兩條線各自計算，沒有估算時留空。</p></details></div>'+
    '<div class="ags-list"></div><div class="ags-pages" hidden><button type="button" class="outline" data-ags="prev">上一頁</button>'+
    '<span></span><button type="button" class="outline" data-ags="next">下一頁</button></div>'+
    '<details class="agh-history" hidden></details>'+
    '<details class="ags-history"><summary>賽前封存與賽後核算</summary><div class="ags-history-tools">'+
    selectBox('historyModel','球員入球核算模型')+selectBox('horizon','球員入球核算時點')+
    '</div><div class="ags-results"></div></details></div>';
  function create({root,matches=[],pending=()=>true,stale=()=>false,hkTime,
      teamName=(m,k)=>m[k+'_ch']||m[k],forward=[],agsHistory,open=()=>{},addPlayer},saved={}) {
    saved=saved||{};
    const stamp=hkTime||((s)=>new Date(instant(s)+8*3600000).toISOString().slice(0,16).replace('T',' '));
    const format=s=>esc(stamp(s));
    const home=m=>teamName(m,'home')||'主隊',away=m=>teamName(m,'away')||'客隊';
    const name=m=>home(m)+' 對 '+away(m);
    const records=matches.filter(m=>m&&m.id!=null&&id(m)&&m.ags?.source==='HKJC'&&m.ags.market==='AGS'&&
      Array.isArray(m.ags.offers)&&m.ags.offers.length&&finite(instant(m.kickoff))&&pending(m));
    const ids=frequency(records.map(id));
    const games=records.filter(m=>ids.get(id(m))===1).sort((a,b)=>instant(a.kickoff)-instant(b.kickoff));
    root.innerHTML=shell;
    if (addPlayer) root.querySelector('.ags-notes details').insertAdjacentHTML('beforeend',
      '<p>不同場次的球員可自選混合過關，未出場獲退款的一關按一倍。每場只可選一項。球員入球僅供試算，未納入自動配搭。</p>');
    const get=selector=>root.querySelector(selector),control=key=>get('[data-ags="'+key+'"]');
    const list=get('.ags-list'),overview=get('.ags-overview'),pager=get('.ags-pages'),notes=get('.ags-notes details');
    const fixture=control('fixture'),model=control('model'),team=control('team'),order=control('order');
    const filter=control('filter'),search=control('search');
    const history=archive(get('.ags-history'),forward,saved);
    const receipt=global.PitchAGSHistory?.mount(get('.agh-history'),get('.agh-entry'),agsHistory,saved.receipt);
    const controls=[fixture,model,team,order,filter];
    const setFixture=key=>{
      const chosen=String(key??'');
      fixture.innerHTML=option('','全部場次')+games.map(m=>option(id(m),
        [m.front_id,stamp(m.kickoff).slice(5),name(m)].filter(Boolean).join(' · '))).join('')+
        (chosen&&!games.some(m=>id(m)===chosen)?option(chosen,'所選場次暫無報價'):'');
      fixture.value=chosen;
    };
    setFixture(saved.fixture);
    for (const el of controls) {
      const v=saved[el.dataset.ags];
      if ([...el.options].some(o=>o.value===v)) el.value=v;
      el.onchange=()=>{page=0;draw();};
    }
    notes.open=!!saved.notesOpen;
    search.value=typeof saved.search==='string'?saved.search.slice(0,80):'';
    search.oninput=()=>{page=0;draw();};
    let page=count(saved.page)?saved.page:0;
    let last=0,next=0,drawn=false,shownRows=[];
    const expanded=()=>drawn?[...list.querySelectorAll('details[open]')].map(n=>n.dataset.player):
      Array.isArray(saved.expanded)?saved.expanded:[];
    function draw() {
      const now=Date.now(),version=model.value,rows=[],names=normalize(search.value);
      const details=new Set(expanded());
      let skipped=0,available=false,hasModel=false;
      next=Infinity;
      last=now;
      drawn=true;
      for (const m of games) {
        const scoped=!fixture.value||id(m)===fixture.value;
        const valid=pending(m)&&!stale(m);
        const c=valid&&clock(m,now);
        if (!c) {
          if (scoped) skipped++;
          continue;
        }
        next=Math.min(next,c.stop,c.evidence?c.until:Infinity);
        if (!available&&c.evidence) available=pool(m,'F35',now).some(t=>t.sport||t.odds);
        if (!scoped) continue;
        for(const row of pool(m,version,now)) {
          if(row.odds||row.sport)hasModel=true;
          if (team.value!=='all'&&row.o.side!==team.value) continue;
          if (names&&!normalize([row.o.name_en,row.o.name_ch,row.o.side==='H'?home(m):away(m)].join(' ')).includes(names)) continue;
          rows.push(row);
        }
      }
      if(receipt){
        const current=fixture.value&&matches.find(m=>m&&id(m)===fixture.value);
        receipt.context(current?{front_id:current.front_id,kickoff:current.kickoff,model:version}:null,hasModel);
      }
      const newer=model.querySelector('option[value="F35"]');
      newer.disabled=!available;
      newer.textContent=available?'F35 · 個人入球':'F35 · 暫無估算';
      const estimated=r=>!!(r.odds||r.sport);
      const shown=rows.filter(r=>({all:true,estimated:estimated(r),raw:!estimated(r),starter:r.starter,
        both:r.pass,odds:r.odds?.pass,sport:r.sport?.pass,paired:r.both,missing:!r.both})[filter.value]);
      // Keep every valid unmodelled quote. Stable ties retain kickoff and source order.
      const rank=r=>order.value==='estimated'?Number(estimated(r)):order.value==='price'?-r.o.price:order.value==='min'?
        (r.both?Math.min(r.odds.ev,r.sport.ev):-Infinity):(r[order.value]?.ev??-Infinity);
      if (order.value!=='date') shown.sort((a,b)=>rank(b)-rank(a));
      const pages=Math.ceil(shown.length/pageSize);
      page=Math.max(0,Math.min(page,pages-1));
      const how=fn=>num(rows.filter(fn).length);
      overview.innerHTML='<div><strong>'+num(new Set(rows.map(t=>id(t.m))).size)+'</strong> 場 · <strong>'+num(rows.length)+
        '</strong> 項有效報價 · '+how(t=>t.starter)+' 人已確認正選</div><div>'+esc(version)+
        ' 有估算 '+how(estimated)+' · 純報價 '+how(t=>!estimated(t))+' · 雙線齊備 '+how(t=>t.both)+
        ' · 雙線同選 '+how(t=>t.pass)+' · 僅有賠率達標 '+how(t=>t.odds?.pass&&!t.sport?.pass)+
        ' · 僅無賠率達標 '+how(t=>t.sport?.pass&&!t.odds?.pass)+'</div>'+
        (skipped?'<div>已隱藏 '+num(skipped)+' 場失效或未核實的報價。</div>':'')+
        '<div>篩選後顯示 <strong>'+num(shown.length)+'</strong> 項</div>';
      const slice=shown.slice(page*pageSize,(page+1)*pageSize);
      shownRows=slice;
      let previous=null;
      list.innerHTML=slice.map((row,index)=>{
        const {m,o}=row;
        const heading=previous&&previous.m===m&&previous.o.side===o.side?'':'<div class="ags-club">'+
          '<span><b>'+(o.side==='H'?'主隊':'客隊')+'</b> '+esc(o.side==='H'?home(m):away(m))+'</span>'+
          '<span>'+esc(m.front_id)+' · '+format(m.kickoff)+' HKT</span>'+
          '<button type="button" class="text" data-game="'+esc(id(m))+'">'+esc(name(m))+' ↗</button></div>'+
          (!row.clock.evidence?'<p class="ags-gap">'+missingInfo(m,row.clock)+'保留報價，暫停機率與回報試算。</p>':'');
        previous=row;
        return heading+card(row,format,details.has(row.key),addPlayer?index:null);
      }).join('')||'<p class="blank">'+(rows.length||search.value||team.value!=='all'?
        '沒有符合篩選的球員。可調整場次、球隊或關鍵字。':'暫無有效的球員入球報價。')+'</p>';
      pager.hidden=pages<=1;
      pager.querySelector('span').textContent=(page+1)+' / '+pages+'　共 '+shown.length+' 項';
      control('prev').disabled=page===0;
      control('next').disabled=page+1>=pages;
    }
    for (const [key,shift] of [['prev',-1],['next',1]]) control(key).onclick=()=>{
      page+=shift;draw();root.scrollIntoView({block:'start'});
    };
    list.onclick=event=>{
      const add=event.target.closest('button[data-ags-leg]');
      if (add&&addPlayer) {
        const r=shownRows[Number(add.dataset.agsLeg)];
        if (r&&r.version===model.value&&pending(r.m)&&!stale(r.m)&&
            pool(r.m,r.version,Date.now()).some(item=>item.o===r.o&&(item.sport||item.odds))&&
            addPlayer(r.m.id,r.o,r.version)) return;
        draw();
        const note=document.createElement('div');
        note.className='ags-alert';
        note.setAttribute('role','status');
        note.textContent='未能加入，請核對報價和已選場次。';
        if (add.isConnected) add.after(note);
        else (list.querySelector('[data-ags-leg="'+Number(add.dataset.agsLeg)+'"]')?.parentElement||overview).append(note);
        return;
      }
      const b=event.target.closest('button[data-game]');
      if (!b) return;
      const m=games.find(x=>id(x)===b.dataset.game);
      if(m&&pending(m)&&!stale(m)&&clock(m,Date.now())) open(m.id);
      else draw();
    };
    return {
      draw,
      select(matchId) {
        setFixture(matchId);
        team.value='all';order.value='estimated';filter.value='all';search.value='';page=0;
        draw();
      },
      check(){if (Date.now()>=next||Date.now()<last) draw();},
      save(){return {...history(),receipt:receipt?.save(),page,notesOpen:notes.open,expanded:expanded(),search:search.value,
        ...Object.fromEntries(controls.map(el=>[el.dataset.ags,el.value]))};}
    };
  }
  create.pool=pool;
  global.PitchScorers=create;
  if (typeof module==='object'&&module.exports) module.exports={stats,clock,pool};
})(typeof window==='undefined'?globalThis:window);

;
// AC1 only reads the published paper ledger. There is no link to the private bet builder.
(() => {
  'use strict';
  const instances = new WeakMap();
  const versions = {F1:'F1 · 五大聯賽', F7:'F7 · 擴充聯賽'};
  const policies = {both:'雙線達標', sport:'無賠率', odds:'有賠率'};
  const formulas = {'2x1':'2 串 1','3x1':'3 串 1','3x4':'3 串 4'};
  const stages = {pending:'待核對',review:'賽果爭議',settled:'已核算',void:'全票退款',unresolved:'未能核實'};
  const results = {win:'全贏',half_win:'半贏',push:'退回本金',half_loss:'半輸',loss:'全輸',void:'退款',review:'賽果爭議'};
  const markets = {
    HAD:'主客和',FHA:'半場主客和',HHA:'讓球主客和',HDC:'讓球',FHH:'半場讓球',
    CRS:'波膽',FCS:'半場波膽',TTG:'總入球',HFT:'半全場',FTS:'第一隊入球',OOE:'入球單雙',
    HIL:'入球大細',FHL:'半場入球大細',HLH:'主隊入球大細',HLA:'客隊入球大細',
    FLH:'半場主隊入球大細',FLA:'半場客隊入球大細',CHL:'角球大細',FCH:'半場角球大細',
    CHD:'角球讓球',FHC:'半場角球讓球',CHH:'主隊角球大細',CHA:'客隊角球大細',
    CFH:'半場主隊角球大細',CFA:'半場客隊角球大細'
  };
  const sides = {H:'主勝',A:'客勝',D:'和局',O:'大',U:'細',HO0:'主其他 · 客無入球',
    HO1:'主其他 · 客有入球',AO0:'客其他 · 主無入球',AO1:'客其他 · 主有入球',DO:'其他和局'};
  const finite = Number.isFinite;
  const esc = x => String(x ?? '—').replace(/[&<>"']/g,c=>({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const pick = (map,k,fallback) => Object.hasOwn(map,k)?map[k]:fallback;
  const count = n => finite(n)?n.toLocaleString('en-US'):'—';
  const signed = n => n>0?'+'+n:String(n).replace('-','−');
  const pct = (n,sign=false) => finite(n)?(sign&&n>0?'+':'')+(100*n).toFixed(2).replace('-','−')+'%':'—';
  const points = n => finite(n)?(n>0?'+':'')+(100*n).toFixed(2).replace('-','−')+' 個百分點':'—';
  const money = n => finite(n)?(n<0?'−':'')+'HK$'+Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:2}):'—';
  const price = n => finite(n)?n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6}):'—';
  const time = (iso,short=false) => {
    if (typeof iso!=='string'||!/(Z|[+-]\d{2}:\d{2})$/.test(iso)||!finite(Date.parse(iso))) return '—';
    return new Date(Date.parse(iso)+8*3600000).toISOString().slice(short?5:0,short?16:19).replace('T',' ');
  };
  const note = text => '<p class="ac-note">'+esc(text)+'</p>';
  const array = v => Array.isArray(v)?v.filter(x=>x&&typeof x==='object'):[];
  function legName({market,side}) {
    const [kind,line] = String(market||'').split(':');
    const label = pick(markets,kind,kind);
    const team = {H:'主隊',A:'客隊',N:'無入球'};
    const result = {H:'主',D:'和',A:'客'};
    const h = Number(line);
    if (['HDC','CHD','FHH','FHC'].includes(kind) && finite(h) && ['H','A'].includes(side))
      return label+' · '+team[side]+' '+signed(side==='A'?-h:h);
    if (kind==='HFT' && /^[HDA]{2}$/.test(side)) return label+' · '+result[side[0]]+'／'+result[side[1]];
    if (kind==='OOE') return label+' · '+pick({O:'單',E:'雙'},side,side);
    if (kind==='FTS') return label+' · '+pick(team,side,side);
    if (kind==='TTG') return label+' · '+(side==='7+'?'7 球或以上':side+' 球');
    const mark = kind==='HHA' && finite(h)?'（主 '+signed(h)+'）':line?' '+line:'';
    return label+mark+' · '+pick(sides,side,side);
  }
  const metrics = (pairs,cls='') => '<dl class="ac-stats '+cls+'">'+pairs.map(([k,v])=>
    '<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';

  function choices(key,label,items,current) {
    return '<div class="seg" role="group" aria-label="'+label+'">'+Object.entries(items).map(([code,name])=>
      '<button type="button" data-ac="'+key+'" data-value="'+code+'" aria-pressed="'+(current===code)+'">'+name+'</button>').join('')+'</div>';
  }
  function probabilities(values,scope,rule=values?.policy) {
    const headers = ['盈利機率','全失機率','預計淨 ROI'];
    return '<div class="ac-probs" role="group" aria-label="'+esc(scope)+'">'+
      ['sport','odds'].filter(line=>rule==='both' || rule===line).map(line=>{
        const v = values?.[line];
        const missing = !v || ![v.p_profit,v.p_wipeout,v.ev].some(finite);
        return '<div class="ac-line ac-'+line+'"><b>'+policies[line]+'</b>'+
          (missing?'<span>此線未有預測</span>':metrics([[headers[0],pct(v.p_profit)],[headers[1],pct(v.p_wipeout)],[headers[2],pct(v.ev,true)]]))+
          '</div>';
      }).join('')+'</div>';
  }
  function legs(ticket) {
    return '<ol class="ac-legs">'+array(ticket.legs).map((leg,i)=>{
      const teams = [leg.home_ch,leg.away_ch].filter(Boolean).join(' 對 ');
      const event = [leg.front_id,time(leg.kickoff,true)].filter(Boolean).join(' · ');
      return '<li><span class="ac-index">'+(i+1)+'</span><div><small>'+esc(event)+'</small>'+
        (teams?'<b>'+esc(teams)+'</b>':'')+'<span>'+esc(legName(leg))+'</span></div>'+
        '<div class="ac-price"><b>'+price(leg.price)+'</b><small'+(leg.outcome==='review'?' class="ac-review"':'')+'>'+
        esc(pick(results,leg.outcome,'待核對'))+'</small></div></li>';
    }).join('')+'</ol>';
  }
  function mostRecent(latest,coverage,ticket,formula) {
    if (!latest) return '<div class="ac-empty">未收到已鎖定的每日預設組合。</div>';
    const review = ticket?.status==='review'||array(ticket?.legs).some(leg=>leg.outcome==='review');
    const status = review?'review':ticket?.status;
    const title = '<div class="ac-subhead"><h3>最近鎖定 · '+esc(latest.day)+'</h3>'+
      (ticket?'<span class="badge'+(review?' ac-review':'')+'">'+esc(pick(stages,status,'狀態未明'))+'</span>':'')+'</div>'+
      (review?'<p class="ac-hold" role="status">有賽果爭議，整票暫停核算。所有子注和同票單注對照均不計入實績。以下機率及預計淨 ROI 沿用封存時的估算。</p>':'');
    const stamp = note('香港時間 · 預測完成 '+time(latest.generated)+'，封存確認 '+time(latest.archived_at)+'，正式鎖定 '+time(latest.registered_at)+'。');
    const flow = coverage?metrics([['總場數',count(coverage.fixtures)],['有報價',count(coverage.priced)],
      ['可估算',count(coverage.eligible)],['達標',count(coverage.candidates)],['已採用',count(coverage.selected)]],'ac-flow'):'';
    if (!ticket || array(ticket.legs).length!==Number(formula[0])) {
      const needed = formula==='2x1'?2:3;
      const reason = !coverage?'當日沒有這組選法的封存資料。':
        coverage.capped?.includes(formula)?'預計最高派彩超出上限，未有組票。':
        coverage.candidates<needed?'只有 '+count(coverage.candidates)+' 場達標，未滿 '+needed+' 場。':
        '當日未有這個過關方式的完整封存票。';
      return title+flow+'<div class="ac-empty">'+esc(reason)+'</div>'+stamp;
    }
    const done = status==='settled'||status==='void';
    const amounts = metrics([['模擬本金',money(ticket.stake)],['最高派彩',money(ticket.max_payout)],
      ['核算派彩',done?money(ticket.payout):'—'],['核算盈虧',done?money(ticket.profit):'—']],'ac-cash');
    const actual = status==='settled' && finite(ticket.profit) && ticket.stake>0 ?
      note('本票過關淨 ROI '+pct(ticket.profit/ticket.stake,true)+'，相同選項單注淨 ROI '+pct(ticket.singles_roi,true)+'。'):'';
    return title+flow+note('已採用場數包括此選法的所有過關方式。以下為 '+formulas[formula]+' 的賽前封存價及核對狀態。')+
      '<div class="ac-ticket"><div>'+legs(ticket)+'</div><div>'+amounts+
      probabilities(ticket,'最近鎖定的預測')+'</div></div>'+actual+stamp;
  }

  function cumulative(all,rule,formula) {
    if (!all.length) return '';
    const headers = ['方式','鎖定票數','待核','爭議','已結算','單注淨 ROI','過關淨 ROI','回報差','盈利票率','全失票率'];
    function reconciled(q) {
      const values = [q.pending,q.review??0,q.bets,q.void,q.unresolved];
      return values.every(n=>Number.isInteger(n)&&n>=0)&&values.reduce((a,b)=>a+b,0)===q.selected;
    }
    const rows = Object.entries(formulas).map(([k,name])=>{
      const row = all.find(x=>x.formula===k);
      if (!row) return '';
      const n = row.bets>0 && reconciled(row);
      const values = [count(row.selected),count(row.pending),count(row.review),count(row.bets),n?pct(row.singles_roi,true):'—',
        n?pct(row.roi,true):'—',n?points(row.delta):'—',n?pct(row.hit):'—',n?pct(row.wipeout):'—'];
      return '<tr'+(formula===k?' class="outcome"':'')+'><th scope="row">'+name+'</th>'+
        values.map((v,i)=>'<td data-label="'+headers[i+1]+'"'+(i===2&&row.review>0?' class="ac-review"':'')+'>'+esc(v)+'</td>').join('')+'</tr>';
    }).join('');
    const selected = all.find(q=>q.formula===formula);
    let detail = '';
    if (selected) {
      const q = selected;
      detail = '<h4>'+formulas[formula]+' · 結算明細</h4>'+
        note('共 '+count(q.days)+' 日，場次不足 '+count(q.insufficient)+' 日，超派彩上限 '+count(q.capped)+
          ' 日，全票退款 '+count(q.void)+' 票，未能核實 '+count(q.unresolved)+' 票。')+
        (!reconciled(q)?note('票數未能對上，暫不顯示回報及比率。'):
          q.bets>0?'<div class="ac-audit">'+metrics([['結算票數',count(q.bets)],['計入子注',count(q.subbets)],
          ['累計本金',money(q.stake)],['累計盈虧',money(q.profit)]],'ac-cash')+
          probabilities(q.models,'已結算組合在鎖定時的平均預測',rule)+'</div>'+
          note('上列預測是同一批已結算模擬票在鎖定時的平均估算。場次間假設獨立，樣本少時實績可大幅波動。'):
          note('未有完整結算票，暫不計算 ROI。'));
    }
    return '<div class="ac-history"><h3>累計核算 · 相同選項單注對照</h3>'+
      note('每種方式每日最多一票。各行可能重複使用同一場比賽，請勿相加。回報差為過關減相同選項逐場單注的淨 ROI。')+
      note('盈虧、ROI、盈利及全失票率只計已結算票。待核與爭議分開列出，均不計入分母。'+
        (all.some(q=>q.review==null)?'舊資料未分列爭議票，以「—」表示。':''))+
      '<div class="tablewrap ac-table" tabindex="0" role="region" aria-label="累計過關表現"><table><thead><tr>'+
      headers.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+detail+'</div>';
  }

  function instructions(summary,open) {
    const unit = money(summary?.unit??200);
    return '<details id="ac-method"'+(open?' open':'')+'><summary>鎖定及核算方法</summary>'+
      note('香港時間每日凌晨零時至上午 11 時前，只鎖定首份已確認封存的有效完整批次。賽事由當日中午 12 時起，至翌日中午 12 時前開賽。鎖定後不會按新價格更換。')+
      note('F1 與 F7 分開。每場最多取一項，每項及整票預計淨回報均須達 '+pct(summary?.threshold??0.05)+'。先按全贏機率，再按預計淨回報排序。雙線達標須兩邊都過門檻，排序時兩項指標各取較低值。兩關取首兩場，三關取首三場。多盤篩選可能高估回報。')+
      note('每注 '+unit+'，3 串 4 包括三組 2 串 1 及一組 3 串 1。跨場預測假設各場獨立。盈利指派彩高於本金，全失指零派彩。馬會掛牌價未經受注或成交核證。')+
      note('退款一關按 1 倍，半贏及半輸按分注核算，每個子注派彩四捨五入至一角再相加。末關開賽後七日仍欠賽果會列為未能核實。若任何一關有爭議，整票優先列為爭議。全票退款、待核對、爭議及未能核實均不計入 ROI。')+
      (summary?.first_registered_at?note('首次封存確認 '+time(summary.first_archived_at)+'，首次正式鎖定 '+time(summary.first_registered_at)+'（香港時間）。'):'')+
      '</details>';
  }

  function render(el,state) {
    const data = state.summary;
    const latest = data?.latest;
    const hasRecords = !!latest?.day || data?.days>0;
    const {version,policy,formula} = state;
    const belongs = t=>t.version===version && t.policy===policy;
    const group = array(data?.rows).filter(belongs);
    const coverage = array(latest?.coverage).find(belongs);
    const ticket = array(latest?.tickets).find(t=>belongs(t) && t.formula===formula);
    const stamp = hasRecords?'已鎖定 '+count(data.days)+' 日':'等待首次鎖定';
    const board = hasRecords ?
      '<div class="ac-controls">'+choices('version','過關模型組',versions,version)+
      choices('policy','預設組合選法',policies,policy)+choices('formula','過關方式',formulas,formula)+'</div>'+
      mostRecent(latest,coverage,ticket,formula)+cumulative(group,policy,formula):
      note('暫無已鎖定模擬票。香港時間每日零時至上午 11 時前，等候首份有效完整封存，用於當日中午至翌日中午前開賽的場次。');
    const body = '<div class="ac-report card"><div class="panel-head"><h2>每日預設多場過關 <small>AC1</small></h2>'+
      '<span class="count">'+stamp+'</span></div>'+
      '<p class="ac-disclosure">只核算系統預設的賽前模擬票。私人自選由這部裝置獨立核算，不會上傳或納入報告，系統不會下注。</p>'+board;
    const signature = body+instructions(data,false);
    if (signature===state.body && el.firstElementChild) return;
    const focus = el.contains(document.activeElement)?document.activeElement:null;
    const method = el.querySelector('#ac-method');
    const prev = el.querySelector('.ac-table')?.scrollLeft || 0;
    el.innerHTML = body+instructions(data,method?.open)+'</div>';
    state.body = signature;
    const table = el.querySelector('.ac-table');
    if (table) table.scrollLeft=prev;
    if (focus) {
      const button = [...el.querySelectorAll('[data-ac]')].find(b=>b.dataset.ac===focus.dataset.ac &&
        b.dataset.value===focus.dataset.value);
      (button || (focus.tagName==='SUMMARY'?el.querySelector('summary'):table))?.focus({preventScroll:true});
    }
  }

  // Repeated calls preserve the active version, selection rule and formula.
  function create(el,summary) {
    if (!el) return;
    let api = instances.get(el);
    if (!api) {
      const state = {version:'F1',policy:'both',formula:'2x1'};
      function update(input) {
        state.summary=input?.schema==='AC1'?input:null;
        render(el,state);
        el.hidden=false;
      }
      function choose(event) {
        const button=event.target.closest('button[data-ac]');
        if (!button) return;
        const {ac,value}=button.dataset;
        const values=pick({version:versions,policy:policies,formula:formulas},ac,null);
        if (!values || !Object.hasOwn(values,value)) return;
        state[ac]=value;
        render(el,state);
      }
      el.addEventListener('click',choose);
      api={update,destroy() {
        el.removeEventListener('click',choose);
        instances.delete(el);
        state.summary=null;
        state.body='';
        el.replaceChildren();
        el.hidden=true;
      }};
      instances.set(el,api);
    }
    api.update(summary);
    return api;
  }
  window.PitchAccReview = {create};
})();

;
/* HKJC football pre-match cross-fixture all-ups.
 * No clock, account, network, state or DOM access. Pass the quote check time.
 */
(function (root, init) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = init();
  else root.PitchAccumulator = init();
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';

  const grades = ['win', 'half_win', 'push', 'half_loss', 'loss'];
  const handicaps = new Set(['HDC', 'FHH', 'CHD', 'FHC']);
  const totals = new Set('HIL FHL CHL FCH HLH HLA FLH FLA CHH CHA CFH CFA'.split(' '));
  const had = ['H', 'D', 'A'];
  const scores = ['HO0', 'HO1', 'AO0', 'AO1', 'DO'];
  for (let h=0; h<=5; ++h) for (let a=0; a<=5; ++a)
    if (Math.min(h,a)<=2 || h===3 && a===3) scores.push(h+':'+a);
  const simple = {
    HAD:had, FHA:had, FTS:['H','A','N'], HFT:had.flatMap(h=>had.map(a=>h+a)),
    TTG:['0','1','2','3','4','5','6','7+'], OOE:['O','E'], CRS:scores, FCS:scores
  };
  const object = x => !!x && typeof x==='object' && !Array.isArray(x);
  const prob = x => Number.isFinite(x) && x>=0 && x<=1;
  const sum = xs => xs.reduce((a,b)=>a+b,0);
  const maxAge = 15*60000;
  const threshold = 0.05;
  const stakeLimit = 50000, dailyLimit = 500000;
  const cap = n => n>=6 ? 10000000 : 5000000;
  const time = t => typeof t==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(t) ? Date.parse(t) : NaN;

  function sides(market) {
    if (typeof market!=='string') return [];
    if (Object.hasOwn(simple,market)) return simple[market].slice();
    const parts = /^([A-Z]+):(-?\d+(?:\.(?:25|5|75))?)$/.exec(market);
    if (!parts) return [];
    const [,code,s] = parts, x = Number(s);
    if (String(x)!==s || Math.abs(x)>100) return [];
    if (code==='HHA' && Number.isInteger(x)) return had.slice();
    if (handicaps.has(code)) return ['H','A'];
    return totals.has(code) && x>=0 ? ['O','U'] : [];
  }
  function supports(market, side) {
    // No fixed AGS book. The home and away players can both score.
    if (market==='AGS') return side===undefined || side==='H' || side==='A';
    const keys = sides(market);
    return side===undefined ? keys.length>0 : keys.includes(side);
  }
  function validPrice(q) {
    if (!Number.isFinite(q) || q<=1) return false;
    const u = Math.round(q*1e6);
    return Number.isSafeInteger(u) && u>1e6 && Math.abs(u/1e6-q)<=4*Number.EPSILON*q;
  }
  function complete(keys, book) {
    return keys.length>0 && object(book) && Object.keys(book).length===keys.length &&
      keys.every(k=>Object.hasOwn(book,k));
  }
  function validBook(market, prices) {
    const keys = sides(market);
    return complete(keys, prices) && keys.every(k=>validPrice(prices[k]));
  }

  // Integer scores imply at most one possible partial grade on a fixed side.
  // Its direction reverses for away/under and for handicaps vs totals.
  function middle(market, side) {
    if (market==='AGS') return 'push'; // one-times return in payoutTable only
    const [code,raw] = market.split(':');
    if (!handicaps.has(code) && !totals.has(code)) return null;
    const q = Number(raw)*4*(side==='H' || side==='U' ? 1 : -1);
    return ['push','half_win',null,'half_loss'][(q%4+4)%4];
  }
  function vector(market, side, value) {
    if (market==='AGS') {
      const keys=['win','loss','refund'];
      if (!complete(keys,value) || !keys.every(k=>prob(value[k]))) return null;
      const total=sum(keys.map(k=>value[k]));
      if (Math.abs(total-1)>1e-8) return null;
      return [value.win/total,0,value.refund/total,0,value.loss/total];
    }
    const mid = middle(market,side);
    const g = value?.grades ?? value;
    if (object(g) && (Object.hasOwn(g,'win') || value?.grades!==undefined)) {
      const code = market.split(':')[0];
      if (!handicaps.has(code) && !totals.has(code)) return null;
      if (!grades.every(k=>prob(g[k]) && (k==='win' || k==='loss' || k===mid || g[k]===0))) return null;
      const total = sum(grades.map(k=>g[k]));
      if (Math.abs(total-1)>1e-6) return null;
      return grades.map(k=>g[k]/total);
    }
    const p = object(value) ? value.p : value;
    return !mid && prob(p) ? [p,0,0,0,1-p] : null;
  }
  function validProbabilities(market, dist) {
    const keys = sides(market);
    if (!complete(keys,dist)) return false;
    const rows = keys.map(k=>vector(market,k,dist[k]));
    if (rows.some(row=>!row)) return false;
    if (keys.length===2) return rows[0].every((p,i)=>Math.abs(p-rows[1][4-i])<=1e-6);
    return Math.abs(sum(rows.map(row=>row[0]))-1)<=1e-6;
  }

  // Each digit specifies a subset size included in the official system.
  // For instance 3x4 is 23 (three doubles and one treble), not four trebles.
  const systems = {
    2:['2','12'],
    3:['3','2','23','12','123'],
    4:['4','3','34','2','12','234','123','1234'],
    5:['5','4','45','2','12','345','23','123','2345','1234','12345'],
    6:['6','5','56','2','3','12','456','23','123','3456','234','1234','23456','12345','123456'],
    7:['7','6','67','5','4','234567','1234567'],
    8:['8','7','78','6','5','4','2345678','12345678']
  };
  function choose(n,k) {
    let x=1;
    for (let i=1;i<=k;++i) x=x*(n+1-i)/i;
    return x;
  }
  const formulas = new Map();
  for (const [count,systemsForCount] of Object.entries(systems)) {
    const n = Number(count);
    for (const s of systemsForCount) {
      const sizes = [...s].map(Number);
      const bets = sum(sizes.map(k=>choose(n,k)));
      formulas.set(n+'x'+bets, {n, sizes, bets});
    }
  }
  function limits(legs) {
    const rows = Array.isArray(legs) ? legs : [];
    const codes = rows.map(l=>String(l?.market).split(':')[0]);
    const maxLegs = codes.some(c=>['CRS','FCS','HFT'].includes(c)) ? 6 : 8;
    const minStake = codes.some(c=>c==='HDC' || c==='FHH') ? 200 : 10;
    const singles = rows.every(l=>l?.single===true);
    const list = [];
    if (rows.length<=maxLegs) for (const [key,info] of formulas)
      if (info.n===rows.length && (singles || !info.sizes.includes(1))) list.push(key);
    return {minStake,maxStake:stakeLimit,maxLegs,formulas:list,payoutLimit:cap(rows.length)};
  }

  // Decimal odds have at most six places. An extra factor of two represents
  // the split stake exactly. Round each complete sub-bet once, to HK$0.10.
  const scale = 2000000n;
  const denominators = Array.from({length:9},(_,i)=>scale**BigInt(i));
  function factor(price,outcome) {
    const win = 2n*BigInt(Math.round(price*1e6));
    switch (outcome) {
      case 'win': return win;
      case 'half_win': return (win+scale)/2n;
      case 'push': case 'void': case 'refund': return scale;
      case 'half_loss': return scale/2n;
      case 'loss': return 0n;
    }
  }
  const roundTenths = (amount,k) => (amount+denominators[k]/2n)/denominators[k];

  // Sum all winning combinations on a known result or on the all-win path.
  function cash(factors,unit,sizes) {
    let total = 0n, over = false;
    function visit(i,size,amount) {
      if (i===factors.length) {
        if (!sizes.includes(size)) return;
        const value = roundTenths(amount,size);
        if (amount>BigInt(cap(size)*10)*denominators[size]) over=true;
        total+=value;
        return;
      }
      visit(i+1,size,amount);
      if (factors[i]) visit(i+1,size+1,amount*factors[i]);
    }
    visit(0,0,BigInt(unit*10));
    return {payout:total<=BigInt(Number.MAX_SAFE_INTEGER) ? Number(total)/10 : null,over};
  }

  // Index each independent event by loss=0, full win=1, and if applicable
  // a partial grade=2. Each sub-bet's payoff is initially written once with
  // its omitted legs at 0. Sum over omitted legs to obtain the whole ticket
  // on every joint outcome. This preserves shared results across sub-bets.
  function payoutTable(legs,unit,sizes) {
    const axes = legs.map(l=>{
      const mid = middle(l.market,l.side);
      const values = [0n,factor(l.price,'win')];
      if (mid) values.push(factor(l.price,mid));
      return {mid,values};
    });
    let cells=1;
    for (const a of axes) {a.stride=cells; cells*=a.values.length;}
    const tenths = new Float64Array(cells);
    function fill(i,pos,size,amount) {
      if (i===axes.length) {
        if (sizes.includes(size)) tenths[pos]=Number(roundTenths(amount,size));
        return;
      }
      const a=axes[i];
      fill(i+1,pos,size,amount);
      for (let j=1;j<a.values.length;++j) fill(i+1,pos+j*a.stride,size+1,amount*a.values[j]);
    }
    fill(0,0,0,BigInt(unit*10));
    for (const {stride,values} of axes) {
      const width = stride*values.length;
      for (let i=0;i<cells;i+=width) for (let base=i;base<i+stride;++base)
        for (let j=1;j<values.length;++j) tenths[base+j*stride]+=tenths[base];
    }
    return {axes,tenths};
  }

  function analyse(legs,line,table,stake,trial,drop=0) {
    const vectors = legs.map(l=>vector(l.market,l.side,l[line]));
    if (vectors.some(v=>!v)) return null;
    const {axes,tenths}=table;
    const weights = new Float64Array(tenths.length);
    weights[0]=1;
    let fullWin=1;
    for (let i=0;i<axes.length;++i) {
      const {mid,stride}=axes[i], v=vectors[i];
      // Adverse scenario only. vector() returns a private normalised copy.
      // Leave half grades and refunds untouched, even for tiny scorer odds.
      const moved=Math.min(drop,v[0]);
      v[0]-=moved;
      v[4]+=moved;
      fullWin*=v[0];
      for (let j=0;j<stride;++j) {
        const p=weights[j];
        weights[j+stride]=p*v[0];
        if (mid) weights[j+2*stride]=p*v[grades.indexOf(mid)];
        weights[j]=p*v[4];
      }
    }
    const outcomes = new Map();
    for (let i=0;i<weights.length;++i) if (weights[i]>0)
      outcomes.set(tenths[i],(outcomes.get(tenths[i])||0)+weights[i]);
    const total = sum([...outcomes.values()]);
    const distribution = [...outcomes].sort((a,b)=>a[0]-b[0])
      .map(([t,p])=>({p:p/total,payout:t/10}));
    let profit=0,even=0,loss=0,expectedPayout=0;
    for (const {p,payout} of distribution) {
      if (payout>stake) profit+=p;
      else if (payout===stake) even+=p;
      else loss+=p;
      expectedPayout+=p*payout;
    }
    const expectedProfit=expectedPayout-stake, roi=expectedProfit/stake;
    return {fullWin,profit,even,loss,wipeout:(outcomes.get(0)||0)/total,expectedPayout,expectedProfit,
      roi,qualifies:!trial && roi>=threshold-1e-12,distribution};
  }

  function check(legs,options) {
    const spec=limits(legs);
    const out={...spec,ok:false,odds:null,sport:null,capped:false};
    const fail=(error,message)=>({...out,error,message});
    if (!Array.isArray(legs) || legs.length<2) return fail('legs','請選至少兩場不同球賽。');
    if (legs.length>spec.maxLegs) return fail('legs','此組合最多可選 '+spec.maxLegs+' 場。');
    const now=options?.now;
    if (!Number.isFinite(now)) return fail('time','缺少報價核對時間。');
    const ids=new Set();
    const fixtures=new Set();
    let until=Infinity;
    for (const leg of legs) {
      if (!leg || !(typeof leg.id==='string' && leg.id.trim() || Number.isSafeInteger(leg.id)))
        return fail('id','無法識別場次。');
      const id=String(leg.id).trim();
      if (ids.has(id)) return fail('duplicate','每場只可選一項，同場過關不能再串場。');
      ids.add(id);
      if (leg.front_id) {
        const fixture=JSON.stringify([leg.front_id,time(leg.kickoff)]);
        if (fixtures.has(fixture)) return fail('duplicate','同一場賽事只可選一項。');
        fixtures.add(fixture);
      }
      if (leg.allUp===false || leg.all_up===false || leg.sameGame || !supports(leg.market,leg.side) ||
          typeof leg.side!=='string')
        return fail('market','選項不適用於普通多場過關。');
      if (leg.quoted===false || !validPrice(leg.price) || leg.prices!==undefined &&
          (!validBook(leg.market,leg.prices) || leg.prices[leg.side]!==leg.price))
        return fail('price','報價缺漏或已變動，請重新核對。');
      const captured=time(leg.captured_at);
      if (leg.market==='AGS') {
        if (leg.source!=='HKJC' || !['F27','F35'].includes(leg.version) ||
            typeof leg.name_en!=='string' || !leg.name_en.trim() || typeof leg.name_ch!=='string' ||
            typeof leg.team!=='string' || !leg.team.trim() ||
            !['odds','sport'].some(k=>vector('AGS',leg.side,leg[k])))
          return fail('player','缺少同版球員身分或入球估算。');
        const proof=time(leg.evidence?.captured_at),end=time(leg.evidence?.expires_at);
        if (!(time(leg.updated_at)<=captured && captured<=proof && proof<=now && now<end &&
            end<=time(leg.expires_at) && time(leg.expires_at)<=time(leg.kickoff)))
          return fail('stale','球員資料或入球報價未生效或已過期。');
        until=Math.min(until,end);
      }
      until=Math.min(until,time(leg.expires_at),time(leg.kickoff),captured+maxAge);
      if (!(captured<=now && now<until))
        return fail('stale','報價未生效、已逾時或賽事已開始。');
    }
    const formula=options?.formula ?? legs.length+'x1';
    if (!spec.formulas.includes(formula)) return fail('formula','此組合不適用於所選公式，含單注須確認每場可售。');
    const {bets,sizes}=formulas.get(formula);
    const unitStake=options?.stake===undefined ? spec.minStake : options.stake;
    Object.assign(out,{formula,bets,sizes:sizes.slice(),expiresAt:until});
    if (!Number.isSafeInteger(unitStake) || unitStake<spec.minStake || unitStake>stakeLimit)
      return fail('stake','每注請輸入 HK$'+spec.minStake+' 至 HK$50,000 的整數金額。');
    const stake=unitStake*bets;
    Object.assign(out,{stake,unitStake});
    if (stake>dailyLimit) return fail('total','總額已超過每戶每日 HK$500,000 上限。');
    const allWin=cash(legs.map(l=>factor(l.price,'win')),unitStake,sizes);
    // Apply the published per-bet limit to each sub-bet. Also screen the
    // whole system conservatively, as the actual offer may be more limited.
    const capped=allWin.over || allWin.payout===null || allWin.payout>spec.payoutLimit;
    Object.assign(out,{fullOdds:legs.reduce((x,l)=>x*l.price,1),maxPayout:allWin.payout,capped});
    if (capped) return fail('payout','預計派彩超出試算上限，不能列為候選。');
    const trial=legs.some(l=>l.market==='AGS' || l.version==='F19' || l.scope==='other' || l.trial===true || l.verified===false);
    return {...out,ok:true,error:null,message:'',trial};
  }

  function evaluate(legs,options) {
    const result=check(legs,options);
    if (!result.ok) return result;
    const table=payoutTable(legs,result.unitStake,result.sizes);
    for (const line of ['odds','sport']) result[line]=analyse(legs,line,table,result.stake,result.trial);
    return result;
  }

  // Compare the SAME selections at one unit stake. Each system has its own
  // number of sub-bets, stake and payout check. No model is inferred from
  // another track, and no scenarios are registered as live forecasts.
  function compare(legs,options) {
    const selected=check(legs,options);
    if (!selected.ok) return {ok:false,error:selected.error,rows:[]};
    const rows=[];
    const points=options?.points??3;
    if (![1,3,5].includes(points)) return {ok:false,error:'points',rows};
    for (const formula of selected.formulas) {
      const spec=check(legs,{...options,formula});
      if (!spec.ok) {
        rows.push({formula,error:spec.error,message:spec.message});
        continue;
      }
      const table=payoutTable(legs,spec.unitStake,spec.sizes);
      const row={formula,bets:spec.bets,stake:spec.stake,maxPayout:spec.maxPayout};
      for (const key of ['sport','odds']){
        const before=analyse(legs,key,table,spec.stake,true);
        if (!before){row[key]=null;continue;}
        const after=analyse(legs,key,table,spec.stake,true,points/100);
        row[key]={roi:before.roi,profit:before.profit,wipeout:before.wipeout,
          stressed:after.roi,stressedProfit:after.profit,stressedWipeout:after.wipeout};
      }
      rows.push(row);
    }
    return {ok:true,formula:selected.formula,unit:selected.unitStake,trial:selected.trial,
      expiresAt:selected.expiresAt,points,rows};
  }

  // Use the original pre-match check time and the official status of each
  // specific market. A missing or postponed result cannot imply a refund.
  function settle(legs,outcomes,options) {
    const result=check(legs,options);
    if (!result.ok) return result;
    const statuses=legs.map((leg,i)=>Array.isArray(outcomes) ? outcomes[i] : outcomes?.[leg.id]);
    if (statuses.some((k,i)=>k!=null && !['win','loss','void','pending',
        legs[i].market==='AGS'?'refund':middle(legs[i].market,legs[i].side)].includes(k)))
      return {...result,ok:false,error:'outcome',message:'賽果與所選盤線不符。'};
    if (statuses.some(k=>k==null || k==='pending'))
      return {...result,status:'pending',payout:null,profit:null,roi:null};
    const {payout}=cash(legs.map((l,i)=>factor(l.price,statuses[i])),result.unitStake,result.sizes);
    const profit=payout-result.stake;
    return {...result,status:statuses.every(k=>k==='void'||k==='refund')?'void':'settled',
      payout,profit,roi:profit/result.stake};
  }

  return Object.freeze({sides,supports,validBook,validProbabilities,limits,evaluate,settle,compare});
});

;
// Shared, in-memory paper accumulator. Parent owns the tab, feed and refresh.
// PitchBuilder.mount(element, rawFootball, {engine?, now?, blocked?, onRefresh?})
// Repeated mounts on one element reuse its selection. Call destroy() on lock.
;(function (global, factory) {
  'use strict';
  const api = factory(global);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.PitchBuilder = api;
})(typeof window === 'undefined' ? globalThis : window, function (global) {
  'use strict';
  const instances = new WeakMap();
  const markets = {
    HAD:'主客和',HHA:'讓球主客和',HDC:'讓球',HIL:'入球大細',CRS:'波膽',TTG:'總入球',
    HFT:'半全場',OOE:'入球單雙',FTS:'第一隊入球',FHA:'半場主客和',FHH:'半場讓球',
    FHL:'半場入球大細',FCS:'半場波膽',HLH:'主隊入球大細',HLA:'客隊入球大細',
    FLH:'半場主隊入球大細',FLA:'半場客隊入球大細',CHL:'角球大細',FCH:'半場角球大細',
    CHD:'角球讓球',FHC:'半場角球讓球',CHH:'主隊角球大細',CHA:'客隊角球大細',
    CFH:'半場主隊角球大細',CFA:'半場客隊角球大細',AGS:'球員入球'
  };
  const names = {H:'主勝',D:'和局',A:'客勝',O:'大',U:'細',N:'無入球',HO0:'主其他 · 客無入球',
    HO1:'主其他 · 客有入球',AO0:'客其他 · 主無入球',AO1:'客其他 · 主有入球',DO:'其他和局'};
  const handicap = new Set(['HDC','FHH','CHD','FHC']);
  const corners = new Set(['CHL','FCH','CHD','FHC','CHH','CHA','CFH','CFA']);
  const tracks = ['odds','sport'];
  const rank = Object.keys(markets);
  const finite = Number.isFinite;
  const esc = x => String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = x => finite(x)?(x<0?'−':'')+'HK$'+Math.abs(x).toLocaleString('en-US',{
    minimumFractionDigits:Number.isInteger(x)?0:2,maximumFractionDigits:2}):'—';
  const signed = x => (x>0?'+':'')+x;
  const pct = (x,sign=false) => finite(x)?(sign&&x>0?'+':'')+(x*100).toFixed(1)+'%':'—';
  const price = x => finite(x)?x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6}):'—';
  const when = x => typeof x==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
  const hk = t => finite(t)?new Date(t+28800000).toISOString().slice(5,16).replace('T',' '):'—';
  const family = k => k.split(':')[0];
  const version = m => m.scope==='other'||m.group==='other'?'F19':m.group==='extended'?'F7':'F1';
  const teams = m => (m.home_ch||m.home||'主隊')+' 對 '+(m.away_ch||m.away||'客隊');
  const caption = m => [m.front_id,m.tournament_ch||m.league,hk(when(m.kickoff))].filter(Boolean).join(' · ');
  const identity = m => JSON.stringify([m.front_id,m.home_id,m.home,m.home_ch,m.away_id,m.away,m.away_ch,
    m.league,when(m.kickoff),version(m)]);
  const fixtureKey = m => JSON.stringify([m.front_id,when(m.kickoff)]);
  const keyOf = leg => leg.market==='AGS'?JSON.stringify(['AGS',leg.version,leg.side,leg.name_en,leg.name_ch]):
    leg.market+'|'+leg.side;
  const isPlayer = leg=>leg?.market==='AGS';
  const playerVersions=['F27','F35'];
  const playerTime = leg=>Math.min(when(leg.expires_at),when(leg.evidence.expires_at));
  const norm = x => String(x).normalize('NFD').toLowerCase().replace(/[\s\u0300-\u036f]/g,'');
  const opt = (key,text,selected) => '<option value="'+esc(key)+'"'+(key===selected?' selected':'')+'>'+esc(text)+'</option>';
  const action = (name,label,attrs='',cls='') => '<button type="button" data-pb="'+name+'" class="'+cls+'" '+attrs+'>'+label+'</button>';
  const lineLabel = k => {
    const [kind,n] = k.split(':');
    return n==null ? markets[kind]||kind : (markets[kind]||kind)+' '+
      (handicap.has(kind)||kind==='HHA'?'主 '+signed(+n):n);
  };
  function sideLabel(leg) {
    const kind=family(leg.market), s=leg.side;
    if (kind==='AGS') return (s==='H'?'主隊':'客隊')+' · '+[leg.name_ch,leg.name_en].filter(Boolean).join(' ');
    const rivals={H:'主',D:'和',A:'客'};
    if (kind==='HFT') return rivals[s[0]]+'／'+rivals[s[1]];
    if (kind==='TTG') return s==='7+'?'7 球或以上':s+' 球';
    if (kind==='FTS') return {H:'主隊',A:'客隊',N:'無入球'}[s]||s;
    if (kind==='OOE') return s==='O'?'單':'雙';
    if (handicap.has(kind)) return rivals[s]+' '+signed((s==='H'?1:-1)*Number(leg.market.split(':')[1]));
    return names[s]||s;
  }
  const pickLabel = leg => (handicap.has(family(leg.market)) ? markets[family(leg.market)] : lineLabel(leg.market))+
    ' · '+sideLabel(leg);
  const expiry = m => Math.min(when(m.kickoff),when(m.expires_at),when(m.captured_at)+900000);
  function unavailable(m,now) {
    if (!m) return '已不在最新賽程';
    if (when(m.kickoff)<=now) return '賽事已開賽';
    if (m.quoted===false) return '未有馬會報價';
    if (m.allUp===false || m.all_up===false || m.sameGame) return '不適用於跨場過關';
    if (m.status && !/^賽前|^PREEVENT$/.test(m.status) || Object.keys(m.actual||{}).length) return '並非賽前賽程';
    if (!(when(m.captured_at)<=now && now<expiry(m))) return '報價已失效';
    return '';
  }
  function metric(leg,line) {
    const q=leg[line];
    if (isPlayer(leg)&&q) return {p:q.win,roi:q.win*leg.price+q.refund-1};
    if (finite(q)) return {p:q,roi:q*leg.price-1};
    if (q && finite(q.win)) return {p:q.win,roi:(q.win+q.half_win/2)*(leg.price-1)-q.loss-q.half_loss/2};
    return {p:null,roi:null};
  }
  // Consume the verified public AGS pool but never expose its rows through
  // catalogue() or price-derived recommendations. Keep the exact quote object
  // for in-memory click binding, not as part of the leg or saved ticket.
  function playerRows(m,v,now,blocked=()=>false) {
    if (!playerVersions.includes(v)||!m?.ags||unavailable(m,now)||typeof global.PitchScorers?.pool!=='function'||
        !m.front_id||m.id==null||!(m.home||m.home_ch)||!(m.away||m.away_ch)) return [];
    const a=m.ags;
    const rows=[];
    for (const row of global.PitchScorers.pool(m,v,now)) {
      const o=row.o;
      if (o.allUp===false||o.all_up===false||o.sameGame||o.quoted===false) continue;
      const track=k=>{
        if (!row[k]||blocked(m,v,k)===true) return null;
        const {win,loss,refund}=row[k];
        return {win,loss,refund};
      };
      const odds=track('odds'),sport=track('sport');
      if (!odds&&!sport) continue;
      const team=o.side==='H'?(m.home_ch||m.home):(m.away_ch||m.away);
      const leg={id:String(m.id),market:'AGS',source:'HKJC',version:v,side:o.side,team,
        name_en:o.name_en,name_ch:o.name_ch,price:o.price,odds,sport,trial:true,
        captured_at:a.captured_at,updated_at:o.updated_at,expires_at:a.expires_at,kickoff:m.kickoff,
        front_id:m.front_id,evidence:{captured_at:a.evidence.captured_at,expires_at:a.evidence.expires_at}};
      rows.push({leg,offer:o});
    }
    return rows;
  }
  function playerLeg(m,offer,version,now,blocked) {
    return playerRows(m,version,now,blocked).find(p=>p.offer===offer)?.leg??null;
  }
  // A shadow forecast belongs to this exact fixture and line. It is never
  // included in the candidate ordering and cannot supply a primary forecast.
  function cornerForecast(m,v,k,book,engine,exclude,blocked) {
    if (!corners.has(family(k)) || !['F1','F7'].includes(v)) return null;
    const name=v==='F1'?'F30':'F30-EXT', model=m.versions?.[name];
    const out={name};
    if (!model) return out;
    const split=model.splits?.[k];
    const sameBook=prices=>engine.validBook(k,prices) && engine.sides(k).every(s=>prices[s]===book[s]);
    const sameTimes=part=>['captured_at','expires_at','kickoff'].every(t=>
      !Object.hasOwn(part,t) || when(part[t])===when(m[t]));
    if (!sameTimes(model) || model.prices?.[k]!==undefined && !sameBook(model.prices[k])) return out;
    if (split && (!sameTimes(split) || split.line!==Number(k.split(':')[1]) ||
        !sameBook(split.prices))) return out;
    for (const line of tracks) {
      if (exclude[line] || blocked(m,name,line)===true) continue;
      const p=split ? split[line] : model.predictions?.[line]?.[k];
      if (p && engine.validProbabilities(k,p)) out[line]=p;
    }
    return out;
  }

  function compareCorners(legs,engine,original,now) {
    const changed=legs.filter(l=>l.corner);
    if (!changed.length || !original?.ok || original.trial || !(now<original.expiresAt)) return null;
    const revised=legs.map(l=>l.corner?{...l,odds:l.corner.odds?.[l.side]??null,
      sport:l.corner.sport?.[l.side]??null}:l);
    const ticket=engine.evaluate(revised,{stake:original.unitStake,formula:original.formula,now});
    if (!ticket.ok) return null;
    const result={count:changed.length,models:[...new Set(changed.map(l=>l.corner.name))]};
    for (const line of tracks) {
      const before=original[line], after=ticket[line];
      if (!before || !after) { result[line]=null; continue; }
      const below=[];
      revised.forEach((l,i)=>{ if (!(metric(l,line).roi>=.05-1e-12)) below.push(i+1); });
      result[line]={roi:after.roi,wipeout:after.wipeout,deltaROI:after.roi-before.roi,
        deltaWipeout:after.wipeout-before.wipeout,below,qualifies:after.qualifies && !below.length};
    }
    result.missing=tracks.some(l=>!result[l]);
    result.failed=tracks.some(l=>result[l]?.qualifies===false);
    result.qualifies=!result.missing && !result.failed;
    return result;
  }
  // Keep the market's complete book separate from both model distributions.
  // Even when prices exist, a missing line or model stays unavailable.
  function catalogue(m,engine,now,blocked=()=>false) {
    const out = new Map(), rejected = new Set();
    if (!engine || unavailable(m,now)) return out;
    const v=version(m), forecast=v==='F1'?m:m.versions?.[v];
    const exclude = Object.fromEntries(['odds','sport'].map(l=>[l,blocked(m,v,l)===true]));
    function collect(k,book,split,alias) {
      if (!engine.validBook(k,book) || rejected.has(k)) return;
      const sides=engine.sides(k);
      if (!sides?.length || sides.some(s=>!engine.supports(k,s))) return;
      if (split && (!finite(split.line)||split.line!==Number(k.split(':')[1]))) return;
      if (out.has(k)) {
        const prior=out.get(k);
        if (prior.some(leg=>leg.price!==book[leg.side])) { out.delete(k); rejected.add(k); return; }
        if (!split) return;
      }
      const model=alias?forecast?.asian:forecast?.splits?.[k];
      const predictions = {};
      const sameTime=part=>part&&['captured_at','expires_at','kickoff'].every(t=>
        !Object.hasOwn(part,t)||when(part[t])===when(m[t]));
      const aligned=sameTime(forecast)&&(!split||sameTime(model)&&
        model.line===split.line&&engine.validBook(k,model.prices)&&sides.every(s=>model.prices[s]===book[s]));
      for (const line of ['odds','sport']) {
        if (exclude[line]||!aligned) continue;
        const p=split ? model[line] :
          (forecast?.predictions?.[line]??forecast?.[line])?.[k];
        if (p && engine.validProbabilities(k,p)) predictions[line]=p;
      }
      const corner=cornerForecast(m,v,k,book,engine,exclude,blocked);
      out.set(k,sides.map(side=>({id:String(m.id),market:k,side,price:book[side],prices:book,
        odds:predictions.odds?.[side]??null,sport:predictions.sport?.[side]??null,
        captured_at:m.captured_at,expires_at:m.expires_at,kickoff:m.kickoff,version:v,
        split:!!split,alias:!!alias,...(corner?{corner}:{})})));
    }
    for (const [k,book] of Object.entries(m.prices||{})) collect(k,book);
    if (finite(m.asian?.line)) collect('HDC:'+m.asian.line,m.asian.prices,m.asian,true);
    for (const [k,bucket] of Object.entries(m.splits||{})) if (bucket) collect(k,bucket.prices,bucket);
    return new Map([...out].sort(([a],[b])=>rank.indexOf(family(a))-rank.indexOf(family(b)) ||
      Number(a.split(':')[1])-Number(b.split(':')[1])));
  }
  function conservative(leg) {
    if (isPlayer(leg)) return null;
    const a=metric(leg,'odds'), b=metric(leg,'sport');
    if (!['F1','F7'].includes(leg.version) || !(a.roi>=.05-1e-12 && b.roi>=.05-1e-12)) return null;
    return {leg,p:Math.min(a.p,b.p),roi:Math.min(a.roi,b.roi)};
  }
  function recommend(groups,engine,stake,formula,now) {
    if (groups.length<2) return {message:'先選至少兩場。'};
    if (groups.some(g=>isPlayer(g.saved?.leg)||isPlayer(g.leg)))
      return {message:'球員入球只供手動觀察，不參與雙線試配。'};
    const legs=[];
    for (const {m,catalog,status} of groups) {
      if (status) return {message:'先處理已失效或待確認的盤口。'};
      if (version(m)==='F19') return {message:'不建議配搭。F19 僅供試算，未經驗證。'};
      const options=[...catalog.values()].flat().map(conservative).filter(Boolean)
        .sort((a,b)=>b.p-a.p || b.roi-a.roi);
      if (!options.length) return {message:'不建議配搭。'+(m.front_id||teams(m))+' 未有兩線預計 ROI 同達 +5% 的選項。'};
      const valid=options.filter(x=>{
        const limit=engine.limits([...legs,x.leg]);
        return limit.maxLegs>=groups.length && limit.minStake<=stake;
      });
      if (!valid.length) return {message:'不建議配搭。達標選項超出目前場數或每注金額限制。'};
      legs.push(valid[0].leg);
    }
    const result=engine.evaluate(legs,{stake,formula,now});
    if (!result.ok || !result.odds?.qualifies || !result.sport?.qualifies)
      return {message:result.message||'不建議配搭。整組未達雙線試算門檻。'};
    const comparison=compareCorners(legs,engine,result,now);
    return comparison?{legs,result,comparison}:{legs,result};
  }

  function calibrationView(check) {
    if (!check) return '';
    const difference=n=>(Math.abs(n)<.0005?'0.0':(n>0?'+':'−')+(Math.abs(n)*100).toFixed(1));
    const row=(label,content)=>'<div class="pb-result-row"><span>'+label+'</span>'+
      tracks.map(l=>'<b class="pb-'+l+'">'+(check[l]?content(check[l]):'—')+'</b>').join('')+'</div>';
    const status=line=>!line?'缺少核算':line.qualifies?'達標':line.below.length?
      '第 '+line.below.join('、')+' 腳未達標':'整組未達標';
    const note=check.failed?'校準後未達標，審慎觀望。':check.missing?
      '校準資料不足，未能確認兩線均達標。':'校準後兩線各腳及整組均達 +5% 試算門檻。';
    return '<div class="pb-calibration" aria-label="角球校準對照"><div class="pb-cal-head">'+
      '<strong>角球校準對照</strong><span>'+esc(check.models.join(' · '))+'　'+check.count+' 腳</span></div>'+
      '<div class="pb-result-row pb-label"><span>同場同價</span><b>有賠率</b><b>無賠率</b></div>'+
      row('預計 ROI',x=>pct(x.roi,true)+'<small>('+difference(x.deltaROI)+')</small>')+
      row('本金全失',x=>pct(x.wipeout)+'<small>('+difference(x.deltaWipeout)+')</small>')+
      '<div class="pb-result-row pb-check"><span>+5% 門檻</span>'+tracks.map(l=>
        '<b class="'+(check[l]?.qualifies?'pb-'+l:'pb-incomplete')+'">'+status(check[l])+'</b>').join('')+'</div>'+
      '<small>括號內為較原估算相差的百分點。非角球選項沿用原模型。</small>'+
      '<div class="'+(check.qualifies?'pb-good':'pb-caution')+'">'+note+'</div></div>';
  }

  function historyNote(systems,legs,formula){
    if(!Array.isArray(systems?.cells)||!Array.isArray(systems.gates)||systems.gates.length!==4||
        legs.some(l=>!['F1','F7'].includes(l.version)))return '';
    const version=legs[0].version;
    const code=legs.every(l=>l.version===version);
    const fd=legs.every(l=>l.market==='HAD'||l.market==='HIL:2.5'||family(l.market)==='HDC');
    const cs=legs.every(l=>l.side==='U'&&family(l.market)==='CHL'&&tracks.every(k=>metric(l,k).p>=.90));
    let branch=fd?'FD':'';
    if(cs){
      for(const limit of ['13.5','14.5','15.5']){
        if(legs.every(l=>l.market==='CHL:'+limit))branch='U'+limit.slice(0,2)+'_90';
      }
      if(legs.every((l,i)=>l.market===(i===0?'CHL:15.5':'CHL:14.5')))branch='U15_14_90';
    }
    const cell=code&&branch&&systems.cells.find(c=>c.version===version&&c.season===2025&&
      c.branch===branch&&c.policy==='both'&&c.formula===formula);
    const t=cell?.ticket;
    let ref='沒有同範圍、公式及類別的可靠回報對照。';
    if(t?.n>=10){
      const pre=version+' · 2025/26 雙線交集 '+formula.replace('x',' 串 ')+'，';
      if(fd&&finite(t.roi)&&finite(t.risk))ref=pre+'海外盤 '+t.n+' 張模擬票的 ROI 為 '+pct(t.roi,true)+
        '，零派彩 '+pct(t.risk)+'。只含主客和、入球 2.5 大細與亞洲讓球，並非這張票的馬會往績。';
      else if(!fd&&finite(t.risk))ref=pre+'角球細盤壓力測試 '+t.n+' 組，'+
        (formula==='3x4'?'無成功子組':'未全中')+' '+pct(t.risk)+'。沒有報價，不能推算回報。';
    }else if(t)ref='同類別只有 '+t.n+' 組可比結果，樣本不足。';
    const n=systems.gates.filter(g=>g.passed===true).length;
    return '<div class="pb-study"><b>風險參照 · '+n+'/4 項主試達標</b>'+esc(ref)+
      ' 預計 ROI 達標仍可能虧損。 <a href="#system-study" data-pb="history">查看 F37 研究</a></div>';
  }

  function mount(root,raw,options={}) {
    if (!root) throw Error('Missing PitchBuilder container');
    if (instances.has(root)) {
      const api=instances.get(root);
      api.update(raw,options);
      return api;
    }
    let data=raw, config={...options}, timer, next, active='', market='', filter='', stake='10', formula='';
    let note='', suggestion=null, current, destroyed=false, engine, playerVersion='';
    let comparing=false,points=3;
    const picks=new Map();
    root.classList.add('pitch-builder');
    const query = selector => root.querySelector(selector);
    const clock = () => (config.now||Date.now)();
    const amount = () => /^\d+$/.test(stake)?Number(stake):NaN;
    const source = () => (Array.isArray(data)?data:data?.matches)||[];
    function lookup(now) {
      const index=new Map(),games=[],fixtures=new Map();
      let change=Infinity;
      for (const m of source()) {
        if (!m?.kickoff || m.id==null) continue;
        const id=String(m.id);
        if (index.has(id)) index.set(id,null);
        else index.set(id,m);
        // Mobile IDs can be regenerated on a new publication. Never allow
        // the same official fixture under a second key on the same slip.
        if (m.front_id) {
          const key=fixtureKey(m);
          if (fixtures.has(key)) {
            index.set(fixtures.get(key),null);
            index.set(id,null);
          } else fixtures.set(key,id);
        }
      }
      for (const [id,m] of index) {
        if (!m) continue;
        if (when(m.captured_at)>now) change=Math.min(change,when(m.captured_at));
        if (unavailable(m,now)) continue;
        change=Math.min(change,expiry(m));
        const catalog=catalogue(m,engine,now,config.blocked);
        const players=m.ags?playerVersions.flatMap(v=>playerRows(m,v,now,config.blocked)):[];
        if (!catalog.size&&!players.length) continue;
        if (players.length) change=Math.min(change,playerTime(players[0].leg));
        const name=[caption(m),teams(m),m.home,m.away].join(' ');
        games.push({m,id,catalog,players,search:norm(name)});
      }
      games.sort((a,b)=>when(a.m.kickoff)-when(b.m.kickoff)||a.id.localeCompare(b.id));
      const valid=new Map(games.map(g=>[g.id,g]));
      const selected=[];
      // A republication may rotate opaque display IDs. Only migrate a pick
      // when its public fixture, both teams, league and kickoff still agree.
      const remapped=new Map();
      for (const [id,saved] of picks) {
        const fresh=saved.m.front_id&&fixtures.get(fixtureKey(saved.m));
        const m=fresh&&index.get(fresh);
        const canMove=m&&fresh!==id&&!index.has(id)&&!picks.has(fresh)&&!remapped.has(fresh)&&identity(m)===saved.identity;
        if (canMove&&id===active) active=fresh;
        remapped.set(canMove?fresh:id,saved);
      }
      picks.clear();
      for (const [id,saved] of remapped) picks.set(id,saved);
      for (const [id,saved] of picks) {
        const row=valid.get(id), m=index.get(id);
        let status=unavailable(m,now), leg=null, confirm=false;
        const same=m && saved.identity===identity(m);
        if (!status && !same) status='場次資料有變，請移除後重選';
        if (!status && !row) status='未有完整報價';
        if (!status && when(m.captured_at)<saved.capture) status='快照較舊，等待新報價';
        if (!status && saved.leg) {
          const prior=saved.leg;
          if (isPlayer(prior)) {
            leg=row.players.find(p=>keyOf(p.leg)===keyOf(prior))?.leg||null;
            if (!leg || leg.team!==prior.team) {
              status='原球員、版本或出場資料已失效，請重選';
            } else if (when(leg.captured_at)<saved.playerCapture||when(leg.updated_at)<saved.updated||
                when(leg.evidence.captured_at)<saved.proof) {
              status='球員快照較舊，等待重新核實';
            } else if (when(leg.evidence.captured_at)>=saved.until||when(leg.updated_at)!==saved.updated||
                tracks.some(k=>JSON.stringify(leg[k])!==JSON.stringify(prior[k]))) saved.review=true;
          } else leg=row.catalog.get(prior.market)?.find(l=>l.side===prior.side);
          if (!leg&&!isPlayer(prior)) {
            const alternatives=[...row.catalog.entries()].filter(([k])=>family(k)===family(prior.market));
            if (alternatives.length===1) leg=alternatives[0][1].find(l=>l.side===prior.side);
            if (!leg) status='原盤已停售，請重選';
          }
          if (leg && (leg.price!==prior.price || keyOf(leg)!==keyOf(prior) ||
              when(m.captured_at)>=saved.until)) saved.review=true;
          if (!status&&leg&&saved.review) { status=isPlayer(leg)?'球員報價或估算已更新':'盤口已更新'; confirm=true; }
        }
        if (!status) {
          saved.capture=when(m.captured_at);
          saved.until=isPlayer(leg)?Math.min(expiry(m),playerTime(leg)):expiry(m);
          if (isPlayer(leg)) {
            saved.playerCapture=when(leg.captured_at);
            saved.proof=when(leg.evidence.captured_at);
          }
        }
        if (status && saved.leg) saved.review=true;
        selected.push({id,m:same?m:saved.m,leg,catalog:row?.catalog,status,confirm,saved});
      }
      return {index,games,valid,selected,change,now};
    }
    function setPick(game,leg) {
      const {id,m}=game;
      if (m.front_id&&[...picks.entries()].some(([k,t])=>k!==id&&fixtureKey(t.m)===fixtureKey(m))) {
        note='同一場只可選一項。請先移除舊場次。';return false;
      }
      if (!picks.has(id) && picks.size>=8) { note='最多選八場，請先移除一場。'; return false; }
      if (!picks.has(id)) formula='';
      const player=isPlayer(leg);
      picks.set(id,{m,identity:identity(m),capture:when(m.captured_at),
        until:player?Math.min(expiry(m),playerTime(leg)):expiry(m),leg,review:false,
        ...(player?{playerCapture:when(leg.captured_at),updated:when(leg.updated_at),proof:when(leg.evidence.captured_at)}:{})});
      return true;
    }
    function setActive(id,k) {
      const changed=id!==active;
      active=id;
      const g=current.valid.get(id);
      const chosen=picks.get(id)?.leg;
      if (changed) playerVersion=isPlayer(chosen)?chosen.version:'';
      market=[k,chosen?.market,market,'HAD'].find(v=>v==='AGS'?g?.players.length:g?.catalog.has(v))||
        g?.catalog.keys().next().value||(g?.players.length?'AGS':'');
    }
    function results(groups) {
      const ready=groups.length>=2 && groups.every(x=>!x.status && x.leg);
      const legs=groups.map(x=>x.leg).filter(Boolean);
      const limits=engine.limits(legs);
      const formulas=ready?limits.formulas:[];
      const single=groups.length+'x1';
      if (!formula) formula=single;
      const result=ready?engine.evaluate(legs,{stake:amount(),formula,now:current.now}):null;
      return {ready,legs,limits,formulas,result,single};
    }

    function picker(games) {
      const game=games.find(g=>g.id===active);
      const chosen=picks.get(active);
      const selector='<div class="pb-filter"><input type="search" data-pb="search" autocomplete="off" aria-label="搜尋隊名、聯賽或場號" placeholder="搜尋隊名、聯賽或場號" value="'+esc(filter)+'">'+
        '<span>'+games.length+' 場</span></div>';
      if (!game) return selector+'<p class="pb-empty">'+(filter?'沒有相符賽事，請更改搜尋。':'暫無有效的賽前盤口。')+'</p>';
      const {m,catalog,players}=game;
      const keys=[...catalog.keys(),...(players.length?['AGS']:[])],families=[...new Set(keys.map(family))];
      const lines=keys.filter(k=>family(k)===family(market));
      const cols=catalog.get(market)||[];
      const previously=current.selected.find(g=>g.id===active);
      const split=cols.some(l=>l.split);
      const choose='<select data-pb="fixture" aria-label="選擇賽事">'+games.map(g=>
        opt(g.id,(picks.has(g.id)?'✓ ':'')+[g.m.front_id,teams(g.m),hk(when(g.m.kickoff))].filter(Boolean).join(' · '),active)).join('')+'</select>';
      const heading='<div class="pb-fixture"><div><strong>'+esc(teams(m))+'</strong><small>'+esc(caption(m))+'</small></div>'+
        (chosen?action('next','下一場',next?'':'disabled','pb-light'):action('include','＋ 加入此場',picks.size>=8?'disabled':'','pb-light'))+'</div>';
      const menus='<div class="pb-markets"><select data-pb="family" aria-label="選擇玩法">'+
        families.map(k=>opt(k,markets[k]||k,family(market))).join('')+'</select>'+
        (market==='AGS'?'<select data-pb="version" aria-label="球員入球估算版本">'+opt('','選擇版本',playerVersion)+
          playerVersions.filter(v=>players.some(p=>p.leg.version===v)).map(v=>opt(v,v,playerVersion)).join('')+'</select>':
          market.includes(':')?'<select data-pb="market" aria-label="選擇盤線">'+lines.map(k=>
          opt(k,(handicap.has(family(k))||family(k)==='HHA'?'主 '+signed(Number(k.split(':')[1])):k.split(':')[1]),market)).join('')+'</select>':'')+'</div>';
      const estimates=(leg,l)=>{
        const value=metric(leg,l);
        return '<span class="pb-'+l+'">'+pct(value.p)+'<small>'+pct(value.roi,true)+'</small></span>';
      };
      if (market==='AGS') {
        const activePlayers=players.filter(p=>p.leg.version===playerVersion);
        const head=selector+choose+heading+menus;
        const caution='<p class="pb-fine">只供手動觀察，不納入雙線建議。每場限一項。選擇球員會取代同場原選項。</p>';
        if (!activePlayers.length) return head+'<p class="pb-empty">請先選擇此場球員的估算版本。</p>'+caution;
        const options=activePlayers.map(({leg})=>{
          const key=keyOf(leg);
          const picked=chosen?.leg&&keyOf(chosen.leg)===key;
          const pending=previously?.confirm&&keyOf(previously.leg)===key;
          const cell=k=>'<span class="pb-'+k+'">'+pct(leg[k]?.win)+'<small>'+pct(leg[k]?.refund)+
            '</small><small>'+pct(metric(leg,k).roi,true)+'</small></span>';
          return action('player','<span class="pb-side">'+(leg.side==='H'?'主':'客')+' · '+
            esc(leg.name_ch||leg.name_en)+(leg.name_ch?'<small>'+esc(leg.name_en)+'</small>':'')+
            '</span><strong>'+price(leg.price)+'</strong>'+cell('odds')+cell('sport'),
            'data-side="'+esc(key)+'" aria-pressed="'+!!(picked&&!previously?.status)+'"'+
            (pending||!chosen&&picks.size>=8?' disabled':''),'pb-option pb-player');
        }).join('');
        return head+'<div class="pb-caption"><span>'+esc(playerVersion)+' · '+activePlayers.length+' 人</span>'+
          '<span>有效至 '+hk(playerTime(activePlayers[0].leg))+'</span></div>'+
          '<div class="pb-cols"><span>球員入球</span><span>馬會價</span><span>有賠率</span><span>無賠率</span></div>'+
          '<p class="pb-fine">各線依次為入球率、退款率、預計淨 ROI。缺少估算的球員不列入此表。</p>'+
          '<div class="pb-lines">'+options+'</div>'+caution;
      }
      const options=cols.map(leg=>{
        const picked=chosen?.leg && keyOf(chosen.leg)===keyOf(leg);
        const pending=previously?.confirm && keyOf(previously.leg)===keyOf(leg);
        return action('pick','<span class="pb-side">'+esc(sideLabel(leg))+'</span><strong>'+price(leg.price)+'</strong>'+
          estimates(leg,'odds')+estimates(leg,'sport'),
          'data-side="'+esc(leg.side)+'" aria-pressed="'+!!(picked&&!previously?.status)+'"'+
          ((pending||(!chosen&&picks.size>=8))?' disabled':''),'pb-option');
      }).join('');
      const pending=previously?.confirm?'<p class="pb-caution">此場盤口已更新，請在「我的配搭」確認或改選。</p>':'';
      return selector+choose+heading+menus+
        '<div class="pb-caption"><span>'+esc(lineLabel(market))+'</span><span>'+version(m)+' · 有效至 '+hk(expiry(m)).slice(6)+'</span></div>'+
        '<div class="pb-cols"><span>選項</span><span>馬會價</span><span>有賠率</span><span>無賠率</span></div>'+
        '<div class="pb-lines">'+options+'</div>'+pending+
        '<p class="pb-fine">'+(split?'上排全贏率，下排預計 ROI 已計入贏半、走盤及輸半。':'上排為機率，下排為預計淨 ROI。')+
        (version(m)==='F19'?' F19 為市場基準及未驗證試算。':'')+'</p>';
    }
    function selectedRow(g,i) {
      const {id,m,leg,status,confirm,saved}=g;
      const before=saved.leg;
      const text=before?esc(pickLabel(before))+' <b>× '+price(before.price)+'</b>':'請選投注項目';
      const attrs='data-match="'+esc(id)+'"';
      const detail=before && leg && !status?'<small class="pb-edge"><span class="pb-odds">有賠率 ROI '+pct(metric(leg,'odds').roi,true)+'</span>'+
        '<span class="pb-sport">無賠率 ROI '+pct(metric(leg,'sport').roi,true)+'</span></small>':'';
      const warning=status?'<div class="pb-alert"><span>'+esc(status)+(confirm?'，現為 '+esc(pickLabel(leg))+
        ' × '+price(leg.price):'')+'</span>'+(confirm?action('confirm','確認新盤',attrs,'pb-light'):'')+'</div>':'';
      return '<div class="pb-choice'+(id===active?' pb-here':'')+'"><div class="pb-leg"><span class="pb-num">'+(i+1)+'</span>'+
        action('edit','<strong>'+esc(teams(m))+'</strong><small>'+esc([m.front_id,before?.version||version(m)].filter(Boolean).join(' · '))+
          '　'+text+'</small>'+detail,attrs+(!current.valid.has(id)?' disabled':''),'pb-edit')+
        action('remove','×',attrs+' aria-label="移除'+esc(teams(m))+'"','pb-remove')+'</div>'+warning+'</div>';
    }
    function proposal() {
      if (!suggestion) return '';
      const {legs,result,comparison}=suggestion;
      if (current.now>=result.expiresAt || legs.some(l=>!current.valid.has(l.id))) return '';
      return '<div class="pb-proposal"><strong>試算配搭</strong>'+
        legs.map(l=>'<p>'+esc(current.valid.get(l.id)?.m.front_id||teams(current.valid.get(l.id).m))+
          ' · '+esc(pickLabel(l))+' × '+price(l.price)+'</p>').join('')+
        '<p>整組預計 ROI　有賠率 '+pct(result.odds.roi,true)+'　無賠率 '+pct(result.sport.roi,true)+'</p>'+
        '<p>本金全失　有賠率 '+pct(result.odds.wipeout)+'　無賠率 '+pct(result.sport.wipeout)+'</p>'+
        (comparison?calibrationView(comparison):'')+historyNote(config.systems,legs,result.formula)+
        action('apply','套用這組','',comparison&&!comparison.qualifies?'pb-light':'pb-primary')+
        action('cancel','取消','','pb-text')+'</div>';
    }
    function compareView(legs,result) {
      if (!engine.compare) return '';
      const toggle=action('compare',(comparing?'收起':'比較')+'公式與機率下調情景',
        'aria-expanded="'+comparing+'"','pb-light pb-compare-toggle');
      if (!comparing) return toggle;
      const test=engine.compare(legs,{now:current.now,formula:result.formula,stake:result.unitStake,points});
      if (!test.ok) return '';
      const active=test.rows.find(r=>r.formula===result.formula);
      if (!active||active.error) return '';
      const caption=key=>key.replace('x',' 串 ');
      const line=(row,title,value,cls='')=>'<div class="pb-result-row '+cls+'"><span>'+title+'</span>'+
        tracks.map(k=>'<b class="pb-'+k+'">'+(row[k]?value(row[k]):'—')+'</b>').join('')+'</div>';
      const heading='<div class="pb-result-row pb-label"><span>同一配搭</span><b>有賠率</b><b>無賠率</b></div>';
      const changed=tracks.filter(k=>active[k]?.roi>=0&&active[k].stressed<0).map(k=>k==='odds'?'有賠率':'無賠率');
      const down=tracks.some(k=>active[k]?.stressed<0);
      const note=changed.length?changed.join('、')+'線由非負回報轉為預期虧損，建議觀望。':
        down?'下調後仍有預期虧損，建議觀望。':'';
      const list=test.rows.filter(r=>r!==active).map(r=>{
        const name=caption(r.formula);
        if (r.error) return '<div class="pb-alt"><b>'+name+'</b><p>'+esc(r.message)+'</p></div>';
        return '<div class="pb-alt"><div class="pb-alt-head"><b>'+name+' · '+r.bets+' 注</b>'+
          action('useFormula','改用 '+name,'data-side="'+r.formula+'"','pb-light')+'</div>'+
          '<p>總額 '+money(r.stake)+'　全中派彩 '+money(r.maxPayout)+'</p>'+heading+
          line(r,'預計 ROI',v=>pct(v.roi,true))+line(r,'淨贏機率',v=>pct(v.profit))+
          line(r,'本金全失',v=>pct(v.wipeout))+line(r,'下調後 ROI',v=>pct(v.stressed,true))+'</div>';
      }).join('');
      return toggle+'<section class="pb-compare" aria-label="同一配搭過關公式比較">'+
        '<div class="pb-alt-head"><b>'+caption(active.formula)+' · '+money(active.stake)+'</b>'+
        '<label>每腳下調<select data-pb="points">'+[1,3,5].map(p=>opt(String(p),p+' 個百分點',String(points))).join('')+
        '</select></label></div><p>把每腳全贏機率移到全輸，最低減至零。半贏、半輸、走盤和退款機率不變。此情景只測估算偏差。</p>'+
        heading+line(active,'原有 ROI',v=>pct(v.roi,true))+line(active,'下調後 ROI',v=>pct(v.stressed,true),'pb-return')+
        line(active,'下調後淨贏',v=>pct(v.stressedProfit))+line(active,'下調後全失',v=>pct(v.stressedWipeout))+
        (note?'<p class="pb-caution">'+esc(note)+'</p>':'')+
        (list?'<h4>相同選項 · 其他公式</h4><p>每注同為 '+money(test.unit)+'，總額隨注數改變。切換前請核對模擬金額。各公式按同一組賽果計算所有子注。</p>'+list:'')+
        '<p>沿用場次獨立假設，未驗證獲利。未套用角球校準，缺資料的線留空。情景數值不會寫入你的模擬票。</p></section>';
    }
    function summary(groups,prepared) {
      const {ready,result,limits,legs}=prepared||results(groups);
      if (!ready) {
        const text=groups.some(g=>g.status)?'有盤口待處理，已暫停試算。':
          groups.length<2?'再選一場即可試算過關。':'尚有 '+(groups.length-legs.length)+' 場未選項目。';
        return '<p class="pb-empty">'+text+'</p>';
      }
      if (!result.ok) return '<p class="pb-alert">'+esc(result.message||'這個配搭暫時無法試算。')+
        (Number(stake)<limits.minStake?action('minimum','改為 '+money(limits.minStake),'','pb-light'):'')+'</p>';
      const pair=(title,fn,cls='')=>'<div class="pb-result-row '+cls+'"><span>'+title+'</span>'+
        ['odds','sport'].map(k=>'<b class="pb-'+k+'">'+(result[k]?fn(result[k]):'—')+'</b>').join('')+'</div>';
      const both=result.odds&&result.sport;
      const ags=legs.some(isPlayer);
      const trial=result.trial;
      const ok=both && !trial && result.odds.qualifies && result.sport.qualifies && legs.every(conservative);
      const comparison=compareCorners(legs,engine,result,current.now);
      const advice=ags?'含球員入球，只供手動觀察，不列建議。'+(!both?'缺少同線估算，該線整票留空。':''):
        trial?'含 F19，僅供試算，暫不建議。':
        !both?'至少一場缺少完整模型機率，未能作雙線建議。':
        ok?'兩線各場及整組均達 +5% 試算門檻。':'不建議這組配搭。各場及整組均須兩線預計 ROI 達 +5%。';
      const lower=both&&!ags?'兩線較低預計 ROI '+pct(Math.min(result.odds.roi,result.sport.roi),true)+'。':'';
      return '<div class="pb-total"><div><small>總模擬金額 · '+result.bets+' 注</small><strong>'+money(result.stake)+'</strong></div>'+
        '<div><small>全中派彩 · 連本金</small><strong>'+money(result.maxPayout)+'</strong></div></div>'+
        '<p class="pb-fine">'+(result.bets===1?'合計賠率':'全中回報倍數')+' × '+
        (result.bets===1?result.fullOdds:result.maxPayout/result.stake).toFixed(2)+'　最早到期 '+hk(result.expiresAt)+'</p>'+
        '<div class="pb-result-row pb-label"><span>整組試算</span><b>有賠率</b><b>無賠率</b></div>'+
        pair('預計 ROI',x=>pct(x.roi,true),'pb-return')+pair('預計淨損益',x=>(x.expectedProfit>0?'+':'')+money(x.expectedProfit))+
        pair('淨贏機率',x=>pct(x.profit))+pair('本金全失',x=>pct(x.wipeout))+
        '<details><summary>其他回報情景</summary>'+pair('全贏機率',x=>pct(x.fullWin))+
        pair('打和機率',x=>pct(x.even))+pair('淨輸機率',x=>pct(x.loss))+
        pair('預計派彩',x=>money(x.expectedPayout))+'</details>'+
        (comparison?'<p class="pb-fine">原模型　'+esc(lower+advice)+'</p>'+calibrationView(comparison):
          '<p class="'+(ok?'pb-good':'pb-caution')+'">'+esc(lower+advice)+'</p>')+
        compareView(legs,result)+historyNote(config.systems,legs,result.formula);
    }
    function slip() {
      const groups=current.selected;
      const notice='<p class="pb-note" role="status" '+(!note?'hidden':'')+'>'+esc(note)+'</p>';
      if (!groups.length) return notice+'<div class="pb-empty pb-start"><span>＋</span><strong>選兩場或以上</strong>'+
        '<p>點選項目直接加入，或先加入幾場，再查看雙線配搭。</p></div>';
      const prepared=results(groups);
      const manual=groups.some(g=>isPlayer(g.saved.leg));
      const {formulas,limits,single}=prepared;
      const valid=formulas.includes(formula);
      const controls='<div class="pb-control"><label>過關方式<select data-pb="formula" '+(groups.length<2?'disabled':'')+'>'+
        (!valid?opt(formula,groups.length<2?'待選場次':formula.replace('x',' 串 '),formula):'')+
        (formulas.length?formulas:[single]).filter(k=>k!==formula||valid).map(k=>opt(k,k.replace('x',' 串 '),formula)).join('')+
        '</select></label><label>每注 HK$<input data-pb="stake" type="text" inputmode="decimal" autocomplete="off" value="'+esc(stake)+'"></label></div>';
      return '<div class="pb-choices">'+groups.map(selectedRow).join('')+'</div>'+controls+
        '<div class="pb-recommend"><span>每注最低 '+money(limits.minStake)+'</span>'+
        (manual?'<span>球員入球 · 手動觀察</span>':
          action('recommend','試配雙線建議',groups.length<2||groups.some(g=>g.status)?'disabled':'','pb-primary'))+'</div>'+
        (manual?'<p class="pb-player-risk">球員出場估算有誤差，歷史以正分鐘代理，可能漏計補時入替。法定時間未上陣按退款一倍，'+
          '上陣無入球作負，烏龍球不計。只按馬會核實結果結算，不納入自動配搭或 AC1。</p>':'')+
        notice+'<div class="pb-candidate">'+proposal()+'</div><div class="pb-summary" aria-live="polite">'+summary(groups,prepared)+'</div>';
    }
    function schedule() {
      global.clearTimeout(timer);
      if (!finite(current.change)) return;
      timer=global.setTimeout(()=>refresh(),Math.max(20,Math.min(2147483647,current.change-clock()+5)));
      timer?.unref?.();
    }
    function draw() {
      if (destroyed) return;
      engine=config.engine||global.PitchAccumulator;
      if (!engine) {
        root.innerHTML='<p class="pb-empty">暫未載入過關試算工具。</p>';
        return;
      }
      const focused=root.ownerDocument?.activeElement;
      const saved=focused && root.contains(focused)?[focused.dataset.pb,focused.dataset.side,
        focused.dataset.match,focused.selectionStart,focused.selectionEnd]:null;
      const scroll=query('.pb-lines')?.scrollTop||0;
      current=lookup(clock());
      const games=current.games.filter(g=>g.search.includes(norm(filter)));
      const oldActive=active,oldMarket=market;
      setActive(games.some(g=>g.id===active)?active:games[0]?.id||'',market);
      next=games.find(g=>g.id!==active&&!picks.has(g.id));
      root.innerHTML='<div class="pb-title"><div><h2>自選過關</h2><span>私人模擬 · 香港時間</span></div>'+
        (config.onRefresh?action('reload','更新報價','','pb-light'):'')+'</div>'+
        '<div class="pb-grid"><div class="pb-picker">'+picker(games)+'</div>'+
        '<div class="pb-slip"><div class="pb-header"><h3>我的配搭 <span>'+picks.size+' 場</span></h3>'+
        (picks.size?action('clear','清空','','pb-text'):'')+'</div>'+
        slip()+'</div></div>'+
        '<div class="pb-bottom">每場限一項。同場過關不參與跨場配搭。試算假設場次獨立，未驗證可獲利，沒有下注功能。'+
        '<details><summary>配搭準則與風險</summary>每場只比較兩線預計淨 ROI 同達 +5% 的選項，按兩線較低全贏率排序，再比較較低 ROI。'+
        '不包含 F19 或球員入球。不同盤口的估計誤差會累積，逐場篩選亦有偏差。配搭只供比較，並非所有組合中的最優解。'+
        '報價會過期，馬會實際可售組合及限制以官方為準。</details></div>';
      const lines=query('.pb-lines');
      if (lines && oldActive===active && oldMarket===market) lines.scrollTop=scroll;
      if (saved?.[0]) {
        const match=[...root.querySelectorAll('[data-pb]')].find(el=>el.dataset.pb===saved[0]&&
          el.dataset.side===saved[1]&&el.dataset.match===saved[2]);
        match?.focus({preventScroll:true});
        if (saved[3]!=null) match?.setSelectionRange(saved[3],saved[4]);
      }
      schedule();
    }
    function refresh() {
      suggestion=null;
      note='';
      draw();
    }
    // A table row supplies an observed quote, never a replacement price or
    // prediction. Bind the offer to this snapshot, fixture and existing slip.
    function inspected(r) {
      if (destroyed||!engine||!r?.match||!current) return null;
      const m=r.match, id=String(m.id), game=current.valid.get(id), v=version(m);
      if (!game||game.m!==m||String(r.id)!==id||!/^FB\d{3,6}$/.test(m.front_id)||
          r.version!==v||m.quoted!==true||unavailable(m,clock())||r.observation) return null;
      const alias=r.key==='HDC', split=alias?m.asian:m.splits?.[r.key];
      const market=alias?'HDC:'+split?.line:r.key;
      const leg=game.catalog.get(market)?.find(l=>l.side===r.side);
      if (!leg||isPlayer(leg)||leg.version!==v||leg.alias!==alias||leg.split!==!!split||
          leg.price!==r.price||Number(leg.price.toFixed(2))!==r.price||r.line!==split?.line||!tracks.some(t=>leg[t]!=null)||
          (v==='F19'&&leg.sport==null)) return null;
      const model=v==='F1'?m:m.versions?.[v];
      const detail=alias?model?.asian:model?.splits?.[market];
      const valid=part=>part&&part.quoted!==false&&part.suspended!==true&&part.onSale!==false&&
        !['SUSPENDED','CLOSED','STOPPED'].includes(part.status)&&
        !part.sameGame&&!part.observation&&(!Object.hasOwn(part,'version')||part.version===v)&&
        ['id','front_id'].every(k=>!Object.hasOwn(part,k)||String(part[k])===String(m[k]))&&
        ['allUp','all_up'].every(k=>!Object.hasOwn(part,k)||part[k]===true)&&
        ['captured_at','expires_at','kickoff'].every(k=>!Object.hasOwn(part,k)||when(part[k])===when(m[k]));
      const sides=engine.sides(market);
      const exact=book=>engine.validBook(market,book)&&sides.every(s=>book[s]===leg.prices[s]);
      if (!valid(m)||!valid(model)||!exact(r.prices)||!exact(split?split.prices:m.prices?.[market])||
          split&&(!valid(split)||!valid(detail)||detail.line!==r.line||!exact(detail.prices))||
          !split&&model.prices?.[market]!==undefined&&!exact(model.prices[market])) return null;
      for (const t of tracks) {
        const displayed=r[t]??null;
        if (displayed!==leg[t]||displayed!=null&&config.blocked?.(m,v,t))return null;
      }
      const old=current.selected.find(s=>s.id===id);
      const first=old?.saved.leg;
      const action=old?.status?'review':!first?'add':keyOf(first)===keyOf(leg)?'same':'replace';
      const stamp=JSON.stringify([identity(m),id,v,market,r.side,leg.prices,leg.sport,leg.odds,
        leg.captured_at,leg.expires_at,action,first&&[keyOf(first),first.price]]);
      const label=l=>pickLabel(l)+' × '+price(l.price);
      return {id,market,action,stamp,label:label(leg),before:first?label(first):''};
    }
    function offer(r) {
      const check=inspected(r);
      if(!check)return null;
      const {id,market,action,label,before,stamp}=check;
      return {action,label,before,apply:confirmed=>add(id,market,r.side,{r,stamp,confirmed})};
    }
    function add(id,k,side,external=null) {
      if (destroyed || !engine) return false;
      if (k==='AGS') return false; // Require the specific live offer and a version.
      current=lookup(clock());
      if (external) {
        const next=inspected(external.r);
        if (!next||next.stamp!==external.stamp||next.id!==id||next.market!==k) return false;
        if (next.action==='replace'&&external.confirmed!==true) return false;
        if (next.action==='review'||next.action==='same') return true;
      }
      id=String(id);
      const g=current.valid.get(id);
      if (!g) { note='這場沒有可用的賽前報價。'; draw(); return false; }
      if (k==='HDC') k='HDC:'+g.m.asian?.line;
      const leg=k && g.catalog.get(k)?.find(l=>l.side===side);
      if (side!=null && !leg) { note='這項盤口已不適用，請重選。'; draw(); return false; }
      filter='';
      setActive(id,k);
      suggestion=null;
      note='';
      const pending=current.selected.find(s=>s.id===id && s.confirm);
      if (pending && leg && keyOf(pending.leg)===keyOf(leg)) { draw(); return false; }
      const ok=picks.has(id)&&!leg || setPick(g,leg||null);
      draw();
      return ok;
    }
    function addPlayer(id,offer,v) {
      if (destroyed||!engine) return false;
      current=lookup(clock());
      id=String(id);
      const game=current.valid.get(id);
      const leg=game?.players.find(p=>p.offer===offer&&p.leg.version===v)?.leg;
      suggestion=null;
      if (!leg) {
        note='球員、估算版本或報價已無法核實。請重新選擇。';
        draw();return false;
      }
      const pending=current.selected.find(s=>s.id===id&&s.status);
      if (pending?.saved.leg&&keyOf(pending.saved.leg)===keyOf(leg)) {
        note='請先確認新盤或移除舊選項。';draw();return false;
      }
      note='';
      filter='';
      setActive(id,'AGS');
      playerVersion=v;
      const applied=setPick(game,leg);
      draw();
      return applied;
    }
    function ticket() {
      if (destroyed||!engine) return null;
      const at=clock();
      if (!current||at>=current.change||at<current.now) refresh();
      const view=lookup(at);
      if (view.selected.length<2||view.selected.some(g=>g.status||!g.leg)) return null;
      const legs=view.selected.map(({leg,m})=>({
        id:leg.id,front_id:m.front_id,league:m.league,home:m.home,away:m.away,home_ch:m.home_ch,away_ch:m.away_ch,
        market:leg.market,side:leg.side,price:leg.price,captured_at:leg.captured_at,expires_at:leg.expires_at,
        kickoff:leg.kickoff,version:leg.version,odds:leg.odds,sport:leg.sport,
        ...(isPlayer(leg)?{source:leg.source,trial:true,name_en:leg.name_en,name_ch:leg.name_ch,
          team:leg.team,evidence:leg.evidence,updated_at:leg.updated_at}:{prices:leg.prices})
      }));
      const spec={formula,stake:amount(),now:at};
      const checked=engine.evaluate(legs,spec);
      if (!checked.ok||legs.some(isPlayer)&&!checked.odds&&!checked.sport) return null;
      // Do not return live references to the mutable source or UI selections.
      return JSON.parse(JSON.stringify({legs,...spec}));
    }
    function click(e) {
      if(e.target.closest('a[data-pb="history"]')?.dataset?.pb==='history'){
        const info=root.ownerDocument?.getElementById?.('system-study')?.querySelector('details');
        if(info)info.open=true;
        return;
      }
      const el=e.target.closest('button[data-pb]');
      if (!el || el.disabled || !root.contains(el) || !current) return;
      const {pb:cmd,match:id,side}=el.dataset;
      if (!['clear','remove','reload'].includes(cmd) && clock()>=current.change) {
        refresh();
        return;
      }
      const g=current.valid.get(active);
      const prev=suggestion;
      note='';
      suggestion=null;
      let jump=false;
      switch (cmd) {
        case 'reload': config.onRefresh?.(); return;
        case 'include': if (g) setPick(g,null); break;
        case 'next': if (next) setActive(next.id,'HAD'); break;
        case 'pick': return add(active,market,side);
        case 'player': {
          const exact=g?.players.find(p=>p.leg.version===playerVersion&&keyOf(p.leg)===side);
          if (exact) return addPlayer(active,exact.offer,playerVersion);
          return refresh();
        }
        case 'edit':
          filter='';
          setActive(id,picks.get(id)?.leg?.market);
          if (isPlayer(picks.get(id)?.leg)) playerVersion=picks.get(id).leg.version;
          jump=true;
          break;
        case 'remove': picks.delete(id); formula=''; break;
        case 'clear': picks.clear(); formula=''; comparing=false;points=3;break;
        case 'compare': comparing=!comparing;break;
        case 'useFormula': {
          const {ready,legs,formulas}=results(current.selected);
          if (!comparing || !ready || !formulas.includes(side)) return refresh();
          const proposal=engine.evaluate(legs,{stake:amount(),formula:side,now:clock()});
          if (!proposal.ok) return refresh();
          formula=side;
          break;
        }
        case 'minimum':
          stake=String(engine.limits(current.selected.map(s=>s.leg).filter(Boolean)).minStake);
          break;
        case 'confirm': {
          const row=current.selected.find(s=>s.id===id);
          if (row?.confirm) setPick(current.valid.get(id),row.leg);
          break;
        }
        case 'recommend': {
          const answer=recommend(current.selected,engine,amount(),formula,clock());
          if (answer.legs) suggestion=answer;
          else note=answer.message;
          break;
        }
        case 'apply':
          if (prev) {
            for (const leg of prev.legs) setPick(current.valid.get(leg.id),leg);
            setActive(active,picks.get(active)?.leg?.market);
          }
          break;
        case 'cancel': break;
        default: return;
      }
      draw();
      if (cmd==='useFormula') {
        query('.pb-compare-toggle')?.focus({preventScroll:true});
        query('.pb-total')?.scrollIntoView({block:'start'});
      }
      if (jump) query('.pb-picker')?.scrollIntoView({block:'nearest'});
    }
    function change(e) {
      const {value,dataset}=e.target;
      if (!current || clock()>=current.change) return refresh();
      switch (dataset.pb) {
        case 'fixture': setActive(value,'HAD'); break;
        case 'family': {
          const game=current.valid.get(active);
          if (value==='AGS'&&game?.players.length) {
            market='AGS';
            const existing=picks.get(active)?.leg;
            playerVersion=isPlayer(existing)?existing.version:'';
          } else market=[...game.catalog.keys()].find(k=>family(k)===value)||market;
          break;
        }
        case 'version':
          playerVersion=playerVersions.includes(value)?value:'';
          break;
        case 'market': market=value; break;
        case 'formula': formula=value; break;
        case 'points': if (['1','3','5'].includes(value)) points=+value; break;
        default: return;
      }
      refresh();
    }
    function input(e) {
      if (e.isComposing) return;
      const {value,dataset}=e.target;
      if (dataset.pb==='search') { filter=value; refresh(); }
      if (dataset.pb!=='stake') return;
      stake=value;
      if (!current || clock()>=current.change) return refresh();
      suggestion=null;
      note='';
      query('.pb-note').hidden=true;
      query('.pb-candidate').replaceChildren();
      query('.pb-summary').innerHTML=summary(current.selected);
    }
    function visible() {
      if (!root.ownerDocument.hidden && current && clock()>=current.change) refresh();
    }
    const handlers={click,change,input,compositionend:input};
    for (const [name,listener] of Object.entries(handlers)) root.addEventListener(name,listener);
    root.ownerDocument?.addEventListener('visibilitychange',visible);
    const api = Object.freeze({
      add,addPlayer,offer,ticket,refresh,
      update(nextRaw,nextOptions={}) {
        if (destroyed) return;
        data=nextRaw;
        config={...config,...nextOptions};
        refresh();
      },
      destroy() {
        destroyed=true;
        global.clearTimeout(timer);
        root.ownerDocument?.removeEventListener('visibilitychange',visible);
        for (const [name,listener] of Object.entries(handlers)) root.removeEventListener(name,listener);
        root.replaceChildren();
        root.classList.remove('pitch-builder');
        instances.delete(root);
        picks.clear();
        data=current=next=suggestion=null;
        config={};
      }
    });
    instances.set(root,api);
    draw();
    return api;
  }

  return Object.freeze({mount,catalogue,recommend,compareCorners,playerLeg,keyOf,pickLabel,historyNote});
});
