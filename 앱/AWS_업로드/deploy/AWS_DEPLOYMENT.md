# AWS EC2 Ubuntu 배포

이 배포 묶음은 Ubuntu EC2 한 대에서 Docker Compose로 Geuncha 앱과 MariaDB를 실행합니다. 앱은 호스트의 `127.0.0.1:3001`에만 열리고, Nginx가 공개 HTTP/HTTPS 요청을 앱으로 전달합니다. MariaDB는 호스트 루프백 주소에만 연결되며 인터넷에서 직접 접근할 수 없습니다.

## 1. EC2 준비

Ubuntu 24.04 LTS 인스턴스를 만들고 고정 공인 IP(Elastic IP 권장)를 연결합니다. 보안 그룹 인바운드는 다음만 허용합니다.

- SSH 22: 본인 관리 IP만
- HTTP 80: 인터넷
- HTTPS 443: 인터넷

3001, 3306, 3307은 보안 그룹에서 열지 않습니다. EC2 보안 그룹은 인스턴스의 인바운드 트래픽을 제어하므로 SSH를 전체 인터넷에 공개하지 마세요. [AWS 보안 그룹 안내](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/creating-security-group.html)

도메인의 DNS A 레코드를 EC2 고정 공인 IP에 연결합니다. Docker Engine과 Compose 플러그인은 Docker의 Ubuntu 공식 설치 절차를 따릅니다. [Docker Engine 설치](https://docs.docker.com/engine/install/ubuntu/) · [Compose 플러그인 설치](https://docs.docker.com/compose/install/linux/)

## 2. 배포 파일 올리기

현재 배포 폴더는 `앱/AWS_업로드`입니다. 이 폴더 안의 파일만 서버의 `/opt/geuncha`로 복사합니다. 상위 폴더와 프롬프트 보관함은 업로드하지 않습니다.

```powershell
scp -i .\your-key.pem -r .\앱\AWS_업로드 ubuntu@YOUR_EC2_IP:/home/ubuntu/geuncha-upload
```

이 폴더에는 서버 실행에 필요한 소스와 설정만 들어갑니다. `.env`, `.runtime`, `node_modules`, 기존 DB·업로드, APK/Windows 설치 파일, iOS 프로젝트 및 참고 자료는 포함하지 않습니다.

키 파일과 주소는 실제 값으로 바꿉니다. 업로드 뒤 EC2에 접속합니다.

```powershell
ssh -i .\your-key.pem ubuntu@YOUR_EC2_IP
```

EC2에서 배포 위치에 복사합니다. 아래 복사는 최초 설치 기준입니다.

```bash
sudo mkdir -p /opt/geuncha
sudo chown ubuntu:ubuntu /opt/geuncha
cp -a ~/geuncha-upload/. /opt/geuncha/
cd /opt/geuncha
cp .env.aws.example .env
nano .env
chmod 600 .env
```

`.env`의 `APP_ORIGIN`을 `https://실제도메인`으로 바꾸고, `DB_PASSWORD`와 `DB_ROOT_PASSWORD`에 서로 다른 긴 임의 비밀번호를 설정합니다. `.env`는 Git/배포 압축 파일에 넣지 않습니다.

## 3. 앱과 DB 시작

```bash
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:3001/api/health
```

DB와 업로드는 Docker named volume에 보존됩니다. 새 이미지 배포 시 `docker compose up -d --build`를 사용하고, `docker compose down -v`는 DB와 업로드까지 지우므로 실행하지 마세요. 정기적으로 두 볼륨을 백업해야 합니다.

앱은 시작할 때 DB 마이그레이션을 먼저 실행합니다. 실패하면 서버를 시작하지 않습니다. `docker compose logs app`으로 원인을 확인합니다.

## 4. 도메인과 HTTPS

Ubuntu 호스트에 Nginx를 설치하고 `deploy/nginx.conf.example`을 복사해 `server_name`을 실제 도메인으로 바꿉니다. 설정을 활성화한 뒤 Nginx를 재시작하고, DNS와 포트 80 연결을 확인한 다음 Certbot의 Nginx 절차로 HTTPS 인증서를 발급합니다. [Certbot 안내](https://certbot.eff.org/instructions?os=ubuntunoble&ws=nginx)

Nginx는 `127.0.0.1:3001`로 전달합니다. TLS 종료 후 앱에 같은 도메인으로 접속하게 하므로 브라우저와 APK가 같은 출처를 사용합니다.

Compose의 `TRUST_PROXY_HOPS=1`은 Nginx 한 대를 거치는 현재 구조에 맞춘 값입니다. 앱 포트를 인터넷에 직접 공개하지 않습니다. 로드밸런서나 CDN을 추가하면 실제 연결 경로에 맞춰 이 설정과 전달 헤더를 다시 검토해야 합니다.

## 5. 서버 주소를 사용하는 Android APK

APK는 EC2가 아니라 개발 PC에서 빌드합니다. Android 프로젝트와 제작 도구는 AWS 업로드에서 제외되어 프로젝트 밖에 따로 보관됩니다. 아래 명령은 보관한 원본 프로젝트를 복원한 뒤 그 프로젝트에서 실행합니다. 실제 도메인과 Android 서명 키가 필요합니다.

```powershell
$env:MOBILE_SERVER_URL = "https://실제도메인"
$env:ANDROID_KEYSTORE_PATH = "C:\경로\geuncha-release.jks"
$env:ANDROID_KEY_ALIAS = "geuncha"
$env:ANDROID_KEYSTORE_PASSWORD = "키스토어 비밀번호"
$env:ANDROID_KEY_PASSWORD = "키 비밀번호"
npm run mobile:release:apk
```

완성 파일은 `releases/Geuncha-android-release.apk`입니다. 서명 키와 비밀번호는 저장소나 AWS 업로드 압축에 넣지 말고 안전하게 보관합니다. 같은 서명 키로 이후 업데이트를 서명해야 기존 설치본을 업데이트할 수 있습니다.

## 현재 기능 범위

현재 `PROVIDER_MODE=unconfigured`로 운영하므로 실제 본인 확인·문자·결제·환불·보험 공급자가 필요한 기능은 사용할 수 없습니다. AI는 별도 `AI_PROVIDER=bedrock` 설정으로 Amazon Bedrock을 호출하도록 구성되어 있으며, EC2 IAM 권한과 모델 사용이 준비되어야 합니다. 개발용 인증/결제 성공을 운영 결과로 오인하지 않게 하며, 운영 공개 전 개인정보·결제 운영 준비가 별도로 필요합니다.

### 발표용 회원가입 (실제 문자 발송 없음)

발표에서 회원가입 화면을 보여줄 때는 `.env`에 `DEMO_AUTH_ENABLED=true`를 설정한 뒤 아래처럼 다시 빌드·시작합니다.

```bash
cd /opt/geuncha
nano .env
# DEMO_AUTH_ENABLED=true 로 설정하고 저장
sudo docker compose up -d --build
```

회원가입 화면에서 입력한 휴대폰 번호로 문자를 보내지 않습니다. 화면에 표시되는 발표용 인증번호를 입력하면 5분 만료 및 시도 횟수 제한이 적용된 가입 절차를 진행할 수 있습니다. 실제 번호 소유나 실명은 확인하지 않으며, 비용도 발생하지 않습니다. 발표가 끝나면 `.env`에서 `DEMO_AUTH_ENABLED=false`로 바꾸고 다시 빌드·시작하세요. 이 옵션은 휴대폰 인증만 우회합니다. 차량 AI 분석은 별도로 Bedrock 설정과 EC2 IAM 권한이 필요합니다.

상세 설정 안내: 도메인·HTTPS·DB 비밀번호·실제 인증·결제
작성일: 2026-11-29
아래는 따라 할 절차야. 실제 AWS에서 완료한 작업 기록은 아니야.
Ubuntu 24.04, EC2 한 대, 호스트 Nginx와 Docker Compose를 기준으로 해.
프로젝트를 /opt/geuncha에 배치했다고 가정해. ~/geuncha-upload에서 실행 중이면 경로를 그 위치로 맞춰.
여기서 example.com은 네 실제 도메인으로 전부 바꿔.

1. 도메인을 EC2에 연결해 — AWS 콘솔과 도메인 DNS 관리 화면

1) EC2 콘솔의 탄력적 IP(Elastic IP)에서 고정 공인 IP를 할당하고 해당 인스턴스에 연결해. 사용 요금을 확인해.
2) 이미 소유한 도메인을 쓰거나 도메인을 등록해. Route 53 이외의 업체에서 등록한 도메인도 사용할 수 있어.
3) 현재 도메인의 DNS를 관리하는 곳에서 A 레코드를 만들어.
   - 이름: example.com 자체라면 @ 또는 빈칸. app.example.com이면 app.
   - 종류: A.
   - 값: EC2의 고정 공인 IPv4 주소.
   - Route 53이면 Hosted zones → 해당 도메인 → Create record에서 설정해.
