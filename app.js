const $=id=>document.getElementById(id),fmt=(v,d=2)=>v===null||v===undefined||v===""?"--":Number.isFinite(Number(v))?Number(v).toLocaleString("zh-CN",{minimumFractionDigits:d,maximumFractionDigits:d}):"--",pct=v=>v===null||v===undefined||v===""?"--":Number.isFinite(Number(v))?(v>0?"+":"")+fmt(v)+"%":"--",cls=v=>v>0?"up":v<0?"down":"flat",safe=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const names={"1.000001":"上证指数","0.399001":"深证成指","0.399006":"创业板指","1.000688":"科创50"};let secid="1.000001",lastOverview=null;
let indexChartPeriod="day",indexChartIndicator="VOL",indexChartPayload=null,indexChartRequest=0,indexChartWindowSize=42,indexChartPanOffset=0,indexChartDrag=null;
const indicatorNames={VOL:"VOL 成交量",MACD:"MACD 指数平滑异同平均线",KDJ:"KDJ 随机指标",RSI:"RSI 相对强弱指标",BIAS:"BIAS 乖离率",CCI:"CCI 顺势指标",WR:"WR 威廉指标"};
function avgWindow(values,n){return values.map((_,i)=>i+1<n?null:values.slice(i-n+1,i+1).reduce((a,b)=>a+b,0)/n)}
function emaSeries(values,n){const out=[],k=2/(n+1);let prev=null;values.forEach(v=>{if(!Number.isFinite(v)){out.push(null);return}prev=prev===null?v:v*k+prev*(1-k);out.push(prev)});return out}
function calculateIndexIndicators(bars){
 const close=bars.map(x=>Number(x.close)),high=bars.map(x=>Number(x.high)),low=bars.map(x=>Number(x.low)),vol=bars.map(x=>Number(x.volume));
 const ma={};[5,10,20,60].forEach(n=>ma[n]=avgWindow(close,n));const volMa={5:avgWindow(vol,5),10:avgWindow(vol,10)};
 const e12=emaSeries(close,12),e26=emaSeries(close,26),dif=close.map((_,i)=>e12[i]!==null&&e26[i]!==null?e12[i]-e26[i]:null),dea=emaSeries(dif,9),macd=dif.map((v,i)=>v!==null&&dea[i]!==null?(v-dea[i])*2:null);
 const k=[],d=[],j=[];let pk=50,pd=50;
 bars.forEach((b,i)=>{if(i<8){k.push(null);d.push(null);j.push(null);return}const hh=Math.max(...high.slice(i-8,i+1)),ll=Math.min(...low.slice(i-8,i+1)),rsv=hh===ll?50:(close[i]-ll)/(hh-ll)*100;pk=(2*pk+rsv)/3;pd=(2*pd+pk)/3;k.push(pk);d.push(pd);j.push(3*pk-2*pd)});
 const rsiFor=n=>close.map((v,i)=>{if(i<n)return null;let gain=0,loss=0;for(let z=i-n+1;z<=i;z++){const diff=close[z]-close[z-1];if(diff>0)gain+=diff;else loss-=diff}if(loss===0)return gain===0?50:100;return 100-100/(1+gain/loss)});
 const rsi={6:rsiFor(6),12:rsiFor(12),24:rsiFor(24)},bias={};
 [6,12,24].forEach(n=>{const m=avgWindow(close,n);bias[n]=close.map((v,i)=>m[i]&&m[i]!==0?(v-m[i])/m[i]*100:null)});
 const cci=bars.map((_,i)=>{if(i<13)return null;const tp=bars.slice(i-13,i+1).map(x=>(Number(x.high)+Number(x.low)+Number(x.close))/3),mean=tp.reduce((a,b)=>a+b,0)/tp.length,md=tp.reduce((a,b)=>a+Math.abs(b-mean),0)/tp.length;return md===0?0:(tp[tp.length-1]-mean)/(.015*md)});
 const wr=bars.map((_,i)=>{if(i<13)return null;const hh=Math.max(...high.slice(i-13,i+1)),ll=Math.min(...low.slice(i-13,i+1));return hh===ll?-50:(hh-close[i])/(hh-ll)*-100});
 return {ma,volMa,dif,dea,macd,k,d,j,rsi,bias,cci,wr};
}
function indexChartDateLabel(value,period=indexChartPeriod){
 const raw=String(value||"").trim(),digits=raw.replace(/\\D/g,"");
 if(period==="month"&&digits.length>=6)return digits.slice(0,4)+"-"+digits.slice(4,6);
 if(raw.length>=10)return raw.slice(5,10);
 if(digits.length>=8)return digits.slice(4,6)+"-"+digits.slice(6,8);
 return raw.slice(0,7);
}
function drawIndexMain(bars,t){
 const W=920,H=252,L=48,R=12,T=12,B=25,plotH=H-T-B,lows=bars.map(x=>Number(x.low)).filter(Number.isFinite),highs=bars.map(x=>Number(x.high)).filter(Number.isFinite),overlays=[5,10,20,60].flatMap(n=>t.ma[n].filter(Number.isFinite));
 let lo=Math.min(...lows,...overlays),hi=Math.max(...highs,...overlays);if(!Number.isFinite(lo)||!Number.isFinite(hi))return '<div class="chart-empty">K线数据不足</div>';const pad=(hi-lo)*.08||1;lo-=pad;hi+=pad;
 const x=i=>L+(i+.5)*(W-L-R)/bars.length,y=v=>T+(hi-v)*plotH/(hi-lo),step=(W-L-R)/bars.length,bw=Math.max(2,Math.min(10,step*.58));let svg='';
 for(let g=0;g<=4;g++){const val=hi-(hi-lo)*g/4,yy=y(val);svg+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" stroke="#26374d" stroke-dasharray="3 5"/><text x="'+(L-7)+'" y="'+(yy+3)+'" fill="#8297b2" font-size="10" text-anchor="end">'+fmt(val,0)+'</text>'}
 bars.forEach((b,i)=>{const xx=x(i),o=Number(b.open),c=Number(b.close),h=Number(b.high),l=Number(b.low),up=c>=o,color=up?"#ff6678":"#27c58b";if([o,c,h,l].every(Number.isFinite)){svg+='<line x1="'+xx+'" y1="'+y(h)+'" x2="'+xx+'" y2="'+y(l)+'" stroke="'+color+'" stroke-width="1.4"/>';const top=y(Math.max(o,c)),height=Math.max(1,Math.abs(y(o)-y(c)));svg+='<rect x="'+(xx-bw/2)+'" y="'+top+'" width="'+bw+'" height="'+height+'" fill="'+color+'" fill-opacity="'+(up?".22":".82")+'" stroke="'+color+'"/>'}});
 const colors={5:"#f2c66d",10:"#e7edf7",20:"#b99aff",60:"#e58ab5"};
 [5,10,20,60].forEach(n=>{const pts=t.ma[n].map((v,i)=>Number.isFinite(v)?x(i)+","+y(v):null).filter(Boolean).join(" ");if(pts)svg+='<polyline points="'+pts+'" fill="none" stroke="'+colors[n]+'" stroke-width="1.5"/>'});
 [0,Math.floor((bars.length-1)/3),Math.floor((bars.length-1)*2/3),bars.length-1].forEach(i=>{if(i>=0&&bars[i])svg+='<text x="'+x(i)+'" y="'+(H-5)+'" fill="#8297b2" font-size="10" text-anchor="middle">'+safe(indexChartDateLabel(bars[i].time))+'</text>'});
 return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="指数K线与四条移动平均线">'+svg+'</svg>';
}
function drawIndexSub(bars,t,kind){
 const W=920,H=104,L=48,R=12,T=8,B=8,vals=[];let series=[];
 if(kind==="VOL"){
  const volume=bars.map(x=>Number.isFinite(Number(x.volume))?Number(x.volume):0),max=Math.max(1,...volume),step=(W-L-R)/bars.length,bw=Math.max(2,Math.min(10,step*.58));let svg='<line x1="'+L+'" y1="'+(H-B)+'" x2="'+(W-R)+'" y2="'+(H-B)+'" stroke="#26374d"/>';
  volume.forEach((v,i)=>{const h=(H-T-B)*v/max,xx=L+(i+.5)*step,up=Number(bars[i].close)>=Number(bars[i].open),color=up?"#ff6678":"#27c58b";svg+='<rect x="'+(xx-bw/2)+'" y="'+(H-B-h)+'" width="'+bw+'" height="'+Math.max(1,h)+'" fill="'+color+'" fill-opacity="'+(up?".22":".82")+'" stroke="'+color+'"/>'});
  [5,10].forEach(n=>{const p=t.volMa[n].map((v,i)=>Number.isFinite(v)?(L+(i+.5)*step)+","+(H-B-v/max*(H-T-B)):null).filter(Boolean).join(" ");if(p)svg+='<polyline points="'+p+'" fill="none" stroke="'+(n===5?"#e7edf7":"#f2c66d")+'" stroke-width="1.4"/>'});
  return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="成交量柱与成交量均线">'+svg+'</svg>';
 }
 if(kind==="MACD"){series=[{v:t.dif,color:"#e7edf7"},{v:t.dea,color:"#f2c66d"}];vals.push(...t.macd.filter(Number.isFinite),...t.dif.filter(Number.isFinite),...t.dea.filter(Number.isFinite))}
 if(kind==="KDJ")series=[{v:t.k,color:"#e7edf7"},{v:t.d,color:"#f2c66d"},{v:t.j,color:"#b99aff"}];
 if(kind==="RSI")series=[{v:t.rsi[6],color:"#e7edf7"},{v:t.rsi[12],color:"#f2c66d"},{v:t.rsi[24],color:"#b99aff"}];
 if(kind==="BIAS")series=[{v:t.bias[6],color:"#e7edf7"},{v:t.bias[12],color:"#f2c66d"},{v:t.bias[24],color:"#b99aff"}];
 if(kind==="CCI")series=[{v:t.cci,color:"#e7edf7"}];if(kind==="WR")series=[{v:t.wr,color:"#e7edf7"}];
 series.forEach(s=>vals.push(...s.v.filter(Number.isFinite)));if(!vals.length)return '<div class="chart-empty">指标样本不足</div>';
 if(kind==="RSI"||kind==="KDJ")vals.push(0,100);if(kind==="WR")vals.push(-100,0);
 let lo=Math.min(...vals),hi=Math.max(...vals);if(lo===hi){lo-=1;hi+=1}if(kind==="MACD"){const m=Math.max(Math.abs(lo),Math.abs(hi),.01);lo=-m;hi=m}const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
 const x=i=>L+(i+.5)*(W-L-R)/bars.length,y=v=>T+(hi-v)*(H-T-B)/(hi-lo);let svg='';
 if(lo<0&&hi>0){const yy=y(0);svg+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" stroke="#42536b" stroke-dasharray="3 4"/>'}
 if(kind==="MACD"){const step=(W-L-R)/bars.length,bw=Math.max(2,Math.min(10,step*.58));t.macd.forEach((v,i)=>{if(!Number.isFinite(v))return;const yy=y(v),zero=y(0),color=v>=0?"#ff6678":"#27c58b";svg+='<rect x="'+(x(i)-bw/2)+'" y="'+Math.min(yy,zero)+'" width="'+bw+'" height="'+Math.max(1,Math.abs(zero-yy))+'" fill="'+color+'" fill-opacity=".75"/>'})}
 series.forEach(s=>{const p=s.v.map((v,i)=>Number.isFinite(v)?x(i)+","+y(v):null).filter(Boolean).join(" ");if(p)svg+='<polyline points="'+p+'" fill="none" stroke="'+s.color+'" stroke-width="1.5"/>'});
 return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+safe(indicatorNames[kind])+'">'+svg+'</svg>';
}
function latestIndicatorText(t,kind){
 const last=a=>a.length&&Number.isFinite(a[a.length-1])?fmt(a[a.length-1],2):"--";
 if(kind==="VOL")return "VOL "+(t.volMa[5].length?fmt(t.volMa[5][t.volMa[5].length-1],0):"--")+" · MA5 "+last(t.volMa[5])+" · MA10 "+last(t.volMa[10]);
 if(kind==="MACD")return "DIF "+last(t.dif)+" · DEA "+last(t.dea)+" · MACD "+last(t.macd);
 if(kind==="KDJ")return "K "+last(t.k)+" · D "+last(t.d)+" · J "+last(t.j);
 if(kind==="RSI")return "RSI6 "+last(t.rsi[6])+" · RSI12 "+last(t.rsi[12])+" · RSI24 "+last(t.rsi[24]);
 if(kind==="BIAS")return "BIAS6 "+last(t.bias[6])+"% · BIAS12 "+last(t.bias[12])+"% · BIAS24 "+last(t.bias[24])+"%";
 if(kind==="CCI")return "CCI14 "+last(t.cci);return "WR14 "+last(t.wr);
}
function chartVisibleWindow(bars){
 const end=Math.max(0,bars.length-1-indexChartPanOffset),start=Math.max(0,end-indexChartWindowSize+1);
 return {start,end,bars:bars.slice(start,end+1)};
}
function sliceIndexIndicators(t,start,end){
 const out={};
 Object.entries(t).forEach(([key,value])=>{
  if(Array.isArray(value))out[key]=value.slice(start,end+1);
  else if(value&&typeof value==="object"){
   out[key]={};Object.entries(value).forEach(([sub,series])=>{out[key][sub]=Array.isArray(series)?series.slice(start,end+1):series});
  }else out[key]=value;
 });
 return out;
}
function chartRangeText(){
 const item=indexChartPayload&&indexChartPayload.indexes&&indexChartPayload.indexes.find(x=>x.bars&&x.bars.length);
 if(!item)return "近两个月 · 拖动图表查看历史";
 const w=chartVisibleWindow(item.bars),first=w.bars[0],last=w.bars[w.bars.length-1];
 const defaults={day:"近2个月",week:"近6个月",month:"近2年"},periodName={day:"日K",week:"周K",month:"月K"};
 return "默认"+defaults[indexChartPeriod]+" · "+periodName[indexChartPeriod]+"显示 "+(first?indexChartDateLabel(first.time):"--")+" 至 "+(last?indexChartDateLabel(last.time):"--")+" · "+w.bars.length+"根";
}
function maxChartPanOffset(){
 const lengths=(indexChartPayload&&indexChartPayload.indexes||[]).map(x=>(x.bars||[]).length).filter(x=>x>0);
 return lengths.length?Math.max(0,Math.min(...lengths)-indexChartWindowSize):0;
}
function updateIndexChartControls(){
 const range=$("indexChartRange");if(range)range.textContent=chartRangeText()+" · 拖动看历史，Ctrl+滚轮缩放";
 const older=$("indexChartEarlier"),later=$("indexChartLater"),latest=$("indexChartLatest");
 if(older)older.disabled=indexChartPanOffset>=maxChartPanOffset();
 if(later)later.disabled=indexChartPanOffset<=0;
 if(latest)latest.disabled=indexChartPanOffset===0;
}
function isShanghaiMarketOpen(){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Shanghai",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()).map(x=>[x.type,x.value]));
 if(p.weekday==="Sat"||p.weekday==="Sun")return false;
 const m=Number(p.hour)*60+Number(p.minute);
 return (m>=570&&m<=690)||(m>=780&&m<=900);
}
function renderIndexCharts(payload){
 if(!payload||!Array.isArray(payload.indexes))return;
 const label={day:"日K",week:"周K",month:"月K"}[payload.period]||"K线";
 updateIndexChartControls();
 $("indexChartStatus").textContent=label+" · "+payload.indexes.filter(x=>x.bars&&x.bars.length).length+"/4 指数K线可用 · "+chartRangeText()+" · "+new Date(payload.timestamp).toLocaleTimeString("zh-CN");
 payload.indexes.forEach((item,i)=>{
  const bars=Array.isArray(item.bars)?item.bars:[],q=item.quote||{},last=bars[bars.length-1]||{};
  $("idxPrice"+i).textContent=fmt(q.price);
  const delta=Number.isFinite(Number(q.changeValue))?(Number(q.changeValue)>0?"+":"")+fmt(q.changeValue,2)+" · ":"";
  $("idxChange"+i).textContent=delta+pct(q.change);$("idxChange"+i).className=cls(Number(q.change));
  $("idxQuoteTime"+i).textContent=q.price===null||q.price===undefined?"报价暂缺":new Date(q.timestamp||payload.timestamp).toLocaleTimeString("zh-CN");
  const amount=Number.isFinite(Number(q.amount))?Number(q.amount):Number.isFinite(Number(last.amount))?Number(last.amount):null;
  const stats=[["开盘",q.open,0],["最高",q.high,0],["最低",q.low,0],["换手率",q.turnoverRate,1],["成交额",amount===null?null:amount/1e8,2],["量比",q.volumeRatio,0]];
  $("idxStats"+i).innerHTML=stats.map((v,j)=>'<div title="'+(j===3||j===5?"指数行情源未提供该字段，不作推算":"")+'"><span>'+v[0]+'</span><b>'+(v[1]===null||v[1]===undefined?"--":j===3?fmt(v[1],2)+"%":j===4?fmt(v[1],2)+"亿":fmt(v[1],2))+'</b></div>').join("");
  if(bars.length<2){$("idxMain"+i).innerHTML='<div class="chart-empty">'+safe(item.error&&item.error.message||"K线数据不足")+'</div>';$("idxSub"+i).innerHTML="";$("idxMa"+i).textContent="均线样本不足";$("idxSubTitle"+i).textContent=indicatorNames[indexChartIndicator];$("idxSubValues"+i).textContent="--";$("idxFoot"+i).textContent="行情源："+safe(item.source||"未知");return}
  const t=calculateIndexIndicators(bars),window=chartVisibleWindow(bars),visibleT=sliceIndexIndicators(t,window.start,window.end);
  $("idxMa"+i).innerHTML=[5,10,20,60].map(n=>'<span class="ma-color ma-'+n+'">MA'+n+' <b>'+fmt(visibleT.ma[n][visibleT.ma[n].length-1])+'</b></span>').join("");
  $("idxMain"+i).innerHTML=drawIndexMain(window.bars,visibleT);$("idxSubTitle"+i).textContent=indicatorNames[indexChartIndicator];
  $("idxSubValues"+i).textContent=latestIndicatorText(visibleT,indexChartIndicator);$("idxSub"+i).innerHTML=drawIndexSub(window.bars,visibleT,indexChartIndicator);
  $("idxFoot"+i).textContent="数据源："+safe(item.source||"腾讯财经K线")+" · 历史缓存 "+bars.length+" 根 / 当前显示 "+window.bars.length+" 根 · "+safe(indexChartDateLabel(window.bars[0]?.time))+(window.bars.length>1?" 至 "+safe(indexChartDateLabel(window.bars[window.bars.length-1]?.time)):"")+"；盘中报价约15秒更新。";
 });
}
function updateIndexChartQuotes(indexes,quoteTimestamp){
 if(!indexChartPayload||!Array.isArray(indexes))return;
 const validQuoteNumber=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v));
 const byCode=new Map(indexes.map(x=>[String(x.code||""),x]));
 indexChartPayload.indexes.forEach(item=>{
  const o=byCode.get(item.code);if(!o)return;
  item.quote={...(item.quote||{}),price:o.price,change:o.change,changeValue:o.changeValue,open:o.open,high:o.high,low:o.low,amount:o.amount??item.quote?.amount,volume:o.volume??item.quote?.volume,turnoverRate:o.turnoverRate??item.quote?.turnoverRate,volumeRatio:o.volumeRatio??item.quote?.volumeRatio,timestamp:quoteTimestamp||(lastOverview&&lastOverview.timestamp)||new Date().toISOString()};
  const bars=item.bars||(item.bars=[]),last=bars[bars.length-1],d=String(last&&last.time||"").replace(/\D/g,"").slice(0,8),date=shanghaiTradeDateClient();
  const samePeriod=last&&d&&periodKeyClient(d,indexChartPeriod)===periodKeyClient(date,indexChartPeriod);
  if(samePeriod&&validQuoteNumber(o.price)){
   last.close=Number(o.price);if(validQuoteNumber(o.open))last.open=Number(o.open);
   if(validQuoteNumber(o.high))last.high=Math.max(Number(last.high)||Number(o.high),Number(o.high),Number(o.price));
   if(validQuoteNumber(o.low))last.low=Math.min(Number(last.low)||Number(o.low),Number(o.low),Number(o.price));
   if(validQuoteNumber(o.amount))last.amount=Number(o.amount);if(validQuoteNumber(o.volume))last.volume=Number(o.volume);last.intraday=true;
  }else if(indexChartPeriod==="day"&&isShanghaiMarketOpen()&&validQuoteNumber(o.price)&&[o.open,o.high,o.low].every(validQuoteNumber)){
   bars.push({time:date,open:Number(o.open),close:Number(o.price),high:Number(o.high),low:Number(o.low),amount:Number.isFinite(Number(o.amount))?Number(o.amount):null,volume:Number.isFinite(Number(o.volume))?Number(o.volume):null,intraday:true});
  }
 });
 renderIndexCharts(indexChartPayload);
}
function shanghaiTradeDateClient(){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+p.month+p.day}
function periodKeyClient(v,p){const d=String(v||"").replace(/\D/g,"").slice(0,8);if(p==="month")return d.slice(0,6);if(p==="week"&&d.length===8){const date=new Date(Date.UTC(+d.slice(0,4),+d.slice(4,6)-1,+d.slice(6,8)));date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10)}return d}
async function loadIndexCharts(period){
 const nextPeriod=period||indexChartPeriod;if(nextPeriod!==indexChartPeriod){indexChartWindowSize=nextPeriod==="day"?42:nextPeriod==="week"?26:24;indexChartPanOffset=0}
 indexChartPeriod=nextPeriod;const req=++indexChartRequest;
 document.querySelectorAll("[data-index-period]").forEach(b=>{const active=b.dataset.indexPeriod===indexChartPeriod;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active))});
 $("indexChartStatus").textContent=({day:"日K",week:"周K",month:"月K"}[indexChartPeriod]||"K线")+" · 正在加载四大指数";
 try{const d=await api("/api/market?type=indexCharts&period="+encodeURIComponent(indexChartPeriod));if(req!==indexChartRequest)return;indexChartPayload=d;indexChartPanOffset=Math.min(indexChartPanOffset,maxChartPanOffset());if(lastOverview&&Array.isArray(lastOverview.indexes))updateIndexChartQuotes(lastOverview.indexes,lastOverview.timestamp);else renderIndexCharts(d)}
 catch(e){if(req!==indexChartRequest)return;$("indexChartStatus").textContent="K线数据暂不可用";[0,1,2,3].forEach(i=>{$("idxMain"+i).innerHTML='<div class="chart-empty">'+safe(e.message)+'</div>';$("idxFoot"+i).textContent="等待下一轮重试"})}
}

