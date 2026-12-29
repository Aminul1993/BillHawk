// Run: node test.mjs — checks the pure parsing/audit logic embedded in index.html.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const logic = html.match(/<script data-logic>([\s\S]*?)<\/script>/)[1];
const { parseMoney, parseReceipt, auditBill, shouldFallback, readPages, buildExport, buildCsv, dragBox, nudgeBox, addPart, ocrScale } =
  new Function(logic + '\nreturn { parseMoney, parseReceipt, auditBill, shouldFallback, readPages, buildExport, buildCsv, dragBox, nudgeBox, addPart, ocrScale };')();
const item = (line) => parseReceipt(line).items[0];
const audit = (raw) => { const p = parseReceipt(raw); return auditBill(p.items, p.summary, 2); };

test('parseMoney separators', () => {
  for (const [s, v] of [['$1,234.56', 1234.56], ['1.234,56', 1234.56], ['1,23,456.00', 123456],
    ['26,97', 26.97], ['1,5', 1.5], ['1,234', 1234], ['-2.00', -2]]) assert.equal(parseMoney(s), v, s);
  assert.ok(Number.isNaN(parseMoney('abc')));
});

test('line item shapes', () => {
  const i = (desc, qty, unit, total) => ({ desc, qty, unit, total });
  assert.deepEqual(item('EGGS 2 x 4.25 9.50'), i('EGGS', '2', '4.25', '9.50'));
  assert.deepEqual(item('EGGS 2 × 4.25 9.50'), i('EGGS', '2', '4.25', '9.50'));
  assert.deepEqual(item('Widget\t2\t4.25\t9.50'), i('Widget', '2', '4.25', '9.50'));
  assert.deepEqual(item('Paneer Tikka 2 250 500'), i('Paneer Tikka', '2', '250.00', '500.00'));
  assert.deepEqual(item('2 COKE 500 1.50 3.00'), i('COKE 500', '2', '1.50', '3.00'));
  assert.deepEqual(item('2 Burger 1.50 3.10'), i('Burger', '2', '1.50', '3.10'));
  assert.deepEqual(item('WIDGET 14.25 14.25'), i('WIDGET', '1', '14.25', '14.25'));
  assert.deepEqual(item('Milk 2.99'), i('Milk', '1', '2.99', '2.99'));
});

test('summary lines', () => {
  const s = (t) => parseReceipt(t).summary;
  assert.equal(s('TOTAL 125000.00').grandTotal, '125000.00');
  assert.equal(s('Total incl. GST 118.00').grandTotal, '118.00');
  assert.equal(s('TOTAL 50.00\nTOTAL ITEMS 5').grandTotal, '50.00');
  assert.equal(s('TOTAL 50.00\nBALANCE DUE 0.00').grandTotal, '50.00');
  assert.equal(s('TAX INVOICE 123').tax, '');
  assert.equal(s('GST No: 1234').tax, '');
  assert.equal(s('CGST 9% 4.50\nSGST 9% 4.50').tax, '9.00');
  assert.equal(s('CGST 9% 4.50\nSGST 9% 4.50\nTotal Tax 9.00').tax, '9.00');
  assert.equal(s('CGST @ 9%').tax, '');
  assert.equal(s('Discount -2.00').discount, '2.00');
});

test('audit', () => {
  const ok = audit('Eggs 2 x 5.00 10.00\nSUBTOTAL 10.00\nDISCOUNT -2.00\nTAX 1.00\nTIP 1.00\nTOTAL 10.00');
  assert.ok(ok.hasData && ok.okOverall);
  const bad = audit('Eggs 2 x 4.25 9.50\nSUBTOTAL 9.50\nTOTAL 10.00');
  assert.equal(bad.failingRows[0].varianceC, 100);
  assert.equal(bad.grandCheck.varianceC, 50);
  assert.ok(!bad.okOverall);
  const s = { subtotal: '', tax: '', discount: '', tip: '', grandTotal: '' };
  const row = (total) => auditBill([{ desc: 'x', qty: '3', unit: '0.33', total }], s, 2);
  assert.ok(row('1.01').okOverall && !row('1.02').okOverall);       // tolerance boundary
  assert.ok(!row('').hasData, 'nothing was compared, so it must not pass');
});

