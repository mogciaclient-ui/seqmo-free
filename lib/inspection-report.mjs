// Project saved inspection evidence without turning a finished task into an all-clear.
// TCP findings stay in technical details and are not file/admin exposure findings.
export function inspectionReport(result,{external=true}={}){
 if(!external)return {status:'unknown',detail:'未実施・確認できず',forced:false};
 const inspection=result.extendedChecks?.inspection;
 const findings=[...(result.issues || []),...(inspection?.issues || [])];
 const fileFindings=findings.filter(issue=>issue.category==='公開ファイル');
 const confirmed=fileFindings.some(issue=>['確定','confirmed'].includes(issue.confidence));
 if(confirmed)return {status:'bad',detail:'公開あり',forced:true};
 if(fileFindings.length)return {status:'unknown',detail:'公開候補あり（要確認）',forced:false};
 const paths=(inspection?.items || []).filter(item=>String(item.key || item.label || '').startsWith('/'));
 // A successful HEAD response can be a public login page. It is a candidate,
 // not evidence that the management functions are accessible without logging in.
 if(paths.some(item=>item.status==='要確認'))return {status:'unknown',detail:'公開候補あり（要確認）',forced:false};
 if(paths.length&&paths.every(item=>['未検出','アクセス制限'].includes(item.status))&&['completed','partial'].includes(inspection?.status))return {status:'good',detail:'確認した範囲で公開なし',forced:false};
 return {status:'unknown',detail:paths.length?'公開の有無は未確認':'未実施・確認できず',forced:false};
}
