# AC1-AC3 操作记录（2026-12-28T12:34:25.898Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）

测试苗圃 TV5JAB（造数入口 POST /api/test/orders 建单）
- 建单 AC1 JY27TV5JAB01：进园 2027-03-03，约定取回 2027-03-10，盆 [{"diameterCm":"40","dailyPrice":"6.35"},{"diameterCm":"25","dailyPrice":"3.15"}]
- 建单 AC2 JY27TV5JAB02：进园 2027-03-03，约定取回 2027-03-10，盆 [{"diameterCm":"40","dailyPrice":"4.00"},{"diameterCm":"39","dailyPrice":"4.00"}]
- 建单 AC3a JY27TV5JAB03：进园 2027-03-03，约定取回 2027-03-10，盆 [{"diameterCm":"40","dailyPrice":"4.00"},{"diameterCm":"25","dailyPrice":"2.00"}]
- 建单 AC3b JY27TV5JAB04：进园 2027-03-03，约定取回 2027-03-10，盆 [{"diameterCm":"40","dailyPrice":"4.00"},{"diameterCm":"25","dailyPrice":"2.00"}]
- 以前台 test-verify-qiantai 登录，业务时钟 2027-03-10

## AC1 JY27TV5JAB01
- 截图：AC1-AC3/AC1-1-detail.png
- 登记出园页填出园日 2027-03-10，点“重新计算”
- 截图：AC1-AC3/AC1-2-preview.png
- 点“确认出园并结算”，到达 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders/JY27TV5JAB01/settlement
- 截图：AC1-AC3/AC1-3-settlement.png
- 截图：AC1-AC3/AC1-4-settlement-daily.png
- 结算页文字：
```
苗圃寄养
寄养单
前台核验前台（test-verify-qiantai）退出
寄养单 › JY27TV5JAB01 › 出园结算
出园结算 · JY27TV5JAB01 已结束
进园 2027-03-03 · 约定取回 2027-03-10 · 出园 2027-03-10
返回单子详情
已登记出园并结算（出园日 2027-03-10），单子已结束。
逐盆明细
盆	盆径	日单价（元）	倍率	普通养护日	加价养护日（×2）	保底补足	金额（元，不取整）
第 1 盆	40 厘米	6.35	×1.5（大盆）	7 天 × 9.525	—	—	66.675
第 2 盆	25 厘米	3.15	×1	7 天 × 3.15	—	—	22.05
逐盆金额相加	88.725
养护日 7 个（2027-03-03 进园当天不计，2027-03-10 出园当天计），其中加价 0 天；逐盆相加 88.725 元，四舍五入到角
合计 88.7 元
养护日与加价日
养护日	天数	计费
2027-03-04 至 2027-03-10	7 天	普通

展开每日明细（7 行）

日期	类型	第 1 盆（元）	第 2 盆（元）
2027-03-04 周四		9.525	3.15
2027-03-05 周五		9.525	3.15
2027-03-06 周六		9.525	3.15
2027-03-07 周日		9.525	3.15
2027-03-08 周一		9.525	3.15
2027-03-09 周二		9.525	3.15
2027-03-10 周三		9.525	3.15

加价日：处于代管或待处置的养护日，日单价 ×2，再乘大盆倍率。节假日照常计费。

结算确认后不能撤销或修改。
```
- GET /api/v1/orders/JY27TV5JAB01/settlement → 200

```json
{
 "settlement": {
  "kind": "checkout",
  "pots": [
   {
    "seq": 1,
    "amount": "66.675",
    "normal": {
     "days": 7,
     "unitPrice": "9.525"
    },
    "isLarge": true,
    "dailyPrice": "6.35",
    "diameterCm": "40",
    "multiplier": "1.5",
    "minimumFill": {
     "days": 0,
     "unitPrice": "9.525"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "19.05"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "19.05"
    }
   },
   {
    "seq": 2,
    "amount": "22.05",
    "normal": {
     "days": 7,
     "unitPrice": "3.15"
    },
    "isLarge": false,
    "dailyPrice": "3.15",
    "diameterCm": "25",
    "multiplier": "1",
    "minimumFill": {
     "days": 0,
     "unitPrice": "3.15"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "6.30"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "6.30"
    }
   }
  ],
  "daily": [
   {
    "date": "2027-03-04",
    "type": "normal",
    "amounts": [
     "9.525",
     "3.15"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-05",
    "type": "normal",
    "amounts": [
     "9.525",
     "3.15"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-06",
    "type": "normal",
    "amounts": [
     "9.525",
     "3.15"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-07",
    "type": "normal",
    "amounts": [
     "9.525",
     "3.15"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-08",
    "type": "normal",
    "amounts": [
     "9.525",
     "3.15"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-09",
    "type": "normal",
    "amounts": [
     "9.525",
     "3.15"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-10",
    "type": "normal",
    "amounts": [
     "9.525",
     "3.15"
    ],
    "fillIndex": null
   }
  ],
  "total": "88.7",
  "ranges": [
   {
    "to": "2027-03-10",
    "days": 7,
    "from": "2027-03-04",
    "type": "normal"
   }
  ],
  "checkIn": "2027-03-03",
  "orderId": "JY27TV5JAB01",
  "potsSum": "88.725",
  "careDays": 7,
  "checkOut": "2027-03-10",
  "pickupDate": "2027-03-10",
  "surchargeDays": 0,
  "minimumFillDays": 0
 }
}
```


