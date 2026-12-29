import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutLedgerRevision} from '../canonical-ledger-relay.mjs';
const params={accountId:'acct',quoteId:'quote',requestId:'request'};
const pool=(intent)=>({query:async (_sql,args)=>{assert.deepEqual(args,['acct','quote','request']);return {rows:intent?[{canonical_intent:intent}]:[]}}});
test('existing immutable checkout does not need a separate status read',async()=>{
 assert.equal(await checkoutLedgerRevision(pool({requestId:'request',expectedRevision:42}),params,async()=>{throw Error('must not read')}),42);
});
test('retry only a transient signed status read and use returned revision',async()=>{
 let count=0;
 assert.equal(await checkoutLedgerRevision(pool(),params,async(action,payload,options)=>{
  assert.equal(action,'system.status');assert.deepEqual(payload,{});
  if(++count===1){assert.equal(options.timeoutMs,8000);throw new DOMException('timeout','AbortError')}
  assert.equal(options.timeoutMs,15000);return {revision:43};
 }),43);assert.equal(count,2);
});
test('invalid revision is not accepted; unavailable read never permits a write',async()=>{
 let count=0;
 await assert.rejects(()=>checkoutLedgerRevision(pool(),params,async()=>{count++;return {revision:0}}),{code:'LEDGER_STATUS_UNAVAILABLE'});
 assert.equal(count,1);
 await assert.rejects(()=>checkoutLedgerRevision(pool(),params,async()=>{throw Error('READ_ONLY_UPSTREAM_HTTP_503')}),{code:'LEDGER_STATUS_UNAVAILABLE'});
});