4) Route 53 호스팅 영역만 만들면 끝나는 것은 아니야. 도메인 등록 업체의 네임서버가 실제 사용할 DNS 업체를 가리키는지 확인해.
5) EC2 보안 그룹에서 HTTP 80, HTTPS 443은 인터넷 접속을 허용하고, SSH 22는 네 관리 IP만 허용해. 3001·3306·3307은 공개하지 마.
6) 서버에서 getent ahostsv4 example.com 으로 DNS가 예상 IP를 가리키는지 확인해.
   기존 AAAA(IPv6) 레코드가 있으면 실제 이 서버로 연결되는지 함께 확인해. 다른 서버를 가리키면 접속이나 인증서 발급이 실패할 수 있어.
공식: https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-to-ec2-instance.html

2. DB 비밀번호를 정해 — 서버 SSH 터미널, 최초 설치 기준

AWS 콘솔의 로그인 비밀번호나 RDS 설정이 아니야. 이 프로젝트는 Compose의 MariaDB 컨테이너를 사용해.

cd /opt/geuncha

.env가 없을 때만:
cp .env.aws.example .env

기존 .env가 있으면 덮어쓰지 말고 수정해.
chmod 600 .env
nano .env

APP_ORIGIN=https://example.com
DB_NAME=geuncha
DB_USER=geuncha_app
DB_PASSWORD=첫번째_임의_비밀번호
DB_ROOT_PASSWORD=두번째_다른_임의_비밀번호