## AC2 JY27TV5JAB02
- 截图：AC1-AC3/AC2-1-detail.png
- 登记出园页填出园日 2027-03-10，点“重新计算”
- 截图：AC1-AC3/AC2-2-preview.png
- 点“确认出园并结算”，到达 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders/JY27TV5JAB02/settlement
- 截图：AC1-AC3/AC2-3-settlement.png
- 截图：AC1-AC3/AC2-4-settlement-daily.png
- 结算页文字：
```
苗圃寄养
寄养单
前台核验前台（test-verify-qiantai）退出
寄养单 › JY27TV5JAB02 › 出园结算
出园结算 · JY27TV5JAB02 已结束
进园 2027-03-03 · 约定取回 2027-03-10 · 出园 2027-03-10
返回单子详情
已登记出园并结算（出园日 2027-03-10），单子已结束。
逐盆明细
盆	盆径	日单价（元）	倍率	普通养护日	加价养护日（×2）	保底补足	金额（元，不取整）
第 1 盆	40 厘米	4.00	×1.5（大盆）	7 天 × 6.00	—	—	42.00
第 2 盆	39 厘米	4.00	×1	7 天 × 4.00	—	—	28.00
逐盆金额相加	70.00
养护日 7 个（2027-03-03 进园当天不计，2027-03-10 出园当天计），其中加价 0 天；逐盆相加 70.00 元，四舍五入到角
合计 70.0 元
养护日与加价日
养护日	天数	计费
2027-03-04 至 2027-03-10	7 天	普通

展开每日明细（7 行）

日期	类型	第 1 盆（元）	第 2 盆（元）
2027-03-04 周四		6.00	4.00
2027-03-05 周五		6.00	4.00
2027-03-06 周六		6.00	4.00
2027-03-07 周日		6.00	4.00
2027-03-08 周一		6.00	4.00
2027-03-09 周二		6.00	4.00
2027-03-10 周三		6.00	4.00

加价日：处于代管或待处置的养护日，日单价 ×2，再乘大盆倍率。节假日照常计费。

结算确认后不能撤销或修改。
```
- GET /api/v1/orders/JY27TV5JAB02/settlement → 200

```json
{
 "settlement": {
  "kind": "checkout",
  "pots": [
   {
    "seq": 1,
    "amount": "42.00",
    "normal": {
     "days": 7,
     "unitPrice": "6.00"
    },
    "isLarge": true,
    "dailyPrice": "4.00",
    "diameterCm": "40",
    "multiplier": "1.5",
    "minimumFill": {
     "days": 0,
     "unitPrice": "6.00"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "12.00"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "12.00"
    }
   },
   {
    "seq": 2,
    "amount": "28.00",
    "normal": {
     "days": 7,
     "unitPrice": "4.00"
    },
    "isLarge": false,
    "dailyPrice": "4.00",
    "diameterCm": "39",
    "multiplier": "1",
    "minimumFill": {
     "days": 0,
     "unitPrice": "4.00"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "8.00"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "8.00"
    }
   }
  ],
  "daily": [
   {
    "date": "2027-03-04",
    "type": "normal",
    "amounts": [
     "6.00",
     "4.00"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-05",
    "type": "normal",
    "amounts": [
     "6.00",
     "4.00"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-06",
    "type": "normal",
    "amounts": [
     "6.00",
     "4.00"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-07",
    "type": "normal",
    "amounts": [
     "6.00",
     "4.00"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-08",
    "type": "normal",
    "amounts": [
     "6.00",
     "4.00"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-09",
    "type": "normal",
    "amounts": [
     "6.00",
     "4.00"
    ],
    "fillIndex": null
   },
   {
    "date": "2027-03-10",
    "type": "normal",
    "amounts": [
     "6.00",
     "4.00"
    ],
    "fillIndex": null
   }
  ],
  "total": "70.0",
  "ranges": [
   {
    "to": "2027-03-10",
    "days": 7,
    "from": "2027-03-04",
    "type": "normal"
   }
  ],
  "checkIn": "2027-03-03",
  "orderId": "JY27TV5JAB02",
  "potsSum": "70.00",
  "careDays": 7,
  "checkOut": "2027-03-10",
  "pickupDate": "2027-03-10",
  "surchargeDays": 0,
  "minimumFillDays": 0
 }
}
```


