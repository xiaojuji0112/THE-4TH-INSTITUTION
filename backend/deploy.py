import json,sys,urllib.request,uuid
sys.path.insert(0,"/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request
ACCT="7dad10f8472c8dc3bffd22fa6ddce346";DB="af7dfb23-f191-42ae-8afc-c82572b4e39a";NAME="fourth-api"
metadata={"main_module":"worker.js","compatibility_date":"2026-01-01","bindings":[{"type":"d1","name":"DB","id":DB}]}
script=open("/home/hatch/workspace/the-4th-institution/frontend/engine.js","rb").read()+b"\n"+open("/home/hatch/workspace/the-4th-institution/backend/worker.js","rb").read()
b="----"+uuid.uuid4().hex
body=(f"--{b}\r\nContent-Disposition: form-data; name=\"metadata\"\r\nContent-Type: application/json\r\n\r\n{json.dumps(metadata)}\r\n".encode()
 +f"--{b}\r\nContent-Disposition: form-data; name=\"worker.js\"; filename=\"worker.js\"\r\nContent-Type: application/javascript+module\r\n\r\n".encode()+script+f"\r\n--{b}--\r\n".encode())
for method,url,data,ct in [("PUT",f"https://api.cloudflare.com/client/v4/accounts/{ACCT}/workers/scripts/{NAME}",body,f"multipart/form-data; boundary={b}"),
 ("POST",f"https://api.cloudflare.com/client/v4/accounts/{ACCT}/workers/scripts/{NAME}/subdomain",json.dumps({"enabled":True}).encode(),"application/json")]:
 req=urllib.request.Request(url,data=data,method=method,headers={"Content-Type":ct})
 add_surrogate_to_request(req,"custom.cloudflare",allowed_hosts=["api.cloudflare.com"])
 try:
  with urllib.request.urlopen(req,timeout=110) as r:print(r.status,r.read().decode()[:500])
 except urllib.error.HTTPError as e:print(e.code,e.read().decode()[:2000])
