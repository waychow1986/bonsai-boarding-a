# 盆栽寄养

苗圃的盆栽寄养服务：客户把盆栽寄放在苗圃，按天付养护费，到期取回。本仓库是业务核心模块（Node.js，ES 模块，不依赖第三方包）。

## 已有功能

- `src/orders.mjs`：寄养单的登记与查询（`createOrder`、`findOrder`、`listOrders`），数据存在调用方传入的存储对象里（`createStore()`）。

## 寄养单的数据

```js
{
  id: 'JY26QS0001',          // 寄养单号
  nursery: 'QS',             // 苗圃代码
  orderedOn: '2026-04-01',   // 下单日期
  checkIn: '2026-04-02',     // 进园日
  pickupDate: '2026-04-20',  // 约定取回日
  checkOut: null,            // 出园日，取走前为 null
  pots: [{ diameterCm: 32, dailyPrice: 4.5 }]  // 每盆的盆径（厘米）和日单价（元，两位小数）
}
```

日期一律是 `YYYY-MM-DD` 字符串，按苗圃所在地的日历日，不含时刻。

## 测试

```
npm test        # 即 node --test tests/，几秒内完成
```
