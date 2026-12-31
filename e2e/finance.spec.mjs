// 005 财务只读（AC10、FR-110～FR-112）：列表、详情、办理页与直接提交写操作。
import { expect } from '@playwright/test';
import { test, createAccount, createSystemOrder, cleanup, loggedIn, apiPost, apiGet, generateAt } from './support.mjs';
import { handoverText } from '../src/web/js/receipt-doc.mjs';

test('AC10：财务能看列表与详情、办理按钮禁用、办理页只有说明、直接提交被拒绝且单子不变', async ({ browser, nursery }) => {
  const N = nursery();
  const L = nursery();
  const fin = await createAccount('cw', 'finance', '只读财务');
  const boss = await createAccount('zg', 'supervisor', '只读主管');
  const front = await createAccount('qt', 'front', '凭条前台', { nursery: N });
  try {
    await createSystemOrder(L, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-10' });
    const id = await createSystemOrder(N, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-05' });
    const closed = await createSystemOrder(N, { orderedOn: '2027-06-01', checkIn: '2027-06-01', pickupDate: '2027-06-05' });
    const b = await loggedIn(browser, boss, '2027-06-02');
    expect((await apiPost(b, `/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-25', returnsOn: '2027-06-26' })).status).toBe(201);
    expect((await apiPost(b, `/api/v1/orders/${closed}/checkout`, { checkOut: '2027-06-02' })).status).toBe(201);
    await b.close();
    // 007 E-12：本苗圃前台先生成一次凭条，财务能看到这条生成记录（只读）
    const f = await loggedIn(browser, front, '2027-06-20');
    expect((await generateAt(f, id, '2027-06-20T09:15:00+08:00')).status).toBe(201);
    await f.close();

    const ctx = await loggedIn(browser, fin, '2027-06-20');
    const page = await ctx.newPage();
    await page.goto(`/orders?nursery=${N}`);
    await expect(page.locator('#finance-note')).toHaveText('财务账号可以查看所有苗圃的寄养单（只读），不能办理寄养单业务。');
    await expect(page.getByRole('button', { name: '导出 Excel' })).toBeDisabled();
    await expect(page.getByRole('link', { name: id, exact: true })).toBeVisible();

    await page.goto(`/orders/${id}`);
    for (const name of ['登记出园', '办理续寄', '转苗圃', '作废']) {
      await expect(page.getByRole('button', { name })).toBeDisabled();
    }
    await expect(page.locator('#action-notes')).toHaveText('财务账号只能查看，不能办理出园、一起结账、续寄、记通知、转待处置、参展暂停、作废、转苗圃、生成凭条、重打凭条、下载凭条。');
    await expect(page.getByRole('button', { name: '生成凭条' })).toBeDisabled();
    await expect(page.getByRole('button', { name: '重打凭条' })).toBeDisabled();
    const records = page.getByRole('region', { name: '凭条生成记录' });
    const tz = (await apiGet(ctx, `/api/v1/orders/${id}`)).body.receipt.timeZone;
    await expect(records.getByRole('table', { name: '凭条生成记录' }).locator('tbody tr'))
      .toHaveText([`${handoverText('2027-06-20T01:15:00Z', tz)}生成${front.name}（${front.login}）—`]);
    await expect(records.locator('button, a')).toHaveCount(0);
    await expect(page.locator('#notice-date')).toHaveCount(0);
    await expect(page.getByRole('link', { name: '登记参展暂停' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /修改 .*起暂停的回园日/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /撤销 .*起的暂停/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '转为待处置' })).toHaveCount(0);
    await page.goto(`/orders/${closed}`);
    await page.getByRole('link', { name: '查看结算明细', exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`/orders/${closed}/settlement$`));

    for (const path of ['checkout', 'renew', 'transfer', 'pauses/new', 'pauses/1/edit', 'pauses/1/revoke', 'void', 'move']) {
      await page.goto(`/orders/${id}/${path}`);
      await expect(page.getByRole('alert').filter({ hasText: '财务账号不能办理寄养单业务。' }), path).toBeVisible();
      await expect(page.getByRole('link', { name: '返回单子详情' }), path).toBeVisible();
    }

    // moveTargets 是系统中全部其他苗圃（A-8），会随同环境里并行的用例增删苗圃而变；
    // 只比较本单自己的数据，moveTargets 只核对其中有本用例造的苗圃 L。
    const ownData = (body) => {
      expect(body.order.moveTargets).toContain(L);
      return { ...body, order: { ...body.order, moveTargets: undefined } };
    };
    const before = ownData((await apiGet(ctx, `/api/v1/orders/${id}`)).body);
    const writes = [
      [`/api/v1/orders/${id}/notices`, { date: '2027-06-20' }],
      [`/api/v1/orders/${id}/checkout`, { checkOut: '2027-06-20' }],
      [`/api/v1/orders/${id}/renewal`, { renewOn: '2027-06-20', newPickupDate: '2027-06-30' }],
      [`/api/v1/orders/${id}/transfer`, {}],
      [`/api/v1/orders/${id}/pauses`, { startsOn: '2027-06-21', returnsOn: '2027-06-22' }],
      [`/api/v1/orders/${id}/pauses/1/revoke`, {}],
      [`/api/v1/orders/${id}/void`, { reason: '财务试试' }],
      [`/api/v1/orders/${id}/move`, { toNursery: L }],
      ['/api/v1/checkout-groups', { orderIds: [id, closed], checkOut: '2027-06-20' }],
      [`/api/v1/orders/${id}/receipts`, {}],
    ];
    for (const [path, data] of writes) {
      const r = await apiPost(ctx, path, data);
      expect(r.status, path).toBe(403);
      expect(r.body.error.reason, path).toBe('finance_read_only');
    }
    const patch = await ctx.request.patch(`/api/v1/orders/${id}/pauses/1`, { data: { returnsOn: '2027-06-27' } });
    expect(patch.status()).toBe(403);
    expect(ownData((await apiGet(ctx, `/api/v1/orders/${id}`)).body)).toEqual(before);
    await ctx.close();
  } finally {
    await cleanup([], [fin, boss, front]);
  }
});
