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
async function fetchText(url, referer) {
  const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","Referer":referer||"https://finance.qq.com/"},signal:AbortSignal.timeout(3500)});
  const body=await r.text();
  if(!r.ok)throw new Error("HTTP "+r.status+" from "+new URL(url).hostname);
  return body;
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
    if(p.length<6)continue;
    const price=n(p[3]),change=n(p[4]),pct=n(p[5]);
    const prev=price!==null&&change!==null?price-change:null;
    out[m[1]]={f12:code,f14:p[1]||code,f2:price,f3:pct,f4:change,f5:n(p[6]),f6:n(p[8]),f15:n(p[10]),f16:n(p[11]),f17:n(p[12]),f18:prev};
  }
  return out;
}
async function tencentQuote(symbols) {
  const body=await fetchText("https://qt.gtimg.cn/q="+symbols.join(","),"https://gu.qq.com/");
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
        const points=arr.map(p=>({time:p[0],open:n(p[1]),close:n(p[2]),high:n(p[3]),low:n(p[4]),volume:n(p[5]),amount:n(p[6])})).filter(x=>x.close!==null);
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
      let lastVol=0,lastAmount=0;
      const points=arr.map(line=>{
        const p=String(line).trim().split(/\s+/);
        const vol=n(p[2])||0,amount=n(p[3])||0;
        const point={time:p[0],open:n(p[1]),close:n(p[1]),high:n(p[1]),low:n(p[1]),volume:Math.max(0,vol-lastVol),amount:Math.max(0,amount-lastAmount)};
        lastVol=vol;lastAmount=amount;return point;
      }).filter(x=>x.close!==null);
      if(points.length)return points;
    }
    throw new Error("腾讯分时接口未返回分钟数组: "+symbol);
  }catch(e){throw new Error("分钟数据暂不可用: "+(lastError&&lastError.message?lastError.message:"mkline失败")+"；minute/query: "+(e&&e.message?e.message:String(e)))}
}

