const EAST = "https://push2.eastmoney.com/api/qt/";
const UT = "bd1d9ddb04089700cf9c27f6f7426281";
const IDX = [
  {secid:"1.000001",name:"上证指数"},
  {secid:"0.399001",name:"深证成指"},
  {secid:"0.399006",name:"创业板指"},
  {secid:"1.000688",name:"科创50"}
];
const FIELDS = "f1,f2,f3,f4,f5,f6,f7,f8,f12,f13,f14,f15,f16,f17,f18,f124";
const FIELDS2 = "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61";
const n = v => Number.isFinite(Number(v)) ? Number(v) : null;
const rows = d => Array.isArray(d) ? d : d && typeof d === "object" ? Object.values(d) : [];
function errInfo(e) {
  return {message:e&&e.message?e.message:String(e),code:e&&e.cause&&e.cause.code?e.cause.code:null};
}
async function get(url) {
  const r = await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 QuxianRealtime/1.0","Referer":"https://quote.eastmoney.com/"}});
  if (!r.ok) throw new Error("行情源HTTP " + r.status);
  return r.json();
}
async function quote(secids) {
  const p = new URLSearchParams({fltt:"2",invt:"2",secids:secids.join(","),fields:FIELDS,ut:UT});
  const j = await get(EAST + "ulist.np/get?" + p);
  return rows(j && j.data && j.data.diff);
}
function parseKline(s) {
  const p=String(s).split(",");
  return {time:p[0],open:n(p[1]),close:n(p[2]),high:n(p[3]),low:n(p[4]),volume:n(p[5]),amount:n(p[6]),pct:n(p[8])};
}
async function kline(secid,klt,limit) {
  const p=new URLSearchParams({secid,klt:String(klt),fqt:"0",lmt:String(limit),end:"20500101",iscca:"1",fields1:"f1,f2,f3,f4,f5,f6",fields2:FIELDS2});
  const j=await get("https://push2his.eastmoney.com/api/qt/stock/kline/get?"+p);
  return j && j.data && Array.isArray(j.data.klines) ? j.data.klines.map(parseKline) : [];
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

async function probeOne(name,url,headers={}) {
  const started=Date.now();
  try {
    const r=await fetch(url,{headers,signal:AbortSignal.timeout(4500)});
    const body=await r.text();
    return {source:name,ok:r.ok,httpStatus:r.status,bytes:body.length,elapsedMs:Date.now()-started,preview:body.slice(0,220)};
  } catch(e) {
    return {source:name,ok:false,elapsedMs:Date.now()-started,error:errInfo(e)};
  }
}
async function probe() {
  const tencentQuote="https://qt.gtimg.cn/q=s_sh000001,s_sz399001,s_sz399006,s_sh000688";
  const tencentKline="https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh000001,day,,,5,qfq";
  const sinaQuote="https://hq.sinajs.cn/list=sh000001,sz399001,sz399006,sh000688";
  const sinaList="https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?node=sh_a&sort=changepercent&asc=0&page=1&num=20";
  const headers={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","Referer":"https://finance.qq.com/"};
  const results=await Promise.all([
    probeOne("腾讯实时指数报价",tencentQuote,headers),
    probeOne("腾讯历史日K",tencentKline,headers),
    probeOne("新浪实时指数报价",sinaQuote,{"User-Agent":headers["User-Agent"],"Referer":"https://finance.sina.com.cn/"}),
    probeOne("新浪A股列表",sinaList,{"User-Agent":headers["User-Agent"],"Referer":"https://vip.stock.finance.sina.com.cn/"})
  ]);
  return {timestamp:new Date().toISOString(),tests:results};
}

async function overview() {
  const stockP=new URLSearchParams({pn:"1",pz:"6000",po:"1",np:"1",fid:"f3",ut:UT,fltt:"2",invt:"2",fs:"m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048",fields:"f2,f3,f4,f5,f6,f7,f8,f12,f14,f15,f16,f17,f18"});
  const jobs=await Promise.allSettled([
    quote(IDX.map(x=>x.secid)),
    get(EAST+"clist/get?"+stockP),
    ...IDX.map(x=>kline(x.secid,101,60))
  ]);
  const qs=jobs[0].status==="fulfilled"?jobs[0].value:[];
  const sj=jobs[1].status==="fulfilled"?jobs[1].value:null;
  const stocks=rows(sj&&sj.data&&sj.data.diff).filter(x=>n(x.f2)!==null&&n(x.f3)!==null);
  const indexes=IDX.map((it,i)=>{
    const q=qs.find(x=>String(x.f12)===it.secid.split(".")[1])||qs[i];
    const daily=jobs[i+2].status==="fulfilled"?jobs[i+2].value:[];
    return q?{code:q.f12,name:it.name,price:n(q.f2),change:n(q.f3),changeValue:n(q.f4),...mas(daily)}:{code:it.secid,name:it.name,price:null,change:null,...mas(daily)};
  });
  let up=0,down=0,flat=0,amount=0,limitUp=0,limitDown=0;
  for(const s of stocks){
    const p=n(s.f3);
    if(p>0)up++;else if(p<0)down++;else flat++;
    amount+=n(s.f6)||0;
    const lim=pctLimit(s.f12,s.f14);
    if(p>=lim-.03)limitUp++;
    if(p<=-lim+.03)limitDown++;
  }
  const sort=stocks.slice().sort((a,b)=>(n(b.f3)||0)-(n(a.f3)||0));
  const diagnostics=jobs.map((j,i)=>({source:["指数报价","全市场股票列表","上证日K","深证日K","创业板日K","科创50日K"][i],ok:j.status==="fulfilled",...(j.status==="rejected"?{error:errInfo(j.reason)}:{rows:Array.isArray(j.value)?j.value.length:undefined})}));
  const status=qs.length&&stocks.length?"online":qs.length||stocks.length?"partial":"offline";
  return {
    status,timestamp:new Date().toISOString(),indexes,
    market:{advances:up,declines:down,unchanged:flat,total:stocks.length,amountYi:amount/1e8,limitUpApprox:limitUp,limitDownApprox:limitDown,leaders:sort.slice(0,8),laggards:sort.slice(-8).reverse()},
    diagnostics,
    notes:{limits:"涨跌停为按常见板块/ST幅度估算，未完整识别新股及特殊交易状态",amount:"成交额为接口返回样本汇总；没有昨日同一时刻基准，不计算盘中同比"}
  };
}
async function stockDetail(code) {
  const c=String(code||"").replace(/\D/g,"");
  if(c.length!==6)throw new Error("请输入6位A股代码");
  const secid=(/^(5|6|9)/.test(c)?"1.":"0.")+c;
  const a=await Promise.all([quote([secid]),kline(secid,1,260),kline(secid,101,60)]);
  const q=a[0][0];if(!q)throw new Error("未找到该股票行情");
  let amount=0,volume=0;
  const intraday=a[1].map(x=>{amount+=x.amount||0;volume+=x.volume||0;return {...x,vwap:volume>0?amount/(volume*100):null};});
  return {quote:{code:q.f12,name:q.f14,price:n(q.f2),change:n(q.f3),open:n(q.f17),high:n(q.f15),low:n(q.f16)},intraday,mas:mas(a[2]),timestamp:new Date().toISOString()};
}
export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Content-Type","application/json; charset=utf-8");
  if(req.method!=="GET")return res.status(405).json({error:"Method not allowed"});
  try {
    const type=String(req.query.type||"overview");
    if(type==="probe")return res.status(200).json(await probe());
    if(type==="overview"){const d=await overview();return res.status(d.status==="online"?200:d.status==="partial"?206:503).json(d);}
    if(type==="intraday"){
      const secid=String(req.query.secid||"1.000001");
      if(!/^[01]\.\d{6}$/.test(secid))return res.status(400).json({error:"无效指数代码"});
      return res.status(200).json({secid,points:await kline(secid,1,260),timestamp:new Date().toISOString()});
    }
    if(type==="stock")return res.status(200).json(await stockDetail(req.query.code));
    return res.status(400).json({error:"未知请求类型"});
  } catch(e) {return res.status(502).json({error:errInfo(e)});}
}