test('fallback triggers', () => {
  const f = (o) => shouldFallback({ text: 'long enough receipt text', confidence: 90, threshold: 65, itemsCount: 1, ...o });
  assert.equal(f({}), null);
  assert.equal(f({ text: 'short' }), 'blank');
  assert.equal(f({ confidence: 64.9 }), 'low-confidence');
  assert.equal(f({ itemsCount: 0, summaryCount: 1 }), 'no-items');
});

test('correct bills pass', () => {
  const bills = {
    'payment after total': 'Bread 5.00\nSubtotal 5.00\nTotal 5.00\nUPI 5.00\nContactless 5.00',
    'cash without subtotal': 'Bread 5.00\nCash 10.00\nChange Due 5.00\nTotal 5.00',
    'card slip line': 'Bread 5.00\nVISA ****1234 5.00\nTotal 5.00',
    'delivery fee': 'Pizza 10.00\nSubtotal 10.00\nDelivery Fee 2.00\nTotal 12.00',
    'fee between two totals': 'Pizza 10.00\nItem Total 10.00\nDelivery Fee 2.00\nGrand Total 12.00',
    'fee restated after total': 'Pizza 10.00\nDelivery Fee 2.00\nTotal 12.00\nIncludes delivery charge 2.00\nTotal 12.00',
    'taxable amount is not a fee': 'Pen 10.00\nSubtotal 10.00\nTaxable Amount 10.00\nGST 5% 0.50\nTotal 10.50',
    'round off': 'Thali 100.40\nSubtotal 100.40\nRound Off -0.40\nTotal 100.00',
    'round off (-)': 'Thali 100.40\nSubtotal 100.40\nRound Off (-) 0.40\nTotal 100.00',
    'large whole amounts': 'Laptop 1 45000 45000\nTotal 45000',
    'tax included': 'Coffee 6.00\nCake 6.00\nTotal 12.00\nVAT 20% 2.00',
    'service charge and tip': 'Meal 50.00\nSubtotal 50.00\nService Charge 5.00\nTip 3.00\nTotal 58.00',
    'suggested tips': 'Meal 50.00\nSubtotal 50.00\nTotal 50.00\nSuggested Tip 18% 9.00\nTip 20% 10.00',
    'savings note': 'Meal 50.00\nSubtotal 50.00\nTotal 50.00\nTotal Savings 4.00\nYou saved 4.00',
    'discount above net subtotal': 'Shirt 20.00\nDiscount -5.00\nSubtotal 15.00\nTotal 15.00',
    'discount above gross subtotal': 'Shirt 20.00\nDiscount -5.00\nSubtotal 20.00\nTotal 15.00',
    'discount without subtotal': 'Shirt 20.00\nDiscount 5.00\nTotal 15.00',
    'return with trailing minus': 'Shirt 20.00\nReturn 5.00-\nTotal 15.00',
    'common words in products': 'Gift Card 20.00\nTable Cloth 12.00\nPhone Case 3.00\nTotal Yogurt 3.99\nSubtotal 38.99\nTotal 38.99',
    'amount due printed first': 'Amount Due 10.00\nPen 4.00\nBook 6.00\nTotal 10.00',
    'part payment': 'Pen 10.00\nTotal 10.00\nPaid 4.00\nBalance Due 6.00',
  };
  for (const [name, raw] of Object.entries(bills)) {
    const a = audit(raw);
    assert.ok(a.hasData && a.okOverall && a.grandCheck, name + ' ' + JSON.stringify(parseReceipt(raw)));
  }
  assert.ok(audit(bills['tax included']).taxIncluded);
  assert.equal(parseReceipt(bills['common words in products']).items.length, 4);
  assert.equal(parseReceipt('Pen 1.00\nReceipt 1029384\nVAT 123456789\nTel 98765 43210').summary.tax, '');
});

test('wrong bills still fail', () => {
  for (const raw of ['Pizza 10.00\nSubtotal 10.00\nDelivery Fee 2.00\nTotal 13.00',
    'Coffee 6.00\nCake 6.00\nVAT 20% 2.00\nTotal 13.00', 'Shirt 20.00\nDiscount -5.00\nSubtotal 16.00\nTotal 16.00',
    'Laptop 1 45000 46000\nTotal 46000']) assert.equal(audit(raw).okOverall, false, raw);
});

test('nothing checked is not a pass', () => {
  const a = auditBill([{ desc: 'x', qty: '1', unit: '5', total: '' }],
    { subtotal: '', tax: '', discount: '', tip: '', other: '', grandTotal: '' }, 2);
  assert.equal(a.okOverall, false);
});

