#!/usr/bin/env bash
set -euo pipefail
umask 077

cd "$(dirname "$0")/.."
if [[ ! -f .env ]]; then
  echo '기존 서버 설정 파일 .env가 없어. 기존 업로드 폴더에서 실행해 줘.' >&2
  exit 1
fi

# 설정과 DB를 먼저 백업하고 테스트 모드를 켜.
backup_dir=".runtime/deploy-backups/$(date -u +%Y%m%d-%H%M%S)-$$"
mkdir -p "$backup_dir"
cp -p .env "$backup_dir/environment.env"
docker compose config --quiet
docker compose exec -T db sh -c \
  'export MYSQL_PWD="$MARIADB_ROOT_PASSWORD"; exec mariadb-dump --user=root --single-transaction --databases "$MARIADB_DATABASE"' \
  > "$backup_dir/database.sql"

if grep -q '^DEMO_MODE=' .env; then
  sed -i 's/^DEMO_MODE=.*/DEMO_MODE=true/' .env
else
  printf '\nDEMO_MODE=true\n' >> .env
fi

docker compose up -d --build app

ready=false
for attempt in $(seq 1 30); do
  if docker compose exec -T app node --input-type=module -e \
    'const r=await fetch("http://127.0.0.1:3001/api/health"); const j=await r.json(); if(!r.ok || j.data?.demoMode!==true || j.data?.providerMode!=="demo") process.exit(1);' \
    >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 2
done

if [[ "$ready" != true ]]; then
  echo "앱 상태 확인에 실패했어. 백업은 $backup_dir 에 있어." >&2
  docker compose logs --tail=60 app >&2
  exit 1
fi

echo '테스트 모드 반영 확인 완료. 웹 화면을 새로고침하고 테스트 인증 버튼을 눌러 봐.'
echo "설정과 DB 백업: $backup_dir"
