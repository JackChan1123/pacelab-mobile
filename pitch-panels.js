'use strict';
// Supplemental, provenance-separated panels. Never combine overlapping
// archival horizons, versions or source-specific return series.
window.PitchSquadState = function(m) {
    const item = m.lineup;
    if (!item) return 'missing';
    if ((item.id && String(item.id)!==String(m.id)) || (item.kickoff && Date.parse(item.kickoff)!==Date.parse(m.kickoff))) return 'invalid';
    const t = Date.now();
    if (!(Date.parse(item.captured_at)<=t && t<Date.parse(item.expires_at) && Date.parse(item.expires_at)<=Date.parse(m.kickoff))) return 'stale';
    if (item.confirmed===true && ['home','away'].every(side=>item[side]?.xi?.length===11)) return 'confirmed';
    return 'partial';
  };
window.PitchPeerState = function(m) {
  const p=m.versions?.F9?.panel;
  if (!p) return 'missing';
  const [modified,captured,server,expires,kick]=[p.modified_at,p.captured_at,p.server_at||p.captured_at,p.expires_at,m.kickoff].map(Date.parse);
  if (!(modified<=server && Math.abs(server-captured)<=120000 && Math.max(server,captured)<expires &&
        captured<kick && Math.max(server,captured)<=Date.parse(m.captured_at) && Date.parse(m.captured_at)<=Date.now()) ||
        (p.kickoff && Date.parse(p.kickoff)!==kick)) return 'invalid';
  if (Date.now()>=Math.min(expires,kick,Math.min(modified,captured)+48*3600000)) return 'stale';
  const rows=Object.values(p.quotes||{});
  const keys=['H','D','A'];
  const validBook=q=>{
    if (!keys.every(k=>Number.isFinite(q?.[k])&&q[k]>1&&q[k]<=500)) return false;
    const total=keys.reduce((sum,k)=>sum+1/q[k],0);
    return total>=.98 && total<1.35;
  };
  if (!Number.isInteger(p.books) || p.books<3 || rows.length!==p.books ||
      !keys.every(k=>Number.isFinite(p.had?.[k]) && p.had[k]>=0 && p.had[k]<=1) ||
      Math.abs(keys.reduce((a,k)=>a+p.had[k],0)-1)>1e-5 ||
      !rows.every(validBook)) return 'invalid';
  return 'ok';
};
window.PitchPanels = function({$, data, research, esc, pct, count, signed, finite, number, evText, option, values, unique, table, row, dash,
  lines,lineLabels,leagueName,marketName,teamName,hkTime,restore}) {
  const time = value => finite(Date.parse(value)) ? hkTime(value)+' HKT' : '—';
  const interval = v => Array.isArray(v)&&v.length===2&&v.every(finite) ? v.map(x=>signed(x)).join(' 至 ') : '—';
  const windows = {first:'首次封存', t60:'賽前 60 分鐘',t15:'賽前 15 分鐘',t5:'賽前 5 分鐘'};
  const windowName = k => windows[k] || k;
  const states = {pending:'待核對',partial:'部分核對',complete:'全部核對',void:'取消或無效',
    rescheduled:'改期',unresolved:'逾期待核',unpriced:'未配價'};
  const empty = (id,msg) => { $(id).innerHTML = dash(msg); };
  const stats = entries => '<div class="stat-strip">'+entries.map(([k,value,ref])=>`<div><small>${esc(k)}</small><strong>${value}</strong><span>${esc(ref||'')}</span></div>`).join('')+'</div>';

  function labelCells(id,columns) {
    for (const td of $(id).querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
  }
  // The external diagnosis is a historical reconstruction. Use only the
  // published series; the F20 exploratory period and live ledger stay separate.
  function renderExternal(id,available) {
    const section=$('external-study'), report=research?.external_roi;
    const results=(report?.market==='HAD'&&Array.isArray(report.rows)?report.rows:[])
      .filter(r=>r.external && available.has(r.version) && lines.includes(r.line) && !['F19','F20'].includes(r.version));
    section.hidden=!results.length || ['F20','F22','F22-XI'].includes(id);
    if (section.hidden) return;
    const names={main:'五大聯賽',extended:'擴充聯賽',xi:'歷史正選',impact:'球員配對',impact_xi:'球員配對及正選',
      panel:'多莊家配對',fpl_minutes:'英超上陣時間',fpl_news:'英超傷停'};
    const versions=unique(results.map(r=>r.version)), version=$('external-version'), line=$('external-line'), scope=$('external-scope');
    const groupName=r=>names[r.scope]||r.scope||'';
    version.innerHTML=values(versions,key=>key+' · '+groupName(results.find(r=>r.version===key)));
    if (versions.includes(id)) version.value=id;
    if (section.dataset.edition===id) restore('external-version');
    section.dataset.edition=id;
    restore('external-line');restore('external-scope');
    scope.parentElement.hidden=unique(results.map(r=>r.scope)).length<2;
    const net=r=>r?.bets>0?evText(r.roi):'—';
    function draws(r) {
      const p=r.pricing, d=p?.side?.D;
      if (!r.bets || p?.same_population!==true || p.bets!==r.bets || !p.side) return;
      if (d==null) return {bets:0,wins:0};
      return d.bets>=0 && d.bets<=r.bets ? d : undefined;
    }
    function cards(r,l) {
      const label='<article class="'+l+'"><p>'+esc(version.value)+' · '+lineLabels[l]+'</p>';
      if (!r) return label+'<div><b>暫缺</b></div></article>';
      const a=r.external,d=draws(a);
      if (!a.bets) return label+'<div><b>沒有達標選項</b></div><small>'+count(a.n)+' 場 · 零注，無法計算 ROI。</small></article>';
      const risks=[];
      if (a.days<30) risks.push('少於 30 個有下注的賽日，未列區間');
      if (a.roi>0 && finite(a.best_day_removed_roi) && a.best_day_removed_roi<=0) risks.push('剔除最佳日後未能維持盈利');
      if (d?.bets===a.bets) risks.push('所有試算均選和局');
      return label+'<div><strong>'+signed(a.roi)+'</strong><span>'+count(a.bets)+' 注 · '+count(a.days)+' 日</span></div>'+
        '<small>剔除最佳日　'+signed(a.best_day_removed_roi)+'</small>'+
        '<small>選和局　'+(d?count(d.bets)+' 注（'+pct(d.bets/a.bets)+'）'+(d.bets?' · 命中 '+count(d.wins)+' 注':''):'暫缺')+'</small>'+
        (risks.length?'<small class="flag">'+risks.join('。')+'。</small>':'')+'</article>';
    }
    function draw() {
      if (!section.open||section.hidden) return;
      const selected=results.filter(r=>r.version===version.value),first=selected[0];
      if (!first) return;
      $('external-cards').innerHTML=lines.map(l=>cards(selected.find(x=>x.line===l),l)).join('');
      const cols=['版本','外推場數','注數 ／ 日數','原測試 ROI','外推 ROI','剔除最佳日','和局佔比','和局 ROI','外推 95% 區間'];
      const records=results.filter(r=>r.line===line.value && (scope.value==='all'||r.scope===first.scope));
      const rows=records.map(r=>{
        const b=r.external,d=draws(b);
        return row('<button class="text" data-risk-edition="'+esc(r.version)+'">'+esc(r.version)+'</button>'+
          '<small>'+esc(r.alias?'同 '+r.alias:groupName(r))+'</small>',[
          count(b.n),count(b.bets)+' ／ '+count(b.days),net(r.development),net(b),b.bets?evText(b.best_day_removed_roi):'—',
          d?pct(d.bets/b.bets):'—',net(d),b.bets?interval(b.ci):'—'],r.version===version.value?'outcome':'');
      });
      $('external-report').innerHTML='<p class="diagnosis-copy">'+lineLabels[line.value]+' · 以每場最高預計淨 ROI 達 '+signed(report.threshold,0)+' 為門檻。最佳日按單日總損益計，和局佔比按試算注數計。'+
        (scope.value==='all'?'不同組別的覆蓋場次有別，請勿直接排名。':'同組別的有效場次仍可能不同。')+'</p>'+
        table(cols,rows,'rolling-table')+'<p class="table-note">2026/27 季中外推為海外歷史重建，與足智彩賽前封存分開。'+
        esc(report.note||'按賽日重抽區間，少於 30 個有下注的賽日不列。')+'</p>';
      labelCells('external-report',cols);
    }
    $('external-report').onclick=e=>{
      const key=e.target.closest('[data-risk-edition]')?.dataset.riskEdition;
      if (!versions.includes(key)) return;
      version.value=key;draw();section.scrollIntoView({block:'start'});
    };
    section.ontoggle=version.onchange=scope.onchange=line.onchange=draw;
    draw();
  }
  function renderPosterior(test,id,review) {
    const box=$('posterior-study'), line=$('post-line'), target=$('post-target'), base=$('post-base');
    box.hidden=id!=='F20'||(!test.fixed&&!test.annual);
    if (box.hidden) return;
    box.querySelector('summary').textContent='F20 · 24 格聯合機率與和局校準 · '+(review?'解封後探索':'八季逐年重訓');
    restore('post-line');restore('post-target');
    const labels={f8:'F8',no_draw:'不修正和局',point:'不計強度變異',f17:'F17',market:'市場去水',baseline:'聯賽平均'};
    function reports() {
      const fixed=test.fixed?.[line.value],annual=test.annual?.[line.value];
      const rows=[];
      if(fixed) rows.push([review?'解封後探索':'固定模型',fixed,true]);
      if(!review&&annual) {
        if (annual.all) rows.push(['逐季合計',annual.all,true]);
        for (const year of Object.keys(annual).filter(k=>/^\d{4}$/.test(k)).sort()) rows.push([year+'/'+String(+year+1).slice(-2),annual[year]]);
      }
      return rows;
    }
    function draw() {
      if (!box.open || box.hidden) return;
      const samples=reports(),metric=target.value,key=base.value;
      const cols=['時段','F20 場數','F20 NLL','對照 NLL','配對場數','同場差距 ／ 95% 區間','預測和局','實際和局'];
      const result=r=>typeof r?.[metric]==='number'?{n:r.n,mean:r[metric]}:r?.[metric];
      const rows=samples.map(([title,report,bold])=>{
        const a=report.metrics?.f20, x=result(a), y=result(report.metrics?.[key]),pair=report.contrasts?.[metric]?.[key];
        const valid=finite(pair?.[0])&&pair?.[2]>0, ci=pair?.[1];
        const score=valid&&Math.abs(pair[0])<.000005?'≈ 0.00000':valid?scoreDiff(pair[0],0):'—';
        const delta=valid?score+'<small>'+(ci?.length===2&&ci.every(finite)?ci.map(q=>number(q,5)).join(' 至 '):'—')+'</small>':'—';
        return row(esc(title),[count(x?.n),number(x?.mean,5),number(y?.mean,5)+(y?.n!==x?.n&&y?.n?'<small>'+count(y.n)+' 場</small>':''),
          valid?count(pair[2]):'—',delta,pct(a?.draw_forecast,2),pct(a?.draw_actual,2)],bold?'outcome':'');
      });
      const fixed=test.fixed?.[line.value]?.metrics?.f20;
      const intro=review?'2026/27 賽果解封後的探索分析，沒有獨立盲測。':'固定模型採 2023/24 校準。逐季重訓使用各季之前的資料，合計與固定模型樣本有重疊，不可相加。';
      $('post-report').innerHTML='<p class="diagnosis-copy">'+intro+' 選定研究線的固定模型和局偏差為 '+signed(fixed?.draw_bias,2)+'，分組校準誤差為 '+pct(fixed?.draw_ece,2)+'。</p>'+
        table(cols,rows,'rolling-table')+'<p class="table-note">NLL 愈小愈好。兩線按各自資料估算。各模型列出可評分場次的平均 NLL，同場差距只在共同場次計算，用 F20 減對照，區間按賽日重抽。和局率按各時段完整主客和樣本計。缺乏對照時留空。</p>';
      labelCells('post-report',cols);
    }
    function choose(initial=false) {
      const prev=base.value;
      const keys=Object.keys(labels).filter(key=>reports().some(([,r])=>finite(r.contrasts?.[target.value]?.[key]?.[0])));
      base.innerHTML=keys.length?values(keys,k=>labels[k]):option('','暫無對照');
      if (keys.includes(prev)) base.value=prev;
      if (initial===true) restore('post-base');
      draw();
    }
    line.onchange=target.onchange=choose;
    box.ontoggle=base.onchange=draw;
    choose(true);
  }
  function renderTopPicks(g) {
    const rules={either:'任一線達標',both:'兩線同選',odds:'有賠率',sport:'無賠率'};
    const records=g?.version!=='F19'&&Array.isArray(g?.top_picks)?g.top_picks.filter(r=>Object.hasOwn(rules,r.rule)):[];
    $('top-picks').hidden=!records.length;
    $('top-returns').replaceChildren();
    if (!records.length) return;
    $('top-window').textContent=g.version+' · '+windowName(g.horizon)+' · 所有玩法及盤線';
    const columns=['規則','涵蓋 ／ 選中','待核 ／ 作廢 ／ 未解','已結算','贏 ／ 贏半 ／ 走','輸半 ／ 輸','預計 ROI','淨損益','淨 ROI'];
    const items=records.map(r=>{
      const list=(...keys)=>keys.map(k=>count(r[k])).join(' ／ ');
      return row(rules[r.rule],[list('covered','selected'),list('pending','void','unresolved'),count(r.bets),
        list('wins','half_wins','pushes'),list('half_losses','losses'),(r.bets>0?signed(r.avg_ev):'—')+
          (r.selected>0&&finite(r.selected_ev)?'<small>全選 '+signed(r.selected_ev)+'</small>':''),
        r.bets>0?number(r.profit):'—',r.bets>0?evText(r.roi):'—']);
    });
    $('top-returns').innerHTML=table(columns,items,'rolling-table')+
      '<p class="table-note">只計啟用後已封存的跨場首選，每個規則每場最多一注。預計 ROI 首行與淨 ROI 只計相同的已結算選項。「全選」為全部已選項目的平均預計 ROI，包含待核。按版本和時點分開，排除 F19。上方玩法和模型篩選只套用於下方單盤分析。各規則可重複選中同一項，不可與單盤回報相加。</p>';
    labelCells('top-returns',columns);
  }
  function renderLedger(f) {
    const valid = g => g && Number.isInteger(g.matches) && g.matches>=0 && Number.isInteger(g.confirmed) &&
      g.confirmed>=0 && g.confirmed<=g.matches && Array.isArray(g.rows);
    const groups = Array.isArray(f?.groups) && f.groups.length ? f.groups.filter(valid) :
      valid(f) ? [{...f,version:'F1',horizon:'first'}] : [];
    $('archive-controls').hidden = $('return-title').hidden = $('forward-scoring').hidden = !groups.length;
    $('recent').hidden = true;
    $('forward-count').textContent = '';
    $('archive-status').textContent = '';
    if (!groups.length) {
      renderTopPicks(null);
      empty('settled','尚未收到核實的賽前封存及核算記錄。');
      return;
    }
    const choose = (el, keys, preferred, label) => {
      const prev = el.value;
      el.innerHTML = values(keys,label);
      if (keys.includes(prev)) el.value=prev;
      else if (keys.includes(preferred)) el.value=preferred;
    };
    const v = $('ledger-version'), h = $('ledger-window'), mk = $('ledger-market'), ln = $('ledger-line');
    choose(v,unique(groups.map(g=>g.version)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})),'F1',k=>k);
    for (const id of ['ledger-version','ledger-line']) restore(id);
    function setWindow(initial) {
      const keys = unique(groups.filter(g=>g.version===v.value).map(g=>g.horizon))
        .sort((a,b)=>Object.keys(windows).indexOf(a)-Object.keys(windows).indexOf(b));
      choose(h,keys,'first',windowName);
      if (initial) restore('ledger-window');
      setMarket(initial);
    }
    const selected = () => groups.find(g=>g.version===v.value&&g.horizon===h.value);
    function setMarket(initial) {
      const keys = unique([...selected().rows,...(selected().metrics||[])].map(r=>r.market));
      keys.sort((a,b)=>Number(b==='HAD')-Number(a==='HAD'));
      choose(mk,['',...keys],'',k=>k?marketName(k):'全部玩法');
      if (initial) restore('ledger-market');
      draw();
    }
    function draw() {
      const g = selected();
      renderTopPicks(g);
      const filter = r=>(!mk.value||mk.value===r.market) && (!ln.value||ln.value===r.model);
      const eligible = g.rows.filter(r=>lines.includes(r.model) && r.bets>0 && finite(r.roi));
      const results = eligible.filter(filter).map(r=>row(esc(marketName(r.market)),[
        `<span class="${r.model}">${lineLabels[r.model]}</span>`,count(r.bets),number(r.profit),evText(r.roi)
      ]));
      $('forward-count').textContent = '已封存 '+count(g.matches)+' 場　·　已核對 '+count(g.confirmed)+' 場';
      const tally = Object.entries(states).filter(([key])=>finite(g[key]) && g[key]>0)
        .map(([key,label])=>label+' '+count(g[key])+' 場');
      const info = f.status || {};
      const notes = [tally.join('　·　'),finite(Date.parse(info.checked_at))?'全部記錄最近核查 '+time(info.checked_at):'',
        finite(info.due)?'全體到期 '+count(info.due)+' 場':''].filter(Boolean);
      const errors = (info.errors || []).filter(Boolean);
      $('archive-status').innerHTML = (notes.length ? '<p>'+esc(notes.join('　·　'))+'</p>':'') +
        (errors.length ? '<p class="neg">核算待處理　'+esc(errors.slice(0,3).join('　'))+'</p>' : '');
      const note = ln.value==='market' ? '去水市場只提供預測評分，不計算試算回報。' :
        results.length ? '只計已核對的模擬投注，每注一單位。' :
        eligible.length ? '這組篩選沒有可報告的試算。' : '未有已結算的試算，暫不計算 ROI。';
      const heading = results.length ? table(['玩法','模型','模擬注數','淨損益','淨 ROI'],results,'ledger') : '';
      const period=h.value==='first'?'首次封存保留本版每場最早合資格的記錄。':
        '本時點採用截止前已完成封存、且於截止時仍有效的最近一份記錄。截點前 '+(h.value==='t5'?10:15)+' 分鐘內擷取的合資格快照可逐次替換。';
      $('settled').innerHTML = heading+`<p class="table-note">${note}${period}已核對包含部分核對。首次及賽前 60、15、5 分鐘分開核算，收到封存後才列出。同場記錄不能相加。</p>`;
      const columns=['玩法','預測來源','已核對場次','NLL','Brier','首選命中率'];
      const sources={...lineLabels,market:'去水市場'};
      const scores=(g.metrics||[]).filter(r=>r.n>0&&Object.hasOwn(sources,r.model)&&filter(r)).sort((a,b)=>
        Number(b.market==='HAD')-Number(a.market==='HAD')||a.market.localeCompare(b.market,'en',{numeric:true})||
        Object.keys(sources).indexOf(a.model)-Object.keys(sources).indexOf(b.model));
      const metrics=scores.map(r=>row(esc(marketName(r.market)),[
        '<span class="'+r.model+'">'+sources[r.model]+'</span>',count(r.n),number(r.nll,5),number(r.brier,5),pct(r.top1,2)
      ]));
      const missing=g.metrics?.length?'這組篩選未有可用的已核對預測。':'尚未收到可評分的賽果。';
      $('forward-metrics').innerHTML=(metrics.length?table(columns,metrics,'forward-score'):'')+
        '<p class="table-note">'+(metrics.length?'只計封存時有完整報價、賽後已核實的預測。NLL 和 Brier 愈低愈好，各線應比較同一批賽事。普通盤及半球盤以報價倒數歸一作參照。整球及四分之一球盤按主隊或大盤的全贏至全輸五種結果評分，不列市場參照。':missing)+'</p>';
      for (const td of $('forward-metrics').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
      const recent = g.recent || (f.recent||[]).filter(r=>r.version===v.value && r.horizon===h.value);
      $('recent').hidden = !recent.length && !g.matches;
      if (!recent.length) {
        empty('recent-list','最近發布的明細未包含這個版本及時點。上方核算仍使用本組的完整記錄。');
        return;
      }
      const entries = recent.map(r=>{
        const original = data.matches.find(m=>m.id===r.id);
        const home = teamName(r,'home') || (original&&teamName(original,'home')), away = teamName(r,'away') || (original&&teamName(original,'away'));
        const title = home && away ? [home,'對',away].join(' ') : r.front_id||r.id;
        const ref=home && away && r.front_id ? esc(r.front_id)+' · ':'';
        const close=r.closed && r.status==='partial'?' · 已截止':'';
        const check=finite(Date.parse(r.checked_at))?'<small>已查 '+esc(time(r.checked_at))+'</small>':'';
        const cutoff=h.value==='first'?null:Date.parse(r.kickoff)-Number(h.value.slice(1))*60000;
        const open=finite(cutoff)&&Date.now()<cutoff?'<small>可更新至 '+esc(time(new Date(cutoff).toISOString()))+'</small>':'';
        const next=!r.closed && finite(Date.parse(r.next_check))?'<small>預計再查 '+esc(time(r.next_check))+'</small>':open;
        return row(esc(title)+'<small>'+ref+esc(time(r.kickoff))+'</small>',[esc(time(r.captured_at)),esc(time(r.generated)),esc(time(r.archived_at)),esc(states[r.status]||r.status)+close+check+next,
          count(r.verified),count(r.waiting),count(r.skipped)]);
      });
      $('recent-list').innerHTML = table(['賽事及開賽時間','擷取時間','推算時間','封存時間','狀態','已核對','待核','略過'],entries,'archive-table')+
        '<p class="table-note">最近 '+count(recent.length)+' 筆明細按版本和時點列出全場進度，玩法及模型篩選只適用於回報和預測評分。部分核對的場次只計已有結算的玩法，已截止的未核實部分保留缺值。</p>';
    }
    v.onchange = ()=>setWindow(false);
    h.onchange = ()=>setMarket(false);
    ln.onchange = mk.onchange = draw;
    setWindow(true);
  }

  function renderMovement(movement) {
    const horizons=['first','t60','t15'];
    const groups=movement?.target==='t5'&&Array.isArray(movement.groups)?movement.groups.filter(r=>
      r?.version && horizons.includes(r.horizon) && lines.includes(r.line) && r.market && r.n>0):[];
    $('movement').hidden=!groups.length;
    if (!groups.length) return;
    const version=$('move-version'),early=$('move-window'),model=$('move-line'),mk=$('move-market');
    const reasons={no_slot:'沒有該時點的封存',archive:'未能讀取封存',identity:'賽事資料不一致',
      reference:'封存資料不符',expired:'未符合時效',unquoted:'報價不完整',threshold:'缺少門檻',
      no_forecast:'未有有效預測',not_later:'時序不符或使用同一快照',invalid:'記錄未能核實'};
    const missed=items=>Object.entries(items||{}).filter(([,n])=>n>0).map(([k,n])=>(reasons[k]||k)+' '+count(n)+' 場').join('、');
    const decimal=x=>finite(x)?(x>0?'+':'')+number(x,5):'—';
    const pp=x=>finite(x)?(x>0?'+':'')+number(100*x,2):'—';
    const choose=(el,keys,label,initial)=>{
      const previous=el.value;
      el.innerHTML=values(keys,label);
      if (keys.includes(previous)) el.value=previous;
      if (initial) restore(el.id);
    };
    const paint=(id,columns,records)=>{
      $(id).innerHTML=table(columns,records,'gap-table');
      for (const td of $(id).querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    };
    $('move-time').textContent='截至 '+time(movement.asof);
    function draw() {
      const r=groups.find(g=>g.version===version.value&&g.horizon===early.value&&g.line===model.value&&g.market===mk.value);
      if (!r) return;
      const ratio=(a,b)=>count(a)+' / '+count(b);
      const sample=(n,selected)=>n>0?count(selected)+' 場達標':'缺少有效預測';
      $('move-summary').innerHTML=stats([
        ['兩次預測均可核對',ratio(r.paired,r.n),'配對率 '+pct(r.coverage,1)],
        ['早段有預測',count(r.early)+' 場',sample(r.early,r.early_selected)],
        ['T5 有預測',count(r.late)+' 場',sample(r.late,r.late_selected)],
        ['早段達標可換價',r.early_selected?ratio(r.fixed?.n,r.early_selected):'—',r.early_selected?'覆蓋率 '+pct(r.selected_coverage,1):r.early?'早段沒有選注':'缺少早段預測']
      ]);
      const sets=[['每場最高估算',r.top],['僅早段達標',r.fixed]];
      const fixed=sets.map(([label,q])=>row(label,[count(q?.n),...['higher','equal','lower'].map(k=>q?.n?count(q[k]):'—'),
        decimal(q?.log_price),pp(q?.fair_delta),signed(q?.early_ev,2),signed(q?.fixed_ev,2)]));
      paint('move-fixed',['早段選項','場次','早價較高','同價','早價較低','平均對數價差','去水機率差','原估算','換價估算'],fixed);
      const choices=[['早段預測 × T5 價',r.repriced],['T5 預測 × T5 價',r.reselected]];
      const compare=choices.map(([label,q])=>row(label,[count(q?.n),...['kept','switched','dropped','added','neither']
        .map(k=>q?.n?count(q[k]):'—')]));
      paint('move-switch',['重選方式','可比較場次','同選','改選','退出','新增','兩次均觀望'],compare);
      const counts=[['早段',r.early_missing],['T5',r.late_missing],['配對',r.invalid_pairs]]
        .map(([title,items])=>missed(items)?title+' · '+missed(items):'').filter(Boolean);
      const explain=counts.length?counts.join('。')+'。':'兩個時點均沒有已記錄的缺漏。';
      if (!r.top?.n) $('move-fixed').innerHTML='<p class="diagnosis-copy">'+esc(explain)+'這組未有可比較的早價與 T5 價。</p>';
      const details=sets.map(([label,q])=>row(label,[count(q?.n),number(q?.gap_minutes),number(q?.late_minutes),
        decimal(q?.fair_log),signed(q?.fair_edge,2)]));
      paint('move-details',['早段選項','場次','兩次相隔（分鐘）','T5 擷取距開賽（分鐘）','去水對數差','以 T5 機率估算早價'],details);
      $('move-details').innerHTML='<p class="table-note">'+esc(explain)+'</p>'+$('move-details').innerHTML+
        '<p class="table-note">時差採用實際擷取時間的平均值。兩次均按各自的報價倒數歸一。去水對數差為 ln（T5 去水機率 ÷ 早段去水機率）。早價乘 T5 去水機率減一只供比較。含走盤或半注的盤口不計這些去水項目。</p>';
    }
    function options(initial=false) {
      let rows=groups.filter(r=>r.version===version.value);
      choose(early,horizons.filter(k=>rows.some(r=>r.horizon===k)),windowName,initial);
      rows=rows.filter(r=>r.horizon===early.value);
      choose(model,lines.filter(k=>rows.some(r=>r.line===k)),k=>lineLabels[k],initial);
      rows=rows.filter(r=>r.line===model.value);
      choose(mk,unique(rows.map(r=>r.market)).sort((a,b)=>Number(b==='HAD')-Number(a==='HAD')),marketName,initial);
      draw();
    }
    choose(version,unique(groups.map(r=>r.version)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})),k=>k,true);
    version.onchange=early.onchange=model.onchange=()=>options();
    mk.onchange=draw;
    options(true);
  }

  const news = {injured:'受傷',suspended:'停賽',doubtful:'上陣成疑',unavailable:'未能上陣'};
  const positions = {GK:'門將',G:'門將',DF:'後衛',D:'後衛',MF:'中場',M:'中場',FW:'前鋒',F:'前鋒'};
  const squadState = window.PitchSquadState;
  function coverage(m,status) {
    const c=m.player_coverage;
    if (!c || !c.home && !c.away) return '';
    const confirmed=status==='confirmed' && c.confirmed && !c.identity_conflict;
    const details=['home','away'].map(side=>{
      const entry=c[side]||{};
      const countXI=confirmed&&finite(entry.matched)?count(entry.matched)+' / 11 人':'暫缺';
      const days=finite(entry.team_days)?'距開賽 '+count(entry.team_days)+' 天':'未有近期球隊名單';
      const warning=entry.stale_over45?' · 超過 45 天，資料偏舊':'';
      const games=entry.fpl_games>0?' · FPL 補充 '+count(entry.fpl_games)+' 場':'';
      return `<article><h4>${esc(teamName(m,side))}</h4>
        <p>預計正選　${count(entry.estimated)} 人<br>已確認正選配對　${countXI}</p>
        <p class="${warning?'neg':''}">${days}${games}${warning}</p></article>`;
    });
    return '<div class="coverage"><h3>球員資料覆蓋 · 只限 F4 系列</h3><div class="rosters">'+details.join('')+
      '</div><p>F4 以近期出場記錄估算人選。F4-XI 另需兩隊已確認正選，每隊至少配對 9 人才推算。天數按上一份可用出場記錄至本場開賽日計算。</p></div>';
  }
  const absenceNote='<p>本季缺少與早期訓練資料一致的完整逐場傷停記錄。F2 至 F5 未採用當前傷停情報。F6 只用英超 FPL 明確受傷、停賽及位置資料，排除上陣成疑。西甲傷停只供查閱。</p>';
  function renderNews(m,enabled) {
    const news=m.versions?.F6?.news, target=$('news-state');
    target.hidden=!enabled || !news;
    target.replaceChildren();
    if (target.hidden) return;
    const weights=lines.map(line=>{
      const w=news.weights?.[line];
      const text=finite(w)&&m.versions.F6.predictions?.[line]?.HAD ?
        pct(w,0)+(w===0?' · 與 F5 同線機率相同':''):'暫缺';
      const p=m.versions.F6.predictions?.[line]?.HAD, base=m.versions.F5?.predictions?.[line]?.HAD;
      const ids=['H','D','A'];
      const revised=w>0 && ids.every(key=>finite(base?.[key]) && finite(p?.[key]));
      const delta=revised?'<small>較 F5 主／和／客　'+ids.map(k=>{
        const d=(p[k]-base[k])*100;
        return (d>0?'+':'')+number(d);
      }).join(' ／ ')+' 個百分點</small>':'';
      return `<span class="${line}">${lineLabels[line]}修正權重　${text}${delta}</span>`;
    });
    const counts={diff_out:'受傷及停賽合計',diff_suspended:'停賽',diff_keeper:'門將',diff_defence:'後防'};
    const effects=Object.entries(counts).filter(([key])=>finite(news[key])).map(([key,label])=>
      label+' '+(news[key]>0?'+':'')+number(news[key],0)+' 人');
    const age=finite(news.age_hours)?'擷取時距開賽 '+number(news.age_hours,1)+' 小時':'擷取距開賽時數未提供';
    const near=news.near_kickoff||news.age_hours<3?'<p class="neg">距開賽不足 3 小時。歷史測試使用較早的周初快照，此時點的回報有待核實。</p>':'';
    target.innerHTML='<h3>F6 · 英超 FPL 賽前傷停</h3><p>'+age+'　·　名單有效至 '+esc(time(m.lineup?.expires_at))+'</p>'+
      near+(effects.length?'<p>主隊減客隊　'+effects.join('　·　')+'</p>':'')+
      '<div>'+weights.join('')+'</div><p>兩線以驗證季決定修正權重。只計明確受傷及停賽，位置分類有重疊，不計上陣成疑。</p>';
  }
  function renderImpact(m,id,isLive,eligible) {
    const box=$('impact-state');
    const impact=m.versions?.[id]?.impact;
    box.hidden=!['F11','F11-XI'].includes(id) || !eligible || !impact;
    box.replaceChildren();
    if (box.hidden) return;
    const current=!isLive||['confirmed','partial'].includes(squadState(m));
    const status=[['core','球員歷史'],['reported','傷停'],['xi','正選']].map(([key,label])=>{
      const value=impact.availability?.[key];
      const ok=key==='core'||current;
      const state=value===true?(ok?'可用':'失效'):value===false?'缺資料':'未提供';
      return '<span>'+label+' <b>'+state+'</b></span>';
    });
    const headings=['相對 F8','主勝','和局','客勝'];
    const rows=lines.map(line=>{
      const pred=m.predictions?.[line]?.HAD, base=m.versions?.F8?.predictions?.[line]?.HAD;
      const keys=['H','D','A'];
      const available=keys.every(k=>finite(pred?.[k])&&finite(base?.[k]));
      const diffs=keys.map(k=>{
        if (!available) return '—';
        const value=Number(((pred[k]-base[k])*100).toFixed(2));
        return (value>0?'+':'')+number(value);
      });
      return row('<span class="'+line+'">'+lineLabels[line]+'</span>',diffs);
    });
    const xi=id==='F11-XI'?(isLive?'只在正選已確認時試算。':'歷史正選為賽後還原，不能當作賽前預測。'):'本版不使用本場正選。';
    box.innerHTML='<h3>'+id+' · 球員資料與主客和變動</h3><div class="impact-source">'+status.join('')+'</div>'+
      table(headings,rows,'impact-delta')+'<p>各項為本版減同線 F8 的預測機率，單位為百分點。只反映模型間的差異，不能推斷球員的因果影響。'+xi+'</p>';
  }
  const exposureFlags={...news,unknown:'傷停不詳',clear:'未列入傷停'};
  const exposureTeam=$('exposure-team'), exposureOrder=$('exposure-order');
  exposureTeam.innerHTML=option('home','主隊')+option('away','客隊');
  for (const id of ['exposure-team','exposure-order']) restore(id);
  function renderExposure(m,enabled,isLive,expired) {
    const box=$('exposure'), details=$('exposure-list'), x=m.versions?.F14?.exposure;
    box.hidden=!enabled||!x;
    $('exposure-grid').replaceChildren();
    if (box.hidden) return;
    const available=x.availability||{};
    const flags=lines.map(line=>{
      const label=!m.predictions?.[line]?.HAD?'暫缺':x[line]?.news===true?'採用傷停':
        x[line]?.news===false?'未採用傷停':'未提供傷停用法';
      return '<b class="'+line+'">'+lineLabels[line]+'線 · '+label+'</b>';
    });
    $('exposure-info').innerHTML='<p>正選及分鐘屬模型推估，未核實本場先發。'+
      (available.six?'兩隊都有最少 6 場往績。':'')+
      (available.starts_known===false?'部分過往正選身分由上陣時間推估。':'')+'</p><div class="impact-source">'+flags.join('')+'</div>'+
      (expired?'<p class="neg">傷停快照已失效，暫停顯示受影響的球員估算。</p>':'');
    const sides=['home','away'].filter(s=>x[s]?.players?.length);
    details.hidden=expired||!isLive||!sides.length;
    if (details.hidden) return;
    const previous=exposureTeam.value;
    exposureTeam.innerHTML=values(sides,s=>(s==='home'?'主 · ':'客 · ')+teamName(m,s));
    if (sides.includes(previous)) exposureTeam.value=previous;
    function draw() {
      const side=x[exposureTeam.value], order=exposureOrder.value;
      const info=[count(side.players.length)+' 人',finite(side.games)?'往績 '+count(side.games)+' 場':'',
        finite(side.age)?'最近一場距開賽 '+count(side.age)+' 天':'',
        finite(side.flagged)?'傷停提示 '+count(side.flagged)+' 人':'',
        finite(side.unlinked)?'未配對 '+count(side.unlinked)+' 人':'',
        finite(side.reserve_minutes)?'其他人選 '+number(side.reserve_minutes,1)+' 分鐘':''].filter(Boolean);
      const columns=['球員','預計分鐘','正選','後備上陣','未上陣','原正選估算','原預計分鐘','上場分鐘'];
      const rows=[...side.players].sort((a,b)=>(b[order]??-1)-(a[order]??-1)).map(p=>{
        const name=p.name||'FPL #'+(p.id??'—');
        const sub=[positions[p.position]||p.position,exposureFlags[p.status]||p.status].filter(Boolean).join(' · ');
        const bar=finite(p.minutes)?'<i aria-hidden="true" data-measure="width:'+Math.min(100,Math.max(0,p.minutes/90*100))+'%"></i>':'';
        return row(esc(name)+'<small>'+esc(sub)+'</small>',[number(p.minutes,1)+bar,pct(p.p_start),
          pct(p.p_sub),pct(p.p_absent),pct(p.prior_start),number(p.prior_minutes,1),number(p.last_minutes,0)]);
      });
      $('exposure-grid').innerHTML='<p>'+info.join('　·　')+'</p>'+table(columns,rows,'exposure-table')+
        '<p>原估算只參考過去上陣記錄。傷停提示不代表已確認缺席。預計分鐘只用以分析球員上陣情況，不計算投注損益。</p>';
      for (const td of $('exposure-grid').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    exposureTeam.onchange=exposureOrder.onchange=draw;
    draw();
  }
  function renderPlayerScores(v,id) {
    const box=$('exposure-study');
    box.hidden=id!=='F14'||!v.weights;
    if (box.hidden) return;
    const weights=lines.map(line=>{
      const detail=['core','news'].map(key=>{
        const value=v.weights?.[line]?.[key], w=finite(value)?value:value?.weight;
        return (key==='core'?'上陣歷史 ':'傷停 ')+pct(w,0)+(w===0?'（不修正）':'');
      });
      return '<p class="'+line+'">'+lineLabels[line]+'線　'+detail.join('　·　')+'</p>';
    });
    $('exposure-report').innerHTML='<div class="table-note">'+weights.join('')+
      '<p>雙方均有至少六場記錄 '+count(v.six_n)+' 場　·　有傷停資料 '+count(v.news_n)+' 場</p></div>';
    if (v.subset) {
      const labels={six:'兩隊皆有六場往績',news:'有傷停資料',six_news:'兩者兼備'};
      const columns=['子樣本','研究線','場次','相對 F8','95% 區間','相對純往績修正','95% 區間'];
      const rows=Object.entries(labels).flatMap(([key,label])=>lines.map(line=>{
        const item=v.subset[key]?.[line];
        if (!item) return '';
        const compare=entry=>[finite(entry?.[0])?scoreDiff(entry[0],0):'—',
          entry?.[1]?.length===2?entry[1].map(x=>number(x,5)).join(' 至 '):'—'];
        return row(label,[lineLabels[line],count(item.f8_?.[2]),...compare(item.f8_),...compare(item.history_)]);
      })).filter(Boolean);
      if (rows.length) $('exposure-report').innerHTML+=table(columns,rows,'gap-table')+
        '<p class="table-note">主客和 NLL 差為 F14 減同場對照，負值反映誤差較低。純往績修正不加入最新出勤消息。各子樣本有重疊，區間按日重抽。</p>';
      for (const td of $('exposure-report').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    const players=v.players, all=players?.all;
    if (!all) return;
    const labels={all:'所有候選',news:'有傷停快照',history_only:'純歷史資料',injured:'受傷',suspended:'停賽',doubtful:'上陣成疑',clear:'快照未列傷停'};
    const cols=['樣本','球員場次','實際分鐘','預計分鐘','模型 MAE','原估算 MAE','上場分鐘 MAE','正選 Brier','缺席 Brier'];
    const rows=Object.entries(labels).filter(([k])=>players[k]).map(([k,name])=>{
      const p=players[k];
      return row(name,[count(p.n),number(p.actual,1),number(p.expected,1),number(p.mae),number(p.prior_mae),
        number(p.last_mae),number(p.brier,4),number(p.absence_brier,4)],k==='all'?'outcome':'');
    });
    $('exposure-report').innerHTML+=stats([
      ['預估正選命中',pct(all.p_start_hits,2),count(all.xi_sheets)+' 份正選名單'],
      ['原估算命中',pct(all.prior_start_hits,2),'只用往績'],
      ['上場分鐘排序命中',pct(all.last_minutes_hits,2),'按上場分鐘排列'],
      ['未涵蓋上陣分鐘',pct(all.unseen_minutes,2),'未列入候選的正選 '+pct(all.unseen_starts,2)]
    ])+table(cols,rows,'rolling-table')+
      '<p class="table-note">正選命中按每隊估計前 11 人與實際正選重疊比例計算。分鐘欄是球員每場平均值，MAE 為平均絕對誤差，愈低愈好。原估算不加入傷停，上場分鐘直接沿用前一場。下方傷停組與快照組重疊，不可合計。球員評分與主客和損益分開。</p>';
    for (const td of $('exposure-report').querySelectorAll('.rolling-table tbody td')) td.dataset.label=cols[td.cellIndex];
  }
  function renderAnnual(v,id) {
    $('annual-study').hidden=id!=='F16'||!v.annual;
    if ($('annual-study').hidden) return;
    const line=$('annual-line'),target=$('annual-target'),base=$('annual-base');
    const names={recent:'當年版本',previous:'前一年版本',market:'去水市場',independent:'三項獨立相乘'};
    restore('annual-line'); restore('annual-target');
    function draw() {
      const joint=target.value==='dependency', key=base.value;
      const metrics=v.annual[line.value]||[];
      const columns=['球季','場次','F16 NLL',names[key]+' NLL','差距 ／ 95% 區間',
        ...(joint?[]:['F16 Brier','F16 ROI','對照 ROI'])];
      const sim=r=>r?.bets>0?evText(r.roi)+'<small>'+count(r.bets)+' 注</small>':'—';
      const rows=metrics.map(r=>{
        const p=r[target.value], a=p?.f16, b=p?.[key], d=(joint?r.joint_contrasts:r.contrasts)?.[key];
        const matched=finite(d?.[2])&&d[2]===a?.n&&a?.n===b?.n;
        const band=matched && d?.[1]?.length===2?d[1].map(x=>number(x,5)).join(' 至 '):'—';
        const name=r.season==null?'全期':r.season+'/'+String((+r.season+1)%100).padStart(2,'0');
        return row(esc(name),[count(d?.[2]),number(a?.nll,5),number(b?.nll,5),
          matched?scoreDiff(a.nll,b.nll)+'<small>'+band+'</small>':'—',
          ...(joint?[]:[number(a?.brier,5),sim(a),sim(b)])],r.season==null?'outcome':'');
      });
      $('annual-report').innerHTML=table(columns,rows,'rolling-table')+
        '<p class="table-note">F16 將當年與前一年同線模型的聯合分布各取一半，沒有用現時版本回填過往預測。差距為同場 F16 減對照，負值表示 F16 誤差較低。區間按比賽日重抽。'+
        (joint?'三項事件只檢視入球、角球及犯規大細的聯合機率，不計算派彩。':'主客和只計有報價的可核對場次，零注不計 ROI。')+
        '七季資料與上方的開發測試期有重疊，不可相加。</p>';
      for (const td of $('annual-report').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    function switchBase(initial) {
      const prior=base.value;
      const options=['recent','previous',target.value==='dependency'?'independent':'market'];
      base.innerHTML=values(options,k=>names[k]);
      if (options.includes(prior)) base.value=prior;
      if (initial) restore('annual-base');
      draw();
    }
    target.onchange=()=>switchBase(false);
    line.onchange=base.onchange=draw;
    switchBase(true);
  }
  function renderMix(block,id) {
    const grid=block.validation_grid, candidates=line=>grid?.[line]?.candidates||[];
    const weights=unique(lines.flatMap(line=>candidates(line).map(c=>c.weight))).filter(finite).sort((a,b)=>a-b);
    $('mix-study').hidden=id!=='F10' || !weights.length;
    $('mix-report').replaceChildren();
    if ($('mix-study').hidden) return;
    const scope=lines.map(line=>lineLabels[line]+' '+count(grid[line]?.n)+' 場').join('　·　');
    const rows=weights.map(w=>row(pct(w,0),lines.map(line=>{
      const c=candidates(line).find(c=>c.weight===w);
      if (!finite(c?.combined_nll)||!finite(c?.had_nll)) return '—';
      const chosen=block.weights?.[line]===w;
      return (chosen?'<strong class="'+line+'">已選 </strong>':'')+
        number(c.combined_nll+c.had_nll,5)+'<small>'+number(c.combined_nll,5)+' + '+number(c.had_nll,5)+'</small>';
    })));
    $('mix-report').innerHTML=table(['F8 權重','有賠率','無賠率'],rows,'mix-table')+
      '<p class="table-note">驗證季　'+esc(scope)+'。每格列出 72 格聯合 NLL 與主客和 NLL 的總和，下方為兩項分數。各線選最小值，同分時取較接近 50% 的權重。此季用來選權重，與樣本外測試分開。</p>';
  }
  function renderTransfer(v,id) {
    $('transfer-study').hidden=id!=='F12'||!(v.all_sport?.metrics||v.channels);
    if ($('transfer-study').hidden) return;
    const sample=$('transfer-sample');
    restore('transfer-sample');
    function draw() {
      const all=sample.value==='all';
      const records=Object.entries((all?v.all_sport?.metrics:v.channels)||{});
      const contrasts=all?v.all_sport?.contrasts:v.contrasts;
      const headers=['模型','場次','平均和局預測','和局比例','和局 NLL','勝負 NLL','主客和 NLL','F12 減對照 ／ 95% 區間'];
      const rows=records.map(([model,r])=>{
        const focus=lines.includes(model), line=model.includes('odds')?'odds':'sport';
        const comparison=contrasts?.[line+' minus '+model];
        const label=(focus?'F12 ':'')+(v.models?.[model]||lineLabels[model]||model);
        const paired=finite(comparison?.[0])&&r.n===comparison[2];
        const band=paired&&comparison[1]?.length===2?comparison[1].map(x=>number(x,5)).join(' 至 '):'—';
        return row(esc(label),[count(r.n),pct(r.draw_forecast,2),pct(r.draw_actual,2),number(r.draw_nll,5),
          number(r.decisive_nll,5),number(r.nll,5),paired?scoreDiff(comparison[0],0)+'<small>'+band+'</small>':'—'],
          focus?'outcome':'');
      });
      $('transfer-report').innerHTML=rows.length?table(headers,rows,'rolling-table')+
        '<p class="table-note">'+esc(v.test||'')+'。所有模型均在五大聯賽測試。F12 額外使用 13 個聯賽訓練，與同線「只訓練五大」比較可查看整套訓練改動。'+
        (all?'本表按全場賽果計分，不要求半場記錄或報價。':'本表只計雙線有完整報價及可核實賽果的場次。')+
        '和局 NLL 評估是否打和，勝負 NLL 只評分非和局的勝方。主客和 NLL 差距為同場 F12 減對照，負值代表 F12 較低。</p>':
        dash('此樣本未有可用的模型比較。');
      for (const td of $('transfer-report').querySelectorAll('tbody td')) td.dataset.label=headers[td.cellIndex];
    }
    sample.onchange=draw;
    draw();
  }
  function renderPool(v,id) {
    $('pool-study').hidden=id!=='F13'||!(v.prequential||v.lower||v.all_model);
    if ($('pool-study').hidden) return;
    const line=$('pool-line'), base=$('pool-base');
    restore('pool-line');
    restore('pool-base');
    const stat=r=>r?.bets>0?evText(r.roi):'—';
    const describe=r=>count(r?.bets)+' 注 · '+(r?.bets>0?interval(r.ci):'—');
    function draw() {
      const l=line.value, ref=base.value;
      const full=v.all_model?.[l], price=v.metrics?.find(r=>r.market==='HAD' && r.model===l), lower=v.lower?.[l];
      const seasons=Object.entries(v.prequential?.[l]||{});
      $('pool-benchmark').hidden=!seasons.length;
      $('pool-report').innerHTML=stats([
        ['可評分場次 NLL',number(full?.nll,5),count(full?.n)+' 場'],
        ['有完整報價 NLL',number(price?.nll,5),count(price?.n)+' 場'],
        ['原規則 ROI',stat(price),describe(price)],['保守規則 ROI',stat(lower),describe(lower)]
      ])+'<p class="table-note">'+esc(v.test||'')+'。第一格不額外按結算價篩選。保守規則先將各項機率扣除約 1.282 倍校準參數標準差，最低為零，再按 +5% 門檻試算。只反映參數估計的不確定度，不能當作賽果區間。ROI 的 95% 區間按日重抽，這些測試不改動賽前候選。</p>';
      if (!seasons.length) return;
      const title=ref==='f8'?'F8':'去水市場';
      const headers=['球季','配對場次','F13 NLL',title+' NLL','NLL 差距 ／ 95% 區間','F13 Brier','原規則 ROI','保守規則 ROI'];
      const simulation=r=>stat(r)+'<small>'+count(r?.bets)+' 注</small>';
      const entries=seasons.map(([year,t])=>{
        const all=year==='all', label=all?'全期':/^\d{4}$/.test(year)?year+'/'+String((+year+1)%100).padStart(2,'0'):year;
        const delta=t['delta_'+ref];
        const matched=finite(delta?.[2])&&delta[2]===t.f13?.n&&t[ref]?.n===t.f13?.n;
        const range=matched&&delta?.[1]?.length===2?delta[1].map(x=>number(x,5)).join(' 至 '):'—';
        return row(esc(label),[count(delta?.[2]),number(t.f13?.nll,5),number(t[ref]?.nll,5),
          matched?scoreDiff(t.f13.nll,t[ref].nll)+'<small>'+range+'</small>':'—',
          number(t.f13?.brier,5),simulation(t.f13),simulation(t.lower)],all?'outcome':'');
      });
      $('pool-report').innerHTML+='<h3>逐季重訓 · 各季只用此前資料校準</h3>'+table(headers,entries,'rolling-table')+
        '<p class="table-note">逐季資料屬開發期測試，與固定訓練期成績分開。每季按同場有價樣本比較，差距為 F13 減'+title+'，負值表示 F13 的 NLL 較低。只比較主客和，聯賽篩選不適用。</p>';
      for (const td of $('pool-report').querySelectorAll('tbody td')) td.dataset.label=headers[td.cellIndex];
    }
    line.onchange=base.onchange=draw;
    draw();
  }
  function renderPeers(m,enabled,isLive) {
    const panel=m.versions?.F9?.panel, state=window.PitchPeerState(m);
    $('peer-state').hidden=!enabled;
    $('peer-odds').hidden=state!=='ok';
    $('peer-grid').replaceChildren();
    if (!enabled) return;
    const variance=finite(panel?.dispersion)?'去水機率分歧 '+number(panel.dispersion*100,2)+' 個百分點。':'';
    if (!isLive) {
      $('peer-odds').hidden=true;
      $('peer-context').innerHTML=panel?'<p>歷史重建 · '+count(panel.books)+' 間海外莊家　'+variance+
        ' 海外歷史試算按 Bet365 報價結算，沒有逐家報價時間。</p>':'<p>沒有本場海外報價的歷史配對記錄。</p>';
      return;
    }
    let info='';
    if (panel) {
      const fields=[['海外檔更新',panel.modified_at],['海外檔擷取',panel.captured_at],['馬會擷取',m.captured_at],['海外檔有效至',panel.expires_at]];
      info='<dl>'+fields.map(([key,ts])=>'<div><dt>'+key+'</dt><dd>'+esc(time(ts))+'</dd></div>').join('')+'</dl>';
    }
    if (state!=='ok') {
      const problem=state==='stale'?'海外報價檔已過期。':state==='invalid'?'未能核實海外報價或時間。':'本場沒有可配對的海外報價檔。';
      $('peer-context').innerHTML=info+'<p>'+problem+'暫停有賠率線試算。無賠率線獨立檢查馬會報價。</p>';
      return;
    }
    const signedTime=Date.parse(panel.modified_at)-Date.parse(m.captured_at);
    const lag=finite(signedTime)&&Math.abs(signedTime)>36000?'海外檔案更新較馬會擷取'+(signedTime>0?'遲':'早')+number(Math.abs(signedTime)/3600000,2)+' 小時。':'';
    $('peer-context').innerHTML='<p><b>'+count(panel.books)+' 間海外莊家</b>　'+variance+'</p>'+info+
      '<p>'+lag+'檔案時間不等於逐家報價時間，不能假設可同步成交。前瞻試算只按馬會報價。</p>';
    const keys=['H','D','A'];
    const entries=Object.entries(panel.quotes).map(([id,q])=>row(esc(id),keys.map(k=>number(q[k]))));
    entries.push(row('去水中位機率',keys.map(k=>pct(panel.had[k],2)),'outcome'));
    $('peer-grid').innerHTML=table(['海外莊家','主勝','和局','客勝'],entries,'peer-table')+
      '<p class="table-note">逐家以冪次法去水，按結果取中位數後歸一。分歧以三項機率跨莊家標準差的均方根計算。品牌可能共用報價來源。</p>';
  }
  function renderPeerScores(test) {
    const audit=test.panel, coverage=audit?.coverage?.test;
    $('peer-study').hidden=!coverage;
    $('peer-report').replaceChildren();
    if (!coverage) return;
    const checks=[['profit','標準規則'],['best_profit','另須高於各家最高報價']];
    const sample=test.metrics?.find(r=>r.model==='odds' && r.market==='HAD')?.n;
    const columns=['有賠率線 · 條件','注數','命中','估算回報','淨損益','淨 ROI','95% 區間'];
    const rows=checks.filter(([key])=>audit.settled?.[key]).map(([key,title])=>{
      const r=audit.settled[key], n=r.n;
      return row(title,[count(n),count(r.wins),n?signed(r.estimated):'—',n?number(r.profit):'—',
        n?evText(r.roi):'—',n?interval(r.ci):'—']);
    });
    $('peer-report').innerHTML=stats([
      ['測試範圍',count(coverage.rows),'場'],
      ['海外報價齊備',count(coverage.eligible),'至少 '+count(audit.min_books)+' 間'],
      ['配對 Bet365',count(coverage.paired),'三項報價齊備'],
      ['平均莊家數',number(coverage.mean_books,1),'海外報價齊備場次']])+
      (rows.length?table(columns,rows,'risk-table peer-score'):'')+
      '<p class="table-note">以上為測試期價格覆蓋。回測只計有賽果且符合測試條件的配對場次'+
      (finite(sample)?'，共 '+count(sample)+' 場':'')+'。標準規則按 Bet365 非收市價，取單場最高估算回報且達 '+signed(audit.edge)+' 的一項。第二行另要求買價高於其他莊家對同一選項的最高原價。兩種試算有重疊，不能相加。海外價格未必同時可用，亦不能代表足智彩派彩。</p>';
    for (const td of $('peer-report').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
  }
  let lastState;
  $('squad-toggle').onclick = () => {
    $('squad').hidden = !$('squad').hidden;
    $('squad-toggle').setAttribute('aria-expanded',String(!$('squad').hidden));
  };
  function renderLineup(m) {
    const item = m.lineup;
    const live = !!m.kickoff && (m.group!=='extended' || !!item);
    $('squad-toggle').hidden = !live;
    if (!live) {
      $('squad').hidden = true;
      $('squad-toggle').setAttribute('aria-expanded','false');
      return;
    }
    const status = lastState = squadState(m);
    const absences = status==='invalid'?0:['home','away'].reduce((n,s)=>n+(item?.[s]?.absences?.length||0),0);
    $('squad-toggle').textContent = status==='stale'?'陣容與傷停 · 已過期':
      (status==='confirmed'?'正選已確認':'未確認正選')+(absences?' · 傷停情報 '+absences:' · 傷停');
    if (!item || status==='invalid') {
      $('squad-view').innerHTML=dash('未有這場的已核實陣容或傷停資料。資料不足不代表全員可上陣。')+absenceNote+coverage(m,status);
      return;
    }
    const list = (entries,render) => '<ul>'+entries.map(p=>'<li>'+render(p)+'</li>').join('')+'</ul>';
    const teams = ['home','away'].map(side=>{
      const s = item[side] || {};
      const lineup = status==='confirmed'?list(s.xi,p=>
        `<b>${esc(p.shirt??'—')}</b>${esc(p.name)} <small>${esc(positions[p.position]||p.position||'')}</small>`):'<p>本場正選尚未核實。</p>';
      const injuries = s.absences?.length ? list(s.absences,p=>
        `<strong>${esc(p.name)}</strong>　${esc(news[p.status]||p.status)}<small>${esc([p.detail,p.source,p.published_at?time(p.published_at):''].filter(Boolean).join(' · '))}</small>`):
        '<p>'+(s.absences_known?'來源沒有列出傷停情報。':'未取得可靠傷停名單。')+'</p>';
      return `<article><h3>${esc(teamName(m,side))}</h3><h4>正選</h4>${lineup}<h4>傷停情報</h4>${injuries}</article>`;
    }).join('');
    const meta = unique((item.sources||[]).filter(s=>s.source).map(s=>s.source+(s.captured_at?' 取自 '+time(s.captured_at):''))).join('、');
    const notes = (item.issues||[]).map(esc).join('　');
    const header = status==='stale'?'名單快照已過期，暫停顯示。':'來源標示的傷停或疑問不等於已確認缺席。';
    $('squad-view').innerHTML = `<p>${esc(header)}</p>${absenceNote}${status!=='stale'?'<div class="rosters">'+teams+'</div>':''}<p>${esc(meta)}　整理於 ${esc(time(item.captured_at))}　有效至 ${esc(time(item.expires_at))}</p>${notes?'<p>'+notes+'</p>':''}${coverage(m,status)}`;
  }
  const checkLineup = m=>{ if (!$('squad-toggle').hidden && m.kickoff && squadState(m)!==lastState) renderLineup(m); };

  function renderPolicy(version,id) {
    const available=lines.some(key=>version.policy?.[key]);
    $('policies').hidden=!available;
    $('risk-table').replaceChildren();
    $('risk-context').textContent='';
    if (!available) return;
    const select=$('risk-line');
    restore('risk-line');
    const names={raw5:'原機率',cal5:'校準機率',lower5:'校準後加保守門檻',cal5_cap:'校準後每日首注'};
    function draw() {
      const item=version.policy[select.value];
      const report=item?.report||item;
      const rule=report?.policies;
      $('risk-context').textContent=[id,version.test,'主客和 · 所有聯賽',rule?'可配價 '+count(report.n)+' 場':''].filter(Boolean).join('　');
      if (!rule || report.line && report.line!==select.value) {
        empty('risk-table','本版這條線未有選注測試。');
        return;
      }
      const rows=Object.entries(names).filter(([k])=>rule[k]).map(([k,title])=>{
        const r=rule[k], active=r.bets>0;
        const placed=count(r.bets)+(finite(r.days)?' / '+count(r.days):'');
        return row(title,[placed,pct(r.coverage),active?pct(r.hit):'—',active?signed(r.ev):'—',
          active?evText(r.roi):'—',active?number(r.drawdown):'—',number(r.per_match,4),active?interval(r.ci):'—']);
      });
      const columns=['固定規則','注數 / 賽日','覆蓋率','命中率','模型估算','淨 ROI','最大回撤','每場損益','ROI 95% 區間'];
      const note=['海外歷史模擬，未證實可持續盈利。規則只用作研究，不影響上方候選或前瞻核算。'];
      if (id.endsWith('-XI')) note.push('正選為賽後還原，不能確認當時是否已公開。');
      if (version.test?.includes('開發') || report.end<='2026-06-30') {
        note.push('選注規則在檢視此期的 F1 結果後才制定。');
      }
      note.push('區間未校正多次比較，注數少時個別賽果可大幅改變回報。');
      if (Object.values(rule).some(r=>r.bets>0 && r.days<30)) note.push('少於 30 個活躍賽日不列 ROI 區間。');
      if (report.calibration_end) note.push('機率校準樣本截至 '+report.calibration_end+'。');
      const quality=report.common;
      if (finite(quality?.raw?.nll)&&finite(quality.calibrated?.nll)) {
        note.push('可配價場次的 NLL 由 '+number(quality.raw.nll,5)+' 變為 '+number(quality.calibrated.nll,5)+'。');
      }
      const threshold=signed(report.threshold??.05,0);
      const risk=rule.lower5;
      const change=finite(risk?.change_vs_raw)?'保守門檻相對原規則，每場平均損益差 '+number(risk.change_vs_raw,4)+' 單位'+
        (Array.isArray(risk.change_ci)?'，95% 區間 '+risk.change_ci.map(x=>number(x,4)).join(' 至 '):'')+'。':'';
      $('risk-table').innerHTML='<p class="table-note">'+esc(note.join(''))+'</p>'+table(columns,rows,'risk-table')+
        '<p class="table-note">每場按估算回報最高且達 '+threshold+' 的項目模擬一注。保守門檻要求扣除校準誤差後仍達 '+threshold+'，每日首注只保留當日第一項合資格選擇。每注一單位，最大回撤按每日累積損益由高位回落計算。每場損益計入觀望場次，零注時不計 ROI。'+change+'減少注數可減少虧損，單憑這點無法判斷能否獲利。</p>';
      for (const td of $('risk-table').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    select.onchange=draw;
    draw();
  }

  function renderStress() {
    const data=research?.stress;
    const rows=Array.isArray(data?.rows)?data.rows:[];
    $('stress').hidden=$('stress-link').hidden=!rows.length;
    if (!rows.length) return;
    const fields=['version','line','policy','period','scenario'];
    const defaults={version:'F8',line:'odds',policy:'cal5',period:'全部',scenario:'113'};
    const pick=k=>$('stress-'+k);
    const scenario=k=>k==='original'?'原始報價':finite(data.scenarios?.[k])?
      '水位 '+pct(data.scenarios[k]-1,0)+' · 倒數和 '+number(data.scenarios[k]):k;
    const label={line:k=>lineLabels[k]||k,period:k=>({'2018–23':'前六季','2024–25':'後兩季','全部':'全部八季'})[k]||k,
      policy:k=>({raw5:'原機率',cal5:'校準機率'})[k]||k,scenario};
    const money=x=>finite(x)?(x>0?'+':x<0?'−':'')+number(Math.abs(x)):'—';
    const amount=x=>'<span class="'+(x>0?'pos':x<0?'neg':'')+'">'+money(x)+'</span>';
    const roi=x=>x?.bets>0?'<span class="'+(x.roi>0?'pos':x.roi<0?'neg':'')+'">'+signed(x.roi,2)+'</span>':'—';
    function paint(key,columns,entries) {
      $(key).innerHTML=table(columns,entries,'gap-table');
      for (const td of $(key).querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    function draw() {
      const group=rows.filter(r=>fields.slice(0,4).every(k=>r[k]===pick(k).value));
      const selected=group.find(r=>r.scenario===pick('scenario').value);
      $('stress-compare').hidden=!group.length;
      if (!selected || !selected.original || !selected.fixed || !selected.reselected) {
        empty('stress-summary','未有這組調價測試的結果。');
        for (const key of ['stress-table','stress-grid','stress-note']) $(key).replaceChildren();
        return;
      }
      const s=selected;
      $('stress-summary').innerHTML=stats([
        ['原注保留率',pct(s.retention,2),'保留 '+count(s.retained)+' · 退出 '+count(s.dropped)+' · 新增 '+count(s.added)],
        ['只改價損益差',amount(s.price_delta),'維持原注及方向'],
        ['再重選損益差',amount(s.selection_delta),'改價後再用 '+signed(data.threshold,0)+' 門檻'],
        ['合共損益差',amount(s.total_delta),'重選減同場原注 · 單位']
      ]);
      const limit=s.version==='F9'?'F9 只計至少三間海外莊家報價完整的樣本。':'';
      $('stress-note').textContent='可評 '+count(s.n)+' / '+count(s.base_n)+' 場，升價 '+count(s.higher)+' 場。'+
        '略過 '+count(s.skipped)+' 場，涉及 '+count(s.skipped_bets)+' 注，原損益 '+money(s.skipped_profit)+' 單位。'+
        '計入略過的原注後，整體保留率為 '+pct(s.overall_retention,2)+'。'+limit+'每注一單位。';
      const columns=['情境','注數','命中','命中率','均價','估算回報','淨損益','淨 ROI'];
      const entries=[['同場原價原注',s.original],['調價保留原注',s.fixed],['調價後重選',s.reselected]].map(([name,item])=>
        row(name,[count(item.bets),count(item.wins),pct(item.hit,2),number(item.mean_price),evText(item.ev),amount(item.profit),roi(item)],
          item===s.reselected?'outcome':''));
      paint('stress-table',columns,entries);
      const compare=group.map(r=>row('<button class="text" data-scenario="'+esc(r.scenario)+'">'+esc(scenario(r.scenario))+'</button>',
        [count(r.n),count(r.original?.bets),roi(r.original),roi(r.fixed),pct(r.retention,2),count(r.reselected?.bets),roi(r.reselected)],
        r===selected?'outcome':''));
      paint('stress-grid',['選擇情境','場次','原注數','原 ROI','保留原注 ROI','保留率','重選注數','重選 ROI'],compare);
    }
    for (const key of fields) {
      const el=pick(key), choices=unique(rows.map(r=>r[key]));
      el.innerHTML=values(choices,label[key]||(k=>k));
      if (choices.includes(defaults[key])) el.value=defaults[key];
      restore(el.id);
      el.onchange=draw;
    }
    $('stress-grid').onclick=e=>{
      const id=e.target.closest('button')?.dataset.scenario;
      if (!id) return;
      pick('scenario').value=id;
      draw();
      $('stress').scrollIntoView({block:'start'});
      pick('scenario').focus({preventScroll:true});
    };
    draw();
  }
  function renderRolling() {
    const versions=(research?.versions||[]).filter(v=>v.rolling?.rows?.length);
    $('rolling').hidden=$('rolling-link').hidden=!versions.length;
    if (!versions.length) return;
    const version=$('roll-version'), line=$('roll-line'), policy=$('roll-policy'), group=$('roll-group');
    version.innerHTML=values(versions.map(v=>v.id),id=>id);
    version.hidden=versions.length===1;
    for (const key of ['roll-version','roll-line','roll-policy']) restore(key);
    const detail=(main,sub)=>main+'<small>'+sub+'</small>';
    const active=(r,k)=>r.bets>0 && finite(r[k]);
    const result=(r,k='roi')=>active(r,k)?evText(r[k]):'—';
    const ci=(r,k='ci')=>r.bets>0?interval(r[k]):'—';
    const yearly=r=>/^\d{4}\/(\d{2}|\d{4})$/.test(r.period);
    const total=r=>r.period==='全部';
    const seasonCount=r=>r.active_seasons>0?count(r.positive_seasons)+' / '+count(r.active_seasons):'—';
    function dependencies(block) {
      const items=(block.dependency||[]).filter(r=>r.line===line.value)
        .sort((a,b)=>Number(total(a))-Number(total(b)) || String(a.period).localeCompare(String(b.period)));
      $('roll-dependency').hidden=!items.length;
      $('roll-dep-table').replaceChildren();
      if (!items.length) return;
      const columns=['球季','場次','聯合 NLL','獨立 NLL','差距','差距 95% 區間'];
      const rows=items.map(r=>{
        const label=/^\d{4}$/.test(r.period)?r.period+'/'+String((+r.period+1)%100).padStart(2,'0'):r.period;
        const {values,band}=dependenceComparison(r);
        return row(esc(label),[...values,band],total(r)?'outcome':'');
      });
      $('roll-dep-table').innerHTML=table(columns,rows,'risk-table')+
        '<p class="table-note">F8 '+lineLabels[line.value]+'線 · 每季只比較同時有入球、角球和犯規結果的場次。差距為聯合分布減獨立相乘的 NLL，負值表示聯合分布誤差較低。區間按日期重抽。選注規則及主客和分組不影響本表。</p>';
      for (const td of $('roll-dep-table').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    function render() {
      const block=versions.find(v=>v.id===version.value).rolling;
      $('roll-extra').textContent=version.value==='F9'?'F9 限海外多莊家報價完整的配對場次，與其他版本的樣本範圍不同。':'';
      dependencies(block);
      const selection=r=>r.line===line.value && r.policy===policy.value;
      const pool=block.rows.filter(selection);
      const full=pool.find(total);
      const mode=group.querySelector('[aria-pressed=true]').dataset.group;
      const isLeague=mode==='league', isYear=mode==='season';
      const list=isLeague?(block.leagues||[]).filter(r=>selection(r) && total(r)):
        isYear?pool.filter(yearly).sort((a,b)=>a.period.localeCompare(b.period)):pool.filter(r=>!yearly(r));
      $('roll-context').textContent=version.value+' · 主客和 · 海外歷史重建';
      $('roll-summary').innerHTML=!full?'':stats([
        ['全期試算',count(full.bets)+' 注',count(full.n)+' 場 · '+count(full.days)+' 賽日'],
        ['全期淨 ROI',result(full),'按日 95% 區間 '+ci(full)],
        ['盈利季 / 有注球季',seasonCount(full),'按季 ROI 95% 區間 '+ci(full,'season_ci')],
        ['剔除最佳一季後',result(full,'best_season_removed_roi'),'剔除最佳一天後 '+(active(full,'best_day_removed_roi')?signed(full.best_day_removed_roi):'—')]
      ]);
      if (!list.length) {
        empty('roll-results','此分組尚未有逐季重訓記錄。');
        return;
      }
      const main=isLeague?'聯賽':isYear?'球季':'球季開始年份';
      const headings=[main,'場次','NLL ／ 市場','注數 ／ 賽日','命中 ／ 均價','淨損益','收市估算','剔除最佳一天','淨 ROI ／ 按日 95% 區間'];
      if (!isYear) headings.push('盈利季 ／ 有注球季','剔除最佳一季','按季 95% 區間');
      const peak=Math.max(.01,...list.map(r=>active(r,'roi')?Math.abs(r.roi):0));
      function plot(r) {
        if (!active(r,'roi')) return '—';
        const width=Math.abs(r.roi)/peak*50;
        const bar='<i aria-hidden="true"><b class="'+(r.roi<0?'debit':'credit')+'" data-measure="width:'+width+'%"></b></i>';
        return detail('<div class="contribution">'+bar+result(r)+'</div>',ci(r));
      }
      const rows=list.map(r=>{
        const header=isLeague?leagueName(r.venue):r.period;
        const closing=finite(r.close_n)&&r.close_n>0?detail(result(r,'close_fair_roi'),count(r.close_n)+' 注'):result(r,'close_fair_roi');
        const cells=[count(r.n),detail(number(r.nll,4),number(r.market_nll,4)),
          detail(count(r.bets),count(r.days)),detail(count(r.wins),number(r.mean_price)),
          active(r,'profit')?number(r.profit):'—',closing,result(r,'best_day_removed_roi'),plot(r)];
        if (!isYear) cells.push(seasonCount(r),result(r,'best_season_removed_roi'),ci(r,'season_ci'));
        return row(esc(header),cells,!isLeague && total(r)?'outcome':'');
      });
      $('roll-results').innerHTML=table(headings,rows,'rolling-table');
      for (const td of $('roll-results').querySelectorAll('tbody td')) td.dataset.label=headings[td.cellIndex];
    }
    group.onclick=e=>{
      if (!e.target.dataset.group) return;
      for (const b of group.children) b.setAttribute('aria-pressed',String(b===e.target));
      render();
    };
    version.onchange=line.onchange=policy.onchange=render;
    render();
  }

  const labels = {
    price:{lt2:'低於 2', '2_3':'2 至 <3','3_5':'3 至 <5','5_8':'5 至 <8',ge8:'8 或以上'},
    side:{H:'主勝',D:'和局',A:'客勝'}, rank:{favourite:'熱門',middle:'次熱',longshot:'冷門'},
    edge:{'05_10':'+5 至 <10%','10_20':'+10 至 <20%','20_50':'+20 至 <50%',ge50:'+50% 或以上'},
    vig:{lt04:'低於 4%','04_06':'4 至 <6%',ge06:'6% 或以上'}
  };
  const groupName = (kind,k) => kind==='league'?leagueName(k):kind==='season'&&/^\d{4}$/.test(k)?k+'/'+String(+k+1).slice(-2):labels[kind]?.[k]||k;
  function renderAttribution(line) {
    const info=research?.attribution;
    const report=info?.lines?.[line];
    $('attribution').hidden=!report?.delta;
    if (!report?.delta) return;
    const change=report.delta, select=$('attrib-group');
    const effect=(x,d=2)=>finite(x)?(x>0?'+':'')+number(x*100,d):'—';
    const names={same:'兩版同選',removed:'只限 F1',added:'只限 F2',switch:'兩版選項不同',neither:'兩版均觀望'};
    const pairCI=(bounds,format)=>Array.isArray(bounds)&&bounds.length===2&&bounds.every(finite)?bounds.map(x=>format(x)).join(' 至 '):'—';
    const headline=stats([
      ['F1 淨 ROI',evText(report.f1?.roi),count(report.f1?.bets)+' 注'],
      ['F2 淨 ROI',evText(report.f2?.roi),count(report.f2?.bets)+' 注'],
      ['淨 ROI 差（百分點）',effect(change.roi),'95% 區間 '+pairCI(change.roi_ci,effect)],
      ['淨損益差（單位）',number(change.profit),'每場平均 '+number(change.per_match,4)+' 單位']
    ]);
    $('attrib-context').textContent=lineLabels[line]+' · 共 '+count(info.n)+' 場 · F2 減 F1';
    function draw() {
      const kind=select.value, grouped=kind==='groups';
      const blocks=Object.entries(report[kind]||{});
      const header=(k)=>grouped?names[k]||k:kind==='switches'&&/^[HDA]{2}$/.test(k)?
        labels.side[k[0]]+' → '+labels.side[k[1]]:groupName(kind,k);
      const columns=['分類','場次','F1 注數','F2 注數','F1 損益','F2 損益','損益差',grouped?'對 ROI 差的貢獻（百分點）':'NLL 差'];
      const rows=blocks.map(([k,v])=>row(esc(header(k)),[count(v.n),count(v.f1?.bets),count(v.f2?.bets),
        number(v.f1?.profit),number(v.f2?.profit),number(v.profit),grouped?effect(v.roi_contribution):number(v.nll,5)]));
      const summary=grouped?'各組按兩版各自總注數計算對 ROI 差的貢獻，五組相加為整體 ROI 差。':
        kind==='switches'?'只列兩版均有試算且選擇不同的場次。箭頭由 F1 指向 F2。':'每組按相同比賽比較。';
      const part=rows.length?table(columns,rows,'risk-table'):dash('這組對照沒有符合條件的比賽。');
      const stage=finite(report.ind_changed)?'使用獨立分布的 F2 對照組與 F1 有 '+count(report.ind_changed)+' 場選擇不同。':'';
      const nll=finite(change.nll)?'全部同場 NLL 差為 '+number(change.nll,5)+'，95% 區間 '+pairCI(change.nll_ci,x=>number(x,5))+'。':'';
      $('attrib-results').innerHTML=headline+'<p class="diagnosis-copy">'+nll+stage+'</p>'+part+
        '<p class="table-note">兩版沿用同一批海外報價和 +5% 門檻，損益以每注一單位計算，觀望當作零損益。'+summary+'此為事後分析，不能據此將差距歸因於個別特徵。</p>';
      for (const td of $('attrib-results').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    select.onchange=draw;
    draw();
  }
  function diagnose() {
    const info = research?.diagnosis;
    $('diagnosis').hidden = $('diagnosis-link').hidden = !info?.lines;
    if (!info?.lines) return;
    const model = $('diagnosis-line'), groups = $('diagnosis-group');
    restore('diagnosis-line'); restore('diagnosis-group'); restore('attrib-group');
    function render() {
      const v = info.lines[model.value], kind = groups.value;
      renderAttribution(model.value);
      if (!v?.overall) { empty('diagnostics','沒有這條線的回報分析。'); return; }
      const o = v.overall, tail = v.concentration||{}, nullModel=v.null, decomp=v.decomposition;
      const longshot=v.rank?.longshot, high=v.price?.ge8;
      const summary = stats([
        ['達門檻的試算',count(o.bets)+' 注','共 '+count(info.n)+' 場'],
        ['模型平均估算',signed(o.ev,2),'平均賠率 '+number(o.mean_price)],
        ['按去水機率估算',signed(o.fair_roi,2),'按同一批報價'],
        ['回測淨 ROI',evText(o.roi),'95% 區間 '+interval(o.ci)]
      ]);
      const entries = Object.entries(v[kind]||{});
      const order = Object.keys(labels[kind]||{});
      if (order.length) entries.sort(([a],[b])=>order.indexOf(a)-order.indexOf(b));
      const max = Math.max(.01,...entries.map(([,g])=>Math.abs(g.profit||0)));
      function contribution(x) {
        if (!finite(x)) return '—';
        return `<div class="contribution"><i><b class="${x<0?'debit':'credit'}" data-measure="width:${Math.abs(x)/max*50}%"></b></i>${number(x,1)}</div>`;
      }
      const rows = entries.map(([k,g])=>row(esc(groupName(kind,k)),
        [count(g.bets),pct(g.model_p),pct(g.market_p),pct(g.hit),signed(g.ev),evText(g.roi),contribution(g.profit)]));
      const titles = ['分類','注數','模型機率','去水機率','命中率','模型估算','淨 ROI','損益（單位）'];
      const body = rows.length ? table(titles,rows,'loss-table') : dash('此分組未有可用明細。');
      const notes = [
        longshot?.bets&&o.bets?'每場選估算回報最高且達門檻的一項，'+pct(longshot.bets/o.bets)+' 的選擇落在冷門。':'',
        finite(o.top_share)?'達門檻的選項中，'+pct(o.top_share)+' 同時是模型最可能的賽果。':'',
        finite(o.model_p)&&finite(o.hit)?'入選項目的平均機率為 '+pct(o.model_p)+'，命中率為 '+pct(o.hit)+'。':'',
        finite(o.ev)&&finite(o.roi)&&o.ev>o.roi?'模型估算較實際回測高 '+number((o.ev-o.roi)*100,1)+' 個百分點。':'',
        finite(tail.tail_profit)?'賠率達 5 倍的 '+count(tail.tail_n)+' 注合計'+(tail.tail_profit<0?'虧損':'盈利')+' '+number(Math.abs(tail.tail_profit))+' 單位。':'',
        high?.bets&&finite(high.wins)?'當中達 8 倍的 '+count(high.bets)+' 注命中 '+count(high.wins)+' 注，平均預測機率 '+pct(high.model_p)+'，實際命中率 '+pct(high.hit)+'。':''
      ];
      const details = [];
      if (finite(o.overround)&&finite(o.fair_roi))
        details.push(`<p>入選場次三項賠率倒數的總和平均超出 100% 達 ${number(o.overround*100,2)} 個百分點。若歸一後的機率接近真實機率，沿用原投注價的平均預期 ROI 為 ${signed(o.fair_roi,2)}。模型對賽果的判斷要有足夠優勢才可能抵消這個差額。</p>`);
      if (finite(v.scores?.selected?.nll)&&finite(v.scores?.selected_market?.nll))
        details.push(`<p>在達門檻的同一批場次，模型 NLL 為 ${number(v.scores.selected.nll,5)}，去水市場為 ${number(v.scores.selected_market.nll,5)}。數值愈低，對實際賽果所給的機率整體愈高。</p>`);
      if (decomp?.n>0) {
        const clv=finite(o.clv)&&o.close_n===decomp.n?'原報價相對收市價的平均變幅（原價除以收市價減一）為 '+signed(o.clv,2)+'。':'';
        details.push(`<p>在有配對收市價的 ${count(decomp.n)} 注中，以原報價的去水機率計算，預期淨回報為 ${signed(decomp.market_ev,2)}。${clv}改用收市去水機率、保留原下注價格後的預期淨回報為 ${signed(decomp.close_ev,2)}，該批實際試算為 ${signed(decomp.roi,2)}。收市價只用作事後核對。</p>`);
      }
      if (nullModel?.draws) details.push(`<p>假設去水機率準確、各場獨立，固定所選項目模擬 ${count(nullModel.draws)} 次，淨 ROI 的 95% 模擬區間為 ${interval(nullModel.roi95)}。回報低於或等於本次試算的比例為 ${pct(nullModel.p_le,2)}。這是特定假設下的參考。</p>`);
      const policies = {best_ev_selected:'原入選項目',top_selected:'同場模型首選',favourite_selected:'同場賠率熱門',top_all:'所有場次模型首選',best_ev_all:'所有場次最高估算回報'};
      const checks = Object.entries(policies).filter(([key])=>v.policies?.[key]).map(([k,label])=>{
        const p=v.policies[k];
        return row(label,[count(p.bets),pct(p.hit),evText(p.roi)]);
      });
      const open = $('sensitivity')?.open;
      const extra = details.length || checks.length ? `<details id="sensitivity" ${open?'open':''}><summary>同場對照、收市價與抽樣波動</summary>${checks.length?table(['選擇方式','模擬注數','命中率','淨 ROI'],checks,'counterfactual'):''}<div class="diagnosis-explain">${details.join('')}</div></details>` : '';
      $('diagnostics').innerHTML = summary+'<p class="diagnosis-copy">'+notes.join('')+'</p>'+body+
        '<p class="table-note">按下注項目分組，每注一單位。去水機率按主客和三項賠率倒數歸一。損益條的中線代表收支平衡。小樣本波動大，分組只供追查差距，不能據此認定因果或獲利規則。</p>'+extra;
      for (const td of $('diagnostics').querySelectorAll('.loss-table tbody td')) td.dataset.label=titles[td.cellIndex];
    }
    model.onchange = groups.onchange = render;
    render();
  }
  const jointVersions=(research?.versions||[]).filter(v=>v.joint?.labels && Object.keys(v.joint.labels).length);
  // A live capture can precede its scorecard. The known F2 labels come from
  // football/copula.py. Expose only observed keys until the report arrives.
  if (!jointVersions.some(v=>v.id==='F2')) {
    const published=new Set(data.matches.flatMap(m=>lines.flatMap(line=>Object.keys(m.versions?.F2?.joint?.[line]||{}))));
    const known={
      HOME_CORNERS:'全場主勝及全場角球大 9.5',GOALS_FOULS:'全場入球大 2.5 及犯規大 22.5',
      HT_DRAW_2H_CORNERS:'半場和及下半場角球大 4.5',HT_BEHIND_2H_HOME:'半場主隊落後及下半場主隊角球大 2.5',
      HT_AHEAD_2H_AWAY:'半場客隊落後及下半場客隊角球大 2.5',GOALS_CORNERS:'全場入球大 2.5 及角球大 9.5',
      CORNERS_FOULS:'全場角球大 9.5 及犯規大 22.5',HT_GOALS_CORNERS:'半場入球大 0.5 及半場角球大 4.5',
      BTTS_FOULS:'兩隊均入球及全場犯規大 22.5',HT_DRAW_FOULS:'半場和及全場犯規大 22.5'
    };
    const labels=Object.fromEntries(Object.entries(known).filter(([key])=>published.has(key)));
    if (Object.keys(labels).length) jointVersions.push({id:'F2',joint:{labels}});
  }
  const jointVersion=$('joint-version'), jointWindow=$('joint-window'), pair=$('joint-pair');
  $('joint').hidden = !jointVersions.length;
  jointVersion.innerHTML=values(jointVersions.map(v=>v.id),k=>k);
  restore('joint-version');
  restore('joint-window');
  const scoreDiff = (joint,ind) => {
    if (!finite(joint)||!finite(ind)) return '—';
    const diff=joint-ind;
    return `<span class="${diff<0?'pos':diff>0?'neg':''}">${diff>0?'+':''}${number(diff,5)}</span>`;
  };
  const dimensions=[['dep-goals',4,'HIL:2.5'],['dep-corners',2,'CHL:10.5'],['dep-fouls',1,'FOUL:24.5']];
  const pairs=['入球與角球','入球與犯規','角球與犯規'];
  const coefficient=x=>finite(x)&&Math.abs(x)<=1+1e-6?(x>0?'+':'')+number(x,3):'—';
  const diffPP=(a,b)=>finite(a)&&finite(b)?(a>b?'+':'')+number(100*(a-b),2):'—';
  function distribution(model,line) {
    const projection=model?.dependency?.[line];
    const mass=projection?.joint;
    if (!Array.isArray(mass)||mass.length!==8||!mass.every(p=>finite(p)&&p>=0&&p<=1)||
        Math.abs(mass.reduce((a,b)=>a+b,0)-1)>1e-5) return;
    const means=dimensions.map(([,bit])=>mass.reduce((s,x,i)=>s+((i&bit)?x:0),0));
    for (const [i,[,,market]] of dimensions.entries()) {
      const p=model.predictions?.[line]?.[market]?.O;
      if (finite(p)&&Math.abs(p-means[i])>1e-5) return;
    }
    const independent=mass.map((value,index)=>dimensions.reduce((s,[,bit],i)=>s*((index&bit)?means[i]:1-means[i]),1));
    const out={mass,independent,corr:projection.corr,news:projection.news,total:projection.with_total};
    // Validate both margins of each 3 × 8 distribution independently.
    // A missing outcome matrix is never inferred from the 8 event totals.
    const rows=projection.cells, had=model.predictions?.[line]?.HAD;
    if (Array.isArray(rows) && rows.length===3 && rows.every((r,j)=>{
      const result=had?.['HDA'[j]];
      return finite(result)&&Array.isArray(r)&&r.length===8&&r.every(x=>finite(x)&&x>=0&&x<=1)&&
        Math.abs(r.reduce((a,b)=>a+b,0)-result)<1e-5;
    }) && mass.every((p,i)=>Math.abs(rows[0][i]+rows[1][i]+rows[2][i]-p)<1e-5)) out.cells=rows;
    return out;
  }
  let linked;
  function drawDistribution() {
    if (!linked) return;
    const selected=dimensions.reduce((s,[id,bit])=>s+Number($(id).value)*bit,0);
    const side=$('dep-side-control').hidden?'':$('dep-side').value;
    const name=({H:'主勝',D:'和局',A:'客勝'})[side];
    const series={};
    for (const l of lines) {
      const source=linked[l];
      if (!side) series[l]=source;
      else if (source?.cells) {
        const mass=source.cells['HDA'.indexOf(side)], weight=mass.reduce((a,b)=>a+b,0);
        series[l]={...source,mass,weight,independent:source.independent.map(v=>weight*v)};
      }
    }
    $('dep-choices').querySelector('summary').textContent=(name?name+' × ':'')+'八個組合的機率比較';
    $('dep-explain').textContent=name?'顯示「'+name+'」與三項大細同時出現的賽前機率。八格合計為該線的'+name+'機率。':'';
    const outcomes=id=>dimensions.map(([,bit])=>(id&bit)?'大':'細').join(' ／ ');
    const panels=lines.map(line=>{
      const v=series[line];
      const heading='<p>'+lineLabels[line]+' · '+(name?name+'及三項大細':'同時發生')+'</p>';
      if (!v) return '<article class="'+line+'">'+heading+'<div><b>暫缺</b></div><small>沒有可核實的'+(name?'24 格':'八項')+'機率。</small></article>';
      const a=v.mass[selected], b=v.independent[selected];
      const detail=pairs.map((k,i)=>'<span>'+k+' <b>'+coefficient(v.corr?.[i])+'</b></span>').join('');
      const fields=[name?'八格合計 · '+name+' '+pct(v.weight,2):'',
        typeof v.news==='boolean'?(v.news?'採用 FPL 傷停':'未用 FPL 傷停'):'',
        line==='odds' && typeof v.total==='boolean'?(v.total?'採用 2.5 大細價':'未用 2.5 大細價'):''].filter(Boolean);
      return `<article class="${line}">${heading}<div><strong>${pct(a,2)}</strong><span>${diffPP(a,b)} 個百分點</span></div>
        <small>假設獨立　${pct(b,2)}</small><div class="dep-corr">${detail}</div>
        ${fields.length?'<small>'+fields.join(' · ')+'</small>':''}</article>`;
    });
    $('dep-cards').innerHTML='<div class="duo">'+panels.join('')+'</div>';
    const rows=Array.from({length:8},(_,i)=>{
      const cells=lines.flatMap(line=>{
        const v=series[line], a=v?.mass[i], b=v?.independent[i];
        return [pct(a,2),pct(b,2),diffPP(a,b)];
      });
      const button='<button data-cell="'+i+'" class="text" aria-pressed="'+(i===selected)+'">'+outcomes(i)+'</button>';
      return row(button,cells,i===selected?'outcome':'');
    });
    const columns=['入球／角球／犯規','有賠率聯合','假設獨立','差距','無賠率聯合','假設獨立','差距'];
    $('dep-grid').innerHTML=table(columns,rows,'dependency-table')+
      '<p class="table-note">差距單位為百分點。按大細組合，可在上方切換兩線的同場機率。</p>';
    for (const td of $('dep-grid').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
  }
  for (const [id] of dimensions) {
    restore(id);
    $(id).onchange=drawDistribution;
  }
  restore('dep-side');
  $('dep-side').onchange=drawDistribution;
  $('dep-grid').onclick=e=>{
    const key=e.target.closest('[data-cell]')?.dataset.cell;
    if (!key) return;
    for (const [id,bit] of dimensions) $(id).value=(Number(key)&bit)?'1':'0';
    drawDistribution();
    $('dependency').scrollIntoView({block:'start'});
    $('dep-goals').focus({preventScroll:true});
  };
  const directionPairs={
    HT_2HC:['半場賽果','下半場角球','半場落後方下半場角球較多',[2,6]],
    HT_HTC:['半場賽果','上半場角球','半場領先方上半場角球較多',[0,8]],
    FT_FTC:['全場賽果','全場角球','勝方全場角球較多',[0,8]],
    FT_FOUL:['全場賽果','全場犯規','勝方全場犯規較多',[0,8]],
    FTS_FTC:['先入球方','全場角球','先入球方全場角球較多',[0,5]],
    FTC_FOUL:['全場角球','全場犯規','角球較多的一方犯規也較多',[0,8]]
  };
  const columnLabels=['主較多','相同','客較多'];
  const totalKey='FT_HIL';
  function directionMeta(key) {
    if (key===totalKey) return ['全場賽果','全場入球大細 2.5',null,null,['細 2.5','大 2.5']];
    return [...directionPairs[key],columnLabels];
  }
  const rowLabels={HT:['主領先','打和','客領先'],FT:['主勝','和局','客勝'],
    FTS:['主先入','客先入','無入球'],FTC:columnLabels};
  const dirPair=$('dir-pair'), dirCell=$('dir-cell');
  let directions;
  function drawDirections() {
    const k=dirPair.value;
    if (!directions||(!directionPairs[k]&&k!==totalKey)) return;
    const [left,right,summary,diagonal,columns]=directionMeta(k), labels=rowLabels[k.split('_')[0]], width=columns.length;
    const selected=dirCell.value==='summary'?diagonal:[Number(dirCell.value)];
    const topic=selected.length>1?summary:dirCell.selectedOptions[0]?.textContent;
    $('dir-label').textContent=topic+'　·　行為'+left+'，列為'+right;
    $('dir-view').innerHTML=lines.map(line=>{
      const pmf=directions[line]?.[k];
      const heading='<h3>'+lineLabels[line]+'線</h3>';
      const unavailable='<article class="'+line+'">'+heading+dash('此線暫缺完整的聯合機率。')+'</article>';
      if (!Array.isArray(pmf)||pmf.length!==3||!pmf.every(arr=>Array.isArray(arr)&&arr.length===width)) return unavailable;
      const mass=pmf.flat();
      if (mass.some(x=>!finite(x)||x<0||x>1)||Math.abs(mass.reduce((a,b)=>a+b,0)-1)>1e-5) return unavailable;
      const margins=pmf.map(arr=>arr.reduce((a,b)=>a+b,0));
      const cols=columns.map((_,j)=>pmf.reduce((s,r)=>s+r[j],0));
      const joint=selected.reduce((s,i)=>s+mass[i],0);
      const independent=selected.reduce((s,i)=>s+margins[Math.floor(i/width)]*cols[i%width],0);
      const grid=pmf.map((r,i)=>row(labels[i],r.map((p,j)=>{
        const index=i*width+j, title=labels[i]+'、'+columns[j]+' '+pct(p,2);
        const shade=5+Math.round(28*Math.sqrt(p));
        return '<button data-dir="'+index+'" aria-label="'+title+'" aria-pressed="'+selected.includes(index)+
          '" data-measure="--density:'+shade+'%">'+pct(p,2)+'</button>';
      })));
      const base=margins[Math.floor(selected[0]/width)];
      const compare=selected.length===1&&base>0?
        '<small>若該行結果發生，本列的條件機率為 '+pct(joint/base,2)+'</small>':'';
      return '<article class="'+line+'">'+heading+'<strong>'+pct(joint,2)+'</strong><span>獨立 '+pct(independent,2)+
        '　·　差 '+diffPP(joint,independent)+'</span>'+table(['',...columns],grid,'dir-table')+compare+'</article>';
    }).join('');
  }
  function changeDirections(selected) {
    const [,,topic,,columns]=directionMeta(dirPair.value), labels=rowLabels[dirPair.value.split('_')[0]], width=columns.length;
    dirCell.innerHTML=(topic?option('summary',topic):'')+values(Array.from({length:3*width},(_,i)=>i),
      i=>labels[Math.floor(i/width)]+' × '+columns[i%width]);
    if (!topic) dirCell.value='1';
    if ([...dirCell.options].some(o=>o.value===selected)) dirCell.value=selected;
    drawDirections();
  }
  dirPair.onchange=()=>changeDirections('summary');
  dirCell.onchange=drawDirections;
  $('dir-view').onclick=e=>{
    const index=e.target.dataset.dir;
    if (index==null) return;
    const line=e.target.closest('article').className;
    dirCell.value=index;
    drawDirections();
    $('dir-view').querySelector('.'+line+' [data-dir="'+index+'"]')?.focus({preventScroll:true});
  };
  function jointTotals(v,line,fromScores=false) {
    let grid=v?.dependency?.[line]?.joint_2d;
    const p=v?.predictions?.[line];
    // Each under-2.5 result has just two scorelines, so the six probabilities
    // can also be read exactly from a historical F22 line's score distribution.
    if (fromScores && !grid && p?.CRS && p.HAD) {
      grid=[['1:0','2:0'],['0:0','1:1'],['0:1','0:2']].map(([a,b],i)=>{
        const under=p.CRS[a]+p.CRS[b];
        return [under,p.HAD['HDA'[i]]-under];
      });
    }
    if (!Array.isArray(grid)||grid.length!==3||
      !grid.every(r=>Array.isArray(r)&&r.length===2&&r.every(x=>finite(x)&&x>=0&&x<=1))) return;
    const equal=(x,y)=>finite(y)&&Math.abs(x-y)<1e-5;
    const roles=['H','D','A'].every((key,i)=>equal(grid[i][0]+grid[i][1],p?.HAD?.[key]));
    const sums=['U','O'].every((key,j)=>equal(grid.reduce((s,r)=>s+r[j],0),p?.['HIL:2.5']?.[key]));
    if (roles&&sums) return {[totalKey]:grid};
  }
  function renderDirections(m,id) {
    const totals=['F17','F22','F22-XI'].includes(id);
    const historical=totals && id!=='F17' && m && !m.kickoff && !m.captured_at && !m.expires_at;
    directions=totals?Object.fromEntries(lines.map(l=>[l,jointTotals(m?.versions?.[id],l,historical)])):
      id==='F15'&&m?.versions?.F15?.directions;
    const available=(totals?[totalKey]:Object.keys(directionPairs)).filter(k=>lines.some(l=>directions?.[l]?.[k]));
    $('directions').hidden=!available.length;
    if (!available.length) { $('dir-view').replaceChildren(); return; }
    const prior=dirPair.value, choice=dirCell.value;
    $('dir-title').textContent=id+(historical?' 歷史重建 · 聯合機率':' 賽前聯合機率');
    $('dir-note').textContent=(historical?'按同一線的全場比分分布及主客和機率計算。':'每格為兩種結果同時發生的賽前機率。')+(totals?
      '主客和與大細機率已逐線核對。按格子比較兩線和獨立乘積。':
      '按格子比較兩線，或以選單回到標示的兩格總和。獨立估算按各格所屬行、列機率相乘後加總。')+
      '差距以百分點表示。未使用本場即時賽況，不能推斷因果，也沒有組合派彩。';
    dirPair.hidden=totals;
    dirPair.innerHTML=values(available,k=>directionMeta(k).slice(0,2).join(' × '));
    if (available.includes(prior)) dirPair.value=prior;
    else restore('dir-pair');
    $('dir-fixture').textContent=teamName(m,'home')+' 對 '+teamName(m,'away');
    changeDirections(prior===dirPair.value?choice:'');
    if (!choice && prior===dirPair.value) { restore('dir-cell'); drawDirections(); }
  }
  function renderPaths(v,id) {
    const panel=$('path-study'), line=$('path-line'), choice=$('path-event');
    panel.hidden=id!=='F15'||(!v.directions&&!v.paths);
    if (panel.hidden) return;
    const titles={TRAIL_2HC:directionPairs.HT_2HC[2],...Object.fromEntries(Object.entries(directionPairs)
      .map(([k,d])=>[k,d[0]+' × '+d[1]])),FTC:'全場角球較多方',FOUL:'全場犯規較多方',HTC:'上半場角球較多方',
      '2HC':'下半場角球較多方',all:'整場過程 · 各場可用標籤',complete:'整場過程 · 全部標籤齊備',stages:'整場過程 · 逐項誤差'};
    const range=d=>d?.[1]?.length===2?d[1].map(x=>number(x,5)).join(' 至 '):'—';
    const target=key=>{
      if (key==='TRAIL_2HC') return ['沒有發生','落後方下半場角球較多'];
      if (!directionPairs[key]) return columnLabels;
      return rowLabels[key.split('_')[0]].flatMap(left=>columnLabels.map(right=>left+' × '+right));
    };
    function draw() {
      const k=choice.value, l=line.value;
      let columns, rows, note, headline='';
      if (k==='stages') {
        const {f10,f15}=v.paths[l].metrics;
        const stages={ft_score:'全場比分',ht_score:'半場比分',first:'先入球方',corners:'全場角球',ht_corners:'半場角球',fouls:'全場犯規'};
        columns=['過程分項','場次','F15 NLL','F10 NLL','F15 減 F10'];
        rows=Object.entries(stages).map(([key,title])=>{
          const a=f15.stages[key], b=f10.stages[key];
          return row(title,[count(a?.n),number(a?.nll,5),number(b?.nll,5),a?.n===b?.n?scoreDiff(a?.nll,b?.nll):'—']);
        });
        note='每個分項評估在前列狀態已知下的額外預測誤差。全場比分固定沿用 F10。各分項按可核實資料獨立取平均，覆蓋場次不同時不能直接相加。';
      } else if (['all','complete'].includes(k)) {
        const report=v.paths[l], names={f15:'F15',f10:'F10',no_state:'不作追分修正',full_state:'完整追分修正'};
        const prefix=k==='all'?'':'complete_';
        columns=['模型','場次','過程 NLL','F15 減對照','95% 區間'];
        rows=Object.entries(names).filter(([m])=>report.metrics?.[m]).map(([m,label])=>{
          const r=report.metrics[m], d=report.contrasts?.[m]?.[k];
          return row(label,[count(r[prefix+'n']),number(r[prefix+'nll'],5),scoreDiff(d?.[0],0),range(d)],m==='f15'?'outcome':'');
        });
        note='比較全場與半場比分、先入球方、角球、半場角球和犯規的聯合預測。只宜對照相同標籤條件的場次。';
      } else {
        const record=v.directions?.[l]?.[k];
        if (!record?.f15 || !record?.f10) return empty('path-report','未有可用的配對評分。');
        const {f15:a,f10:b,delta}=record;
        const scores=[['F15',a],['F10',b]].map(([m,r])=>row(m,[count(r.n),number(r.nll,5),
          number(r.brier,5),pct(r.top1),pct(r.ece,2)]));
        headline=table(['模型','場次','NLL','Brier','首選命中','校準誤差'],scores,'gap-table')+
          '<p class="table-note">F15 減 F10 的同場 NLL 差 '+scoreDiff(delta?.[0],0)+'　·　95% 區間 '+range(delta)+'</p>';
        columns=['結果','F15 平均機率','F10 平均機率','實際比例'];
        rows=target(k).map((title,i)=>row(esc(title),[pct(a.forecast?.[i],2),pct(b.forecast?.[i],2),pct(a.actual?.[i],2)]));
        note=(k==='TRAIL_2HC'?'半場打和計入沒有發生。':'')+'機率按賽前資料計算，事後核實的狀態只作評分。校準誤差按十組機率與實際比例差異加權。';
      }
      const model=v.path_models?.[l];
      const weights=finite(model?.goal_weight)&&finite(model?.state_weight)?
        '<p class="table-note">驗證季 '+count(model.validation)+' 場選定權重　·　半場及首球 '+pct(model.goal_weight,0)+'　·　追分修正 '+pct(model.state_weight,0)+'</p>':'';
      $('path-report').innerHTML=weights+headline+table(columns,rows,'gap-table')+
        '<p class="table-note">'+note+'差距為 F15 減對照，負數表示 F15 的 NLL 較低。'+(k==='stages'?'':'區間按賽日重抽。')+
          '各事件標籤覆蓋不同，沒有組合回報。'+(l==='sport'?'無賠率線包含未有報價的場次。':'有賠率線只計有齊主客和三價的場次。')+'</p>';
      for (const table of $('path-report').querySelectorAll('table')) {
        const headers=[...table.querySelectorAll('thead th')].map(h=>h.textContent);
        for (const td of table.querySelectorAll('tbody td')) td.dataset.label=headers[td.cellIndex];
      }
    }
    function options(initial) {
      const prior=choice.value;
      const allowed=Object.keys(titles).filter(k=>{
        const scores=v.paths?.[line.value]?.metrics;
        if (k==='stages') return scores?.f10?.stages&&scores?.f15?.stages;
        return ['all','complete'].includes(k)?scores:v.directions?.[line.value]?.[k];
      });
      choice.innerHTML=values(allowed,k=>titles[k]);
      if (allowed.includes(prior)) choice.value=prior;
      if (initial) restore('path-event');
      draw();
    }
    restore('path-line');
    line.onchange=()=>options(false);
    choice.onchange=draw;
    options(true);
  }
  function renderRotation(m,id,live,ready) {
    const panel=$('rotation');
    panel.hidden=!['F22','F22-XI'].includes(id);
    if (panel.hidden) return;
    const xi=id==='F22-XI',model=m.versions?.[id],meta=model?.rotation;
    $('rotation-title').textContent=id+' · '+(xi?live?'已公布正選':'歷史正選重建':'預計正選輪換');
    $('rotation-summary').replaceChildren();
    $('rotation-rates').replaceChildren();
    $('rotation-detail').hidden=true;
    const summary=$('rotation-info');
    if (!ready) {
      summary.textContent='正選預測暫停。必須核實有效的兩隊各 11 名正選，每隊至少 9 名能配對球員往績。';
      return;
    }
    if (!meta) { summary.textContent='未有可核對的球員資料。';return; }
    if (meta.source==='missing') {
      summary.textContent='球員往績不足，只採用各自同線的球隊基準，不推算輪換人數。';
      return;
    }
    const info=[live&&xi?'正選已核實，主隊配對 '+count(meta.home_matched)+'／11 人，客隊 '+count(meta.away_matched)+'／11 人。':
      !live&&xi?'正選由賽後紀錄還原，以下輪換分布仍是公布前的預測。':'按公布前的球員候選估計輪換，與上一場正選比較。',
      '球員往績來源　'+(['FPL','11footy'].includes(meta.source)?meta.source:'未核實')];
    if (live && meta.verified===true && !['confirmed','partial'].includes(window.PitchSquadState(m)))
      info.push('FPL 快照已過期或未能核實，暫停依賴該消息的預測。');
    else if (meta.verified===true) {
      info.push('有可核實的 FPL 消息'+(finite(meta.alerts)?' · 候選中 '+count(meta.alerts)+' 人有狀態提示':'')+
        ' · 未配對 '+count(meta.unlinked)+' 人 · 未註明個別發布日 '+count(meta.undated)+' 人。');
    } else info.push('沒有已核實傷停消息，球員健康情況未明。');
    if (live) info.push(lines.map(l=>{
      const news=model.dependency?.[l]?.news;
      return lineLabels[l]+'線'+(!model.predictions?.[l]?.HAD?'暫缺':news===true?'有用傷停':news===false?'未用傷停':'傷停使用情況未明');
    }).join(' · '));
    summary.innerHTML=info.map(s=>'<p>'+esc(s)+'</p>').join('');
    if (live&&xi) return;
    const roles=['home','away'];
    const records=roles.flatMap((role,i)=>lines.map(l=>{
      const player=meta[l]?.[role];
      const dist=player?.changes??(!live?meta[l]?.changes?.[i]:null);
      const out={role,l};
      if (!Array.isArray(dist)||dist.length!==12||!dist.every(v=>finite(v)&&v>=0&&v<=1)||
          Math.abs(dist.reduce((a,b)=>a+b,0)-1)>1e-5||!model.predictions?.[l]?.HAD) return out;
      const mean=dist.reduce((s,p,n)=>s+p*n,0);
      if (finite(player?.expected_changes)&&Math.abs(mean-player.expected_changes)>1e-4) return out;
      const anonymous=player?.anonymous??(!live?meta[l]?.unknown?.[i]:null);
      return {...out,dist,mean,known:player?.known,anonymous:finite(anonymous)&&anonymous>=0&&anonymous<=11?anonymous:null};
    }));
    if (!records.some(x=>x.dist)) {
      summary.insertAdjacentHTML('beforeend','<p>未有可核實的輪換分布。</p>');
      return;
    }
    const cols=['球隊及模型',...(live?['候選人數']:[]),'預期輪換','最可能輪換','預期匿名正選'];
    const rows=records.map(r=>{
      const peak=r.dist&&Math.max(...r.dist);
      const mode=r.dist?r.dist.map((p,i)=>p===peak?i:null).filter(i=>i!=null).join('／')+' 人 · '+pct(peak):'—';
      return row((r.role==='home'?'主隊':'客隊')+' · <span class="'+r.l+'">'+lineLabels[r.l]+'</span>',
        [...(live?[count(r.known)]:[]),number(r.mean),mode,number(r.anonymous)]);
    });
    $('rotation-summary').innerHTML=table(cols,rows,'rolling-table')+
      '<p class="table-note">預期匿名正選指預計由候選名單以外或無法辨認的球員填補的名額，不等於傷停人數。未能核實的分布留空。</p>';
    labelCells('rotation-summary',cols);
    $('rotation-detail').hidden=false;
    const columns=['輪換',...records.map(r=>(r.role==='home'?'主隊':'客隊')+'<br><span class="'+r.l+'">'+lineLabels[r.l]+'</span>')];
    const cells=Array.from({length:12},(_,i)=>row(i+' 人',records.map(r=>{
      const p=r.dist?.[i];
      if (!finite(p)) return '—';
      const probability=p>0&&p<.001?'&lt;0.1%':pct(p,1);
      return '<span class="rotation-rate '+r.l+'"><i aria-hidden="true" data-measure="width:'+(p*100).toFixed(4)+'%"></i><b>'+probability+'</b></span>';
    })));
    $('rotation-rates').innerHTML=table(columns,cells,'rot-table')+
      '<p class="table-note">每欄是該隊正選陣容比上一場更換 0 至 11 人的機率分布。四捨五入後總和可能略有差異。</p>';
  }
  function renderRotationStudy(test,id,review) {
    const box=$('rotation-study'),line=$('rot-line'),target=$('rot-target'),scope=$('rot-scope');
    box.hidden=!['F22','F22-XI'].includes(id)||!test.quality;
    if (box.hidden) return;
    const xi=id==='F22-XI';
    box.querySelector('summary').textContent=id+' · '+(xi?'正選重建與比分':'輪換人數、正選及比分')+' · '+(review?'解封後探索':'原測試');
    restore('rot-line');restore('rot-target');
    const notes={had:'主客和三個結果。',over:'全場入球是否大於 2.5 球。',nll:'主客和及入球大細 2.5 的 NLL 等權平均。',
      joint:'主客和 × 入球大細 2.5 的六格聯合機率。',exact:'按實際全場入球數配對的完整比分。',
      calibration:'按十個機率分組比較預測和實際頻率，校準誤差愈低愈好。'};
    function draw() {
      if (!box.open||box.hidden) return;
      const l=line.value,k=target.value,group=scope.value;
      const result=test.quality?.[l],selection=test.selection?.[l]?.[group];
      let cols=[],rows=[],note=notes[k]||'';
      if (k==='sheets') {
        const names={early:'F22 預計正選',no_news:'不採傷停',recent:'近期先發比例'};
        cols=['推算方法','隊次','候選人次','Brier','正選命中率','實際輪換','預期輪換','輪換 MAE','輪換 NLL'];
        rows=Object.entries(names).filter(([name])=>selection?.[name]?.sheets>0).map(([name,title])=>{
          const t=selection[name];
          return row(title,[count(t.sheets),count(t.candidates),number(t.brier,5),pct(t.hit),number(t.changes),
            number(t.expected),number(t.mae),number(t.rotation_nll,4)],name==='early'?'outcome':'');
        });
        note='每場兩隊分開計。Brier 按候選人次平均。正選命中率是預測最高的 11 人中確實正選的比例。輪換 MAE 是預期人數與實際人數的平均絕對差。';
        if (finite(selection?.early?.reserve)) note+='每隊預期匿名正選 '+number(selection.early.reserve)+' 人，實際名單中未在候選池的平均有 '+number(selection.early.missed)+' 人。';
      } else if (result) {
        const names={[l]:id,['no_players_'+l]:'同線球隊基準',['early_'+l]:'F22 公布前',['no_news_'+l]:'不採傷停',
          ['f20_'+l]:'F20',['f17_'+l]:'F17'};
        const calibration=k==='calibration',subset=group!=='all';
        cols=calibration?['模型','場次','主客和校準誤差','大細校準誤差','預計大','實際大']:
          ['模型','同場場數',...(subset?[]:['NLL']),id+' 減對照','差距 95% 區間'];
        const delta=(subset?result[group]:result.contrasts)?.[k];
        for (const [name,title] of Object.entries(names)) {
          const t=result.metrics?.[name], d=delta?.[name];
          const valid=finite(d?.[0])&&d[2]>0;
          if(!t||subset&&!valid) continue;
          const band=valid&&d[1]?.length===2&&d[1].every(finite)?d[1].map(v=>number(v,5)).join(' 至 '):'—';
          const score=valid?(Math.abs(d[0])<.000005?'≈ 0.00000':scoreDiff(d[0],0)):'—';
          rows.push(row(title,calibration?[count(t.n),pct(t.ece_had,2),pct(t.ece_over,2),pct(t.forecast_over,2),pct(t.actual_over,2)]:
            [count(valid?d[2]:t.n),...(subset?[]:[number(t[k],5)]),score,band],name===l?'outcome':''));
        }
        if(!calibration) note+='差距只計同場，負值表示 '+id+' 的 NLL 較低，區間按賽日重抽。';
        if(subset) note+='此子樣本只提供配對差距，不套用全體平均。';
      }
      if (!rows.length) return empty('rotation-report','此線及樣本未有可評分的紀錄。');
      $('rotation-report').innerHTML=table(cols,rows,'rolling-table')+
        '<p class="table-note">'+note+(xi?'正選由賽後還原，只在雙方各配對至少九人的子樣本比較。':'缺球員資料者沿用同線的球隊基準。')+
        (review?'2026/27 為解封後探索，與前瞻封存分開。':'')+'</p>';
      labelCells('rotation-report',cols);
    }
    function options(initial) {
      const old=scope.value;
      const sheets=target.querySelector('[value="sheets"]');
      sheets.hidden=xi||!test.selection?.[line.value]?.all;
      if (sheets.hidden&&target.value==='sheets') target.value='had';
      const selectors={all:'全部可評樣本',covered:'有球員往績',verified:'已核實 FPL 消息'};
      const groups=['had','joint','exact'].includes(target.value)?['all','covered','verified']:target.value==='sheets'?['all','verified']:['all'];
      scope.innerHTML=values(groups,k=>selectors[k]);
      if(groups.includes(old)) scope.value=old;
      if(initial===true) restore('rot-scope');
      scope.parentElement.hidden=groups.length===1;
      draw();
    }
    line.onchange=target.onchange=options;
    scope.onchange=box.ontoggle=draw;
    options(true);
  }
  function renderQuality(v,id) {
    const box=$('quality-study'),line=$('quality-line'),target=$('quality-target');
    box.hidden=id!=='F17'||!v.quality;
    if (box.hidden) return;
    restore('quality-line'); restore('quality-target');
    const notes={
      nll:'主客和與入球大細 2.5 各自計算 NLL，兩者等權平均。',
      had:'只考核主客和三個結果。',
      over:'只考核全場入球是否大於 2.5 球。',
      joint:'主客和乘以大細一共有六種結果。這裏直接評分聯合機率，不假設兩項獨立。',
      exact:'按實際入球數配對的完整比分評分。F8 未提供完整比分，這項不作對照。',
      calibration:'校準誤差按十組等寬機率區間計算，以組內估計與實際比例的絕對差加權，愈低愈好。'
    };
    function draw() {
      const l=line.value, k=target.value, calibration=k==='calibration';
      const t=v.quality[l], primary=t?.metrics?.[l], model=v.training?.[l];
      if (!primary) return empty('quality-report','此線未有可評分的成績。');
      const names={[l]:'F17 加入 xG',['no_xg_'+l]:'同架構移除 xG',['f5_'+l]:'F5',['f8_'+l]:'F8',baseline:'聯賽基準'};
      const columns=calibration?['模型','場次','主客和校準誤差','大細校準誤差','預計大','實際大']:
        ['模型','場次','NLL','F17 減對照','差距 95% 區間'];
      const rows=Object.entries(names).filter(([key])=>{
        const record=t.metrics[key];
        return record && (calibration||finite(record[k]));
      }).map(([key,name])=>{
        const r=t.metrics[key], d=t.contrasts?.[k]?.[key];
        const paired=finite(d?.[0])&&d?.[2]===primary.n&&r.n===primary.n;
        const interval=paired&&d[1]?.length===2&&d[1].every(finite)?d[1].map(x=>number(x,5)).join(' 至 '):'—';
        const cells=calibration?[pct(r.ece_had,2),pct(r.ece_over,2),pct(r.forecast_over,2),pct(r.actual_over,2)]:
          [number(r[k],5),paired?scoreDiff(d[0],0):'—',interval];
        return row(name,[count(r.n),...cells],key===l?'outcome':'');
      });
      const context=l==='sport'?'此線不按報價篩選場次。':'此線只計主客和報價齊全的賽事。';
      const validation=Array.isArray(model?.shrink)?'　·　相對強弱及入球節奏的修正倍數分別為 '+model.shrink.map(x=>number(x)).join('、'):'';
      const training=model?'<p class="table-note">本線訓練 '+count(model.train)+' 場，其中 '+count(model.auxiliary_labels)+
        ' 場配對 xG，另用 '+count(model.validation)+' 場驗證'+validation+'。</p>':'';
      $('quality-report').innerHTML=training+table(columns,rows,'gap-table')+
        '<p class="table-note">'+notes[k]+(calibration?'':'差距為同場 F17 減對照，負值表示 F17 的 NLL 較低。區間按比賽日重抽。')+
        context+'同架構對照只移除訓練時的 xG 輔助損失，兩版均不讀取當場賽後數據。</p>';
      for (const td of $('quality-report').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    line.onchange=target.onchange=draw;
    draw();
  }
  function renderStack(v,id) {
    const el=$('stack-study'),line=$('stack-line'),sample=$('stack-sample'),base=$('stack-base');
    el.hidden=id!=='F18'||!v.annual_stack;
    if (el.hidden) return;
    for (const key of ['stack-line','stack-sample','stack-base']) restore(key);
    function draw() {
      const blocks=v.annual_stack[line.value], priced=sample.value==='priced', compare=base.value;
      if (!blocks) return empty('stack-report','未有這條線的逐年比較。');
      const ref=base.selectedOptions[0].textContent;
      const columns=['球季','場次','F18 NLL',ref+' NLL',priced?'差距':'差距 ／ 95% 區間',
        'F18 Brier','首選命中',...(priced?['F18 ROI',ref+' ROI']:[])];
      const result=r=>r?.bets>0?(r.bets===1?signed(r.roi):evText(r.roi))+'<small>'+count(r.bets)+' 注</small>':'—';
      const rows=Object.entries(blocks).filter(([k])=>k==='all'||/^20\d\d$/.test(k)).map(([season,record])=>{
        const report=priced?record.priced:record,a=report?.f18,b=report?.[compare],d=record.delta?.[compare];
        const matched=a?.n>0&&a.n===b?.n;
        const diff=matched?scoreDiff(a.nll,b.nll):'—';
        const ci=!priced && matched && d?.[2]===a.n&&d[1]?.length===2?'<small>'+d[1].map(x=>number(x,5)).join(' 至 ')+'</small>':'';
        const title=season==='all'?'五季合計':season+'/'+String((Number(season)+1)%100).padStart(2,'0');
        return row(title,[count(a?.n),number(a?.nll,5),number(b?.nll,5),diff+ci,
          number(a?.brier,5),pct(a?.top1),...(priced?[result(a),result(b)]:[])],season==='all'?'outcome':'');
      });
      const caution=priced&&blocks.all?.priced?.f18?.bets===1?
        '<p class="table-note"><strong>五季只有一注達標。</strong> 回報由單場賽果決定，無法據此判斷能否持續盈利。</p>':'';
      $('stack-report').innerHTML=caution+table(columns,rows,'rolling-table')+
        '<p class="table-note">F18 每季用此前至少三季的同線樣本外預測重訓，組合 F4、F8 和 F9。有賠率線只含多莊家資料齊備的場次。差距為同場 F18 減'+esc(ref)+' 的 NLL，負值代表 F18 的誤差較低。'+
        (priced?'只計可配對的海外原價，每注一單位，沒有試算時 ROI 留空。':'按日期重抽得出 95% 區間。要比較回報請切換至「有報價的場次」。')+
        '各季與固定模型的測試期有重疊，不能合計。這些成績與足智彩前瞻核算分開。</p>';
      for (const td of $('stack-report').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
    }
    line.onchange=sample.onchange=base.onchange=draw;
    draw();
  }
  function renderDistribution(match,id) {
    const model=match?.versions?.[id];
    const visible=!!model?.dependency && ['F8','F10','F15','F16','F20'].includes(id);
    $('dependency').hidden=!visible;
    if (!visible) { linked=null; return; }
    $('dep-side-control').hidden=id!=='F20';
    $('dep-title').textContent=id+(id==='F20'?' 主客和 × 三項大細 · 24 格':' 三項事件組合');
    $('dep-fixture').textContent=teamName(match,'home')+' 對 '+teamName(match,'away');
    linked=Object.fromEntries(lines.map(line=>[line,distribution(model,line)]));
    drawDistribution();
  }
  function dependenceComparison(r) {
    const scores=r?.n>0 && finite(r.joint)&&finite(r.independent);
    const valid=scores && finite(r.delta) && Math.abs((r.joint-r.independent)-r.delta)<1e-5;
    const band=valid && r.ci?.length===2 && r.ci.every(finite) ? r.ci.map(k=>number(k,5)).join(' 至 '):'—';
    const values=[count(r?.n),scores?number(r.joint,5):'—',scores?number(r.independent,5):'—',
      valid?scoreDiff(r.joint,r.independent):'—'];
    return {values,band};
  }
  function renderDependenceScores(test,id) {
    $('dep-score').hidden=!test.dependency;
    if (!test.dependency) return;
    $('dep-score').querySelector('summary').textContent=id+' 三項事件 · 聯合分布與獨立對照';
    const rows=lines.map(line=>{
      const r=test.dependency[line];
      const title='<span class="'+line+'">'+lineLabels[line]+'</span>';
      const {values,band}=dependenceComparison(r);
      return row(title,[...values,...pairs.map((name,i)=>coefficient(r?.corr?.[i])),band]);
    });
    const columns=['模型','場次','聯合 NLL','獨立 NLL','差距',...pairs,'差距 95% 區間'];
    const news=finite(test.news_n)?'本版全體測試中有 '+count(test.news_n)+' 場配對英超 FPL 傷停記錄。':'';
    $('dep-report').innerHTML=table(columns,rows,'risk-table')+
      '<p class="table-note">'+esc(test.test)+' · 全部可核實三項結果的測試場次，與上方聯賽及玩法篩選分開。'+news+'全場入球 2.5、角球 10.5 及犯規 24.5 的大細共有八種組合。以聯合 NLL 減去相同邊際機率獨立相乘的 NLL，負數表示聯合分布誤差較低。區間按日期重抽。三對數字為兩項「大」事件的平均相關係數，不代表因果或組合回報。</p>';
    for (const td of $('dep-report').querySelectorAll('tbody td')) td.dataset.label=columns[td.cellIndex];
  }
  function scoreRows(records,labels,all=false) {
    const columns = ['模型','場次','關聯 NLL','獨立 NLL','NLL 差','關聯 Brier','獨立 Brier','Brier 差'];
    if (all) columns.unshift('事件組合');
    const rows = records.map(r=>{
      const track=`<span class="${r.model}">${lineLabels[r.model]}</span>`;
      const first=all?`<button class="text" data-pair="${esc(r.key)}">${esc(labels[r.key]||r.key)}</button>`:track;
      return row(first,[...(all?[track]:[]),count(r.n),number(r.nll,5),number(r.ind_nll,5),scoreDiff(r.nll,r.ind_nll),
        number(r.brier,5),number(r.ind_brier,5),scoreDiff(r.brier,r.ind_brier)]);
    });
    return rows.length ? table(columns,rows,'joint-table') : dash('這組事件尚未有完整測試成績。');
  }
  let event;
  function drawPair() {
    const edition=jointVersions.find(v=>v.id===jointVersion.value);
    if (!edition) return;
    const sample=jointWindow.value==='next'?edition.next:edition;
    const {labels,metrics=[]}=sample.joint;
    const records=metrics.filter(r=>lines.includes(r.model));
    const key=pair.value;
    const current=event?.versions?.[edition.id]?.joint;
    $('joint-fixture').textContent=event?[teamName(event,'home'),'對',teamName(event,'away')].join(' '):'未選賽事';
    const cards=lines.map(line=>{
      const p=current?.[line]?.[key];
      const title=`<p>${lineLabels[line]} · 同時發生</p>`;
      const ok=[p?.left,p?.right,p?.joint,p?.independent].every(x=>finite(x)&&x>=0&&x<=1) &&
        Math.abs(p.left*p.right-p.independent)<1e-5 && p.joint<=Math.min(p.left,p.right)+1e-5 &&
        p.joint>=Math.max(0,p.left+p.right-1)-1e-5;
      if (!ok) return `<article class="${line}">${title}<div><b>暫缺</b></div><small>未有本場這組事件的完整機率。</small></article>`;
      const d=(p.joint-p.independent)*100;
      return `<article class="${line}">${title}<div><strong>${pct(p.joint,2)}</strong>
        <span>${d>0?'+':''}${number(d,2)} 個百分點</span></div>
        <small>獨立估算　${pct(p.left)} × ${pct(p.right)} ≈ ${pct(p.independent,2)}</small>
        <small>若首項發生，次項的條件機率為 ${p.left>0?pct(p.joint/p.left):'—'}</small></article>`;
    });
    const scores=records.filter(r=>r.key===key);
    $('joint-view').innerHTML=`<div class="duo">${cards.join('')}</div>
      <p class="table-note">差距為關聯模型減去兩項機率相乘的結果。條件機率按賽前預測推算，並非即場報價。每組只供研究，不列賠率或投注建議。</p>
      <h3>${esc(labels[key])} <small>${esc(sample.test||'')}</small></h3>`+
      scoreRows(scores,labels)+(scores.length?'<p class="table-note">兩種方法在同一批測試場次比較。分數差為關聯減獨立，負數表示加入關聯後誤差較低。</p>':'');
    $('joint-scores').hidden=!records.length;
    $('joint-metrics').innerHTML=scoreRows(records,labels,true);
  }
  function renderJoint(m) {
    event=m;
    const edition=jointVersions.find(v=>v.id===jointVersion.value);
    if (!edition) return;
    jointWindow.hidden=!edition.next?.joint?.labels;
    if (jointWindow.hidden) jointWindow.value='base';
    const labels=(jointWindow.value==='next'?edition.next:edition).joint.labels;
    const prev=pair.value;
    pair.innerHTML=values(Object.keys(labels),k=>labels[k]);
    if (Object.hasOwn(labels,prev)) pair.value=prev;
    else restore('joint-pair');
    drawPair();
  }
  jointVersion.onchange=jointWindow.onchange=()=>renderJoint(event);
  pair.onchange=drawPair;
  $('joint-metrics').onclick=e=>{
    const k=e.target.closest('[data-pair]')?.dataset.pair;
    if (k) { pair.value=k; drawPair(); $('joint').scrollIntoView({block:'start'}); }
  };
  return {renderLedger,renderLineup,checkLineup,diagnose,renderJoint,renderPolicy,renderRolling,renderStress,renderNews,renderPeers,
    renderDistribution,renderDependenceScores,renderPeerScores,renderImpact,renderMix,renderTransfer,renderPool,
    renderExposure,renderPlayerScores,renderAnnual,renderDirections,renderPaths,renderQuality,renderMovement,renderStack,
    renderExternal,renderPosterior,renderRotation,renderRotationStudy};
};

;
(() => {
  'use strict';
  const mounted=new WeakMap(),finite=Number.isFinite;
  const esc=x=>String(x??'—').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  const fmt=(x,d=2,sign=false)=>!finite(x)?'—':(sign&&x>0?'+':'')+x.toFixed(d).replace('-','−');
  const pct=(x,d=2)=>finite(x)?fmt(x*100,d)+'%':'—';
  const pp=(x,d=2)=>finite(x)?fmt(x*100,d,true):'—';
  const count=x=>Number.isSafeInteger(x)?x.toLocaleString('en-US'):'—';
  const money=x=>finite(x)?x.toLocaleString('en-US',{maximumFractionDigits:1}).replace('-','−'):'—';
  const range=(v,f=pct)=>Array.isArray(v?.ci)&&v.ci.length===2?v.ci.map(x=>f(x)).join(' 至 '):'—';
  const note=x=>'<p>'+esc(x)+'</p>';
  const h=x=>'<h3>'+esc(x)+'</h3>';
  const stats=list=>'<dl>'+list.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';
  function table(name,cols,rows) {
    return '<div class="tablewrap" tabindex="0" role="region" aria-label="'+esc(name)+'"><table aria-label="'+esc(name)+'"><thead><tr>'+
      cols.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(([label,...r])=>'<tr><th scope="row">'+esc(label)+'</th>'+r.map((v,i)=>
        '<td data-label="'+esc(cols[i+1])+'">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  const policies={both:'雙線交集',sport:'無賠率',odds:'有賠率'};
  const models={sport:'無賠率',odds:'有賠率',sport_shrink:'無賠率 · F37',odds_shrink:'有賠率 · F37',baseline:'聯賽基準',market:'去水基準'};
  const seasons={2025:'2025/26 主測',2026:'2026/27 部分季'};
  const names={position:{1:'首腳',2:'次腳',3:'第三腳'},
    option:{'HAD/H':'主勝','HAD/D':'和局','HAD/A':'客勝','HDC/H':'讓球主','HDC/A':'讓球客','HIL/O':'2.5 大','HIL/U':'2.5 細'},
    price_band:{'<1.5':'低於 1.5','1.5-2':'1.5 至 <2','2-3':'2 至 <3','3+':'3 或以上'},
    water_band:{'<0':'低於 0%','0-3%':'0 至 <3%','3-5%':'3 至 <5%','5%+':'5% 或以上'}};
  const filters={
    view:['分析',{split:'回報拆解',zero:'共同失守',compare:'三種選法及兩期',group:'逐腳貢獻',bias:'預測偏差',week:'週波動'}],
    version:['範圍',{F1:'F1 · 五大聯賽',F7:'F7 · 擴充聯賽'}],
    formula:['公式',{'2x1':'2×1','3x1':'3×1','3x4':'3×4'}],
    policy:['選腳',policies],season:['測試期',seasons],
    group:['分組',{position:'原選次序',option:'玩法與方向',price_band:'十進制賠率',water_band:'水位'}]
  };
  function controls(s) {
    return '<div class="filterbar ta-controls">'+Object.entries(filters).filter(([k])=>
      (k!=='group'||s.view==='group')&&(s.view!=='compare'||!['policy','season'].includes(k))).map(([k,[label,opts]])=>
      '<label>'+label+'<select data-ta="'+k+'">'+Object.entries(opts).map(([key,title])=>
        '<option value="'+key+'"'+(key===s[k]?' selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>').join('')+'</div>';
  }
  function compare(cells) {
    const rows=Object.entries(seasons).flatMap(([year,period])=>Object.entries(policies).map(([policy,title])=>{
      const c=cells.find(v=>v.policy===policy&&v.season===Number(year));
      return [period+' · '+title,count(c?.n),count(c?.weeks),pct(c?.split?.independent?.mean),
        pp(c?.split?.dependence?.mean),pct(c?.roi?.mean),range(c?.roi)];
    }));
    return note('雙線交集要求同一選項在兩條線都通過。兩條單線各自排名，三種選法可以挑中不同賽事。部分季另列，不能合併各列計算投資回報。')+
      table('F42 兩期與三種選法',['測試期及選腳','票數','週數','獨立合成','共變等項（點）','模擬 ROI','95% 區間'],rows)+
      note('共變等項是同票回報相對獨立合成的差額，單位為百分點，尚未加派彩取整差。小樣本可因一張票大幅波動。');
  }
  function split(c) {
    const s=c.split,two=c.formula==='2x1',system=c.formula==='3x4';
    const positions=Object.entries(c.groups.position).map(([k,v])=>names.position[k]+' '+pct(v.raw,5));
    const parts=[['各腳平均的加總',s.linear],['平均回報的乘積項',s.products_of_means],
      [two?'兩腳回報共變':'各對回報共變',s.pair_cov]];
    if (!two) parts.push(['其餘腳平均 × 共變',s.mean_cov],['三腳中心積',s.centred_triple]);
    parts.push(['子注派彩取整差',s.rounding]);
    const scope=system?'3×4 按三個雙關與一個三關平均。單腳、兩腳及三腳項的權重分別為 ¾、½、¼。':
      two?'把兩個平均相加，再加兩者乘積，得到獨立合成回報。':'3×1 的乘積項包括三對平均回報的乘積及三者的乘積。';
    const intervals=s.dependence.ci;
    return h('先看原位置，再看同一張票')+
      note('未取整單腳淨回報的平均為'+positions.join('、')+'。'+scope)+
      stats([['獨立合成 ROI',pct(s.independent.mean,5)],['共變等項（百分點）',pp(s.dependence.mean,5)],
        ['取整差（百分點）',pp(s.rounding.mean,5)],['模擬 ROI',pct(c.roi.mean,5)]])+
      note('獨立合成假設每個位置的回報互相獨立。同票結果相對這個基準的差額，再加取整差，即得原票模擬回報。')+
      table('F42 原票回報分項',['相加項目','貢獻（百分點）','95% 區間（百分點）'],
        parts.map(([label,v])=>[label,pp(v.mean,5),range(v,x=>pp(x,5))]))+
      note('共變等項的 95% 區間為 '+range(s.dependence,pp)+(intervals?' 個百分點。':'。')+
        (intervals&&intervals[0]<=0&&intervals[1]>=0?'區間涵蓋零，差值方向未能確定。':'')+
        '共變可能反映選腳次序、價位、時段和樣本波動，不能推斷兩場賽事互相影響。')+
      note('如拆成等額單注，平均模擬 ROI 為 '+pct(s.single_average.mean)+'。每子注 200 港元，派彩逐注取整至一角。');
  }
  function zero(c) {
    const rows=Object.entries(c.pairs),pair=k=>'第 '+k.replace('-','、')+' 腳';
    return stats(Object.entries(c.zero_legs).map(([k,n])=>[k+' 腳零派彩',count(n)+' 張']))+
      note('整票零派彩率 '+pct(c.risk.mean)+'。'+(c.formula==='3x4'?'3×4 要至少兩腳零派彩才會整票全失。':'全串只需一腳零派彩就會整票全失。')+
        '下表的共同失守只計指定兩腳都零派彩。輸半仍有部分派彩。')+
      table('F42 共同零派彩',['位置','共同失守','邊際比例乘積','差額（點）','95% 區間（點）','同為負回報'],
        rows.map(([k,p])=>[pair(k),pct(p.joint_zero.mean),pct(p.zero_product.mean),pp(p.excess_zero.mean),
          range(p.excess_zero,pp),pct(p.joint_loss.mean)]))+
      note('差額以實際共同失守減兩腳各自失守率的乘積，單位是百分點。回報共變還包括贏注賠率、半贏與半輸，兩者可以方向不同。')+
      h('逐票預測與共同失守')+
      table('F42 逐票失守預測',['位置及原線','兩腳機率乘積平均','實際減預測（點）','殘差乘積平均'],
        rows.flatMap(([k,p])=>Object.entries(p.models).map(([line,v])=>
          [pair(k)+' · '+models[line],pct(v.predicted),pp(v.gap.mean),fmt(v.residual_product.mean,5,true)])))+
      note('逐票先乘兩腳的預測失守率再取平均，與上表先平均再相乘的算法不同。殘差是失守指標減預測機率，校準偏差也會影響兩腳的殘差乘積。');
  }
  function groups(c,dimension) {
    const data=c.groups[dimension];
    const rows=Object.entries(names[dimension]).filter(([k])=>data[k]).map(([k,label])=>{
      const v=data[k];
      return [label,count(v.n),fmt(v.price),pct(v.water),pct(v.single.mean),pp(v.contribution.mean),range(v.contribution,pp)];
    });
    return note('每類單注回報除以該類腳數。整票貢獻把乘積項平均分給相關腳，再除以全部可比票數。各列貢獻加上取整差即可還原模擬 ROI。')+
      table('F42 原票逐腳貢獻',['組別','腳數','平均價','平均水位','單注 ROI','貢獻（點）','95% 區間（點）'],rows)+
      note('貢獻以百分點計，同一腳可出現在多種分組，不能跨分組相加。水位為同盤各價倒數總和減一。')+
      note('只換成按比例去水的理論價，取整前 ROI 為 '+pct(c.split.fair_roi.mean)+'，比原價變動 '+pp(c.split.fair_uplift.mean)+
        ' 個百分點。這只測試價格敏感度，沒有證據可按理論價成交。');
  }
  function bias(c) {
    const entries=Object.entries(models).filter(([k])=>c.models[k]).map(([k,label])=>[label,c.models[k]]);
    return note('原票模擬淨利比例 '+pct(c.success.mean)+'，零派彩率 '+pct(c.risk.mean)+'。各版固定同票逐一核對，F37 收縮後不重新揀票。')+
      table('F42 預測偏差',['模型','預計 ROI','預計淨利率','預計零派彩率','零派彩低估（點）','回報高估（點）','高估 95% 區間（點）'],
        entries.map(([label,m])=>[label,pct(m.ev),pct(m.success),pct(m.risk),pp(m.risk_under.mean),pp(m.optimism.mean),range(m.optimism,pp)]))+
      h('模擬回報減預測 · 百分點')+
      table('F42 回報預測誤差',['模型','單腳誤差','交互誤差','取整差','合計'],
        entries.map(([label,m])=>[label,pp(m.single_error.mean),pp(m.interaction_error.mean),pp(m.rounding_error.mean,5),pp(-m.optimism.mean)]))+
      note('上表的高估為預測減實際。下表相反，先將單腳預測誤差逐項傳到整票，再加多腳誤差一起出現的部分與取整差。結果只適用於原選樣本。');
  }
  function weeks(c) {
    const x=c.extremes;
    return note('以香港元計算模擬盈虧，按英國星期一開始的週次分組。最好、最差週按現金盈虧排列，全部保留在樣本內。')+
      table('F42 週盈虧',['按現金盈虧','週起始日','張數','零派彩票','盈虧','週 ROI','貢獻（點）'],
        [['最高',x.best],['最低',x.worst]].map(([label,v])=>[label,v.week,count(v.n),count(v.zero),money(v.profit),pct(v.roi),pp(v.contribution)]))+
      table('F42 週集中度',['類別','週數','合計盈虧','最大三週佔比'],
        [['盈利週',x.positive],['虧損週',x.negative]].map(([label,v])=>[label,count(v.weeks),money(v.profit),pct(v.top3_share)]))+
      note('佔比只在相同盈虧方向內計算。週貢獻是該週盈虧除以全期模擬本金，單位為百分點。');
  }
  function body(data,s) {
    const cells=data.cells.filter(c=>c.version===s.version&&c.formula===s.formula);
    if (s.view==='compare') return compare(cells);
    const c=cells.find(v=>v.policy===s.policy&&v.season===Number(s.season));
    if (!c) return note('此組資料未齊。');
    const counts='原選 '+count(c.selected)+' 張，已有結果 '+count(c.labelled)+' 張，對照預測齊備 '+count(c.supported)+' 張。';
    if (!c.n) return note(counts+'沒有可比整票，不列回報。');
    const content={split,zero,group:groups,bias,week:weeks}[s.view](c,s.group);
    return stats([['可比票 / 週數',count(c.n)+' / '+count(c.weeks)],['模擬盈虧（港元）',money(c.profit)],
      ['模擬 ROI',pct(c.roi.mean)],['週群集 95% 區間',range(c.roi)]])+
      (c.n<10?note('樣本極少，單一結果可大幅改變比例。'):'')+content+note(counts+'只取兩者齊備的原票，保留全部原選位置。');
  }
  function draw(root,state) {
    const {data,ui}=state;
    if (data?.id!=='F42'||data.parent!=='F37'||data.branch!=='FD'||data.reselected!==false||data.archived_pregame!==false||
        data.retrospective!==true||data.price_timestamp!==null||!Array.isArray(data.cells)||data.cells.length!==36) {
      root.replaceChildren();state.html='';return;
    }
    const html='<details class="card ta-study"><summary>F42 · 原票回報歸因 <span class="count">F37 海外價 · 歷史重建</span></summary>'+
      note('沿用 F37 的 Football-Data Bet365 非收市價。無逐筆時間戳及同步成交證據，僅為歷史模擬，不能當成馬會實際回報或下注建議。')+
      controls(ui)+body(data,ui)+note('區間按英國曆週分組，用 t 分布估算，乘積及中心項採一階近似。少於 12 週或變異不足時留空。所有區間只作描述。')+'</details>';
    if (root.firstElementChild&&html===state.html) return;
    const open=root.firstElementChild?.open||false;
    const focus=root.contains(document.activeElement)?document.activeElement.dataset.ta:null;
    root.innerHTML=state.html=html;
    root.firstElementChild.open=open;
    if (focus) Array.from(root.querySelectorAll('[data-ta]')).find(el=>el.dataset.ta===focus)?.focus({preventScroll:true});
  }
  function mount(root,data) {
    if (!root) return;
    let state=mounted.get(root);
    if (!state) {
      state={ui:Object.fromEntries(Object.entries(filters).map(([k,[,v]])=>[k,Object.keys(v)[0]]))};
      mounted.set(root,state);
      root.addEventListener('change',e=>{
        const k=e.target.dataset.ta,v=e.target.value;
        if (Object.hasOwn(filters,k)&&Object.hasOwn(filters[k][1],v)) {state.ui[k]=v;draw(root,state);}
      });
    }
    state.data=data;draw(root,state);
  }
  window.PitchAttribution={mount};
})();
