// Run on the VM with its protected environment. Never print credentials.
const token=process.env.LINE_CHANNEL_ACCESS_TOKEN;
if(!token || !process.env.PUBLIC_BASE_URL)throw new Error('Protected LINE environment required');
const headers={Authorization:`Bearer ${token}`,'content-type':'application/json'};
async function call(path,body){const r=await fetch('https://api.line.me'+path,{headers,method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});return {http_status:r.status,result:await r.json()};}
const endpoint=await call('/v2/bot/channel/webhook/endpoint');
const test=await call('/v2/bot/channel/webhook/test',{endpoint:process.env.PUBLIC_BASE_URL+'/webhook'});
const menu=await call('/v2/bot/user/all/richmenu');
console.log(JSON.stringify({timestamp:new Date().toISOString(),endpoint,test,rich_menu:menu,scope:'LINE official webhook connectivity/signature test only; no user chat message sent or channel configuration changed.'},null,2));
if(!test.result.success || test.result.statusCode!==200)process.exitCode=1;
