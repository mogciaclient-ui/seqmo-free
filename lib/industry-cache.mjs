import {createHash} from 'node:crypto';
import {firebaseConfigured,firestore} from './firebase.mjs';
const memory=new Map();
export const normalizeIndustry=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ja-JP');
export function industryCache(database=firebaseConfigured()?firestore():null){
 return {
  async get(key){if(!database)return memory.get(key);const ref=database.collection('seqmo_industryCategories').doc(createHash('sha256').update(`v2:${key}`).digest('hex'));return database.runTransaction(async tx=>(await tx.get(ref)).data()?.group);},
  async set(key,group){if(!database){if(memory.size>=1000)memory.delete(memory.keys().next().value);if(!memory.has(key))memory.set(key,group);return memory.get(key);}const ref=database.collection('seqmo_industryCategories').doc(createHash('sha256').update(`v2:${key}`).digest('hex'));return database.runTransaction(async tx=>{const previous=(await tx.get(ref)).data();if(previous)return previous.group;tx.set(ref,{group,version:2,createdAt:Date.now()});return group;});},
 };
}
