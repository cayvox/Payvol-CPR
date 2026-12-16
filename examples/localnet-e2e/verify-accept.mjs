/**
 * The independent acceptance check, adopted from the September 2026 second
 * review (tools/audit-2026-09-b/live/): reads the acceptance update by id with
 * its own Ledger API query, and proves the pending offer was consumed and the
 * recipient's exact holding contract was created in that update.
 */
import {SignJWT} from 'jose';
import {HOLDING_INTERFACE_FILTER} from './trust.mjs';import {readFileSync,writeFileSync} from 'node:fs';import assert from 'node:assert/strict';
const state=JSON.parse(readFileSync('artifacts/localnet-e2e.json')),receiver=state.payee.partyId;
const jwt=await new SignJWT({scope:''}).setProtectedHeader({alg:'HS256'}).setIssuer('unsafe-auth').setSubject('ledger-api-user').setAudience('https://canton.network.global').setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode('unsafe'));
const body={updateId:state.accept.updateId,updateFormat:{includeTransactions:{eventFormat:{filtersByParty:{[receiver]:{cumulative:[{identifierFilter:{WildcardFilter:{value:{includeCreatedEventBlob:true}}}},{identifierFilter:{InterfaceFilter:{value:{interfaceId:HOLDING_INTERFACE_FILTER,includeInterfaceView:true,includeCreatedEventBlob:false}}}}]}},verbose:true},transactionShape:'TRANSACTION_SHAPE_LEDGER_EFFECTS'}}};
const r=await fetch('http://127.0.0.1:2975/v2/updates/update-by-id',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+jwt},body:JSON.stringify(body)}),raw=await r.json();assert.equal(r.ok,true,JSON.stringify(raw));writeFileSync('artifacts/localnet-accept-update.json',JSON.stringify(raw,null,2));
const events=raw.update.Transaction.value.events,holding=state.receiverAfter[0];assert.ok(events.some(e=>e.CreatedEvent?.contractId===holding.contractId),'Holding must be created by the independent acceptance update');
assert.ok(events.some(e=>e.ExercisedEvent?.contractId===state.offerContractId&&e.ExercisedEvent?.consuming===true),'Acceptance must consume the pending offer');
state.acceptanceIndependentlyVerified=true;writeFileSync('artifacts/localnet-e2e.json',JSON.stringify(state,null,2));console.log('PASS: raw acceptance update consumes offer and creates exact recipient holding contract');
