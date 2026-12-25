const IDX = [
  {secid:"1.000001",symbol:"sh000001",name:"上证指数"},
  {secid:"0.399001",symbol:"sz399001",name:"深证成指"},
  {secid:"0.399006",symbol:"sz399006",name:"创业板指"},
  {secid:"1.000688",symbol:"sh000688",name:"科创50"}
];
const n = v => v!==null && v!==undefined && v!=="" && Number.isFinite(Number(v)) ? Number(v) : null;
const rows = d => Array.isArray(d) ? d : d && typeof d === "object" ? Object.values(d) : [];
function errInfo(e) {
  return {message:e&&e.message?e.message:String(e),code:e&&e.cause&&e.cause.code?e.cause.code:null};
}
async function fetchText(url, referer, timeoutMs=3500) {
  const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","Referer":referer||"https://finance.qq.com/"},signal:AbortSignal.timeout(timeoutMs)});
  const body=await r.text();
  if(!r.ok)throw new Error("HTTP "+r.status+" from "+new URL(url).hostname);
  return body;
}
async function fetchTencentQuoteText(url, referer) {
  const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","Referer":referer||"https://gu.qq.com/"},signal:AbortSignal.timeout(3500)});
  const bytes=await r.arrayBuffer();
  if(!r.ok)throw new Error("HTTP "+r.status+" from "+new URL(url).hostname);
  return new TextDecoder("gbk").decode(bytes);
}
function volumeShareMultiplier(symbol) {
  const code=String(symbol||"").replace(/^(sh|sz)/,"");
  return /^(688|689)/.test(code)?1:100;
}
async function fetchJson(url, referer) {
  const text=await fetchText(url,referer);
  try{return JSON.parse(text)}catch(e){throw new Error("行情接口返回的不是有效JSON")}
}
function tencentSymbols(codes) {
  return codes.map(c=>/^(6|9)/.test(c)?"sh"+c:"sz"+c);
}
function parseTencent(text) {
  const out={};
  const re=/v_(?:s_)?(sh[0-9]{6}|sz[0-9]{6})="([^"]*)"/g;
  let m;
  while((m=re.exec(text))!==null){
    const p=m[2].split("~"),code=p[2]||m[1].slice(2);
    if(p.length<35)continue;
    // 腾讯完整行情字段：3现价、4昨收、5今开、31涨跌额、32涨跌幅、
    // 33最高、34最低、36成交量、37成交额（万元）。
    const price=n(p[3]),prev=n(p[4]),open=n(p[5]);
    const change=n(p[31])??(price!==null&&prev!==null?price-prev:null);
    const pct=n(p[32])??(change!==null&&prev!==null&&prev>0?change/prev*100:null);
    const amountWan=n(p[37]);
    out[m[1]]={
      f12:code,f14:p[1]||code,f2:price,f3:pct,f4:change,
      f5:n(p[36]),f6:amountWan===null?null:amountWan*10000,
      f15:n(p[33]),f16:n(p[34]),f17:open,f18:prev
    };
  }
  return out;
}
async function tencentQuote(symbols) {
  const body=await fetchTencentQuoteText("https://qt.gtimg.cn/q="+symbols.join(","),"https://gu.qq.com/");
  return parseTencent(body);
}
async function sinaIndexQuote() {
  const body=await fetchText("https://hq.sinajs.cn/list=sh000001,sz399001,sz399006,sh000688","https://finance.sina.com.cn/");
  const out={};
  const re=/hq_str_(sh[0-9]{6}|sz[0-9]{6})="([^"]*)"/g;
  let m;
  while((m=re.exec(body))!==null){
    const p=m[2].split(","),code=m[1].slice(2),previous=n(p[2]),price=n(p[3]);
    const change=price!==null&&previous!==null?price-previous:null;
    const pct=change!==null&&previous?change/previous*100:null;
    out[m[1]]={f12:code,f14:p[0]||code,f2:price,f3:pct,f4:change,f17:n(p[1]),f15:n(p[4]),f16:n(p[5]),f18:previous};
  }
  return out;
}
async function getIndexQuotes() {
  let primaryError=null;
  try{
    const q=await sinaIndexQuote();
    if(IDX.every(x=>q[x.symbol]&&q[x.symbol].f2!==null))return {quotes:q,source:"新浪财经",fallback:false};
    primaryError="新浪返回指数数据不完整";
  }catch(e){primaryError=errInfo(e)}
  const q=await tencentQuote(IDX.map(x=>x.symbol));
  if(IDX.every(x=>q[x.symbol]&&q[x.symbol].f2!==null))return {quotes:q,source:"腾讯财经",fallback:true,primaryError};
  throw new Error("新浪和腾讯指数报价均不可用");
}
function parseTencentKline(arr) {
  return rows(arr).map(p=>({
    time:p[0],open:n(p[1]),close:n(p[2]),high:n(p[3]),low:n(p[4]),volume:n(p[5]),amount:n(p[6]),pct:null
  })).filter(x=>x.close!==null);
}