async function api(url){const r=await fetch(url,{cache:"no-store"}),d=await r.json().catch(()=>({}));if(!r.ok&&r.status!==206&&!(r.status===503&&d.status==="offline")){const e=d.error;throw Error(typeof e==="string"?e:e&&e.message?e.message+(e.code?" ("+e.code+")":""):"行情请求失败，HTTP "+r.status)}return d}
function renderIndexes(a){$("indexes").innerHTML=a.map(x=>'<article><div class="idx-name">'+safe(x.name)+'</div><div class="price">'+fmt(x.price)+'</div><b class="'+cls(x.change)+'">'+pct(x.change)+'</b><div class="ma"><span>MA5<b>'+fmt(x.ma5)+'</b></span><span>MA10<b>'+fmt(x.ma10)+'</b></span><span>MA20<b>'+fmt(x.ma20)+'</b></span></div></article>').join("")}
function rows(id,a){
  const el=$(id),list=Array.isArray(a)?a.slice(0,5):[];
  if(!list.length){el.textContent="暂无数据";return}
  el.innerHTML=list.map(x=>'<div class="stock-row"><span>'+safe(x.f14)+'<small>'+safe(x.f12)+'</small></span><span>'+fmt(x.f2)+'</span><span class="'+cls(Number(x.f3))+'">'+pct(Number(x.f3))+'</span></div>').join("")+'<small class="list-cap-note">仅展示前 '+list.length+' 只；市场统计仍按完整股票池计算。</small>';
}
function limitRows(id,a){
  const el=$(id),list=Array.isArray(a)?a.slice(0,5):[];
  if(!list.length){el.innerHTML='<p class="empty-note">当前没有符合条件的有效报价股票，或数据暂缺。</p>';return}
  el.innerHTML=list.map(x=>'<div class="limit-row"><span><b>'+safe(x.name)+'</b><small>'+safe(x.code)+(x.isST?' · ST':'')+'</small></span><span>'+safe(x.board)+'<small>'+fmt(x.limitPct,0)+'%幅度</small></span><span class="'+cls(Number(x.change))+'">'+pct(Number(x.change))+'</span></div>').join("")+'<small class="list-cap-note">仅展示前 '+list.length+' 只；涨跌停总数按完整行情统计。</small>';
}
function boardRows(id,a){
  const el=$(id);
  if(!Array.isArray(a)||!a.length){el.textContent="板块统计暂缺";return}
  el.innerHTML=a.map(x=>'<div class="board-row"><b>'+safe(x.board)+'</b><span>股票 '+Number(x.quoteValidCount||0).toLocaleString()+'/'+Number(x.listedTotal||0).toLocaleString()+'</span><span class="up">涨停 '+Number(x.limitUp||0)+'</span><span class="down">跌停 '+Number(x.limitDown||0)+'</span></div>').join("");
}
function eventTime(v){return v?String(v):"--"}
function eventStockRows(id,a,kind){
  const el=$(id);
  if(!Array.isArray(a)||!a.length){el.innerHTML='<p class="empty-note">当前股池暂无记录，或接口暂未返回数据。</p>';return}
  const list=a.slice(0,5);
  el.innerHTML=list.map(x=>{
    const sub=kind==="broken"?"开板 "+(x.breakCount===null?"有记录":Number(x.breakCount)+"次"):"连板 "+(x.streak===null?"--":Number(x.streak)+"板");
    const time="首封 "+eventTime(x.firstSealTime);
    return '<div class="event-stock-row"><span><b>'+safe(x.name)+'</b><small>'+safe(x.code)+' · '+safe(x.board)+(x.isST?' · ST':'')+'</small></span><span><b class="'+cls(Number(x.change))+'">'+pct(x.change)+'</b><small>'+sub+'</small></span><span><small>'+time+'</small><small>封单 '+(x.sealAmount===null?'--':fmt(x.sealAmount/10000,0)+'万')+'</small></span></div>';
  }).join("")+'<small class="list-cap-note">仅展示前 '+list.length+' 只；统计指标仍按完整股池计算。</small>';
}
function renderLimitEvents(e){
  const ids=["eventLimitUp","eventFirst","eventMulti","eventMax","eventBroken","eventBreakRate","eventBreakTimes","eventSource","ladderRows","brokenList","eventLimitUpList","eventNote"];
  if(!e){
    ["eventLimitUp","eventFirst","eventMulti","eventMax","eventBroken","eventBreakRate","eventBreakTimes"].forEach(id=>$(id).textContent="--");
    $("eventSource").textContent="事件池接口未返回";
    $("ladderRows").innerHTML=$("brokenList").innerHTML=$("eventLimitUpList").innerHTML='<p class="empty-note">等待事件数据</p>';
    $("eventNote").textContent="东方财富涨停池 / 炸板池数据暂不可用；不生成连板和炸板信号。";
    return;
  }
  $("eventLimitUp").textContent=e.limitUpCount===null||e.limitUpCount===undefined?"--":Number(e.limitUpCount).toLocaleString()+" 只";
  $("eventFirst").textContent=e.firstBoardCount===null||e.firstBoardCount===undefined?"--":Number(e.firstBoardCount).toLocaleString()+" 只";
  $("eventMulti").textContent=e.multiBoardCount===null||e.multiBoardCount===undefined?"--":Number(e.multiBoardCount).toLocaleString()+" 只";
  $("eventMax").textContent=e.maxStreak===null||e.maxStreak===undefined?"--":Number(e.maxStreak)+" 板";
  $("eventBroken").textContent=e.brokenCount===null||e.brokenCount===undefined?"--":Number(e.brokenCount).toLocaleString()+" 只";
  $("eventBreakRate").textContent=e.breakRate===null||e.breakRate===undefined?"--":fmt(e.breakRate,1)+"%";
  $("eventBreakTimes").textContent=e.breakTimes===null||e.breakTimes===undefined?"--":Number(e.breakTimes).toLocaleString()+" 次";
  const upDiag=e.diagnostics&&e.diagnostics.limitUp,brokenDiag=e.diagnostics&&e.diagnostics.broken;
  const failed=[];
  if(upDiag&&!upDiag.ok)failed.push("涨停池不可用"+(upDiag.error&&upDiag.error.message?"："+upDiag.error.message:""));
  if(brokenDiag&&!brokenDiag.ok)failed.push("炸板池不可用"+(brokenDiag.error&&brokenDiag.error.message?"："+brokenDiag.error.message:""));
  $("eventSource").textContent=(e.ok?"● 全部可用 · ":"● 部分可用 · ")+(e.date||"交易日未知")+" · "+(e.source||"东方财富");
  $("eventSource").style.color=e.ok?"#27c58b":"#e9b45c";
  if(!e.streakAvailable)$("ladderRows").innerHTML='<p class="empty-note">'+(upDiag&&!upDiag.ok?"涨停池接口未返回，连板梯队暂不可核验。":"涨停池未返回可核验的连板天数字段，暂不生成梯队。")+'</p>';
  else if(!Array.isArray(e.ladder)||!e.ladder.length)$("ladderRows").innerHTML='<p class="empty-note">当前交易日暂无涨停梯队记录。</p>';
  else $("ladderRows").innerHTML=e.ladder.slice().sort((a,b)=>b.streak-a.streak).map(x=>'<div class="ladder-row"><b>'+Number(x.streak)+'板</b><span>'+Number(x.count).toLocaleString()+' 只</span><i style="width:'+Math.max(4,Math.min(100,100*x.count/Math.max(1,...e.ladder.map(z=>z.count))))+'%"></i></div>').join("");
  eventStockRows("brokenList",e.brokenStocks||[],"broken");
  eventStockRows("eventLimitUpList",(e.limitUpStocks||[]).filter(x=>x.streak!==null&&x.streak>=2),"ladder");
  $("eventNote").textContent=(failed.length?failed.join("；")+"。":"")+(e.note||"东方财富事件池数据仅作盘中监控，接口可能延迟、限流；非交易日可能无当日股池。炸板率按炸板股票数/去重后的触板股票数计算，开板次数仅在源端返回zbc字段时汇总。")+(failed.length?" 涨停家数及炸板率不以缺失数据代替0；炸板率待两类股池均恢复后再计算。":"");
}