## AC3a JY27TV5JAB03
- 截图：AC1-AC3/AC3a-1-detail.png
- 登记出园页填出园日 2027-03-04，点“重新计算”
- 截图：AC1-AC3/AC3a-2-preview.png
- 点“确认出园并结算”，到达 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders/JY27TV5JAB03/settlement
- 截图：AC1-AC3/AC3a-3-settlement.png
- 截图：AC1-AC3/AC3a-4-settlement-daily.png
- 结算页文字：
```
苗圃寄养
寄养单
前台核验前台（test-verify-qiantai）退出
寄养单 › JY27TV5JAB03 › 出园结算
出园结算 · JY27TV5JAB03 已结束
进园 2027-03-03 · 约定取回 2027-03-10 · 出园 2027-03-04
返回单子详情
已登记出园并结算（出园日 2027-03-04），单子已结束。
逐盆明细
盆	盆径	日单价（元）	倍率	普通养护日	加价养护日（×2）	保底补足	金额（元，不取整）
第 1 盆	40 厘米	4.00	×1.5（大盆）	1 天 × 6.00	—	2 天 × 6.00	18.00
第 2 盆	25 厘米	2.00	×1	1 天 × 2.00	—	2 天 × 2.00	6.00
逐盆金额相加	24.00
养护日 1 个（2027-03-03 进园当天不计，2027-03-04 出园当天计），保底补足 2 个，其中加价 0 天；逐盆相加 24.00 元，四舍五入到角
合计 24.0 元
养护日与加价日
养护日	天数	计费
2027-03-04	1 天	普通
保底补足	2 天	整单不足 3 个养护日，按 3 个计，补足的天不加价

展开每日明细（3 行）

日期	类型	第 1 盆（元）	第 2 盆（元）
2027-03-04 周四		6.00	2.00
保底补足第 1 天	保底	6.00	2.00
保底补足第 2 天	保底	6.00	2.00

加价日：处于代管或待处置的养护日，日单价 ×2，再乘大盆倍率。节假日照常计费。

结算确认后不能撤销或修改。
```
- GET /api/v1/orders/JY27TV5JAB03/settlement → 200

```json
{
 "settlement": {
  "kind": "checkout",
  "pots": [
   {
    "seq": 1,
    "amount": "18.00",
    "normal": {
     "days": 1,
     "unitPrice": "6.00"
    },
    "isLarge": true,
    "dailyPrice": "4.00",
    "diameterCm": "40",
    "multiplier": "1.5",
    "minimumFill": {
     "days": 2,
     "unitPrice": "6.00"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "12.00"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "12.00"
    }
   },
   {
    "seq": 2,
    "amount": "6.00",
    "normal": {
     "days": 1,
     "unitPrice": "2.00"
    },
    "isLarge": false,
    "dailyPrice": "2.00",
    "diameterCm": "25",
    "multiplier": "1",
    "minimumFill": {
     "days": 2,
     "unitPrice": "2.00"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "4.00"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "4.00"
    }
   }
  ],
  "daily": [
   {
    "date": "2027-03-04",
    "type": "normal",
    "amounts": [
     "6.00",
     "2.00"
    ],
    "fillIndex": null
   },
   {
    "date": null,
    "type": "minimum_fill",
    "amounts": [
     "6.00",
     "2.00"
    ],
    "fillIndex": 1
   },
   {
    "date": null,
    "type": "minimum_fill",
    "amounts": [
     "6.00",
     "2.00"
    ],
    "fillIndex": 2
   }
  ],
  "total": "24.0",
  "ranges": [
   {
    "to": "2027-03-04",
    "days": 1,
    "from": "2027-03-04",
    "type": "normal"
   },
   {
    "to": null,
    "days": 2,
    "from": null,
    "type": "minimum_fill"
   }
  ],
  "checkIn": "2027-03-03",
  "orderId": "JY27TV5JAB03",
  "potsSum": "24.00",
  "careDays": 1,
  "checkOut": "2027-03-04",
  "pickupDate": "2027-03-10",
  "surchargeDays": 0,
  "minimumFillDays": 2
 }
}
```