APP_ORIGIN 끝에 /를 붙이지 마. 도메인·포트·https가 실제 접속 주소와 같아야 해.
비밀번호는 openssl rand -hex 32 를 두 번 따로 실행해서 만든 서로 다른 값을 쓰면 돼. 예시 문자열 그대로 사용하지 마.
비밀번호를 프롬프트, 오류 기록, 소스 코드에 적지 마.
nano에서 Ctrl+O, Enter로 저장하고 Ctrl+X로 나와.

sudo docker compose config --quiet
sudo docker compose up -d --build
sudo docker compose ps
curl --fail http://127.0.0.1:3001/api/health

첫 시작 때 MariaDB 사용자와 DB가 생성되고, 앱이 마이그레이션을 실행해 테이블을 준비해.
실패하면 sudo docker compose logs --tail=100 app db 로 확인해. 공유할 로그에서 비밀값은 지워.

중요: 이미 DB 볼륨을 만든 뒤에는 .env의 DB 비밀번호만 고쳐도 MariaDB 계정 비밀번호가 바뀌지 않아.
기존 DB의 비밀번호 변경은 DB 계정 자체의 비밀번호와 앱 설정을 함께 바꾸는 별도 작업이야.
그 상황에서는 기존 DB를 보존하며 비밀번호를 변경하도록 요청해. 초기화나 docker compose down -v 로 해결하지 마.
공식: https://mariadb.com/docs/server/server-management/automated-mariadb-deployment-and-administration/docker-and-mariadb/mariadb-server-docker-official-image-environment-variables

3. HTTPS를 켜 — 서버 SSH 터미널

도메인 DNS와 앱의 로컬 health가 정상인 다음 진행해.
Nginx 설치와 설정:

sudo apt update
sudo apt install -y nginx
cd /opt/geuncha
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/geuncha
sudo nano /etc/nginx/sites-available/geuncha

server_name example.com; 부분을 실제 도메인으로 바꿔. proxy_pass는 http://127.0.0.1:3001 그대로 둬.
최초 설정일 때 링크 생성:
sudo ln -s /etc/nginx/sites-available/geuncha /etc/nginx/sites-enabled/geuncha

