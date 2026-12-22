-- Migration: Invitar usuarios creados sin mail (guests) y fusionar sus datos al aceptar
-- Fecha: 2026-12-22
-- Descripción:
--   1. Vincula invitaciones opcionalmente a un perfil invitado (guest_user_id)
--   2. Crea RPC invite_guest_member para asociar email y generar/actualizar invitación de un guest
--   3. Actualiza RPC accept_invitation para transferir gastos, splits y liquidaciones del guest al usuario real

-- ============================================
-- 1. COLUMNA guest_user_id EN group_invitations
-- ============================================
ALTER TABLE public.group_invitations
ADD COLUMN IF NOT EXISTS guest_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_group_invitations_guest_user_id
ON public.group_invitations(guest_user_id);

COMMENT ON COLUMN public.group_invitations.guest_user_id IS
  'Perfil invitado (sin mail) que será reemplazado y fusionado cuando el usuario acepte la invitación';

-- ============================================
-- 2. RPC: invite_guest_member
-- ============================================
CREATE OR REPLACE FUNCTION public.invite_guest_member(
  p_group_id uuid,
  p_guest_user_id uuid,
  p_email text
)
RETURNS public.group_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_clean_email text;
  v_existing_guest_inv public.group_invitations;
  v_existing_email_inv public.group_invitations;
  v_result public.group_invitations;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;

  -- Validar que quien invita sea miembro del grupo
  IF NOT public.user_is_member_of_group(p_group_id, v_caller_id) THEN
    RAISE EXCEPTION 'No eres miembro de este grupo';
  END IF;

  v_clean_email := lower(trim(coalesce(p_email, '')));
  IF v_clean_email = '' OR v_clean_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Email inválido';
  END IF;

  -- Validar que p_guest_user_id sea un invitado activo de este grupo
  IF NOT EXISTS (
    SELECT 1
    FROM public.group_members gm
    JOIN public.profiles p ON p.id = gm.user_id
    WHERE gm.group_id = p_group_id
      AND gm.user_id = p_guest_user_id
      AND (coalesce(p.is_guest, false) = true OR p.email IS NULL)
  ) THEN
    RAISE EXCEPTION 'El usuario seleccionado no es un invitado sin mail de este grupo';
  END IF;

  -- Evitar invitar un email que ya pertenece a un miembro real del mismo grupo
  IF EXISTS (
    SELECT 1
    FROM public.group_members gm
    JOIN public.profiles p ON p.id = gm.user_id
    WHERE gm.group_id = p_group_id
      AND p.email IS NOT NULL
      AND lower(trim(p.email)) = v_clean_email
  ) THEN
    RAISE EXCEPTION 'Este email ya pertenece a un miembro del grupo';
  END IF;

  -- Caso A: Ya existe una invitación pendiente para este guest en el grupo (reenvío o cambio de email)
  SELECT * INTO v_existing_guest_inv
  FROM public.group_invitations
  WHERE group_id = p_group_id
    AND guest_user_id = p_guest_user_id
    AND status = 'pending'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    -- Limpiar cualquier otra invitación pendiente duplicada al mismo destino antes de actualizar
    DELETE FROM public.group_invitations
    WHERE group_id = p_group_id
      AND lower(trim(invited_email)) = v_clean_email
      AND status = 'pending'
      AND id <> v_existing_guest_inv.id;

    UPDATE public.group_invitations
    SET invited_email = v_clean_email,
        invited_by = v_caller_id,
        token = gen_random_uuid(),
        created_at = now(),
        expires_at = now() + interval '7 days'
    WHERE id = v_existing_guest_inv.id
    RETURNING * INTO v_result;

    RETURN v_result;
  END IF;

  -- Caso B: Ya existe una invitación pendiente a ese email en el grupo -> vincularla al guest y renovar token
  SELECT * INTO v_existing_email_inv
  FROM public.group_invitations
  WHERE group_id = p_group_id
    AND lower(trim(invited_email)) = v_clean_email
    AND status = 'pending'
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.group_invitations
    SET invited_email = v_clean_email,
        invited_by = v_caller_id,
        guest_user_id = p_guest_user_id,
        token = gen_random_uuid(),
        created_at = now(),
        expires_at = now() + interval '7 days'
    WHERE id = v_existing_email_inv.id
    RETURNING * INTO v_result;

    RETURN v_result;
  END IF;

  -- Caso C: Crear nueva invitación vinculada al guest
  INSERT INTO public.group_invitations (
    group_id,
    invited_email,
    invited_by,
    status,
    guest_user_id
  )
  VALUES (
    p_group_id,
    v_clean_email,
    v_caller_id,
    'pending',
    p_guest_user_id
  )
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.invite_guest_member(uuid, uuid, text) TO authenticated;

