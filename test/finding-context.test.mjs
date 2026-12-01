import test from 'node:test';
import assert from 'node:assert/strict';
import {findingResearchContexts,validateFindingNotes,findingContext} from '../lib/finding-context.mjs';
const issues=[{id:'php-version',fix:'Hide header'},{id:'support-ended-php',fix:'Upgrade'},{id:'headers',fix:'Configure'}];
const evidence=[{id:'technology-1',kind:'technology',key:'php',name:'PHP',version:'7.4.33'},{id:'provider-lolipop',kind:'provider'}];
const sources=[{id:'patch',kind:'provider_announcement',title:'PHPの独自パッチ適用',evidenceIds:['provider-lolipop'],url:'https://lolipop.jp/info/news/1/'},{id:'mail',kind:'provider_announcement',title:'メール障害復旧',evidenceIds:['provider-lolipop'],url:'https://lolipop.jp/info/obsta/2/'}];
const note={issueId:'support-ended-php',text:'版番号だけでは未修正とは判断できません。',action:'サービスとパッチ適用を確認してください。',evidenceIds:['support-ended-php','provider-lolipop'],sourceIds:['patch']};
test('PHP patch news belongs to the support finding once, while unrelated mail news is excluded',()=>{
 const contexts=findingResearchContexts(issues,evidence,sources);
 assert.deepEqual(contexts.map(row=>row.sourceIds),[[],['patch'],[]]);
 assert.deepEqual(validateFindingNotes({findings:[note]},issues,evidence,sources),[note]);
 for(const findings of [[],[note,note],[{...note,sourceIds:['mail']}],[{...note,issueId:'headers'}],[{...note,evidenceIds:['support-ended-php']}]] )assert.equal(validateFindingNotes({findings},issues,evidence,sources),null);
});
test('context changes the displayed action without rewriting saved findings or scores',()=>{
 const result={score:66,issues,analysis:{status:'ready',findingNotes:[note],evidence,sources}};
 const before=structuredClone(result),context=findingContext(result,issues[1]);
 assert.equal(context.action,note.action);assert.equal(context.sources.length,1);
 assert.equal(findingContext(result,issues[0]).action,'Hide header');
 assert.deepEqual(result,before);
});