function renderPreviousLimitUp(d){
  const metricIds=["prevLimitCount","prevAvgReturn","prevMedianReturn","prevPositiveRate","prevOpenPremium","prevCoverage"];
  if(!d){
    metricIds.forEach(id=>$(id).textContent="--");
    $("previousFeedbackSource").textContent="历史数据暂不可用";
    $("promotionRows").innerHTML=$("previousStockRows").innerHTML='<p class="empty-note">历史样本暂不可用；不生成溢价率或晋级率。</p>';
    return;
  }
  $("prevLimitCount").textContent=d.previousCount===null||d.previousCount===undefined?"--":Number(d.previousCount).toLocaleString()+" 只";
  $("previousFeedbackSource").textContent=(d.date?String(d.date).slice(0,4)+"-"+String(d.date).slice(4,6)+"-"+String(d.date).slice(6,8)+" 样本 · ":"")+({available:"● 今日数据已核验",waiting_today:"● 等待今日交易数据",unavailable:"● 历史样本不可用"}[d.status]||"数据待核验");
  $("previousFeedbackSource").style.color=d.status==="available"?"#27c58b":"#e9b45c";
  if(d.status!=="available"){
    ["prevAvgReturn","prevMedianReturn","prevPositiveRate","prevOpenPremium","prevCoverage"].forEach(id=>$(id).textContent="--");
    $("promotionRows").innerHTML='<p class="empty-note">'+safe(d.note||"等待完整行情样本。")+'</p>';
    $("previousStockRows").innerHTML='<p class="empty-note">'+safe(d.note||"等待有效行情匹配。")+'</p>';
    return;
  }
  $("prevAvgReturn").textContent=pct(d.averageReturn);
  $("prevAvgReturn").className=cls(Number(d.averageReturn));
  $("prevMedianReturn").textContent=pct(d.medianReturn);
  $("prevMedianReturn").className=cls(Number(d.medianReturn));
  $("prevPositiveRate").textContent=d.positiveRate===null?"--":fmt(d.positiveRate,1)+"%";
  $("prevOpenPremium").textContent=pct(d.averageOpenPremium);
  $("prevOpenPremium").className=cls(Number(d.averageOpenPremium));
  $("prevCoverage").textContent=d.coveragePercent===null?"--":fmt(d.coveragePercent,1)+"% ("+Number(d.matchedCount||0)+"/"+Number(d.previousCount||0)+")";
  const tiers=Array.isArray(d.promotion)?d.promotion:[];
  $("promotionRows").innerHTML=tiers.length?tiers.map(x=>'<div class="promotion-row"><span><b>'+Number(x.fromBoard)+'板 → '+Number(x.toBoard)+'板</b><small>昨日符合 '+Number(x.eligible)+' 只 · 可核验 '+Number(x.known)+' 只</small></span><strong class="'+(x.rate===null?"flat":cls(x.rate-50))+'">'+(x.rate===null?"--":fmt(x.rate,1)+"%")+'</strong><small>晋级 '+Number(x.promoted)+' 只 · 覆盖 '+fmt(x.coveragePercent,1)+'%</small></div>').join(""):'<p class="empty-note">昨日对应连板层级没有足够样本，暂不计算晋级率。</p>';
  const leaders=(d.leaders||[]).slice(0,3),leaderCodes=new Set(leaders.map(x=>x.code));
  const laggards=(d.laggards||[]).filter(x=>!leaderCodes.has(x.code)).slice(0,2);
  const stocks=leaders.concat(laggards).slice(0,5);
  $("previousStockRows").innerHTML=stocks.length?stocks.map(x=>'<div class="event-stock-row"><span><b>'+safe(x.name)+'</b><small>'+safe(x.code)+' · '+safe(x.board)+(x.isST?' · ST':'')+'</small></span><span><b class="'+cls(Number(x.change))+'">'+pct(x.change)+'</b><small>昨日 '+(x.streak===null?"连板未知":Number(x.streak)+"板")+'</small></span><span><small>开盘溢价 '+pct(x.openPremium)+'</small></span></div>').join("")+'<small class="list-cap-note">最多展示 5 只代表样本；整体反馈统计按可核验样本计算。</small>':'<p class="empty-note">没有匹配到有效报价。</p>';
}