test('whole-number prices', () => {
  const names = (r) => r.items.map((i) => i.desc);
  const good = parseReceipt('Cafe\nTable 5\nIdli 40\nDosa 80\nTotal 120');
  assert.deepEqual(names(good), ['Idli', 'Dosa']);
  assert.ok(!good.guessed && auditBill(good.items, good.summary, 2).okOverall);
  assert.deepEqual(names(parseReceipt('Springfield 62704\nIdli 40\nDosa 80\nTotal 120')), ['Idli', 'Dosa']);
  assert.deepEqual(names(parseReceipt('Laptop 45000\nMouse 500\nTotal 45500')), ['Laptop', 'Mouse']);
  assert.deepEqual(names(parseReceipt('Idli 40\nCoffee 25.50\nTotal 65.50')), ['Idli', 'Coffee']);
  // A wrong bill still shows its items, but is marked as a guess so the cloud reader gets a try.
  const wrong = parseReceipt('Idli 40\nDosa 80\nTotal 130');
  assert.deepEqual(names(wrong), ['Idli', 'Dosa']);
  assert.ok(wrong.guessed && !auditBill(wrong.items, wrong.summary, 2).okOverall);
  // Notes must not become items when the decimal prices are already read.
  assert.deepEqual(names(parseReceipt('Block 7\nPen 2.00\nTotal 3.00')), ['Pen']);
});

test('quantities with a unit', () => {
  const qtys = (raw) => parseReceipt(raw).items.map((i) => i.qty);
  // sample/images (2).jpg: the salt is overcharged, the half kilo of tea is right.
  const bill = ['1. | Rice (Sella) 5 Kg 6.50 32.50', '2. | Wheat Flour (Atta) 10 Kg 4,00 40,00', '3. | Sugar 2 Kg 5.75 11.50',
    '4. | Tea (Kashmir) 1/2 Kg | 12.00 6.00', '5. | Mustard Oil 1 Ltr. 16.00 16.00', '6. | Dal (Masoor) 2 Kg 7.00 14,00',
    '7, | Salt 1 Kg 1.50 4,50', '8. | Soap (Nirma) 2 Pcs. 2.25 4.50', 'TOTAL 126.00'].join('\n');
  assert.deepEqual(qtys(bill), ['5', '10', '2', '0.5', '1', '2', '1', '2']);
  const a = audit(bill);
  assert.deepEqual(a.failingRows.map((r) => [r.desc, r.expectedC, r.totalC]), [['7, Salt 1 Kg', 150, 450]]);
  assert.equal(a.verdict, 'mismatch');
  assert.ok(audit(bill.replace('1.50 4,50', '1.50 1.50')).verdict === 'match', 'the corrected bill passes');
  assert.deepEqual(qtys('Ghee 1 1/2 Kg 400.00 600.00'), ['1.5']);
  assert.deepEqual(qtys('1 | Rice 5 Kg 6.50 32.50'), ['5'], 'a line number is not the quantity');
  // Pack sizes keep the old behaviour.
  assert.deepEqual(qtys('Rice 5 Kg 250.00 500.00\nSugar 1 Kg 40.00 40.00'), ['2', '1']);
  assert.deepEqual(qtys('2 Oil 5 L 250.00 500.00'), ['2']);
  assert.deepEqual(qtys('Rice 5 Kg 200.00'), ['1']);
});

