#!/bin/sh
# Triggers the Dokploy deployment of several apps at the same time.
#
# Usage: dokploy-deploy.sh <STAGING|PROD> <app>...
# Needs DOKPLOY_DOMAIN, DOKPLOY_API_KEY and, for each app, DOKPLOY_<TARGET>_<APP>_APP_ID
# (e.g. DOKPLOY_PROD_FRONTEND_APP_ID), passed from the GitHub secrets.
set -eu

target=$1
shift

if [ $# -eq 0 ]; then
  echo "No app to deploy."
  exit 1
fi

for var in DOKPLOY_DOMAIN DOKPLOY_API_KEY; do
  eval "value=\${$var:-}"
  if [ -z "$value" ]; then
    echo "Missing secret $var"
    exit 1
  fi
done

# Check every app id before calling any, so a missing secret never leaves a half deployed release.
for app in "$@"; do
  var="DOKPLOY_${target}_$(echo "$app" | tr '[:lower:]' '[:upper:]')_APP_ID"
  eval "app_id=\${$var:-}"
  if [ -z "$app_id" ]; then
    echo "Missing secret $var"
    exit 1
  fi
done

pids=""
for app in "$@"; do
  var="DOKPLOY_${target}_$(echo "$app" | tr '[:lower:]' '[:upper:]')_APP_ID"
  eval "app_id=\${$var}"
  echo "Deploying $app ($target)"
  curl --fail --silent --show-error --request POST --output /dev/null \
    --header 'accept: application/json' \
    --header "x-api-key: $DOKPLOY_API_KEY" \
    --header 'Content-Type: application/json' \
    --data "{\"applicationId\": \"$app_id\"}" \
    "$DOKPLOY_DOMAIN/api/application.deploy" &
  pids="$pids $!"
done

status=0
for pid in $pids; do
  wait "$pid" || status=1
done
exit $status