function breadth(m){const ok=Number(m.total)>0;$("up").textContent=ok?Number(m.advances||0).toLocaleString():"--";$("down").textContent=ok?Number(m.declines||0).toLocaleString():"--";$("flat").textContent=ok?Number(m.unchanged||0).toLocaleString():"--";const t=Math.max(1,(m.advances||0)+(m.declines||0)+(m.unchanged||0));$("upbar").style.width=ok?100*m.advances/t+"%":"0%";$("flatbar").style.width=ok?100*m.unchanged/t+"%":"0%";$("downbar").style.width=ok?100*m.declines/t+"%":"0%";$("limits").textContent=ok?Number(m.limitUp||0).toLocaleString()+" / "+Number(m.limitDown||0).toLocaleString():"-- / --";$("stStats").textContent=ok?("ST "+m.stTotal+"只：涨 "+m.stAdvances+" / 跌 "+m.stDeclines+" / 平 "+m.stUnchanged):"--";$("count").textContent=ok?Number(m.quoteValidCount||m.total).toLocaleString()+" / "+Number(m.listedTotal||m.total).toLocaleString():"--";$("coverage").textContent=ok?fmt(m.listCoveragePercent??m.coveragePercent,1)+"%":"--";$("quoteCoverage").textContent=ok?fmt(m.quoteCoveragePercent,1)+"%":"--";$("amount").textContent=ok?fmt(m.amountYi,0)+" 亿元":"--";$("stListed").textContent=ok?Number(m.stListedTotal||0).toLocaleString()+" 只":"--";$("noLimit").textContent=ok?Number(m.noLimitCount||0).toLocaleString()+" 只":"--";$("limitEstimateNote").textContent=m.limitEstimateNote||"涨跌停为估算值，需结合交易规则核验";boardRows("boardStats",m.boardStats);limitRows("limitUpList",m.limitUpStocks);limitRows("limitDownList",m.limitDownStocks)}
function strategy(d){const a=d.indexes||[],valid=a.filter(x=>x.price!==null&&x.ma5!==null),below=valid.filter(x=>x.price<x.ma5).length,all=a.filter(x=>x.price!==null&&x.ma5!==null&&x.ma10!==null&&x.ma20!==null&&x.price<x.ma5&&x.price<x.ma10&&x.price<x.ma20).length;$("maState").textContent=below+" / "+valid.length+" 个有效指数低于MA5";$("maDetail").textContent=all+" 个指数同时低于MA5、MA10、MA20；盘中状态，收盘后再确认。";const m=d.market||{},up=Number(m.advances||0),down=Number(m.declines||0),ratio=up/Math.max(1,up+down);if(ratio<.35||all>=3){$("risk").textContent="偏弱 · 防守观察";$("riskDetail").textContent="市场广度或指数均线偏弱，优先观察止跌与量价修复。"}else if(ratio>.62&&below<=1){$("risk").textContent="广度改善";$("riskDetail").textContent="上涨家数占优且多数指数守住MA5，仍需观察量能与反包质量。"}else{$("risk").textContent="中性观察";$("riskDetail").textContent="结合指数方向、市场广度与盘中持续性判断。"}} 
function strategyAuditVolume(d,clock){
  const m=d.market||{},coverage=Number(m.quoteCoveragePercent),amount=Number(m.amountYi);
  const complete=d.status==="online"&&d.universe&&d.universe.complete===true&&Number.isFinite(coverage)&&coverage>=98&&Number.isFinite(amount);
  if(!complete)return {intraday:null,daily:null,reason:"当前全市场样本未达到完整性门槛"};
  const items=readIntradaySnapshots();
  const prev=previousSameTimeSnapshot(items,clock);
  let intraday=null;
  if(prev&&Number(prev.amountYi)>0&&Math.abs(Number(prev.quoteCoveragePercent)-coverage)<=1.5){
    intraday={rate:(amount-Number(prev.amountYi))/Number(prev.amountYi)*100,previousDate:prev.date,previousTime:prev.time};
  }
  let daily=null;
  if(clock.minute>=900){
    const today=items.filter(x=>x.date===clock.date&&Number(x.minuteOfDay)>=895&&Number(x.minuteOfDay)<=900&&Number(x.quoteCoveragePercent)>=98).sort((a,b)=>b.ts-a.ts)[0];
    if(today){
      const dates=[...new Set(items.filter(x=>x.date<clock.date).map(x=>x.date))].sort().reverse();
      for(const date of dates){
        const prior=items.filter(x=>x.date===date&&Number(x.minuteOfDay)>=895&&Number(x.minuteOfDay)<=900&&Number(x.quoteCoveragePercent)>=98).sort((a,b)=>b.ts-a.ts)[0];
        if(prior&&Number(prior.amountYi)>0&&Math.abs(Number(prior.quoteCoveragePercent)-Number(today.quoteCoveragePercent))<=1.5){
          daily={rate:(Number(today.amountYi)-Number(prior.amountYi))/Number(prior.amountYi)*100,previousDate:date};
          break;
        }
      }
    }
  }
  return {intraday,daily,reason:intraday||daily?"":"尚无覆盖率相近的前序同期快照"};
}
function renderStrategyAudit(d){
  const clock=shanghaiClock(Date.parse(d.timestamp)||Date.now()),a=d.indexes||[],today=clock.date.replace(/-/g,"");
  const ready=a.length===4&&a.every(x=>[x.price,x.ma5,x.ma10,x.ma20].every(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v))));
  const under=ready?a.filter(x=>Number(x.price)<Number(x.ma5)&&Number(x.price)<Number(x.ma10)&&Number(x.price)<Number(x.ma20)): [];
  const confirmed=clock.minute>=900;
  $("auditTimestamp").textContent="核对时间 "+clock.date+" "+clock.time+" · "+(confirmed?"收盘后观察":"盘中暂态");
  $("auditDefense").textContent=ready?under.length+"/4 指数低于三条均线":"数据不足";
  $("auditDefenseDetail").textContent=ready?(under.length===4?"四指数均低于MA5、MA10、MA20；"+(confirmed?"已到收盘时段，仍需核对区间上沿。":"盘中暂态，须收盘确认；前期震荡区间上沿尚未接入。"):"当前 "+under.length+"/4 指数同时低于MA5、MA10、MA20；"+(confirmed?"需结合收盘价及区间上沿。":"盘中暂态，不视为防守条件完整触发。")):"四指数日K均线数据不齐，暂不判断。";
  const vol=strategyAuditVolume(d,clock);
  if(vol.daily){
    $("auditVolume").textContent=(vol.daily.rate>0?"+":"")+fmt(vol.daily.rate,1)+"% 日终";
    $("auditVolumeDetail").textContent="对比前序有记录日 "+vol.daily.previousDate+"；"+(vol.daily.rate>=10?"达到10%量能观察门槛（仅量能一项）。":"未达到+10%日线量能观察门槛。")+"非作者规则的完整信号。";
  }else if(vol.intraday){
    $("auditVolume").textContent=(vol.intraday.rate>0?"+":"")+fmt(vol.intraday.rate,1)+"% 盘中";
    $("auditVolumeDetail").textContent="同刻基准 "+vol.intraday.previousDate+" "+vol.intraday.previousTime+"；这是AI盘中代理，不等同作者日线成交额条件。";
  }else{
    $("auditVolume").textContent="等待基准";
    $("auditVolumeDetail").textContent=vol.reason+"；不以全天成交额预测代替。";
  }
  const candleRows=[];
  let engulfNames=[],pullbackNames=[],volumeEngulfNames=[],shrinkReboundNames=[];
  a.forEach(x=>{
    const bars=Array.isArray(x.dailyBars)?x.dailyBars:[];
    const prev=bars.length>=2?bars[bars.length-2]:null,cur=bars.length>=2?bars[bars.length-1]:null;
    const curDate=cur?String(cur.time||"").replace(/\D/g,"").slice(0,8):"";
    if(!prev||!cur||curDate!==today){
      candleRows.push('<div class="audit-candle-row"><span><b>'+safe(x.name)+'</b><small>实时OHLC不可用，且日K未更新到今日</small></span><span>反包：数据不足</span><span>下探反弹：数据不足</span></div>');
      return;
    }
    const rawVals=[prev.open,prev.close,cur.open,cur.close,cur.high,cur.low];
    if(!rawVals.every(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v)))){
      candleRows.push('<div class="audit-candle-row"><span><b>'+safe(x.name)+'</b><small>'+safe(cur.time)+'</small></span><span>反包：OHLC不完整</span><span>下探反弹：OHLC不完整</span></div>');
      return;
    }
    const prevBear=Number(prev.close)<Number(prev.open),curBull=Number(cur.close)>Number(cur.open);
    const engulf=prevBear&&curBull&&Number(cur.open)<=Number(prev.close)&&Number(cur.close)>=Number(prev.open);
    const lowerRebound=Number(cur.open)<Number(prev.close)&&Number(cur.low)<Number(cur.open)&&Number(cur.close)>Number(cur.open);
    const range=Number(cur.high)-Number(cur.low),lowerWick=Math.max(0,Math.min(Number(cur.open),Number(cur.close))-Number(cur.low));
    const lowerShare=range>0?lowerWick/range*100:null;
    const amountRatio=confirmed&&Number.isFinite(Number(cur.amount))&&Number(cur.amount)>0&&Number.isFinite(Number(prev.amount))&&Number(prev.amount)>0
      ?Number(cur.amount)/Number(prev.amount):null;
    const recentDecline=bars.length>=5&&Number.isFinite(Number(bars[bars.length-5].close))&&Number(prev.close)<Number(bars[bars.length-5].close);
    const volumeEngulf=engulf&&amountRatio!==null&&amountRatio>=1.10;
    const shrinkRebound=recentDecline&&curBull&&amountRatio!==null&&amountRatio<1;
    if(engulf)engulfNames.push(x.name);
    if(lowerRebound)pullbackNames.push(x.name);
    if(volumeEngulf)volumeEngulfNames.push(x.name);
    if(shrinkRebound)shrinkReboundNames.push(x.name);
    const volumeText=amountRatio===null?(confirmed?"成交额数据不足":"收盘后核验成交额"):("成交额 "+pct((amountRatio-1)*100)+" · "+(amountRatio>=1.10?"放量≥10%":amountRatio<1?"较前日缩量":"量能接近前日"));
    const engulfText=(engulf?"实体反包候选":prevBear&&curBull?"阳线修复，未覆盖前阴实体":"未形成严格实体反包")+" · "+volumeText;
    const pullText=(lowerRebound?"低开下探后收复开盘"+(lowerShare===null?"":" · 下影/振幅 "+fmt(lowerShare,0)+"%"):"未同时出现低开、下探与收复")+(shrinkRebound?" · 缩量反弹候选":recentDecline&&curBull&&amountRatio!==null&&amountRatio>=1?" · 反弹未缩量":"");
    candleRows.push('<div class="audit-candle-row"><span><b>'+safe(x.name)+'</b><small>'+safe(cur.time)+' · '+safe(cur.source||"指数日K")+(cur.intraday?(confirmed?" · 收盘后观察":" · 盘中候选"):" · 历史K线")+'</small></span><span>'+safe(engulfText)+'</span><span>'+safe(pullText)+'</span></div>');
  });
  $("auditCandleRows").innerHTML=candleRows.length?candleRows.join(""):'<p class="empty-note">四大指数日K数据暂不可用。</p>';
  $("auditEngulf").textContent=engulfNames.length?engulfNames.length+" 个实体反包候选 · 放量确认 "+volumeEngulfNames.length+" 个":"未见严格反包";
  $("auditEngulfDetail").textContent=engulfNames.length?engulfNames.join("、")+"；"+(confirmed?"仅当指数日K成交额可用且较前一日放大≥10%时记为放量确认。":"当前日K未收盘，成交额不可与上一完整交易日直接比较。")+"这是指数成交额代理，不等于作者原始全市场量能条件。":"按AI严格实体覆盖定义，当前没有候选；不代表作者所指形态必然不存在。";
  $("auditPullback").textContent=pullbackNames.length?pullbackNames.length+" 个指数有下探收复":"未见完整形态";
  $("auditPullbackDetail").textContent=pullbackNames.length?pullbackNames.join("、")+"；下影比例仅展示，不设博主未明确的硬阈值。此前周五调整幅度条件尚不能核验。":"需要同一指数同时满足低开、下探及收复开盘；作者要求的前序调整幅度仍未核验。";
  $("auditShrinkRebound").textContent=shrinkReboundNames.length?shrinkReboundNames.length+" 个缩量反弹候选":"未见可确认候选";
  $("auditShrinkReboundDetail").textContent=shrinkReboundNames.length?shrinkReboundNames.join("、")+"；AI代理定义为此前3个交易日净回落、当日收阳且当日成交额低于前一日。":"需有至少5根连续日K、此前3日净回落、当日收阳及完整日成交额；盘中不判定。";
  const m=d.market||{},up=Number(m.advances),down=Number(m.declines),valid=a.filter(x=>Number.isFinite(Number(x.change))),avg=valid.length===4?valid.reduce((s,x)=>s+Number(x.change),0)/4:null,net=Number.isFinite(up)&&Number.isFinite(down)?up-down:null;
  let decision="条件未形成完整组合，继续观察",detail="当前不输出模拟加仓或减仓结论；需等待收盘K线、完整成交额基准及区间条件。";
  if(ready&&under.length===4){
    decision="均线防守观察偏强（非卖出信号）";
    detail="四指数盘中均低于MA5/10/20，但作者条件还涉及前期震荡区间；该位置数据未接入，不能认定完整防守规则触发，更不能据此自动减仓。";
  }else if(net!==null&&avg!==null&&net<0&&avg<0){
    decision="市场广度与指数同步偏弱";
    detail="上涨家数少于下跌家数且四指数平均涨幅为负；AI独立判断为风险观察，不等同作者减仓指令。";
  }else if((vol.daily&&vol.daily.rate>=10&&engulfNames.length)||(vol.intraday&&vol.intraday.rate>=10&&engulfNames.length)){
    decision="出现量价候选，等待收盘复核";
    detail="全市场同期成交额代理与至少一个指数实体反包观察同时出现；尚缺作者指定历史K线强度、区间位置及日终确认，不生成加仓信号。";
  }
  $("auditDecision").textContent=decision;
  $("auditDecisionDetail").textContent=detail;
}

