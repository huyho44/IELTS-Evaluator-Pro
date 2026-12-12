# Deploying the MVP with Docker Compose

`compose.mvp.yml` is independent of the dev Compose file. It uses its own database volume and never attaches to an existing local database. API, worker, and frontend run as separate containers; PostgreSQL is private on the internal network; and background jobs use PostgreSQL directly without Redis.

## Local Startup

Ensure Docker Desktop/Engine is running. From the repository root:

```powershell
if (-not (Test-Path -LiteralPath .env.mvp)) { Copy-Item .env.mvp.example .env.mvp }
# Set POSTGRES_PASSWORD and AUTH_TOKEN_SECRET to random values.
# Use URL-safe characters for POSTGRES_PASSWORD (embedded in DATABASE_URL).
docker compose --env-file .env.mvp -f compose.mvp.yml config --quiet
docker compose --env-file .env.mvp -f compose.mvp.yml up -d --build
docker compose --env-file .env.mvp -f compose.mvp.yml --profile tools run --rm seed
```

Open http://localhost:8080. Nginx serves the SPA and proxies `/api/` to the API on the same origin. `migrate` runs once before `api` and `worker` start; `frontend` waits for the `api` healthcheck.

Seeding is optional demo data and unsuitable for public production accounts sharing a common password. Set a unique `DEMO_PASSWORD` in `.env.mvp` for fresh demo databases. To seed an AI config automatically, set `DEMO_GRADING_PROVIDER=OPENAI` and `DEMO_GRADING_MODEL=<enabled-model>` beforehand (server-side `.env.mvp` only), or configure it later in the Admin UI.

## Enabling HTTPS with a Domain

Point your domain DNS to the server and open ports 80/443. Set `SITE_DOMAIN=your-domain.example` in `.env.mvp` (port 8080 remains bound to loopback by default), then run:

```powershell
docker compose --env-file .env.mvp -f compose.mvp.yml --profile https up -d --build
```

Caddy proxies the frontend and manages TLS certificates in its volume. Do not use `.example` domains for real certificates, and never expose PostgreSQL or pgAdmin publicly.

## Azure Demo

Live demo: **https://ielts-hcmut.indiasouthcentral.cloudapp.azure.com** on an Azure for Students VM ($100 credit, no credit card required).

| Item | Value |
|---|---|
| VM | `Standard_B2als_v2` (2 vCPU, 4 GiB), Ubuntu Server 24.04 LTS x64, 30 GiB Standard SSD, 2 GiB swap |
| Region | India South Central, resource group `ielts-rg2` |
| Access | SSH key (`azureuser`); NSG allows only ports 22, 80, 443 |
| Domain | Free Static Public IP DNS label: `<label>.<region>.cloudapp.azure.com` |
| AI | Provider `OPENAI`, model `gpt-6.2-sol`, rubric `DEMO_WRITING_CLINIC_TASK2` v1 |
| Email | Gmail SMTP on port 465 with a shared team App Password |

### Region Selection

The Azure region must satisfy three constraints:

1. **Allowed by subscription policy:** Azure for Students restricts regions (`RequestDisallowedByAzure` otherwise). Allowed regions here: `eastasia`, `indiasouthcentral`, `indonesiacentral`, `japaneast`, `uaenorth`.
2. **2 vCPU / 4 GiB SKU availability:** As of 06/12/2026, B2 sizes were restricted in `indonesiacentral`.
3. **OpenAI support:** `eastasia` (Hong Kong) is blocked by OpenAI (`unsupported_country_region_territory`); the stack runs there, but live AI calls fail. Do not bypass region blocks with proxies/VPNs.

In Azure Cloud Shell (Bash), list allowed regions and available B2 SKUs (`0` = unrestricted):

```bash
REGIONS=$(az policy assignment list --disable-scope-strict-match \
  --query "[].parameters.listOfAllowedLocations.value[]" -o tsv | sort -u)
for r in $REGIONS; do
  echo "== $r"
  az vm list-skus -l $r --resource-type virtualMachines \
    --query "[?contains(['Standard_B2als_v2','Standard_B2as_v2','Standard_B2s','Standard_B2s_v2'], name)].[name, length(restrictions)]" -o tsv
done
```

### Setup Steps

1. **Create VM:** Azure Portal → Virtual machines → Create with the table specs above, SSH key auth, ports 22/80/443 open, Standard SSD, and *Delete with VM* enabled. **Disable auto-shutdown** so the server stays up overnight.
2. **Domain:** Open Public IP → Configuration, set Assignment to Static, and enter a DNS name label.
3. **Verify OpenAI before installing:** From the VM, call `POST https://api.openai.com/v1/responses` with your model and `text.format` (`json_schema`). Confirm `status: completed`; recreate in another region if blocked.
4. **Docker & swap:**

   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker $USER   # log out and SSH back in
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```

   Do not enable `ufw`; Azure NSG already filters ports and `ufw` can lock out SSH.
5. **Code & `.env.mvp`:**

   ```bash
   git clone https://github.com/huyho44/IELTS-Evaluator-Pro.git && cd IELTS-Evaluator-Pro
   cp .env.mvp.example .env.mvp
   sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env.mvp
   sed -i "s/^AUTH_TOKEN_SECRET=.*/AUTH_TOKEN_SECRET=$(openssl rand -hex 32)/" .env.mvp
   nano .env.mvp
   ```

   Set `SITE_DOMAIN`, `APP_BASE_URL=https://<domain>`, `DEMO_PASSWORD` (at least 8 chars, no `$` or `#`), `OPENAI_API_KEY`, and `SMTP_USER`/`SMTP_PASS`/`MAIL_FROM`. Keep `FRONTEND_BIND=127.0.0.1` and validate with `docker compose --env-file .env.mvp -f compose.mvp.yml config --quiet`.
