export const demoPreset = {
  company: {name:'seQmo.',industry:'セキュリティ',hearing:{securityMeasures:['特になし'],itStaff:'専任担当者'}},
  system: {url:'https://www.seqmo.net/',hearing:{systemType:'ホームページ',age:'1年未満',information:['公開情報のみ'],businessImpact:'ほとんど影響しない',manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'つく',serverLocation:'レンタルサーバー'}},
};

export function matchesDemo(scan) {
  const a=scan?.assessment;
  const same=(actual,expected)=>Object.entries(expected).every(([key,value])=>Array.isArray(value)?Array.isArray(actual?.[key])&&actual[key].length===value.length&&value.every(v=>actual[key].includes(v)):actual?.[key]===value);
  return scan?.state==='completed' && scan.url===demoPreset.system.url && a?.mode==='external'
    && same(a.company,{name:demoPreset.company.name,industry:demoPreset.company.industry})
    && same(a.companyHearing,demoPreset.company.hearing) && same(a.systemHearing,demoPreset.system.hearing);
}