function renderSentimentScore(d){
  const m=d.market||{},a=d.indexes||[],events=d.limitEvents||null;
  const weights={breadth:35,trend:25,limits:20,breaks:20};
  const parts=[];
  const coverage=Number(m.quoteCoveragePercent);
  const advances=Number(m.advances),declines=Number(m.declines);
  if(Number.isFinite(coverage)&&coverage>=95&&Number.isFinite(advances)&&Number.isFinite(declines)&&advances+declines>0){
    const score=advances/(advances+declines)*100;
    parts.push({name:"市场广度",score,weight:weights.breadth,detail:"上涨占比 "+fmt(score,1)+"%（有效报价覆盖 "+fmt(coverage,1)+"%）"});
  }
  const maKeys=["ma5","ma10","ma20"];
  const trendReady=a.length===4&&a.every(x=>[x.price,...maKeys.map(k=>x[k])].every(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v))));
  if(trendReady){
    const above=a.reduce((sum,x)=>sum+maKeys.filter(k=>Number(x.price)>=Number(x[k])).length,0);
    const score=above/12*100;
    parts.push({name:"指数均线",score,weight:weights.trend,detail:above+"/12 项指数-均线比较在上方"});
  }
  const limitUp=Number(m.limitUp),limitDown=Number(m.limitDown);
  if(Number.isFinite(coverage)&&coverage>=95&&Number.isFinite(limitUp)&&Number.isFinite(limitDown)&&limitUp+limitDown>0){
    const score=limitUp/(limitUp+limitDown)*100;
    parts.push({name:"涨跌停平衡",score,weight:weights.limits,detail:"涨停 "+limitUp+" 只 / 跌停 "+limitDown+" 只（当前报价估算）"});
  }
  if(events&&events.ok===true&&events.breakRate!==null&&events.breakRate!==undefined&&Number.isFinite(Number(events.breakRate))){
    const rate=Math.max(0,Math.min(100,Number(events.breakRate)));
    parts.push({name:"封板稳定度",score:100-rate,weight:weights.breaks,detail:"炸板率 "+fmt(rate,1)+"% · 最高连板 "+(events.maxStreak===null||events.maxStreak===undefined?"未知":events.maxStreak+"板")});
  }
  const availableWeight=parts.reduce((sum,p)=>sum+p.weight,0);
  const score=availableWeight?parts.reduce((sum,p)=>sum+p.score*p.weight,0)/availableWeight:null;
  let grade="数据覆盖不足 · 暂不评级";
  if(score!==null&&availableWeight>=80)grade=score>=70?"情绪偏强":score>=55?"情绪改善":score>=45?"中性震荡":score>=30?"情绪偏弱":"情绪较弱";
  $("sentimentScore").textContent=score===null?"--":fmt(score,1);
  $("sentimentGrade").textContent=grade;
  $("sentimentCoverage").textContent="评分项覆盖权重 "+availableWeight+"% · "+parts.length+"/4 项可用";
  $("sentimentMeter").style.width=score===null?"0%":Math.max(0,Math.min(100,score))+"%";
  $("sentimentBreakdown").innerHTML=parts.length?parts.map(p=>'<div class="sentiment-part"><span><b>'+safe(p.name)+'</b><small>'+safe(p.detail)+'</small></span><strong>'+fmt(p.score,0)+'/100</strong><i><em style="width:'+Math.max(0,Math.min(100,p.score))+'%"></em></i></div>').join(""):'<p class="empty-note">有效行情覆盖不足，暂不计算市场情绪参考分。</p>';
  $("sentimentMethod").textContent="AI量化假设：市场广度35%、指数均线25%、涨跌停平衡20%、封板稳定度20%；仅对可用项重新归一化。覆盖权重低于80%时不评级。评分不是曲线超哥原始规则，也不是买卖信号。";
}

function marketStructure(d){const m=d.market||{},a=d.indexes||[],up=Number(m.advances||0),down=Number(m.declines||0),flat=Number(m.unchanged||0),known=up+down+flat,directional=up+down,net=up-down,share=directional?up/directional*100:null;const valid=a.filter(x=>x.price!==null&&x.change!==null).slice().sort((x,y)=>Number(y.change)-Number(x.change));const countAbove=key=>a.filter(x=>x.price!==null&&x[key]!==null&&Number(x.price)>=Number(x[key])).length;const ma5=countAbove("ma5"),ma10=countAbove("ma10"),ma20=countAbove("ma20");$("breadthNet").textContent=known?(net>0?"+":"")+net.toLocaleString("zh-CN")+" 家":"--";$("breadthRatio").textContent=known?"上涨 "+up.toLocaleString("zh-CN")+" · 下跌 "+down.toLocaleString("zh-CN")+" · 平盘 "+flat.toLocaleString("zh-CN"):"上涨家数 - 下跌家数";$("upShare").textContent=share===null?"--":fmt(share,1)+"%";$("upDownRatio").textContent=directional?"上涨/下跌比 "+fmt(up/Math.max(1,down),2)+" · 有涨跌幅 "+directional.toLocaleString("zh-CN")+" 家":"上涨 /（上涨 + 下跌）";$("strongestIndex").textContent=valid.length?valid[0].name+" "+pct(valid[0].change):"--";$("weakestIndex").textContent=valid.length?"相对最弱指数："+valid[valid.length-1].name+" "+pct(valid[valid.length-1].change):"相对最弱指数：--";$("maPosition").textContent="MA5 "+ma5+"/"+a.filter(x=>x.price!==null&&x.ma5!==null).length;$("maPositionDetail").textContent="MA10 "+ma10+"/"+a.filter(x=>x.price!==null&&x.ma10!==null).length+" · MA20 "+ma20+"/"+a.filter(x=>x.price!==null&&x.ma20!==null).length;const avg=valid.length?valid.reduce((s,x)=>s+Number(x.change),0)/valid.length:null,positive=valid.filter(x=>Number(x.change)>0).length;let note="指数与个股广度暂未形成明确方向，继续观察盘中变化。";if(known&&avg!==null){if(net<0&&avg>0)note="指数平均涨幅为正，但下跌家数多于上涨家数，呈现指数与个股广度背离；留意权重指数支撑与个股下跌扩散。";else if(net>0&&avg<0)note="上涨家数多于下跌家数，但四指数平均涨幅为负，个股广度暂好于指数；观察指数能否跟随修复。";else if(net>0)note="上涨家数占优，指数平均涨跌幅 "+pct(avg)+"，指数与个股广度方向暂一致；仍需成交额同期比较及涨停梯队确认持续性。";else if(net<0)note="下跌家数占优，指数平均涨跌幅 "+pct(avg)+"，市场广度偏弱；观察下跌是否继续扩散及跌停家数变化。";else note="上涨与下跌家数接近，指数平均涨跌幅 "+pct(avg)+"，暂按震荡分化观察。";} $("marketNarrative").textContent=note; $("relativeStrength").innerHTML=valid.length?valid.map((x,i)=>'<div class="relative-row"><span><b>'+(i+1)+'. '+safe(x.name)+'</b></span><span class="'+cls(Number(x.change))+'">'+pct(x.change)+'</span><small>现价 '+fmt(x.price)+'</small></div>').join(""):"<p class='empty-note'>指数涨跌幅数据暂不可用。</p>";}

