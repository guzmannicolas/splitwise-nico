import { GroupService } from './GroupService'
import { SupabaseEdgeEmailProvider } from './EmailProvider'
import { inviteSchema, inviteGuestSchema, validateSchema } from '../validation/schemas'

export interface InvitationResult {
  ok: boolean
  message: string
  manualLink?: string
  emailSent?: boolean
  token?: string
}

export class InvitationService {
  private emailProvider = new SupabaseEdgeEmailProvider()

  async invite(groupId: string, email: string, invitedByUserId: string, siteUrl: string, inviterDisplayName?: string, groupName?: string): Promise<InvitationResult> {
    // 0. Validar datos con Zod
    const validation = validateSchema(inviteSchema, { email, group_id: groupId, invited_by: invitedByUserId })
    if (!validation.success) {
      return { ok: false, message: validation.errors.join(', ') }
    }

    // 1. Crear registro de invitación en BD
    const { data: invitation, error } = await GroupService.inviteMember(groupId, validation.data.email, invitedByUserId)
    if (error) {
      return { ok: false, message: 'Error al crear invitación: ' + (error.message || 'Desconocido') }
    }

    const token: string | undefined = invitation?.token
    if (!token) {
      return { ok: false, message: 'Invitación creada sin token. Revisa trigger/generación.' }
    }

    // 2. Construir payload email
    const payload = {
      invitedEmail: validation.data.email,
      invitedByName: inviterDisplayName || 'Alguien',
      groupName: groupName || 'un grupo',
      token,
      siteUrl,
    }

    // 3. Enviar email
    const result = await this.emailProvider.sendInvitation(payload)
    if (!result.success) {
      const manualLink = `${siteUrl}/accept-invite?token=${token}`
      return { ok: true, message: 'Invitación creada, pero falló el envío de email', manualLink, emailSent: false, token }
    }

    return { ok: true, message: 'Invitación enviada correctamente', emailSent: true, token }
  }

  /**
   * Asocia un email a un usuario creado sin mail (guest) y le envía la invitación
   */
  async inviteGuest(
    groupId: string,
    guestUserId: string,
    email: string,
    invitedByUserId: string,
    siteUrl: string,
    inviterDisplayName?: string,
    groupName?: string
  ): Promise<InvitationResult> {
    const cleanEmail = email.trim().toLowerCase()

    // 0. Validar datos con Zod
    const validation = validateSchema(inviteGuestSchema, {
      email: cleanEmail,
      group_id: groupId,
      guest_user_id: guestUserId,
      invited_by: invitedByUserId
    })
    if (!validation.success) {
      return { ok: false, message: validation.errors.join(', ') }
    }

    // 1. Crear o actualizar invitación vinculada al guest mediante RPC
    const { data: invitation, error } = await GroupService.inviteGuestMember(
      groupId,
      guestUserId,
      validation.data.email
    )

    if (error) {
      const errMsg: string = error.message || 'Desconocido'
      if (error.code === 'PGRST202' || errMsg.includes('invite_guest_member')) {
        return {
          ok: false,
          message: 'Falta ejecutar la migración SQL de invitados (invite_guest_member) en Supabase.'
        }
      }
      return { ok: false, message: 'Error al crear invitación: ' + errMsg }
    }

    const token: string | undefined = invitation?.token
    if (!token) {
      return { ok: false, message: 'Invitación creada sin token. Revisa la función invite_guest_member.' }
    }

    // 2. Enviar email de invitación
    const payload = {
      invitedEmail: validation.data.email,
      invitedByName: inviterDisplayName || 'Alguien',
      groupName: groupName || 'un grupo',
      token,
      siteUrl,
    }

    const result = await this.emailProvider.sendInvitation(payload)
    const manualLink = `${siteUrl}/accept-invite?token=${token}`
    if (!result.success) {
      return {
        ok: true,
        message: 'Email asociado e invitación generada, pero falló el envío automático de correo',
        manualLink,
        emailSent: false,
        token
      }
    }

    return {
      ok: true,
      message: `Invitación enviada correctamente a ${validation.data.email}`,
      manualLink,
      emailSent: true,
      token
    }
  }
}
