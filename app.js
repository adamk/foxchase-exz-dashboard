(() => {
  const cfg=window.ZWAP_CONFIG||{};
  const $=id=>document.getElementById(id);
  const status=t=>{$('status').textContent=t};
  const fmt=v=>v==null||Number.isNaN(Number(v))?'—':Number(v).toFixed(2);
  const etDate=()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>parts.find(v=>v.type===k).value;return `${get('year')}-${get('month')}-${get('day')}`};
  const etTime=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',second:'2-digit'}).format(d)};
  const etMinutes=value=>{const d=new Date(value);if(Number.isNaN(d.getTime()))return NaN;const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(d);const hour=Number(parts.find(v=>v.type==='hour')?.value),minute=Number(parts.find(v=>v.type==='minute')?.value);return Number.isFinite(hour)&&Number.isFinite(minute)?hour*60+minute:NaN};
  const etAxisTime=value=>{const d=new Date(value);if(Number.isNaN(d.getTime()))return '';return new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).format(d)};
  const sessionId=(()=>{const key='foxchase_zwap_session';let v=localStorage.getItem(key);if(!v){v=crypto.randomUUID().replaceAll('-','');localStorage.setItem(key,v)}return v})();
  const activationUrl=cfg.activationUrl||'https://exz-api.foxchasetrading.com/api/public/exz/activate';
  const liveComputeUrl=cfg.liveComputeUrl||'https://exz-api.foxchasetrading.com/api/public/exz/live';
  const rvolUrl=cfg.rvolUrl||'https://exz-api.foxchasetrading.com/api/public/exz/rvol';
  const liveQuoteUrl=cfg.liveQuoteUrl||(cfg.connectorUrl||'').replace(/\/api\/session$/,'/api/live/quote');
  const liveRefreshMs=Math.max(5000,Number(cfg.liveRefreshMs||5000));
  const liveQuoteRefreshMs=Math.max(500,Number(cfg.liveQuoteRefreshMs||1000));
  const liveTokenKey='foxchase_exz_live_token';
  const liveExpiryKey='foxchase_exz_live_expires';
  const liveLicenseExpiryKey='foxchase_exz_license_expires';
  const regimeCacheKey='foxchase_exz_regimes';
  let cachedRegimes={};
  try{cachedRegimes=JSON.parse(localStorage.getItem(regimeCacheKey)||'{}')||{}}catch(_){cachedRegimes={}}
  let sessions=[];
  let historicalOptionsStart='';
  let liveRefreshTimer=null;
  let liveQuoteTimer=null;
  let loadInFlight=false;
  let renderedSeries=null;
  let renderedRvol=null;
  let renderedDataSignature=null;
  let crosshairIndex=null;
  const zScaleKey='foxchase_exz_z_scale';
  const sessionsUrl=cfg.sessionsUrl||(cfg.connectorUrl||'').replace(/\/api\/session$/,'/api/sessions');
  function liveToken(){const token=localStorage.getItem(liveTokenKey),expires=Number(localStorage.getItem(liveExpiryKey)||0);if(!token||!expires||Date.now()>=expires){localStorage.removeItem(liveTokenKey);localStorage.removeItem(liveExpiryKey);return ''}return token}
  function stopLiveRefresh(){if(liveRefreshTimer!==null){clearInterval(liveRefreshTimer);liveRefreshTimer=null}}
  function stopLiveQuote(){if(liveQuoteTimer!==null){clearInterval(liveQuoteTimer);liveQuoteTimer=null}}
  async function refreshLiveQuote(){
    if(!liveQuoteUrl||$('date').value!==etDate()||!liveToken()){stopLiveQuote();return}
    const liveQuote=$('liveQuote'),liveQuoteMeta=$('liveQuoteMeta');
    if(!liveQuote||!liveQuoteMeta){stopLiveQuote();return}
    try{
      const response=await fetch(liveQuoteUrl,{cache:'no-store'}),result=await response.json();
      if(!response.ok)throw new Error(result.error||'quote unavailable');
      const quote=result.quote,stream=result.stream_status||{},stale=stream.stale?.opra||!stream.connected?.opra;
      if(!quote||quote.midpoint===null||quote.midpoint===undefined){$('liveQuote').textContent=stale?'STALE':'—';$('liveQuoteMeta').textContent='Waiting for an OPRA quote';return}
      $('liveQuote').textContent=stale?'STALE':fmt(quote.midpoint);
      $('liveQuoteMeta').textContent=`Bid ${fmt(quote.bid)} · Ask ${fmt(quote.ask)} · ${etTime(quote.provider_timestamp)} ET${stale?' · stream stale':''}`;
    }catch(_){$('liveQuote').textContent='STALE';$('liveQuoteMeta').textContent='Quote stream unavailable'}
  }
  function scheduleLiveQuote(){
    if($('date').value!==etDate()||!liveToken()||etMinutes(Date.now())>=16*60){stopLiveQuote();return}
    if(liveQuoteTimer!==null)return;
    refreshLiveQuote();
    liveQuoteTimer=setInterval(refreshLiveQuote,liveQuoteRefreshMs);
  }
  function scheduleLiveRefresh(){
    if($('date').value!==etDate()||!liveToken()||etMinutes(Date.now())>=16*60){stopLiveRefresh();return}
    if(liveRefreshTimer!==null)return;
    liveRefreshTimer=setInterval(()=>{
      if($('date').value!==etDate()||!liveToken()||etMinutes(Date.now())>=16*60){stopLiveRefresh();return}
      load({automatic:true});
    },liveRefreshMs);
  }
  function updateLiveStatus(){const el=$('liveStatus');if(!el)return;const expires=Number(localStorage.getItem(liveExpiryKey)||0),licenseExpires=Number(localStorage.getItem(liveLicenseExpiryKey)||0),token=liveToken(),licenseText=licenseExpires?`valid through ${new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'}).format(new Date(licenseExpires))}`:'active';el.textContent=token?`Live access ${licenseText} · session active until ${new Date(expires).toLocaleTimeString()}`:licenseExpires?`Live access ${licenseText} · activate a session to use it`:'Not activated'}
  function canvasMetrics(canvas){
    const rect=canvas.getBoundingClientRect(),w=Math.max(1,Math.round(rect.width)),h=Math.max(1,Math.round(rect.height)),dpr=Math.max(1,window.devicePixelRatio||1);
    const pixelWidth=Math.max(1,Math.round(w*dpr)),pixelHeight=Math.max(1,Math.round(h*dpr));
    return {w,h,pixelWidth,pixelHeight,scaleX:pixelWidth/w,scaleY:pixelHeight/h,dpr};
  }
  function setupCanvas(id){const c=$(id),m=canvasMetrics(c);if(c.width!==m.pixelWidth)c.width=m.pixelWidth;if(c.height!==m.pixelHeight)c.height=m.pixelHeight;const x=c.getContext('2d');x.setTransform(m.scaleX,0,0,m.scaleY,0,0);x.clearRect(0,0,m.w,m.h);return{x,w:m.w,h:m.h}};
  function chartSeries(series){
    let lastTime=NaN;
    return series.map((point,index)=>{
      let timestamp=Date.parse(point.timestamp);
      if(!Number.isFinite(timestamp)||(Number.isFinite(lastTime)&&timestamp<=lastTime)){
        timestamp=Number.isFinite(lastTime)?lastTime+60*1000:timestamp;
      }
      if(Number.isFinite(timestamp))lastTime=timestamp;
      return Number.isFinite(timestamp)?{...point,timestamp:new Date(timestamp).toISOString()}:point;
    });
  }
  function validCompletedRvolRows(series,nowMs=Date.now()){
    const byTimestamp=new Map();
    for(const row of Array.isArray(series)?series:[]){
      if(row?.rvol===null||row?.rvol===undefined||row?.rvol==='')continue;
      const timestamp=Date.parse(row?.timestamp),rvol=Number(row?.rvol);
      if(!Number.isFinite(timestamp)||!Number.isFinite(rvol))continue;
      // rVol timestamps identify the beginning of a five-minute bucket. A
      // bucket is eligible only after all five minutes have elapsed.
      if(timestamp+5*60*1000>nowMs)continue;
      const key=new Date(timestamp).toISOString();
      if(!byTimestamp.has(key))byTimestamp.set(key,{...row,timestamp:key,rvol});
    }
    return byTimestamp;
  }
  function mergeLiveRvolSeries(tradingViewSeries,alpacaSeries,nowMs=Date.now()){
    const tradingView=validCompletedRvolRows(tradingViewSeries,nowMs);
    const alpaca=validCompletedRvolRows(alpacaSeries,nowMs);
    const timestamps=[...new Set([...tradingView.keys(),...alpaca.keys()])].sort();
    const gapFilled=[];
    const series=timestamps.map(timestamp=>{
      if(tradingView.has(timestamp))return {...tradingView.get(timestamp),source:'tradingview'};
      gapFilled.push(timestamp);
      return {...alpaca.get(timestamp),source:'alpaca_gap_fill'};
    });
    return {series,gapFilled};
  }
  function chartLayout(series,l,r){
    const step=Math.min(14,(r-l)/Math.max(1,series.length-1));
    const plotRight=Math.min(r,l+step*Math.max(1,series.length-1));
    const indexByTimestamp=new Map(series.map((point,index)=>[point.timestamp,index]));
    const XIndex=index=>l+(plotRight-l)*index/Math.max(1,series.length-1);
    const XPoint=point=>XIndex(indexByTimestamp.get(point.timestamp)??0);
    return {plotRight,XIndex,XPoint};
  }
  function drawGrid(x,l,t,r,b,lo,hi,labelRight=r,gridRight=r,showLines=true){x.font='11px sans-serif';for(let i=0;i<=4;i++){const y=t+(b-t)*i/4,v=hi-(hi-lo)*i/4;if(showLines){x.strokeStyle='#252b33';x.beginPath();x.moveTo(l,y);x.lineTo(gridRight,y);x.stroke()}x.fillStyle='#a1aab4';x.textAlign='right';x.fillText(v.toFixed(2),labelRight-4,y+3)}}
  function drawTimeAxis(x,p,l,r,b,t){
    // Use quarter-hour labels only. The former mixture of quarter-hour and
    // evenly-spaced labels could place two different timestamps on top of one
    // another (most noticeably around 10:00), making the axis look blurred.
    const indices=new Map(),add=(i,label=null)=>{if(i>=0&&!indices.has(i))indices.set(i,label)};
    const times=p.map(v=>Date.parse(v.timestamp));
    const valid=times.filter(Number.isFinite),first=valid[0],last=valid[valid.length-1];
    if(!p.length)return;
    add(0,etAxisTime(p[0].timestamp));
    if(Number.isFinite(first)&&Number.isFinite(last)){
      const quarter=15*60*1000;
      for(let target=Math.ceil(first/quarter)*quarter;target<=last;target+=quarter){
        let best=-1,bestDistance=Infinity;
        times.forEach((value,i)=>{if(!Number.isFinite(value))return;const distance=Math.abs(value-target);if(distance<bestDistance){best=i;bestDistance=distance}});
        // A normal one-minute session should have a bar very close to the
        // requested quarter-hour. Keep a generous tolerance for sparse data.
        if(best>=0&&bestDistance<=8*60*1000)add(best,etAxisTime(new Date(target)));
      }
    }
    add(p.length-1,etAxisTime(p[p.length-1].timestamp));
    const entries=[...indices.entries()].sort((a,b)=>a[0]-b[0]);
    x.font='11px sans-serif';x.strokeStyle='#30363d';x.fillStyle='#a1aab4';x.setLineDash([]);
    const labels=new Set();
    let lastLabelRight=-Infinity;
    const minLabelGap=42;
    for(const [j,[i,requestedLabel]] of entries.entries()){
      const label=requestedLabel||etAxisTime(p[i].timestamp);if(!label||labels.has(label))continue;
      const cx=l+(r-l)*i/Math.max(1,p.length-1);
      const isFirst=j===0,isLast=j===entries.length-1;
      const width=x.measureText(label).width;
      const left=isFirst?cx:isLast?cx-width:cx-width/2;
      const right=isFirst?cx+width:isLast?cx:cx+width/2;
      // Do not force the final, non-quarter-hour timestamp into the space
      // occupied by the preceding label. That made the right edge look like
      // blurred text as live bars advanced toward the next quarter hour.
      if(!isFirst&&left<lastLabelRight+minLabelGap)continue;
      labels.add(label);lastLabelRight=right;
      x.beginPath();x.moveTo(cx,b+1);x.lineTo(cx,b+5);x.stroke();
      x.textAlign=isFirst?'left':isLast?'right':'center';x.fillText(label,cx,b+17)
    }
  }
  function drawPrice(series){const {x,w,h}=setupCanvas('price'),p=series.filter(v=>v.option_close!=null);if(!p.length)return;const l=10,r=w-10,t=10,b=h-38,axisGutter=58,plotR=Math.max(l+80,r-axisGutter),vals=p.flatMap(v=>[v.option_low??v.option_close,v.option_high??v.option_close]);let lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max((hi-lo)*.12,.05);lo-=pad;hi+=pad;const {plotRight,XPoint}=chartLayout(series,l,plotR),Y=v=>b-(b-t)*(v-lo)/(hi-lo),step=(plotRight-l)/Math.max(1,series.length-1),candleWidth=Math.max(3,Math.min(10,step*.72));x.fillStyle='#0d1117';x.fillRect(plotR,t,r-plotR,b-t);drawGrid(x,l,t,r,b,lo,hi,r,plotR);x.strokeStyle='#30363d';x.beginPath();x.moveTo(plotR,t);x.lineTo(plotR,b);x.stroke();drawTimeAxis(x,series,l,plotRight,b,t);p.forEach(v=>{const o=Number(v.option_open??v.option_close),c=Number(v.option_close),color=c>=o?'#39ff14':'#ff391f',cx=XPoint(v);x.strokeStyle=color;x.beginPath();x.moveTo(cx,Y(Number(v.option_high??c)));x.lineTo(cx,Y(Number(v.option_low??c)));x.stroke();x.fillStyle=color;const top=Y(Math.max(o,c)),bottom=Y(Math.min(o,c));x.fillRect(cx-candleWidth/2,top,candleWidth,Math.max(1,bottom-top))})}
  function drawZ(series){
    const {x,w,h}=setupCanvas('z'),p=series.filter(v=>v.ex_z!=null);if(!p.length)return;
    // Size the axis from the complete morning (09:30–12:00 ET), not merely
    // the first 30 returned points. This captures morning highs/lows even when
    // the feed is sparse or starts after the opening bar, while later-session
    // spikes remain clamped and reported as overflow.
    const scaleMode=$('zScale')?.value==='session'?'session':'morning',morning=p.filter(v=>{const m=etMinutes(v.timestamp);return m>=570&&m<720}),reference=scaleMode==='session'?p:(morning.length>=3?morning:p.slice(0,30)),ref=reference.map(v=>Number(v.ex_z)),
      l=10,r=w-10,t=10,b=h-48,lo=Math.min(-2,...ref)-.1,hi=Math.max(2,...ref)+.1;
    const axisGutter=58,plotR=Math.max(l+80,r-axisGutter),{plotRight,XPoint}=chartLayout(series,l,plotR),X=v=>XPoint(v),Y=v=>b-(b-t)*(v-lo)/(hi-lo),plotY=v=>Math.max(t,Math.min(b,Y(v)));
    x.fillStyle='#0d1117';x.fillRect(plotR,t,r-plotR,b-t);drawGrid(x,l,t,r,b,lo,hi,r,plotR,false);x.strokeStyle='#30363d';x.beginPath();x.moveTo(plotR,t);x.lineTo(plotR,b);x.stroke();drawTimeAxis(x,series,l,plotRight,b,t);
    x.setLineDash([4,4]);[-1,0,1].forEach(v=>{x.beginPath();x.strokeStyle=v===0?'#9da7b3':'#58616d';x.lineWidth=v===0?1.5:1;x.moveTo(l,plotY(v));x.lineTo(plotRight,plotY(v));x.stroke()});x.setLineDash([]);x.lineWidth=1;
    x.save();x.beginPath();x.rect(l,t,plotRight-l,b-t);x.clip();x.strokeStyle='#f2cc60';x.lineWidth=2;x.beginPath();
    p.forEach((v,i)=>i?x.lineTo(X(v),plotY(Number(v.ex_z))):x.moveTo(X(v),plotY(Number(v.ex_z))));x.stroke();x.restore();
  }
  function drawRvol(series,rvolSeries){
    const {x,w,h}=setupCanvas('rvol'),p=(rvolSeries||[]).filter(v=>v.rvol!=null&&Number.isFinite(Date.parse(v.timestamp))).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));if(!p.length)return;
    const l=10,r=w-10,t=10,b=h-38,values=p.map(v=>Number(v.rvol)),hi=Math.max(2.4,...values)*1.08,lo=0;
    const colors={purple:'#a371f7',red:'#ff391f',orange:'#ffa200',green:'#39bd44',blue:'#00c1e3',grey:'#8b949e'};
    // Use the exact elapsed-session width of the one-minute price/EXZ series.
    // A five-minute rVol bar therefore spans five one-minute chart slots and
    // does not stretch across the unused morning canvas.
    const axisGutter=58,plotR=Math.max(l+80,r-axisGutter),{plotRight}=chartLayout(series,l,plotR),lastPriceMinute=Math.max(571,...series.map(v=>etMinutes(v.timestamp)).filter(Number.isFinite)),elapsedMinutes=Math.max(1,lastPriceMinute-570),slotWidth=(plotRight-l)*5/elapsedMinutes,Y=v=>b-(b-t)*(v-lo)/(hi-lo),X=v=>l+(plotRight-l)*Math.max(0,Math.min(elapsedMinutes,etMinutes(v.timestamp)-570))/elapsedMinutes;
    x.fillStyle='#0d1117';x.fillRect(plotR,t,r-plotR,b-t);drawGrid(x,l,t,r,b,lo,hi,r,plotR);x.strokeStyle='#30363d';x.beginPath();x.moveTo(plotR,t);x.lineTo(plotR,b);x.stroke();
    // The shared time-axis helper spaces labels by array index. rVol instead
    // occupies absolute five-minute RTH slots, so its labels must use the same
    // clock coordinate or they appear irregularly spaced.
    x.font='11px sans-serif';x.strokeStyle='#30363d';x.fillStyle='#a1aab4';x.textAlign='center';
    for(let minute=570;minute<=lastPriceMinute;minute+=30){
      const cx=l+(plotRight-l)*(minute-570)/elapsedMinutes,hour=Math.floor(minute/60),mins=minute%60,displayHour=((hour+11)%12)+1,label=`${displayHour}:${String(mins).padStart(2,'0')} ${hour>=12?'PM':'AM'}`;
      x.beginPath();x.moveTo(cx,b+1);x.lineTo(cx,b+5);x.stroke();x.textAlign=minute===570?'left':'center';x.fillText(label,cx,b+17)
    }
    x.setLineDash([4,4]);x.strokeStyle='#8b949e';x.beginPath();x.moveTo(l,Y(1));x.lineTo(plotRight,Y(1));x.stroke();x.setLineDash([]);
    p.forEach(v=>{const value=Number(v.rvol),left=X(v),width=Math.max(1,slotWidth*.9);x.fillStyle=colors[v.color]||colors.grey;x.fillRect(left,Y(value),width,Math.max(1,b-Y(value)))})
  }
  function drawCrosshair(series,index){
    if(!series||!Number.isInteger(index)||index<0||index>=series.length)return;
    const timeLabel=etAxisTime(series[index].timestamp);
    [['price',38],['z',48],['rvol',38]].forEach(([id,bottomPad])=>{
      const canvas=$(id),m=canvasMetrics(canvas),w=m.w,h=m.h,ctx=canvas.getContext('2d');
      ctx.setTransform(m.scaleX,0,0,m.scaleY,0,0);const l=10,r=w-10,plotR=Math.max(l+80,r-58),{plotRight}=chartLayout(series,l,plotR),cx=l+(plotRight-l)*index/Math.max(1,series.length-1),plotBottom=h-bottomPad;
      ctx.save();ctx.beginPath();ctx.rect(l,10,plotRight-l,h-bottomPad-10);ctx.clip();ctx.strokeStyle='#c9d1d9';ctx.lineWidth=1;ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(cx,10);ctx.lineTo(cx,h-bottomPad);ctx.stroke();ctx.restore();
      if(timeLabel){
        ctx.save();ctx.setLineDash([]);ctx.font='600 11px sans-serif';const padX=6,labelWidth=ctx.measureText(timeLabel).width+padX*2,labelHeight=20;
        const labelX=Math.max(l,Math.min(plotRight-labelWidth,cx-labelWidth/2)),labelY=plotBottom+3;
        ctx.fillStyle='#c9d1d9';ctx.fillRect(labelX,labelY,labelWidth,labelHeight);
        ctx.fillStyle='#0d1117';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(timeLabel,labelX+labelWidth/2,labelY+labelHeight/2);ctx.restore();
      }
    });
  }
  function updateLatestZ(){
    if(!renderedSeries){$('latest').textContent='—';return}
    const point=crosshairIndex!=null?renderedSeries[crosshairIndex]:renderedSeries[renderedSeries.length-1];
    $('latest').textContent=point&&point.ex_z!=null?fmt(point.ex_z):'—';
  }
  function clearHistoricalResult(){
    renderedSeries=null;renderedRvol=[];renderedDataSignature=null;crosshairIndex=null;
    ['contract','regime','latest'].forEach(id=>{$(id).textContent='—'});
    ['price','z','rvol'].forEach(setupCanvas);
    $('exzSnapshotMeta').textContent='Historical session unavailable';
  }
  function updateHistoricalAvailability(result){
    const start=result?.historical_options_start;
    if(typeof start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(start))return;
    historicalOptionsStart=start;$('date').min=start;
    if($('historicalAvailability'))$('historicalAvailability').textContent=`Alpaca historical options: earliest verified coverage ${start}. Individual sessions may have missing data.`;
  }
  function redrawWithCrosshair(){if(!renderedSeries)return;drawPrice(renderedSeries);drawZ(renderedSeries);drawRvol(renderedSeries,renderedRvol);drawCrosshair(renderedSeries,crosshairIndex);updateLatestZ()}
  function updateCrosshair(event){
    if(!renderedSeries)return;const canvas=event.currentTarget,rect=canvas.getBoundingClientRect(),x=Math.max(10,Math.min(canvas.clientWidth-10,event.clientX-rect.left)),l=10,r=canvas.clientWidth-10,plotR=Math.max(l+80,r-58),{plotRight}=chartLayout(renderedSeries,l,plotR);
    crosshairIndex=Math.max(0,Math.min(renderedSeries.length-1,Math.round((x-l)/Math.max(1,plotRight-l)*(renderedSeries.length-1))));redrawWithCrosshair();
  }
  function sessionRegime(s){return (s.regime==='UNKNOWN'&&cachedRegimes[s.date])||s.regime||'UNKNOWN'}
  function updateOffsetAvailability(){const el=$('historicalOffsetAvailability');if(!el)return;el.hidden=$('date').value===etDate();const session=sessions.find(s=>s.date===$('date').value);el.textContent=(window.FoxchaseHistoricalOffsets?.describe(session?.published_offsets)||'Published historical offset availability is not reported by this connector.');}
  const archiveMode=!!cfg.archives;
  const liveEnabled=!archiveMode && cfg.enableLive===true;
  let archive, generation=0, historyRows=[], viewStart=0, viewEnd=0;
  function clearArchive(){
    generation++;
    historyRows=[];
    clearHistoricalResult();
    $('load').disabled=false;
    for(const id of ['price','z']) $(id).removeAttribute('aria-label');
  }
  function archivePicker(){
    const filter=$('regimeFilter').value, picker=$('sessionPicker');
    picker.replaceChildren(new Option('Select a session',''));
    for(const entry of sessions){
      if(filter==='ALL'||entry.regime===filter)
        picker.add(new Option(entry.date+' · '+entry.regime,entry.date));
    }
    picker.value=$('date').value;
    const entry=sessions.find(s=>s.date===$('date').value);
    $('historicalOffsetAvailability').textContent=window.FoxchaseHistoricalOffsets.describe(entry?.offsets||[]);
  }
  function showHistoryView(){
    renderedSeries=historyRows.slice(viewStart,viewEnd);
    crosshairIndex=null;
    redrawWithCrosshair();
  }
  async function loadArchive(){
    clearArchive();
    archivePicker();
    const request=generation, date=$('date').value;
    $('load').disabled=true;
    status('Loading historical session…');
    try{
      const result=await archive.load(sessions.find(s=>s.date===date),$('offset').valueAsNumber);
      if(request!==generation)return;
      historyRows=result.series;
      viewStart=0;
      viewEnd=historyRows.length;
      $('contract').textContent=result.option_symbol;
      $('regime').textContent=result.regime;
      $('exzSnapshotMeta').textContent='Historical event time '+etTime(historyRows.at(-1).timestamp)+' ET';
      for(const id of ['price','z'])
        $(id).setAttribute('aria-label',(id==='price'?'Call':'EXZ')+' chart, '+viewEnd+' observations');
      showHistoryView();
      status('Historical '+date+' · Method '+archive.method+' · Wheel to zoom, drag to pan, double-click to reset.');
    }catch(error){
      if(request===generation){clearArchive();status('Historical data unavailable. '+error.message)}
    }finally{if(request===generation)$('load').disabled=false}
  }
  async function startArchive(){
    const params=new URLSearchParams(location.search);
    const method=params.get('method')==='B'?'B':'A';
    $('methodControl').style.display='';
    $('method').value=method;
    $('method').onchange=()=>{
      const query=new URLSearchParams({method:$('method').value,date:$('date').value});
      location.assign(location.pathname+'?'+query);
    };
    document.querySelector('.sub').textContent='Historical SPY call archive';
    $('modeNote').textContent='A uses prior regular hours for warmup. B includes available premarket observations and preserves historical strike choices.';
    $('offset').value=0;
    const limit=method==='A'?4:10;
    $('offset').min=-limit;
    $('offset').max=limit;
    $('offset').onchange=()=>{clearArchive();status('Press Load session to view the selected offset.')};
    try{
      archive=new HistoricalArchive(cfg.archives,method);
      sessions=await archive.index();
      const date=params.get('date')||sessions.at(-1)?.date;
      if(!date)throw Error('Empty catalog');
      $('date').value=date;
      await loadArchive();
    }catch(error){status('Historical catalog unavailable. '+error.message)}
  }
  function renderSessions(){
    if(archiveMode)return archivePicker();
    const filter=$('regimeFilter').value;const current=$('date').value;const visible=sessions.filter(s=>s.date<etDate()&&(!historicalOptionsStart||s.date>=historicalOptionsStart)&&(filter==='ALL'||sessionRegime(s)===filter));const picker=$('sessionPicker');const liveSelected=liveEnabled&&current===etDate();const placeholder=liveSelected?'Today (live — not cached)':'Select a cached session';picker.innerHTML=`<option value="">${placeholder}</option>`+visible.map(s=>`<option value="${s.date}">${s.date} · ${sessionRegime(s)}</option>`).join('');picker.value=visible.some(s=>s.date===current)?current:'';updateOffsetAvailability()}
  async function refreshSessions(){if(!sessionsUrl)return;try{const response=await fetch(sessionsUrl);const result=await response.json();if(response.ok&&Array.isArray(result.sessions)){updateHistoricalAvailability(result);sessions=result.sessions;renderSessions()}}catch(_) {}}
  async function heartbeat(){if(!cfg.presenceUrl)return;try{await fetch(cfg.presenceUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:sessionId})})}catch(_){}}
  async function activate(){const code=$('activationCode').value.trim();if(!code){status('Enter your activation code.');return}$('activate').disabled=true;status('Checking live access…');try{const response=await fetch(activationUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({activation_code:code})});const result=await response.json();if(!response.ok)throw new Error(result.error||'activation failed');localStorage.setItem(liveTokenKey,result.access_token);localStorage.setItem(liveExpiryKey,String(Date.parse(result.expires_at)));if(result.license_expires_at)localStorage.setItem(liveLicenseExpiryKey,String(Date.parse(result.license_expires_at)));else localStorage.removeItem(liveLicenseExpiryKey);$('activationCode').value='';updateLiveStatus();status('Live access activated. Select today and press Load session.')}catch(e){status(`Activation error: ${e.message}`)}finally{$('activate').disabled=false}}
  async function load(options={}){
    if(archiveMode)return loadArchive();
    if(loadInFlight)return;
    const date=$('date').value,offset=Number($('offset').value||1);
    if(!date){status('Choose a date first.');return}
    const today=etDate();
    if(!liveEnabled && date>=today){
      clearHistoricalResult();
      status('Choose a trading day before today (Eastern time).');
      return;
    }
    const isLiveDate=date===today;
    updateOffsetAvailability();
    // Keep the live rVol panel mounted while an automatic refresh is in
    // flight. Hiding it here and unhiding it after every fetch caused the
    // page to jump vertically every 30 seconds, which looked like a reload.
    // Historical sessions never show rVol, so hide it only when changing to
    // that mode.
    if(!isLiveDate){$('rvolSection').hidden=true;renderedRvol=[];$('exzSnapshotMeta').textContent='Historical session';stopLiveQuote();}
    if(date>today){stopLiveRefresh();status('Live access is limited to the current trading day.');return}
    if(!isLiveDate&&historicalOptionsStart&&date<historicalOptionsStart){clearHistoricalResult();status(`Historical options data is unavailable for this date. Earliest verified Alpaca coverage: ${historicalOptionsStart}.`);return}
    const token=isLiveDate?liveToken():'';
    if(isLiveDate&&!token){stopLiveRefresh();status('Current-day access requires an active EXZ Live entitlement from Foxchase Trading.');return}
    if(!isLiveDate)stopLiveRefresh();
    const computeUrl=isLiveDate?liveComputeUrl:cfg.computeUrl;
    if(!cfg.connectorUrl||!computeUrl){status('Local test config is incomplete. Copy config.example.js to config.js.');return}
    loadInFlight=true;
    $('load').disabled=true;
    status(options.automatic?'Refreshing current-day Alpaca data…':(isLiveDate?'Fetching current-day Alpaca data locally…':'Fetching your Alpaca data locally…'));
    try{
      const source=await fetch(`${cfg.connectorUrl}?date=${encodeURIComponent(date)}&offset=${offset}${isLiveDate?'&live=1':''}`);
      const payload=await source.json();
      if(!isLiveDate)updateHistoricalAvailability(payload);
      if(!source.ok)throw new Error(payload.error||'local connector failed');
      status('Computing the study…');
      const headers={'Content-Type':'application/json','X-ZWAP-Session':sessionId};
      if(isLiveDate)headers.Authorization=`Bearer ${token}`;else if(cfg.computeToken)headers.Authorization=`Bearer ${cfg.computeToken}`;
      const {rvol_series:alpacaRvolSeries=[],stream_status:streamStatus={},snapshot_timestamp:snapshotTimestamp,historical_atm:historicalAtm,...computePayload}=payload;
      if(!isLiveDate&&historicalAtm)console.info('[EXZ Historical ATM]',historicalAtm);
      const response=await fetch(computeUrl,{method:'POST',headers,body:JSON.stringify(computePayload)});
      const result=await response.json();
      if(!response.ok){
        if(isLiveDate&&response.status===401){localStorage.removeItem(liveTokenKey);localStorage.removeItem(liveExpiryKey);updateLiveStatus();stopLiveRefresh();stopLiveQuote()}
        throw new Error(result.error||'calculation failed')
      }
      const p=result.series||[],z=p.filter(v=>v.ex_z!=null);
      const returnedLevels=result.levels||result.key_levels||result.keyLevels||result.level_summary;
      const normalizedLevels=returnedLevels?{...returnedLevels}:null;
      // The calculation service is authoritative for regime classification.
      // Do not reclassify its levels in the browser: that creates a second,
      // drift-prone regime definition and can override the production result.
      const displayedRegime=result.regime||'UNKNOWN';
      $('contract').textContent=result.option_symbol||'—';$('regime').textContent=displayedRegime;
      if(displayedRegime&&displayedRegime!=='UNKNOWN'){cachedRegimes[date]=displayedRegime;localStorage.setItem(regimeCacheKey,JSON.stringify(cachedRegimes));renderSessions()}
      // TradingView remains authoritative at each completed timestamp. A
      // missed webhook is filled only by the corresponding completed Alpaca
      // rVol bar; values are never interpolated and valid TradingView bars are
      // never overwritten.
      let tradingViewRvolSeries=[];
      if(isLiveDate&&rvolUrl){
        try{const rvolResponse=await fetch(`${rvolUrl}?date=${encodeURIComponent(date)}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store'}),rvolResult=await rvolResponse.json();if(rvolResponse.ok&&Array.isArray(rvolResult.series))tradingViewRvolSeries=rvolResult.series}catch(_){}
      }
      const mergedRvol=mergeLiveRvolSeries(tradingViewRvolSeries,alpacaRvolSeries);
      const rvolSeries=mergedRvol.series;
      if(mergedRvol.gapFilled.length)console.info('[EXZ rVol] Alpaca gap-filled completed TradingView timestamps',mergedRvol.gapFilled);
      $('rvolSection').hidden=!(isLiveDate&&rvolSeries.length);
      const visualSeries=chartSeries(p);
      // The server can return the identical completed-bar set between polls.
      // Preserve the current canvases in that case rather than clearing and
      // repainting them, which removes the visible refresh flash.
      const signature=JSON.stringify({contract:result.option_symbol||'',series:visualSeries,rvol:isLiveDate?rvolSeries:[]});
      const visualDataChanged=signature!==renderedDataSignature;
      $('latest').textContent=z.length?fmt(z[z.length-1].ex_z):'—';
      $('exzSnapshotMeta').textContent=isLiveDate
        ? `EXZ snapshot: ${etTime(snapshotTimestamp||Date.now())} ET`
        : `Historical session · ${date}`;
      if(visualDataChanged){
        renderedDataSignature=signature;
        renderedSeries=visualSeries;
        renderedRvol=rvolSeries;
        crosshairIndex=null;
        drawPrice(visualSeries);
        drawZ(visualSeries);
        if(isLiveDate)drawRvol(visualSeries,renderedRvol);
      }
      const levelText=normalizedLevels?` · PMH ${normalizedLevels.PMH??normalizedLevels.pmh??'—'} / PML ${normalizedLevels.PML??normalizedLevels.pml??'—'} / YDH ${normalizedLevels.YDH??normalizedLevels.ydh??'—'} / YDL ${normalizedLevels.YDL??normalizedLevels.ydl??'—'}`:'';
      const marketClosed=isLiveDate&&etMinutes(Date.now())>=16*60;
      const streamStale=Boolean(streamStatus.stale?.sip||streamStatus.stale?.opra);
      const liveMode=streamStale?'REST recovery snapshot; stream reconnecting':streamStatus.transition_pending?'REST initialization; stream warming':result.incremental?.active?'incremental stream':'REST fallback';
      status(isLiveDate?`Updated ${result.option_symbol||'session'}${levelText} · ${marketClosed?'regular session closed; refresh stopped.':`${liveMode}; snapshot every ${Math.round(liveRefreshMs/1000)}s.`}`:`Loaded ${result.option_symbol||'session'}${levelText} · Study ready.`);
      if(isLiveDate){scheduleLiveRefresh();scheduleLiveQuote()}
      refreshSessions();
    }catch(e){
      // A failed live refresh previously left the last successful regime in
      // place, making an obsolete classification look current. Never present
      // stale live data as an active session result.
      if(isLiveDate){$('contract').textContent='—';$('regime').textContent='—';$('latest').textContent='—';}
      else clearHistoricalResult();
      status(`Error: ${e.message}`)
    }finally{$('load').disabled=false;loadInFlight=false}
  }
  // Subtract one calendar day from the Eastern date, independent of local time and DST.
  const todayET=etDate();
  $('date').max=liveEnabled||archiveMode ? todayET
    : new Date(Date.parse(todayET)-86400000).toISOString().slice(0,10);
  $('date').addEventListener('change',()=>{$('offset').value=0;if(archiveMode){clearArchive();status('Press Load session.')}else{stopLiveRefresh();stopLiveQuote()}renderSessions()});
  ['price','z','rvol'].forEach(id=>{const canvas=$(id);canvas.addEventListener('pointermove',updateCrosshair);canvas.addEventListener('pointerleave',()=>{crosshairIndex=null;redrawWithCrosshair()})});
  $('regimeFilter').addEventListener('change',renderSessions);
  if($('zScale')){
    const savedScale=localStorage.getItem(zScaleKey);if(savedScale==='session'||savedScale==='morning')$('zScale').value=savedScale;
    $('zScale').addEventListener('change',()=>{localStorage.setItem(zScaleKey,$('zScale').value);$('zScaleNote').textContent=$('zScale').value==='session'?'Full session auto includes all available z-score highs and lows.':'Morning anchored keeps the scale stable after noon; switch to Full session auto to study afternoon extremes.';redrawWithCrosshair()});
  }
  $('sessionPicker').addEventListener('change',()=>{if($('sessionPicker').value){$('date').value=$('sessionPicker').value;$('offset').value=0;load()}});
  $('load').addEventListener('click',load);
  if(liveEnabled){
    $('liveControls').hidden=false;
    document.querySelector('.sub').textContent='SPY call extrinsic-value z-scores';
    $('modeNote').textContent='Choose a past session for history or today for authorized live access.';
    $('activate').addEventListener('click',activate);
    updateLiveStatus();
  }
  document.querySelectorAll('.strike-button').forEach(button=>button.addEventListener('click',()=>{
    const next=button.dataset.offset!==undefined?Number(button.dataset.offset):Number($('offset').value||0)+Number(button.dataset.step||0);
    $('offset').value=Math.max(Number($('offset').min),Math.min(Number($('offset').max),next));
    if($('date').value) load();
  }));
  let resizeFrame=null,lastRenderSize='';
  function redrawAfterResize(){
    if(!renderedSeries)return;
    const sizeSignature=['price','z','rvol'].map(id=>{const c=$(id),m=canvasMetrics(c);return `${id}:${m.w}x${m.h}@${m.dpr}`}).join('|');
    if(sizeSignature===lastRenderSize)return;
    lastRenderSize=sizeSignature;
    redrawWithCrosshair();
  }
  function scheduleResizeRedraw(){if(resizeFrame!==null)cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(()=>{resizeFrame=null;redrawAfterResize()})}
  if('ResizeObserver' in window){const chartResizeObserver=new ResizeObserver(scheduleResizeRedraw);['price','z','rvol'].forEach(id=>chartResizeObserver.observe($(id)))}
  addEventListener('resize',scheduleResizeRedraw);
  if(window.visualViewport)window.visualViewport.addEventListener('resize',scheduleResizeRedraw);
  if(archiveMode){
    for(const id of ['price','z']){
      const canvas=$(id);
      let drag=null;
      canvas.addEventListener('wheel',event=>{
        if(!historyRows.length)return;
        event.preventDefault();
        const old=viewEnd-viewStart;
        const count=Math.min(historyRows.length,Math.max(15,Math.round(old*(event.deltaY>0?1.25:0.8))));
        const fraction=Math.max(0,Math.min(1,event.offsetX/canvas.clientWidth));
        const anchor=viewStart+fraction*old;
        viewStart=Math.max(0,Math.min(historyRows.length-count,Math.round(anchor-fraction*count)));
        viewEnd=viewStart+count;
        showHistoryView();
      },{passive:false});
      canvas.addEventListener('pointerdown',event=>{
        if(!historyRows.length)return;
        drag={x:event.clientX,start:viewStart,count:viewEnd-viewStart,request:generation};
        canvas.setPointerCapture(event.pointerId);
      });
      canvas.addEventListener('pointermove',event=>{
        if(!drag||drag.request!==generation)return;
        const delta=Math.round((event.clientX-drag.x)/canvas.clientWidth*drag.count);
        viewStart=Math.max(0,Math.min(historyRows.length-drag.count,drag.start-delta));
        viewEnd=viewStart+drag.count;
        showHistoryView();
      });
      for(const event of ['pointerup','pointercancel','lostpointercapture']){
        canvas.addEventListener(event,()=>{drag=null});
      }
      canvas.addEventListener('dblclick',()=>{
        if(!historyRows.length)return;
        viewStart=0;
        viewEnd=historyRows.length;
        showHistoryView();
      });
    }
    startArchive();
    return;
  }
  refreshSessions();heartbeat();setInterval(heartbeat,30000);
})();