const SNAPSHOT_KEY="quxian_a_share_intraday_snapshots_v1";
function shanghaiClock(ts){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ts));
  const v={};parts.forEach(x=>{if(x.type!=="literal")v[x.type]=x.value});
  return {date:v.year+"-"+v.month+"-"+v.day,minute:Number(v.hour)*60+Number(v.minute),time:v.hour+":"+v.minute+":"+v.second};
}
function isTradingMinute(minute){return (minute>=570&&minute<=690)||(minute>=780&&minute<=900)}
function normalizeIntradaySnapshot(x){
  if(!x||typeof x!=="object")return null;
  const ts=Number(x.ts),amountYi=Number(x.amountYi),coverage=Number(x.quoteCoveragePercent);
  if(!Number.isFinite(ts)||ts<=0||!Number.isFinite(amountYi)||amountYi<0||!Number.isFinite(coverage)||coverage<0||coverage>100)return null;
  const clock=shanghaiClock(ts);
  return {ts,date:clock.date,minuteOfDay:clock.minute,time:clock.time,amountYi,quoteCoveragePercent:coverage,quoteValidCount:Number.isFinite(Number(x.quoteValidCount))?Number(x.quoteValidCount):0,listedTotal:Number.isFinite(Number(x.listedTotal))?Number(x.listedTotal):0,advances:Number.isFinite(Number(x.advances))?Number(x.advances):0,declines:Number.isFinite(Number(x.declines))?Number(x.declines):0,unchanged:Number.isFinite(Number(x.unchanged))?Number(x.unchanged):0};
}
function readIntradaySnapshots(){
  try{const v=JSON.parse(localStorage.getItem(SNAPSHOT_KEY)||"[]");return Array.isArray(v)?v.map(normalizeIntradaySnapshot).filter(Boolean).sort((a,b)=>a.ts-b.ts):[]}catch(e){return []}
}
function previousSameTimeSnapshot(items,clock){
  const dates=[...new Set(items.filter(x=>x&&x.date<clock.date&&Number.isFinite(Number(x.amountYi))).map(x=>x.date))].sort().reverse();
  for(const date of dates){
    const candidates=items.filter(x=>x&&x.date===date&&Number.isFinite(Number(x.amountYi))&&Math.abs(Number(x.minuteOfDay)-clock.minute)<=2&&((Number(x.minuteOfDay)<720)===(clock.minute<720)));
    if(candidates.length)return candidates.sort((a,b)=>Math.abs(Number(a.minuteOfDay)-clock.minute)-Math.abs(Number(b.minuteOfDay)-clock.minute))[0];
  }
  return null;
}
function snapshotMinute(x){
  const p=String(x.time||"").split(":").map(Number);
  return p.length>=2&&Number.isFinite(p[0])?p[0]*60+(p[1]||0)+(p[2]||0)/60:Number(x.minuteOfDay);
}
function snapshotMinuteLabel(v){
  const h=Math.floor(v/60),m=Math.floor(v%60);
  return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0");
}
function renderAmountComparisonChart(items,clock,prev){
  const nowMinute=clock.minute;
  const current=items.filter(x=>x.date===clock.date&&snapshotMinute(x)>=570&&snapshotMinute(x)<=nowMinute+1).sort((a,b)=>a.ts-b.ts);
  const previous=prev?items.filter(x=>x.date===prev.date&&snapshotMinute(x)>=570&&snapshotMinute(x)<=nowMinute+1).sort((a,b)=>a.ts-b.ts):[];
  const el=$("amountCompareChart"),meta=$("amountCompareMeta");
  if(!el)return;
  if(current.length<2||previous.length<2){
    el.innerHTML='<div class="chart-empty">'+(current.length<2?"今日有效快照不足，继续积累中。":"前序有记录日缺少足够的同期样本，暂不能绘制对比曲线。")+'</div>';
    if(meta)meta.textContent="曲线至少需要两日各有2个有效采样点；仅展示有效覆盖率达标时采集的数据。";
    return;
  }
  const maxAmount=Math.max(1,...current.map(x=>Number(x.amountYi)),...previous.map(x=>Number(x.amountYi)));
  const x0=58,x1=830,y0=20,y1=194;
  const x=v=>x0+(Math.max(570,Math.min(900,v))-570)/330*(x1-x0);
  const y=v=>y1-(Number(v)/maxAmount)*(y1-y0);
  const paths=a=>{const segments=[];let segment=[],lastMinute=null;a.forEach(p=>{const minute=snapshotMinute(p);if(lastMinute!==null&&minute-lastMinute>30){if(segment.length)segments.push(segment);segment=[];}segment.push(p);lastMinute=minute;});if(segment.length)segments.push(segment);return segments.map(group=>'<path d="'+group.map((p,i)=>(i?"L":"M")+x(snapshotMinute(p)).toFixed(1)+","+y(p.amountYi).toFixed(1)).join(" ")+'" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>').join("");};
  const ticks=[570,690,780,900],tickMarkup=ticks.map(t=>'<line x1="'+x(t)+'" y1="'+y0+'" x2="'+x(t)+'" y2="'+y1+'" stroke="#293b54" stroke-dasharray="3 5"/><text x="'+x(t)+'" y="220" fill="#91a5c0" font-size="11" text-anchor="middle">'+snapshotMinuteLabel(t)+'</text>').join("");
  const yTicks=[0,maxAmount/2,maxAmount],yMarkup=yTicks.map(v=>'<line x1="'+x0+'" y1="'+y(v)+'" x2="'+x1+'" y2="'+y(v)+'" stroke="#293b54" stroke-dasharray="3 5"/><text x="48" y="'+(y(v)+4)+'" fill="#91a5c0" font-size="10" text-anchor="end">'+fmt(v,0)+'</text>').join("");
  el.innerHTML='<svg viewBox="0 0 860 238" role="img" aria-label="今日与前序有记录交易日同期累计成交额对比曲线" preserveAspectRatio="none">'+yMarkup+tickMarkup+'<g stroke="#e9b45c">'+paths(previous)+'</g><g stroke="#6baeff">'+paths(current)+'</g><circle cx="'+x(snapshotMinute(current[current.length-1]))+'" cy="'+y(current[current.length-1].amountYi)+'" r="3.5" fill="#6baeff"/><circle cx="'+x(snapshotMinute(previous[previous.length-1]))+'" cy="'+y(previous[previous.length-1].amountYi)+'" r="3.5" fill="#e9b45c"/></svg>';
  if(meta)meta.textContent="今日 "+current.length+" 个采样点 · "+prev.date+" "+previous.length+" 个采样点 · 单位：亿元 · 横轴为北京时间";
}
function renderVolumeDiagnosis(d,clock,complete,prev){
  const m=d.market||{},indexes=(d.indexes||[]).filter(x=>x&&x.change!==null&&Number.isFinite(Number(x.change)));
  const validIndexes=indexes.length===4;
  const avgChange=validIndexes?indexes.reduce((sum,x)=>sum+Number(x.change),0)/4:null;
  const breadthKnown=Number(m.total)>0&&Number.isFinite(Number(m.advances))&&Number.isFinite(Number(m.declines));
  const net=breadthKnown?Number(m.advances)-Number(m.declines):null;
  const now=Number(m.amountYi),coverage=Number(m.quoteCoveragePercent);
  const delta=complete&&prev&&Number(prev.amountYi)>0&&Math.abs(Number(prev.quoteCoveragePercent)-coverage)<=1.5?(now/Number(prev.amountYi)-1)*100:null;
  $("volumeDelta").textContent=delta===null?"--":pct(delta);
  $("volumeDelta").className=delta===null?"":cls(delta);
  $("volumeIndex").textContent=avgChange===null?"--":pct(avgChange);
  $("volumeIndex").className=avgChange===null?"":cls(avgChange);
  $("volumeBreadth").textContent=net===null?"--":(net>0?"+":"")+net.toLocaleString("zh-CN")+" 家";
  $("volumeBreadth").className=net===null?"":cls(net);
  let state="数据不足",detail="等待完整的今日快照、前序同刻成交额和四大指数涨跌幅；不生成量价判断。";
  if(delta!==null&&avgChange!==null){
    if(delta>=10&&avgChange>0){state="放量上涨 · 进攻候选";detail="同期成交额较前序有记录日增加至少10%，四指数平均涨幅为正；仍需检查市场广度、分时均价线和收盘确认。"}
    else if(delta>=10&&avgChange<0){state="放量下跌";detail="同期成交额明显增加而四指数平均涨幅为负，属于量增价弱观察；不能仅凭该项判断资金净流出。"}
    else if(delta<=-10&&avgChange>0){state="缩量上涨 · 反弹候选";detail="同期成交额明显低于前序有记录日，但指数平均涨幅为正；反弹持续性仍需观察。"}
    else if(delta<=-10&&avgChange<0){state="缩量下跌 · 调整候选";detail="同期成交额减少且指数平均涨幅为负，暂按缩量调整观察；不能据此认定抛压已经结束。"}
    else{state="量能中性 / 等待确认";detail="同期成交额变化未达到±10%的观察阈值，不强行归类放量或缩量。"}
    if(net!==null&&avgChange>0&&net<0)detail+=" 另有指数上涨、下跌家数占优的广度背离。";
    if(net!==null&&avgChange<0&&net>0)detail+=" 另有指数下跌、上涨家数占优的广度背离。";
  }else if(!complete)detail="本轮行情完整性不足，跳过同期量能比较。";
  else if(prev&&Math.abs(Number(prev.quoteCoveragePercent)-coverage)>1.5)detail="两日有效报价覆盖率相差超过1.5个百分点，为避免样本差异造成误判，暂不计算量能变化。";
  else if(!prev)detail="尚无前序有记录日的同一时刻基准；保持观察，不推断放量或缩量。";
  $("volumeState").textContent=state;
  $("volumeDetail").textContent=detail;
  $("volumeMethod").textContent="作者原始观点（资料库核验摘录）：11月28日、12月22日视频均提及单日成交额较前一日放大≥10%，并需结合指定K线或指数区间条件；并非单独的买卖信号。AI观察假设：本图将±10%用于盘中同刻比较，仅作辅助观察，不等同作者原始日线规则。成交额代表成交活跃度，不代表净流入/净流出。";
}
function renderIntradaySnapshotComparison(d,clock,complete,items){
  const m=d.market||{},now=Number(m.amountYi),coverage=Number(m.quoteCoveragePercent);
  const prev=previousSameTimeSnapshot(items,clock);
  renderAmountComparisonChart(items,clock,prev);
  renderVolumeDiagnosis(d,clock,complete,prev);
  $("snapshotNow").textContent=Number.isFinite(now)?fmt(now,0)+" 亿元":"--";
  $("snapshotNowTime").textContent="抓取时间 "+clock.date+" "+clock.time+(Number.isFinite(coverage)?" · 报价覆盖 "+fmt(coverage,1)+"%":"");
  $("snapshotPrev").textContent=prev?fmt(prev.amountYi,0)+" 亿元":"--";
  $("snapshotPrevTime").textContent=prev?prev.date+" "+prev.time+" · 报价覆盖 "+fmt(prev.quoteCoveragePercent,1)+"%":"暂无同一时刻历史样本";
  $("snapshotChange").textContent="--";$("snapshotChange").className="";$("snapshotChangePct").textContent="--";$("snapshotChangePct").className="";
  if(!complete){
    $("snapshotNote").textContent="本轮行情未达到完整性门槛，当前数值仅供查看，不纳入同期比较。仅采集完整股票池且有效报价覆盖率不低于98%的样本。";
    $("snapshotBasis").textContent="本轮未纳入比较";
  }else if(!prev){
    $("snapshotNote").textContent="尚无前序有记录交易日的同一时刻样本。请在交易时段保持页面打开，至少积累两个交易日后才能比较。";
    $("snapshotBasis").textContent="等待历史基准";
  }else if(Math.abs(Number(prev.quoteCoveragePercent)-coverage)>1.5){
    $("snapshotNote").textContent="已找到历史同刻样本，但两日有效报价覆盖率相差超过1.5个百分点，为避免覆盖差异造成误判，暂不计算变化值。";
    $("snapshotBasis").textContent="覆盖率差异过大，暂不比较";
  }else{
    const delta=now-Number(prev.amountYi),rate=Number(prev.amountYi)>0?delta/Number(prev.amountYi)*100:null;
    $("snapshotChange").textContent=(delta>0?"+":delta<0?"-":"")+fmt(Math.abs(delta),0)+" 亿元";
    $("snapshotChange").className=cls(delta);
    $("snapshotChangePct").textContent=rate===null?"--":pct(rate);
    $("snapshotChangePct").className=rate===null?"":cls(rate);
    $("snapshotNote").textContent="按最近有记录的前序交易日同一时刻匹配；成交额为全A股有效报价股票汇总。此比较不是全天成交额预测。";
    $("snapshotBasis").textContent="对比 "+prev.date+" "+prev.time+" · 覆盖率差 "+fmt(Math.abs(Number(prev.quoteCoveragePercent)-coverage),1)+"个百分点";
  }
}
function updateIntradaySnapshots(d){
  const m=d.market||{},ts=Date.parse(d.timestamp)||Date.now(),clock=shanghaiClock(ts);
  const coverage=Number(m.quoteCoveragePercent),amount=m.amountYi;
  const complete=d.status==="online"&&d.universe&&d.universe.complete===true&&m.total>0&&amount!==null&&amount!==undefined&&amount!==""&&Number.isFinite(Number(amount))&&Number.isFinite(coverage)&&coverage>=98;
  let items=readIntradaySnapshots();
  if(!isTradingMinute(clock.minute)){
    $("snapshotStatus").textContent="非交易时段 · 暂停采集";
    $("snapshotStatus").style.color="var(--muted)";
    renderIntradaySnapshotComparison(d,clock,complete,items);return;
  }
  if(!complete){
    $("snapshotStatus").textContent="行情完整性不足 · 本轮跳过";
    $("snapshotStatus").style.color="var(--amber)";
    renderIntradaySnapshotComparison(d,clock,false,items);return;
  }
  const last=items.length?items[items.length-1]:null;
  if(!last||ts-Number(last.ts)>=20000){
    items.push({ts,date:clock.date,minuteOfDay:clock.minute,time:clock.time,amountYi:Number(amount),quoteCoveragePercent:coverage,quoteValidCount:Number(m.quoteValidCount||0),listedTotal:Number(m.listedTotal||0),advances:Number(m.advances||0),declines:Number(m.declines||0),unchanged:Number(m.unchanged||0)});
  }
  const cutoff=ts-45*24*60*60*1000;
  items=items.filter(x=>x&&Number(x.ts)>=cutoff).slice(-16000);
  try{
    localStorage.setItem(SNAPSHOT_KEY,JSON.stringify(items));
    const todayCount=items.filter(x=>x.date===clock.date).length;
    $("snapshotStatus").textContent="● 本地采集正常 · "+clock.date+" "+clock.time+" · 今日 "+todayCount+" 条";
    $("snapshotStatus").style.color="var(--green)";
    $("snapshotStorage").textContent="已保存 "+items.length+" 条 · 保留最近45天 · 仅当前浏览器";
  }catch(e){
    $("snapshotStatus").textContent="本地存储不可用 · 未保存";
    $("snapshotStatus").style.color="var(--amber)";
    $("snapshotStorage").textContent="浏览器存储受限，请允许此网站使用本地存储";
  }
  renderIntradaySnapshotComparison(d,clock,true,items);
}
async function importIntradaySnapshots(file){
  if(!file)return;
  if(file.size>5*1024*1024)throw new Error("备份文件超过5MB，请先拆分文件。");
  const payload=JSON.parse(await file.text());
  if(!payload||payload.schemaVersion!==1||!Array.isArray(payload.snapshots))throw new Error("备份格式不正确或版本不受支持。");
  if(payload.snapshots.length>20000)throw new Error("单个备份最多支持20,000条快照。");
  const incoming=payload.snapshots.map(normalizeIntradaySnapshot).filter(Boolean);
  if(!incoming.length)throw new Error("备份中没有可识别的有效快照。");
  const existing=readIntradaySnapshots(),mergedByTs=new Map(existing.map(x=>[x.ts,x]));
  let added=0;
  incoming.forEach(x=>{if(!mergedByTs.has(x.ts))added++;mergedByTs.set(x.ts,x)});
  const cutoff=Date.now()-45*24*60*60*1000;
  const merged=[...mergedByTs.values()].filter(x=>x.ts>=cutoff).sort((a,b)=>a.ts-b.ts).slice(-16000);
  try{localStorage.setItem(SNAPSHOT_KEY,JSON.stringify(merged))}catch(e){throw new Error("浏览器本地存储空间不足或权限受限，未能导入。")}
  $("snapshotStatus").textContent="● 备份导入完成 · 新增 "+added+" 条";
  $("snapshotStatus").style.color="var(--green)";
  $("snapshotStorage").textContent="合并后 "+merged.length+" 条 · 保留最近45天 · 仅当前浏览器";
  $("snapshotNote").textContent="已合并 "+incoming.length+" 条有效备份记录（新增 "+added+" 条），跳过 "+(payload.snapshots.length-incoming.length)+" 条无效记录。下一轮行情刷新后更新同期成交额比较。";
}
function exportIntradaySnapshots(){
  const items=readIntradaySnapshots();
  if(!items.length){$("snapshotNote").textContent="当前浏览器还没有可导出的历史快照。";return}
  const payload={schemaVersion:1,exportedAt:new Date().toISOString(),timezone:"Asia/Shanghai",retentionDays:45,snapshots:items};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="quxian-a-share-intraday-snapshots-"+new Date().toISOString().slice(0,10)+".json";
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}

