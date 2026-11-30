#!/bin/sh
# Generate config.js at container start from environment variables.
set -e
if [ -n "$SMS_GATEWAY_KEY" ]; then
  KEYSET=true
else
  KEYSET=false
fi
cat > /usr/share/nginx/html/config.js <<EOC
window.KK_CONFIG = { smsGatewayKeySet: ${KEYSET}, smsGatewayName: "${SMS_GATEWAY_NAME}" };
EOC
exec "$@"
