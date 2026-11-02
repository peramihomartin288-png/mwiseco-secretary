import requests
import hashlib
import os
import json
import sys

# Config
ACCOUNT_ID = "3cd0914b64b281f3bc12ecffe7c2bd79"
PROJECT_NAME = "mwiseco-secretary"
API_TOKEN = "cfut_FZ92SSFVRtTRkKCujLyB1Xq92KBsEEKlmC5aUj8zeb28b418"
DIST_DIR = "dist"

# 1. Unda manifest
manifest = {}
for root, dirs, files in os.walk(DIST_DIR):
    for file in files:
        filepath = os.path.join(root, file)
        relpath = os.path.relpath(filepath, DIST_DIR).replace("\\", "/")
        with open(filepath, "rb") as f:
            file_hash = hashlib.sha256(f.read()).hexdigest()
        manifest[f"/{relpath}"] = file_hash

with open("manifest.json", "w") as f:
    json.dump(manifest, f)

print("Manifest imeundwa.")

# 2. Unda deployment
url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/pages/projects/{PROJECT_NAME}/deployments"
headers = {"Authorization": f"Bearer {API_TOKEN}"}
files = {
    "manifest": ("manifest.json", open("manifest.json", "rb"), "application/json")
}
data = {"branch": "main"}

response = requests.post(url, headers=headers, files=files, data=data)
print("Response:", response.status_code)
resp_json = response.json()

if not resp_json.get("success"):
    print("❌ Kosa:")
    print(json.dumps(resp_json, indent=2))
    sys.exit(1)

deploy_id = resp_json["result"]["id"]
upload_urls = resp_json["result"]["upload_urls"]
print(f"✅ Deployment imeundwa: {deploy_id}")

# 3. Pakia faili
for file_path, upload_url in upload_urls.items():
    if file_path.endswith("manifest.json") or file_path.endswith("files.json"):
        continue
    local_path = os.path.join(DIST_DIR, file_path.lstrip("/"))
    if not os.path.exists(local_path):
        print(f"⚠️ Faili haipo: {local_path}")
        continue
    print(f"-> Inapakia: {file_path}")
    with open(local_path, "rb") as f:
        requests.put(upload_url, data=f, headers={"Content-Type": "application/octet-stream"})

# 4. Kamilisha deployment
patch_url = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/pages/projects/{PROJECT_NAME}/deployments/{deploy_id}"
requests.patch(patch_url, headers=headers, json={})

print("✅ Imekamilika! Angalia tovuti yako hapa: https://mwiseco-secretary.pages.dev")
