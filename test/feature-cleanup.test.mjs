import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {enqueue,activeSettings} from '../lib/db.mjs';
import {assessmentSections} from '../lib/assessment.mjs';
import {reportHtml} from '../lib/pdf.mjs';
import {memoryFirestore} from '../test-support/memory-firestore.mjs';

test('obsolete settings are ignored without changing scoring or source data',()=>{
 const input={cacheMinutes:1440,questionLimit:99,sourceLimit:3,domainLimit:2,serverServices:['AWS'],high:25};
 const snapshot=structuredClone(input),config=activeSettings(input);
 assert.equal(config.cacheMinutes,undefined);assert.equal(config.questionLimit,undefined);
 assert.equal(config.high,25);assert.deepEqual(config.serverServices,['AWS']);assert.deepEqual(input,snapshot);
});
test('repeat staff diagnoses create new jobs without reading or replacing cached old reports',async()=>{
 const oldId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',old={id:oldId,state:'completed',interview:{builder:'vendor'},result:{score:80},expires:Date.now()+86400000};
 const pointer={id:oldId,started:Date.now(),expires:old.expires};
 const db=memoryFirestore({[`seqmo_scans/${oldId}`]:old,'seqmo_settings/phase1':{sourceLimit:3,domainLimit:2,cacheMinutes:999,questionLimit:50},[`seqmo_cache/${createHash('sha256').update('https://example.com').digest('hex')}`]:pointer});
 const a=await enqueue('https://example.com','example.com','test',{},db);
 const b=await enqueue('https://example.com','example.com','test',{},db);
 assert.ok(a.id);assert.ok(b.id);assert.notEqual(a.id,b.id);assert.notEqual(a.id,oldId);
 assert.equal((await enqueue('https://example.com','example.com','test',{},db)).status,429);
 assert.deepEqual(db.rows.get(`seqmo_scans/${oldId}`),old);assert.deepEqual(db.rows.get(`seqmo_cache/${createHash('sha256').update('https://example.com').digest('hex')}`),pointer);
 assert.equal([...db.rows.keys()].filter(key=>key.startsWith('seqmo_cache/')).length,1);
 assert.equal(db.rows.get(`seqmo_scans/${a.id}`).config.cacheMinutes,undefined);
});
test('login-free diagnoses retain the shared source rate limit',async()=>{
 const db=memoryFirestore({'seqmo_settings/phase1':{sourceLimit:1,domainLimit:3}});
 const first=await enqueue('https://example.com','example.com','shared',{},db);
 assert.ok(first.id);
 assert.equal((await enqueue('https://example.org','example.org','shared',{},db)).status,429);
});
test('historical answers stay in saved management data, outside the customer report and saved AI analysis stays unchanged',async()=>{
 const scan=JSON.parse(await readFile(new URL('../test-support/report-sample.json',import.meta.url),'utf8'));
 scan.interview={purpose:'internal',builder:'vendor',maintenance:'none',data:'yes',concerns:['slow']};
 const before=structuredClone(scan),section=assessmentSections(scan).find(row=>row.title==='過去のヒアリング回答');
 assert.equal(section.lines.length,5);assert.ok(section.lines.some(line=>line.includes('制作会社')));
 assert.doesNotMatch(reportHtml(scan),/過去のヒアリング回答/);assert.deepEqual(scan,before);
 delete scan.assessment;const legacy=assessmentSections(scan);assert.equal(legacy.length,1);assert.doesNotMatch(reportHtml(scan),/過去のヒアリング回答/);
});
