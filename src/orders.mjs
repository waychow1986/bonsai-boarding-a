// 寄养单的登记与查询。存储对象由调用方创建并传入，便于测试各用各的数据。

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function createStore() {
  return { orders: new Map() };
}

function check(input) {
  if (!input.id) {
    throw new Error('缺少 id');
  }
  validateOrderFields(input);
}

/** 除单号外的字段校验（系统给号的登记用；消息与原登记相同）。 */
export function validateOrderFields(input) {
  for (const field of ['nursery', 'orderedOn', 'checkIn', 'pickupDate']) {
    if (!input[field]) {
      throw new Error(`缺少 ${field}`);
    }
  }
  for (const field of ['orderedOn', 'checkIn', 'pickupDate']) {
    if (!DATE.test(input[field])) {
      throw new Error(`${field} 不是 YYYY-MM-DD 格式`);
    }
  }
  if (input.pickupDate < input.checkIn) {
    throw new Error('约定取回日不能早于进园日');
  }
  if (!Array.isArray(input.pots) || input.pots.length === 0) {
    throw new Error('至少要有一盆');
  }
  for (const pot of input.pots) {
    if (!(pot.diameterCm > 0) || !(pot.dailyPrice > 0)) {
      throw new Error('每盆要有大于 0 的盆径和日单价');
    }
  }
}

export function createOrder(store, input) {
  check(input);
  if (store.orders.has(input.id)) {
    throw new Error(`寄养单 ${input.id} 已存在`);
  }
  const order = { ...input, checkOut: null, pots: input.pots.map((pot) => ({ ...pot })) };
  store.orders.set(order.id, order);
  return order;
}

export function findOrder(store, id) {
  return store.orders.get(id) ?? null;
}

export function listOrders(store, nursery) {
  return [...store.orders.values()].filter((order) => !nursery || order.nursery === nursery);
}

export { check as validateOrderInput };
