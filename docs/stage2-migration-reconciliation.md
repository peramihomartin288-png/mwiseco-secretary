# Stage 2 — migration reconciliation

- Production project: `noenzruyiqlgymherpww`
- Production migration records captured read-only: 87
- Canonical SQL files restored from the live `supabase_migrations.schema_migrations.statements` records.
- Current noncanonical migration files preserved under `supabase/migrations_archive/`; none discarded.
- Two un-applied security migrations remain active: profile/table maintenance restriction and sequence update restriction.
- Additional forward migrations capture untracked database objects, restrict registration-map/backup grants and restore missing Peramiho result-approval audit RPCs.
- No production DDL was executed by this GitHub reconciliation change.

## Findings
1. Live history contains 87 ordered migration versions through `20261212044431`.
2. Repository had 21 SQL files that did not all match the production migration timeline exactly.
3. Several were older definitions or used a different version prefix than the applied migration.
4. Some SQL Editor/manual objects were absent from the migration history and are now represented by a forward-only migration based on live catalog definitions.
5. The old Peramiho approval migration had three identical rollback-function copies and repeated grants; the new migration contains one copy of each.
