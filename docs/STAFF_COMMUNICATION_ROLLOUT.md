# Secretary–Teacher Communication rollout

## Included in this branch

- staff_messages for authenticated staff-to-staff conversations.
- staff_notifications for teacher and Secretary notifications.
- staff_push_subscriptions for browser push endpoints.
- Teacher task-assignment trigger that creates an in-app notification.
- staff-communication Edge Function source for Secretary actions.
- Updated teacher-api source for Teacher messages, completion notifications and push subscriptions.
- Service-worker push display and click-through behavior in both apps.

## Required Supabase migration

Apply supabase/migrations/20261113170000_staff_communication_push.sql to project noenzruyiqlgymherpww. The migration is additive and does not delete or rewrite existing school records. It keeps the new tables inaccessible to anon and authenticated; the Edge Functions use the service role after validating the existing Secretary or Teacher session.

## Required Edge Function deployments

1. Deploy staff-communication from this repository.
2. Deploy the updated teacher-api from the Teacher repository.
3. Keep custom-session validation. These functions use verify_jwt=false only because each function validates its own session token. Never expose the service-role key in either frontend.

## VAPID configuration

Generate a new VAPID key pair. The private key previously pasted into chat should be treated as exposed and must not be reused.

Add these Supabase Edge Function secrets:
- VAPID_SUBJECT: mailto:school-approved-contact@example.org (replace with the school's approved contact)
- VAPID_PUBLIC_KEY: newly generated public key
- VAPID_PRIVATE_KEY: newly generated private key

Set VITE_VAPID_PUBLIC_KEY to the matching public key in both Cloudflare Pages projects (Secretary and Teacher), then rebuild/redeploy both frontends. The private key must never be placed in GitHub or a VITE_ variable.

## Smoke tests before merging

- Confirm Secretary login, Teacher PIN login and logout still work.
- Assign a subject and confirm the Teacher sees the in-app assignment notification.
- Send a message in each direction and confirm it appears in both systems.
- Mark incoming messages and notifications as read.
- Subscribe both browsers to Push and test a new message plus a completed-subject event.
- Confirm expired sessions cannot list or send messages.
- Confirm RLS blocks direct browser access to the three new tables.
- Build both frontends and deploy Edge Functions before merging to main.

No production database migration or Edge Function deployment has been performed by this branch preparation.