이미 같은 링크가 있으면 다시 생성하지 마.
sudo nginx -t
검사가 성공했을 때만:
sudo systemctl reload nginx

먼저 http://example.com 에서 앱 화면이 열리는지 확인해.
그 다음 Certbot을 설치하고 인증서를 발급해. 아래는 Certbot이 아직 없는 새 서버 기준이야.

sudo apt install -y snapd
sudo snap install --classic certbot
sudo ln -s /snap/bin/certbot /usr/local/bin/certbot
sudo certbot --nginx -d example.com
sudo certbot renew --dry-run

certbot 명령이 이미 설치되어 있거나 심볼릭 링크가 있으면 중복 설치·링크 생성 대신 기존 설치 상태부터 확인해.
진행 중 HTTP를 HTTPS로 보내는 설정을 적용하고, https://example.com 및 https://example.com/api/health 를 확인해.
HTTP로만 접속하면 운영용 보안 쿠키 때문에 로그인 유지에 문제가 생길 수 있어.
현재 TRUST_PROXY_HOPS=1은 Nginx 한 대를 거치는 구조용이야. 앞에 ALB·CDN을 추가하면 설정을 다시 검토해야 해.
공식: https://certbot.eff.org/instructions?os=snap&ws=nginx

4. 실제 인증을 연결해 — 업체 준비와 코드 개발이 모두 필요해

현재 상태:
apps/api/src/providers/index.ts에는 개발용과 미설정 공급자만 있어.
실제 인증 API 구현이나 API 키를 읽는 설정은 아직 없어.
문자 확인 코드를 생성하는 기존 코드도 실제 문자 전송 기능과 연결해야 해.
AWS에 업로드하거나 환경변수에 키를 추가하는 것만으로는 작동하지 않아.

진행 순서:
1) 어떤 인증이 필요한지 정해. 문자로 전화번호 소유를 확인하는 것과 전문 업체를 통한 실명 본인확인·운전면허 검증은 다른 기능이야.
2) 문자 서비스 또는 본인확인 업체에 가입하고 해당 서비스에서 요구하는 신청·운영 승인을 진행해.
3) 업체의 테스트 환경과 서버용 인증 정보를 준비해.
4) 서버의 인증 요청·전송·결과 확인 API를 구현하고, 우리 회원·예약과 결과를 연결해.
5) 인증 성공 여부는 업체 결과를 서버에서 검증한 뒤 저장해. 브라우저가 보내는 성공 표시만 신뢰하면 안 돼.
6) 코드 만료·오입력 횟수·재전송 제한·중복 요청·실패 처리를 확인해. 실제 휴대폰으로 성공과 실패를 각각 테스트해.
7) 테스트 완료 후 업체의 운영 자격과 운영 키로 전환해.

AWS 문자 서비스를 선택한다면:
AWS End User Messaging SMS에서 계정과 대상 국가의 발신 설정을 준비해.
새 계정은 샌드박스 제한이 있어. 검증된 수신 번호로 테스트한 뒤 일반 발송을 위한 샌드박스 해제를 진행해.
앱이 AWS API를 호출하도록 SDK와 코드를 추가해야 해. EC2에서는 가능하면 IAM 역할로 필요한 문자 발송 권한을 부여해.
이 서비스의 문자 발송만 붙여도 실명·면허 확인이 모두 해결되는 것은 아니야.
공식: https://docs.aws.amazon.com/sms-voice/latest/userguide/sandbox.html

5. 실제 결제를 연결해 — PG 업체 준비와 코드 개발이 모두 필요해

현재 상태:
PaymentProvider의 charge/refund는 실제 PG와 연결되어 있지 않아.
현재 인터페이스도 결제 식별자·주문·결제수단 등 선택한 PG가 요구하는 정보를 처리하도록 보완해야 해.
PROVIDER_MODE를 development로 바꾸면 해결되는 것이 아니야. production에서는 개발용 공급자 사용을 차단해.

