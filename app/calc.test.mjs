import assert from 'node:assert/strict';
import { purchaseOptions, repairTotals, batteryClass, testsFor, missingPhotos, diagnose } from './calc.js';

// Spec example: 2000 - 250 - 100 - 50 - 300 - 100 = 1200
const o = purchaseOptions({ expected_sale: 2000, parts: 250, labor: 100, expenses: 50, margin: 300, risk: 100, extra_margin: 100, market_min: 1900 });
assert.equal(o.medium.total, 1200);
assert.equal(o.conservative.sale, 1900);
assert.equal(o.conservative.total, 1900 - 250 - 100 - 50 - 400 - 100);
assert.equal(o.max.total, 2000 - 250 - 100 - 50 - 150 - 100);
assert.ok(o.conservative.total <= o.medium.total && o.medium.total <= o.max.total);
assert.equal(purchaseOptions({ expected_sale: 100, parts: 500 }).medium.total, 0, 'never negative');
assert.equal(purchaseOptions({ expected_sale: 2000, margin: 0 }).conservative.sale, 2000, 'no market -> expected');

// Spec repair example: 350 + 180 + 220 parts, 100 labor, 30 other
const t = repairTotals([
  { kind: 'part', qty: 1, unit_price: 350, unit_cost: 200 }, { kind: 'part', qty: 1, unit_price: 180, unit_cost: 90 },
  { kind: 'part', qty: 1, unit_price: 220, unit_cost: 120 }, { kind: 'labor', qty: 1, unit_price: 100 },
  { kind: 'other', qty: 1, unit_price: 30, unit_cost: 30 }, { kind: 'discount', qty: 1, unit_price: 50 }], 15);
assert.equal(t.partsPrice, 750); assert.equal(t.labor, 100); assert.equal(t.other, 30); assert.equal(t.discount, 50);
assert.equal(t.subtotal, 830); assert.equal(t.vat, 124.5); assert.equal(t.total, 954.5);
assert.equal(t.costTotal, 440); assert.equal(t.margin, 390);

const R = { excellent: 95, very_good: 90, good: 85, weak: 80 };
assert.equal(batteryClass(96, false, R), 'excellent'); assert.equal(batteryClass(90, false, R), 'very_good');
assert.equal(batteryClass(85, false, R), 'good'); assert.equal(batteryClass(82.4, false, R), 'weak');
assert.equal(batteryClass(79, false, R), 'replace'); assert.equal(batteryClass(99, true, R), 'replace');
assert.equal(batteryClass(null, false, R), 'unverifiable');

const cat = [{ code: 'scr_touch' }, { code: 'btn_action', min_product: 'iPhone16' }, { code: 'cam_extra' }];
assert.deepEqual(testsFor(cat, 'full', 'iPhone15,2').map(x => x.code), ['scr_touch', 'cam_extra']);
assert.deepEqual(testsFor(cat, 'full', 'iPhone16,1').map(x => x.code), ['scr_touch', 'btn_action', 'cam_extra']);
assert.deepEqual(testsFor(cat, 'quick', null).map(x => x.code), ['scr_touch']);

assert.equal(missingPhotos([{ slot: 'front', phase: 'before' }], [{ slot: 'back', phase: 'before' }]).length, 9);
console.log('calc tests: all passed');

// التشخيص
{
  const cat = ['dev_activation','dev_findmy','bat_health','scr_touch','scr_colors','cam_rear','cam_front','aud_speaker','aud_mic','sen_faceid','con_cell','port_charge']
    .map(code => ({ code, name_ar: code, part: { bat_health: 'battery', scr_touch: 'screen', scr_colors: 'screen' }[code] || null, method: 'manual' }));
  const all = (over = {}) => cat.map(c => ({ test_code: c.code, status: over[c.code] || 'pass' }));
  const pc = [{ id: 1, part_key: 'screen', product_type: 'iPhone15,2', quality: 'high', cost_price: 400, sell_price: 600, install_fee: 50, qty: 0 },
    { id: 2, part_key: 'screen', product_type: 'iPhone15,2', quality: 'high', cost_price: 450, sell_price: 650, install_fee: 50, qty: 2 },
    { id: 3, part_key: 'screen', product_type: 'iPhone14,5', quality: 'high', cost_price: 100, sell_price: 200, install_fee: 0, qty: 5 }];
  const d = x => diagnose({ flow: 'purchase', productType: 'iPhone15,2', catalog: cat, defects: [], partHistory: [], partsCatalog: pc, ...x });
  assert.equal(d({ results: all() }).verdict, 'clean');
  assert.equal(d({ results: [] }).verdict, 'incomplete'); assert.equal(d({ results: [] }).missing.length, 12);
  assert.equal(d({ results: all({ dev_findmy: 'fail', scr_touch: 'fail' }) }).verdict, 'locked', 'iCloud يغلب كل شي');
  assert.equal(d({ results: all({ dev_findmy: 'unavailable' }) }).verdict, 'incomplete', 'ما انقرأ القفل = ما نقول سليم');
  const two = d({ results: all({ scr_touch: 'fail', scr_colors: 'fail' }), defects: [{ type: 'screen_crack', severity: 'severe' }] });
  assert.equal(two.verdict, 'repair'); assert.equal(two.faults.length, 1, 'ثلاثة أسباب، شاشة وحدة');
  assert.equal(two.faults[0].option.id, 2, 'المتوفرة قبل الأرخص غير المتوفرة'); assert.equal(two.cost, 500);
  const un = d({ results: all({ bat_health: 'fail' }) }); assert.deepEqual(un.unpriced, ['بطارية']); assert.equal(un.cost, 0);
  assert.equal(d({ results: all(), defects: [{ type: 'back_scratch', severity: 'minor' }] }).verdict, 'clean');
  assert.equal(d({ results: all(), partHistory: [{ part: 'screen', state: 'unknown_part_msg' }] }).verdict, 'review');
  const mute = [{ code: 'btn_mute', max_product: 'iPhone15' }, { code: 'btn_action', min_product: 'iPhone16' }, { code: 'cam_extra', skip_products: ['iPhone14,6'] }];
  assert.deepEqual(testsFor(mute, 'repair', 'iPhone16,1').map(x => x.code), ['btn_action', 'cam_extra']);
  assert.deepEqual(testsFor(mute, 'repair', 'iPhone14,6').map(x => x.code), ['btn_mute']);
}
console.log('كل الاختبارات نجحت');