test('whole prices after a quantity with a unit', () => {
  const rows = (raw) => parseReceipt(raw).items.map((i) => [i.desc, i.qty, i.unit, i.total].join('|'));
  assert.deepEqual(rows('Rice 5 Kg 40 200'), ['Rice 5 Kg|5|40.00|200.00']);
  assert.deepEqual(rows('1 | Tea 1/2 Kg | 400 | 200'), ['1 Tea 1/2 Kg|0.5|400.00|200.00']);
  assert.deepEqual(rows('Cement 50 Nos 900 45000'), ['Cement 50 Nos|50|900.00|45000.00']);
  const bill = 'Rice 5 Kg 40 200\nDal 2 Kg 90 180\nSalt 1 Kg 20 60\nTotal 440';
  const a = audit(bill);
  assert.deepEqual(a.failingRows.map((r) => [r.desc, r.expectedC, r.totalC]), [['Salt 1 Kg', 2000, 6000]]);
  assert.equal(audit(bill.replace('20 60', '20 20').replace('440', '400')).verdict, 'match');
  assert.equal(audit('Rice 5 Kg 40 200\nSalt 1 Kg 20 60\nTotal 260').failingRows.length, 1, 'one good line is enough to catch the other');
  assert.deepEqual(rows('Rice 5 Kg 200 200'), ['Rice 5 Kg|1|200.00|200.00']);
  // A pack size keeps its printed amount and is not reported as an error.
  assert.deepEqual(rows('Coke 2 L 3 100\nTotal 100'), ['Coke 2 L|1|100.00|100.00']);
  // On a wrong bill the lines without a quantity are still shown.
  assert.deepEqual(rows('Rice 5 Kg 40 200\nSalt 20\nTotal 230'), ['Rice 5 Kg|5|40.00|200.00', 'Salt|1|20.00|20.00']);
});

test('prices written 40/-', () => {
  const rows = (raw) => parseReceipt(raw).items.map((i) => [i.desc, i.qty, i.unit, i.total].join('|'));
  for (const [s, v] of [['40/-', 40], ['2,500/-', 2500], ['40.50/-', 40.5], ['6935/=00', 6935], ['-40/-', -40], ['-2.00', -2]]) assert.equal(parseMoney(s), v, s);
  assert.deepEqual(rows('Rice 5 Kg 40/- 200/-'), ['Rice 5 Kg|5|40.00|200.00']);
  assert.deepEqual(rows('Salt 1 Kg 20/- 60/~\nDal 2 Kg 90/~ 180/-'), ['Salt 1 Kg|1|20.00|60.00', 'Dal 2 Kg|2|90.00|180.00'], 'OCR reads /- as /~');
  assert.deepEqual(rows('Paneer 2 250/- 500/-'), ['Paneer|2|250.00|500.00']);
  assert.deepEqual(rows('Idli ₹ 40/-'), ['Idli|1|40.00|40.00']);
  assert.deepEqual(rows('Laptop 45000/='), ['Laptop|1|45000.00|45000.00']);
  assert.equal(audit('Rice 5 Kg 40/- 200/-\nIdli 40 /-\nDiscount 10/-\nTotal Rs. 230/-').verdict, 'match');
  assert.equal(audit('Rice 5 Kg 40/- 210/-\nIdli 40/-\nTotal 250/-').verdict, 'mismatch');
  assert.equal(parseReceipt('Fee 6935/=00\nCGST 9% 625/=00\nTotal 7560/=00').summary.tax, '625.00');
});

test('green needs a total and a readable scan', () => {
  // sample/images (3).jpg: one line of six was read, and no total.
  const p = parseReceipt('Glan Cadened Loaigpon x 8.00');
  assert.equal(p.items.length, 1);
  assert.equal(auditBill(p.items, p.summary, 2).verdict, 'unsure');
  const full = parseReceipt('Tea 2.00\nTOTAL 2.00');
  assert.equal(auditBill(full.items, full.summary, 2).verdict, 'match');
  assert.equal(auditBill(full.items, full.summary, 2, true).verdict, 'unsure');
  const bad = parseReceipt('Tea 2.00\nTOTAL 3.00');
  assert.equal(auditBill(bad.items, bad.summary, 2, true).verdict, 'mismatch');
  const out = buildExport({ ...full, tolerance: 0.02, currency: '$', rawText: '', poorScan: true });
  assert.equal(out.audit.passed, null);
  assert.match(buildCsv(out), /Status,Not Fully Checked$/);
});

test('small photos are enlarged before reading', () => {
  assert.equal(ocrScale(640, 480, 640, 2000), 3);
  assert.equal(ocrScale(800, 600, 800, 2000), 2.5, 'never past the size limit');
  assert.equal(ocrScale(1600, 1200, 1600, 2000), 1);
  assert.equal(ocrScale(4000, 3000, 4000, 2000), 0.5);
  assert.equal(ocrScale(4000, 900, 80, 2000), 1, 'a small part of a big photo is already sharp');
});

