/**
 * A full merchant-path payment on a fresh Canton LocalNet.
 *
 * ADOPTED FROM THE SEPTEMBER 2026 SECOND REVIEW (tools/audit-2026-09-b/live/),
 * which ran this flow first: fresh Ed25519 keys, new external parties, a 1000
 * test CC tap, a 1.5 CC transfer carrying `payvol.xyz/request-digest`/`payvol.xyz/profile`
 * metadata, an independent Ledger API read of the transfer update, recipient
 * acceptance signed with the recipient's own key, and reconciliation over the
 * observation the adapter extracted. The reviewer's script is the source; the
 * only changes here are imports from this workspace instead of an audit
 * checkout, and local artifact paths.
 *
 * RESUMABLE BY DESIGN (the reviewer's): every completed step is recorded in
 * artifacts/localnet-e2e.json and not re-sent on the next run, so `run.mjs`
 * can retry this script while the ledger boots without double-spending steps.
 */
import {SDK,CustomLogAdapter} from '@canton-network/wallet-sdk';
import {SignJWT} from 'jose';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {LOCALNET_TRUST,PACKAGE_ID_MISMATCH_HINT,HOLDING_INTERFACE_FILTER} from './trust.mjs';
const require=createRequire(import.meta.url);
const core=await import('@payvol/core');
const draft=await import('@payvol/core/draft02');
const qr=await import('@payvol/qr');
const QRCode=require('qrcode'),jsQR=require('jsqr'),{PNG}=require('pngjs');
const outfile='artifacts/localnet-e2e.json';
const state=existsSync(outfile)?JSON.parse(readFileSync(outfile)):{kind:'REAL CANTON LOCALNET - NOT PUBLIC DEVNET',startedAt:new Date().toISOString(),steps:[]};
const save=()=>writeFileSync(outfile,JSON.stringify(state,null,2));
const log=(step)=>{state.steps.push({step,at:new Date().toISOString()});save();console.log(step);};
const auth={method:'self_signed',issuer:'unsafe-auth',credentials:{clientId:'ledger-api-user',clientSecret:'unsafe',audience:'https://canton.network.global',scope:''}};
const validatorUrl=new URL('http://127.0.0.1:2903/api/validator'),registryUrl=new URL(validatorUrl.href+'/v0/scan-proxy');
try{
 const sdk=await SDK.create({logAdapter:new CustomLogAdapter(()=>{}),auth,ledgerClientUrl:'http://127.0.0.1:2975',amulet:{auth,validatorUrl,registryUrl,scanApiUrl:'http://127.0.0.1:5012/api/scan'},token:{auth,validatorUrl,registries:[registryUrl]}});log('SDK connected to new localhost ledger');
 const keys={};for(const role of ['payer','payee']){keys[role]=JSON.parse(readFileSync('secrets/'+role+'.json'));if(!state[role]){state[role]=await sdk.party.external.create(keys[role].publicKey,{partyHint:'payvol-e2e-'+role}).sign(keys[role].privateKey).execute();log(role+' party allocated');}}
 const sender=state.payer.partyId,receiver=state.payee.partyId;
 async function submit(tuple,partyId,key){const [commands,disclosedContracts]=tuple;return sdk.ledger.prepare({partyId,commands,disclosedContracts}).sign(key.privateKey).execute({partyId});}
 // Read an update back by id, independently of the submission result. Both the
 // offer and the acceptance go through this: a submission response says a
 // command was accepted, not what the ledger recorded (ADR-0048).
 async function readUpdate(updateId,party){
  const jwt=await new SignJWT({scope:''}).setProtectedHeader({alg:'HS256'}).setIssuer('unsafe-auth').setSubject('ledger-api-user').setAudience('https://canton.network.global').setIssuedAt().setExpirationTime('5m').sign(new TextEncoder().encode('unsafe'));
  const body={updateId,updateFormat:{includeTransactions:{eventFormat:{filtersByParty:{[party]:{cumulative:[{identifierFilter:{WildcardFilter:{value:{includeCreatedEventBlob:true}}}},{identifierFilter:{InterfaceFilter:{value:{interfaceId:HOLDING_INTERFACE_FILTER,includeInterfaceView:true,includeCreatedEventBlob:false}}}}]}},verbose:true},transactionShape:'TRANSACTION_SHAPE_LEDGER_EFFECTS'}}};
  const r=await fetch('http://127.0.0.1:2975/v2/updates/update-by-id',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+jwt},body:JSON.stringify(body)});
  const raw=await r.json();assert.equal(r.ok,true,JSON.stringify(raw));return raw;
 }
 if(!state.tap){state.tap=await submit(await sdk.amulet.tap(sender,'1000'),sender,keys.payer);log('1000 test CC tapped');}
 const payerHoldings=await sdk.token.utxos.list({partyId:sender});
 if(!state.request){
  const holding=payerHoldings.find(x=>x.interfaceViewValue.instrumentId.id==='Amulet');assert.ok(holding,'test CC holding missing');
  const instrument=holding.interfaceViewValue.instrumentId;
  state.request={payload:{version:'0.2-draft',type:'transfer',executionScope:{network:'canton-localnet',synchronizerPolicy:'any'},payee:{party:receiver},requestedReceive:{instrument,amount:'1.5',destination:{owner:receiver,provider:instrument.admin,id:''}},securityRequirement:{mode:'unsignedAllowed',allowedSuites:['ed25519-raw']},expiry:new Date(Date.now()+7200000).toISOString()}};
  assert.equal(draft.validateArtifact(state.request).valid,true);state.digest=draft.payloadDigest(state.request.payload);
  const json=JSON.stringify(state.request),buf=await QRCode.toBuffer([{data:json,mode:'byte'}],{scale:5,margin:4}),png=PNG.sync.read(buf),scan=jsQR(new Uint8ClampedArray(png.data),png.width,png.height);assert.ok(scan);assert.equal(scan.data,json);assert.equal(draft.payloadDigest(JSON.parse(scan.data).payload),state.digest);writeFileSync('artifacts/localnet-draft-request-qr.png',buf);
  const v01={version:'0.1',type:'transfer',recipient:receiver,instrument:instrument.admin+'/'+instrument.id,amount:'1.5',reference:'PAYVOL-E2E-LOCALNET'};
  const cli=spawnSync(process.execPath,['node_modules/@payvol/cli/dist/index.js','encode','--json',JSON.stringify(v01)],{encoding:'utf8'});assert.equal(cli.status,0,cli.stderr);state.uri01=cli.stdout.trim();assert.equal(qr.parseNdefUriRecord(qr.ndefUriRecord(v01)),state.uri01);assert.deepEqual(core.decode(state.uri01),v01);log('Fresh request QR scanned; draft digest and v0.1 CLI/NDEF verified');
 }
 if(!state.transfer){state.receiverBefore=await sdk.token.utxos.list({partyId:receiver});assert.equal(state.receiverBefore.length,0,'fresh recipient must have zero holdings');
  state.transfer=await submit(await sdk.token.transfer.create({sender,recipient:receiver,instrumentId:'Amulet',registryUrl,amount:state.request.payload.requestedReceive.amount,meta:{values:{'payvol.xyz/request-digest':state.digest,'payvol.xyz/profile':'0.2-draft'}}}),sender,keys.payer);log('Payment offer committed with Payvol digest metadata');}
 // Read ledger update independently of submitted command; retain raw response.
 if(!state.observation){
  const raw=await readUpdate(state.transfer.updateId,receiver);writeFileSync('artifacts/localnet-transfer-update.json',JSON.stringify(raw,null,2));
  const observed=draft.recordFromUpdate(raw,{observationId:'localnet-offer-'+state.transfer.updateId,observedAt:new Date().toISOString(),metadataKeys:{digest:'payvol.xyz/request-digest',profile:'payvol.xyz/profile'},trust:LOCALNET_TRUST});state.adapterResult=observed;save();assert.equal(observed.ok,true,observed.ok?'':PACKAGE_ID_MISMATCH_HINT+' '+JSON.stringify(observed));assert.equal(observed.record.digest,state.digest);assert.equal(observed.record.sourceHash,draft.hashSource(raw));
  // A created TransferInstruction is an OFFER, and the adapter says so (A01).
  assert.equal(observed.record.lifecycle,'offered');
  assert.throws(()=>draft.toSettlementObservation(observed.record),/offered/,'an offer must not convert to a settlement observation');
  state.observation=observed.record;log('Independent ledger update read; Payvol OFFER observation persisted');
 }
 if(!state.accept){const pending=await sdk.token.transfer.pending(receiver);const offer=pending.find(x=>x.interfaceViewValue.transfer?.sender===sender)||pending[0];assert.ok(offer,'pending transfer missing');state.offerContractId=offer.contractId;state.accept=await submit(await sdk.token.transfer.accept({transferInstructionCid:offer.contractId,registryUrl}),receiver,keys.payee);log('Recipient signed and accepted transfer');}
 state.receiverAfter=await sdk.token.utxos.list({partyId:receiver});assert.ok(state.receiverAfter.some(x=>x.interfaceViewValue.amount==='1.5000000000'||x.interfaceViewValue.amount==='1.5'),'recipient 1.5 CC holding missing');
 const pending=await sdk.token.transfer.pending(receiver);assert.ok(!pending.some(x=>x.contractId===state.offerContractId),'offer still pending');
 // The acceptance update is what turns the offer into a settlement (A01). Read
 // it back by id rather than trusting the submission result, then resolve.
 const acceptRaw=await readUpdate(state.accept.updateId,receiver);writeFileSync('artifacts/localnet-accept-update.json',JSON.stringify(acceptRaw,null,2));
 const settled=draft.resolveOffer(state.observation,acceptRaw,{observationId:'localnet-settled-'+state.accept.updateId,observedAt:new Date().toISOString(),metadataKeys:{digest:'payvol.xyz/request-digest',profile:'payvol.xyz/profile'},trust:LOCALNET_TRUST});
 state.settlementResult=settled;save();assert.equal(settled.ok,true,JSON.stringify(settled));assert.equal(settled.record.lifecycle,'settled','the accepted transfer must resolve to settled');
 assert.equal(settled.record.settlement.choice,'TransferInstruction_Accept');
 assert.ok(settled.record.settlement.creditedHoldingIds.includes(state.receiverAfter[0].contractId),'the credited holding must be the one the recipient now holds');
 assert.notEqual(settled.record.effectiveAt,state.observation.offeredAt,'settlement time is the acceptance, not the offer');
 state.settlement=settled.record;
 state.reconciliation=draft.reconcile(state.request.payload,state.digest,[draft.toSettlementObservation(state.settlement)],{allowPartial:false});assert.equal(state.reconciliation.closureReadiness,'eligible-for-closure');
 state.passed=true;delete state.error;state.finishedAt=new Date().toISOString();log('PASS: accepted real LocalNet payment, recipient holding and reconciliation verified');
}catch(e){state.passed=false;state.error={name:e.name,message:e.message};save();console.error(e.stack);process.exitCode=1;}
