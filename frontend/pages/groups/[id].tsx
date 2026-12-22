import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../../lib/supabaseClient'
import Layout from '../../components/Layout'
import { useGroup } from '../../lib/hooks/useGroup'
import { useExpenseOperations } from '../../lib/hooks/useExpenseOperations'
import { useSettlementOperations } from '../../lib/hooks/useSettlementOperations'
import { GroupService } from '../../lib/services/GroupService'
import { InvitationService } from '../../lib/services/InvitationService'
import { BalanceCalculator } from '../../lib/services/BalanceCalculator'
import { GroupDetailSkeleton } from '../../components/ui/Skeletons'
import { useGlobalLoading } from '../../components/ui/GlobalLoadingProvider'
import BalanceCard from '../../components/groups/BalanceCard'
import ExpenseComposer from '../../components/groups/ExpenseComposer'
import ExpenseList from '../../components/groups/ExpenseList'
import MemberList from '../../components/groups/MemberList'
import SettlementSection from '../../components/groups/SettlementSection'
import ActivityHistory from '../../components/groups/ActivityHistory'
import GroupHeader from '../../components/groups/GroupHeader'
import BalanceDetailsModal from '../../components/groups/BalanceDetailsModal'
import { useBalanceDetails } from '../../lib/hooks/useBalanceDetails'
import { GetServerSideProps } from 'next'
import { requireAuth } from '../../lib/authGuard'

/**
 * Página de detalle de grupo - REFACTORIZADA CON SOLID
 * Responsabilidad: Coordinar componentes y manejar navegación
 * Reducida de 1191 líneas a ~250 líneas
 */

interface GroupProps {
  user: { id: string; email: string | null }
  initialGroup: any
  initialMembers: any[]
  initialExpenses: any[]
  initialSplits: any[]
  initialSettlements: any[]
  initialInvitations: any[]
}

export const getServerSideProps: GetServerSideProps = async (context) => {
  const result = await requireAuth(context)
  if ('redirect' in result) return result

  if (!('user' in result)) return { notFound: true }
  const { user, supabase } = result
  const groupId = context.params?.id as string

  // Pre-fetch paralelo de datos básicos
  const [groupRes, membersRes, expensesRes, settlementsRes, invitationsRes] = await Promise.all([
    supabase.from('groups').select('*').eq('id', groupId).single(),
    supabase.from('group_members').select('user_id, profiles(full_name, email, is_guest)').eq('group_id', groupId),
    supabase.from('expenses').select(`id, description, amount, paid_by, group_id, created_at, profiles:paid_by ( full_name )`).eq('group_id', groupId).order('created_at', { ascending: false }),
    supabase.from('settlements').select('*').eq('group_id', groupId),
    supabase.from('group_invitations').select('*').eq('group_id', groupId),
  ])

  if (groupRes.error) {
    return { redirect: { destination: '/dashboard', permanent: false } }
  }

  // Fetch de splits (basado en los gastos obtenidos)
  const expenseIds = expensesRes.data?.map(e => e.id) || []
  let splits: any[] = []
  if (expenseIds.length > 0) {
    const { data } = await supabase.from('expense_splits').select('*').in('expense_id', expenseIds)
    splits = data || []
  }

  return {
    props: {
      user,
      initialGroup: groupRes.data,
      initialMembers: membersRes.data || [],
      initialExpenses: expensesRes.data || [],
      initialSplits: splits,
      initialSettlements: settlementsRes.data || [],
      initialInvitations: invitationsRes.data || [],
    },
  }
}

