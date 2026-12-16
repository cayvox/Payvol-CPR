import {SDK} from '@canton-network/wallet-sdk';
import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
mkdirSync('secrets',{recursive:true,mode:0o700});
const sdk=SDK.createOffline();
for(const role of ['payer','payee']){
 const file='secrets/'+role+'.json';if(existsSync(file)){console.log(role+' key already exists; preserved');continue;}
 const key=sdk.keys.generate();writeFileSync(file,JSON.stringify(key),{mode:0o600});
 console.log(role+' new Ed25519 key generated; private key stored locally, omitted from output');
}
