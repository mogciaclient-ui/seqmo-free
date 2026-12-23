export const issueAnchorId=id=>`issue-${String(id ?? '')}`;
export const issueAnchorFragment=id=>`#${encodeURIComponent(issueAnchorId(id))}`;

export function revealReportFinding(document,hash){
 let id;try{id=decodeURIComponent(hash.replace(/^#/,''));}catch{return false;}
 if(!id.startsWith('issue-'))return false;
 const target=document.getElementById(id);
 if(!target?.closest('.customer-report'))return false;
 for(let parent=target.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
 target.scrollIntoView({block:'start',behavior:'auto'});
 target.focus({preventScroll:true});
 return true;
}

// Shared by the client component and the browser regression test.
export function installFindingNavigation(window,document){
 let frame;
 const reveal=()=>{
  if(frame!==undefined)window.cancelAnimationFrame(frame);
  frame=window.requestAnimationFrame(()=>{frame=undefined;revealReportFinding(document,window.location.hash);});
 };
 reveal();window.addEventListener('hashchange',reveal);
 return ()=>{if(frame!==undefined)window.cancelAnimationFrame(frame);window.removeEventListener('hashchange',reveal);};
}
