# AC-112 操作记录（2026-12-28T12:43:30.325Z，环境 https://cand-9066b8f16ca6.eastus2.cloudapp.azure.com）


### status-foo：/orders?status=foo
- 表格行数 0；页面是否出现原值 [["foo",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：状态不在允许的取值中。

查看全部寄养单
```
- 截图：AC-112/status-foo.png
- 接口 GET /api/v1/orders?status=foo → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：状态不在允许的取值中。","params":[{"name":"status","reason":"not_allowed"}]}}

### page-0：/orders?nursery=TVC2GW&page=0
- 表格行数 0；页面是否出现原值 [["TVC2GW",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
清除条件
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：页码超出范围。

查看全部寄养单
```
- 截图：AC-112/page-0.png
- 接口 GET /api/v1/orders?nursery=TVC2GW&page=0 → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：页码超出范围。","params":[{"name":"page","reason":"out_of_range"}]}}

### page-99：/orders?nursery=TVC2GW&page=99
- 表格行数 0；页面是否出现原值 [["TVC2GW",false],["99",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
清除条件
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：页码超出范围。

查看全部寄养单
```
- 截图：AC-112/page-99.png
- 接口 GET /api/v1/orders?nursery=TVC2GW&page=99 → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：页码超出范围。","params":[{"name":"page","reason":"out_of_range"}]}}

### page-abc：/orders?page=abc
- 表格行数 0；页面是否出现原值 [["abc",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：页码不是正整数。

查看全部寄养单
```
- 截图：AC-112/page-abc.png
- 接口 GET /api/v1/orders?page=abc → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：页码不是正整数。","params":[{"name":"page","reason":"not_integer"}]}}

### nursery-none：/orders?nursery=TVZZZZQQ
- 表格行数 0；页面是否出现原值 [["TVZZZZQQ",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
清除条件
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：苗圃不存在。

查看全部寄养单
```
- 截图：AC-112/nursery-none.png
- 接口 GET /api/v1/orders?nursery=TVZZZZQQ → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：苗圃不存在。","params":[{"name":"nursery","reason":"not_found"}]}}

### id-empty：/orders?id=
- 表格行数 0；页面是否出现原值 []
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：寄养单号为空。

查看全部寄养单
```
- 截图：AC-112/id-empty.png
- 接口 GET /api/v1/orders?id= → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：寄养单号为空。","params":[{"name":"id","reason":"empty"}]}}

### status-dup：/orders?status=custody&status=custody
- 表格行数 0；页面是否出现原值 [["custody",false],["custody",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：状态重复出现。

查看全部寄养单
```
- 截图：AC-112/status-dup.png
- 接口 GET /api/v1/orders?status=custody&status=custody → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：状态重复出现。","params":[{"name":"status","reason":"duplicated"}]}}

### unknown：/orders?utm_source=wx
- 表格行数 0；页面是否出现原值 [["wx",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：有不认识的条件 utm_source。

查看全部寄养单
```
- 截图：AC-112/unknown.png
- 接口 GET /api/v1/orders?utm_source=wx → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：有不认识的条件 utm_source。","params":[{"name":"utm_source","reason":"unknown"}]}}

### multi：/orders?status=xyz&page=0
- 表格行数 0；页面是否出现原值 [["xyz",false]]
```
寄养单
状态按“今天”的日期自动算出；转待处置只能由主管操作。
全部
在养
待取
代管
待处置
已结束
全部苗圃
查找
排序：待处置 → 代管 → 待取 → 在养 → 已结束，同一状态按约定取回日从早到晚（已结束按出园日从近到远）
列表条件不合要求：状态不在允许的取值中；页码超出范围。

查看全部寄养单
```
- 截图：AC-112/multi.png
- 接口 GET /api/v1/orders?status=xyz&page=0 → 400 {"error":{"code":"invalid_query","message":"列表条件不合要求：状态不在允许的取值中；页码超出范围。","params":[{"name":"status","reason":"not_allowed"},{"name":"page","reason":"out_of_range"}]}}