async function tencentMinute(symbol,limit=240) {
  const multiplier=volumeShareMultiplier(symbol);
  const onlyLatestSession=points=>{
    if(!points.length)return points;
    const stamp=String(points[points.length-1].time||"");
    if(!/^\d{8}/.test(stamp))return points;
    const day=stamp.slice(0,8);
    return points.filter(p=>String(p.time||"").startsWith(day));
  };
  const hosts=["https://ifzq.gtimg.cn","https://web.ifzq.gtimg.cn"];
  let lastError=null;
  for(const host of hosts){
    try{
      const url=host+"/appstock/app/kline/mkline?param="+encodeURIComponent(symbol+",m1,,"+limit);
      const j=await fetchJson(url,"https://gu.qq.com/");
      const d=j&&j.data&&j.data[symbol];
      const arr=d&&(d.m1||d.kline_m1);
      if(Array.isArray(arr)&&arr.length){
        const points=arr.map(p=>{
          const open=n(p[1]),close=n(p[2]),high=n(p[3]),low=n(p[4]),volume=n(p[5]);
          const typical=[high,low,close].every(Number.isFinite)?(high+low+close)/3:close;
          // 腾讯m1第6列之后不是成交额；按分钟典型价×成交量估算金额。
          const amount=Number.isFinite(typical)&&Number.isFinite(volume)&&volume>0?typical*volume*multiplier:0;
          return {time:p[0],open,close,high,low,volume,amount,amountEstimated:true};
        }).filter(x=>x.close!==null&&x.volume!==null);
        if(points.length)return onlyLatestSession(points);
      }
      lastError=new Error("腾讯分钟K线响应中没有m1数据: "+symbol);
    }catch(e){lastError=e}
  }
  try{
    const j=await fetchJson("https://web.ifzq.gtimg.cn/appstock/app/minute/query?code="+encodeURIComponent(symbol)+"&r=0.1","https://gu.qq.com/");
    const d=j&&j.data&&j.data[symbol];
    const obj=d&&d.data;
    const arr=Array.isArray(obj)?obj:obj&&Array.isArray(obj.data)?obj.data:[];
    if(arr.length){
      let lastVol=0;
      const points=arr.map(line=>{
        const p=String(line).trim().split(/\s+/);
        const price=n(p[1]),cumulativeVol=n(p[2])||0;
        const volume=Math.max(0,cumulativeVol-lastVol);
        lastVol=cumulativeVol;
        return {time:p[0],open:price,close:price,high:price,low:price,volume,amount:Number.isFinite(price)&&volume>0?price*volume*multiplier:0,amountEstimated:true};
      }).filter(x=>x.close!==null);
      if(points.length)return onlyLatestSession(points);
    }
    throw new Error("腾讯分时接口未返回分钟数组: "+symbol);
  }catch(e){throw new Error("分钟数据暂不可用: "+(lastError&&lastError.message?lastError.message:"mkline失败")+"；minute/query: "+(e&&e.message?e.message:String(e)))}
}

async function tencentKline(symbol,period,limit) {
  const url="https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param="+encodeURIComponent(symbol+","+period+",,,"+limit+",qfq");
  const j=await fetchJson(url,"https://gu.qq.com/");
  const d=j&&j.data&&j.data[symbol];
  if(!d)throw new Error("腾讯K线无数据: "+symbol);
  const keys=period==="day"?["qfqday","day","hfqday"]:period==="week"?["qfqweek","week","hfqweek"]:period==="month"?["qfqmonth","month","hfqmonth"]:[period];
  for(const key of keys)if(Array.isArray(d[key])&&d[key].length)return parseTencentKline(d[key]);
  throw new Error("腾讯K线格式暂不支持: "+symbol+" "+period);
}
const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
function mas(a) {
  const c=a.map(x=>x.close).filter(Number.isFinite);
  return {ma5:c.length>=5?avg(c.slice(-5)):null,ma10:c.length>=10?avg(c.slice(-10)):null,ma20:c.length>=20?avg(c.slice(-20)):null};
}
const SINA_LIST_API="https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData";
const SINA_COUNT_API="https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeStockCount";
async function sinaStockPage(page,pageSize=100,expectedRows=null) {
  const params=new URLSearchParams({
    page:String(page),num:String(pageSize),sort:"symbol",asc:"1",node:"hs_a",symbol:"",_s_r_a:"page"
  });
  const url=SINA_LIST_API+"?"+params.toString();
  const text=await fetchText(url,"https://vip.stock.finance.sina.com.cn/mkt/");
  let data;
  try{data=JSON.parse(text)}catch(e){throw new Error("新浪A股列表第"+page+"页返回非JSON内容")}
  if(!Array.isArray(data))throw new Error("新浪A股列表第"+page+"页格式异常");
  const list=data.map(s=>{
    const code=String(s.code||String(s.symbol||"").replace(/^(sh|sz|bj)/i,""));
    const name=String(s.name||code);
    return {
      f12:code,f14:name,f2:n(s.trade),f3:n(s.changepercent),f4:n(s.pricechange),
      f5:n(s.volume),f6:n(s.amount),f8:n(s.turnoverratio),
      f15:n(s.high),f16:n(s.low),f17:n(s.open),f18:n(s.settlement),
      symbol:String(s.symbol||"")
    };
  }).filter(s=>/^\d{6}$/.test(s.f12));
  if(expectedRows!==null&&list.length!==expectedRows){
    throw new Error("新浪A股列表第"+page+"页行数不完整，预期"+expectedRows+"，实际"+list.length);
  }
  return list;
}
async function sinaStockPageRetry(page,pageSize,expectedRows) {
  let lastError=null;
  for(let attempt=1;attempt<=2;attempt++){
    try{return await sinaStockPage(page,pageSize,expectedRows)}
    catch(e){
      lastError=e;
      if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250));
    }
  }
  throw lastError||new Error("新浪A股列表分页失败");
}
async function allAStocks() {
  const countText=await fetchText(SINA_COUNT_API+"?node=hs_a","https://vip.stock.finance.sina.com.cn/mkt/");
  const reported=Number(String(countText).replace(/[^0-9]/g,""));
  if(!Number.isFinite(reported)||reported<1000)throw new Error("新浪A股总数接口返回异常："+String(countText).slice(0,80));
  const pageSize=100;
  const pageCount=Math.ceil(reported/pageSize);
  if(pageCount>100)throw new Error("新浪A股列表页数异常，停止采集");
  const pages=Array.from({length:pageCount},(_,i)=>i+1);
  const stocks=[],failedPages=[],failedPageErrors=[];
  // 分批并发；对行数不足或临时失败的分页自动重试一次。
  for(let start=0;start<pages.length;start+=20){
    const batchPages=pages.slice(start,start+20);
    const batch=await Promise.allSettled(batchPages.map(p=>
      sinaStockPageRetry(p,pageSize,Math.min(pageSize,reported-(p-1)*pageSize))
    ));
    batch.forEach((result,i)=>{
      if(result.status==="fulfilled")stocks.push(...result.value);
      else{
        failedPages.push(batchPages[i]);
        failedPageErrors.push({page:batchPages[i],error:errInfo(result.reason)});
      }
    });
  }
  const byCode=new Map();
  for(const s of stocks)byCode.set(s.f12,s);
  const uniqueStocks=[...byCode.values()];
  const duplicateCount=Math.max(0,stocks.length-uniqueStocks.length);
  const missingCount=Math.max(0,reported-uniqueStocks.length);
  const coveragePercent=Math.min(100,uniqueStocks.length/reported*100);
  return {
    stocks:uniqueStocks,totalReported:reported,received:stocks.length,unique:uniqueStocks.length,
    complete:failedPages.length===0&&uniqueStocks.length===reported,
    failedPages,failedPageErrors,duplicateCount,missingCount,
    provider:"新浪财经",coveragePercent,pageCount
  };
}
function boardOf(s) {
  const code=String(s.f12||"");
  if(/^(300|301)/.test(code))return "创业板";
  if(/^(688|689)/.test(code))return "科创板";
  if(/^(4|8|92)/.test(code))return "北交所";
  return "主板";
}
function isSTStock(s) {
  const name=String(s.f14||"").replace(/\s/g,"").toUpperCase();
  return /^(?:\*?ST|S\*ST)/.test(name);
}

