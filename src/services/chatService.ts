import { supabase } from '@/lib/supabase'
import type { Conversation, ConversationMember, Message, Profile, UserRole } from '@/types'

const STORAGE_PREFIX = 'gymgenie_chat_'
let chatSubscriptionSequence = 0

function getSafeStorageItem<T>(key: string, defaultValue: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return defaultValue
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : defaultValue
  } catch {
    return defaultValue
  }
}

function setSafeStorageItem<T>(key: string, value: T): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota or disabled errors
  }
}

function toSafeProfile(p: { id: string; full_name: string; avatar_url: string | null; role: string }): Profile {
  return {
    id: p.id,
    full_name: p.full_name,
    avatar_url: p.avatar_url,
    role: p.role as UserRole,
    email: '',
    phone: null,
    is_active: true,
    created_at: '',
    updated_at: '',
  }
}

export interface EligibleContact {
  id: string
  name: string
  role: 'owner' | 'trainer' | 'trainee' | 'assignedTrainee'
  avatar_url?: string | null
  email?: string
  is_blocked?: boolean
}

export const chatService = {
  // =========================================================================
  // 1. User Blocking & Restrictions
  // =========================================================================

  async blockUser(
    targetUserId: string,
    currentUserId: string
  ): Promise<{ success: boolean; error: string | null }> {
    if (!targetUserId || !currentUserId) {
      return { success: false, error: 'Invalid user IDs' }
    }
    if (targetUserId === currentUserId) {
      return { success: false, error: 'Cannot block yourself' }
    }

    try {
      // Try backend RPC if available in migrated database
      const { error: rpcError } = await supabase.rpc('block_user', {
        p_target_user_id: targetUserId,
      })
      if (!rpcError) {
        this.setLocalUserBlock(currentUserId, targetUserId)
        return { success: true, error: null }
      }
    } catch {
      // Fallback below
    }

    // Client persistence
    this.setLocalUserBlock(currentUserId, targetUserId)
    return { success: true, error: null }
  },

  async unblockUser(
    targetUserId: string,
    currentUserId: string
  ): Promise<{ success: boolean; error: string | null }> {
    if (!targetUserId || !currentUserId) {
      return { success: false, error: 'Invalid user IDs' }
    }

    try {
      const { error: rpcError } = await supabase.rpc('unblock_user', {
        p_target_user_id: targetUserId,
      })
      if (!rpcError) {
        this.removeLocalUserBlock(currentUserId, targetUserId)
        return { success: true, error: null }
      }
    } catch {
      // Fallback below
    }

    this.removeLocalUserBlock(currentUserId, targetUserId)
    return { success: true, error: null }
  },

  setLocalUserBlock(userId: string, targetUserId: string): void {
    const key = `${STORAGE_PREFIX}blocks_${userId}`
    const current = getSafeStorageItem<string[]>(key, [])
    if (!current.includes(targetUserId)) {
      setSafeStorageItem(key, [...current, targetUserId])
    }
  },

  removeLocalUserBlock(userId: string, targetUserId: string): void {
    const key = `${STORAGE_PREFIX}blocks_${userId}`
    const current = getSafeStorageItem<string[]>(key, [])
    setSafeStorageItem(
      key,
      current.filter((id) => id !== targetUserId)
    )
  },

  isUserBlockedByMe(targetUserId: string, currentUserId: string): boolean {
    if (!targetUserId || !currentUserId) return false
    const myBlocks = getSafeStorageItem<string[]>(`${STORAGE_PREFIX}blocks_${currentUserId}`, [])
    return myBlocks.includes(targetUserId)
  },

  isUserBlocked(targetUserId: string, currentUserId: string): boolean {
    if (!targetUserId || !currentUserId) return false
    // Directional check: did I block them?
    if (this.isUserBlockedByMe(targetUserId, currentUserId)) return true
    // Did they block me?
    const otherBlocks = getSafeStorageItem<string[]>(`${STORAGE_PREFIX}blocks_${targetUserId}`, [])
    return otherBlocks.includes(currentUserId)
  },

  getBlockedUserIds(currentUserId: string): string[] {
    if (!currentUserId) return []
    return getSafeStorageItem<string[]>(`${STORAGE_PREFIX}blocks_${currentUserId}`, [])
  },

  // =========================================================================
  // 2. Message Deletion ("Delete for me" vs "Delete for everyone")
  // =========================================================================

  async deleteMessage(
    messageId: string,
    mode: 'for_me' | 'for_everyone',
    _conversationId: string,
    senderId: string,
    currentUserId: string
  ): Promise<{ success: boolean; error: string | null }> {
    if (!messageId || !currentUserId) {
      return { success: false, error: 'Invalid message or user ID' }
    }

    if (mode === 'for_everyone') {
      // STRICT SENDER AUTHORIZATION: Only original sender can delete for everyone
      if (senderId !== currentUserId) {
        return {
          success: false,
          error: 'Unauthorized: Only the sender can delete a message for everyone',
        }
      }

      try {
        const { error: rpcError } = await supabase.rpc('delete_message_for_everyone', {
          p_message_id: messageId,
        })
        if (!rpcError) {
          this.setLocalGlobalMessageDeletion(messageId)
          return { success: true, error: null }
        }
        return {
          success: false,
          error: rpcError.message || 'Failed to delete message for everyone',
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to delete message for everyone'
        return { success: false, error: msg }
      }
    }

    // Delete for me
    try {
      const { error: rpcError } = await supabase.rpc('delete_message_for_me', {
        p_message_id: messageId,
      })
      if (!rpcError) {
        this.setLocalUserMessageDeletion(currentUserId, messageId)
        return { success: true, error: null }
      }
      return {
        success: false,
        error: rpcError.message || 'Failed to delete message for me',
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete message for me'
      return { success: false, error: msg }
    }
  },

  setLocalUserMessageDeletion(userId: string, messageId: string): void {
    const key = `${STORAGE_PREFIX}msg_del_${userId}`
    const current = getSafeStorageItem<string[]>(key, [])
    if (!current.includes(messageId)) {
      setSafeStorageItem(key, [...current, messageId])
    }
  },

  setLocalGlobalMessageDeletion(messageId: string): void {
    const key = `${STORAGE_PREFIX}msg_del_all`
    const current = getSafeStorageItem<string[]>(key, [])
    if (!current.includes(messageId)) {
      setSafeStorageItem(key, [...current, messageId])
    }
  },

  // =========================================================================
  // 3. Conversation Deletion / Clearing
  // =========================================================================

  async deleteConversation(
    conversationId: string,
    currentUserId: string
  ): Promise<{ success: boolean; error: string | null }> {
    if (!conversationId || !currentUserId) {
      return { success: false, error: 'Invalid conversation or user ID' }
    }

    try {
      const { error: rpcError } = await supabase.rpc('delete_conversation_for_user', {
        p_conversation_id: conversationId,
      })
      if (!rpcError) {
        this.setLocalConversationDeletion(currentUserId, conversationId)
        return { success: true, error: null }
      }
    } catch {
      // Fallback below
    }

    this.setLocalConversationDeletion(currentUserId, conversationId)
    return { success: true, error: null }
  },

  setLocalConversationDeletion(userId: string, conversationId: string): void {
    const key = `${STORAGE_PREFIX}conv_del_${userId}`
    const current = getSafeStorageItem<Record<string, string>>(key, {})
    current[conversationId] = new Date().toISOString()
    setSafeStorageItem(key, current)
  },

  getConversationClearedAt(userId: string, conversationId: string): string | null {
    const key = `${STORAGE_PREFIX}conv_del_${userId}`
    const current = getSafeStorageItem<Record<string, string>>(key, {})
    return current[conversationId] || null
  },

  // =========================================================================
  // 4. Contact Discovery
  // =========================================================================

  async getEligibleDirectContacts(
    currentUserId: string,
    role: string
  ): Promise<EligibleContact[]> {
    try {
      const { data: discoverable, error } = await supabase
        .from('discoverable_profiles')
        .select('id, full_name, avatar_url, role')
        .order('full_name', { ascending: true })

      if (!error && discoverable && discoverable.length > 0) {
        return discoverable.map((c) => ({
          id: c.id,
          name: c.full_name || 'Contact',
          role: c.role,
          avatar_url: c.avatar_url,
          is_blocked: this.isUserBlockedByMe(c.id, currentUserId),
        }))
      }
    } catch {
      // Fallback below
    }

    const contacts = await this.getEligibleDirectContactsFallback(currentUserId, role)
    return contacts.map((c) => ({
      ...c,
      is_blocked: this.isUserBlockedByMe(c.id, currentUserId),
    }))
  },

  async getEligibleDirectContactsFallback(
    currentUserId: string,
    role: string
  ): Promise<EligibleContact[]> {
    const contacts: EligibleContact[] = []

    if (role === 'owner') {
      const { data: trainers } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, is_active, email')
        .eq('role', 'trainer')
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (trainers) {
        for (const tr of trainers) {
          contacts.push({
            id: tr.id,
            name: tr.full_name || tr.email || 'Trainer',
            role: 'trainer',
            avatar_url: tr.avatar_url,
            email: tr.email,
          })
        }
      }

      const { data: trainees } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, is_active, email')
        .eq('role', 'trainee')
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (trainees) {
        for (const tr of trainees) {
          contacts.push({
            id: tr.id,
            name: tr.full_name || tr.email || 'Trainee',
            role: 'trainee',
            avatar_url: tr.avatar_url,
            email: tr.email,
          })
        }
      }
    } else if (role === 'trainer') {
      const { data: owner } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, email')
        .eq('role', 'owner')
        .eq('is_active', true)
        .maybeSingle()

      if (owner) {
        contacts.push({
          id: owner.id,
          name: owner.full_name || owner.email || 'Gym Owner',
          role: 'owner',
          avatar_url: owner.avatar_url,
          email: owner.email,
        })
      }

      const { data: assignments } = await supabase
        .from('trainer_assignments')
        .select('trainee:profiles!trainer_assignments_trainee_id_fkey(id, full_name, avatar_url, role, is_active, email)')
        .eq('trainer_id', currentUserId)
        .eq('is_active', true)

      if (assignments) {
        for (const item of assignments) {
          const tr = Array.isArray(item.trainee) ? item.trainee[0] : item.trainee
          if (tr && tr.is_active) {
            contacts.push({
              id: tr.id,
              name: tr.full_name || tr.email || 'Assigned Trainee',
              role: 'assignedTrainee',
              avatar_url: tr.avatar_url,
              email: tr.email,
            })
          }
        }
      }
    } else if (role === 'trainee') {
      const { data: owner } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, email')
        .eq('role', 'owner')
        .eq('is_active', true)
        .maybeSingle()

      if (owner) {
        contacts.push({
          id: owner.id,
          name: owner.full_name || owner.email || 'Gym Owner',
          role: 'owner',
          avatar_url: owner.avatar_url,
          email: owner.email,
        })
      }

      const { data: assignment } = await supabase
        .from('trainer_assignments')
        .select('trainer:profiles!trainer_assignments_trainer_id_fkey(id, full_name, avatar_url, role, is_active, email)')
        .eq('trainee_id', currentUserId)
        .eq('is_active', true)
        .maybeSingle()

      if (assignment) {
        const tr = Array.isArray(assignment.trainer) ? assignment.trainer[0] : assignment.trainer
        if (tr && tr.is_active) {
          contacts.push({
            id: tr.id,
            name: tr.full_name || tr.email || 'Trainer',
            role: 'trainer',
            avatar_url: tr.avatar_url,
            email: tr.email,
          })
        }
      }
    }

    return contacts
  },

  async getEligibleGroupMembers(
    currentUserId: string,
    role: string
  ): Promise<EligibleContact[]> {
    if (role === 'trainee') {
      return []
    }

    try {
      const { data: discoverable, error } = await supabase
        .from('discoverable_profiles')
        .select('id, full_name, avatar_url, role')
        .order('full_name', { ascending: true })

      if (!error && discoverable && discoverable.length > 0) {
        return discoverable.map((c) => ({
          id: c.id,
          name: c.full_name || 'Contact',
          role: c.role,
          avatar_url: c.avatar_url,
        }))
      }
    } catch {
      // Fallback below
    }

    return this.getEligibleGroupMembersFallback(currentUserId, role)
  },

  async getEligibleGroupMembersFallback(
    currentUserId: string,
    role: string
  ): Promise<EligibleContact[]> {
    const members: EligibleContact[] = []

    if (role === 'owner') {
      const { data: trainers } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, is_active, email')
        .eq('role', 'trainer')
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (trainers) {
        for (const tr of trainers) {
          members.push({
            id: tr.id,
            name: tr.full_name || tr.email || 'Trainer',
            role: 'trainer',
            avatar_url: tr.avatar_url,
            email: tr.email,
          })
        }
      }

      const { data: trainees } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, is_active, email')
        .eq('role', 'trainee')
        .eq('is_active', true)
        .order('full_name', { ascending: true })

      if (trainees) {
        for (const tr of trainees) {
          members.push({
            id: tr.id,
            name: tr.full_name || tr.email || 'Trainee',
            role: 'trainee',
            avatar_url: tr.avatar_url,
            email: tr.email,
          })
        }
      }
    } else if (role === 'trainer') {
      const { data: owner } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, email')
        .eq('role', 'owner')
        .eq('is_active', true)
        .maybeSingle()

      if (owner) {
        members.push({
          id: owner.id,
          name: owner.full_name || owner.email || 'Gym Owner',
          role: 'owner',
          avatar_url: owner.avatar_url,
          email: owner.email,
        })
      }

      const { data: assignments } = await supabase
        .from('trainer_assignments')
        .select('trainee:profiles!trainer_assignments_trainee_id_fkey(id, full_name, avatar_url, role, is_active, email)')
        .eq('trainer_id', currentUserId)
        .eq('is_active', true)

      if (assignments) {
        for (const item of assignments) {
          const tr = Array.isArray(item.trainee) ? item.trainee[0] : item.trainee
          if (tr && tr.is_active) {
            members.push({
              id: tr.id,
              name: tr.full_name || tr.email || 'Trainee',
              role: 'trainee',
              avatar_url: tr.avatar_url,
              email: tr.email,
            })
          }
        }
      }
    }

    return members
  },

  // =========================================================================
  // 5. Conversation Listing
  // =========================================================================

  async getUserConversations(userId: string): Promise<Conversation[]> {
    // 1. Get conversations where user is a member
    const { data: memberRows, error: memberError } = await supabase
      .from('conversation_members')
      .select('conversation_id, last_read_at')
      .eq('user_id', userId)

    if (memberError) throw memberError
    if (!memberRows || memberRows.length === 0) return []

    const convIds = memberRows.map((m) => m.conversation_id)

    // 2. Fetch conversations
    const { data: convs, error: convsError } = await supabase
      .from('conversations')
      .select('*')
      .in('id', convIds)
      .order('updated_at', { ascending: false })

    if (convsError) throw convsError
    if (!convs) return []

    // 3. Fetch all members for these conversations
    const { data: allMembers, error: membersError } = await supabase
      .from('conversation_members')
      .select('*')
      .in('conversation_id', convIds)
    if (membersError) throw membersError

    // 4. Fetch safe member profile projections
    const { data: memberProfiles, error: profilesError } = await supabase
      .from('conversation_member_profiles')
      .select('conversation_id, id, full_name, avatar_url, role')
      .in('conversation_id', convIds)
    if (profilesError) throw profilesError

    const profileMap = new Map<string, Profile>()
    if (memberProfiles) {
      for (const p of memberProfiles) {
        profileMap.set(`${p.conversation_id}:${p.id}`, toSafeProfile(p))
      }
    }

    const membersByConv = new Map<string, ConversationMember[]>()
    if (allMembers) {
      for (const m of allMembers) {
        const list = membersByConv.get(m.conversation_id) || []
        list.push({
          ...m,
          profile: profileMap.get(`${m.conversation_id}:${m.user_id}`),
        })
        membersByConv.set(m.conversation_id, list)
      }
    }

    // 5. Assemble conversations, filtering out conversations deleted by current user
    const result: Conversation[] = []
    const deletedAllMsgs = new Set(
      getSafeStorageItem<string[]>(`${STORAGE_PREFIX}msg_del_all`, [])
    )
    const deletedForMeMsgs = new Set(
      getSafeStorageItem<string[]>(`${STORAGE_PREFIX}msg_del_${userId}`, [])
    )
    const { data: userDeletions, error: deletionsError } = await supabase
      .from('message_user_deletions')
      .select('message_id')
      .eq('user_id', userId)
    if (deletionsError) throw deletionsError
    for (const deletion of userDeletions || []) {
      deletedForMeMsgs.add(deletion.message_id)
    }

    for (const c of convs) {
      const clearedAt = this.getConversationClearedAt(userId, c.id)

      // Query latest message
      let msgQuery = supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', c.id)

      if (clearedAt) {
        msgQuery = msgQuery.gt('created_at', clearedAt)
      }

      const { data: latestMessages, error: latestError } = await msgQuery
        .order('created_at', { ascending: false })
        .limit(50)
      if (latestError) throw latestError
      const latestMsg = latestMessages?.find((message) =>
        !deletedForMeMsgs.has(message.id) &&
        (!clearedAt || new Date(message.created_at).getTime() > new Date(clearedAt).getTime())
      )

      // If user deleted the conversation and no new message has arrived since, hide it!
      if (clearedAt && !latestMsg) {
        continue
      }

      const userMember = memberRows.find((m) => m.conversation_id === c.id)
      const lastReadAt = userMember?.last_read_at || '1970-01-01T00:00:00Z'

      let hydratedLatestMsg: Message | undefined = undefined
      if (latestMsg) {
        const isDelForAll = Boolean(latestMsg.is_deleted_for_all || deletedAllMsgs.has(latestMsg.id))
        hydratedLatestMsg = {
          ...latestMsg,
          is_deleted_for_all: isDelForAll,
          content: isDelForAll ? '' : latestMsg.content,
          sender: profileMap.get(`${c.id}:${latestMsg.sender_id}`),
        }
      }

      // Count unread
      let unreadQuery = supabase
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('conversation_id', c.id)
        .neq('sender_id', userId)
        .gt('created_at', lastReadAt)

      if (clearedAt) {
        unreadQuery = unreadQuery.gt('created_at', clearedAt)
      }

      const { count: unreadCount, error: unreadError } = await unreadQuery
      if (unreadError) throw unreadError

      result.push({
        ...c,
        members: membersByConv.get(c.id) || [],
        last_message: hydratedLatestMsg,
        unread_count: unreadCount || 0,
      } as Conversation)
    }

    return result
  },

  // =========================================================================
  // 6. Messages Retrieval & Delivery
  // =========================================================================

  async getMessages(conversationId: string, currentUserId?: string): Promise<Message[]> {
    const cutoffDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

    const { data: messages, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .gte('created_at', cutoffDate)
      .order('created_at', { ascending: true })

    if (error) throw error
    if (!messages) return []

    const { data: memberProfiles } = await supabase
      .from('conversation_member_profiles')
      .select('id, full_name, avatar_url, role')
      .eq('conversation_id', conversationId)

    const senderMap = new Map<string, Profile>()
    if (memberProfiles) {
      for (const p of memberProfiles) {
        senderMap.set(p.id, toSafeProfile(p))
      }
    }

    // Deletion sets: Query message_user_deletions for database persistence
    const deletedForMe = currentUserId
      ? new Set(getSafeStorageItem<string[]>(`${STORAGE_PREFIX}msg_del_${currentUserId}`, []))
      : new Set<string>()

    if (currentUserId && messages.length > 0) {
      const { data: userDels, error: deletionsError } = await supabase
        .from('message_user_deletions')
        .select('message_id')
        .eq('user_id', currentUserId)
        .in('message_id', messages.map((message) => message.id))
      if (deletionsError) throw deletionsError
      for (const deletion of userDels || []) {
        deletedForMe.add(deletion.message_id)
      }
    }

    const deletedForAll = new Set(
      getSafeStorageItem<string[]>(`${STORAGE_PREFIX}msg_del_all`, [])
    )

    const clearedAt = currentUserId ? this.getConversationClearedAt(currentUserId, conversationId) : null

    const result: Message[] = []

    for (const m of messages) {
      // 1. Skip if deleted for this user
      if (deletedForMe.has(m.id)) {
        continue
      }

      // 2. Skip if created before user cleared conversation
      if (clearedAt && new Date(m.created_at).getTime() <= new Date(clearedAt).getTime()) {
        continue
      }

      const isDelForAll = Boolean(m.is_deleted_for_all || deletedForAll.has(m.id))

      result.push({
        ...m,
        is_deleted_for_all: isDelForAll,
        content: isDelForAll ? '' : m.content,
        sender: senderMap.get(m.sender_id),
      })
    }

    return result
  },

  async getLatestVisibleMessage(
    conversationId: string,
    currentUserId: string
  ): Promise<Message | null> {
    const { data: candidates, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) throw error
    if (!candidates?.length) return null

    const deletedForMe = new Set(
      getSafeStorageItem<string[]>(`${STORAGE_PREFIX}msg_del_${currentUserId}`, [])
    )
    const { data: deletions, error: deletionsError } = await supabase
      .from('message_user_deletions')
      .select('message_id')
      .eq('user_id', currentUserId)
      .in('message_id', candidates.map((message) => message.id))
    if (deletionsError) throw deletionsError
    for (const deletion of deletions || []) {
      deletedForMe.add(deletion.message_id)
    }

    const clearedAt = this.getConversationClearedAt(currentUserId, conversationId)
    const latest = candidates.find((message) =>
      !deletedForMe.has(message.id) &&
      (!clearedAt || new Date(message.created_at).getTime() > new Date(clearedAt).getTime())
    )
    if (!latest) return null

    const { data: sender, error: senderError } = await supabase
      .from('conversation_member_profiles')
      .select('id, full_name, avatar_url, role')
      .eq('conversation_id', conversationId)
      .eq('id', latest.sender_id)
      .maybeSingle()
    if (senderError) throw senderError
    const isDeletedForAll = Boolean(latest.is_deleted_for_all)
    return {
      ...latest,
      is_deleted_for_all: isDeletedForAll,
      content: isDeletedForAll ? '' : latest.content,
      sender: sender ? toSafeProfile(sender) : undefined,
    } as Message
  },

  async sendMessage(
    conversationId: string,
    senderId: string,
    content: string
  ): Promise<{ data: Message | null; error: string | null }> {
    const trimmed = content.trim()
    if (!trimmed) return { data: null, error: 'Message cannot be empty' }

    // Check if communication is blocked for direct conversations
    const { data: conv } = await supabase
      .from('conversations')
      .select('type, direct_user_pair')
      .eq('id', conversationId)
      .maybeSingle()

    if (conv && conv.type === 'direct' && conv.direct_user_pair) {
      const parts = conv.direct_user_pair.split(':')
      const otherParticipant = parts.find((id: string) => id !== senderId)
      if (otherParticipant && this.isUserBlocked(otherParticipant, senderId)) {
        return { data: null, error: 'Communication is blocked between these users' }
      }
    }

    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: senderId,
        content: trimmed,
      })
      .select('*')
      .single()

    if (error) return { data: null, error: error.message }

    // Update conversation updated_at
    await supabase
      .from('conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', conversationId)

    // Mark as read for sender
    await supabase
      .from('conversation_members')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .eq('user_id', senderId)

    const { data: senderProfile } = await supabase
      .from('conversation_member_profiles')
      .select('id, full_name, avatar_url, role')
      .eq('conversation_id', conversationId)
      .eq('id', senderId)
      .maybeSingle()

    const resultMessage: Message = {
      ...data,
      is_deleted_for_all: false,
      sender: senderProfile ? toSafeProfile(senderProfile) : undefined,
    }

    return { data: resultMessage, error: null }
  },

  async markConversationAsRead(conversationId: string, userId: string): Promise<void> {
    await supabase
      .from('conversation_members')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .eq('user_id', userId)
  },

  // =========================================================================
  // 7. Conversation Creation RPCs
  // =========================================================================

  async createDirectConversation(
    currentUserId: string,
    otherUserId: string
  ): Promise<{ data: Conversation | null; error: string | null }> {
    if (this.isUserBlocked(otherUserId, currentUserId)) {
      return { data: null, error: 'Cannot start conversation: communication is blocked' }
    }

    try {
      const { data: convId, error: rpcError } = await supabase.rpc(
        'create_direct_conversation',
        {
          p_user_a: currentUserId,
          p_user_b: otherUserId,
        }
      )

      if (rpcError || !convId) {
        return { data: null, error: rpcError?.message || 'Failed to create conversation' }
      }

      // If user had previously cleared this conversation, reset their clearing timestamp!
      const key = `${STORAGE_PREFIX}conv_del_${currentUserId}`
      const current = getSafeStorageItem<Record<string, string>>(key, {})
      if (current[convId]) {
        delete current[convId]
        setSafeStorageItem(key, current)
      }

      const { data: conv, error: convError } = await supabase
        .from('conversations')
        .select('*')
        .eq('id', convId)
        .single()

      if (convError || !conv) {
        return { data: null, error: convError?.message || 'Failed to load created conversation' }
      }

      const { data: members } = await supabase
        .from('conversation_members')
        .select('*')
        .eq('conversation_id', convId)

      const { data: memberProfiles } = await supabase
        .from('conversation_member_profiles')
        .select('id, full_name, avatar_url, role')
        .eq('conversation_id', convId)

      const profileMap = new Map<string, Profile>()
      if (memberProfiles) {
        for (const p of memberProfiles) {
          profileMap.set(p.id, toSafeProfile(p))
        }
      }

      const hydratedMembers: ConversationMember[] = (members || []).map((m) => ({
        ...m,
        profile: profileMap.get(m.user_id),
      }))

      return {
        data: {
          ...conv,
          members: hydratedMembers,
        } as Conversation,
        error: null,
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error creating conversation'
      return { data: null, error: msg }
    }
  },

  async createGroupConversation(
    _creatorId: string,
    groupName: string,
    memberUserIds: string[]
  ): Promise<{ data: Conversation | null; error: string | null }> {
    try {
      const normalizedName = groupName.trim()
      const memberIds = [...new Set(memberUserIds.filter(Boolean))]
      const { data: authResult, error: authError } = await supabase.auth.getUser()
      if (authError || !authResult.user || authResult.user.id !== _creatorId) {
        return { data: null, error: 'Only an active gym owner can create groups' }
      }
      const { data: creator, error: creatorError } = await supabase
        .from('profiles')
        .select('role,is_active')
        .eq('id', authResult.user.id)
        .maybeSingle()
      if (creatorError || creator?.role !== 'owner' || creator.is_active !== true) {
        return { data: null, error: 'Only an active gym owner can create groups' }
      }
      if (!normalizedName || normalizedName.length > 100 || memberIds.length < 1 || memberIds.length > 49) {
        return { data: null, error: 'Invalid group name or participant selection' }
      }
      const { data: convId, error: rpcError } = await supabase.rpc(
        'create_group_conversation',
        {
          p_name: normalizedName,
          p_member_ids: memberIds,
        }
      )

      if (rpcError || !convId) {
        return { data: null, error: rpcError?.message || 'Failed to create group' }
      }

      const { data: conv, error: convError } = await supabase
        .from('conversations')
        .select('*')
        .eq('id', convId)
        .single()

      if (convError || !conv) {
        return { data: null, error: convError?.message || 'Failed to load created group' }
      }

      const { data: members } = await supabase
        .from('conversation_members')
        .select('*')
        .eq('conversation_id', convId)

      const { data: memberProfiles } = await supabase
        .from('conversation_member_profiles')
        .select('id, full_name, avatar_url, role')
        .eq('conversation_id', convId)

      const profileMap = new Map<string, Profile>()
      if (memberProfiles) {
        for (const p of memberProfiles) {
          profileMap.set(p.id, toSafeProfile(p))
        }
      }

      const hydratedMembers: ConversationMember[] = (members || []).map((m) => ({
        ...m,
        profile: profileMap.get(m.user_id),
      }))

      return {
        data: {
          ...conv,
          members: hydratedMembers,
        } as Conversation,
        error: null,
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected error creating group conversation'
      return { data: null, error: msg }
    }
  },

  async renameGroupConversation(
    conversationId: string,
    newName: string,
    creatorId: string
  ): Promise<{ data: Conversation | null; error: string | null }> {
    const normalizedName = newName.trim()
    if (!normalizedName || normalizedName.length > 100) {
      return { data: null, error: 'Group name must be between 1 and 100 characters' }
    }
    try {
      const { data: authResult, error: authError } = await supabase.auth.getUser()
      if (authError || !authResult.user || authResult.user.id !== creatorId) {
        return { data: null, error: 'Only the group creator can rename this group' }
      }
      const { data: creator, error: creatorError } = await supabase
        .from('profiles')
        .select('role,is_active')
        .eq('id', authResult.user.id)
        .maybeSingle()
      if (creatorError || creator?.role !== 'owner' || creator.is_active !== true) {
        return { data: null, error: 'Only the Owner who created this group can rename it' }
      }
      const { data, error } = await supabase
        .from('conversations')
        .update({ name: normalizedName })
        .eq('id', conversationId)
        .eq('type', 'group')
        .eq('created_by', authResult.user.id)
        .select('*')
        .single()
      if (error || !data || data.name !== normalizedName) {
        return { data: null, error: error?.message || 'The group rename was not confirmed' }
      }
      return { data: data as Conversation, error: null }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not rename group'
      return { data: null, error: message }
    }
  },

  async leaveGroup(
    conversationId: string,
    currentUserId: string
  ): Promise<{ success: boolean; error: string | null }> {
    try {
      const { data: authResult, error: authError } = await supabase.auth.getUser()
      if (authError || !authResult.user || authResult.user.id !== currentUserId) {
        return { success: false, error: 'Unable to verify the signed-in user' }
      }
      const { data, error } = await supabase
        .from('conversation_members')
        .delete()
        .eq('conversation_id', conversationId)
        .eq('user_id', authResult.user.id)
        .select('conversation_id')
        .maybeSingle()
      if (!error && data) return { success: true, error: null }
      if (!error) return { success: false, error: 'Group membership was not found' }

      // Confirm whether the delete committed before its response was lost.
      const { data: remaining, error: readError } = await supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('conversation_id', conversationId)
        .eq('user_id', authResult.user.id)
        .maybeSingle()
      if (!readError && !remaining) return { success: true, error: null }
      return { success: false, error: error.message || 'Could not leave group' }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not leave group'
      return { success: false, error: message }
    }
  },

  subscribeToConversationChanges(userId: string, onChange: () => void) {
    const channel = supabase
      .channel(`chat-conversation-management:${userId}:${++chatSubscriptionSequence}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversations' },
        (payload) => {
          if (payload.new.name !== payload.old.name) onChange()
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_members',
          filter: `user_id=eq.${userId}`,
        },
        onChange
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  },

  // =========================================================================
  // 8. Realtime Subscriptions
  // =========================================================================

  subscribeToMessages(
    conversationId: string,
    onMessage: (message: Message) => void,
    onMessageUpdate?: (message: Message) => void,
    onResubscribed?: () => void,
    onSubscriptionError?: (error: string) => void
  ) {
    const seenMessageIds = new Set<string>()
    let hasSubscribed = false

    const channel = supabase
      .channel(`chat:${conversationId}:${++chatSubscriptionSequence}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const raw = payload.new as {
            id: string
            conversation_id: string
            sender_id: string
            content: string
            is_deleted_for_all?: boolean
            created_at: string
          }
          if (seenMessageIds.has(raw.id)) {
            return
          }
          seenMessageIds.add(raw.id)

          const { data: sender } = await supabase
            .from('conversation_member_profiles')
            .select('id, full_name, avatar_url, role')
            .eq('conversation_id', conversationId)
            .eq('id', raw.sender_id)
            .maybeSingle()

          const isDelForAll = Boolean(raw.is_deleted_for_all)
          onMessage({
            ...raw,
            is_deleted_for_all: isDelForAll,
            content: isDelForAll ? '' : raw.content,
            sender: sender ? toSafeProfile(sender) : undefined,
          } as Message)
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const raw = payload.new as {
            id: string
            conversation_id: string
            sender_id: string
            content: string
            is_deleted_for_all?: boolean
            deleted_at?: string
            created_at: string
          }
          const isDelForAll = Boolean(raw.is_deleted_for_all)

          const { data: sender } = await supabase
            .from('conversation_member_profiles')
            .select('id, full_name, avatar_url, role')
            .eq('conversation_id', conversationId)
            .eq('id', raw.sender_id)
            .maybeSingle()

          const updatedMsg: Message = {
            ...raw,
            is_deleted_for_all: isDelForAll,
            content: isDelForAll ? '' : raw.content,
            sender: sender ? toSafeProfile(sender) : undefined,
          }

          if (onMessageUpdate) {
            onMessageUpdate(updatedMsg)
          }
        }
      )
      .subscribe((status, error) => {
        if (status === 'SUBSCRIBED') {
          if (hasSubscribed) onResubscribed?.()
          hasSubscribed = true
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          onSubscriptionError?.(error?.message || 'Chat Realtime is unavailable.')
        }
      })

    return () => {
      seenMessageIds.clear()
      supabase.removeChannel(channel)
    }
  },

  subscribeToMessageDeletionsForMe(
    conversationId: string,
    currentUserId: string,
    onMessageDeleted: (messageId: string) => void,
    onSubscriptionError?: (error: string) => void
  ) {
    const channel = supabase
      .channel(`chat-deletions:${conversationId}:${currentUserId}:${++chatSubscriptionSequence}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'message_user_deletions',
          filter: `user_id=eq.${currentUserId}`,
        },
        async (payload) => {
          const messageId = (payload.new as { message_id?: string }).message_id
          if (!messageId) return
          const { data, error } = await supabase
            .from('messages')
            .select('id,conversation_id')
            .eq('id', messageId)
            .eq('conversation_id', conversationId)
            .maybeSingle()
          if (error) {
            onSubscriptionError?.(error.message)
          } else if (data) {
            onMessageDeleted(messageId)
          }
        }
      )
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          onSubscriptionError?.(error?.message || 'Deletion Realtime is unavailable.')
        }
      })

    return () => supabase.removeChannel(channel)
  },
}
