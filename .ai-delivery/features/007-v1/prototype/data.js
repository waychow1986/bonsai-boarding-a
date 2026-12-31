// 原型写死的数据。演示用“今天”= 2027-06-20，苗圃所在时区的当地时间。
window.P = {
  TODAY: '2027-06-20',
  // 账号：地址 # 后 r= 选择
  ROLES: {
    qt:  { key: 'qt',  role: 'front',      label: '前台', cls: '',     name: '林小青', login: 'qt01',  nursery: 'QS' },
    zg:  { key: 'zg',  role: 'supervisor', label: '主管', cls: ' mgr', name: '周建国', login: 'zg-qs', nursery: 'QS' },
    qt0: { key: 'qt0', role: 'front',      label: '前台', cls: '',     name: '陈晓',   login: 'qt02',  nursery: null },
    zg0: { key: 'zg0', role: 'supervisor', label: '主管', cls: ' mgr', name: '杜鹏',   login: 'zg03',  nursery: null },
    cw:  { key: 'cw',  role: 'finance',    label: '财务', cls: ' fin', name: '赵敏',   login: 'cw01',  nursery: null }
  },
  ORDERS: {
    JY27QS0008: {
      status: '在养', nursery: 'QS', orderedOn: '2027-06-18', checkIn: '2027-06-18', pickupDate: '2027-07-20', checkOut: null,
      customer: { name: '王丽', phone: '13812345678' },
      pots: [[40, 6.35], [25, 3.15], [18, 2.80]],
      progress: '距约定取回日还有 30 天',
      records: []
    },
    JY27QS0006: {
      status: '待取', nursery: 'QS', orderedOn: '2027-05-06', checkIn: '2027-05-06', pickupDate: '2027-06-20', checkOut: null,
      customer: { name: '孙海燕', phone: '13600002222' },
      pots: [[36, 6.00], [22, 3.00]],
      progress: '今天是约定取回日，6 天后转代管',
      records: [
        ['2027-05-06T10:15', 'qt01', '林小青'],
        ['2027-05-06T10:21', 'qt01', '林小青'],
        ['2027-06-02T16:40', 'zg-qs', '周建国']
      ]
    },
    JY27QS0011: {
      status: '代管', nursery: 'QS', orderedOn: '2027-04-02', checkIn: '2027-04-02', pickupDate: '2027-06-01', checkOut: null,
      customer: { name: '刘建华', phone: '13900001111' },
      pots: [[45, 8.50], [42, 8.00], [38, 6.80], [35, 6.50], [32, 5.20], [30, 5.00], [28, 4.20], [25, 3.60], [22, 3.20], [20, 3.00], [16, 2.50], [12, 2.00]],
      progress: '代管第 14 个养护日',
      records: [['2027-04-02T09:20', 'qt01', '林小青']]
    },
    JY27QS0009: {
      status: '待处置', nursery: 'QS', orderedOn: '2027-02-10', checkIn: '2027-02-10', pickupDate: '2027-04-10', checkOut: null,
      customer: { name: '黄志强', phone: '13755556666' },
      pots: [[30, 5.00]],
      progress: '2027-06-08 由周建国转入待处置',
      records: []
    },
    JY27QS0003: {
      status: '已结束', nursery: 'QS', orderedOn: '2027-05-02', checkIn: '2027-05-02', pickupDate: '2027-06-12', checkOut: '2027-06-15',
      customer: { name: '吴芳', phone: '13511113333' },
      pots: [[28, 4.00], [26, 3.80]],
      progress: '2027-06-15 出园，已结算',
      records: [
        ['2027-05-02T11:03', 'qt01', '林小青'],
        ['2027-05-20T15:47', 'qt01', '林小青']
      ]
    },
    JY27QS0005: {
      status: '已作废', nursery: 'QS', orderedOn: '2027-06-11', checkIn: '2027-06-11', pickupDate: '2027-07-11', checkOut: null,
      customer: { name: '郑凯', phone: '13300004444' },
      pots: [[24, 3.20]],
      voided: { on: '2027-06-12', by: '周建国', reason: '客户取消寄养，盆栽当天没有入园。' },
      records: []
    },
    JY27LS0004: {
      status: '在养', nursery: 'LS', orderedOn: '2027-06-15', checkIn: '2027-06-15', pickupDate: '2027-07-15', checkOut: null,
      customer: { name: '钱伟', phone: '13122223333' },
      pots: [[33, 5.50], [20, 3.00]],
      progress: '距约定取回日还有 25 天',
      records: []
    }
  },
  // 原型里每点一次“生成凭条”的时刻（第 1 次、第 2 次……），真实系统取点击的那一刻
  genTime: function (k) {
    var m = 14 * 60 + 32 + 23 * (k - 1);
    var hh = Math.floor(m / 60), mm = m % 60;
    return '2027-06-20T' + (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }
};