function draw(el,pts,title){const v=pts.map(x=>Number(x.close)).filter(Number.isFinite);if(!v.length){el.textContent="暂无分时数据，可能尚未开盘";return}let lo=Math.min(...v),hi=Math.max(...v);if(lo===hi){lo-=1;hi+=1}const pad=(hi-lo)*.12;lo-=pad;hi+=pad;const w=800,h=230,L=55,R=12,T=12,B=24,x=i=>L+i*(w-L-R)/Math.max(1,v.length-1),y=z=>T+(hi-z)*(h-T-B)/(hi-lo),poly=v.map((z,i)=>x(i).toFixed(1)+","+y(z).toFixed(1)).join(" ");el.innerHTML='<svg viewBox="0 0 800 230" role="img" aria-label="'+safe(title)+'"><line x1="'+L+'" y1="'+y(hi)+'" x2="'+(w-R)+'" y2="'+y(hi)+'" stroke="#293b54" stroke-dasharray="4 5"/><line x1="'+L+'" y1="'+y((hi+lo)/2)+'" x2="'+(w-R)+'" y2="'+y((hi+lo)/2)+'" stroke="#293b54" stroke-dasharray="4 5"/><polyline points="'+poly+'" fill="none" stroke="#6baeff" stroke-width="2.4" stroke-linejoin="round"/></svg>'}
async function loadChart(code){secid=code;$("chartTitle").textContent=(names[code]||"指数")+" · 分时走势";try{const d=await api("/api/market?type=intraday&secid="+encodeURIComponent(code));draw($("chart"),d.points,names[code]);$("chartTime").textContent="抓取时间："+new Date(d.timestamp).toLocaleTimeString("zh-CN");return true}catch(e){$("chart").textContent=e.message;$("chartTime").textContent="等待下一次自动重试";return false}}

function renderDataQuality(d){
  const ts=Date.parse(d&&d.timestamp),age=Number.isFinite(ts)?Math.max(0,Date.now()-ts):null;
  const ageText=age===null?"时间未知":age<60000?Math.round(age/1000)+" 秒前":Math.round(age/60000)+" 分钟前";
  const m=d&&d.market||{},coverage=Number(m.quoteCoveragePercent),indexes=Array.isArray(d&&d.indexes)?d.indexes:[];
  const validIndexes=indexes.filter(x=>x&&x.price!==null&&x.price!==undefined&&Number.isFinite(Number(x.price))).length;
  const diagnostics=Array.isArray(d&&d.diagnostics)?d.diagnostics:[];
  const failed=diagnostics.filter(x=>!x.ok);
  const coreFailures=failed.filter(x=>x.source==="指数报价"||x.source==="新浪沪深京A股列表"||/日K$/.test(x.source||""));
  const stale=age!==null&&age>120000;
  let level="数据完整",tone="good",note="核心行情与辅助接口均通过本轮诊断。";
  if(!d||d.status==="offline"){level="行情断连";tone="bad";note="本轮没有可用的核心行情数据；策略判断与同期成交额比较应暂停。"}
  else if(stale||validIndexes<4||coreFailures.length||!Number.isFinite(coverage)||coverage<95){level="数据需核验";tone="bad";note="行情时间、四指数覆盖、核心接口或报价覆盖率存在问题；不要把缺失值当成0。"}
  else if(d.status!=="online"||coverage<98||failed.length){level="主体可用 · 辅助项缺失";tone="warn";note="核心行情可用，但部分辅助接口或报价覆盖不完整；涨停梯队、炸板及历史反馈等项目按缺失处理。"}
  $("qualityLevel").textContent=level;$("qualityLevel").className="quality-value "+tone;
  $("qualityFreshness").textContent=ageText;
  $("qualityCoverage").textContent=(Number.isFinite(coverage)?fmt(coverage,1)+"%":"--")+" · 指数 "+validIndexes+"/4";
  $("qualityFailed").textContent=failed.length+" / "+diagnostics.length+" 项异常";
  $("qualityTime").textContent="本轮抓取 "+(Number.isFinite(ts)?new Date(ts).toLocaleString("zh-CN",{hour12:false}):"时间未知");
  const detail=x=>{
    if(!x.ok){if(Array.isArray(x.failedPages)&&x.failedPages.length)return "失败分页："+x.failedPages.join("、");if(x.missing!==null&&x.missing!==undefined)return "缺少 "+x.missing+" · 重复 "+(x.duplicates||0);return x.error&&x.error.message?String(x.error.message):"接口未通过"}
    if(x.rows!==null&&x.rows!==undefined)return "返回 "+x.rows+" 条";
    if(x.received!==null&&x.received!==undefined)return "收到 "+x.received+(x.reported!==null&&x.reported!==undefined?" / "+x.reported:"")+" 条";
    return "接口返回成功";
  };
  $("qualityRows").innerHTML=diagnostics.length?diagnostics.map(x=>'<div class="quality-row"><span class="quality-dot '+(x.ok?"good":"bad")+'"></span><b>'+safe(x.source||"未知接口")+'</b><span class="'+(x.ok?"quality-ok":"quality-bad")+'">'+(x.ok?"通过":"异常")+'</span><small>'+safe(detail(x))+'</small></div>').join(""):'<p class="empty-note">接口诊断明细暂不可用。</p>';
  const names=failed.map(x=>x.source);
  $("qualityNote").textContent=note+(names.length?" 异常项："+names.join("、")+"。":"")+" 数据时间仅表示本轮接口抓取时间，不代表交易所逐笔实时。";
}
function renderDataQualityError(error){
  $("qualityLevel").textContent="行情请求失败";$("qualityLevel").className="quality-value bad";
  $("qualityFreshness").textContent="本轮未更新";$("qualityCoverage").textContent="--";$("qualityFailed").textContent="请求异常";
  $("qualityTime").textContent="等待下一轮重试";
  $("qualityRows").innerHTML='<div class="quality-row"><span class="quality-dot bad"></span><b>行情总览接口</b><span class="quality-bad">异常</span><small>'+safe(error&&error.message||"请求失败")+'</small></div>';
  $("qualityNote").textContent="未取得本轮行情总览；上一轮画面数据不能当作当前行情。";
}


const REVIEW_KEY="quxian_daily_review_journal_v1";
function normalizeReviewEntry(x){
  if(!x||typeof x!=="object"||!/^\d{4}-\d{2}-\d{2}$/.test(String(x.date||"")))return null;
  const clip=(v,n)=>String(v??"").slice(0,n);
  const numeric=v=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))?Number(v):null;
  const snap=x.snapshot&&typeof x.snapshot==="object"?x.snapshot:null;
  let snapshot=null;
  if(snap){
    const arr=Array.isArray(snap.indexes)?snap.indexes.slice(0,4):[],sm=snap.market||{};
    snapshot={
      timestamp:clip(snap.timestamp,40),status:clip(snap.status,20),source:clip(snap.source,40),
      indexes:arr.map(i=>({name:clip(i.name,20),price:numeric(i.price),change:numeric(i.change),ma5:numeric(i.ma5),ma10:numeric(i.ma10),ma20:numeric(i.ma20)})),
      market:{advances:numeric(sm.advances),declines:numeric(sm.declines),unchanged:numeric(sm.unchanged),amountYi:numeric(sm.amountYi),quoteCoveragePercent:numeric(sm.quoteCoveragePercent),limitUp:numeric(sm.limitUp),limitDown:numeric(sm.limitDown)},
      sentimentScore:clip(snap.sentimentScore,20),sentimentGrade:clip(snap.sentimentGrade,40),
      auditDefense:clip(snap.auditDefense,60),auditVolume:clip(snap.auditVolume,60),auditEngulf:clip(snap.auditEngulf,80),auditPullback:clip(snap.auditPullback,80),auditDecision:clip(snap.auditDecision,120)
    };
  }
  return {date:x.date,updatedAt:clip(x.updatedAt,40),stance:clip(x.stance,30),thesis:clip(x.thesis,3000),action:clip(x.action,2000),risk:clip(x.risk,2000),next:clip(x.next,2000),snapshot};
}
function readReviewJournal(){
  try{const v=JSON.parse(localStorage.getItem(REVIEW_KEY)||"[]");return Array.isArray(v)?v.map(normalizeReviewEntry).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date)):[]}catch(e){return []}
}
function captureReviewSnapshot(){
  const d=lastOverview;if(!d)return null;
  const m=d.market||{};
  return {timestamp:d.timestamp,status:d.status,source:d.source,indexes:(d.indexes||[]).map(x=>({name:x.name,price:x.price,change:x.change,ma5:x.ma5,ma10:x.ma10,ma20:x.ma20})),
    market:{advances:m.advances,declines:m.declines,unchanged:m.unchanged,amountYi:m.amountYi,quoteCoveragePercent:m.quoteCoveragePercent,limitUp:m.limitUp,limitDown:m.limitDown},
    sentimentScore:$("sentimentScore").textContent,sentimentGrade:$("sentimentGrade").textContent,
    auditDefense:$("auditDefense").textContent,auditVolume:$("auditVolume").textContent,auditEngulf:$("auditEngulf").textContent,auditPullback:$("auditPullback").textContent,auditDecision:$("auditDecision").textContent};
}
function renderReviewJournal(){
  const entries=readReviewJournal();
  $("journalCount").textContent=entries.length+" 篇 · 当前浏览器本地保存";
  $("journalList").innerHTML=entries.length?entries.slice(0,8).map(x=>'<article class="journal-entry"><div class="journal-entry-head"><b>'+safe(x.date)+'</b><span>'+safe(x.stance||"未标注")+'</span></div><p><b>盘面判断：</b>'+safe(x.thesis||"未填写")+'</p><p><b>操作记录：</b>'+safe(x.action||"未填写")+'</p><p><b>风险偏差：</b>'+safe(x.risk||"未填写")+'</p><small>保存于 '+safe(x.updatedAt||"时间未知")+(x.snapshot?" · 附带行情快照":" · 未附行情快照")+'</small></article>').join(""):'<p class="empty-note">还没有复盘记录。保存时会附加最近一次成功获取的行情摘要（如有）。</p>';
}
function saveReviewEntry(event){
  event.preventDefault();
  const date=$("reviewDate").value;
  if(!date){$("journalStatus").textContent="请先选择复盘日期";return}
  const entries=readReviewJournal(),existing=entries.find(x=>x.date===date);
  const record=normalizeReviewEntry({date,updatedAt:new Date().toISOString(),stance:$("reviewStance").value,thesis:$("reviewThesis").value,action:$("reviewAction").value,risk:$("reviewRisk").value,next:$("reviewNext").value,snapshot:captureReviewSnapshot()});
  if(!record){$("journalStatus").textContent="记录格式无效，未保存";return}
  const merged=[record,...entries.filter(x=>x.date!==date)].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,365);
  try{localStorage.setItem(REVIEW_KEY,JSON.stringify(merged));$("journalStatus").textContent=(existing?"已更新":"已保存")+" "+date+" 复盘记录"+(record.snapshot?" · 已附行情快照":" · 暂无行情快照");renderReviewJournal()}
  catch(e){$("journalStatus").textContent="保存失败：浏览器本地存储空间不足或权限受限"}
}
function exportReviewJournal(){
  const entries=readReviewJournal();
  if(!entries.length){$("journalStatus").textContent="当前没有可导出的复盘记录";return}
  const payload={schemaVersion:1,exportedAt:new Date().toISOString(),timezone:"Asia/Shanghai",entries};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="quxian-daily-review-"+new Date().toISOString().slice(0,10)+".json";
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}
async function importReviewJournal(file){
  if(!file)return;
  if(file.size>5*1024*1024)throw new Error("复盘备份超过5MB，无法导入。");
  const payload=JSON.parse(await file.text());
  if(!payload||payload.schemaVersion!==1||!Array.isArray(payload.entries))throw new Error("复盘备份格式不正确或版本不受支持。");
  if(payload.entries.length>500)throw new Error("单次备份最多支持500篇复盘记录。");
  const incoming=payload.entries.map(normalizeReviewEntry).filter(Boolean);
  if(!incoming.length)throw new Error("备份中没有有效复盘记录。");
  const byDate=new Map(readReviewJournal().map(x=>[x.date,x]));
  let added=0,updated=0;
  incoming.forEach(x=>{const old=byDate.get(x.date);if(!old)added++;else updated++;if(!old||String(x.updatedAt)>String(old.updatedAt))byDate.set(x.date,x)});
  const merged=[...byDate.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,365);
  try{localStorage.setItem(REVIEW_KEY,JSON.stringify(merged))}catch(e){throw new Error("浏览器本地存储空间不足或权限受限，未能导入。")}
  $("journalStatus").textContent="导入完成 · 新增 "+added+" 篇 · 更新 "+updated+" 篇";
  renderReviewJournal();
}

