import { FieldValue } from 'firebase-admin/firestore';
export function memoryFirestore(initial = {}) {
  const rows=new Map(Object.entries(initial).map(([key,value])=>[key,structuredClone(value)]));
  let queue=Promise.resolve();
  const snapshot=ref=>({id:ref.id,ref,exists:rows.has(ref.path),data:()=>structuredClone(rows.get(ref.path))});
  const ref=(name,id)=>({path:`${name}/${id}`,id});
  const query=(name,filters=[],sort=null,max=Infinity)=>({
    doc:id=>ref(name,id),where:(field,op,value)=>query(name,[...filters,{field,op,value}],sort,max),orderBy:field=>query(name,filters,field,max),limit:n=>query(name,filters,sort,n),
    async get(){const docs=[...rows.keys()].filter(path=>path.startsWith(name+'/')).map(path=>snapshot(ref(name,path.slice(name.length+1)))).filter(doc=>filters.every(({field,op,value})=>op === '==' ? doc.data()[field] === value : doc.data()[field] <= value));if(sort)docs.sort((a,b)=>a.data()[sort]-b.data()[sort]);return {docs:docs.slice(0,max),empty:docs.length===0};},
  });
  const apply=([type,target,data])=>{
    if(type === 'delete'){rows.delete(target.path);return;}
    if(type === 'create' && rows.has(target.path))throw Error('Already exists');
    const next=type === 'update' ? {...rows.get(target.path)} : {};
    for(const [key,value] of Object.entries(data)) {
      if(value?.isEqual?.(FieldValue.delete()))delete next[key];else next[key]=structuredClone(value);
    }
    rows.set(target.path,next);
  };
  return {rows,collection:name=>query(name),runTransaction(run){
    const operation=queue.then(async()=>{const writes=[];let writing=false;
      const tx={get:async target=>{if(writing)throw Error('Read after write');return target.path ? snapshot(target) : target.get();},getAll:async(...refs)=>{if(writing)throw Error('Read after write');return refs.map(snapshot);}};
      for(const type of ['set','create','update','delete'])tx[type]=(target,data)=>{writing=true;writes.push([type,target,data]);};
      const result=await run(tx);writes.forEach(apply);return result;
    });queue=operation.catch(()=>{});return operation;
  }};
}
