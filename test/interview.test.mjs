import test from 'node:test';
import assert from 'node:assert/strict';
import {interviewContext} from '../lib/interview.mjs';
test('historical answers decode without mutation or forwarding unknown fields',()=>{
 const original={purpose:'internal',builder:'vendor',maintenance:'none',data:'yes',concerns:['spoofing'],additional:'private'};
 const copy=structuredClone(original),rows=interviewContext(original);
 assert.equal(rows.length,5);assert.ok(rows.some(row=>row.value==='制作会社'));
 assert.doesNotMatch(JSON.stringify(rows),/private/);assert.deepEqual(original,copy);
 assert.deepEqual(interviewContext({builder:'unknown-value'}),[]);assert.deepEqual(interviewContext(null),[]);
});