진행 순서:
1) 사용할 PG와 결제 방식을 정해. 예: 주문마다 결제창을 여는 방식인지, 등록한 결제수단을 이용하는 방식인지.
2) PG 가입과 필요한 전자결제 신청을 진행하고 테스트 키를 발급받아.
3) PG 요구에 따라 도메인과 성공·실패 복귀 URL, 필요한 웹훅 주소를 설정해. 이 URL의 실제 처리 코드를 먼저 만들어야 해.
4) 앱 결제 화면과 서버 승인·조회·취소/환불 API를 구현해.
5) 서버에 저장한 예약 금액·주문번호·결제 상태를 PG 응답과 대조하고, 승인 결과를 확인한 뒤 결제 완료로 바꿔.
6) 중복 결제 방지, 시간 초과 후 조회·복구, 웹훅 중복·진위 검증, 전액·부분 환불 등 선택한 결제 방식에 필요한 흐름을 시험해.
7) 실제 영업 적용을 위한 업체 심사·계약과 운영 키 준비를 마친 뒤 운영 환경으로 전환해.

토스페이먼츠를 예로 들면 화면 SDK의 결제 요청만으로 끝나지 않고, 서버에서 결제 정보를 검증하고 승인 API를 호출해야 해.
공식 예시: https://docs.tosspayments.com/guides/v2/payment-widget/integration
이 안내는 토스페이먼츠를 사용하기로 확정했다는 뜻은 아니야. 업체가 정해져야 정확한 API와 키 이름을 확정할 수 있어.

서버 비밀키를 연결할 때:
- 업체별 서버 비밀키는 서버 .env 또는 별도 비밀 저장소에 둬. 브라우저 코드나 APK에 서버 비밀키를 넣지 마.
- 현재 Compose는 지정된 환경변수만 app 컨테이너에 전달해. 호스트 .env에 새 키만 적어서는 앱으로 자동 전달되지 않아.
- 선택한 업체에 맞는 환경변수 이름을 정한 다음 config.ts와 compose.yaml의 app.environment 또는 secrets 설정을 함께 추가해야 해.
- 인증·결제 구현이 완료되면 공급자 선택 방식과 운영 허용 검증도 함께 바꿔야 해.
- 코드를 반영한 뒤 sudo docker compose up -d --build 로 다시 배포하고 상태와 로그를 확인해.
Docker 환경변수 안내: https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/

6. 서버 Codex에 전달할 프롬프트 예시 — AI 작성

도메인:
내 도메인을 이 EC2에 연결하고 싶어. DNS가 맞는지 확인하고 Nginx와 APP_ORIGIN을 같은 주소로 맞춰 줘. 실제로 확인한 결과와 내가 콘솔에서 해야 할 일을 나눠서 알려 줘.

HTTPS:
도메인으로 HTTP 접속은 돼. 기존 Nginx 설정을 확인하고 HTTPS 인증서를 발급받는 걸 도와줘. 인증서 자동 갱신까지 확인하고 오류가 나면 원인과 해결 요청 프롬프트도 기록해 줘.

DB 최초 설정:
아직 DB를 처음 시작하기 전이야. 서로 다른 안전한 DB 비밀번호를 서버에 설정하는 걸 도와줘. 비밀번호는 채팅이나 기록에 남기지 말고, DB 연결이 되는지만 확인해 줘.

기존 DB 비밀번호 변경:
이미 DB를 사용 중이야. 데이터를 지우지 않고 DB 계정과 앱 접속 비밀번호를 함께 바꾸는 절차를 준비해 줘. 먼저 현재 연결과 백업 상태를 확인하고, 실패하면 복구할 수 있게 해 줘.

인증:
선택한 업체는 [업체 이름]이고 필요한 인증은 [문자인증/실명 본인확인/면허 검증]이야. 공식 테스트 API로 실제 연동을 구현해 줘. 서버에서 결과를 검증하고 성공·실패·만료·재전송을 테스트해 줘. 비밀키는 코드에 넣지 마.

결제:
선택한 PG는 [업체 이름]이고 결제 방식은 [결제창/등록 결제수단]이야. 현재 예약·결제·환불 코드에 테스트 API를 연결해 줘. 서버 금액 검증과 중복 결제 방지, 실패 복구와 환불까지 테스트하고 운영 전환에 필요한 일을 따로 적어 줘.
