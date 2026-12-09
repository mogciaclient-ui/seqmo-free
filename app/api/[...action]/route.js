import { pdfDisposition } from '../../../lib/pdf-filename.mjs';
import { createInspectionPermission, verifyInspectionPermission, createDeclaredInspectionPermission } from '../../../lib/inspection-permission.mjs';
import { inspectionPaths, inspectionPorts } from '../../../lib/additional-inspection.mjs';
import { manageEntity } from '../../../lib/admin-management.mjs';
import { retryMetadata } from '../../../lib/scan-retry.mjs';
import { operatorIdentity } from '../../../lib/operator.mjs';
import { companyDetails, getCompany, getSystem, saveEntity, auditEvent, addStaffNote } from '../../../lib/companies.mjs';
import { assessmentContext, defaultServices, parseServices, idPattern } from '../../../lib/assessment.mjs';
import { startScanJob } from '../../../lib/cloud-jobs.mjs';
import { fetchTraffic } from '../../../lib/traffic.mjs';
import { NextResponse } from 'next/server';
import { createHmac } from 'node:crypto';
import { cancelScan, defaults, enqueue, failQueuedScan, getScan, reserveCounter, savePrivateTraffic, saveSettings, settings } from '../../../lib/db.mjs';
import { firebaseConfigured } from '../../../lib/firebase.mjs';
import { normalize } from '../../../lib/target.mjs';
import { generatePdf } from '../../../lib/pdf.mjs';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const respond = (data, status = 200) => NextResponse.json(data, { status, headers });
const valueOf = (object, name) => typeof object?.[name] === 'string' ? object[name].trim() : '';
const sourceOf = (request) => {
  const secret = process.env.SEQMO_SOURCE_SECRET;
  if (process.env.SEQMO_TRUST_PROXY !== '1' || (secret?.length ?? 0) < 32) return 'shared';
  const source = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
  return createHmac('sha256', secret).update(source).digest('hex');
};

function unavailable(error) {
  console.error('seQmo Firebase API error', typeof error?.code === 'number' ? error.code : '');
  return respond({ error: '現在はデータに接続できません。しばらくしてからお試しください。' }, 503);
}

export async function GET(request, context) {
  try { return await get(request, context); } catch (error) { return unavailable(error); }
}

export async function POST(request, context) {
  try { return await post(request, context); } catch (error) { return unavailable(error); }
}

