import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareLedgerIntent} from '../canonical-ledger-relay.mjs';
import {billingNameFromBindings,boundLegacyBillingName,BINDING_SQL} from '../legacy-billing-name.mjs';
import {verifiedOrderOrigins} from '../order-origins.mjs';

// Fake data only (shape of the real Thạnh Phú case, not real records).
const quote={
 currency:'VND',profileId:'11111111-1111-4111-8111-111111111111',
 addressId:'22222222-2222-4222-8222-222222222222',invoiceMode:'single',
 delivery:{addressId:'22222222-2222-4222-8222-222222222222',
  recipientName:'tô võ bích hằng',recipientPhone:'0900000000',
  address:'52 Đường Giả Lập, TP.HCM'},
 items:[{code:'TP-00003',name:'Satori 500ml',unit:'thùng',qty:2,
  unitPrice:80000,listPrice:100000,lineTotal:160000}],
 goodsVnd:160000,shippingVnd:0,vatVnd:0,totalVnd:160000,
 deliveryRequest:{deliveryNote:'Giao trước 10h',requestedDeliveryAt:null}
};
const requestId='4e2bdbac-037d-445d-a4bb-0ab075a7d111';
const bind=(invoiceNo,sourceName)=>({details:{invoiceNo,sourceId:'src'+invoiceNo,sourceName}});

test('no Khách cũ binding keeps the old behaviour (recipient = customer)',()=>{
 const i=prepareLedgerIntent({quote,requestId,expectedRevision:1});
 assert.equal(i.order.name,'tô võ bích hằng');
 assert.equal(i.order.deliveryNote,'Giao trước 10h');
 assert.equal(i.confirmedNewCustomer,true);
});

test('bound account bills the bound customer and keeps the recipient in the note',()=>{
 const i=prepareLedgerIntent({quote,requestId,expectedRevision:1,billingName:'Nhà Hàng Thạnh Phú'});
 assert.equal(i.order.name,'Nhà Hàng Thạnh Phú');
 assert.equal(i.order.deliveryNote,'Người nhận: tô võ bích hằng · Giao trước 10h');
 assert.equal(i.order.phone,'0900000000');
 assert.equal(i.order.location,'52 Đường Giả Lập, TP.HCM');
 assert.equal(i.order.total,160000);
});

test('same name (different case) adds no recipient line',()=>{
 const i=prepareLedgerIntent({quote,requestId,expectedRevision:1,billingName:'Tô Võ Bích Hằng'});
 assert.equal(i.order.name,'Tô Võ Bích Hằng');
 assert.equal(i.order.deliveryNote,'Giao trước 10h');
});

test('a long note is never cut to make room for the recipient',()=>{
 const long='x'.repeat(295);
 const i=prepareLedgerIntent({quote:{...quote,deliveryRequest:{deliveryNote:long}},
  requestId,expectedRevision:1,billingName:'Nhà Hàng Thạnh Phú'});
 assert.equal(i.order.deliveryNote,long);
 assert.equal(i.order.name,'Nhà Hàng Thạnh Phú');
});

test('invalid billing name is refused, not silently written',()=>{
 for(const bad of ['', ' a ', 'x'.repeat(121), 42])
  assert.throws(()=>prepareLedgerIntent({quote,requestId,expectedRevision:1,billingName:bad}),
   /LEDGER_BILLING_NAME_INVALID/);
});

test('newest bound old invoice decides the customer name',()=>{
 assert.equal(billingNameFromBindings([]),null);
 assert.equal(billingNameFromBindings([bind(5931,'Quán Thạnh Phú'),bind(6010,'Nhà Hàng  Thạnh Phú')]),
  'Nhà Hàng Thạnh Phú');
 // Malformed rows are ignored, never turned into a name.
 assert.equal(billingNameFromBindings([{details:{invoiceNo:'6010',sourceName:'X Y'}},
  {details:{invoiceNo:7000,sourceName:' '}},null]),null);
});

test('only owner bindings for THIS account are read',async()=>{
 let seen;
 const db={query:async(sql,params)=>{seen={sql,params};return {rows:[bind(6001,'Nhà Hàng Thạnh Phú')]}}};
 assert.equal(await boundLegacyBillingName(db,'acc-1'),'Nhà Hàng Thạnh Phú');
 assert.deepEqual(seen.params,['acc-1']);
 assert.match(BINDING_SQL,/account_id=\$1 AND actor='owner' AND event_type='LEGACY_INVOICE_ACCOUNT_BOUND'/);
});

test('/api/v2/confirm passes the bound customer into the checkout',()=>{
 const router=readFileSync(new URL('../router.mjs',import.meta.url),'utf8');
 assert.match(router,/billingName=await boundLegacyBillingName\(pool,actor\.id\)[\s\S]{0,200}expectedRevision:status\.revision,billingName/);
});

test('order origins carry the invoice customer name for the Android label',()=>{
 const base={ledgerInvoiceId:'L1',invoiceNo:'6034',accountId:'a1',requestId:'r1',
  state:'COMMITTED',intentRequestId:'r1',quoteAccountId:'a1',quoteProfileId:'p1',
  profileAccountId:'a1',accountName:'tô võ bích hằng',currentRole:'retail',
  snapshotCount:1,snapshotProfileId:'p1',snapshotRole:'retail'};
 const [withName]=verifiedOrderOrigins([{...base,customerName:'Nhà Hàng Thạnh Phú'}]);
 assert.equal(withName.customerName,'Nhà Hàng Thạnh Phú');
 assert.equal(withName.accountRole,'retail');
 const [old]=verifiedOrderOrigins([{...base,customerName:null}]);
 assert.equal('customerName' in old,false);
});