async function refresh(){try{const d=await api("/api/market?type=overview");lastOverview=d;renderDataQuality(d);updateIntradaySnapshots(d);updateIndexChartQuotes(d.indexes||[]);breadth(d.market||{});renderLimitEvents(d.limitEvents||null);renderPreviousLimitUp(d.previousLimitUpFeedback||null);renderSentimentScore(d);$("limitUpTotal").textContent=Number(d.market&&d.market.limitUp||0)+" 只";$("limitDownTotal").textContent=Number(d.market&&d.market.limitDown||0)+" 只";if(d.status!=="offline"){strategy(d);marketStructure(d)}renderStrategyAudit(d);rows("gainers",d.market.leaders||[]);rows("losers",d.market.laggards||[]);const quotePct=Number(d.market&&d.market.quoteCoveragePercent);$("status").textContent=d.status==="online"?"● 全市场数据已连接 · 有效报价 "+(Number.isFinite(quotePct)?quotePct.toFixed(1):"--")+"%":d.status==="delayed"?"● 备用延迟行情（非实时）":d.status==="partial"?"● 部分行情可用（覆盖未完整）":"● 行情源连接失败";$("status").style.color=d.status==="online"?"#27c58b":d.status==="partial"||d.status==="delayed"?"#e9b45c":"#ff6678";const failed=(d.diagnostics||[]).filter(x=>!x.ok).map(x=>x.source+": "+(x.error&&x.error.message||(x.failedPages&&x.failedPages.length?"分页重试失败："+x.failedPages.join(","):(x.missing!==undefined?"缺少 "+x.missing+" 只，重复 "+(x.duplicates||0)+" 只":"请求失败"))));$("updated").textContent=failed.length?"接口诊断："+failed.join("；"):"抓取时间："+new Date(d.timestamp).toLocaleString("zh-CN");{const chartOk=await loadChart(secid);if(chartOk)$("chart").dataset.loaded="1";if(!indexChartPayload||indexChartPayload.period!==indexChartPeriod)await loadIndexCharts(indexChartPeriod)}}catch(e){renderDataQualityError(e);$("status").textContent="● 行情暂不可用";$("status").style.color="#ff6678";$("updated").textContent="请求失败："+e.message}}
function initIndexChartNavigation(){
 const earlier=$("indexChartEarlier"),later=$("indexChartLater"),latest=$("indexChartLatest");
 if(earlier)earlier.addEventListener("click",()=>{indexChartPanOffset=Math.min(maxChartPanOffset(),indexChartPanOffset+Math.max(8,Math.round(indexChartWindowSize*.65)));renderIndexCharts(indexChartPayload)});
 if(later)later.addEventListener("click",()=>{indexChartPanOffset=Math.max(0,indexChartPanOffset-Math.max(8,Math.round(indexChartWindowSize*.65)));renderIndexCharts(indexChartPayload)});
 if(latest)latest.addEventListener("click",()=>{indexChartPanOffset=0;renderIndexCharts(indexChartPayload)});
 document.querySelectorAll(".index-main-chart,.index-sub-chart").forEach(el=>{
  if(el.dataset.historyDragReady==="1")return;el.dataset.historyDragReady="1";
  el.addEventListener("pointerdown",e=>{if(e.pointerType==="mouse"&&e.button!==0)return;indexChartDrag={pointerId:e.pointerId,startX:e.clientX,startOffset:indexChartPanOffset};el.classList.add("dragging");try{el.setPointerCapture(e.pointerId)}catch(_){}});
  el.addEventListener("pointermove",e=>{if(!indexChartDrag||indexChartDrag.pointerId!==e.pointerId)return;const dx=e.clientX-indexChartDrag.startX;if(Math.abs(dx)<6)return;const step=Math.max(1,el.clientWidth/Math.max(1,indexChartWindowSize));const offset=Math.max(0,Math.min(maxChartPanOffset(),indexChartDrag.startOffset+Math.round(dx/step)));if(offset!==indexChartPanOffset){indexChartPanOffset=offset;renderIndexCharts(indexChartPayload)}});
  const stop=()=>{indexChartDrag=null;el.classList.remove("dragging")};el.addEventListener("pointerup",stop);el.addEventListener("pointercancel",stop);el.addEventListener("lostpointercapture",stop);
  el.addEventListener("wheel",e=>{if(!e.ctrlKey)return;e.preventDefault();const minWindow=indexChartPeriod==="day"?8:indexChartPeriod==="week"?8:6,maxWindow=indexChartPeriod==="day"?120:indexChartPeriod==="week"?104:120;const next=Math.max(minWindow,Math.min(maxWindow,indexChartWindowSize+(e.deltaY>0?6:-6)));if(next!==indexChartWindowSize){indexChartWindowSize=next;indexChartPanOffset=Math.min(indexChartPanOffset,maxChartPanOffset());renderIndexCharts(indexChartPayload)}},{passive:false});
 });
}
initIndexChartNavigation();
async function refreshIndexQuotes(){
 if(!indexChartPayload||!isShanghaiMarketOpen())return;
 try{const d=await api("/api/market?type=indexQuotes");updateIndexChartQuotes(d.indexes||[],d.timestamp)}catch(e){const status=$("indexChartStatus");if(status)status.title="指数实时刷新暂不可用："+e.message}
}
$("indexSelect").addEventListener("change",e=>loadChart(e.target.value));
document.querySelectorAll("[data-index-period]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.indexPeriod!==indexChartPeriod)loadIndexCharts(b.dataset.indexPeriod)}));
document.querySelectorAll("[data-index-indicator]").forEach(b=>b.addEventListener("click",()=>{indexChartIndicator=b.dataset.indexIndicator;document.querySelectorAll("[data-index-indicator]").forEach(x=>{const active=x.dataset.indexIndicator===indexChartIndicator;x.classList.toggle("active",active);x.setAttribute("aria-pressed",String(active))});if(indexChartPayload)renderIndexCharts(indexChartPayload)}));
$("stockForm").addEventListener("submit",async e=>{
  e.preventDefault();const code=$("stockCode").value.trim();$("stockResult").textContent="正在查询…";
  try{
    const d=await api("/api/market?type=stock&code="+encodeURIComponent(code)),q=d.quote;
    const pts=d.intraday||[],vals=pts.map(x=>x.close),vwap=pts.map(x=>x.vwap),vwap30=pts.map(x=>x.vwap30);
    const last=pts[pts.length-1]||{},price=Number(q.price);
    const sessionValue=Number.isFinite(d.sessionVwap)?d.sessionVwap:null,rollingValue=Number.isFinite(d.vwap30&&d.vwap30.value)?d.vwap30.value:null;
    const diagnostics=d.diagnostics||{},dataStatus="报价："+(diagnostics.quoteSource||"未知")+(diagnostics.quoteFallbackError?"（已启用备用报价）":"")+"；分钟K线："+(diagnostics.minuteAvailable?"可用":"不可用")+"；日K："+(diagnostics.dailyAvailable?"可用":"不可用");
    const relation=(v)=>v===null?"数据不足":price>v?"现价在线上方":price<v?"现价在线下方":"现价贴近均价";
    const status30=rollingValue===null?"近30分钟有效样本不足（有效 "+(d.vwap30&&d.vwap30.validBars||0)+"/30 根）":relation(rollingValue);
    const statusSession=relation(sessionValue);
    $("stockResult").innerHTML='<h3>'+safe(q.name)+' ('+safe(q.code)+')　'+fmt(q.price)+' <span class="'+cls(q.change)+'">'+pct(q.change)+'</span></h3>'+
      '<p>开盘 / 最高 / 最低：'+fmt(q.open)+' / '+fmt(q.high)+' / '+fmt(q.low)+'</p>'+
      '<p>MA5 / MA10 / MA20：'+fmt(d.mas.ma5)+' / '+fmt(d.mas.ma10)+' / '+fmt(d.mas.ma20)+'</p>'+
      '<p>实时累计VWAP：'+fmt(sessionValue)+'（'+safe(statusSession)+'；'+safe(d.sessionVwapSource||"来源未注明")+'）</p>'+
      '<p>近30分钟滚动VWAP估算：'+fmt(rollingValue)+'（'+safe(status30)+'）</p>'+
      '<p class="data-note">数据状态：'+safe(dataStatus)+'</p>'+
      '<div id="stockChart" style="height:190px"></div>'+
      '<small>图例：蓝线=1分钟价格；黄虚线=分钟K线典型价估算累计均价；紫虚线=近30分钟滚动均价估算。页面文字中的实时累计VWAP优先使用行情快照成交额÷成交量。分钟K线缺少逐笔成交额，估算线不等于精确逐笔VWAP；均不是博主原始规则或自动买卖信号。成交量单位：'+safe(d.volumeUnit||"接口原始单位")+'。</small>';
    if(vals.some(Number.isFinite)){
      const all=vals.concat(vwap,vwap30).filter(Number.isFinite),lo=Math.min(...all),hi=Math.max(...all),span=hi-lo||1;
      const poly=a=>a.map((v,i)=>Number.isFinite(v)?(25+i*745/Math.max(1,a.length-1))+","+(10+(hi-v)*145/span):null).filter(Boolean).join(" ");
      $("stockChart").innerHTML='<svg viewBox="0 0 800 170" width="100%" height="100%">'+
        '<polyline points="'+poly(vals)+'" fill="none" stroke="#6baeff" stroke-width="2"/>'+
        '<polyline points="'+poly(vwap)+'" fill="none" stroke="#e9b45c" stroke-width="2" stroke-dasharray="5 4"/>'+
        '<polyline points="'+poly(vwap30)+'" fill="none" stroke="#b79cff" stroke-width="2" stroke-dasharray="3 4"/>'+
        '</svg>';
    }else $("stockChart").textContent="暂无分时数据";
  }catch(err){$("stockResult").textContent=err.message}
});
$("exportSnapshots").addEventListener("click",exportIntradaySnapshots);
$("importSnapshots").addEventListener("click",()=>$("snapshotFile").click());
$("snapshotFile").addEventListener("change",async e=>{const file=e.target.files&&e.target.files[0];if(!file)return;try{await importIntradaySnapshots(file)}catch(err){$("snapshotStatus").textContent="备份导入失败";$("snapshotStatus").style.color="var(--amber)";$("snapshotNote").textContent=err.message||"无法读取备份文件。"}finally{e.target.value=""}});

$("reviewForm").addEventListener("submit",saveReviewEntry);
$("exportJournal").addEventListener("click",exportReviewJournal);
$("importJournal").addEventListener("click",()=> $("journalFile").click());
$("journalFile").addEventListener("change",async e=>{const file=e.target.files&&e.target.files[0];if(!file)return;try{await importReviewJournal(file)}catch(err){$("journalStatus").textContent=err.message||"复盘备份导入失败"}finally{e.target.value=""}});
$("reviewDate").value=shanghaiClock(Date.now()).date;
renderReviewJournal();
function clock(){$("clock").textContent=new Date().toLocaleTimeString("zh-CN",{hour12:false})}clock();setInterval(clock,1000);refresh();setInterval(()=>{if(!document.hidden)refresh()},30000);setInterval(()=>{if(!document.hidden)refreshIndexQuotes()},15000);document.addEventListener("visibilitychange",()=>{if(!document.hidden){refresh();refreshIndexQuotes()}});