function isAShareCode(code) {
  const c=String(code||"").padStart(6,"0");
  return /^(?:(?:000|001|002|003|300|301|600|601|603|605|688|689)\d{3}|4\d{5}|8\d{5}|92\d{4})$/.test(c);
}
function shanghaiTradeDate() {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return p.year+p.month+p.day;
}
function parseJsonOrJsonp(body) {
  const text=String(body||"").trim();
  const left=text.indexOf("("),right=text.lastIndexOf(")");
  const json=left>=0&&right>left?text.slice(left+1,right):text.replace(/;$/,"");
  return JSON.parse(json);
}
function eastmoneyTime(value) {
  if(value===null||value===undefined||value===""||value===0||value==="0")return null;
  const digits=String(Math.trunc(Number(value))).padStart(6,"0");
  if(!/^\d{6}$/.test(digits))return null;
  return digits.slice(0,2)+":"+digits.slice(2,4)+":"+digits.slice(4,6);
}
async function eastmoneyPool(endpoint,date) {
  const all=[];
  let total=null,page=0;
  for(;page<5;page++){
    const params=new URLSearchParams({ut:"7eea3edcaed734bea9cbfc24409ed989",dpt:"wz.ztzt",Pageindex:String(page),pagesize:"200",sort:"fbt:asc",date});
    const body=await fetchText("https://push2ex.eastmoney.com/"+endpoint+"?"+params.toString(),"https://quote.eastmoney.com/ztb/detail",7000);
    let payload;
    try{payload=parseJsonOrJsonp(body)}catch(e){throw new Error("东方财富"+endpoint+"返回格式异常")}
    const data=payload&&payload.data;
    if(!data){
      if(page===0)return {items:[],total:0,complete:true,date,empty:true};
      break;
    }
    const batch=Array.isArray(data.pool)?data.pool:Array.isArray(data.diff)?data.diff:[];
    total=n(data.tc??data.total)??batch.length;
    all.push(...batch);
    if(all.length>=total||batch.length<200)break;
  }
  const byCode=new Map();
  for(const item of all){
    const code=String(item.c??item.code??"").padStart(6,"0");
    if(isAShareCode(code))byCode.set(code,{...item,c:code});
  }
  return {items:[...byCode.values()],total:total??byCode.size,complete:total===null||byCode.size>=total,date,empty:all.length===0};
}
function normalizeEastmoneyStock(item,poolType) {
  const code=String(item.c||"").padStart(6,"0"),name=String(item.n||code);
  const f12=code,f14=name;
  const breakCount=n(item.zbc);
  return {
    code,name,board:boardOf({f12,f14}),isST:isSTStock({f14}),
    price:n(item.p)===null?null:n(item.p)/100,
    change:n(item.zdp),streak:n(item.lbc)??n(item.zttj&&item.zttj.days),
    streakDays:n(item.zttj&&item.zttj.days),streakCount:n(item.zttj&&item.zttj.ct),
    firstSealTime:eastmoneyTime(item.fbt),lastSealTime:eastmoneyTime(item.lbt),
    sealAmount:n(item.fund),amount:n(item.amount),turnoverRate:n(item.hs),
    breakCount,poolType,industry:item.hybk?String(item.hybk):""
  };
}
async function limitEvents() {
  const date=shanghaiTradeDate();
  const [upResult,brokenResult]=await Promise.allSettled([
    eastmoneyPool("getTopicZTPool",date),
    eastmoneyPool("getTopicZBPool",date)
  ]);
  const upRaw=upResult.status==="fulfilled"?upResult.value:null;
  const brokenRaw=brokenResult.status==="fulfilled"?brokenResult.value:null;
  const up=upRaw?upRaw.items.map(x=>normalizeEastmoneyStock(x,"limit-up")):[];
  const broken=brokenRaw?brokenRaw.items.map(x=>normalizeEastmoneyStock(x,"broken")):[];
  const byCode=new Map();
  for(const x of [...up,...broken]){
    const prev=byCode.get(x.code);
    if(!prev)byCode.set(x.code,x);
    else{
      const knownBreaks=[prev.breakCount,x.breakCount].filter(v=>v!==null);
      byCode.set(x.code,{...prev,...x,breakCount:knownBreaks.length?Math.max(...knownBreaks):null});
    }
  }
  const all=[...byCode.values()];
  const opened=all.filter(x=>(x.breakCount??0)>0||x.poolType==="broken");
  const ladderMap=new Map();
  for(const x of up)if(x.streak!==null&&x.streak>0)ladderMap.set(x.streak,(ladderMap.get(x.streak)||0)+1);
  const ladder=[...ladderMap.entries()].sort((a,b)=>a[0]-b[0]).map(([streak,count])=>({streak,count}));
  const streakAvailable=up.length>0&&up.some(x=>x.streak!==null);
  const maxStreak=ladder.length?Math.max(...ladder.map(x=>x.streak)):null;
  const brokenCount=opened.length,touchedCount=all.length;
  const limitUpOk=!!upRaw,brokenOk=!!brokenRaw;
  // 只有涨停池和炸板池都成功返回时，才计算触板总数与炸板率；
  // 任一接口失败时，不能把缺失数据当作0，也不能用不完整分母计算百分比。
  const completePools=limitUpOk&&brokenOk&&upRaw.complete&&brokenRaw.complete;
  const validTouchedCount=completePools?all.length:null;
  const breakRate=completePools&&validTouchedCount?brokenCount/validTouchedCount*100:null;
  const breakTimesKnown=all.some(x=>x.breakCount!==null);
  const breakTimes=all.reduce((sum,x)=>sum+(x.breakCount||0),0);
  return {
    ok:completePools,date,source:"东方财富涨停池 / 炸板池",
    limitUpCount:limitUpOk?up.length:null,brokenPoolCount:brokenOk?broken.length:null,firstBoardCount:streakAvailable?(ladderMap.get(1)||0):null,
    multiBoardCount:streakAvailable?up.filter(x=>x.streak!==null&&x.streak>=2).length:null,
    maxStreak,streakAvailable,
    ladder,brokenCount:brokenOk?brokenCount:null,breakRate,touchedCount:validTouchedCount,
    breakTimes:breakTimesKnown?breakTimes:null,
    limitUpStocks:up.sort((a,b)=>(b.streak||0)-(a.streak||0)||(b.sealAmount||0)-(a.sealAmount||0)),
    brokenStocks:broken.sort((a,b)=>(b.breakCount||0)-(a.breakCount||0)||(b.change||0)-(a.change||0)),
    diagnostics:{
      limitUp:{ok:limitUpOk,total:upRaw&&upRaw.total,received:up.length,error:upResult.status==="rejected"?errInfo(upResult.reason):null},
      broken:{ok:brokenOk,total:brokenRaw&&brokenRaw.total,received:broken.length,error:brokenResult.status==="rejected"?errInfo(brokenResult.reason):null}
    },
    note:"连板高度优先使用东方财富涨停池lbc字段，字段缺失时回退到zttj.days（连续涨停天数）；炸板股数按东财炸板池及涨停池zbc字段去重统计。数据源可能延迟或限流，非交易日可能无当日股池。"
  };
}

