ALTER TABLE public.peramiho_action_approvals
  DROP CONSTRAINT IF EXISTS peramiho_action_approvals_operation_check;

ALTER TABLE public.peramiho_action_approvals
  ADD CONSTRAINT peramiho_action_approvals_operation_check
  CHECK (operation IN ('insert', 'update', 'delete'));
