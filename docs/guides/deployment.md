# Triển khai MVP bằng Docker Compose

`compose.mvp.yml` độc lập với Compose phát triển cũ. Nó dùng volume database riêng, không tự gắn vào database local đang có dữ liệu. API, worker và frontend chạy riêng; PostgreSQL không publish cổng ra host. Queue/outbox dùng PostgreSQL bền vững, không yêu cầu Redis.

## Khởi động local

Docker Desktop/Engine phải đang chạy. Tại repo root:

```powershell
if (-not (Test-Path -LiteralPath .env.mvp)) { Copy-Item .env.mvp.example .env.mvp }
# Sửa POSTGRES_PASSWORD và AUTH_TOKEN_SECRET bằng chuỗi ngẫu nhiên riêng.
# Dùng ký tự URL-safe cho POSTGRES_PASSWORD vì được ghép trong DATABASE_URL.
docker compose --env-file .env.mvp -f compose.mvp.yml config --quiet
docker compose --env-file .env.mvp -f compose.mvp.yml up -d --build
docker compose --env-file .env.mvp -f compose.mvp.yml --profile tools run --rm seed
```

Mở http://localhost:8080. Nginx phục vụ SPA và chuyển `/api/` đến API cùng origin. Migration chạy bằng service riêng, API/worker chờ migration thành công. API dùng healthcheck kết nối database; frontend chờ API sẵn sàng.

Seed là dữ liệu demo tùy chọn, không phù hợp cho tài khoản production công khai dùng chung password. Với database mới dùng demo, đặt `DEMO_PASSWORD` riêng trong `.env.mvp`. Để tạo dữ liệu mẫu có AI config, đặt `DEMO_GRADING_PROVIDER=OPENAI` và `DEMO_GRADING_MODEL=<model đã được cấp quyền>` trước seed. Chỉ đặt key ở `.env.mvp`, không ghi vào Compose hay frontend. Có thể cấu hình prompt/model bằng trang Admin thay cho tùy chọn seed.

## Bật HTTPS với domain

Trỏ DNS domain vào server và mở cổng 80/443. Đặt `SITE_DOMAIN=domain-thuc-te.example` trong `.env.mvp`. Frontend cổng 8080 mặc định chỉ bind loopback. Sau đó:

```powershell
docker compose --env-file .env.mvp -f compose.mvp.yml --profile https up -d --build
```

Caddy proxy frontend và quản lý certificate trong volume. Không dùng domain `.example` trong template để yêu cầu certificate thật. Không đưa PostgreSQL hoặc pgAdmin ra public.

## Bản demo trên Azure

Bản demo chạy tại **https://ielts-hcmut.indiasouthcentral.cloudapp.azure.com** trên một VM Azure for Students (credit $100, không cần thẻ). GitHub Student Pack hiện không còn credit DigitalOcean.

| Mục | Giá trị |
|---|---|
| VM | `Standard_B2als_v2` (2 vCPU, 4 GiB), Ubuntu Server 24.04 LTS x64, Standard SSD 30 GiB, swap 2 GiB |
| Region | India South Central, resource group `ielts-rg2` |
| Truy cập | SSH key, user `azureuser`; NSG chỉ mở 22, 80, 443 |
| Domain | DNS name label miễn phí của Public IP (Static): `<label>.<region>.cloudapp.azure.com` |
| AI | Provider `OPENAI`, model `gpt-6.2-sol`, rubric `DEMO_WRITING_CLINIC_TASK2` v1 |
| Email | Gmail SMTP cổng 465 với App Password của tài khoản nhóm |

### Chọn region

Region phải thỏa đồng thời ba điều kiện:

1. **Được policy của subscription cho phép.** Azure for Students chỉ cho một số region; region khác báo `RequestDisallowedByAzure`. Subscription của nhóm cho phép `eastasia`, `indiasouthcentral`, `indonesiacentral`, `japaneast`, `uaenorth`.
2. **Còn size 2 vCPU/4 GiB.** Ngày 06/12/2026, các size B2 bị giới hạn ở `indonesiacentral`.
3. **OpenAI hỗ trợ.** `eastasia` là Hồng Kông. OpenAI chặn mọi request từ đây với lỗi `unsupported_country_region_territory`, nên toàn bộ stack chạy được nhưng không chấm AI được. Không vượt chặn bằng proxy/VPN vì vi phạm điều khoản của OpenAI.

