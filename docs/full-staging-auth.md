# Local Auth bootstrap (#301)

Run Start-FullStagingAuth.ps1 after the approved empty public schema restore (48 tables and core RLS). The script uses the already installed GoTrue image and the existing separate pp-full-staging project. It checks the local Docker Desktop context, database isolation and schema, network peers, and starts only the Auth service with an internal network and loopback port 55591. It generates a synthetic JWT secret in auth.env and changes only the staging auth database role password. Self-service signup and external providers are disabled. No actual user account is seeded by this phase.

The loopback port is temporary for health and synthetic login tests; the final UI requires a reviewed local gateway and network restrictions. No production credentials or network access are required. Do not share local.env or auth.env. Windows execution and genuine login verification are pending; health success alone is not full-app acceptance.
