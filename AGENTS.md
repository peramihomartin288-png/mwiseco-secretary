# Mwiseco Engineering Workflow

## Purpose
Maintain the existing Mwiseco application safely. Secretary, Teacher, and the shared Supabase project are one system; review cross-app effects before changing shared contracts.

## Approved AI-assisted workflow
- Use Codex to plan, inspect, implement, and verify a clearly scoped task.
- Use Context7 to check current official documentation before changing React, Vite, TypeScript, Supabase JS, Supabase Edge Functions, or database behavior.
- Use Serena for symbol-level navigation and reference tracing when its MCP server is available.
- Use Understand-Anything to map the architecture when available; treat generated maps as aids, not as authoritative source code.
- Use Repomix for a compact, filtered repository overview when needed. Exclude secrets, environment files, build outputs, and user data.
- Use MarkItDown only to inspect supplied documents and office files; validate extracted spreadsheet data before importing it.

## Required workflow
1. Read this file and inspect the relevant code, tests, migrations, and recent history before editing.
2. State a short plan and identify which other app or Supabase functions may be affected.
3. Prefer the smallest targeted change. Do not add a dependency or copy an external repository into this codebase unless the task requires it.
4. Never expose secrets, service-role keys, PINs, session tokens, private student records, or production data in source code, logs, prompts, or generated repository bundles.
5. Do not change production database schema, RLS policies, Edge Function secrets, payment behavior, authentication, or deployed functions without a specific reviewed plan and explicit approval.
6. Keep changes on a reviewable branch or pull request when possible. Never force-push or overwrite unrelated work.
7. Run the available build, lint, and relevant tests. Report commands and results honestly; do not claim a check passed if it was not run.
8. Summarize changed files, risks, verification, and any remaining manual steps.

## Shared Supabase rules
- Use only the public/publishable client key in browser builds. Keep service-role/secret keys server-side in Edge Function secrets.
- Preserve server-side session validation and role checks. Do not assume that an endpoint is safe merely because a request is authenticated.
- Keep Row Level Security enabled on exposed tables and review policies for least privilege.
- Check current Supabase documentation before changing auth, RLS, SQL, Storage, Realtime, or Edge Functions.
- Treat the shared database and its student, teacher, result, timetable, communication, and payment data as production data.

## Secretary-specific rules
- Preserve the existing Secretary session flow and the `mwiseco-admin-api` proxy. Never fall back to direct browser INSERT, UPDATE, or DELETE when a Secretary session is missing.
- Preserve existing public-read allowlists and do not add tables to them without checking their RLS policies.
- Excel timetable/schedule data is the primary input when generating timetables. Do not silently replace the uploaded schedule with teacher-allocation assumptions.
- Keep timetable abbreviations and special-period rules already defined by the project. Avoid expanding compact subject labels without a user request.
- For Excel imports, validate workbook sheets, columns, stream/day/period values, duplicate slots, and subject labels before writing anything.
- Before changing shared timetable or results logic, inspect how the Teacher app and Supabase Edge Functions consume the same records.