Trong Cloud Shell (Bash), lệnh sau liệt kê region được phép và trạng thái size (`0` = dùng được):

```bash
REGIONS=$(az policy assignment list --disable-scope-strict-match \
  --query "[].parameters.listOfAllowedLocations.value[]" -o tsv | sort -u)
for r in $REGIONS; do
  echo "== $r"
  az vm list-skus -l $r --resource-type virtualMachines \
    --query "[?contains(['Standard_B2als_v2','Standard_B2as_v2','Standard_B2s','Standard_B2s_v2'], name)].[name, length(restrictions)]" -o tsv
done
```

### Các bước

1. **Tạo VM:** Portal → Virtual machines → Create. Chọn image, size và region như bảng trên; Authentication là SSH public key; mở inbound port 22, 80, 443; OS disk Standard SSD; bật *Delete with VM* cho disk, public IP và NIC. **Tắt auto-shutdown**, nếu không web sẽ ngừng chạy vào ban đêm.
2. **Domain:** mở Public IP của VM → Configuration, đặt Assignment là Static và điền DNS name label.
3. **Kiểm tra OpenAI trước khi cài đặt.** Từ VM, gọi `POST https://api.openai.com/v1/responses` với model đã chọn và `text.format` kiểu `json_schema`. Kết quả phải có `status: completed`; nếu báo lỗi region thì tạo lại VM ở region khác.
4. **Docker và swap:**

   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker $USER   # đăng xuất rồi SSH lại
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```

   Không bật `ufw`: NSG của Azure đã lọc cổng, bật thêm ufw dễ tự khóa SSH.
5. **Code và `.env.mvp`:**

   ```bash
   git clone https://github.com/huyho44/IELTS-Evaluator-Pro.git && cd IELTS-Evaluator-Pro
   cp .env.mvp.example .env.mvp
   sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env.mvp
   sed -i "s/^AUTH_TOKEN_SECRET=.*/AUTH_TOKEN_SECRET=$(openssl rand -hex 32)/" .env.mvp
   nano .env.mvp
   ```

   Trong `nano`, đặt `SITE_DOMAIN`, `APP_BASE_URL=https://<domain>`, `DEMO_PASSWORD` (ít nhất 8 ký tự, không chứa `$` hoặc `#`), `OPENAI_API_KEY` và `SMTP_USER`/`SMTP_PASS`/`MAIL_FROM`. Giữ `FRONTEND_BIND=127.0.0.1`. Kiểm tra bằng `docker compose --env-file .env.mvp -f compose.mvp.yml config --quiet`.
6. **Chạy:** dùng lệnh `--profile https up -d --build` ở trên, rồi chạy seed một lần. Lần build đầu mất khoảng 5–10 phút. Log của service `https` phải có `certificate obtained successfully`.
7. **Cấu hình AI:** đăng nhập admin → Grading setup → bấm **Set up AI** ở rubric Writing. Chọn provider `OpenAI Responses`, model ID và mã prompt. Đổi model hoặc prompt bằng nút **Change**: hệ thống lưu config mới với prompt version kế tiếp và dùng nó cho các bài nộp sau.
8. **Kiểm tra:** đăng nhập ba vai trò. Student nộp bài Reading (worker chấm 2/2) và bài Writing (có phản hồi AI, bài vào Review queue của giảng viên). Đăng ký một tài khoản bằng email thật để thử Forgot password.

### Chi phí

B2als_v2 cùng disk và IP tốn khoảng $35–45/tháng, nên $100 credit đủ dùng 2–3 tháng. Đặt budget alert trong Cost Management và xem số dư tại microsoftazuresponsorships.com/Balance. Hết credit, subscription bị tắt chứ không trừ tiền. Không Stop VM trong thời gian chấm điểm. Sau khi kết thúc môn học, xóa resource group để dừng mọi chi phí.

## Kiểm tra và cập nhật

Trên VM (Linux) dùng `curl` thay cho `curl.exe` và thêm `--profile https` khi cập nhật. Cập nhật code bằng `git pull` rồi chạy lại lệnh `up -d --build`; seed không cần chạy lại.

```powershell
docker compose --env-file .env.mvp -f compose.mvp.yml ps
docker compose --env-file .env.mvp -f compose.mvp.yml logs --tail 100 api worker migrate
curl.exe http://localhost:8080/api/health
```