function shiftTradeDate(date,days) {
  const d=new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(4,6))-1,Number(date.slice(6,8))+days));
  return d.toISOString().slice(0,10).replace(/-/g,"");
}
function isWeekdayTradeDate(date) {
  const d=new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(4,6))-1,Number(date.slice(6,8))));
  const day=d.getUTCDay();
  return day!==0&&day!==6;
}
async function previousTradingLimitUpPool(today) {
  let lastError=null;
  for(let offset=1;offset<=14;offset++){
    const date=shiftTradeDate(today,-offset);
    if(!isWeekdayTradeDate(date))continue;
    try{
      const result=await eastmoneyPool("getTopicZTPool",date);
      if(result.items.length&&result.complete)return result;
    }catch(e){
      lastError=errInfo(e);
      break;
    }
  }
  return {items:[],total:0,complete:false,date:null,error:lastError};
}
function median(values) {
  if(!values.length)return null;
  const sorted=values.slice().sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
function previousLimitUpFeedback(previousRaw,currentEvents,stocks,today) {
  const empty={status:"unavailable",date:null,previousCount:null,matchedCount:0,coveragePercent:null,averageReturn:null,medianReturn:null,positiveRate:null,averageOpenPremium:null,streakCoveragePercent:null,promotion:[],leaders:[],laggards:[],note:"昨日涨停股历史池或今日有效行情暂不可用，不计算溢价率与晋级率。"};
  if(!previousRaw||!previousRaw.complete||!previousRaw.items||!previousRaw.items.length){
    return {...empty,error:previousRaw&&previousRaw.error||null,note:"未能取得上一交易日完整涨停池；不使用旧快照或推算值。"};
  }
  const previous=previousRaw.items.map(x=>normalizeEastmoneyStock(x,"previous-limit-up"));
  const quoteMap=new Map((stocks||[]).map(s=>[String(s.f12),s]));
  const activeToday=!!(currentEvents&&currentEvents.ok&&currentEvents.date===today&&Number(currentEvents.limitUpCount)>0);
  if(!activeToday){
    return {...empty,status:"waiting_today",date:previousRaw.date,previousCount:previous.length,streakCoveragePercent:previous.length?previous.filter(x=>x.streak!==null&&x.streak>0).length/previous.length*100:null,note:"已取得上一交易日涨停池；等待今日完整涨停事件池确认后，再计算今日溢价和晋级率，避免非交易日沿用旧行情。"};
  }
  const valid=previous.map(x=>{
    const q=quoteMap.get(x.code);
    if(!q||q.f2===null||q.f3===null)return null;
    const openPremium=q.f17!==null&&q.f18!==null&&q.f18>0?(q.f17/q.f18-1)*100:null;
    return {code:x.code,name:x.name,board:x.board,isST:x.isST,streak:x.streak,change:q.f3,price:q.f2,openPremium};
  }).filter(Boolean);
  const returns=valid.map(x=>x.change).filter(Number.isFinite);
  const openPremiums=valid.map(x=>x.openPremium).filter(Number.isFinite);
  const todayMap=new Map((currentEvents.limitUpStocks||[]).map(x=>[x.code,x]));
  const tiers=[1,2,3].map(tier=>{
    const eligible=previous.filter(x=>x.streak===tier);
    if(!eligible.length)return null;
    let known=0,promoted=0;
    for(const x of eligible){
      const now=todayMap.get(x.code);
      if(!now){known++;continue;}
      if(now.streak===null||now.streak===undefined)continue;
      known++;
      if(now.streak>=tier+1)promoted++;
    }
    return {fromBoard:tier,toBoard:tier+1,eligible:eligible.length,known,promoted,rate:known?promoted/known*100:null,coveragePercent:eligible.length?known/eligible.length*100:0};
  }).filter(Boolean);
  const sorted=valid.slice().sort((a,b)=>b.change-a.change);
  const knownStreak=previous.filter(x=>x.streak!==null&&x.streak>0).length;
  return {
    status:"available",date:previousRaw.date,previousCount:previous.length,matchedCount:valid.length,
    coveragePercent:previous.length?valid.length/previous.length*100:0,
    averageReturn:avg(returns),medianReturn:median(returns),
    positiveRate:returns.length?returns.filter(x=>x>0).length/returns.length*100:null,
    averageOpenPremium:avg(openPremiums),
    streakCoveragePercent:previous.length?knownStreak/previous.length*100:0,
    promotion:tiers,leaders:sorted.slice(0,10),laggards:sorted.slice(-10).reverse(),
    note:"今日涨幅按昨日收盘价至当前价计算；开盘溢价按今日开盘价相对昨日收盘价计算。晋级率按昨日对应连板层级、今日完整涨停池中的连续涨停天数核验；未能核验的样本单独体现在覆盖率中。"
  };
}

function hasNoPriceLimit(s) {
  return /^[NC]/i.test(String(s.f14||"").trim());
}
function stockLimitPct(s) {
  if(hasNoPriceLimit(s))return null;
  const board=boardOf(s);
  if(isSTStock(s))return board==="主板"?5:board==="北交所"?30:20;
  if(board==="创业板"||board==="科创板")return 20;
  if(board==="北交所")return 30;
  return 10;
}
function hitPriceLimit(s,direction) {
  const price=s.f2,previous=s.f18,limit=stockLimitPct(s);
  if(price===null||previous===null||previous<=0||limit===null)return false;
  const ratio=limit/100;
  const target=Math.round(previous*(direction>0?1+ratio:1-ratio)*100)/100;
  const actual=Math.round(price*100)/100;
  return actual===target && (direction>0?s.f3>0:s.f3<0);
}
async function probeOne(name,fn) {
  const started=Date.now();
  try{const v=await fn();return {source:name,ok:true,elapsedMs:Date.now()-started,rows:Array.isArray(v)?v.length:undefined}}
  catch(e){return {source:name,ok:false,elapsedMs:Date.now()-started,error:errInfo(e)}}
}
async function probe() {
  const tests=await Promise.all([
    probeOne("腾讯实时指数报价",async()=>Object.values(await tencentQuote(IDX.map(x=>x.symbol)))),
    probeOne("腾讯历史日K",()=>tencentKline("sh000001","day",5)),
    probeOne("腾讯分钟K线mkline",()=>tencentMinute("sh000001",10)),
    probeOne("新浪实时指数报价",async()=>Object.values(await sinaIndexQuote())),
    probeOne("新浪沪深京A股分页列表",async()=>{const d=await allAStocks();return d.stocks;}),
    probeOne("东方财富涨停池",async()=>{const d=await eastmoneyPool("getTopicZTPool",shanghaiTradeDate());return d.items;}),
    probeOne("东方财富炸板池",async()=>{const d=await eastmoneyPool("getTopicZBPool",shanghaiTradeDate());return d.items;})
  ]);
  return {timestamp:new Date().toISOString(),tests};
}
async function indexCharts(period) {
  const config={day:600,week:160,month:60};
  if(!Object.prototype.hasOwnProperty.call(config,period))throw new Error("无效K线周期");
  const jobs=await Promise.allSettled([getIndexQuotes(),tencentQuote(IDX.map(x=>x.symbol)),...IDX.map(x=>tencentKline(x.symbol,period,config[period]))]);
  const primary=jobs[0].status==="fulfilled"?jobs[0].value:null;
  const auxiliary=jobs[1].status==="fulfilled"?jobs[1].value:{};
  const tradeDate=shanghaiTradeDate();
  const digits=v=>String(v||"").replace(/\D/g,"").slice(0,8);
  const weekKey=v=>{
    const d=digits(v);if(d.length<8)return "";
    const date=new Date(Date.UTC(Number(d.slice(0,4)),Number(d.slice(4,6))-1,Number(d.slice(6,8))));
    date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);
  };
  const periodKey=(v,p)=>{const d=digits(v);return p==="month"?d.slice(0,6):p==="week"?weekKey(d):d.slice(0,8)};
  const indexes=IDX.map((item,i)=>{
    const raw=primary&&primary.quotes[item.symbol]||{},extra=auxiliary[item.symbol]||{},result=jobs[i+2];
    const bars=result.status==="fulfilled"?result.value:[],last=bars[bars.length-1];
    const amount=Number.isFinite(extra.f6)&&extra.f6>0?extra.f6:last&&Number.isFinite(last.amount)?last.amount:null;
    const volume=Number.isFinite(extra.f5)&&extra.f5>0?extra.f5:last&&Number.isFinite(last.volume)?last.volume:null;
    const quote={price:raw.f2??extra.f2??null,change:raw.f3??extra.f3??null,changeValue:raw.f4??extra.f4??null,
      open:raw.f17??extra.f17??null,high:raw.f15??extra.f15??null,low:raw.f16??extra.f16??null,prevClose:raw.f18??extra.f18??null,
      amount,volume,turnoverRate:null,volumeRatio:null,source:primary?primary.source:(jobs[1].status==="fulfilled"?"腾讯财经":"指数报价不可用")};
    if(last&&quote.price!==null&&periodKey(last.time,period)===periodKey(tradeDate,period)){
      last.open=Number.isFinite(quote.open)?quote.open:last.open;last.close=quote.price;
      last.high=Number.isFinite(quote.high)?Math.max(last.high??quote.high,quote.high,quote.price):Math.max(last.high??quote.price,quote.price);
      last.low=Number.isFinite(quote.low)?Math.min(last.low??quote.low,quote.low,quote.price):Math.min(last.low??quote.price,quote.price);
      if(amount!==null)last.amount=amount;if(volume!==null)last.volume=volume;last.intraday=true;
    }
    return {secid:item.secid,code:item.symbol.slice(2),name:item.name,quote,bars,
      source:result.status==="fulfilled"?"腾讯财经复权"+({day:"日K",week:"周K",month:"月K"}[period]):"K线接口暂不可用",
      error:result.status==="rejected"?errInfo(result.reason):null};
  });
  return {period,tradeDate,indexes,timestamp:new Date().toISOString(),quoteSource:primary?primary.source:jobs[1].status==="fulfilled"?"腾讯财经":"指数报价暂不可用"};
}
async function overview() {
  const jobs=await Promise.allSettled([
    getIndexQuotes(),
    allAStocks(),
    ...IDX.map(x=>tencentKline(x.symbol,"day",60)),
    limitEvents(),
    previousTradingLimitUpPool(shanghaiTradeDate())
  ]);
  const quoteResult=jobs[0].status==="fulfilled"?jobs[0].value:null;
  const universe=jobs[1].status==="fulfilled"?jobs[1].value:null;
  const stocks=universe?universe.stocks:[];
  const eventResult=jobs[6].status==="fulfilled"?jobs[6].value:null;
  const previousRaw=jobs[7].status==="fulfilled"?jobs[7].value:null;
  const previousFeedback=previousLimitUpFeedback(previousRaw,eventResult,stocks,shanghaiTradeDate());
  const tradeDate=shanghaiTradeDate();
  const dayKey=value=>String(value||"").replace(/\D/g,"").slice(0,8);
  const indexes=IDX.map((it,i)=>{
    const q=quoteResult&&quoteResult.quotes[it.symbol];
    const daily=jobs[i+2].status==="fulfilled"?jobs[i+2].value:[];
    const historical=daily.filter(x=>dayKey(x.time)&&dayKey(x.time)<tradeDate);
    const klineToday=daily.find(x=>dayKey(x.time)===tradeDate);
    const quoteOhlc=q&&[q.f17,q.f15,q.f16,q.f2].every(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v)));
    const quoteAmount=Number.isFinite(Number(q&&q.f6))&&Number(q.f6)>0?Number(q.f6):null;
    const dailyAmount=klineToday&&Number.isFinite(Number(klineToday.amount))&&Number(klineToday.amount)>0?Number(klineToday.amount):null;
    const quoteBar=quoteOhlc&&Number(q.f17)>0&&Number(q.f15)>=Math.max(Number(q.f17),Number(q.f2))&&Number(q.f16)<=Math.min(Number(q.f17),Number(q.f2))&&Number(q.f15)>=Number(q.f16)
      ?{time:tradeDate,open:Number(q.f17),close:Number(q.f2),high:Number(q.f15),low:Number(q.f16),amount:quoteAmount??dailyAmount,amountSource:quoteAmount!==null?"指数实时行情成交额":dailyAmount!==null?"当日日K接口成交额":"成交额不可用",volume:klineToday&&klineToday.volume!==null?klineToday.volume:null,source:"指数实时行情OHLC",intraday:true}
      :null;
    const currentBar=quoteBar||(klineToday?{...klineToday,amountSource:dailyAmount!==null?"当日日K接口成交额":"成交额不可用",source:"当日日K接口",intraday:true}:null);
    const barsForMa=currentBar?historical.concat(currentBar):daily;
    const dailyBars=currentBar
      ?historical.slice(-4).concat(currentBar).map(x=>({time:x.time,open:x.open,close:x.close,high:x.high,low:x.low,amount:x.amount??null,amountSource:x.amountSource||"历史日K成交额",volume:x.volume??null,source:x.source||"历史日K",intraday:!!x.intraday}))
      :daily.slice(-5).map(x=>({time:x.time,open:x.open,close:x.close,high:x.high,low:x.low,amount:x.amount??null,amountSource:"历史日K成交额",volume:x.volume??null,source:"历史日K",intraday:false}));
    return q?{code:q.f12,name:it.name,price:q.f2,change:q.f3,changeValue:q.f4,open:q.f17,high:q.f15,low:q.f16,prevClose:q.f18,amount:currentBar&&currentBar.amount!==undefined?currentBar.amount:null,volume:currentBar&&currentBar.volume!==undefined?currentBar.volume:null,turnoverRate:null,volumeRatio:null,amountSource:currentBar&&currentBar.amountSource||"指数K线成交额",...mas(barsForMa),dailyBars}:{code:it.secid,name:it.name,price:null,change:null,changeValue:null,open:null,high:null,low:null,prevClose:null,amount:null,volume:null,turnoverRate:null,volumeRatio:null,...mas(daily),dailyBars};
  });
  const quoted=stocks.filter(s=>s.f2!==null&&s.f2>0&&s.f3!==null);
  const stStocks=quoted.filter(isSTStock),nonStStocks=quoted.filter(s=>!isSTStock(s));
  const tally=a=>({
    advances:a.filter(s=>s.f3>0).length,
    declines:a.filter(s=>s.f3<0).length,
    unchanged:a.filter(s=>s.f3===0).length
  });
  const allBreadth=tally(quoted),stBreadth=tally(stStocks),nonStBreadth=tally(nonStStocks);
  let amount=0;
  for(const s of quoted)amount+=s.f6||0;
  const limitUpStocks=quoted.filter(s=>hitPriceLimit(s,1)).sort((a,b)=>(b.f6||0)-(a.f6||0));
  const limitDownStocks=quoted.filter(s=>hitPriceLimit(s,-1)).sort((a,b)=>(b.f6||0)-(a.f6||0));
  const boardNames=["主板","创业板","科创板","北交所"];
  const boardStats=boardNames.map(board=>{
    const listed=stocks.filter(s=>boardOf(s)===board);
    const valid=quoted.filter(s=>boardOf(s)===board);
    const b=tally(valid);
    return {board,listedTotal:listed.length,quoteValidCount:valid.length,advances:b.advances,declines:b.declines,unchanged:b.unchanged,amountYi:valid.reduce((sum,s)=>sum+(s.f6||0),0)/1e8,limitUp:limitUpStocks.filter(s=>boardOf(s)===board).length,limitDown:limitDownStocks.filter(s=>boardOf(s)===board).length};
  });
  const limitUpByBoard=boardNames.map(board=>({board,count:limitUpStocks.filter(s=>boardOf(s)===board).length}));
  const limitDownByBoard=boardNames.map(board=>({board,count:limitDownStocks.filter(s=>boardOf(s)===board).length}));
  const stListedTotal=stocks.filter(isSTStock).length;
  const noLimitCount=stocks.filter(hasNoPriceLimit).length;
  const sorted=quoted.slice().sort((a,b)=>(b.f3||0)-(a.f3||0));
  const diagnostics=[
    {source:"指数报价",ok:!!quoteResult,provider:quoteResult&&quoteResult.source,...(jobs[0].status==="rejected"?{error:errInfo(jobs[0].reason)}:{})},
    {source:"新浪沪深京A股列表",ok:!!universe&&universe.complete,provider:universe&&universe.provider,reported:universe&&universe.totalReported,received:universe&&universe.unique,missing:universe&&universe.missingCount,duplicates:universe&&universe.duplicateCount,pages:universe&&universe.pageCount,failedPages:universe&&universe.failedPages,failedPageErrors:universe&&universe.failedPageErrors,...(jobs[1].status==="rejected"?{error:errInfo(jobs[1].reason)}:{})},
    ...IDX.map((x,i)=>({source:x.name+"日K",ok:jobs[i+2].status==="fulfilled",...(jobs[i+2].status==="rejected"?{error:errInfo(jobs[i+2].reason)}:{rows:jobs[i+2].value.length})})),
    {source:"东方财富涨停池",ok:!!(eventResult&&eventResult.diagnostics.limitUp.ok),...(eventResult?eventResult.diagnostics.limitUp:{error:errInfo(jobs[6].reason)})},
    {source:"东方财富炸板池",ok:!!(eventResult&&eventResult.diagnostics.broken.ok),...(eventResult?eventResult.diagnostics.broken:{error:errInfo(jobs[6].reason)})},
    {source:"上一交易日涨停池",ok:!!(previousRaw&&previousRaw.complete&&previousRaw.items.length>0),date:previousRaw&&previousRaw.date,received:previousRaw&&previousRaw.items?previousRaw.items.length:0,...(previousRaw&&previousRaw.error?{error:previousRaw.error}:{})}
  ];
  const indexCount=indexes.filter(x=>x.price!==null).length;
  const completeUniverse=indexCount===4&&universe&&universe.complete&&quoted.length;
  const status=completeUniverse?"online":indexCount||quoted.length?"partial":"offline";
  return {
    status,timestamp:new Date().toISOString(),source:quoteResult&&quoteResult.source,
    indexes,limitEvents:eventResult,previousLimitUpFeedback:previousFeedback,
    market:{
      advances:allBreadth.advances,declines:allBreadth.declines,unchanged:allBreadth.unchanged,
      total:quoted.length,listedTotal:universe?universe.totalReported:0,totalReported:universe?universe.totalReported:0,
      received:universe?universe.unique:0,coveragePercent:universe?universe.coveragePercent:0,
      listCoveragePercent:universe?universe.coveragePercent:0,
      quoteCoveragePercent:universe&&universe.totalReported>0?Math.min(100,quoted.length/universe.totalReported*100):0,
      quoteValidCount:quoted.length,suspendedCount:universe?Math.max(0,universe.unique-quoted.length):0,
      stTotal:stStocks.length,stListedTotal,stAdvances:stBreadth.advances,stDeclines:stBreadth.declines,stUnchanged:stBreadth.unchanged,
      nonStTotal:nonStStocks.length,nonStAdvances:nonStBreadth.advances,nonStDeclines:nonStBreadth.declines,
      amountYi:amount/1e8,limitUp:limitUpStocks.length,limitDown:limitDownStocks.length,noLimitCount,
      limitUpByBoard,limitDownByBoard,boardStats,
      limitUpStocks:limitUpStocks.map(s=>({code:s.f12,name:s.f14,board:boardOf(s),isST:isSTStock(s),limitPct:stockLimitPct(s),change:s.f3,price:s.f2,amount:s.f6})),
      limitDownStocks:limitDownStocks.map(s=>({code:s.f12,name:s.f14,board:boardOf(s),isST:isSTStock(s),limitPct:stockLimitPct(s),change:s.f3,price:s.f2,amount:s.f6})),
      limitEstimateNote:"按板块及风险警示规则、昨收价和当前报价估算；不代表盘中曾触板记录，炸板需分钟级全市场历史数据。",
      leaders:sorted.slice(0,8),laggards:sorted.slice(-8).reverse()
    },
    universe:universe?{exchange:"沪深京A股",provider:universe.provider,totalReported:universe.totalReported,received:universe.unique,complete:universe.complete,coveragePercent:universe.coveragePercent,missingCount:universe.missingCount,duplicateCount:universe.duplicateCount,pages:universe.pageCount,failedPages:universe.failedPages,failedPageErrors:universe.failedPageErrors}:null,
    diagnostics,
    notes:{
      stockList:"新浪财经Market_Center沪深京A股列表接口（node=hs_a），按总数接口核对分页覆盖率；列表按A股节点筛选，B股及基金不纳入，ST单独统计。",
      limits:"主板ST按5%、创业板/科创板ST按20%、北交所ST按30%；非ST主板10%、创业板/科创板20%、北交所30%。按昨收价四舍五入及当前报价估算，N/C前缀无涨跌幅限制新股不计入。特殊停复牌及交易规则变化仍需核验。",
      amount:"成交额汇总仅统计成功返回且有有效报价的A股；盘中与昨日同一时刻基准尚未接入，不计算盘中同比。",
      streak:"连板高度及梯队使用东方财富涨停池lbc字段；炸板股数结合东方财富炸板池与zbc字段去重。接口异常、字段缺失或非交易日时不生成连板和炸板信号。"
    }
  };
}
async function sinaStockQuote(symbol) {
  const url="https://hq.sinajs.cn/list="+encodeURIComponent(symbol);
  const r=await fetch(url,{
    headers:{
      "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
      "Referer":"https://finance.sina.com.cn/"
    },
    signal:AbortSignal.timeout(3500)
  });
  const bytes=await r.arrayBuffer();
  if(!r.ok)throw new Error("新浪备用报价 HTTP "+r.status);
  const body=new TextDecoder("gbk").decode(bytes);
  const match=body.match(new RegExp("hq_str_"+symbol+"=\"([^\"]*)\""));
  if(!match||!match[1])throw new Error("新浪未返回该股票报价");
  const p=match[1].split(",");
  if(p.length<6)throw new Error("新浪股票报价字段不完整");
  const previous=n(p[2]),price=n(p[3]);
  const change=price!==null&&previous!==null?price-previous:null;
  const changePct=change!==null&&previous>0?change/previous*100:null;
  return {
    f12:symbol.slice(2),f14:p[0]||symbol.slice(2),f2:price,f3:changePct,f4:change,
    // 新浪备用报价不混用未确认单位的成交量字段，避免生成错误VWAP。
    f5:null,f6:null,f15:n(p[4]),f16:n(p[5]),f17:n(p[1]),f18:previous
  };
}
async function stockQuote(symbol) {
  let tencentError=null;
  if(!symbol.startsWith("bj")){
    try{
      const quotes=await tencentQuote([symbol]);
      const q=quotes[symbol];
      const name=String(q&&q.f14||"").trim();
      if(q&&q.f2!==null&&name&&!name.includes("\uFFFD")&&!/[?]{2,}/.test(name)){
        return {quote:q,source:"腾讯财经",fallbackError:null};
      }
      tencentError={message:"腾讯未返回有效现价或可识别的股票名称",code:null};
    }catch(e){tencentError=errInfo(e)}
  }else{
    tencentError={message:"腾讯公开行情暂不支持北交所代码",code:null};
  }
  try{
    const q=await sinaStockQuote(symbol);
    if(q.f2===null)throw new Error("新浪未返回有效现价");
    return {quote:q,source:"新浪财经备用",fallbackError:tencentError};
  }catch(e){
    const backupError=errInfo(e);
    throw new Error("个股报价不可用；腾讯："+(tencentError&&tencentError.message||"未返回有效报价")+"；新浪："+backupError.message);
  }
}
async function stockDetail(code) {
  const c=String(code||"").replace(/\D/g,"");
  if(c.length!==6||!isAShareCode(c))throw new Error("请输入有效的6位沪深京A股代码");
  const symbol=/^(4|8|92)/.test(c)?"bj"+c:/^(6|9)/.test(c)?"sh"+c:"sz"+c;
  const [quoteResult,minuteResult,dailyResult]=await Promise.allSettled([
    stockQuote(symbol),
    tencentMinute(symbol,240),
    tencentKline(symbol,"day",60)
  ]);
  if(quoteResult.status!=="fulfilled")throw quoteResult.reason;
  const {quote:q,source:quoteSource,fallbackError:quoteFallbackError}=quoteResult.value;
  const minute=minuteResult.status==="fulfilled"?minuteResult.value:[];
  const daily=dailyResult.status==="fulfilled"?dailyResult.value:[];
  const multiplier=volumeShareMultiplier(symbol);
  let amount=0,volumeShares=0;
  const intraday=minute.map((x,i)=>{
    const barShares=Number.isFinite(x.volume)&&x.volume>0?x.volume*multiplier:0;
    amount+=Number.isFinite(x.amount)&&x.amount>0?x.amount:0;
    volumeShares+=barShares;
    const window=minute.slice(Math.max(0,i-29),i+1);
    let amount30=0,volume30Shares=0,valid30=0;
    for(const p of window){
      if(Number.isFinite(p.amount)&&p.amount>0&&Number.isFinite(p.volume)&&p.volume>0){
        amount30+=p.amount;volume30Shares+=p.volume*multiplier;valid30++;
      }
    }
    const complete30=window.length===30&&valid30===30&&volume30Shares>0;
    return {...x,vwap:volumeShares>0?amount/volumeShares:null,vwap30:complete30?amount30/volume30Shares:null};
  });
  const last=intraday[intraday.length-1]||null;
  const quoteVolumeShares=Number.isFinite(q.f5)&&q.f5>0?q.f5*multiplier:null;
  const quoteVwap=Number.isFinite(q.f6)&&q.f6>0&&quoteVolumeShares>0?q.f6/quoteVolumeShares:null;
  const valid30=minute.slice(-30).filter(p=>Number.isFinite(p.amount)&&p.amount>0&&Number.isFinite(p.volume)&&p.volume>0).length;
  const safeName=String(q.f14||"").trim();
  const name=safeName&&!safeName.includes("\uFFFD")&&!/[?]{2,}/.test(safeName)?safeName:c;
  return {
    quote:{code:q.f12||c,name,price:q.f2,change:q.f3,open:q.f17,high:q.f15,low:q.f16},
    intraday,sessionVwap:quoteVwap??(last?last.vwap:null),
    sessionVwapSource:quoteVwap!==null?"腾讯实时成交额/成交量":last?"分钟K线典型价估算":"数据不足",
    vwap30:{value:last?last.vwap30:null,windowMinutes:30,validBars:valid30,ready:!!(last&&last.vwap30!==null),source:"分钟K线典型价×成交量估算"},
    volumeUnit:multiplier===1?"股":"手",
    mas:mas(daily),
    diagnostics:{
      quoteSource,quoteFallbackError,
      minuteAvailable:minuteResult.status==="fulfilled",
      minuteError:minuteResult.status==="rejected"?errInfo(minuteResult.reason):null,
      dailyAvailable:dailyResult.status==="fulfilled",
      dailyError:dailyResult.status==="rejected"?errInfo(dailyResult.reason):null
    },
    timestamp:new Date().toISOString()
  };
}

