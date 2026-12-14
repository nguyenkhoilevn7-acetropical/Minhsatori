/**
 * Which customer an order from this V2 account belongs to.
 *
 * Source of truth: the owner's own "Khách cũ" bindings
 * (satori_v2_audit LEGACY_INVOICE_ACCOUNT_BOUND, written only by an owner
 * action after confirming identity). Each binding stores the customer name of
 * the old signed invoice it points to (details.sourceName).
 *
 * Rule: the newest bound old invoice (highest invoice number) decides the
 * customer name. No binding -> null (unchanged behaviour: recipient name).
 * Never guesses from the recipient name, phone or address.
 */
import {billingNameKey} from './canonical-ledger-relay.mjs';

export const BINDING_SQL='SELECT details FROM satori_v2_audit '+
 "WHERE account_id=$1 AND actor='owner' AND event_type='LEGACY_INVOICE_ACCOUNT_BOUND' "+
 'ORDER BY id DESC LIMIT 300';

export function billingNameFromBindings(rows){
 let best=null;
 for(const row of Array.isArray(rows)?rows:[]){
  const d=row?.details||{};
  const name=typeof d.sourceName==='string'?d.sourceName.normalize('NFC').replace(/\s+/g,' ').trim():'';
  if(!Number.isSafeInteger(d.invoiceNo)||d.invoiceNo<1)continue;
  if(name.length<2||name.length>120||!billingNameKey(name))continue;
  if(!best||d.invoiceNo>best.invoiceNo)best={invoiceNo:d.invoiceNo,name};
 }
 return best?best.name:null;
}

export async function boundLegacyBillingName(db,accountId){
 const {rows}=await db.query(BINDING_SQL,[accountId]);
 return billingNameFromBindings(rows);
}
