import { inspectDomainAssets } from './domain-checks.mjs';
import { inspectWordpressAssets } from './wordpress-checks.mjs';
import { inspectAdditional } from './additional-inspection.mjs';
import { failureKind } from './scan-outcome.mjs';
import { inspectInfrastructure, infrastructureHeaders } from './infrastructure.mjs';
import http from 'node:http';
import https from 'node:https';
import { Resolver } from 'node:dns/promises';
import { withRequestLimit } from './network-budget.mjs';
import { badAddress, publicAddress, publicPageRedirect } from './target.mjs';

import { lookupRegistrationExpiry } from './registration.mjs';
import { negotiateVersion } from './tls-settings.mjs';
import { checkReputation } from './reputation.mjs';
import { enrichHostingContext, hostingInfrastructure } from './hosting-context.mjs';
import { nextAssetVersion, jqueryAssetDeclarations } from './framework-assets.mjs';
import { assessTechnology, technologySupportCheck } from './technology.mjs';
import { scoreReport } from './grading.mjs';
import { checkResponse, hasPasswordField } from './response-checks.mjs';
function request(url, address, timeout, signal) {
  const transport = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request(url, {
      method: 'GET', agent: false, family: address.family, autoSelectFamily: false,
      lookup: (_host, options, callback) => options.all
        ? callback(null, [address])
        : callback(null, address.address, address.family),
      headers: {
        'User-Agent': `seQmo/1.0 (public configuration check; ${process.env.SEQMO_CONTACT || 'MOGCIA'})`,
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
      maxHeaderSize: 24576,
    }, (res) => {
      const certificate = res.socket.getPeerCertificate?.();
      const headers = res.headers;
      const protocol = res.socket.getProtocol?.();
      const chunks = [];
      let length = 0;
      const finish = (truncated = false) => resolve({ status: res.statusCode, headers, certificate, protocol, truncated, body: Buffer.concat(chunks).toString('utf8') });
      res.on('data', (chunk) => {
        const remaining = 192 * 1024 - length;
        chunks.push(chunk.subarray(0, remaining));
        length += Math.min(remaining, chunk.length);
        if (length >= 192 * 1024) { finish(true); res.destroy(); }
      });
      res.on('end', () => finish());
      res.on('aborted', () => reject(new Error('応答が途中で終了しました。')));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

function limitedGet(url, deadline, signal) {
  return withRequestLimit(url, deadline, 'GET', (address, timeout) => request(url, address, timeout, signal), {signal});
}

async function checkLegacyTls(url, deadline, add, observations, limitations, good, signal) {
  const accepted = [];
  const rejected = [];
  const unchecked = [];
  for (const version of ['TLSv1', 'TLSv1.1']) {
    const label = version === 'TLSv1' ? 'TLS 1.0' : 'TLS 1.1';
    let status;
    try {
      status = await withRequestLimit(url, deadline, 'TLS_HANDSHAKE', (address, timeout) =>
        negotiateVersion(url.hostname, address.address, version, Math.min(timeout, 1800)), {signal});
    } catch (error) {
      if (error.message === badAddress) throw error;
    }
    if (status === 'accepted') accepted.push(label);
    else if (status === 'rejected') rejected.push(label);
    else unchecked.push(label);
  }
  if (accepted.length) add('legacy-tls', '通信', 'medium', '旧式のTLSでも接続できます', '古い通信方式を利用できる状態です。', '古い端末への影響を確認し、ホスティング側で最小TLSバージョンを見直してください。', `接続時に${accepted.join('・')}を指定し、証明書を検証したうえで接続成立。`);
  if (rejected.length === 2) good.push('TLS 1.0とTLS 1.1は、接続先で明示的に拒否されました。');
  else if (rejected.length) observations.push(`接続先は${rejected.join('・')}を明示的に拒否しました（確定）。`);
  if (unchecked.length) limitations.push(`${unchecked.join('・')}は試行結果だけでは対応の有無を判断できませんでした。`);
  return unchecked.length === 0;
}

async function getWithRetry(url, deadline, signal) {
  try { return await limitedGet(url, deadline, signal); }
  catch (error) {
    if (Date.now() >= deadline || !['ABORT_ERR', 'ETIMEDOUT'].includes(error.code)) throw error;
    return limitedGet(url, deadline, signal);
  }
}

export async function visitPublicPage(start, deadline, get = getWithRetry) {
  let current = start;
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    if (seen.has(current.href)) return { stop: 'リダイレクトが繰り返されています。' };
    seen.add(current.href);
    const response = await get(current, deadline);
    if (response.status < 300 || response.status >= 400 || !response.headers.location) return { ...response, url: current };
    const next = publicPageRedirect(start, current, response.headers.location);
    if (!next) return { stop: '転送先は診断の対象範囲外、またはクエリ付きのURLです。' };
    current = next;
  }
  return { stop: 'リダイレクトの確認上限に達しました。' };
}

export async function scanSite(row, config, update, {signal, dependencies = {}} = {}) {
  const visit=dependencies.visit || ((url,deadline)=>visitPublicPage(url,deadline,(target,end)=>getWithRetry(target,end,signal)));
  const get=dependencies.get || ((url,deadline)=>getWithRetry(url,deadline,signal));
  const resolve=dependencies.resolve || publicAddress;
  const inspect=dependencies.inspect || inspectInfrastructure;
  const hostingContext=dependencies.hostingContext || enrichHostingContext;
  const assess=dependencies.assess || assessTechnology;
  const registration=dependencies.registration || lookupRegistrationExpiry;
  const reputationLookup=dependencies.reputation || checkReputation;
  const legacyTls=dependencies.legacyTls || checkLegacyTls;
  const deadline = Date.now() + (row.assessment?.inspection?85000:22000);
  const issues = [];
  const good = [];
  const limitations = [];
  const observations = [];
  let publicPage;
  const extendedChecks={};
  let domainExpiry = { kind: 'domain' };
  let caaCheck;
  let certificateExpiry = { kind: 'certificate' };
  let upkeep = '未確認', techs=[], reputation={status:'unchecked',provider:'Google Cloud Web Risk'}, infrastructure={items:[],tasks:[]};
  const tasks=['dns','transport','settings','technology','domain','infrastructure','reputation','assets','wordpress','inspection'].map(key=>({key,state:'queued'}));
  const task=(key,state)=>{tasks.find(row=>row.key === key).state=state;};
  const failed=(key,error)=>{task(key,failureKind(error)); limitations.push(`${({dns:'名前解決',transport:'通信',settings:'保護設定',technology:'利用技術',domain:'ドメイン',infrastructure:'稼働環境',reputation:'危険URL照合',assets:'公開サブドメイン',wordpress:'WordPress部品',inspection:'設定ファイル・管理画面の公開チェック'})[key]}の確認を完了できませんでした。`);};
  const snapshot=()=>{
    const readable=tasks.find(row=>row.key === 'settings').state === 'completed' && Boolean(publicPage);
    const support=techs.filter(row=>row.category !== '配信サービス');
    const grading=scoreReport([...issues],config,readable,{
      entrance:publicPage?.completeHtml ? 'good' : 'unchecked',frontend:publicPage?.completeHtml ? 'good' : 'unchecked',
      transport:certificateExpiry.date ? 'good' : 'unchecked',domain:domainExpiry.notApplicable ? 'not_applicable' : domainExpiry.date ? 'good' : 'unchecked',
      technology:techs.length ? 'good' : 'unchecked',settings:readable ? 'good' : 'unchecked',
      trust:reputation.status === 'no_match' ? 'good' : 'unchecked',
      vulnerability:techs.length && !support.length ? 'not_applicable' : support.some(row=>row.eol?.status === 'ending_soon') ? 'caution' : support.length && support.every(row=>row.eol?.status === 'supported') ? 'good' : 'unchecked',
      thirdParty:publicPage?.externalHttp ? 'caution' : publicPage?.completeHtml ? 'good' : 'unchecked',
    });
    return {...grading,date:new Date().toISOString(),issues,good,limitations,observations,upkeep,coverage:readable,reputation,techs,thirdParties:publicPage?.thirdParties || [],extendedChecks,siteContext:publicPage?.siteContext || {status:'unavailable'},expiries:[certificateExpiry,domainExpiry],infrastructure,tasks,summary:issues.length ? `気になる点が${issues.length}件見つかりました。` : '確認できた範囲の結果を掲載しています。'};
  };
  const persist=async step=>{signal?.throwIfAborted();await update(step,issues.length,good.length,snapshot());};
  const add = (id, category, level, title, impact, fix, evidence, confidence = '確定') => {
    issues.push({ id, category, level, confidence, title, what: title, impact, fix, evidence });
  };
  const httpsUrl = new URL(row.url);
  httpsUrl.protocol = 'https:';
  const httpUrl = new URL(httpsUrl);
  httpUrl.protocol = 'http:';
  task('dns','running');
  await persist(0);
  let httpsResult;
  try {
    await resolve(httpsUrl.hostname);
    task('dns','completed');
    observations.push('対象ホストの公開宛先を名前解決で確認しました。');
  } catch (error) {
    if (error.message === badAddress) throw error;
    task('dns',failureKind(error));
    limitations.push('対象の名前を確認できませんでした。URLを確認してください。');
  }
  signal?.throwIfAborted();
  const dnsOk=tasks.find(row=>row.key === 'dns').state === 'completed';
  const infrastructureCheck=dnsOk ? Promise.resolve().then(()=>{signal?.throwIfAborted();return inspect(httpsUrl.hostname);}).then(value=>{infrastructure=value;task('infrastructure',value.tasks?.some(row=>row.state === 'error') ? 'error' : 'completed');}).catch(error=>failed('infrastructure',error)) : Promise.resolve(task('infrastructure','skipped'));
  const reputationCheck=dnsOk ? Promise.resolve().then(()=>{signal?.throwIfAborted();return reputationLookup(row.url,{signal});}).then(value=>{reputation=value;task('reputation',['no_match','matched'].includes(value.status) ? 'completed' : value.status==='not_configured'?'skipped':value.reason==='timeout'?'timeout':'error');}).catch(error=>failed('reputation',error)) : Promise.resolve(task('reputation','skipped'));
  const collect=async(key,run)=>{
    if(!dnsOk){task(key,'skipped');return;}
    task(key,'running');
    try{const value=await run();extendedChecks[key]=value;issues.push(...(value.issues || []));good.push(...(value.good || []));observations.push(...(value.observations || []));limitations.push(...(value.limitations || []));task(key,value.status==='partial'?'error':value.status==='not_applicable'?'not_applicable':value.status==='skipped'?'skipped':'completed');}
    catch(error){failed(key,error);extendedChecks[key]={status:'partial',items:[{key,label:({assets:'公開サブドメイン',wordpress:'WordPress部品',inspection:'設定ファイル・管理画面の公開チェック'})[key],status:'未確認',detail:'取得を完了できませんでした。問題なしとは判定していません。'}]};}
  };
  const assetCheck=collect('assets',()=> (dependencies.assets || inspectDomainAssets)(httpsUrl.hostname,{signal}));
  task('transport',dnsOk ? 'running' : 'skipped');
  await persist(1);
  if (dnsOk) {
    try {
      httpsResult = await visit(httpsUrl, deadline);
      if (httpsResult.stop) limitations.push(httpsResult.stop);
    } catch (error) {
      if (error.message === badAddress) throw error;
      task('transport',failureKind(error));
      if (/CERT|ISSUER|SIGNED|VERIFY|TLS_CERT/.test(error.code || '')) {
        add('certificate', '通信', 'high', '証明書の有効性を確認できませんでした', 'ブラウザに警告が出ることがあります。', '証明書の期限、対象ドメイン、発行元を管理者に確認してください。', `HTTPS 接続時の証明書検証エラー（${error.code}）`);
      } else {
        limitations.push('HTTPSで外から接続できませんでした。');
      }
    }
    let certificateVerified = false;
    const certificateDate = Date.parse(httpsResult?.certificate?.valid_to);
    if (Number.isFinite(certificateDate)) {
      const date = new Date(certificateDate).toISOString().slice(0, 10);
      const daysLeft = Math.ceil((certificateDate - Date.now()) / 86400000);
      certificateExpiry = { kind: 'certificate', date, daysLeft, confidence: 'confirmed' };
      observations.push(`公開ページに接続した際の証明書の有効期限 ${date}（UTC・確定）`);
      if (daysLeft <= 30) add('expiry', '通信', daysLeft <= 7 ? 'high' : 'medium', '証明書の更新時期が近づいています', '期限を過ぎると接続時に警告されます。', '自動更新の状態と更新予定を確認してください。', `HTTPS証明書の残り日数 約${daysLeft}日`);
      certificateVerified = true;
    }
    if (httpsResult?.url?.protocol === 'https:') {
      const tls = ['TLSv1.2', 'TLSv1.3'].includes(httpsResult.protocol) ? `（${httpsResult.protocol}）` : '';
      good.push(certificateVerified ? `HTTPS${tls}で接続し、サーバーの証明書を検証できました。` : `HTTPS${tls}で接続できました。`);
      if (['TLSv1.2', 'TLSv1.3'].includes(httpsResult.protocol)) observations.push(`確認時の通信方式 ${httpsResult.protocol}`);
    }
    try {
      const result = await get(httpUrl, deadline);
      if (result.status >= 300 && result.status < 400 && result.headers.location) {
        const destination = new URL(result.headers.location, httpUrl);
        if (destination.protocol === 'https:' && destination.hostname === httpUrl.hostname && !destination.port && !destination.username && !destination.password) {
          await resolve(destination.hostname);
          good.push('HTTPから同じホストのHTTPSに転送されています。');
        } else {
          limitations.push('HTTPからの転送先は診断対象外です。');
        }
      } else if (result.status >= 200 && result.status < 300) {
        const hasPassword = hasPasswordField(result);
        add('http', '通信', 'high',
          hasPassword ? '暗号化されていないページにパスワード入力欄があります' : '暗号化されていない接続でもページが開きます',
          '通信の内容が第三者に見える可能性があります。', 'HTTPのリクエストをHTTPSに転送する設定を検討してください。',
          `HTTP GET → ${result.status}${hasPassword ? '。HTMLにパスワード入力欄を確認（入力・送信は未実施）。' : ''}`);
      }
    } catch (error) {
      if (error.message === badAddress) throw error;
      task('transport',failureKind(error));
      limitations.push('HTTPからHTTPSへの転送は未確認です。');
    }
  }

  if (tasks.find(row=>row.key === 'transport').state === 'running') task('transport','completed');
  await persist(2);
  const status = httpsResult?.status;
  const readable = status >= 200 && status < 300 && httpsResult?.url?.protocol === 'https:';
  if (status === 401 || status === 403) {
    good.push('アクセス制限がありました。ただし、制限対象の内容や設定範囲は未確認です。');
    if (httpsResult.headers['cf-mitigated'] === 'challenge') good.push('接続時にブラウザの確認を求める保護機能が働きました。');
    limitations.push(`アクセス制限（HTTP ${status}）によりページの内容を確認できませんでした。`);
  } else if (status && !readable) {
    limitations.push(`HTTPSで保護されたページは確認できませんでした（HTTP ${status}）。`);
  }
  if (readable) {
    observations.push(httpsResult.url.pathname === httpsUrl.pathname
      ? '指定された公開ページをGETで取得して確認しました。'
      : '指定URLから同じホストの公開ページへ転送されたため、転送後のページを確認しました。');
    const { headers } = httpsResult;
    const lastModified = Date.parse(headers['last-modified'] || '');
    if (Number.isFinite(lastModified) && lastModified <= Date.now()) {
      upkeep = `ページ応答の最終更新情報 ${new Date(lastModified).toISOString().slice(0, 10)}`;
    }
    try {publicPage = checkResponse(httpsResult, { add, good, observations, limitations });}
    catch(error) {if (error.message === badAddress) throw error;failed('settings',error);}
  }

  if (tasks.find(row=>row.key === 'settings').state === 'queued') task('settings',readable ? 'completed' : 'skipped');
  await persist(2);
  const technologyNotes = { observations: [], limitations: [] };
  const technology = Promise.resolve().then(async()=>{
    signal?.throwIfAborted();
    const declarations = [...(publicPage?.declarations || [])];
    if(readable && declarations.some(row=>row.key==='jquery')) {
      const confirmed=await jqueryAssetDeclarations(httpsResult.body,httpsResult.url,get,Math.min(deadline,Date.now()+4500),signal);
      if(confirmed.length) {
        // The script's own declaration supersedes file-name-only hints.
        for(let i=declarations.length-1;i>=0;i--)if(declarations[i].key==='jquery'&&confirmed.some(c=>c.referenceVersion===declarations[i].version))declarations.splice(i,1);
        declarations.push(...confirmed.map(({referenceVersion,...declaration})=>declaration));
      }
    }
    if (readable && declarations.some(row=>row.key === 'nextjs') && !declarations.some(row=>row.key === 'nextjs' && row.version)) {
      const version = await nextAssetVersion(httpsResult.body, httpsResult.url, get, Math.min(deadline,Date.now()+6000), signal);
      if (version) declarations.push(version);
    }
    return assess(declarations, { add, ...technologyNotes });
  }).then(value=>{techs=value;task('technology',techs.length ? 'completed' : 'skipped');}).catch(error=>failed('technology',error));
  if (readable) {
    try {await legacyTls(httpsUrl,Math.min(deadline,Date.now()+6500),add,observations,limitations,good,signal);}
    catch(error) {if (error.message === badAddress) throw error;failed('transport',error);}
  }
  if (!readable) limitations.push('HTTPSページに接続できなかったため、旧式TLSの対応状況は未確認です。');
  await persist(3);
  signal?.throwIfAborted();
  const name = httpsUrl.hostname;
  if (!name.startsWith('[') && !/^\d+(\.\d+){3}$/.test(name)) {
    const resolver = new Resolver({ timeout: 900, tries: 1 });
    const [registrationResult, caa] = await Promise.all([
      Promise.resolve().then(()=>registration(name,Math.min(deadline,Date.now()+5000))).catch(error=>{failed('domain',error);return {kind:'domain'};}),
      Promise.resolve().then(()=>dependencies.resolveCaa ? dependencies.resolveCaa(name) : resolver.resolveCaa(name)).then(rows=>({rows,state:'completed'})).catch(error=>['ENODATA','ENOTFOUND'].includes(error?.code)?{rows:[],state:'completed'}:{rows:[],state:failureKind(error)}),
    ]);
    domainExpiry = registrationResult;
    if (tasks.find(row=>row.key === 'domain').state === 'queued') task('domain',domainExpiry.date || domainExpiry.notApplicable ? 'completed' : domainExpiry.lookupStatus==='unavailable'?'error':'skipped');
    caaCheck=caa;
    if (caa.rows.length) observations.push(`対象ホストの公開DNSに証明書発行に関するCAAレコードが${caa.rows.length}件ありました。`);
    if (domainExpiry.notApplicable) observations.push('共有ドメインのため、登録期限は対象外です。');
    else if (domainExpiry.date) {
      observations.push(`登録ドメインの期限 ${domainExpiry.date}（${domainExpiry.source || 'レジストリのRDAP'}・確定）`);
      if (domainExpiry.daysLeft <= 30) add('domain-expiry', '通信', domainExpiry.daysLeft <= 7 ? 'high' : 'medium',
        'ドメインの登録期限が近いか、すでに過ぎています', '更新されない場合、サイトや関連サービスに影響することがあります。',
        '契約先の管理画面で更新予定と自動更新の状態を確認してください。', `${domainExpiry.source || 'レジストリのRDAP'}に記載された登録期限 ${domainExpiry.date}`);
    } else limitations.push('登録ドメインの期限は公開情報から確認できませんでした。');
  }
  if (tasks.find(row=>row.key === 'domain').state === 'queued') task('domain','not_applicable');
  await persist(3);
  await reputationCheck;
  if(reputation.status==='no_match')good.push('Google Cloud Web Riskの危険サイト登録リストに、診断時点で一致はありませんでした。');
  else if(reputation.status!=='matched')limitations.push(reputation.status==='not_configured'?'危険サイト登録の照合は、照合サービス未設定のため実施していません。':'危険サイト登録の照合結果を取得できませんでした。');
  if (reputation.status === 'matched') {
    add('url-reputation', '公開情報', 'high', '診断URLが危険サイトのリストに登録されています',
      '利用者のブラウザなどで警告が表示されることがあります。',
      '管理担当者に共有し、登録理由と対応状況をGoogle Search Consoleなどで確認してください。',
      `診断時点でGoogle Cloud Web Riskのリストに一致：${reputation.matches.join('、')}`);
  }
  await technology;
  const supportTargets = techs.filter(({ category }) => category !== '配信サービス');
  observations.push(...technologyNotes.observations);
  limitations.push(...technologyNotes.limitations);
  if (supportTargets.length && supportTargets.every(({ eol }) => eol?.status === 'supported')) {
    good.push('版と照合できた技術は、公開情報上のサポート期間内でした。');
  }
  if(row.assessment?.inspection)await collect('inspection',()=> (dependencies.inspection || inspectAdditional)(row,{signal,deadline,proxy:infrastructure.items.some(item=>item.key==='cdn'&&item.value&&item.status!=='未確認')}));
  else task('inspection','not_applicable');
  await persist(4);

  await infrastructureCheck;
  infrastructure=infrastructureHeaders(infrastructure,httpsResult?.headers);
  if(caaCheck) {
    infrastructure.items.push({key:'caa',label:'証明書の発行元を限定するDNS設定',status:caaCheck.state==='completed'?'確認済み':'未確認',value:caaCheck.state==='completed'?caaCheck.rows.length?`${caaCheck.rows.length}件のCAAレコード`:'CAAレコードなし':'',evidence:caaCheck.state==='completed'?'対象ホストの公開DNSを照合しました。レコードがないことだけでは問題と判定していません。':'公開DNSの取得に失敗しました。レコードなしとは判定していません。'});
    infrastructure.tasks.push({key:'caa',state:caaCheck.state});
    if(caaCheck.state!=='completed')task('infrastructure',caaCheck.state);
  }
  const beforeContext=techs;
  techs=await hostingContext(techs,infrastructure,{signal,deadline});
  for(const tech of techs) {
    if(!tech.providerContext)continue;
    const prior=beforeContext.find(row=>row.key===tech.key && row.version===tech.version)?.supportCheck?.message;
    const check=technologySupportCheck(tech);tech.supportCheck=check;
    if(prior) {const index=limitations.indexOf(prior);if(index>=0)limitations.splice(index,1);}
    if(check.message)limitations.push(check.message);
    observations.push(`${tech.name}：${tech.providerContext.providerName}の${tech.providerContext.serverFamily}系サーバーの公式仕様では${tech.providerContext.versionSeries}系列。公開DNSと事業者仕様による推定で、実機の詳細版と修正適用は未確認です。`);
  }
  infrastructure=hostingInfrastructure(infrastructure,techs);

  const runtimes = techs.filter(row=>row.category === '実行環境');
  infrastructure.items.push({key:'runtime',label:'実行環境',value:runtimes.map(row=>`${row.name} ${row.version || '版は未確認'}`).join('、'),status:runtimes.length ? '推定' : '未確認',evidence:'公開応答に明示された技術情報。実際の構成・設定は未検証。'});
  await Promise.all([assetCheck,collect('wordpress',()=> (dependencies.wordpress || inspectWordpressAssets)(readable?httpsResult.body:'',httpsUrl,{signal}))]);
  if(row.assessment?.inspection)await collect('inspection',()=> (dependencies.inspection || inspectAdditional)(row,{signal,deadline,proxy:infrastructure.items.some(item=>item.key==='cdn'&&item.value&&item.status!=='未確認')}));
  else task('inspection','not_applicable');
  await persist(4);
  return structuredClone(snapshot());
}