test('one failed page keeps the others', async () => {
  let calls = 0;
  const read = (fail) => async (i) => {
    calls++;
    if (fail[i]) throw new Error(fail[i]);
    return { text: 'cloud ' + i, confidence: 90 - i };
  };
  let r = await readPages(3, read({ 1: 'file too large' }), ['a', 'b', 'c']);
  assert.deepEqual([r.pages, r.missing, r.confidence, calls], [['cloud 0', 'b', 'cloud 2'], [2], 88, 3]);
  calls = 0;
  r = await readPages(4, read({ 1: 'OCR.space rate limit reached' }));
  assert.deepEqual([r.missing, calls], [[2, 3, 4], 2], 'stops asking once rate limited');
  await assert.rejects(readPages(2, read({ 0: 'x', 1: 'y' })), /x/);
  await assert.rejects(readPages(2, read({ 1: 'cancelled' })), /cancelled/);
  await assert.rejects(readPages(1, async () => ({ text: ' ', confidence: 0 })), /no text/);
});

test('exports', () => {
  const none = { subtotal: '', tax: '', discount: '', tip: '', other: '', grandTotal: '' };
  const make = (items, summary) => {
    const out = buildExport({ items, summary: { ...none, ...summary }, tolerance: 0.02, currency: '$', fileName: 'a.png', rawText: 'raw' });
    return [out, buildCsv(out)];
  };
  let [json, csv] = make([{ desc: 'x', qty: '1', unit: '5', total: '' }], {});
  assert.equal(json.audit.passed, null);
  assert.match(csv, /Status,Not checked$/);
  [json, csv] = make([{ desc: '=1+1, "x"', qty: '2', unit: '4.25', total: '9.50' }], { subtotal: '9.50', tax: '1', grandTotal: '10.50' });
  assert.equal(json.audit.passed, false);
  assert.deepEqual(json.audit.lineItemMismatches, [{ description: '=1+1, "x"', printed: 9.5, expected: 8.5, variance: 1 }]);
  assert.ok(csv.includes(`"'=1+1, ""x""",2,4.25,9.5,8.5,MISMATCH,1`));
  assert.ok(csv.includes('\nTax,1,,,\n') && csv.includes('\nGrand Total,10.5,10.5,OK,0\n'));
  assert.match(csv, /Status,Discrepancy Found$/);
  [json, csv] = make([{ desc: 'x', qty: '1', unit: '12', total: '12' }], { tax: '2', grandTotal: '12' });
  assert.deepEqual([json.audit.passed, json.audit.verdict], [null, 'check-tax'], 'a forgotten tax looks the same, so never a pass');
  assert.match(csv, /Grand Total,12,12,CHECK TAX,0[^]*Status,Check Tax$/);
  [json, csv] = make([{ desc: 'x', qty: '1', unit: '12', total: '12' }], { tax: '2', grandTotal: '14' });
  assert.deepEqual([json.audit.passed, json.audit.verdict], [true, 'match']);
  assert.match(csv, /Status,Arithmetic Matches$/);
  [json] = make([{ desc: 'x', qty: '2', unit: '5', total: '12' }], { tax: '2', grandTotal: '12' });
  assert.equal(json.audit.verdict, 'mismatch', 'a wrong row outranks the tax question');
});

test('selected area stays on the page', () => {
  assert.deepEqual(dragBox({ x: 0.75, y: 0.5 }, { x: 0.25, y: 2 }), { x: 0.25, y: 0.5, w: 0.5, h: 0.5 });   // dragged up-left and off the page
  const box = { x: 0.5, y: 0.5, w: 0.5, h: 0.25 };
  assert.deepEqual(nudgeBox(box, 0.25, -1, false), { ...box, x: 0.5, y: 0 });
  assert.deepEqual(nudgeBox(box, 0.25, 1, true), { ...box, w: 0.5, h: 0.5 });
  assert.ok(nudgeBox(box, -1, -1, true).w > 0);
  assert.equal(shouldFallback({ text: 'MILK 2.99', confidence: 90, itemsCount: 1, threshold: 65, minLength: 1 }), null);
});

test('a marked part adds lines and only fills missing totals', () => {
  const bill = parseReceipt('Tea 1 x 2.00 2.00\nTOTAL 5.00');
  const sum = addPart(bill, parseReceipt('Cake 1 x 3.00 3.00\nSUBTOTAL 5.00\nTOTAL 9.00'));
  assert.deepEqual(sum.items.map((i) => i.desc), ['Tea', 'Cake']);
  assert.equal(sum.summary.subtotal, '5.00');
  assert.equal(sum.summary.grandTotal, '5.00');
});
