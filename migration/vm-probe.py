import urllib.request,urllib.error,json
base='http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/'
token=json.load(urllib.request.urlopen(urllib.request.Request(base+'token',headers={'Metadata-Flavor':'Google'})))['access_token']
url='https://us-central1-aiplatform.googleapis.com/v1/projects/87090621268/locations/us-central1/reasoningEngines/2991418470823886848:query'
body={'class_method':'query','input':{'user_id':'u_'+'b'*64,'message':'請搜尋月台上的貓，標示資料模式。','request_id':'vm-attached-sa-probe'}}
request=urllib.request.Request(url,data=json.dumps(body).encode(),headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
try:
    response=urllib.request.urlopen(request,timeout=55)
    print(json.dumps({'http_status':response.status,'result':json.load(response)},ensure_ascii=False))
except urllib.error.HTTPError as error:
    print(json.dumps({'http_status':error.code,'error':json.load(error)},ensure_ascii=False))