export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store, max-age=0");
  res.setHeader("Content-Type","application/json; charset=utf-8");
  if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
  try{
    const type=String(req.query.type||"overview");
    if(type==="probe")return res.status(200).json(await probe());
    if(type==="overview"){const d=await overview();return res.status(d.status==="online"?200:d.status==="partial"?206:503).json(d);}
    if(type==="indexQuotes"){
      const result=await getIndexQuotes(),quotes=result.quotes||{};
      const indexes=IDX.map(item=>{
        const q=quotes[item.symbol]||{};
        return {code:item.symbol.slice(2),name:item.name,price:q.f2??null,change:q.f3??null,changeValue:q.f4??null,
          open:q.f17??null,high:q.f15??null,low:q.f16??null,prevClose:q.f18??null,amount:q.f6??null,volume:q.f5??null,
          turnoverRate:null,volumeRatio:null};
      });
      return res.status(200).json({indexes,source:result.source,timestamp:new Date().toISOString()});
    }
    if(type==="indexCharts"){
      const period=String(req.query.period||"day");
      return res.status(200).json(await indexCharts(period));
    }
    if(type==="intraday"){
      const secid=String(req.query.secid||"1.000001");
      const item=IDX.find(x=>x.secid===secid);
      if(!item)return res.status(400).json({error:"无效指数代码"});
      const points=await tencentMinute(item.symbol,240);
      return res.status(200).json({secid,points,timestamp:new Date().toISOString(),source:"腾讯财经"});
    }
    if(type==="stock")return res.status(200).json(await stockDetail(req.query.code));
    return res.status(400).json({error:"未知请求类型"});
  }catch(e){return res.status(502).json({error:errInfo(e)});}
}