6. **Start:** Run `--profile https up -d --build` (initial build takes 5–10 min), then run `seed` once. Verify `certificate obtained successfully` in `https` logs.
7. **Configure AI:** Sign in as Admin → Grading setup → **Set up AI** on the Writing rubric (`OpenAI Responses`, model ID, prompt code). Future updates via **Change** create a new config with an incremented prompt version.
8. **Smoke test:** Sign in across all 3 roles. Submit a Reading quiz (2/2 auto-graded) and Writing essay (AI feedback + review queue). Register with a real email to test Forgot password.

### Cost

A `B2als_v2` VM with disk and IP costs ~$35–45/month ($100 credit covers ~2–3 months). Set a Cost Management budget alert and check balance at `microsoftazuresponsorships.com/Balance`. Delete the resource group after the course ends to stop all charges.

## Operations, Updates, and Backups

On Linux VMs, use `curl` instead of `curl.exe` and include `--profile https` on `up -d --build` after `git pull` (do not re-run `seed`).

```powershell
docker compose --env-file .env.mvp -f compose.mvp.yml ps
docker compose --env-file .env.mvp -f compose.mvp.yml logs --tail 100 api worker migrate
curl.exe http://localhost:8080/api/health
```

To add the 4 optional IELTS content courses after initial seeding (`--build` ensures the latest seed code; safe to re-run):

```powershell
docker compose --env-file .env.mvp -f compose.mvp.yml --profile tools run --rm --build seed npm run db:seed:content
```

Monitor queued/running/failed jobs and provider errors from **Grading reports**. Changing provider keys requires recreating both `api` and `worker`.

Manual database dump (`cmd /c` avoids PowerShell byte-encoding corruption on custom dumps):

```powershell
cmd /c "docker compose --env-file .env.mvp -f compose.mvp.yml exec -T postgres pg_dump -U ielts -d ielts_db -Fc > ielts-backup.dump"
```

Instructor-uploaded PDF/audio files live in the `mvp_files` volume (not in the DB dump). Back them up alongside the dump:

```bash
docker compose --env-file .env.mvp -f compose.mvp.yml exec -T api tar -czf - -C /app/storage/files . > ielts-files.tar.gz
```

### Automated VM Backups

[backup.sh](../../deployment/backup.sh) runs via cron at 02:00 ICT (19:00 UTC), saving DB dumps and uploaded files into `~/ielts-backup/data/<utc-timestamp>/` (retaining 7 snapshots with hard links for unchanged files). It aborts with `FAILED` without deleting old backups if free disk space drops below 2 GB. Local VM snapshots do not replace off-site backups.

Install or update on the VM:

```bash
mkdir -p -m 700 ~/ielts-backup
install -m 700 ~/IELTS-Evaluator-Pro/deployment/backup.sh ~/ielts-backup/backup.sh
(crontab -l 2>/dev/null | grep -v ielts-backup; echo '0 19 * * * $HOME/ielts-backup/backup.sh >> $HOME/ielts-backup/backup.log 2>&1') | crontab -
```

Run immediately via `~/ielts-backup/backup.sh` and inspect logs with `tail ~/ielts-backup/backup.log`.

Test restore into a disposable PostgreSQL container without touching production:

```bash
BACKUP=$(ls -d ~/ielts-backup/data/20* | tail -1)
docker run -d --name restore_test -e POSTGRES_USER=ielts -e POSTGRES_PASSWORD=temporary -e POSTGRES_DB=ielts_db pgvector/pgvector:pg16
sleep 15
docker exec -i restore_test pg_restore -U ielts -d ielts_db --no-owner --exit-on-error < "$BACKUP/database.dump"
docker exec restore_test psql -U ielts -d ielts_db -c 'select count(*) from "APP_USER"'
docker rm -f -v restore_test
```

Never run `down -v` when preserving data (it deletes both database and uploaded file volumes). Rolling back images does not roll back schema migrations.

## Verification Log

- **06/12/2026 (Windows Docker Desktop):** Built all images, ran migrations on a clean DB, seeded, and passed `MVP_API_URL=http://localhost:8080/api` smoke checks and worker Reading auto-grading.
- **06/12/2026 (Azure VM, India South Central):** Verified Caddy Let's Encrypt TLS, 3-role login, live OpenAI `gpt-6.2-sol` Writing grading, and Gmail SMTP password-reset delivery.
- **12/12/2026 (Backup Restore):** Restored VM backup into a temporary PostgreSQL container; all 76 tables matched production row counts.
- **Not yet tested:** In-place restore overwriting a live production DB, and ARM64 VM deployment.
