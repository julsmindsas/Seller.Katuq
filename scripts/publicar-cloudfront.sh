#!/usr/bin/env bash
# Publica dist/cuba en sellercenter.katuq.com (CloudFront), que reemplaza a Firebase Hosting desde el 27-dic-2026 (D-886).
# Corre los mismos candados que tenía firebase deploy. Requiere el acceso SSH `katuq-prod`; la receta vive en el backend.
#   bash scripts/publicar-cloudfront.sh             # publica
#   bash scripts/publicar-cloudfront.sh --revisar   # solo corre los candados
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/verify-dist-prod.js
node scripts/guard-publicacion.js
[ "${1:-}" = "--revisar" ] && exit 0
rsync -a --delete dist/cuba/ katuq-prod:cf-sellercenter/dist/
ssh katuq-prod 'bash ~/cf-sellercenter/publicar-sellercenter.sh'
