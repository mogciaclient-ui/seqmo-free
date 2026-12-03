import { connect } from 'node:net';
import { publicAddress } from './target.mjs';

export function jprsExpiry(text,name,now=Date.now()) {
 const domain=text.match(/^\s*(?:[a-z]\.\s*)?\[Domain Name\]\s*(\S+)\s*$/mi)?.[1];
 if(domain?.toLowerCase()!==name.toLowerCase())return null;
 const explicit=text.match(/^\s*\[Expires on\]\s*(\d{4}\/\d{2}\/\d{2})\s*$/mi)?.[1];
 const status=text.match(/^\s*\[(?:Status|State)\]\s*[^\r\n]*\((\d{4}\/\d{2}\/\d{2})\)\s*$/mi)?.[1];
 const dates=[...new Set([explicit,status].filter(Boolean).map(v=>v.replaceAll('/','-')))];
 if(dates.length!==1)return null;
 const date=dates[0],utc=Date.parse(date+'T00:00:00Z');
 if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==date)return null;
 return {kind:'domain',date,daysLeft:Math.ceil((Date.parse(date+'T23:59:59+09:00')-now)/86400000),confidence:'confirmed',source:'JPRS WHOIS',sourceUrl:'https://jprs.jp/about/dom-search/jprs-whois/whois-guide-view.html'};
}
async function query(name,deadline) {
 const address=await publicAddress('whois.jprs.jp'),remaining=Math.min(2500,deadline-Date.now());
 if(remaining<=0)throw Error('WHOIS timeout');
 return new Promise((resolve,reject)=>{
  const socket=connect({host:address.address,family:address.family,port:43});
  const chunks=[];let bytes=0;
  const timer=setTimeout(()=>socket.destroy(Error('WHOIS timeout')),remaining);
  socket.on('connect',()=>socket.write(name+'/e\r\n'));
  socket.on('data',chunk=>{bytes+=chunk.length;if(bytes>65536){socket.destroy(Error('WHOIS response limit'));return;}chunks.push(chunk);});
  socket.on('end',()=>{clearTimeout(timer);resolve(Buffer.concat(chunks).toString('utf8'));});
  socket.on('error',error=>{clearTimeout(timer);reject(error);});
  socket.on('close',()=>clearTimeout(timer));
 });
}
export async function lookupJprsExpiry(name,deadline,request=query) {
 if(!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+jp$/i.test(name))return {kind:'domain'};
 try{return jprsExpiry(await request(name,deadline),name)||{kind:'domain',lookupStatus:'not_published'};}catch{return {kind:'domain',lookupStatus:'unavailable'};}
}
