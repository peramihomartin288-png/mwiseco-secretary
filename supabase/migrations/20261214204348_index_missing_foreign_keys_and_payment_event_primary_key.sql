-- Add indexes for foreign-key columns used by joins and parent-row
-- updates/deletes. All affected tables are currently small; these indexes
-- avoid repeated child-table scans as records grow.
CREATE INDEX IF NOT EXISTS academic_assessments_created_by_idx
  ON public.academic_assessments (created_by);
CREATE INDEX IF NOT EXISTS academic_lesson_plans_created_by_idx
  ON public.academic_lesson_plans (created_by);
CREATE INDEX IF NOT EXISTS academic_notices_created_by_idx
  ON public.academic_notices (created_by);
CREATE INDEX IF NOT EXISTS academic_resources_uploaded_by_idx
  ON public.academic_resources (uploaded_by);
CREATE INDEX IF NOT EXISTS academic_subject_groups_created_by_idx
  ON public.academic_subject_groups (created_by);
CREATE INDEX IF NOT EXISTS academic_subject_groups_subject_idx
  ON public.academic_subject_groups (subject_id);
CREATE INDEX IF NOT EXISTS chat_conversations_created_by_idx
  ON public.chat_conversations (created_by);
CREATE INDEX IF NOT EXISTS chat_conversations_group_subject_idx
  ON public.chat_conversations (group_subject_id);
CREATE INDEX IF NOT EXISTS chat_message_reactions_profile_idx
  ON public.chat_message_reactions (profile_id);
CREATE INDEX IF NOT EXISTS chat_messages_forwarded_from_idx
  ON public.chat_messages (forwarded_from_id);
CREATE INDEX IF NOT EXISTS chat_messages_reply_to_idx
  ON public.chat_messages (reply_to_id);
CREATE INDEX IF NOT EXISTS chat_messages_sender_profile_idx
  ON public.chat_messages (sender_profile_id);
CREATE INDEX IF NOT EXISTS chat_pinned_messages_message_idx
  ON public.chat_pinned_messages (message_id);
CREATE INDEX IF NOT EXISTS chat_pinned_messages_pinned_by_idx
  ON public.chat_pinned_messages (pinned_by);
CREATE INDEX IF NOT EXISTS payment_orders_plan_code_idx
  ON public.payment_orders (plan_code);
CREATE INDEX IF NOT EXISTS payment_orders_subscriber_idx
  ON public.payment_orders (subscriber_id);
CREATE INDEX IF NOT EXISTS payment_subscriptions_plan_code_idx
  ON public.payment_subscriptions (plan_code);
CREATE INDEX IF NOT EXISTS peramiho_school_result_audit_result_idx
  ON public.peramiho_school_result_audit (result_id);
CREATE INDEX IF NOT EXISTS staff_messages_sender_profile_idx
  ON public.staff_messages (sender_profile_id);
CREATE INDEX IF NOT EXISTS student_form_history_form_idx
  ON public.student_form_history (form_id);
CREATE INDEX IF NOT EXISTS student_subjects_import_batch_idx
  ON public.student_subjects (import_batch_id);

-- The existing unique (provider, event_id) key already guarantees uniqueness.
-- Promote that natural idempotency key to the table's primary key.
ALTER TABLE public.payment_webhook_events
  DROP CONSTRAINT IF EXISTS payment_webhook_events_provider_event_key;
ALTER TABLE public.payment_webhook_events
  ADD CONSTRAINT payment_webhook_events_pkey PRIMARY KEY (provider, event_id);
