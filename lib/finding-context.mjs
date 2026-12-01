import { readableFinding, readableAnalysisText } from './report-copy.mjs';
const sourcePriority=source=>({provider_announcement:4,support:3,release:2}[source.kind] || 1);
// Presentation and source matching only: never modifies saved findings or scores.
export function findingResearchContexts(issues = [], evidence = [], sources = []) {
  return issues.map(issue => {
    const technologies=evidence.filter(row=>row.kind==='technology' && (issue.id===`support-ended-${row.key}` || issue.id.startsWith(`${row.key}-`)));
    const owned=technologies.filter(tech=>{
      const primary=issues.find(row=>row.id===`support-ended-${tech.key}`) || issues.find(row=>row.id.startsWith(`${tech.key}-`));
      return primary?.id===issue.id;
    });
    const matched=sources.filter(source=>{
      if(source.kind!=='provider_announcement')return owned.some(tech=>source.technology===tech.name && source.version===tech.version);
      return owned.some(tech=>{
        const name=tech.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        return new RegExp(`\\b${name}\\b`,'i').test(source.title || '');
      });
    });
    const hasAnnouncement=matched.some(source=>source.kind==='provider_announcement');
    const related=matched.filter(source=>!hasAnnouncement || ['provider_announcement','support'].includes(source.kind)).sort((a,b)=>sourcePriority(b)-sourcePriority(a)).slice(0,4);
    const evidenceIds=[...new Set([issue.id,...technologies.map(row=>row.id),...related.flatMap(source=>source.evidenceIds || [])])];
    return {issueId:issue.id,evidenceIds,sourceIds:related.map(source=>source.id),requiredSourceIds:related.filter(source=>source.kind==='provider_announcement').map(source=>source.id)};
  });
}

export function validateFindingNotes(output, issues, evidence, sources) {
  if(!Array.isArray(output?.findings) || output.findings.length>issues.length)return null;
  const contexts=new Map(findingResearchContexts(issues,evidence,sources).map(row=>[row.issueId,row]));
  const sourceMap=new Map(sources.map(row=>[row.id,row])),seen=new Set(),notes=[];
  for(const row of output.findings) {
    const context=contexts.get(row?.issueId);
    if(!context || seen.has(row.issueId) || typeof row.text!=='string' || !row.text.trim() || row.text.length>450 || typeof row.action!=='string' || !row.action.trim() || row.action.length>300 || /https?:\/\/|\bCVE-\d|\bGHSA-/i.test(row.text+' '+row.action))return null;
    if(!Array.isArray(row.evidenceIds) || !Array.isArray(row.sourceIds) || !row.evidenceIds.includes(row.issueId) || row.evidenceIds.some(id=>!context.evidenceIds.includes(id)) || row.sourceIds.some(id=>!context.sourceIds.includes(id)))return null;
    if(row.sourceIds.some(id=>!sourceMap.get(id)?.evidenceIds.some(evidenceId=>row.evidenceIds.includes(evidenceId))))return null;
    const mentionedProviders=sources.filter(source=>source.kind==='provider_announcement' && source.providerName && (row.text+' '+row.action).includes(source.providerName.replace(/[！!]/g,'')));
    if(mentionedProviders.some(source=>!row.sourceIds.some(id=>sourceMap.get(id)?.providerKey===source.providerKey)))return null;
    notes.push({issueId:row.issueId,text:row.text.trim(),action:row.action.trim(),evidenceIds:[...new Set(row.evidenceIds)],sourceIds:[...new Set(row.sourceIds)]});
    seen.add(row.issueId);
  }
  // A relevant announcement must be interpreted in its finding, not silently ignored.
  if([...contexts.values()].some(context=>context.sourceIds.some(id=>sourceMap.get(id)?.kind==='provider_announcement') && !notes.some(note=>note.issueId===context.issueId && note.sourceIds.some(id=>sourceMap.get(id)?.kind==='provider_announcement'))))return null;
  return notes;
}

export function findingContext(result, issue) {
  const analysis=result.analysis;
  const note=analysis?.status==='ready' ? analysis.findingNotes?.find(row=>row.issueId===issue.id) : null;
  if(!note)return {action:readableFinding(issue).action,note:null,sources:[]};
  const allowed=findingResearchContexts(result.issues || [issue],analysis.evidence || [],analysis.sources || []).find(row=>row.issueId===issue.id);
  const sources=(analysis.sources || []).filter(source=>note.sourceIds.includes(source.id) && allowed.sourceIds.includes(source.id) && /^https:\/\//.test(source.url || ''));
  return {action:readableAnalysisText(note.action || readableFinding(issue).action),note:readableAnalysisText(note.text),sources};
}
