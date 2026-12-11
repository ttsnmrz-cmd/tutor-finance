# Full-app local staging database bootstrap (#301)

Phase 2, database only, following the owner's successful inventory (#317). The previous QA schema is incomplete, RLS is absent on two core tables and cron launch is on. Do not reuse its volumes, network, data or credentials.

Download the reviewed Start-FullStagingDatabase.ps1 script and run in Windows PowerShell with Docker Desktop running. No Node/Git/pnpm needed. It uses the already installed PostgreSQL image, generates a synthetic secret in a dedicated user-local folder, and starts only the separately named pp-full-staging database. No published ports, internal Docker network, separate persistent named volume, cron launch off. Never prints credentials or reads production. Re-running preserves the configuration and volume, refuses collisions and unexpected settings. No pull, reset, SQL migration or schema import. The existing QA project remains untouched.

Do not share local.env. Do not add a gateway or load any schema until the owner reports PASS. The script has not been run on Windows in this PR. An internal Docker network and read-only safety query are initial gates, not full proof of application egress isolation. A reviewed schema-only artifact and synthetic account creation, isolated gateway, auth/storage/realtime and full-app smoke tests remain separate phases. Any safety gate failure is a blocker; do not bypass it.
