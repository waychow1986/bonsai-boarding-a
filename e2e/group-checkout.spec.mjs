// 005 几张单一起结账（AC7、AC8、AC-109、AC-113、EX-1）：出园登记页勾选、逐张预览、确认、结果页、说明条与对账单标识。
import { expect } from '@playwright/test';
import { test, createAccount, createSystemOrder, cleanup, loggedIn, setToday, apiPost, apiGet, randomPhone } from './support.mjs';

const groupTable = (page) => page.getByRole('table', { name: '一起结账的结算预览' });

for (const [role, label] of [['front', '前台'], ['supervisor', '主管']]) {
  test(`AC7、AC-113：${label}勾选同电话同苗圃的第二张，逐张预览、一起确认、结果页、说明条、对账单标识`, async ({ browser, nursery }) => {
    const N = nursery();
    const L = nursery();
    const user = await createAccount(role === 'front' ? 'qt' : 'zg', role, `一起${label}`);
    const fin = await createAccount('cw', 'finance', '一起财务');
    try {
      const customer = { name: '一起客户', phone: randomPhone() };
      const a = await createSystemOrder(N, { orderedOn: '2027-06-01', checkIn: '2027-06-03', pickupDate: '2027-06-10', pots: [['40', '6.35'], ['25', '3.15']], customer });
      const b = await createSystemOrder(N, { orderedOn: '2027-06-18', checkIn: '2027-06-18', pickupDate: '2027-06-19', customer });
      const other = await createSystemOrder(L, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-10', customer });
      const closed = await createSystemOrder(N, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-10', customer });
      const ctx = await loggedIn(browser, user, '2027-06-20');
      expect((await apiPost(ctx, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-05' })).status).toBe(201);
      // 确认前：同一出园日的单张预览（即单独出园会得到的结算）
      const single = {};
      for (const x of [a, b]) single[x] = (await apiGet(ctx, `/api/v1/orders/${x}/checkout-preview?checkOut=2027-06-20`)).body.settlement;

      const page = await ctx.newPage();
      await page.goto(`/orders/${a}/checkout`);
      const card = page.getByRole('region', { name: '和同一客户的其他单子一起结账' });
      await expect(card).toContainText(`客户 一起客户　${customer.phone}`);
      await expect(card.getByRole('checkbox', { name: `一起结账 ${a}` })).toBeChecked();
      await expect(card.getByRole('checkbox', { name: `一起结账 ${a}` })).toBeDisabled();
      await expect(card.getByRole('checkbox', { name: `一起结账 ${other}` })).toBeDisabled();
      await expect(card.getByRole('row').filter({ hasText: other })).toContainText(`苗圃不同（${L}），不能一起结`);
      await expect(card).toContainText(`这位客户另有 ${closed}（已结算），已结算或已作废的单子不能一起结。`);
      await expect(page.getByRole('table', { name: '同一客户尚未结算的单子' }).getByRole('row').filter({ hasText: closed })).toHaveCount(0);
      // 只勾本单：与原来相同
      await expect(page.getByRole('button', { name: '确认出园并结算' })).toBeEnabled();
      await expect(page.locator('.total')).toContainText(`预计合计 ${single[a].total} 元`);

      await card.getByRole('checkbox', { name: `一起结账 ${b}` }).check();
      await expect(page.locator('#group-sum')).toBeVisible();
      await expect(page.getByRole('heading', { name: /结算预览（2 张一起结账）/ })).toContainText('第 2 版');
      await expect(groupTable(page).getByRole('row').filter({ hasText: a }).first()).toContainText(single[a].total);
      await expect(groupTable(page).getByRole('row').filter({ hasText: b }).first()).toContainText(single[b].total);
      const sum = (Math.round(Number(single[a].total) * 10) + Math.round(Number(single[b].total) * 10));
      await expect(page.locator('#group-sum')).toHaveText(`一起结账 2 张，各单应收相加 ${Math.floor(sum / 10)}.${sum % 10} 元`);
      await expect(page.locator('#group-boundary')).toHaveText('一起结账的每张单都用这个出园日，各自判断口径。');
      // 出园日早于进园日：逐张写原因，整次不能办理
      await page.getByLabel('出园日').fill('2027-02-27');
      await page.getByLabel('出园日').dispatchEvent('change');
      await expect(page.locator('#group-alert')).toContainText('这次一起结账不能办理');
      await expect(page.getByRole('button', { name: '确认 2 张一起出园并结算' })).toBeDisabled();
      await page.getByLabel('出园日').fill('2027-06-20');
      await page.getByLabel('出园日').dispatchEvent('change');
      await expect(page.locator('#group-sum')).toBeVisible();
      await page.getByRole('button', { name: '确认 2 张一起出园并结算' }).click();

      await expect(page).toHaveURL(/\/checkout-groups\/HJ270620/);
      const status = page.getByRole('status').filter({ hasText: '已一起结账' });
      await expect(status).toContainText('已一起结账：2 张单都已结束');
      const groupId = (await status.locator('.gtag').innerText()).trim();
      expect(groupId).toMatch(new RegExp(`^HJ270620${N}\\d{2}$`));
      await expect(status).toContainText(`这一组的总额 ${Math.floor(sum / 10)}.${sum % 10} 元`);
      await expect(page.getByRole('table', { name: '这一组的单子' })).toContainText(single[a].total);

      // 各单结算页与单张预览相同，并有说明条
      for (const [x, y] of [[a, b], [b, a]]) {
        await page.goto('about:blank');
        await page.goto(`/checkout-groups/${groupId}`);
        await page.getByRole('link', { name: `查看结算明细 ${x}` }).click();
        await expect(page).toHaveURL(new RegExp(`/orders/${x}/settlement$`));
        await expect(page.locator('.total')).toContainText(`合计 ${single[x].total} 元`);
        await expect(page.locator('.total')).toContainText(`逐盆相加 ${single[x].potsSum} 元`);
        const banner = page.getByRole('region', { name: '一起结账' });
        await expect(banner).toContainText(`这张单与 ${y} 一起结账，标识 ${groupId}`);
        await page.goto(`/orders/${x}`);
        await expect(page.getByRole('region', { name: '一起结账' }).getByRole('link', { name: y })).toHaveAttribute('href', `/orders/${y}`);
      }

      // AC-109：再交一次同一组 409，只有一个标识
      const again = await apiPost(ctx, '/api/v1/checkout-groups', { orderIds: [a, b], checkOut: '2027-06-20' });
      expect(again.status).toBe(409);
      expect(again.body.error.orders.map((o) => o.code)).toEqual(['order_closed', 'order_closed']);

      // 对账单：两张单同一标识；单独结账的单不带标识
      const fc = await loggedIn(browser, fin, '2027-07-05');
      const st = await apiGet(fc, `/api/v1/statements?nursery=${N}&month=2027-06`);
      const rows = st.body.sections.flatMap((s) => s.rows).filter((r) => r.type === 'order');
      expect(rows.find((r) => r.id === a).group.id).toBe(groupId);
      expect(rows.find((r) => r.id === b).group.id).toBe(groupId);
      expect(rows.find((r) => r.id === closed).group).toBeNull();
      expect(st.body.groups.map((g) => g.id)).toEqual([groupId]);
      await fc.close();
      await ctx.close();
    } finally {
      await cleanup([], [user, fin]);
    }
  });
}

test('AC8、EX-1：出园日在暂停中整次不能办理；没有客户资料只能单独出园；只勾本单走单张出园、没有标识', async ({ browser, nursery }) => {
  const N = nursery();
  const front = await createAccount('qt2', 'front', '一起前台二');
  try {
    const customer = { name: '暂停客户', phone: randomPhone() };
    const a = await createSystemOrder(N, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-30', customer });
    const p = await createSystemOrder(N, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-30', customer });
    const none = await createSystemOrder(N, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-30' });
    const ctx = await loggedIn(browser, front, '2027-06-05');
    expect((await apiPost(ctx, `/api/v1/orders/${p}/pauses`, { startsOn: '2027-06-18', returnsOn: '2027-06-22' })).status).toBe(201);
    await setToday(ctx, '2027-06-20');
    const page = await ctx.newPage();
    await page.goto(`/orders/${a}/checkout`);
    await page.getByRole('checkbox', { name: `一起结账 ${p}` }).check();
    await expect(page.locator('#group-alert')).toContainText('这次一起结账不能办理：任何一张单不能按这个出园日出园，整次都不生效，哪张单都不会结算。');
    await expect(page.locator('#group-alert')).toContainText(`${p}：盆栽还在参展暂停中`);
    await expect(page.getByRole('button', { name: '确认 2 张一起出园并结算' })).toBeDisabled();
    expect((await apiGet(ctx, `/api/v1/orders/${a}`)).body.order.status.code).not.toBe('closed');
    expect((await apiGet(ctx, `/api/v1/orders/${p}`)).body.order.status.code).not.toBe('closed');

    // AC-113：出园日在 2027-03-01 之前与之后，预览标出所用的版本
    const v1 = await createSystemOrder(N, { orderedOn: '2027-02-20', checkIn: '2027-02-20', pickupDate: '2027-02-25', customer: { name: '版本客户', phone: '13755512345' } });
    const v2 = await createSystemOrder(N, { orderedOn: '2027-02-20', checkIn: '2027-02-21', pickupDate: '2027-02-25', customer: { name: '版本客户', phone: '13755512345' } });
    await page.goto(`/orders/${v1}/checkout`);
    await page.getByRole('checkbox', { name: `一起结账 ${v2}` }).check();
    await page.getByLabel('出园日').fill('2027-02-27');
    await page.getByLabel('出园日').dispatchEvent('change');
    await expect(page.getByRole('heading', { name: /结算预览（2 张一起结账）/ })).toContainText('第 1 版');
    await page.getByLabel('出园日').fill('2027-03-02');
    await page.getByLabel('出园日').dispatchEvent('change');
    await expect(page.getByRole('heading', { name: /结算预览（2 张一起结账）/ })).toContainText('第 2 版');

    await page.goto(`/orders/${none}/checkout`);
    await expect(page.getByRole('region', { name: '和同一客户的其他单子一起结账' })).toContainText('这张单没有客户资料，不能和其他单子一起结账，只能单独出园。');
    await expect(page.getByRole('checkbox')).toHaveCount(0);

    // 只勾本单：单张出园、去结算明细、没有标识
    await page.goto(`/orders/${a}/checkout`);
    await expect(page.getByRole('checkbox', { name: `一起结账 ${p}` })).not.toBeChecked();
    await page.getByRole('button', { name: '确认出园并结算' }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${a}/settlement$`));
    await expect(page.getByRole('region', { name: '一起结账' })).toHaveCount(0);
    expect((await apiGet(ctx, `/api/v1/orders/${a}/settlement`)).body.group).toBeNull();
    await ctx.close();
  } finally {
    await cleanup([], [front]);
  }
});
