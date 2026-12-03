import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { DEFAULT_CIPHERS } from 'node:tls';
import { negotiateVersion } from '../lib/tls-settings.mjs';
function probe(event, version='TLSv1',code) {
 let options,destroyed=0;
 return {get options(){return options;},get destroyed(){return destroyed;},connectTls:(input,ready)=>{
  options=input;const socket=new EventEmitter();socket.getProtocol=()=>version;socket.destroy=()=>{destroyed++;};
  queueMicrotask(()=>{if(event==='secure')ready();else if(event==='error')socket.emit('error',{code});else if(event==='close')socket.emit('close');});return socket;
 }};
}
test('legacy-only cipher context permits a real probe while preserving certificate checks and global defaults',async()=>{
 const defaults=DEFAULT_CIPHERS;
 for(const version of ['TLSv1','TLSv1.1']){const transport=probe('secure',version);assert.equal(await negotiateVersion('example.com','8.8.8.8',version,50,transport),'accepted');assert.equal(transport.options.minVersion,version);assert.equal(transport.options.maxVersion,version);assert.equal(transport.options.ciphers,'DEFAULT@SECLEVEL=0');assert.equal(transport.options.rejectUnauthorized,true);assert.equal(transport.options.servername,'example.com');assert.ok(transport.options.checkServerIdentity('unused',{subject:{CN:'wrong.example'}}));assert.equal(transport.destroyed,1);}
 assert.equal(DEFAULT_CIPHERS,defaults);
});
test('only a remote protocol-version alert proves rejection; local, certificate and network errors stay unknown',async()=>{
 for(const [code,status] of [['ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION','rejected'],['ERR_SSL_NO_PROTOCOLS_AVAILABLE','unchecked'],['ERR_SSL_NO_CIPHERS_AVAILABLE','unchecked'],['ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE','unchecked'],['CERT_HAS_EXPIRED','unchecked'],['ECONNRESET','unchecked']]){const transport=probe('error','TLSv1',code);assert.equal(await negotiateVersion('example.com','8.8.8.8','TLSv1',50,transport),status);assert.equal(transport.destroyed,1);}
});
test('unexpected protocol, early close, timeout and synchronous connection failure never imply rejection',async()=>{
 for(const transport of [probe('secure','TLSv1.2'),probe('close'),probe('idle'),{connectTls:()=>{throw Error('unavailable');}}])assert.equal(await negotiateVersion('example.com','8.8.8.8','TLSv1',5,transport),'unchecked');
});
test('non-legacy requests cannot use the relaxed context and literal IPs do not set SNI',async()=>{
 let called=false;assert.equal(await negotiateVersion('example.com','8.8.8.8','TLSv1.2',50,{connectTls:()=>{called=true;}}),'unchecked');assert.equal(called,false);
 const transport=probe('error','TLSv1','ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION');await negotiateVersion('[2001:4860:4860::8888]','2001:4860:4860::8888','TLSv1',50,transport);assert.equal(transport.options.servername,undefined);
});
