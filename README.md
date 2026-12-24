# 曲线超哥｜A股实时盯盘系统

免费静态前端 + Vercel Serverless API 的实时行情看板。

## 功能
- 上证指数、深证成指、创业板指、科创50行情
- 指数5/10/20日均线与1分钟分时图
- 市场涨跌家数、成交额汇总、涨跌幅榜
- 涨跌停数量按常见板块幅度估算
- 个股代码查询、分钟价格与VWAP均价线
- 作者观点、量化观察、AI独立判断分开展示

## 数据源与限制
行情通过服务端API代理请求东方财富公开行情接口（push2 / push2his）。
页面每30秒轮询；不代表交易所逐笔实时，也不保证数据源没有延迟、限流或中断。
涨跌停数量按常见板块/ST幅度估算，未完整识别新股及特殊交易状态。
成交额为接口返回股票样本汇总；没有昨日同一时刻可靠基准，因此不显示盘中同比。
指数均线是盘中观察值，收盘前不视为收盘确认。

本项目仅用于行情展示和策略研究，不构成投资建议，不连接券商，不自动下单。

## 免费部署到 Vercel
1. 登录 https://vercel.com/
2. 选择 Add New → Project → Import Git Repository。
3. 选择 `309224731/quxian-realtime-dashboard`。
4. Framework Preset 选择 Other。
5. Build Command 留空，Output Directory 留空，Install Command 留空。
6. 点击 Deploy。
7. 部署完成后使用 Vercel 提供的 `*.vercel.app` 免费网址。

不需要环境变量，不需要购买域名。