Thêm 4 khóa IELTS có sẵn nội dung (xem README, mục Nội dung khóa học) sau khi đã seed: `--build` để image `seed` có code mới nhất. Script bỏ qua khóa đã có và không tạo tài khoản. Backup database trước khi chạy trên production.

```powershell
docker compose --env-file .env.mvp -f compose.mvp.yml --profile tools run --rm --build seed npm run db:seed:content
```

Mở Grading operations từ Dashboard để kiểm tra queued/running/failed, review và provider errors theo quyền. Đổi provider keys phải recreate worker/API, không chỉ frontend. Thay model/prompt tạo config mới để giữ lịch sử.

Backup database trước migration nâng cấp. Lệnh ví dụ dưới đây ghi dump qua `cmd /c` để PowerShell cũ không chuyển đổi byte của custom-format dump:

```powershell
cmd /c "docker compose --env-file .env.mvp -f compose.mvp.yml exec -T postgres pg_dump -U ielts -d ielts_db -Fc > ielts-backup.dump"
```

File PDF và audio do instructor upload nằm trong volume `mvp_files`, không nằm trong bản dump trên. Backup cùng lúc với database (chạy trên VM, tạo `ielts-files.tar.gz` trong thư mục hiện tại):

```bash
docker compose --env-file .env.mvp -f compose.mvp.yml exec -T api tar -czf - -C /app/storage/files . > ielts-files.tar.gz
```

### Backup tự động trên VM

Script [backup.sh](../../deployment/backup.sh) chạy bằng cron lúc 02:00 giờ Việt Nam (19:00 UTC), backup database và file đã upload vào `~/ielts-backup/data/<thời gian UTC>/`, giữ 7 bản gần nhất. File không đổi giữa các bản là hard link nên chỉ chiếm chỗ một lần. Nếu ổ đĩa còn dưới 2 GB, script dừng và ghi `FAILED`, không xóa bản cũ. Các bản này nằm trên cùng VM nên không thay được một bản lưu ở nơi khác.

Cài hoặc cập nhật trên VM:

```bash
mkdir -p -m 700 ~/ielts-backup
install -m 700 ~/IELTS-Evaluator-Pro/deployment/backup.sh ~/ielts-backup/backup.sh
(crontab -l 2>/dev/null | grep -v ielts-backup; echo '0 19 * * * $HOME/ielts-backup/backup.sh >> $HOME/ielts-backup/backup.log 2>&1') | crontab -
```

Chạy ngay một bản bằng `~/ielts-backup/backup.sh`; xem kết quả các đêm bằng `tail ~/ielts-backup/backup.log`.

Thử restore vào một PostgreSQL tạm, không đụng database thật:

```bash
BACKUP=$(ls -d ~/ielts-backup/data/20* | tail -1)
docker run -d --name restore_test -e POSTGRES_USER=ielts -e POSTGRES_PASSWORD=temporary -e POSTGRES_DB=ielts_db pgvector/pgvector:pg16
sleep 15
docker exec -i restore_test pg_restore -U ielts -d ielts_db --no-owner --exit-on-error < "$BACKUP/database.dump"
docker exec restore_test psql -U ielts -d ielts_db -c 'select count(*) from "APP_USER"'
docker rm -f -v restore_test
```

Kiểm tra khả năng restore vào database riêng trước khi dùng bản backup cho vận hành. Không chạy `down -v` khi cần giữ dữ liệu (lệnh này xóa cả database lẫn file đã upload). Rollback image không tự rollback schema. Đối với database đã tồn tại từ phiên bản cũ, đọc lịch sử migration và lập kế hoạch chuyển dữ liệu riêng; migration `newdatabase` trong repo có thao tác drop bảng của prototype cũ.

## Đã và chưa kiểm chứng

Ngày 06/12/2026, trên Docker Desktop (Windows), đã build đủ image và chạy migrate trên database trống. Seed, smoke test API qua nginx (`MVP_API_URL=http://localhost:8080/api`) và bài Reading do worker chấm đều chạy thành công.

Cùng ngày, trên VM Azure (India South Central), đã kiểm tra: Caddy cấp certificate Let's Encrypt, đăng nhập ba vai trò, chấm Writing bằng OpenAI `gpt-6.2-sol` và gửi email đặt lại mật khẩu qua Gmail SMTP.

Ngày 12/12/2026, đã restore bản backup của VM vào PostgreSQL tạm: 76 bảng, số dòng từng bảng khớp với database đang chạy.

Chưa kiểm tra: restore đè lên database đang vận hành và chạy trên size ARM.