export default function GroupDetail({
  user: serverUser,
  initialGroup,
  initialMembers,
  initialExpenses,
  initialSplits,
  initialSettlements,
  initialInvitations,
}: GroupProps) {
  const router = useRouter()
  const { id } = router.query
  const groupId = typeof id === 'string' ? id : undefined

  // Hook personalizado para datos del grupo - Actualizado para aceptar datos iniciales
  const { group, members, expenses, splits, settlements, invitations, balances, totalSpent, loading, isRefreshing, error, refresh } = useGroup(groupId, {
    group: initialGroup,
    members: initialMembers,
    expenses: initialExpenses,
    splits: initialSplits,
    settlements: initialSettlements,
    invitations: initialInvitations,
  })

  // Usuario actual
  const [currentUser, setCurrentUser] = useState<{ id: string; email: string | null } | null>(null)

  // UI estado
  const [inviting, setInviting] = useState(false)
  const [showBalanceDetails, setShowBalanceDetails] = useState(false)
  const { startLoading, stopLoading } = useGlobalLoading()

  // Hook para operaciones de gastos
  const memberIds = members.map(m => m.user_id)
  const { createExpense, updateExpense, deleteExpense, creating } = useExpenseOperations(
    groupId || '',
    memberIds,
    currentUser?.id || '',
    () => refresh(true),
    members
  )

  // Hook para operaciones de liquidaciones
  const { createSettlement, deleteSettlement, creating: creatingSettlement } = useSettlementOperations(
    groupId || '',
    () => refresh(true),
    members
  )

  // Hook para detalles de balances
  const { allDetails, iOwe, oweMe } = useBalanceDetails(
    expenses,
    splits,
    settlements,
    members,
    currentUser?.id || null
  )

  const spendingTotals = useMemo(
    () => BalanceCalculator.calculateSpendingTotals(expenses, splits, currentUser?.id || serverUser?.id || null),
    [expenses, splits, currentUser?.id, serverUser?.id]
  )

  // Obtener usuario actual
  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setCurrentUser(user ? { id: user.id, email: user.email || null } : null)
    })
  }, [])

  // Función helper para mostrar nombres
  const displayNameFor = (userId: string): string => {
    const member = members.find(m => m.user_id === userId)
    if (member?.profiles?.full_name) return member.profiles.full_name
    if (currentUser && userId === currentUser.id) return currentUser.email || userId.slice(0, 8)
    return userId.slice(0, 8)
  }

  // Invitar miembro
  const handleInvite = async (email: string) => {
    if (!currentUser || !groupId) return
    setInviting(true)
    try {
      const cleanEmail = email.trim().toLowerCase()

      // 1. Verificar si ya es miembro real
      const isAlreadyMember = members.some(m => {
        const memberEmail = m.profiles?.email?.toLowerCase().trim()
        const memberUserId = m.user_id?.toLowerCase().trim()
        return memberEmail === cleanEmail || memberUserId === cleanEmail
      })

      if (isAlreadyMember) {
        alert('Este usuario ya es miembro del grupo: ' + cleanEmail)
        return
      }

      // 2. Verificar si ya hay una invitación pendiente en la BD
      const { data: currentInvitations } = await GroupService.getGroupInvitations(groupId)
      const hasPending = currentInvitations?.some(inv =>
        inv.invited_email.toLowerCase().trim() === cleanEmail && inv.status === 'pending'
      )

      if (hasPending) {
        alert('Ya existe una invitación pendiente para: ' + cleanEmail)
        return
      }

      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL as string) || (typeof window !== 'undefined' ? window.location.origin : '')
      const invitedByName = members.find(m => m.user_id === currentUser.id)?.profiles?.full_name || currentUser.email || 'Alguien'
      const groupName = group?.name || 'un grupo'

      const invitationService = new InvitationService()
      const result = await invitationService.invite(groupId, cleanEmail, currentUser.id, siteUrl, invitedByName, groupName)

      if (!result.ok) {
        // Manejar error de Supabase si por casualidad llega hasta aquí (ej. race condition)
        if (result.message.includes('unique constraint') || result.message.includes('duplicate key')) {
          alert('Ya se ha enviado una invitación a esta dirección recientemente.')
        } else {
          alert(result.message)
        }
      } else if (result.emailSent) {
        alert(result.message)
        refresh(true)
      } else if (result.manualLink) {
        alert(`${result.message}. Comparte este link:\n${result.manualLink}`)
        refresh(true)
      }
    } catch (err) {
      console.error(err)
      alert('Error inesperado en la invitación')
    } finally {
      setInviting(false)
    }
  }

  // Asociar email a un usuario creado sin mail (guest) y enviar invitación
  const handleInviteGuest = async (guestUserId: string, email: string) => {
    if (!currentUser || !groupId) return
    const cleanEmail = email.trim().toLowerCase()

    const isAlreadyMember = members.some(m => {
      const memberEmail = m.profiles?.email?.toLowerCase().trim()
      return memberEmail === cleanEmail
    })

    if (isAlreadyMember) {
      alert('Este email ya pertenece a un miembro del grupo: ' + cleanEmail)
      return
    }

    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL as string) || (typeof window !== 'undefined' ? window.location.origin : '')
    const invitedByName = members.find(m => m.user_id === currentUser.id)?.profiles?.full_name || currentUser.email || 'Alguien'
    const groupName = group?.name || 'un grupo'

    const invitationService = new InvitationService()
    const result = await invitationService.inviteGuest(
      groupId,
      guestUserId,
      cleanEmail,
      currentUser.id,
      siteUrl,
      invitedByName,
      groupName
    )

    if (!result.ok) {
      alert(result.message)
      return
    }

    if (result.emailSent) {
      alert(result.message)
    } else if (result.manualLink) {
      alert(`${result.message}.\nComparte este link:\n${result.manualLink}`)
    }
    refresh(true)
  }

  // Agregar invitado (guest user)
  const handleAddGuest = async (fullName: string) => {
    if (!currentUser || !groupId) return
    const cleanName = fullName.trim()

    // Verificar si ya existe alguien con ese nombre (miembro real o guest)
    const nameExists = members.some(m =>
      m.profiles?.full_name?.toLowerCase().trim() === cleanName.toLowerCase()
    )

    if (nameExists) {
      alert(`Ya existe un miembro llamado "${cleanName}" en este grupo.`)
      return
    }

    try {
      const { data, error } = await supabase.rpc('add_guest_to_group', {
        p_group_id: groupId,
        p_full_name: cleanName
      })

      if (error) throw error

      alert(`Invitado "${cleanName}" agregado correctamente`)
      refresh(true)
    } catch (err: any) {
      console.error('Error agregando invitado:', err)
      alert('Error al agregar invitado: ' + (err?.message || String(err)))
    }
  }

  // Eliminar invitado (simplificado gracias a RLS y CASCADE)
  const handleRemoveGuest = async (userId: string) => {
    if (!groupId) return
    try {
      // Solo elimina de group_members, no de profiles
      // Así el usuario puede seguir siendo referencia en expenses/settlements
      const { error } = await supabase
        .from('group_members')
        .delete()
        .eq('group_id', groupId)
        .eq('user_id', userId)

      if (error) throw error
      refresh(true)
    } catch (err: any) {
      console.error('Error eliminando invitado:', err)

      // Mensaje específico si el usuario no tiene permisos
      const message = err?.code === 'PGRST301' || err?.message?.includes('policy')
        ? 'Solo el creador del grupo puede eliminar miembros'
        : 'No se pudo eliminar al invitado. Por favor intenta más tarde.'

      alert(message)
    }
  }

  // Salir del grupo
  const leaveGroup = async () => {
    if (!currentUser || !groupId) return
    if (!confirm('¿Estás seguro de salir de este grupo? Esta acción no se puede deshacer.'))
      return

    try {
      const { error } = await supabase
        .from('group_members')
        .delete()
        .eq('group_id', groupId)
        .eq('user_id', currentUser.id)

      if (error) throw error

      alert('Has salido del grupo')
      router.push('/dashboard')
    } catch (err: any) {
      console.error('Error al salir del grupo', err)
      alert('No se pudo salir: ' + (err?.message || String(err)))
    }
  }

  // Eliminar grupo
  const deleteGroup = async () => {
    if (!currentUser || !group || !groupId) return

    if (group.created_by !== currentUser.id) {
      alert('Solo el creador del grupo puede eliminarlo')
      return
    }

    if (
      !confirm(
        '¿Estás seguro de eliminar este grupo? Se eliminarán todos los gastos y liquidaciones. Esta acción no se puede deshacer.'
      )
    )
      return

    try {
      const { error } = await supabase.from('groups').delete().eq('id', groupId)

      if (error) throw error

      alert('Grupo eliminado')
      router.push('/dashboard')
    } catch (err: any) {
      console.error('Error al eliminar grupo', err)
      alert('No se pudo eliminar: ' + (err?.message || String(err)))
    }
  }

  useEffect(() => {
    if (isRefreshing || creating || creatingSettlement || inviting) {
      startLoading(
        creating
          ? 'Guardando gasto...'
          : creatingSettlement
            ? 'Registrando pago...'
            : inviting
              ? 'Enviando invitación...'
              : 'Actualizando grupo...'
      )
      return () => stopLoading()
    }
  }, [isRefreshing, creating, creatingSettlement, inviting, startLoading, stopLoading])

  // Estados de carga y error
  if (loading) {
    return (
      <Layout>
        <GroupDetailSkeleton />
      </Layout>
    )
  }

  if (error) {
    return (
      <Layout>
        <div className="max-w-6xl mx-auto p-4">
          <p className="text-center text-red-500">Error: {error}</p>
          <button
            onClick={() => router.push('/dashboard')}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 mx-auto block"
          >
            Volver al Dashboard
          </button>
        </div>
      </Layout>
    )
  }

  if (!group) {
    return (
      <Layout>
        <div className="max-w-6xl mx-auto p-4">
          <p className="text-center text-gray-500">Grupo no encontrado</p>
          <button
            onClick={() => router.push('/dashboard')}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 mx-auto block"
          >
            Volver al Dashboard
          </button>
        </div>
      </Layout>
    )
  }

  return (
    <Layout serverUser={serverUser}>
      <div className="max-w-6xl mx-auto p-4">
        {/* Header del grupo */}
        <GroupHeader
          group={group}
          currentUserId={currentUser?.id || null}
          spendingTotals={spendingTotals}
          onLeave={leaveGroup}
          onDelete={deleteGroup}
        />

        {/* Grid de 2 columnas */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Columna izquierda */}
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-4 lg:space-y-6">
            <MemberList
              members={members}
              invitations={invitations}
              currentUserId={currentUser?.id || null}
              onInvite={handleInvite}
              onInviteGuest={handleInviteGuest}
              onAddGuest={handleAddGuest}
              onRemoveGuest={handleRemoveGuest}
              inviting={inviting}
            />
            <BalanceCard
              balances={balances}
              onShowDetails={() => setShowBalanceDetails(true)}
            />
          </div>

          {/* Columna derecha */}
          <div className="lg:col-span-2 space-y-6">
            {/* Botón y formulario de crear gasto */}
            <ExpenseComposer
              members={members}
              onCreate={createExpense}
              creating={creating}
              displayNameFor={displayNameFor}
              currentUserId={currentUser?.id}
            />

            {/* Lista de gastos */}
            <ExpenseList
              key={group?.id || 'expense-list'}
              expenses={expenses}
              splits={splits}
              members={members}
              currentUserId={currentUser?.id || null}
              totalSpent={totalSpent}
              onEdit={updateExpense}
              onDelete={deleteExpense}
              displayNameFor={displayNameFor}
              isRefreshing={isRefreshing}
            />

            {/* Sección de liquidaciones */}
            <SettlementSection
              balances={balances}
              settlements={settlements}
              members={members}
              currentUserId={currentUser?.id || null}
              onCreateSettlement={createSettlement}
              onDeleteSettlement={deleteSettlement}
              creating={creatingSettlement}
              displayNameFor={displayNameFor}
              isRefreshing={isRefreshing}
            />

            {/* Historial de actividad */}
            <ActivityHistory
              key={group?.id ? `activity-${group.id}` : 'activity-list'}
              expenses={expenses}
              settlements={settlements}
              displayNameFor={displayNameFor}
            />
          </div>
        </div>

        {/* Modal de detalles de balances */}
        <BalanceDetailsModal
          isOpen={showBalanceDetails}
          onClose={() => setShowBalanceDetails(false)}
          allDetails={allDetails}
          currentUserId={currentUser?.id || null}
          onCreateSettlement={async (fromUserId, toUserId, amount) => {
            await createSettlement(fromUserId, toUserId, amount)
            setShowBalanceDetails(false)
          }}
          creatingSettlement={creatingSettlement}
        />
      </div>
    </Layout>
  )
}
