import { writeFileSync } from 'node:fs';
const base=process.env.VERIFY_ORIGIN || 'https://movie-bot-03.136-67-154-252.sslip.io';
const checks=[];
for(const [path,expected,options] of [['/health',200],['/api/config',200],['/tickets/',200],['/api/tickets',401],['/webhook',401,{method:'POST',headers:{'content-type':'application/json'},body:'{"events":[]}'}],['/privacy',302]]){
 const response=await fetch(base+path,{...options,redirect:'manual',signal:AbortSignal.timeout(10000)});
 const json=['/health','/api/config'].includes(path)?await response.json():undefined;
 checks.push({path,http_status:response.status,expected,status:response.status===expected?'PASS':'FAIL',...(json?{result:json}:{}),...(path==='/privacy'?{redirect:response.headers.get('location')}:{} )});
}
const receipt={timestamp:new Date().toISOString(),origin:base,overall:checks.every(c=>c.status==='PASS')?'PASS':'FAIL',checks};
writeFileSync('docs/presentation/evidence/production-http.json',JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt,null,2));
if(receipt.overall!=='PASS')process.exitCode=1;