## AC3b JY27TV5JAB04
- 截图：AC1-AC3/AC3b-1-detail.png
- 登记出园页填出园日 2027-03-03，点“重新计算”
- 截图：AC1-AC3/AC3b-2-preview.png
- 点“确认出园并结算”，到达 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com/orders/JY27TV5JAB04/settlement
- 截图：AC1-AC3/AC3b-3-settlement.png
- 截图：AC1-AC3/AC3b-4-settlement-daily.png
- 结算页文字：
```
苗圃寄养
寄养单
前台核验前台（test-verify-qiantai）退出
寄养单 › JY27TV5JAB04 › 出园结算
出园结算 · JY27TV5JAB04 已结束
进园 2027-03-03 · 约定取回 2027-03-10 · 出园 2027-03-03
返回单子详情
已登记出园并结算（出园日 2027-03-03），单子已结束。
逐盆明细
盆	盆径	日单价（元）	倍率	普通养护日	加价养护日（×2）	保底补足	金额（元，不取整）
第 1 盆	40 厘米	4.00	×1.5（大盆）	—	—	3 天 × 6.00	18.00
第 2 盆	25 厘米	2.00	×1	—	—	3 天 × 2.00	6.00
逐盆金额相加	24.00
养护日 0 个（2027-03-03 进园当天不计，2027-03-03 出园当天计），保底补足 3 个，其中加价 0 天；逐盆相加 24.00 元，四舍五入到角
合计 24.0 元
养护日与加价日
养护日	天数	计费
保底补足	3 天	整单不足 3 个养护日，按 3 个计，补足的天不加价

展开每日明细（3 行）

日期	类型	第 1 盆（元）	第 2 盆（元）
保底补足第 1 天	保底	6.00	2.00
保底补足第 2 天	保底	6.00	2.00
保底补足第 3 天	保底	6.00	2.00

加价日：处于代管或待处置的养护日，日单价 ×2，再乘大盆倍率。节假日照常计费。

结算确认后不能撤销或修改。
```
- GET /api/v1/orders/JY27TV5JAB04/settlement → 200

```json
{
 "settlement": {
  "kind": "checkout",
  "pots": [
   {
    "seq": 1,
    "amount": "18.00",
    "normal": {
     "days": 0,
     "unitPrice": "6.00"
    },
    "isLarge": true,
    "dailyPrice": "4.00",
    "diameterCm": "40",
    "multiplier": "1.5",
    "minimumFill": {
     "days": 3,
     "unitPrice": "6.00"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "12.00"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "12.00"
    }
   },
   {
    "seq": 2,
    "amount": "6.00",
    "normal": {
     "days": 0,
     "unitPrice": "2.00"
    },
    "isLarge": false,
    "dailyPrice": "2.00",
    "diameterCm": "25",
    "multiplier": "1",
    "minimumFill": {
     "days": 3,
     "unitPrice": "2.00"
    },
    "custodySurcharge": {
     "days": 0,
     "unitPrice": "4.00"
    },
    "disposalSurcharge": {
     "days": 0,
     "unitPrice": "4.00"
    }
   }
  ],
  "daily": [
   {
    "date": null,
    "type": "minimum_fill",
    "amounts": [
     "6.00",
     "2.00"
    ],
    "fillIndex": 1
   },
   {
    "date": null,
    "type": "minimum_fill",
    "amounts": [
     "6.00",
     "2.00"
    ],
    "fillIndex": 2
   },
   {
    "date": null,
    "type": "minimum_fill",
    "amounts": [
     "6.00",
     "2.00"
    ],
    "fillIndex": 3
   }
  ],
  "total": "24.0",
  "ranges": [
   {
    "to": null,
    "days": 3,
    "from": null,
    "type": "minimum_fill"
   }
  ],
  "checkIn": "2027-03-03",
  "orderId": "JY27TV5JAB04",
  "potsSum": "24.00",
  "careDays": 0,
  "checkOut": "2027-03-03",
  "pickupDate": "2027-03-10",
  "surchargeDays": 0,
  "minimumFillDays": 3
 }
}
```

