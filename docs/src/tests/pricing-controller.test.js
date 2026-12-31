import { test, describe } from 'node:test';
import assert from 'node:assert';
import { BangplanixPricingController, PRICING_TIERS } from '../dist/pricing/pricing-controller.js';

describe('Bangplanix Pricing Controller & QuestPDF Parity Tests', () => {
  test('should provide exactly 4 tiers matching QuestPDF price points', () => {
    const ctrl = new BangplanixPricingController();
    const tiers = ctrl.getTiers();
    assert.strictEqual(tiers.length, 4);

    const pro = tiers.find(t => t.id === 'professional');
    assert.strictEqual(pro.priceAnnualUsd, 699);
    assert.strictEqual(pro.priceMonthlyUsd, 59);

    const ent = tiers.find(t => t.id === 'enterprise');
    assert.strictEqual(ent.priceAnnualUsd, 1999);
    assert.strictEqual(ent.priceMonthlyUsd, 199);

    const oem = tiers.find(t => t.id === 'oem');
    assert.strictEqual(oem.priceAnnualUsd, 3999);
  });

  test('billing toggle should accurately alternate between annual and monthly display', () => {
    const ctrl = new BangplanixPricingController();
    const pro = ctrl.getTiers().find(t => t.id === 'professional');

    // Default Annual
    const annualPrice = ctrl.getDisplayPrice(pro);
    assert.strictEqual(annualPrice.usd, 699);
    assert.strictEqual(annualPrice.period, '/ year');

    // Switch Monthly
    ctrl.setBillingCycle('monthly');
    const monthlyPrice = ctrl.getDisplayPrice(pro);
    assert.strictEqual(monthlyPrice.usd, 59);
    assert.strictEqual(monthlyPrice.period, '/ month');
  });

  test('multi-language translation support should cover all 5 documentation languages', () => {
    const ctrl = new BangplanixPricingController();
    const pro = ctrl.getTiers().find(t => t.id === 'professional');

    // 1. English (default)
    assert.strictEqual(ctrl.getLanguage(), 'en');
    let t = ctrl.getTranslation();
    assert.ok(t.heroTitle.includes('Head-to-Head'));
    assert.ok(t.marketCompTitle.includes('Comprehensive Market Comparison'));
    assert.strictEqual(t.perYear, '/ year');
    assert.strictEqual(ctrl.getDisplayPrice(pro).period, '/ year');

    // 2. Thai
    ctrl.setLanguage('th');
    assert.strictEqual(ctrl.getLanguage(), 'th');
    t = ctrl.getTranslation();
    assert.ok(t.heroTitle.includes('ความคุ้มค่า'));
    assert.ok(t.marketCompTitle.includes('ตารางเปรียบเทียบตลาดรอบด้าน'));
    assert.strictEqual(t.perYear, '/ ปี');
    assert.strictEqual(ctrl.getDisplayPrice(pro).period, '/ ปี');

    // 3. Simplified Chinese
    ctrl.setLanguage('zh');
    assert.strictEqual(ctrl.getLanguage(), 'zh');
    t = ctrl.getTranslation();
    assert.ok(t.heroTitle.includes('企业级性价比'));
    assert.ok(t.marketCompTitle.includes('市场全面横向对比'));
    assert.strictEqual(t.perYear, '/ 年');
    assert.strictEqual(ctrl.getDisplayPrice(pro).period, '/ 年');

    // 4. Japanese
    ctrl.setLanguage('ja');
    assert.strictEqual(ctrl.getLanguage(), 'ja');
    t = ctrl.getTranslation();
    assert.ok(t.heroTitle.includes('QuestPDF に匹敵する'));
    assert.ok(t.marketCompTitle.includes('主要製品との包括的な市場比較'));
    assert.strictEqual(t.perYear, '/ 年');
    assert.strictEqual(ctrl.getDisplayPrice(pro).period, '/ 年');

    // 5. Spanish
    ctrl.setLanguage('es');
    assert.strictEqual(ctrl.getLanguage(), 'es');
    t = ctrl.getTranslation();
    assert.ok(t.heroTitle.includes('Valor Empresarial'));
    assert.ok(t.marketCompTitle.includes('Comparación Exhaustiva del Mercado'));
    assert.strictEqual(t.perYear, '/ año');
    assert.strictEqual(ctrl.getDisplayPrice(pro).period, '/ año');
  });

  test('createCheckoutSession should validate email format before sending', async () => {
    const ctrl = new BangplanixPricingController();
    const res = await ctrl.createCheckoutSession('professional', 'invalid-email');
    assert.strictEqual(res.success, false);
    assert.ok(res.error?.includes('valid customer email'));
  });

  test('createCheckoutSession with card payment should route to Polar.sh checkout with correct tier & billing cycle pricing', async () => {
    const ctrl = new BangplanixPricingController();
    const resAnnual = await ctrl.createCheckoutSession('professional', 'client@company.com', 'Client Name', 'card');
    assert.strictEqual(resAnnual.success, true);
    assert.ok(resAnnual.checkoutUrl);
    assert.match(resAnnual.checkoutUrl, /^https:\/\/buy\.polar\.sh\/polar_cl_/);
    assert.ok(resAnnual.checkoutUrl.includes('customer_email=client%40company.com'));
    assert.strictEqual(resAnnual.amountUSD, 699);

    ctrl.setBillingCycle('monthly');
    const resMonthly = await ctrl.createCheckoutSession('professional', 'client@company.com', 'Client Name', 'card');
    assert.strictEqual(resMonthly.amountUSD, 59);

    const resEntMonthly = await ctrl.createCheckoutSession('enterprise', 'cto@company.com', 'CTO', 'card');
    assert.strictEqual(resEntMonthly.amountUSD, 199);

    ctrl.setBillingCycle('annual');
    const resEntAnnual = await ctrl.createCheckoutSession('enterprise', 'cto@company.com', 'CTO', 'card');
    assert.strictEqual(resEntAnnual.amountUSD, 1999);
  });

  test('createCheckoutSession with full crypto gateway sends empty payCurrency and valid redirect URLs', async () => {
    const originalFetch = globalThis.fetch;
    let capturedBody = null;
    globalThis.fetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        json: async () => ({
          invoiceId: 'inv_12345',
          checkoutUrl: 'https://nowpayments.io/payment/?iid=inv_12345',
          amountUSD: 699,
          currency: 'USD'
        })
      };
    };
    try {
      const ctrl = new BangplanixPricingController();
      const res = await ctrl.createCheckoutSession('professional', 'crypto-fan@bangplanix.io', 'Crypto User', 'nowpayments_full');
      assert.strictEqual(res.success, true);
      assert.ok(res.checkoutUrl);
      assert.match(res.checkoutUrl, /^https:\/\/nowpayments\.io\/payment\/\?iid=/);
      assert.strictEqual(capturedBody.payCurrency, '');
      assert.strictEqual(capturedBody.durationDays, 365);
      assert.strictEqual(capturedBody.successUrl, 'https://bangplanix.95459654.xyz/lookup?payment=success');
      assert.strictEqual(capturedBody.cancelUrl, 'https://thabot.github.io/bangplanix/pricing.html');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('createCheckoutSession returns direct deposit details when gateway provides them', async () => {
    const originalFetch = globalThis.fetch;
    let capturedBody = null;
    globalThis.fetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        json: async () => ({
          invoiceId: 'inv_67890',
          checkoutUrl: 'https://nowpayments.io/payment/?iid=inv_67890',
          paymentId: 'pay_67890',
          payAddress: 'TXYZ1234567890MockDepositAddress',
          payAmount: 699.12,
          payCurrency: 'usdttrc20',
          amountUSD: 699,
          currency: 'USD'
        })
      };
    };
    try {
      const ctrl = new BangplanixPricingController();
      const res = await ctrl.createCheckoutSession('professional', 'unit-test@bangplanix.io', 'Unit Tester', 'usdttrc20');
      assert.strictEqual(res.success, true);
      assert.ok(res.checkoutUrl);
      assert.match(res.checkoutUrl, /^https:\/\/nowpayments\.io\/payment\/\?iid=/);
      assert.ok(res.invoiceId);
      assert.ok(res.payAddress, 'Direct deposit payAddress should be present');
      assert.ok(res.payAmount, 'Deposit payAmount should be present');
      assert.strictEqual(res.payCurrency, 'usdttrc20');
      assert.strictEqual(capturedBody.payCurrency, 'usdttrc20');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('createCheckoutSession surfaces gateway error response cleanly', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      text: async () => '{"error":"NOWPayments invoice API error (403)"}'
    });
    try {
      const ctrl = new BangplanixPricingController();
      const res = await ctrl.createCheckoutSession('professional', 'unit-test@bangplanix.io', 'Unit Tester', 'usdttrc20');
      assert.strictEqual(res.success, false);
      assert.ok(res.error?.includes('403'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});