async function tencentKline(symbol,period,limit) {
  const url="https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param="+encodeURIComponent(symbol+","+period+",,,"+limit+",qfq");
  const j=await fetchJson(url,"https://gu.qq.com/");
  const d=j&&j.data&&j.data[symbol];
  if(!d)throw new Error("腾讯K线无数据: "+symbol);
  const keys=period==="day"?["qfqday","day","hfqday"]:["m1","m5"];
  for(const key of keys)if(Array.isArray(d[key])&&d[key].length)return parseTencentKline(d[key]);
  throw new Error("腾讯K线格式暂不支持: "+symbol+" "+period);
}
const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
function mas(a) {
  const c=a.map(x=>x.close).filter(Number.isFinite);
  return {ma5:c.length>=5?avg(c.slice(-5)):null,ma10:c.length>=10?avg(c.slice(-10)):null,ma20:c.length>=20?avg(c.slice(-20)):null};
}
function pctLimit(code,name) {
  const s=String(name||"").toUpperCase(),c=String(code||"");
  if(s.includes("ST")||s.includes("退")) return 5;
  if(/^(300|301|688|689)/.test(c)) return 20;
  if(/^(4|8|92)/.test(c)) return 30;
  return 10;
}
const EASTMONEY_FS="m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048";
const EASTMONEY_FIELDS="f2,f3,f4,f5,f6,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,f20,f21";
const EASTMONEY_HOSTS=["push2.eastmoney.com","82.push2.eastmoney.com","push2delay.eastmoney.com"];
async function eastmoneyStockPage(page,pageSize=100,preferredHost=null) {
  const p=new URLSearchParams({
    pn:String(page),pz:String(pageSize),po:"1",np:"1",fltt:"2",invt:"2",fid:"f3",
    fs:EASTMONEY_FS,fields:EASTMONEY_FIELDS,ut:"bd1d9ddb04089700cf9c27f6f7426281"
  });
  const hosts=preferredHost?[preferredHost,...EASTMONEY_HOSTS.filter(h=>h!==preferredHost)]:EASTMONEY_HOSTS;
  let lastError=null;
  for(const host of hosts){
    try{
      const j=await fetchJson("https://"+host+"/api/qt/clist/get?"+p.toString(),"https://quote.eastmoney.com/");
      const d=j&&j.data;
      if(!d||d.diff===undefined||d.diff===null)throw new Error(host+" 返回缺少data.diff");
      const list=rows(d.diff).map(s=>({
        f12:String(s.f12||""),f13:n(s.f13),f14:String(s.f14||s.f12||""),
        f2:n(s.f2),f3:n(s.f3),f4:n(s.f4),f5:n(s.f5),f6:n(s.f6),
        f8:n(s.f8),f15:n(s.f15),f16:n(s.f16),f17:n(s.f17),f18:n(s.f18)
      })).filter(s=>/^\d{6}$/.test(s.f12));
      if(n(d.total)>0&&list.length===0)throw new Error(host+" 返回空股票列表");
      return {totalReported:n(d.total),rows:list,host};
    }catch(e){lastError=e}
  }
  throw new Error("东方财富主站及备用节点均不可用："+(lastError&&lastError.message?lastError.message:"未知错误"));
}
async function allAStocks() {
  // clist接口单页实际条数上限为100，按页码完整遍历，避免误把首屏当全市场。
  const pageSize=100;
  const first=await eastmoneyStockPage(1,pageSize);
  const reported=first.totalReported!==null?Math.max(first.totalReported,first.rows.length):null;
  const pageCount=reported!==null?Math.max(1,Math.ceil(reported/pageSize)):1;
  if(pageCount>100)throw new Error("A股列表页数异常，停止采集以避免错误统计");
  const rest=[];
  const failedPages=[];
  for(let start=2;start<=pageCount;start+=10){
    const end=Math.min(pageCount,start+9);
    const batch=await Promise.allSettled(
      Array.from({length:end-start+1},(_,i)=>eastmoneyStockPage(start+i,pageSize,first.host))
    );
    batch.forEach((x,i)=>{
      if(x.status==="fulfilled")rest.push(x.value);
      else failedPages.push(start+i);
    });
  }
  const merged=[...first.rows,...rest.flatMap(x=>x.rows)];
  const byCode=new Map();
  for(const s of merged)byCode.set(s.f12,s);
  const stocks=[...byCode.values()];
  return {
    stocks,totalReported:reported,received:merged.length,unique:stocks.length,
    complete:failedPages.length===0&&reported!==null&&reported>0&&stocks.length>=reported,
    failedPages,host:first.host,
    coveragePercent:reported!==null&&reported>0?Math.min(100,stocks.length/reported*100):null,
    pageCount
  };
}
function isSTStock(s) {
  return /\bST\b|\*ST/i.test(String(s.f14||"").replace(/\s/g,""));
}
function hasNoPriceLimit(s) {
  return /^[NC]/i.test(String(s.f14||"").trim());
}
function stockLimitPct(s) {
  const code=String(s.f12||""),name=String(s.f14||"").toUpperCase();
  if(isSTStock(s))return 5;
  if(/^(300|301|688|689)/.test(code))return 20;
  if(/^(4|8|92)/.test(code))return 30;
  return 10;
}
function hitPriceLimit(s,direction) {
  const price=s.f2,previous=s.f18;
  if(price===null||previous===null||previous<=0||hasNoPriceLimit(s))return false;
  const ratio=stockLimitPct(s)/100;
  const target=Math.round(previous*(direction>0?1+ratio:1-ratio)*100)/100;
  return Math.abs(price-target)<=0.011 && (direction>0?s.f3>0:s.f3<0);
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
    probeOne("东方财富沪深北A股分页列表",async()=>{const d=await allAStocks();return d.stocks;})
  ]);
  return {timestamp:new Date().toISOString(),tests};
}
async function overview() {
  const jobs=await Promise.allSettled([
    getIndexQuotes(),
    allAStocks(),
    ...IDX.map(x=>tencentKline(x.symbol,"day",60))
  ]);
  const quoteResult=jobs[0].status==="fulfilled"?jobs[0].value:null;
  const universe=jobs[1].status==="fulfilled"?jobs[1].value:null;
  const stocks=universe?universe.stocks:[];
  const indexes=IDX.map((it,i)=>{
    const q=quoteResult&&quoteResult.quotes[it.symbol];
    const daily=jobs[i+2].status==="fulfilled"?jobs[i+2].value:[];
    return q?{code:q.f12,name:it.name,price:q.f2,change:q.f3,changeValue:q.f4,...mas(daily)}:{code:it.secid,name:it.name,price:null,change:null,changeValue:null,...mas(daily)};
  });
  const quoted=stocks.filter(s=>s.f2!==null&&s.f3!==null);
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
  const sorted=quoted.slice().sort((a,b)=>(b.f3||0)-(a.f3||0));
  const diagnostics=[
    {source:"指数报价",ok:!!quoteResult,provider:quoteResult&&quoteResult.source,...(jobs[0].status==="rejected"?{error:errInfo(jobs[0].reason)}:{})},
    {source:"东方财富沪深北A股列表",ok:!!universe&&universe.complete,provider:universe&&universe.host,reported:universe&&universe.totalReported,received:universe&&universe.unique,pages:universe&&universe.pageCount,failedPages:universe&&universe.failedPages,...(jobs[1].status==="rejected"?{error:errInfo(jobs[1].reason)}:{})},
    ...IDX.map((x,i)=>({source:x.name+"日K",ok:jobs[i+2].status==="fulfilled",...(jobs[i+2].status==="rejected"?{error:errInfo(jobs[i+2].reason)}:{rows:jobs[i+2].value.length})}))
  ];
  const indexCount=indexes.filter(x=>x.price!==null).length;
  const completeUniverse=indexCount===4&&universe&&universe.complete&&quoted.length;
  const status=completeUniverse?(universe.host==="push2delay.eastmoney.com"?"delayed":"online"):indexCount||quoted.length?"partial":"offline";
  return {
    status,timestamp:new Date().toISOString(),source:quoteResult&&quoteResult.source,
    indexes,
    market:{
      advances:allBreadth.advances,declines:allBreadth.declines,unchanged:allBreadth.unchanged,
      total:quoted.length,listedTotal:universe?universe.unique:0,totalReported:universe?universe.totalReported:0,
      received:universe?universe.unique:0,coveragePercent:universe?universe.coveragePercent:0,
      quoteValidCount:quoted.length,suspendedCount:universe?Math.max(0,universe.unique-quoted.length):0,
      stTotal:stStocks.length,stAdvances:stBreadth.advances,stDeclines:stBreadth.declines,stUnchanged:stBreadth.unchanged,
      nonStTotal:nonStStocks.length,nonStAdvances:nonStBreadth.advances,nonStDeclines:nonStBreadth.declines,
      amountYi:amount/1e8,limitUp:limitUpStocks.length,limitDown:limitDownStocks.length,
      limitUpStocks:limitUpStocks.slice(0,20).map(s=>({code:s.f12,name:s.f14,change:s.f3,price:s.f2,amount:s.f6})),
      limitDownStocks:limitDownStocks.slice(0,20).map(s=>({code:s.f12,name:s.f14,change:s.f3,price:s.f2,amount:s.f6})),
      leaders:sorted.slice(0,8),laggards:sorted.slice(-8).reverse()
    },
    universe:universe?{exchange:"沪深北A股",provider:universe.host,delayed:universe.host==="push2delay.eastmoney.com",totalReported:universe.totalReported,received:universe.unique,complete:universe.complete,coveragePercent:universe.coveragePercent,pages:universe.pageCount,failedPages:universe.failedPages}:null,
    diagnostics,
    notes:{
      stockList:"东方财富沪深A股、创业板、科创板及北交所A股分页列表；按接口total核对覆盖率，B股及基金不在股票类型筛选内，ST单独统计。",
      limits:"按ST 5%、主板10%、创业板/科创板20%、北交所30%及昨收价四舍五入计算；N/C前缀无涨跌幅限制新股不计入涨跌停。特殊停复牌、风险警示及交易规则变化仍需核验。",
      amount:"成交额汇总仅统计成功返回且有有效报价的A股；盘中与昨日同一时刻基准尚未接入，不计算盘中同比。",
      streak:"连板高度需要逐股历史日K及每日涨跌停规则核验，本接口不直接推断连板。"
    }
  };
}
async function stockDetail(code) {
  const c=String(code||"").replace(/\D/g,"");
  if(c.length!==6)throw new Error("请输入6位A股代码");
  const symbol=/^(6|9)/.test(c)?"sh"+c:"sz"+c;
  const [quotes,minute,daily]=await Promise.all([
    tencentQuote([symbol]),
    tencentMinute(symbol,240),
    tencentKline(symbol,"day",60)
  ]);
  const q=quotes[symbol];if(!q)throw new Error("腾讯行情未返回该股票");
  let amount=0,volume=0;
  const intraday=minute.map(x=>{amount+=x.amount||0;volume+=x.volume||0;return {...x,vwap:volume>0?amount/(volume*100):null};});
  return {quote:{code:q.f12,name:q.f14,price:q.f2,change:q.f3,open:q.f17,high:q.f15,low:q.f16},intraday,mas:mas(daily),timestamp:new Date().toISOString()};
}
export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store, max-age=0");
  res.setHeader("Content-Type","application/json; charset=utf-8");
  if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
  try{
    const type=String(req.query.type||"overview");
    if(type==="probe")return res.status(200).json(await probe());
    if(type==="overview"){const d=await overview();return res.status(d.status==="online"||d.status==="delayed"?200:d.status==="partial"?206:503).json(d);}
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