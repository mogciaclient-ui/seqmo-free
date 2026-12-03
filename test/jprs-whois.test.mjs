import test from 'node:test';import assert from 'node:assert/strict';
import {jprsExpiry,lookupJprsExpiry} from '../lib/jprs-whois.mjs';
test('attribute JP expiry is read from the Status field, never registration or update dates',()=>{
 const result=jprsExpiry('a. [Domain Name] EXAMPLE.CO.JP\n[Registered Date] 2000/01/01\n[State] Connected (2027/11/30)\n[Last Update] 2026/12/01','example.co.jp');assert.equal(result.date,'2027-11-30');assert.equal(result.source,'JPRS WHOIS');assert.equal(jprsExpiry('[Domain Name] EXAMPLE.CO.JP\n[Registered Date] 2000/01/01','example.co.jp'),null);
});
test('generic JP explicit expiry is validated against identity and real dates',()=>{
 assert.equal(jprsExpiry('[Domain Name] EXAMPLE.JP\n[Expires on] 2027/11/30','example.jp').date,'2027-11-30');
 for(const text of ['[Domain Name] OTHER.JP\n[Expires on] 2027/11/30','[Domain Name] EXAMPLE.JP\n[Expires on] 2027/02/30','[Domain Name] EXAMPLE.JP\n[Expires on] 2027/11/30\n[Status] Active (2028/11/30)'])assert.equal(jprsExpiry(text,'example.jp'),null);
});
test('WHOIS timeout and invalid targets remain explicitly unknown',async()=>{
 let calls=0;const request=async()=>{calls++;throw Error('timeout');};assert.deepEqual(await lookupJprsExpiry('example.com',Date.now()+1000,request),{kind:'domain'});assert.equal(calls,0);assert.deepEqual(await lookupJprsExpiry('example.co.jp',Date.now()+1000,request),{kind:'domain',lookupStatus:'unavailable'});assert.equal(calls,1);
});
