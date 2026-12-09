import { randomBytes,randomUUID,createHash,timingSafeEqual } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { firestore } from './firebase.mjs';
import { normalize,publicAddress } from './target.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const ref=(db,id)=>db.collection('seqmo_inspectionPermissions').doc(id);
const ttl=30*60000;
export function permissionInput(value){
 if(!value||! /^[a-f0-9-]{36}$/i.test(value.id || '')||! /^[a-f0-9]{64}$/i.test(value.secret || ''))throw Error('対象サイトの管理権限を確認してください。');
 return {id:value.id,secret:value.secret};
}
export async function createInspectionPermission(input,{database=firestore(),now=Date.now()}={}){
 const url=normalize(input);const id=randomUUID(),secret=randomBytes(32).toString('hex'),token=`seqmo-verification=${randomBytes(24).toString('hex')}`;
 await ref(database,id).set({id,url:url.href,host:url.hostname,secretHash:hash(secret),token,createdAt:now,expires:now+ttl,deleteAt:new Date(now+ttl)});
 return {id,secret,recordName:`_seqmo-verification.${url.hostname}`,recordValue:token,expires:now+ttl};
}
export async function verifyInspectionPermission(input,target,{database=firestore(),resolver=new Resolver({timeout:1500,tries:1}),resolve=publicAddress,now=Date.now()}={}){
 const {id,secret}=permissionInput(input),url=normalize(target),row=(await ref(database,id).get()).data();
 if(!row||row.expires<=now||row.url!==url.href||row.host!==url.hostname||!timingSafeEqual(Buffer.from(row.secretHash),Buffer.from(hash(secret))))throw Error('権限確認の有効期限または対象URLを確認してください。');
 let records;
 try{records=await resolver.resolveTxt(`_seqmo-verification.${row.host}`);}catch{throw Error('権限確認用のDNS設定を取得できませんでした。設定後、時間をおいて再度確認してください。');}
 if(!records.some(parts=>parts.join('')===row.token))throw Error('権限確認用のDNS設定が見つかりません。指定したTXTレコードを設定してください。');
 const address=await resolve(row.host);
 // The worker receives a server-created grant, never the browser's assertion.
 const grant={method:'dns',issuedAt:now,id,host:row.host,url:row.url,address:address.address,family:address.family,dnsToken:row.token,verifiedAt:now,expires:Math.min(row.expires,now+10*60000)};
 await ref(database,id).update({verifiedAt:now});
 return grant;
}

// This records the operator's declaration; it is not technical proof of ownership.
export async function createDeclaredInspectionPermission(target,input,actor,{resolve=publicAddress,now=Date.now()}={}){
 if(input?.authorized!==true||input?.consented!==true||typeof actor?.uid!=='string'||!actor.uid)throw Error('対象サイトの管理者から追加検査の許可を得ていることを確認してください。');
 const url=normalize(target),address=await resolve(url.hostname);
 return {method:'declaration',id:randomUUID(),host:url.hostname,url:url.href,address:address.address,family:address.family,declaredBy:actor.uid,issuedAt:now,expires:now+10*60000};
}