async function get(request, { params }) {
  const [action, id, operation] = (await params).action;
  const actor = operatorIdentity(sourceOf(request));
  if (action === 'companies' && idPattern.test(id || '') && operation === 'pdf') {
    const details = await companyDetails(id);
    if (!details) return respond({error:'企業が見つかりません。'},404);
    const latest = new Map();
    for (const row of details.scans) if (row.state === 'completed' && !latest.has(row.systemId)) latest.set(row.systemId,row);
    const rows = [...latest.values()];
    if (!rows.length) return respond({error:'完了済みの診断がありません。'},409);
    if (!(await reserveCounter(`company-pdf:${id}:${Math.floor(Date.now()/3600000)}`,5,Date.now()+3600000))) return respond({error:'PDFの出力上限に達しました。時間をおいてお試しください。'},429);
    const pdf = await generatePdf(rows[0], {companyScans:rows});
    await auditEvent(id,id,actor,'企業PDF出力',{scanIds:rows.map(row=>row.id)});
    return new Response(new Uint8Array(pdf),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':pdfDisposition(rows[0])}});
  }
  if (action !== 'scans' || !id) return respond({ error: 'ページが見つかりません。' }, 404);
  const scan = await getScan(id);
  if (!scan) return respond({ error: '診断が見つからないか、閲覧期限が切れています。' }, 404);
  if (operation === 'pdf') {
    if (scan.state !== 'completed') return respond({ error: '診断結果の準備中です。' }, 409);
    try {
      if (!(await reserveCounter(`pdf:${scan.id}:${Math.floor(Date.now()/3600000)}`,10,scan.expires))) return respond({error:'PDFの出力上限に達しました。時間をおいてお試しください。'},429);
      const pdf = await generatePdf(scan);
      await auditEvent(scan.companyId || '', scan.id, actor, 'PDF出力');
      return new Response(new Uint8Array(pdf), {
        headers: { ...headers, 'Content-Type': 'application/pdf', 'Content-Disposition': pdfDisposition(scan) },
      });
    } catch {
      return respond({ error: 'PDFを作成できませんでした。時間をおいてお試しください。' }, 503);
    }
  }
  if (operation) return respond({ error: 'ページが見つかりません。' }, 404);
  return respond({
    state: scan.state, step: scan.step, phase:scan.phase, good: scan.result?.goodCount ?? scan.result?.good?.length ?? 0,
    issues: scan.result?.issuesCount ?? scan.result?.issues?.length ?? 0, error: scan.error, failure:scan.failure,
  });
}

async function post(request, { params }) {
  const [action, id, operation] = (await params).action;
  const origin = request.headers.get('origin');
  const expected = process.env.SEQMO_ORIGIN || request.nextUrl.origin;
  if ((origin && origin !== expected) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return respond({ error: '送信元を確認できません。' }, 403);
  }
  if (Number(request.headers.get('content-length') || 0) > 64000) return respond({ error: '入力が長すぎます。' }, 413);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 64000) return respond({ error: '入力が長すぎます。' }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return respond({error:'入力内容を確認してください。'},400);
  } catch {
    return respond({ error: '入力内容を確認してください。' }, 400);
  }
  if (action === 'session') return respond({ error: 'ページが見つかりません。' }, 404);
  if (!firebaseConfigured()) return respond({ error: 'Firebase の接続設定が必要です。' }, 503);
  const actor = operatorIdentity(sourceOf(request));

  if (action === 'inspection-permissions') {
    if (!(await reserveCounter(`inspection-permission:${sourceOf(request)}:${Math.floor(Date.now()/3600000)}`,20,Date.now()+3600000)))return respond({error:'権限確認の受付上限に達しました。時間をおいてお試しください。'},429);
    try {
      if(!id && !operation)return respond(await createInspectionPermission(body.url));
      if(id && operation==='verify') {await verifyInspectionPermission({id,secret:body.secret},body.url);return respond({ok:true});}
      return respond({error:'ページが見つかりません。'},404);
    }catch(error){return respond({error:error.message},422);}
  }
  if (['companies','systems'].includes(action)) {
    if(operation==='manage') {
      try {await manageEntity(action,id,body,actor);return respond({ok:true});}
      catch(error){return respond({error:error.message},422);}
    }
    if (operation) return respond({ error: '対象が見つかりません。' }, 404);
    try {
      const config = await settings();
      const entity = await saveEntity(action, id, body, actor, config.serverServices || defaultServices);
      return respond({ ok:true, id:entity.id });
    } catch (error) { return respond({ error: error.message }, 422); }
  }
  if (action === 'scans' && id && operation === 'note') {
    const scan = await getScan(id);
    if (!scan) return respond({error:'診断が見つかりません。'},404);
    try { await addStaffNote(scan, body.note, actor); return respond({ok:true}); }
    catch (error) { return respond({error:error.message},422); }
  }
  if (action === 'scans' && id && operation === 'retry') {
    const original=await getScan(id);
    if (!original) return respond({error:'診断が見つからないか、閲覧期限が切れています。'},404);
    let metadata;
    try {
      metadata=retryMetadata(original,body,actor);
      if(metadata.assessment.inspection?.authorizationMethod==='declaration'){
        metadata.assessment.inspection.grant=await createDeclaredInspectionPermission(original.url,{authorized:body.authorized,consented:metadata.assessment.inspection.consented===true},actor);
        metadata.assessment.inspection.consentedAt=Date.now();
      }
    } catch(error) {return respond({error:error.message},422);}
    const result=await enqueue(original.url,original.host,sourceOf(request),metadata);
    if (result.cancelToken) {
      await auditEvent(original.companyId,result.id,actor,'再診断受付',{retryOf:id,scope:metadata.assessment.scope});
      if (process.env.SEQMO_CLOUD_RUN_JOB && !(await startScanJob())) await failQueuedScan(result.id,'診断を開始できませんでした。時間をおいて再診断してください。');
    }
    return respond(result.error ? {error:result.error} : {id:result.id,cancelToken:result.cancelToken},result.status || 202);
  }
  if (action === 'scans' && !id) {
    let company, system, url, inspection;
    try {
      if (!idPattern.test(body.systemId || '')) throw Error('企業からシステムを登録して診断してください。');
      system = await getSystem(body.systemId);
      if (!system) throw Error('システムが見つかりません。');
      company = await getCompany(system.companyId);
      if (!company) throw Error('企業が見つかりません。');
      if (!['external','hearing'].includes(body.mode)) throw Error('診断方法を選択してください。');
      if (body.mode === 'external') {
        if (body.authorized !== true) throw Error('対象と範囲の診断許可を確認してください。');
        url = normalize(system.url);
        if(body.inspection){
          if(body.inspection.consented!==true)throw Error('設定ファイル・管理画面の公開チェックへの同意を確認してください。');
          const method=body.inspection.authorizationMethod || 'dns';
          if(!['dns','declaration'].includes(method))throw Error('設定ファイル・管理画面の公開チェックの許可確認方法を確認してください。');
          const grant=method==='declaration'
            ? await createDeclaredInspectionPermission(url.href,{authorized:body.authorized,consented:body.inspection.consented},actor)
            : await verifyInspectionPermission(body.inspection.permission,url.href);
          inspection={authorizationMethod:method,authorized:true,consented:true,consentedAt:Date.now(),dedicated:body.inspection.dedicated===true,grant,...(grant.dnsToken?{dnsToken:grant.dnsToken}:{})};
        }
      }
    } catch (error) { return respond({error:error.message},422); }
    const assessment = assessmentContext(company,system,body,actor);
    if(inspection){assessment.inspection=inspection;assessment.scope.authorizationMethod=inspection.authorizationMethod;assessment.scope.methods.push('HEAD');assessment.scope.paths=inspectionPaths;if(inspection.dedicated){assessment.scope.methods.push('TCP_CONNECT');assessment.scope.ports.push(...inspectionPorts);}}
    const result = await enqueue(url?.href || '', url?.hostname.replace(/^www\./, '') || `hearing-${system.id}`, sourceOf(request), {companyId:company.id,systemId:system.id,assessment});
    if (result.cancelToken) await auditEvent(company.id,result.id,actor,'診断受付',{systemId:system.id,mode:body.mode,scope:assessment.scope});
    if (result.cancelToken && process.env.SEQMO_CLOUD_RUN_JOB && !(await startScanJob())) {
      await failQueuedScan(result.id, '診断を開始できませんでした。時間をおいて、もう一度診断してください。');
    }
    return respond(result.error ? { error: result.error } : { id: result.id, cancelToken: result.cancelToken }, result.status || 202);
  }
  if (action === 'admin') {
    if (id === 'settings') {
      const config = await settings();
      for (const [key, fallback] of Object.entries(defaults)) {
        const item = body?.[key];
        if (item === undefined) continue;
        if (typeof fallback === 'boolean' && typeof item === 'boolean') config[key] = item;
        if (typeof fallback === 'number' && item !== '' && item !== null && Number.isInteger(Number(item))) {
          const min = ['critical', 'high', 'medium', 'low', 'info', 'archivedRetentionDays'].includes(key) ? 0 : 1;
          config[key] = Math.max(min, Math.min(key === 'archivedRetentionDays' ? 3650 : key === 'retentionDays' ? 365 : key.endsWith('Level') ? 5 : 100, Number(item)));
        }
      }
      if (config.cautionLevel > config.dangerLevel) return respond({ error: '注意のしきい値は危険以下にしてください。' }, 422);
      if (body.serverServices !== undefined) {
        try { config.serverServices = parseServices(body.serverServices); }
        catch (error) { return respond({error:error.message},422); }
      }
      await saveSettings(config);
      await auditEvent('', 'settings', actor, '設定変更');
      return respond({ ok: true });
    }

  }

  if (action === 'scans' && id && operation === 'traffic') {
    const scan = await getScan(id);
    if (scan?.state !== 'completed') return respond({ error: '診断結果が見つかりません。' }, 404);
    const source = valueOf(body, 'source');
    if (!['ga4', 'cloudflare'].includes(source)) return respond({ error: '連携先を選んでください。' }, 422);
    if (!(await reserveCounter(`traffic:${id}:${source}`, 5, scan.expires))) return respond({ error: '取得上限に達しました。' }, 429);
    try {
      const traffic = await fetchTraffic(new URL(scan.url).hostname, source);
      if (!traffic) return respond({ error: 'このホストには連携先が設定されていません。' }, 422);
      await savePrivateTraffic(id, source, traffic);
      return respond({ ok: true });
    } catch {
      return respond({ error: 'アクセス集計を取得できませんでした。連携先の権限と取得可能期間を確認してください。' }, 503);
    }
  }

  if (action === 'scans' && id && operation === 'cancel') {
    if (!(await cancelScan(id, body?.token))) return respond({ error: 'この診断を中止できませんでした。' }, 409);
    return respond({ ok: true });
  }

  return respond({ error: 'ページが見つかりません。' }, 404);
}
