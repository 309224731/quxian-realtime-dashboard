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
    if(!/^\\d{8}/.test(stamp))return points;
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
        const p=String(line).trim().split(/\\s+/);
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
async function sinaStockList() {
  const p=new URLSearchParams({node:"hs_a",sort:"changepercent",asc:"0",page:"1",num:"5000"});
  const data=await fetchJson("https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?"+p,"https://vip.stock.finance.sina.com.cn/");
  if(!Array.isArray(data))throw new Error("新浪股票列表格式异常");
  return data.map(s=>({
    f12:s.code||String(s.symbol||"").slice(-6),f14:s.name||s.code,
    f2:n(s.trade),f3:n(s.changepercent),f4:n(s.pricechange),
    f5:n(s.volume),f6:n(s.amount),f15:n(s.high),f16:n(s.low),
    f17:n(s.open),f18:n(s.settlement)
  })).filter(s=>s.f2!==null&&s.f3!==null);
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
    probeOne("新浪A股列表",()=>sinaStockList())
  ]);
  return {timestamp:new Date().toISOString(),tests};
}
async function overview() {
  const jobs=await Promise.allSettled([
    getIndexQuotes(),
    sinaStockList(),
    ...IDX.map(x=>tencentKline(x.symbol,"day",60))
  ]);
  const quoteResult=jobs[0].status==="fulfilled"?jobs[0].value:null;
  const stocks=jobs[1].status==="fulfilled"?jobs[1].value:[];
  const indexes=IDX.map((it,i)=>{
    const q=quoteResult&&quoteResult.quotes[it.symbol];
    const daily=jobs[i+2].status==="fulfilled"?jobs[i+2].value:[];
    return q?{code:q.f12,name:it.name,price:q.f2,change:q.f3,changeValue:q.f4,...mas(daily)}:{code:it.secid,name:it.name,price:null,change:null,changeValue:null,...mas(daily)};
  });
  let up=0,down=0,flat=0,amount=0,limitUp=0,limitDown=0;
  for(const s of stocks){
    if(s.f3>0)up++;else if(s.f3<0)down++;else flat++;
    amount+=s.f6||0;
    const lim=pctLimit(s.f12,s.f14);
    if(s.f3>=lim-.03)limitUp++;
    if(s.f3<=-lim+.03)limitDown++;
  }
  const sorted=stocks.slice().sort((a,b)=>(b.f3||0)-(a.f3||0));
  const diagnostics=[
    {source:"指数报价",ok:!!quoteResult,provider:quoteResult&&quoteResult.source,...(jobs[0].status==="rejected"?{error:errInfo(jobs[0].reason)}:{})},
    {source:"新浪A股列表",ok:jobs[1].status==="fulfilled",sampleCount:stocks.length,...(jobs[1].status==="rejected"?{error:errInfo(jobs[1].reason)}:{})},
    ...IDX.map((x,i)=>({source:x.name+"日K",ok:jobs[i+2].status==="fulfilled",...(jobs[i+2].status==="rejected"?{error:errInfo(jobs[i+2].reason)}:{rows:jobs[i+2].value.length})}))
  ];
  const indexCount=indexes.filter(x=>x.price!==null).length;
  const status=indexCount===4&&stocks.length?"online":indexCount||stocks.length?"partial":"offline";
  return {
    status,timestamp:new Date().toISOString(),source:quoteResult&&quoteResult.source,
    indexes,
    market:{advances:up,declines:down,unchanged:flat,total:stocks.length,amountYi:amount/1e8,limitUpApprox:limitUp,limitDownApprox:limitDown,leaders:sorted.slice(0,8),laggards:sorted.slice(-8).reverse()},
    diagnostics,
    notes:{stockList:"新浪 hs_a 列表接口返回样本；以实际返回条数为统计范围，不冒充全市场总数",limits:"涨跌停为按常见板块/ST幅度估算，未完整识别新股及特殊交易状态",amount:"成交额为当前返回股票样本汇总；没有昨日同一时刻基准，不计算盘中同比"}
  };
}
async function stockDetail(code) {
  const c=String(code||"").replace(/\\D/g,"");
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
    if(type==="overview"){const d=await overview();return res.status(d.status==="online"?200:d.status==="partial"?206:503).json(d);}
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