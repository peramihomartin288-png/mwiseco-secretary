#!/bin/bash

# 1. Nenda kwenye folda la dist
cd dist

# 2. Unda manifest.json
echo "Inaunda manifest..."
find . -type f | sed 's|^\./||' | while read -r file; do
  hash=$(sha256sum "$file" | awk '{print $1}')
  echo "{\"/$file\":\"$hash\"}"
done | jq -s 'add' > manifest.json

# 3. Unda deployment mpya
echo "Inatuma deployment..."
RESPONSE=$(curl -s -X POST "https://api.cloudflare.com/client/v4/accounts/3cd0914b64b281f3bc12ecffe7c2bd79/pages/projects/mwiseco-secretary/deployments" \
  -H "Authorization: Bearer cfut_FZ92SSFVRtTRkKCujLyB1Xq92KBsEEKlmC5aUj8zeb28b418" \
  -H "Content-Type: application/json" \
  -F "branch=main" \
  -F "manifest=@manifest.json")

DEPLOY_ID=$(echo "$RESPONSE" | jq -r '.result.id')

if [ "$DEPLOY_ID" == "null" ]; then
  echo "❌ Kuna kosa:"
  echo "$RESPONSE" | jq .
  exit 1
fi

echo "✅ Deployment imeundwa: $DEPLOY_ID"

# 4. Pakia faili zote
echo "Inapakia faili..."
echo "$RESPONSE" | jq -r '.result.upload_urls | to_entries[] | "\(.key) \(.value)"' | while read -r file url; do
  if [[ "$file" == *"manifest.json"* || "$file" == *"files.json"* ]]; then continue; fi
  echo "-> $file"
  curl -s -X PUT "$url" -H "Content-Type: application/octet-stream" --data-binary "@$file" > /dev/null
done

# 5. Kamilisha deployment
curl -s -X PATCH "https://api.cloudflare.com/client/v4/accounts/3cd0914b64b281f3bc12ecffe7c2bd79/pages/projects/mwiseco-secretary/deployments/$DEPLOY_ID" \
  -H "Authorization: Bearer cfut_FZ92SSFVRtTRkKCujLyB1Xq92KBsEEKlmC5aUj8zeb28b418" \
  -H "Content-Type: application/json" > /dev/null

echo "✅ Imekamilika! Angalia tovuti yako hapa: https://mwiseco-secretary.pages.dev"