COMMENT ON FUNCTION public.invite_guest_member(uuid, uuid, text) IS
  'Asocia un email a un usuario invitado sin mail creando o renovando su invitación al grupo';

-- ============================================
-- 3. RPC: accept_invitation (con fusión de guest)
-- ============================================
CREATE OR REPLACE FUNCTION public.accept_invitation(invitation_token uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invitation record;
  v_user_id uuid;
  v_user_email text;
  v_user_full_name text;
  v_guest_id uuid;
  v_guest_name text;
  v_merged_guest boolean := false;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'message', 'No autenticado');
  END IF;

  -- Obtener email y nombre del usuario autenticado
  SELECT email, full_name
  INTO v_user_email, v_user_full_name
  FROM public.profiles
  WHERE id = v_user_id;

  IF v_user_email IS NULL THEN
    RETURN json_build_object('success', false, 'message', 'Perfil no encontrado');
  END IF;

  -- Buscar invitación pendiente y vigente
  SELECT * INTO v_invitation
  FROM public.group_invitations
  WHERE token = invitation_token
    AND status = 'pending'
    AND expires_at > now();

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'message', 'Invitación no válida o expirada');
  END IF;

  -- Verificar coincidencia de email (case-insensitive)
  IF lower(trim(v_invitation.invited_email)) <> lower(trim(v_user_email)) THEN
    RETURN json_build_object('success', false, 'message', 'Esta invitación no es para tu email');
  END IF;

  -- Verificar que el usuario real no sea ya miembro del grupo
  IF EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = v_invitation.group_id
      AND user_id = v_user_id
  ) THEN
    RETURN json_build_object('success', false, 'message', 'Ya eres miembro de este grupo');
  END IF;

  -- Agregar al usuario autenticado como miembro del grupo
  INSERT INTO public.group_members (group_id, user_id)
  VALUES (v_invitation.group_id, v_user_id)
  ON CONFLICT DO NOTHING;

  -- Si la invitación estaba asociada a un usuario invitado (guest), migrar su historial
  v_guest_id := v_invitation.guest_user_id;
  IF v_guest_id IS NOT NULL AND v_guest_id <> v_user_id AND EXISTS (
    SELECT 1
    FROM public.group_members gm
    JOIN public.profiles p ON p.id = gm.user_id
    WHERE gm.group_id = v_invitation.group_id
      AND gm.user_id = v_guest_id
      AND (coalesce(p.is_guest, false) = true OR p.email IS NULL)
  ) THEN
    SELECT full_name INTO v_guest_name FROM public.profiles WHERE id = v_guest_id;

    -- Si el usuario recién registrado tiene su email como nombre por defecto, conservar el nombre del invitado
    IF v_guest_name IS NOT NULL AND trim(v_guest_name) <> '' AND (
      v_user_full_name IS NULL
      OR trim(v_user_full_name) = ''
      OR lower(trim(v_user_full_name)) = lower(trim(v_user_email))
    ) THEN
      UPDATE public.profiles
      SET full_name = v_guest_name
      WHERE id = v_user_id;
    END IF;

    -- 1) Migrar gastos pagados o auditados por el guest en este grupo
    UPDATE public.expenses
    SET paid_by = v_user_id
    WHERE group_id = v_invitation.group_id
      AND paid_by = v_guest_id;

    UPDATE public.expenses
    SET created_by = v_user_id
    WHERE group_id = v_invitation.group_id
      AND created_by = v_guest_id;

    UPDATE public.expenses
    SET updated_by = v_user_id
    WHERE group_id = v_invitation.group_id
      AND updated_by = v_guest_id;

    -- 2) Migrar divisiones de gastos (expense_splits) evitando colisiones de PK
    UPDATE public.expense_splits es_real
    SET amount = es_real.amount + es_guest.amount
    FROM public.expense_splits es_guest
    JOIN public.expenses e ON e.id = es_guest.expense_id
    WHERE e.group_id = v_invitation.group_id
      AND es_guest.user_id = v_guest_id
      AND es_real.expense_id = es_guest.expense_id
      AND es_real.user_id = v_user_id;

    DELETE FROM public.expense_splits es_guest
    USING public.expenses e
    WHERE e.id = es_guest.expense_id
      AND e.group_id = v_invitation.group_id
      AND es_guest.user_id = v_guest_id
      AND EXISTS (
        SELECT 1 FROM public.expense_splits es_real
        WHERE es_real.expense_id = es_guest.expense_id
          AND es_real.user_id = v_user_id
      );

    UPDATE public.expense_splits es
    SET user_id = v_user_id
    FROM public.expenses e
    WHERE e.id = es.expense_id
      AND e.group_id = v_invitation.group_id
      AND es.user_id = v_guest_id;

    -- 3) Migrar liquidaciones (settlements) y auditoría si existe
    UPDATE public.settlements
    SET from_user_id = v_user_id
    WHERE group_id = v_invitation.group_id
      AND from_user_id = v_guest_id;

    UPDATE public.settlements
    SET to_user_id = v_user_id
    WHERE group_id = v_invitation.group_id
      AND to_user_id = v_guest_id;

    IF to_regclass('public.settlement_audit') IS NOT NULL THEN
      EXECUTE 'UPDATE public.settlement_audit SET from_user_id = $1 WHERE group_id = $2 AND from_user_id = $3'
        USING v_user_id, v_invitation.group_id, v_guest_id;
      EXECUTE 'UPDATE public.settlement_audit SET to_user_id = $1 WHERE group_id = $2 AND to_user_id = $3'
        USING v_user_id, v_invitation.group_id, v_guest_id;
    END IF;

    -- 4) Quitar la membresía guest del grupo y limpiar perfil guest huérfano
    DELETE FROM public.group_members
    WHERE group_id = v_invitation.group_id
      AND user_id = v_guest_id;

    IF NOT EXISTS (
      SELECT 1 FROM public.group_members WHERE user_id = v_guest_id
    ) THEN
      DELETE FROM public.profiles
      WHERE id = v_guest_id
        AND coalesce(is_guest, false) = true;
    END IF;

    v_merged_guest := true;
  END IF;

  -- Evitar conflicto con unique(group_id, invited_email, status) si estuvo aceptado antes
  DELETE FROM public.group_invitations
  WHERE group_id = v_invitation.group_id
    AND lower(trim(invited_email)) = lower(trim(v_invitation.invited_email))
    AND status = 'accepted'
    AND id <> v_invitation.id;

  -- Marcar invitación como aceptada
  UPDATE public.group_invitations
  SET status = 'accepted',
      accepted_at = now()
  WHERE id = v_invitation.id;

  RETURN json_build_object(
    'success', true,
    'message', CASE
      WHEN v_merged_guest THEN 'Te uniste al grupo y tus gastos previos fueron asociados a tu cuenta'
      ELSE 'Te uniste al grupo exitosamente'
    END,
    'group_id', v_invitation.group_id,
    'merged_guest', v_merged_guest
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_invitation(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
