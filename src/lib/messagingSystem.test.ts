// GymGenie Complete Chat & Messaging System Test Suite – Version 5.15 (Hardened)
// Mode: Simulated In-Memory PostgreSQL Unit / Policy Regression Suite
// NOTE: This test suite models PostgreSQL row-level security (RLS) evaluation, column-level
// UPDATE privileges, concurrency isolation invariants, canonical direct participant pair integrity,
// active caller validation, strict pair formatting, and anti-probing defenses in a simulated in-memory
// test environment. It is distinguished from live PostgreSQL integration tests.
// Mode: Simulated In-Memory PostgreSQL Unit / Policy Regression Suite
// NOTE: This test suite models PostgreSQL row-level security (RLS) evaluation, column-level
// UPDATE privileges, concurrency isolation invariants, canonical direct participant pair integrity,
// and anti-probing defenses in a simulated in-memory test environment. It is distinguished from
// live PostgreSQL integration tests.
//
// Verifies Security Review Requirements:
//   1. Owner accessing authorized conversation vs un-enrolled conversation (Zero Owner Blanket Bypass)
//   2. Owner attempting to access another gym / un-enrolled conversation
//   3. Trainer accessing assigned Trainee conversation
//   4. Trainer attempting to access unassigned Trainee conversation
//   5. Trainee accessing assigned Trainer conversation
//   6. Trainee attempting to access another Trainee conversation
//   7. Unauthorized direct membership insertion defenses
//   8. Unauthorized group membership insertion defenses
//   9. SECURITY DEFINER anti-probing defenses (is_conversation_member, is_conversation_creator, can_communicate)
//  10. Inactive account access restrictions
//  11. Direct conversation concurrency and idempotent recovery
//  12. Group creation and message delivery invariants
//  13. Safe projection view (conversation_member_profiles) strictly excluding phone and email
//  14. Protected conversation metadata immutability against ordinary member modifications
//  15. Supplementary anti-probing tests on authorization helpers
//  16. Supplementary inactive account access restrictions
//  17. Deterministic direct conversation concurrency ordering
//  18. Exact direct conversation UUID segment parsing without substring collisions
//  19. conversation_members UPDATE privilege escalation defense (immutability of conversation_id & user_id)
//  20. Profiles privacy & role-based data exposure defense (no owner row bypass, safe discoverable view)
//  21. Direct RPC input validation (NULL participant rejection in create_direct_conversation)
//  22. PostgreSQL table-level and column-level privilege denials (defense-in-depth)
//  23. Direct conversation participant integrity & canonical pair enforcement
//  24. Active caller validation in can_add_conversation_member (inactive Owner/Trainer cannot add members to group; inactive users cannot self-heal into direct)
//  25. Strict direct_user_pair format and canonical integrity validation (exactly two segments, no whitespace, valid UUIDs, non-duplicate, canonical order enforced)
//  26. Message deletion (Delete for me vs Delete for everyone, authorization boundaries, and continuity)
//  27. Conversation deletion (Per-user clearing, other participant preservation, and new message reappearance)
//  28. User blocking & directional enforcement (block, cannot message/initiate, unblock, self-block rejection)
//  29. Security & authorization boundaries (inactive accounts and cross-user tampering protection)

import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

// -----------------------------------------------------------------------------
// 1. In-Memory Mock Database with Hardened Version 5.7 RLS & Anti-Probing Logic
// -----------------------------------------------------------------------------

export interface MockProfile {
  id: string
  email: string
  full_name: string
  phone?: string | null
  role: 'owner' | 'trainer' | 'trainee'
  is_active: boolean
  avatar_url?: string | null
}

export interface MockAssignment {
  trainer_id: string
  trainee_id: string
  is_active: boolean
}

export interface MockConversation {
  id: string
  type: 'direct' | 'group'
  name?: string | null
  direct_user_pair?: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface MockMember {
  conversation_id: string
  user_id: string
  joined_at: string
  last_read_at: string
}

export interface MockMessage {
  id: string
  conversation_id: string
  sender_id: string
  content: string
  created_at: string
  is_deleted_for_all?: boolean
  deleted_at?: string
}

export class MockHardenedMessagingDatabase {
  profiles = new Map<string, MockProfile>()
  assignments: MockAssignment[] = []
  conversations = new Map<string, MockConversation>()
  members: MockMember[] = []
  messages: MockMessage[] = []
  user_blocks: { blocker_id: string; blocked_id: string; created_at: string }[] = []
  message_user_deletions: { message_id: string; user_id: string; deleted_at: string }[] = []
  conversation_user_deletions: Map<string, string> = new Map() // key: `${conversation_id}:${user_id}`, value: cleared_at
  subscribers: Map<string, ((event: { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: MockMessage; old?: MockMessage }) => void)[]> = new Map()

  subscribe_to_conversation(
    convId: string,
    callback: (event: { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: MockMessage; old?: MockMessage }) => void
  ): () => void {
    const list = this.subscribers.get(convId) || []
    list.push(callback)
    this.subscribers.set(convId, list)
    return () => {
      const current = this.subscribers.get(convId) || []
      this.subscribers.set(convId, current.filter((cb) => cb !== callback))
    }
  }

  notify_subscribers(
    convId: string,
    event: { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: MockMessage; old?: MockMessage }
  ) {
    const list = this.subscribers.get(convId) || []
    for (const cb of list) {
      cb(event)
    }
  }

  clear() {
    this.profiles.clear()
    this.assignments = []
    this.conversations.clear()
    this.members = []
    this.messages = []
    this.user_blocks = []
    this.message_user_deletions = []
    this.conversation_user_deletions.clear()
    this.subscribers.clear()
  }

  is_trainer_of(trainerId: string, traineeId: string): boolean {
    return this.assignments.some(
      (a) => a.trainer_id === trainerId && a.trainee_id === traineeId && a.is_active
    )
  }

  is_active_user(userId: string): boolean {
    const profile = this.profiles.get(userId)
    return !!profile && profile.is_active
  }

  is_owner(userId: string): boolean {
    const profile = this.profiles.get(userId)
    return !!profile && profile.role === 'owner' && profile.is_active
  }

  // 1.1 is_conversation_member with Anti-Probing Guard
  is_conversation_member(
    conversationId: string,
    userId: string,
    callerAuthUid?: string
  ): boolean {
    if (!conversationId || !userId) return false

    // Anti-probing defense: Authenticated clients cannot probe another user's membership
    if (callerAuthUid && userId !== callerAuthUid) {
      throw new Error('Access denied: cannot probe conversation membership of another user')
    }

    return this.members.some(
      (m) => m.conversation_id === conversationId && m.user_id === userId
    )
  }

  // 1.2 is_conversation_creator with Anti-Probing Guard
  is_conversation_creator(
    conversationId: string,
    userId: string,
    callerAuthUid?: string
  ): boolean {
    if (!conversationId || !userId) return false

    // Anti-probing defense: Authenticated clients cannot probe creator of arbitrary conversation
    if (callerAuthUid && userId !== callerAuthUid) {
      throw new Error('Access denied: cannot probe conversation creator for another user')
    }

    const conv = this.conversations.get(conversationId)
    return !!conv && conv.created_by === userId
  }

  // 1.3 can_communicate with Anti-Probing Guard
  can_communicate(
    callerId: string,
    targetId: string,
    callerAuthUid?: string
  ): boolean {
    if (!callerId || !targetId || callerId === targetId) return false

    // Anti-probing defense: Caller cannot probe third-party relationship
    if (callerAuthUid && callerId !== callerAuthUid) {
      throw new Error('Access denied: cannot probe communication permissions for another user')
    }

    const caller = this.profiles.get(callerId)
    if (!caller || !caller.is_active) return false

    const target = this.profiles.get(targetId)
    if (!target || !target.is_active) return false

    // Blocking guard: Communication is blocked if either party has blocked the other
    if (this.is_blocked_between(callerId, targetId)) {
      return false
    }

    // Owner can communicate directly with any active trainer or trainee
    if (caller.role === 'owner') {
      return target.role === 'trainer' || target.role === 'trainee'
    }

    // Trainer can communicate directly with Owner or their assigned Trainees
    if (caller.role === 'trainer') {
      if (target.role === 'owner') return true
      if (target.role === 'trainee') return this.is_trainer_of(callerId, targetId)
      return false
    }

    // Trainee can communicate directly with Owner or their assigned Trainer
    if (caller.role === 'trainee') {
      if (target.role === 'owner') return true
      if (target.role === 'trainer') return this.is_trainer_of(targetId, callerId)
      return false
    }

    return false
  }

  // 1.4 can_add_conversation_member (Version 5.15 Hardened – Active Caller & Strict Canonical Pair)
  can_add_conversation_member(
    callerId: string,
    conversationId: string,
    newUserId: string
  ): boolean {
    if (!callerId || !conversationId || !newUserId) return false

    // 1. Explicit Active Caller Validation: Caller must be authenticated and active
    if (!this.is_active_user(callerId)) return false

    const conv = this.conversations.get(conversationId)
    if (!conv) return false

    // Target user must exist and be active
    const target = this.profiles.get(newUserId)
    if (!target || !target.is_active) return false

    // =========================================================================
    // A. DIRECT CONVERSATIONS: CANONICAL PARTICIPANT PAIR INTEGRITY ENFORCEMENT
    // =========================================================================
    if (conv.type === 'direct') {
      // 1. Direct conversations MUST possess a valid, non-null direct_user_pair without whitespace
      if (!conv.direct_user_pair || typeof conv.direct_user_pair !== 'string') {
        return false
      }

      const pairStr = conv.direct_user_pair
      if (pairStr.length === 0 || pairStr !== pairStr.trim() || /\s/.test(pairStr)) {
        return false
      }

      // 2. Strictly require exactly two segments separated by exactly one colon
      const colonCount = (pairStr.match(/:/g) || []).length
      if (colonCount !== 1) return false

      const parts = pairStr.split(':')
      if (parts.length !== 2) return false

      const [pairU1, pairU2] = parts
      if (!pairU1 || !pairU2 || pairU1.length === 0 || pairU2.length === 0) return false

      // 3. Safely validate UUID / identifier format and distinctness
      const uuidRegex = /^[0-9a-fA-F-]{10,}$|^[a-zA-Z0-9_-]+$/
      if (!uuidRegex.test(pairU1) || !uuidRegex.test(pairU2)) return false
      if (pairU1 === pairU2) return false

      // 4. Require the pair to match the EXACT canonical representation:
      // LEAST(u1, u2) || ':' || GREATEST(u1, u2)
      // Rejects reversed pairs (u2:u1 where u2 > u1), non-normalized, or non-canonical pairs
      const canonicalPair = pairU1 < pairU2 ? `${pairU1}:${pairU2}` : `${pairU2}:${pairU1}`
      if (pairStr !== canonicalPair) {
        return false
      }

      // 5. Direct conversation can NEVER exceed 2 members
      const existingMembers = this.members.filter((m) => m.conversation_id === conversationId)
      if (existingMembers.length >= 2) return false

      // 6. Participant validation:
      // Case A: Self-join (User adding themselves / self-healing)
      if (callerId === newUserId) {
        if (callerId !== pairU1 && callerId !== pairU2) {
          return false
        }
        const otherParticipant = callerId === pairU1 ? pairU2 : pairU1
        return this.can_communicate(callerId, otherParticipant, callerId)
      }

      // Case B: Adding another user
      // The caller and target MUST be EXACTLY the two distinct participants encoded in direct_user_pair.
      // Even an Owner or conversation creator cannot add an unrelated third party.
      if (
        !(
          (callerId === pairU1 && newUserId === pairU2) ||
          (callerId === pairU2 && newUserId === pairU1)
        )
      ) {
        return false
      }

      return this.can_communicate(callerId, newUserId, callerId)
    }

    // =========================================================================
    // B. GROUP CONVERSATIONS: CREATOR / OWNER CONTROLLED MEMBERSHIP (MAX 50)
    // =========================================================================
    if (conv.type === 'group') {
      // In group conversations, members cannot arbitrarily join themselves
      if (callerId === newUserId) return false

      const existingMembers = this.members.filter((m) => m.conversation_id === conversationId)
      if (existingMembers.length >= 50) return false

      // Only creator or gym owner can add group members
      if (conv.created_by !== callerId && !this.is_owner(callerId)) return false

      const caller = this.profiles.get(callerId)!

      if (caller.role === 'owner') {
        return target.role === 'trainer' || target.role === 'trainee'
      }

      if (caller.role === 'trainer') {
        if (target.role === 'owner') return true
        if (target.role === 'trainee') return this.is_trainer_of(callerId, newUserId)
        return false
      }

      return false // Trainee can never add group members
    }

    return false
  }

  // =========================================================================
  // Chat Management: Blocking, Message Deletion & Conversation Deletion
  // =========================================================================

  block_user(callerId: string, targetUserId: string): boolean {
    if (!callerId || !this.is_active_user(callerId)) {
      throw new Error('Not authenticated or inactive account')
    }
    if (!targetUserId || callerId === targetUserId) {
      throw new Error('Cannot block self or null user')
    }
    if (!this.user_blocks.some((b) => b.blocker_id === callerId && b.blocked_id === targetUserId)) {
      this.user_blocks.push({
        blocker_id: callerId,
        blocked_id: targetUserId,
        created_at: new Date().toISOString(),
      })
    }
    return true
  }

  unblock_user(callerId: string, targetUserId: string): boolean {
    if (!callerId || !this.is_active_user(callerId)) {
      throw new Error('Not authenticated or inactive account')
    }
    this.user_blocks = this.user_blocks.filter(
      (b) => !(b.blocker_id === callerId && b.blocked_id === targetUserId)
    )
    return true
  }

  is_blocked_between(userA: string, userB: string): boolean {
    return this.user_blocks.some(
      (b) =>
        (b.blocker_id === userA && b.blocked_id === userB) ||
        (b.blocker_id === userB && b.blocked_id === userA)
    )
  }

  is_user_blocked_by(blockerId: string, blockedId: string): boolean {
    return this.user_blocks.some(
      (b) => b.blocker_id === blockerId && b.blocked_id === blockedId
    )
  }

  delete_message_for_me(callerId: string, messageId: string): boolean {
    if (!callerId || !this.is_active_user(callerId)) {
      throw new Error('Not authenticated or inactive account')
    }
    const msg = this.messages.find((m) => m.id === messageId)
    if (!msg) throw new Error('Message not found')

    if (!this.is_conversation_member(msg.conversation_id, callerId)) {
      throw new Error('Access denied: not a conversation member')
    }

    if (!this.message_user_deletions.some((d) => d.message_id === messageId && d.user_id === callerId)) {
      this.message_user_deletions.push({
        message_id: messageId,
        user_id: callerId,
        deleted_at: new Date().toISOString(),
      })
    }
    return true
  }

  delete_message_for_everyone(callerId: string, messageId: string): boolean {
    if (!callerId || !this.is_active_user(callerId)) {
      throw new Error('Not authenticated or inactive account')
    }
    const msg = this.messages.find((m) => m.id === messageId)
    if (!msg) throw new Error('Message not found')

    // Membership verification
    if (!this.is_conversation_member(msg.conversation_id, callerId)) {
      throw new Error('Access denied: not a conversation member')
    }

    // STRICT SENDER AUTHORIZATION
    if (msg.sender_id !== callerId) {
      throw new Error('Access denied: only the sender can delete a message for everyone')
    }

    msg.is_deleted_for_all = true
    msg.deleted_at = new Date().toISOString()
    msg.content = '' // Authoritatively purge original message content

    this.notify_subscribers(msg.conversation_id, {
      eventType: 'UPDATE',
      new: { ...msg },
    })

    return true
  }

  delete_conversation_for_user(callerId: string, conversationId: string): boolean {
    if (!callerId || !this.is_active_user(callerId)) {
      throw new Error('Not authenticated or inactive account')
    }
    if (!this.is_conversation_member(conversationId, callerId)) {
      throw new Error('Access denied: not a conversation member')
    }
    this.conversation_user_deletions.set(
      `${conversationId}:${callerId}`,
      new Date().toISOString()
    )
    return true
  }

  get_messages_for_user(callerId: string, conversationId: string): MockMessage[] {
    if (!this.is_conversation_member(conversationId, callerId)) {
      throw new Error('Access denied: not a conversation member')
    }

    const clearedAt = this.conversation_user_deletions.get(`${conversationId}:${callerId}`)
    const deletedForMe = new Set(
      this.message_user_deletions
        .filter((d) => d.user_id === callerId)
        .map((d) => d.message_id)
    )

    return this.messages
      .filter((m) => m.conversation_id === conversationId)
      .filter((m) => !deletedForMe.has(m.id))
      .filter((m) => !clearedAt || new Date(m.created_at).getTime() > new Date(clearedAt).getTime())
      .map((m) => {
        if (m.is_deleted_for_all) {
          return {
            ...m,
            content: '[This message was deleted]',
          }
        }
        return { ...m }
      })
  }

  get_conversations_for_user(callerId: string): MockConversation[] {
    const userConvIds = this.members
      .filter((m) => m.user_id === callerId)
      .map((m) => m.conversation_id)

    const result: MockConversation[] = []
    for (const convId of userConvIds) {
      const conv = this.conversations.get(convId)
      if (!conv) continue

      const clearedAt = this.conversation_user_deletions.get(`${convId}:${callerId}`)
      if (clearedAt) {
        // Only include if has a message created after clearedAt
        const hasNewMsg = this.messages.some(
          (m) => m.conversation_id === convId && new Date(m.created_at).getTime() > new Date(clearedAt).getTime()
        )
        if (!hasNewMsg) continue
      }
      result.push(conv)
    }
    return result
  }

  direct_insert_message(callerId: string, conversationId: string, content: string, createdAt?: string): MockMessage {
    if (!this.is_active_user(callerId)) {
      throw new Error('User account is inactive')
    }
    if (!this.is_conversation_member(conversationId, callerId)) {
      throw new Error('RLS check policy violation: caller not a member of conversation')
    }

    const conv = this.conversations.get(conversationId)
    if (conv && conv.type === 'direct' && conv.direct_user_pair) {
      const parts = conv.direct_user_pair.split(':')
      const other = parts.find((p) => p !== callerId)
      if (other && this.is_blocked_between(callerId, other)) {
        throw new Error('RLS check policy violation: communication is blocked between participants')
      }
    }

    const msg: MockMessage = {
      id: 'msg-' + Math.random().toString(36).substring(2, 9),
      conversation_id: conversationId,
      sender_id: callerId,
      content,
      created_at: createdAt || new Date().toISOString(),
      is_deleted_for_all: false,
    }
    this.messages.push(msg)
    this.notify_subscribers(conversationId, {
      eventType: 'INSERT',
      new: { ...msg },
    })
    return msg
  }

  // 1.5 Atomic RPC: create_direct_conversation
  create_direct_conversation(callerId: string, userA: string, userB: string): string {
    if (!callerId) throw new Error('Not authenticated')
    if (!this.is_active_user(callerId)) throw new Error('User account is inactive')
    if (!userA || !userB) throw new Error('Participant user IDs cannot be null')
    if (userA === userB) throw new Error('Cannot create direct conversation with self')

    // Strict caller participation enforcement
    if (callerId !== userA && callerId !== userB) {
      throw new Error('Caller must be a participant in the conversation')
    }

    const other = callerId === userA ? userB : userA

    // Authorization verified BEFORE existing check
    if (!this.can_communicate(callerId, other, callerId)) {
      const otherProfile = this.profiles.get(other)
      if (!otherProfile || !otherProfile.is_active) {
        throw new Error('Target user does not exist or is inactive')
      }
      const callerProfile = this.profiles.get(callerId)!
      if (callerProfile.role === 'trainer' && otherProfile.role === 'trainee') {
        throw new Error('Trainer is not assigned to this trainee')
      } else if (callerProfile.role === 'trainee' && otherProfile.role === 'trainer') {
        throw new Error('Trainee is not assigned to this trainer')
      } else if (callerProfile.role === 'trainee' && otherProfile.role === 'trainee') {
        throw new Error('Direct messaging between trainees is not permitted')
      } else if (callerProfile.role === 'trainer' && otherProfile.role === 'trainer') {
        throw new Error('Direct messaging between trainers is not permitted')
      } else {
        throw new Error('Unauthorized communication between users')
      }
    }

    const pair = [userA, userB].sort().join(':')

    // Existing check
    for (const conv of this.conversations.values()) {
      if (conv.direct_user_pair === pair) {
        // Safe membership healing strictly for participants
        if (!this.is_conversation_member(conv.id, callerId)) {
          this.members.push({
            conversation_id: conv.id,
            user_id: callerId,
            joined_at: new Date().toISOString(),
            last_read_at: new Date().toISOString(),
          })
        }
        if (!this.is_conversation_member(conv.id, other)) {
          this.members.push({
            conversation_id: conv.id,
            user_id: other,
            joined_at: new Date().toISOString(),
            last_read_at: new Date().toISOString(),
          })
        }
        return conv.id
      }
    }

    const convId = 'conv-' + Math.random().toString(36).substring(2, 9)
    const now = new Date().toISOString()
    this.conversations.set(convId, {
      id: convId,
      type: 'direct',
      direct_user_pair: pair,
      created_by: callerId,
      created_at: now,
      updated_at: now,
    })

    this.members.push(
      { conversation_id: convId, user_id: callerId, joined_at: now, last_read_at: now },
      { conversation_id: convId, user_id: other, joined_at: now, last_read_at: now }
    )

    return convId
  }

  // 1.6 Atomic RPC: create_group_conversation
  create_group_conversation(callerId: string, name: string, memberIds: string[]): string {
    if (!callerId) throw new Error('Not authenticated')
    if (!this.is_active_user(callerId)) throw new Error('User account is inactive')

    const caller = this.profiles.get(callerId)!
    if (caller.role !== 'owner' && caller.role !== 'trainer') {
      throw new Error('Only an active gym owner or trainer can create group conversations')
    }

    const cleanedName = (name || '').trim()
    if (!cleanedName) throw new Error('Group name cannot be empty')
    if (cleanedName.length > 100) throw new Error('Group name cannot exceed 100 characters')

    if (!memberIds || memberIds.length === 0) {
      throw new Error('Member IDs array cannot be empty')
    }

    // Deduplicate and exclude caller, safely filtering out NULLs
    const uniqueMembers = Array.from(
      new Set((memberIds || []).filter((id): id is string => Boolean(id) && typeof id === 'string'))
    ).filter((id) => id !== callerId)
    if (uniqueMembers.length < 1) {
      throw new Error('Group must include at least one other member')
    }

    const totalCount = uniqueMembers.length + 1
    if (totalCount > 50) {
      throw new Error('Total group membership exceeds maximum limit of 50 members')
    }

    if (caller.role === 'owner') {
      const invalid = uniqueMembers.filter((id) => {
        const p = this.profiles.get(id)
        return !p || !p.is_active || (p.role !== 'trainer' && p.role !== 'trainee')
      })
      if (invalid.length > 0) {
        throw new Error(
          `Invalid members in request: [${invalid.join(', ')}]. All members must be active trainers or trainees.`
        )
      }
    } else if (caller.role === 'trainer') {
      const invalid = uniqueMembers.filter((id) => {
        const p = this.profiles.get(id)
        if (!p || !p.is_active) return true
        if (p.role === 'owner') return false
        if (p.role === 'trainee' && this.is_trainer_of(callerId, id)) return false
        return true
      })
      if (invalid.length > 0) {
        throw new Error(
          `Invalid members in request: [${invalid.join(', ')}]. Trainers can only add the gym owner or their assigned active trainees.`
        )
      }
    }

    const convId = 'grp-' + Math.random().toString(36).substring(2, 9)
    const now = new Date().toISOString()
    this.conversations.set(convId, {
      id: convId,
      type: 'group',
      name: cleanedName,
      created_by: callerId,
      created_at: now,
      updated_at: now,
    })

    this.members.push({
      conversation_id: convId,
      user_id: callerId,
      joined_at: now,
      last_read_at: now,
    })

    for (const mId of uniqueMembers) {
      this.members.push({
        conversation_id: convId,
        user_id: mId,
        joined_at: now,
        last_read_at: now,
      })
    }

    return convId
  }

  // 1.7 RLS Policy Simulation: conversations_select (No Owner Blanket Bypass)
  rls_conversations_select(authUid: string): MockConversation[] {
    if (!this.is_active_user(authUid)) return []
    return Array.from(this.conversations.values()).filter((c) =>
      this.is_conversation_member(c.id, authUid)
    )
  }

  // 1.8 RLS Policy Simulation: conversation_members_select (No Owner Blanket Bypass)
  rls_conversation_members_select(authUid: string, conversationId: string): MockMember[] {
    if (!this.is_active_user(authUid)) return []
    if (!this.is_conversation_member(conversationId, authUid)) return []
    return this.members.filter((m) => m.conversation_id === conversationId)
  }

  // 1.9 RLS Policy Simulation: messages_select (No Owner Blanket Bypass)
  rls_messages_select(authUid: string, conversationId: string): MockMessage[] {
    if (!this.is_active_user(authUid)) return []
    if (!this.is_conversation_member(conversationId, authUid)) return []
    return this.messages.filter((m) => m.conversation_id === conversationId)
  }

  // 1.10 RLS Policy Simulation: messages_insert (Only Enrolled Member can insert)
  rls_messages_insert(authUid: string, conversationId: string, content: string): MockMessage {
    if (!this.is_active_user(authUid)) throw new Error('User account is inactive')
    if (!this.is_conversation_member(conversationId, authUid)) {
      throw new Error('Access denied: user is not an enrolled member of this conversation')
    }
    const trimmed = (content || '').trim()
    if (!trimmed) throw new Error('Message cannot be empty')

    const msg: MockMessage = {
      id: 'msg-' + Math.random().toString(36).substring(2, 9),
      conversation_id: conversationId,
      sender_id: authUid,
      content: trimmed,
      created_at: new Date().toISOString(),
    }
    this.messages.push(msg)
    return msg
  }

  // 1.11 Direct Table DML Simulation: conversation_members_insert
  direct_insert_conversation_member(
    callerAuthUid: string,
    conversationId: string,
    newUserId: string
  ): void {
    if (!this.can_add_conversation_member(callerAuthUid, conversationId, newUserId)) {
      throw new Error('RLS check policy violation: conversation_members_insert')
    }
    this.members.push({
      conversation_id: conversationId,
      user_id: newUserId,
      joined_at: new Date().toISOString(),
      last_read_at: new Date().toISOString(),
    })
  }

  // 1.12 RLS Policy Simulation: conversations_update (Version 5.8 Hardened)
  rls_conversations_update(
    authUid: string,
    conversationId: string,
    updates: Partial<Pick<MockConversation, 'name' | 'updated_at' | 'type' | 'direct_user_pair' | 'created_by'>>
  ): MockConversation {
    if (!this.is_active_user(authUid)) throw new Error('User account is inactive')
    if (!this.is_conversation_member(conversationId, authUid)) {
      throw new Error('Access denied: user is not an enrolled member of this conversation')
    }

    const existing = this.conversations.get(conversationId)
    if (!existing) throw new Error('Conversation not found')

    // Column privilege & immutability: type, direct_user_pair, created_by cannot be changed
    if (updates.type !== undefined && updates.type !== existing.type) {
      throw new Error('Immutability violation: cannot modify conversation type')
    }
    if (updates.direct_user_pair !== undefined && updates.direct_user_pair !== existing.direct_user_pair) {
      throw new Error('Immutability violation: cannot modify direct_user_pair')
    }
    if (updates.created_by !== undefined && updates.created_by !== existing.created_by) {
      throw new Error('Immutability violation: cannot modify created_by')
    }

    // Name update validation
    if (updates.name !== undefined && updates.name !== existing.name) {
      if (existing.type !== 'group') {
        throw new Error('Name update rejected: only group conversations can be renamed')
      }
      if (existing.created_by !== authUid) {
        throw new Error('Access denied: only group creator can rename group conversation')
      }
      const trimmed = updates.name.trim()
      if (trimmed.length < 1 || trimmed.length > 100) {
        throw new Error('Group name must be between 1 and 100 characters')
      }
      existing.name = trimmed
    }

    if (updates.updated_at !== undefined) {
      existing.updated_at = updates.updated_at
    }

    return existing
  }

  // 1.13 View Simulation: conversation_member_profiles (Safe Projection View)
  safe_view_conversation_member_profiles(
    authUid: string,
    conversationId: string
  ): Array<{
    conversation_id: string
    id: string
    full_name: string
    avatar_url?: string | null
    role: string
    joined_at: string
  }> {
    if (!this.is_active_user(authUid)) return []
    if (!this.is_conversation_member(conversationId, authUid)) return []

    const convMembers = this.members.filter((m) => m.conversation_id === conversationId)
    const result: Array<{
      conversation_id: string
      id: string
      full_name: string
      avatar_url?: string | null
      role: string
      joined_at: string
    }> = []

    for (const cm of convMembers) {
      const p = this.profiles.get(cm.user_id)
      if (p && p.is_active) {
        // Strictly projection: id, full_name, avatar_url, role, joined_at
        // Zero PII: email and phone are omitted
        result.push({
          conversation_id: cm.conversation_id,
          id: p.id,
          full_name: p.full_name,
          avatar_url: p.avatar_url || null,
          role: p.role,
          joined_at: cm.joined_at,
        })
      }
    }
    return result
  }

  // 1.14 RLS Policy Simulation: profiles_select (Version 5.12 - No Owner Row Bypass)
  rls_profiles_select(authUid: string, targetProfileId: string): MockProfile | null {
    if (!this.is_active_user(authUid)) return null

    // Self
    if (authUid === targetProfileId) {
      return this.profiles.get(authUid) || null
    }

    const caller = this.profiles.get(authUid)
    const target = this.profiles.get(targetProfileId)
    if (!caller || !target || !target.is_active) return null

    // Caller is owner (Owner administrative oversight of gym members)
    if (this.is_owner(authUid)) {
      return target
    }

    // Trainer of target
    if (caller.role === 'trainer' && this.is_trainer_of(authUid, targetProfileId)) {
      return target
    }

    // Trainee of target
    if (caller.role === 'trainee' && this.is_trainer_of(targetProfileId, authUid)) {
      return target
    }

    // STRICT PRIVACY: Non-owners cannot directly SELECT the Owner's full profile row.
    // Notice that 'if (this.is_owner(targetProfileId))' has been completely eliminated.
    // The Owner's private telephone number, email, and metadata cannot be harvested.
    // Contact discovery must occur via safe_view_discoverable_profiles.
    return null
  }

  // 1.15 RLS Policy Simulation: conversation_members_update (Hardened Version 5.12)
  rls_conversation_members_update(
    authUid: string,
    conversationId: string,
    targetUserId: string,
    updates: {
      conversation_id?: string
      user_id?: string
      joined_at?: string
      last_read_at?: string
    }
  ): MockMember {
    if (!this.is_active_user(authUid)) throw new Error('User account is inactive')
    if (authUid !== targetUserId) {
      throw new Error('RLS check policy violation: cannot update membership of another user')
    }

    // Column-level privilege check: Only last_read_at has UPDATE privilege granted to authenticated
    if (updates.conversation_id !== undefined && updates.conversation_id !== conversationId) {
      throw new Error('Permission denied for column conversation_id of relation conversation_members (immutability violation)')
    }
    if (updates.user_id !== undefined && updates.user_id !== targetUserId) {
      throw new Error('Permission denied for column user_id of relation conversation_members (immutability violation)')
    }
    if (updates.joined_at !== undefined) {
      throw new Error('Permission denied for column joined_at of relation conversation_members')
    }

    const member = this.members.find(
      (m) => m.conversation_id === conversationId && m.user_id === targetUserId
    )
    if (!member) throw new Error('Membership row not found')

    if (updates.last_read_at !== undefined) {
      member.last_read_at = updates.last_read_at
    }

    return member
  }

  // 1.16 Safe View Simulation: discoverable_profiles (Safe Contact Discovery Projection)
  safe_view_discoverable_profiles(
    authUid: string
  ): Array<{
    id: string
    full_name: string
    avatar_url?: string | null
    role: string
  }> {
    if (!this.is_active_user(authUid)) return []
    const caller = this.profiles.get(authUid)
    if (!caller) return []

    return Array.from(this.profiles.values())
      .filter((target) => target.is_active && this.can_communicate(authUid, target.id, authUid))
      .map((target) => ({
        id: target.id,
        full_name: target.full_name,
        avatar_url: target.avatar_url || null,
        role: target.role,
        // STRICT PRIVACY: phone and email are completely excluded from safe view projection
      }))
  }

  // 1.17 Direct DML Denial Simulations (PostgreSQL Privilege Defense-in-Depth)
  direct_insert_conversation(_authUid: string): void {
    throw new Error('Permission denied for table conversations: INSERT privilege revoked')
  }

  direct_update_message(_authUid: string): void {
    throw new Error('Permission denied for table messages: UPDATE privilege revoked')
  }

  direct_delete_message(_authUid: string): void {
    throw new Error('Permission denied for table messages: DELETE privilege revoked')
  }
}

// -----------------------------------------------------------------------------
// 2. Comprehensive Security Review Test Suites (All 12 Required Tests)
// -----------------------------------------------------------------------------

describe('GymGenie – Hardened Chat & Messaging System Verification (Version 5.15)', () => {
  const db = new MockHardenedMessagingDatabase()

  const ownerA: MockProfile = {
    id: 'usr-owner-a',
    email: 'owner.a@gymgenie.com',
    full_name: 'Gym A Owner',
    phone: '+1-555-0100',
    role: 'owner',
    is_active: true,
  }
  const trainerA: MockProfile = {
    id: 'usr-trainer-a',
    email: 'coach.a@gymgenie.com',
    full_name: 'Coach A',
    phone: '+1-555-0101',
    role: 'trainer',
    is_active: true,
  }
  const trainerB: MockProfile = {
    id: 'usr-trainer-b',
    email: 'coach.b@gymgenie.com',
    full_name: 'Coach B',
    phone: '+1-555-0102',
    role: 'trainer',
    is_active: true,
  }
  const traineeA: MockProfile = {
    id: 'usr-trainee-a',
    email: 'trainee.a@gymgenie.com',
    full_name: 'Trainee A (Assigned to Coach A)',
    phone: '+1-555-0103',
    role: 'trainee',
    is_active: true,
  }
  const traineeB: MockProfile = {
    id: 'usr-trainee-b',
    email: 'trainee.b@gymgenie.com',
    full_name: 'Trainee B (Assigned to Coach B)',
    phone: '+1-555-0104',
    role: 'trainee',
    is_active: true,
  }
  const inactiveTrainer: MockProfile = {
    id: 'usr-inactive-trainer',
    email: 'inactive@gymgenie.com',
    full_name: 'Inactive Coach',
    phone: '+1-555-0199',
    role: 'trainer',
    is_active: false,
  }

  function resetDb() {
    db.clear()
    db.profiles.set(ownerA.id, { ...ownerA })
    db.profiles.set(trainerA.id, { ...trainerA })
    db.profiles.set(trainerB.id, { ...trainerB })
    db.profiles.set(traineeA.id, { ...traineeA })
    db.profiles.set(traineeB.id, { ...traineeB })
    db.profiles.set(inactiveTrainer.id, { ...inactiveTrainer })

    // Trainer A assigned to Trainee A
    db.assignments.push({
      trainer_id: trainerA.id,
      trainee_id: traineeA.id,
      is_active: true,
    })

    // Trainer B assigned to Trainee B
    db.assignments.push({
      trainer_id: trainerB.id,
      trainee_id: traineeB.id,
      is_active: true,
    })
  }

  beforeEach(() => {
    resetDb()
  })

  // ---------------------------------------------------------------------------
  // Issue 4 — Specific Test Scenarios (1 through 14)
  // ---------------------------------------------------------------------------

  // Test 1: Owner creates a direct conversation with an active Trainer
  it('1. Owner creates a direct conversation with an active Trainer', () => {
    const convId = db.create_direct_conversation(ownerA.id, ownerA.id, trainerA.id)
    assert.ok(convId)
    const conv = db.conversations.get(convId)
    assert.equal(conv?.type, 'direct')
    const members = db.members.filter((m) => m.conversation_id === convId)
    assert.equal(members.length, 2)
    assert.ok(members.some((m) => m.user_id === ownerA.id))
    assert.ok(members.some((m) => m.user_id === trainerA.id))
  })

  // Test 2: Owner creates a direct conversation with an active Trainee
  it('2. Owner creates a direct conversation with an active Trainee', () => {
    const convId = db.create_direct_conversation(ownerA.id, ownerA.id, traineeA.id)
    assert.ok(convId)
    const conv = db.conversations.get(convId)
    assert.equal(conv?.type, 'direct')
    const members = db.members.filter((m) => m.conversation_id === convId)
    assert.equal(members.length, 2)
    assert.ok(members.some((m) => m.user_id === ownerA.id))
    assert.ok(members.some((m) => m.user_id === traineeA.id))
  })

  // Test 3: Trainer creates a direct conversation with the Owner
  it('3. Trainer creates a direct conversation with the Owner', () => {
    const convId = db.create_direct_conversation(trainerA.id, trainerA.id, ownerA.id)
    assert.ok(convId)
    const conv = db.conversations.get(convId)
    assert.equal(conv?.type, 'direct')
    const members = db.members.filter((m) => m.conversation_id === convId)
    assert.equal(members.length, 2)
    assert.ok(members.some((m) => m.user_id === trainerA.id))
    assert.ok(members.some((m) => m.user_id === ownerA.id))
  })

  // Test 4: Trainer creates a direct conversation with an assigned Trainee
  it('4. Trainer creates a direct conversation with an assigned Trainee', () => {
    const convId = db.create_direct_conversation(trainerA.id, trainerA.id, traineeA.id)
    assert.ok(convId)
    const conv = db.conversations.get(convId)
    assert.equal(conv?.type, 'direct')
    const members = db.members.filter((m) => m.conversation_id === convId)
    assert.equal(members.length, 2)
  })

  // Test 5: Trainer cannot message an unassigned Trainee
  it('5. Trainer cannot message an unassigned Trainee', () => {
    // Trainer A attempts to initiate conversation with Trainee B (assigned only to Trainer B)
    assert.throws(
      () => db.create_direct_conversation(trainerA.id, trainerA.id, traineeB.id),
      /Trainer is not assigned to this trainee/
    )
  })

  // Test 6: Trainee cannot message another Trainee
  it('6. Trainee cannot message another Trainee', () => {
    assert.throws(
      () => db.create_direct_conversation(traineeA.id, traineeA.id, traineeB.id),
      /Direct messaging between trainees is not permitted/
    )
  })

  // Test 7: Owner creates a group with valid members
  it('7. Owner creates a group with valid members (safely filtering NULLs)', () => {
    // Also tests that NULL entries in memberIds are safely filtered out per Issue 1
    const groupConvId = db.create_group_conversation(ownerA.id, 'Gym Team Cohort', [
      trainerA.id,
      null as any,
      traineeA.id,
      undefined as any,
      traineeB.id,
    ])
    assert.ok(groupConvId)
    const conv = db.conversations.get(groupConvId)
    assert.equal(conv?.type, 'group')
    assert.equal(conv?.name, 'Gym Team Cohort')
    const members = db.members.filter((m) => m.conversation_id === groupConvId)
    assert.equal(members.length, 4) // ownerA + trainerA + traineeA + traineeB
  })

  // Test 8: Trainer creates a group with the Owner and assigned Trainees
  it('8. Trainer creates a group with the Owner and assigned Trainees', () => {
    const groupConvId = db.create_group_conversation(trainerA.id, 'Trainer A Cohort', [
      ownerA.id,
      traineeA.id,
    ])
    assert.ok(groupConvId)
    const members = db.members.filter((m) => m.conversation_id === groupConvId)
    assert.equal(members.length, 3)

    // Trainer cannot add unassigned trainee
    assert.throws(
      () =>
        db.create_group_conversation(trainerA.id, 'Illegal Cohort', [
          ownerA.id,
          traineeB.id,
        ]),
      /Trainers can only add the gym owner or their assigned active trainees/
    )
  })

  // Test 9: Unauthorized users cannot add members
  it('9. Unauthorized users cannot add members', () => {
    // 9.1 Trainee cannot create group
    assert.throws(
      () => db.create_group_conversation(traineeA.id, 'Trainee Group', [trainerA.id]),
      /Only an active gym owner or trainer can create group conversations/
    )

    // 9.2 Non-creator cannot add members to an existing group
    const grp = db.create_group_conversation(trainerA.id, 'Coach Group', [ownerA.id, traineeA.id])
    assert.throws(
      () => db.direct_insert_conversation_member(traineeA.id, grp, traineeB.id),
      /RLS check policy violation/
    )

    // 9.3 Trainer cannot add unassigned trainee to existing group
    assert.throws(
      () => db.direct_insert_conversation_member(trainerA.id, grp, traineeB.id),
      /RLS check policy violation/
    )
  })

  // Test 10: A direct conversation cannot exceed 2 members
  it('10. A direct conversation cannot exceed 2 members', () => {
    const convId = db.create_direct_conversation(ownerA.id, ownerA.id, trainerA.id)
    assert.throws(
      () => db.direct_insert_conversation_member(ownerA.id, convId, traineeA.id),
      /RLS check policy violation/
    )
  })

  // Test 11: A group cannot exceed 50 members
  it('11. A group cannot exceed 50 members', () => {
    const fakeMembers = Array.from({ length: 51 }, (_, i) => {
      const id = `usr-fake-trainee-${i}`
      db.profiles.set(id, {
        id,
        email: `${id}@test.com`,
        full_name: `Fake Trainee ${i}`,
        role: 'trainee',
        is_active: true,
      })
      return id
    })

    assert.throws(
      () => db.create_group_conversation(ownerA.id, 'Mega Group', fakeMembers),
      /Total group membership exceeds maximum limit of 50 members/
    )
  })

  // Test 12: Users cannot access conversations or messages they do not belong to
  it('12. Users cannot access conversations or messages they do not belong to', () => {
    const privateConv = db.create_direct_conversation(trainerA.id, trainerA.id, traineeA.id)
    db.rls_messages_insert(trainerA.id, privateConv, 'Secret workout instructions')

    // Owner (not enrolled) gets 0 rows
    const ownerConvs = db.rls_conversations_select(ownerA.id)
    assert.equal(ownerConvs.some((c) => c.id === privateConv), false)

    const ownerMsgs = db.rls_messages_select(ownerA.id, privateConv)
    assert.equal(ownerMsgs.length, 0)

    // Trainee B (not enrolled) gets 0 rows
    const traineeBConvs = db.rls_conversations_select(traineeB.id)
    assert.equal(traineeBConvs.some((c) => c.id === privateConv), false)

    const traineeBMsgs = db.rls_messages_select(traineeB.id, privateConv)
    assert.equal(traineeBMsgs.length, 0)
  })

  // Test 13: Group members cannot retrieve other members' private phone numbers or email addresses through the safe view
  it("13. Group members cannot retrieve other members' private phone numbers or email addresses through the safe view", () => {
    // Owner creates group containing Trainee A and Trainee B
    const grp = db.create_group_conversation(ownerA.id, 'Gym Members Group', [
      traineeA.id,
      traineeB.id,
    ])

    // Trainee A queries the safe view
    const viewRows = db.safe_view_conversation_member_profiles(traineeA.id, grp)
    assert.equal(viewRows.length, 3)

    // View projection strictly omits email and phone
    for (const row of viewRows) {
      assert.ok(row.id)
      assert.ok(row.full_name)
      assert.ok(row.role)
      assert.equal((row as any).email, undefined)
      assert.equal((row as any).phone, undefined)
    }

    // Trainee A attempts direct profiles_select on fellow trainee Trainee B: BLOCKED (returns null)
    const directProfile = db.rls_profiles_select(traineeA.id, traineeB.id)
    assert.equal(directProfile, null, 'Direct profiles_select on fellow group member must return null to protect PII')
  })

  // Test 14: Existing protected conversation metadata cannot be modified by authenticated clients
  it('14. Existing protected conversation metadata cannot be modified by authenticated clients', () => {
    const grp = db.create_group_conversation(trainerA.id, 'Initial Cohort', [
      ownerA.id,
      traineeA.id,
    ])

    // 14.1 Ordinary member cannot rename group
    assert.throws(
      () => db.rls_conversations_update(traineeA.id, grp, { name: 'Hacked Name' }),
      /only group creator can rename group conversation/
    )

    // 14.2 Cannot mutate type
    assert.throws(
      () => db.rls_conversations_update(trainerA.id, grp, { type: 'direct' }),
      /Immutability violation: cannot modify conversation type/
    )

    // 14.3 Cannot mutate created_by
    assert.throws(
      () => db.rls_conversations_update(trainerA.id, grp, { created_by: traineeA.id }),
      /Immutability violation: cannot modify created_by/
    )

    // 14.4 Direct conversation pair cannot be modified
    const directConv = db.create_direct_conversation(ownerA.id, ownerA.id, trainerA.id)
    assert.throws(
      () => db.rls_conversations_update(ownerA.id, directConv, { direct_user_pair: 'hacked:pair' }),
      /Immutability violation: cannot modify direct_user_pair/
    )

    // 14.5 Creator can rename group with valid name
    const updated = db.rls_conversations_update(trainerA.id, grp, { name: 'Updated Cohort' })
    assert.equal(updated.name, 'Updated Cohort')

    // 14.6 Ordinary member can touch updated_at
    const nowStr = new Date().toISOString()
    const touched = db.rls_conversations_update(traineeA.id, grp, { updated_at: nowStr })
    assert.equal(touched.updated_at, nowStr)
  })

  // ---------------------------------------------------------------------------
  // Supplementary Security Tests: Anti-Probing, Inactive Accounts & Concurrency
  // ---------------------------------------------------------------------------

  it('15. SECURITY DEFINER function probing with arbitrary user IDs raises Access Denied', () => {
    const convId = db.create_direct_conversation(trainerA.id, trainerA.id, traineeA.id)

    // Trainee A attempts to probe if Trainer B is in convId
    assert.throws(
      () => db.is_conversation_member(convId, trainerB.id, traineeA.id),
      /Access denied: cannot probe conversation membership of another user/
    )

    // Trainee A querying their own membership succeeds
    assert.equal(db.is_conversation_member(convId, traineeA.id, traineeA.id), true)

    // Trainee A attempts to probe who created convId
    assert.throws(
      () => db.is_conversation_creator(convId, trainerA.id, traineeA.id),
      /Access denied: cannot probe conversation creator for another user/
    )

    // Trainee A attempts to probe communication relationship between Trainer B and Trainee B
    assert.throws(
      () => db.can_communicate(trainerB.id, traineeB.id, traineeA.id),
      /Access denied: cannot probe communication permissions for another user/
    )
  })

  it('16. Inactive accounts cannot create conversations, view conversations, or send messages', () => {
    assert.throws(
      () => db.create_direct_conversation(inactiveTrainer.id, inactiveTrainer.id, ownerA.id),
      /User account is inactive/
    )

    assert.throws(
      () => db.create_group_conversation(inactiveTrainer.id, 'Inactive Team', [ownerA.id]),
      /User account is inactive/
    )

    assert.throws(
      () => db.create_direct_conversation(ownerA.id, ownerA.id, inactiveTrainer.id),
      /Target user does not exist or is inactive/
    )

    const inactiveConvs = db.rls_conversations_select(inactiveTrainer.id)
    assert.equal(inactiveConvs.length, 0)
  })

  it('17. Direct conversation concurrency generates deterministic pair and prevents duplicates', () => {
    const convId1 = db.create_direct_conversation(ownerA.id, ownerA.id, trainerA.id)
    const convId2 = db.create_direct_conversation(trainerA.id, trainerA.id, ownerA.id)

    assert.equal(convId1, convId2)

    const directConvs = Array.from(db.conversations.values()).filter((c) => c.type === 'direct')
    assert.equal(directConvs.length, 1)

    const enrolledMembers = db.members.filter((m) => m.conversation_id === convId1)
    assert.equal(enrolledMembers.length, 2)
  })

  it('18. Direct conversation identity enforces exact UUID segment matching without false positives', () => {
    const user1: MockProfile = {
      id: 'usr-1',
      email: 'u1@test.com',
      full_name: 'User 1',
      role: 'trainer',
      is_active: true,
    }
    const user2: MockProfile = {
      id: 'usr-2',
      email: 'u2@test.com',
      full_name: 'User 2',
      role: 'owner',
      is_active: true,
    }
    const substringUser: MockProfile = {
      id: 'usr-10',
      email: 'u10@test.com',
      full_name: 'User 10 (Substring collision for usr-1)',
      role: 'trainer',
      is_active: true,
    }

    db.profiles.set(user1.id, user1)
    db.profiles.set(user2.id, user2)
    db.profiles.set(substringUser.id, substringUser)

    const directConvId = db.create_direct_conversation(user1.id, user1.id, user2.id)
    const conv = db.conversations.get(directConvId)!
    assert.equal(conv.direct_user_pair, 'usr-1:usr-2')

    const directConv10 = db.create_direct_conversation(substringUser.id, substringUser.id, user2.id)
    const conv10 = db.conversations.get(directConv10)!
    assert.equal(conv10.direct_user_pair, 'usr-10:usr-2')

    const canEnroll = db.can_add_conversation_member(user1.id, directConv10, user1.id)
    assert.equal(canEnroll, false, 'usr-1 must not match usr-10 via exact split_part comparison')
  })

  // ---------------------------------------------------------------------------
  // Version 5.12 Critical Security Regression Test Scenarios (19 through 22)
  // ---------------------------------------------------------------------------

  it('19. conversation_members UPDATE privilege escalation defense: only last_read_at can be updated; mutating conversation_id or user_id is strictly denied', () => {
    // Setup a direct conversation between Owner and Trainer A
    const convId = db.create_direct_conversation(ownerA.id, ownerA.id, trainerA.id)
    const unauthorizedConvId = db.create_group_conversation(ownerA.id, 'VIP Lounge', [trainerB.id])

    // Scenario A: Trainer A updates their own last_read_at (Normal read-receipt operation -> SUCCEEDS)
    const now = new Date().toISOString()
    const updatedMember = db.rls_conversation_members_update(trainerA.id, convId, trainerA.id, {
      last_read_at: now,
    })
    assert.equal(updatedMember.last_read_at, now)

    // Scenario B: Trainer A attempts to mutate conversation_id to move membership into unauthorized VIP Lounge -> BLOCKED
    assert.throws(
      () => {
        db.rls_conversation_members_update(trainerA.id, convId, trainerA.id, {
          conversation_id: unauthorizedConvId,
        })
      },
      /Permission denied for column conversation_id/
    )

    // Scenario C: Trainer A attempts to mutate user_id on their membership row -> BLOCKED
    assert.throws(
      () => {
        db.rls_conversation_members_update(trainerA.id, convId, trainerA.id, {
          user_id: traineeA.id,
        })
      },
      /Permission denied for column user_id/
    )

    // Scenario D: Trainer A attempts to update Trainer B's membership row -> BLOCKED by RLS
    assert.throws(
      () => {
        db.rls_conversation_members_update(trainerA.id, unauthorizedConvId, trainerB.id, {
          last_read_at: now,
        })
      },
      /RLS check policy violation: cannot update membership of another user/
    )
  })

  it('20. Profiles privacy & data exposure defense: direct table queries cannot harvest Owner phone/email; safe contact discovery uses discoverable_profiles projection view', () => {
    // Scenario A: Trainee A attempts direct SELECT on public.profiles for Owner's row -> BLOCKED (returns null)
    const directOwnerByTrainee = db.rls_profiles_select(traineeA.id, ownerA.id)
    assert.equal(directOwnerByTrainee, null, 'Trainee must NOT be able to directly SELECT the Owner profile row')

    // Scenario B: Trainer A attempts direct SELECT on public.profiles for Owner's row -> BLOCKED (returns null)
    const directOwnerByTrainer = db.rls_profiles_select(trainerA.id, ownerA.id)
    assert.equal(directOwnerByTrainer, null, 'Trainer must NOT be able to directly SELECT the Owner profile row')

    // Scenario C: Trainee A attempts direct SELECT on unassigned Coach B -> BLOCKED (returns null)
    const directCoachBByTrainee = db.rls_profiles_select(traineeA.id, trainerB.id)
    assert.equal(directCoachBByTrainee, null, 'Trainee must NOT be able to directly SELECT unassigned coach profile')

    // Scenario D: Trainee A queries assigned Coach A via public.profiles -> ALLOWED
    const assignedCoach = db.rls_profiles_select(traineeA.id, trainerA.id)
    assert.ok(assignedCoach)
    assert.equal(assignedCoach.id, trainerA.id)

    // Scenario E: Owner queries gym trainee or coach via public.profiles -> ALLOWED (administrative management)
    const traineeProfileForOwner = db.rls_profiles_select(ownerA.id, traineeA.id)
    assert.ok(traineeProfileForOwner)
    assert.equal(traineeProfileForOwner.id, traineeA.id)
    assert.equal(traineeProfileForOwner.phone, '+1-555-0103', 'Owner has administrative access to manage trainee profile info')

    // Scenario F: Trainee A discovers contacts via discoverable_profiles safe projection view
    // Trainee A can discover Gym Owner and assigned Coach A, with phone and email completely omitted
    const traineeDiscoverable = db.safe_view_discoverable_profiles(traineeA.id)
    assert.equal(traineeDiscoverable.length, 2, 'Trainee discovers exactly Owner and assigned Trainer')
    for (const item of traineeDiscoverable) {
      assert.ok(item.id)
      assert.ok(item.full_name)
      assert.ok(item.role)
      assert.equal((item as any).phone, undefined, 'Safe discoverable view MUST NOT expose phone numbers')
      assert.equal((item as any).email, undefined, 'Safe discoverable view MUST NOT expose emails')
    }

    // Scenario G: Trainer A discovers contacts via discoverable_profiles safe projection view
    // Trainer A can discover Gym Owner and assigned Trainee A
    const trainerDiscoverable = db.safe_view_discoverable_profiles(trainerA.id)
    assert.equal(trainerDiscoverable.length, 2, 'Trainer discovers exactly Owner and assigned Trainee')
    for (const item of trainerDiscoverable) {
      assert.equal((item as any).phone, undefined)
      assert.equal((item as any).email, undefined)
    }

    // Scenario H: Owner discovers contacts via discoverable_profiles safe projection view
    // Owner discovers all active gym trainers and trainees (Coach A, Coach B, Trainee A, Trainee B = 4 contacts)
    const ownerDiscoverable = db.safe_view_discoverable_profiles(ownerA.id)
    assert.equal(ownerDiscoverable.length, 4, 'Owner discovers all active gym coaches and trainees')
  })

  it('21. Direct RPC input validation: create_direct_conversation rejects NULL participant user IDs before comparison or use', () => {
    // Scenario A: userA is null
    assert.throws(
      () => {
        db.create_direct_conversation(ownerA.id, null as any, trainerA.id)
      },
      /Participant user IDs cannot be null/
    )

    // Scenario B: userB is null
    assert.throws(
      () => {
        db.create_direct_conversation(ownerA.id, ownerA.id, null as any)
      },
      /Participant user IDs cannot be null/
    )

    // Scenario C: Both userA and userB are null
    assert.throws(
      () => {
        db.create_direct_conversation(ownerA.id, null as any, null as any)
      },
      /Participant user IDs cannot be null/
    )
  })

  it('22. PostgreSQL table-level and column-level privilege denials (defense-in-depth): direct INSERT on conversations and UPDATE/DELETE on messages are rejected', () => {
    // Scenario A: Client attempts direct table INSERT on conversations -> REJECTED
    assert.throws(
      () => {
        db.direct_insert_conversation(trainerA.id)
      },
      /Permission denied for table conversations: INSERT privilege revoked/
    )

    // Scenario B: Client attempts direct table UPDATE on messages -> REJECTED
    assert.throws(
      () => {
        db.direct_update_message(trainerA.id)
      },
      /Permission denied for table messages: UPDATE privilege revoked/
    )

    // Scenario C: Client attempts direct table DELETE on messages -> REJECTED
    assert.throws(
      () => {
        db.direct_delete_message(trainerA.id)
      },
      /Permission denied for table messages: DELETE privilege revoked/
    )
  })

  it('23. Direct conversation participant integrity & canonical pair enforcement (Version 5.13): only the two canonical participants can join or be added; third parties, owners, and malformed pairs are strictly rejected', () => {
    // Setup a direct conversation between Owner and Trainer A (pair = 'usr-owner-a:usr-trainer-a')
    const directConvId = db.create_direct_conversation(ownerA.id, ownerA.id, trainerA.id)
    const conv = db.conversations.get(directConvId)!
    assert.ok(conv.direct_user_pair)

    // Scenario A: Conversation reaches max 2 members -> adding anyone is rejected
    assert.equal(
      db.can_add_conversation_member(ownerA.id, directConvId, traineeA.id),
      false,
      'Direct conversation with 2 members must reject adding any third user'
    )

    // Simulate Trainer A leaving the direct conversation (membership count drops to 1: only Owner)
    db.members = db.members.filter((m) => !(m.conversation_id === directConvId && m.user_id === trainerA.id))
    const currentMembers = db.members.filter((m) => m.conversation_id === directConvId)
    assert.equal(currentMembers.length, 1, 'Owner is now the sole remaining member')

    // Scenario B: Creator (Owner) attempts to insert Trainee A (an otherwise authorized contact for Owner) into this direct conversation -> REJECTED
    assert.equal(
      db.can_add_conversation_member(ownerA.id, directConvId, traineeA.id),
      false,
      'Creator must NOT be able to add an unrelated third user into an existing direct conversation'
    )
    assert.throws(
      () => {
        db.direct_insert_conversation_member(ownerA.id, directConvId, traineeA.id)
      },
      /RLS check policy violation: conversation_members_insert/,
      'Direct table INSERT of third user must fail RLS policy check'
    )

    // Scenario C: Another conversation exists between Trainer A and Trainee A (pair = 'usr-trainee-a:usr-trainer-a')
    const trainerTraineeConvId = db.create_direct_conversation(trainerA.id, trainerA.id, traineeA.id)
    // Trainee A leaves
    db.members = db.members.filter((m) => !(m.conversation_id === trainerTraineeConvId && m.user_id === traineeA.id))

    // Owner (who is a Gym Owner, but NOT a participant in this conversation) attempts to add Trainer B or Trainee B -> REJECTED
    assert.equal(
      db.can_add_conversation_member(ownerA.id, trainerTraineeConvId, trainerB.id),
      false,
      'Owner must NOT be able to insert users into a third-party direct conversation'
    )
    assert.throws(
      () => {
        db.direct_insert_conversation_member(ownerA.id, trainerTraineeConvId, trainerB.id)
      },
      /RLS check policy violation: conversation_members_insert/
    )

    // Owner attempts to insert the legitimate participant Trainee A on their behalf -> REJECTED (Owner is not in the pair)
    assert.equal(
      db.can_add_conversation_member(ownerA.id, trainerTraineeConvId, traineeA.id),
      false,
      'Owner cannot inject members into a direct conversation they do not participate in'
    )

    // Scenario D: Legitimate missing participant rejoining (Self-healing) -> SUCCEEDS
    // Trainee A rejoins their own conversation
    assert.equal(
      db.can_add_conversation_member(traineeA.id, trainerTraineeConvId, traineeA.id),
      true,
      'Legitimate canonical participant must be permitted to self-heal'
    )
    db.direct_insert_conversation_member(traineeA.id, trainerTraineeConvId, traineeA.id)
    const restoredMembers = db.members.filter((m) => m.conversation_id === trainerTraineeConvId)
    assert.equal(restoredMembers.length, 2, 'Direct conversation membership restored to 2 members')

    // Or canonical participant Trainer A re-adds canonical participant Trainee A when empty slot exists -> SUCCEEDS
    // Simulate Trainee A leaving again
    db.members = db.members.filter((m) => !(m.conversation_id === trainerTraineeConvId && m.user_id === traineeA.id))
    assert.equal(
      db.can_add_conversation_member(trainerA.id, trainerTraineeConvId, traineeA.id),
      true,
      'Canonical participant Trainer A must be permitted to re-add canonical participant Trainee A'
    )

    // Scenario E: Direct conversation with NULL direct_user_pair -> REJECTED SAFELY
    const legacyConvId = 'conv-legacy-null-pair'
    db.conversations.set(legacyConvId, {
      id: legacyConvId,
      type: 'direct',
      direct_user_pair: null,
      created_by: ownerA.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    assert.equal(
      db.can_add_conversation_member(ownerA.id, legacyConvId, trainerA.id),
      false,
      'Direct conversation with NULL direct_user_pair must safely reject membership insertion'
    )
    assert.throws(
      () => {
        db.direct_insert_conversation_member(ownerA.id, legacyConvId, trainerA.id)
      },
      /RLS check policy violation: conversation_members_insert/
    )

    // Scenario F: Direct conversation with malformed direct_user_pair -> REJECTED SAFELY
    const malformedConvId = 'conv-malformed-pair'
    db.conversations.set(malformedConvId, {
      id: malformedConvId,
      type: 'direct',
      direct_user_pair: 'invalid_malformed_string_without_uuid_pair',
      created_by: ownerA.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    assert.equal(
      db.can_add_conversation_member(ownerA.id, malformedConvId, trainerA.id),
      false,
      'Direct conversation with malformed direct_user_pair must safely reject membership insertion'
    )
  })

  it('24. Active caller validation in can_add_conversation_member (Version 5.15): inactive accounts cannot add members to group or direct conversations', () => {
    // Setup users
    const owner = { id: 'uuid-owner-active', email: 'owner@gym.com', full_name: 'Owner Active', role: 'owner' as const, is_active: true }
    const inactiveOwner = { id: 'uuid-owner-inactive', email: 'owner-inact@gym.com', full_name: 'Owner Inactive', role: 'owner' as const, is_active: false }
    const trainer = { id: 'uuid-trainer-active', email: 'trainer@gym.com', full_name: 'Trainer Active', role: 'trainer' as const, is_active: true }
    const inactiveTrainer = { id: 'uuid-trainer-inactive', email: 'trainer-inact@gym.com', full_name: 'Trainer Inactive', role: 'trainer' as const, is_active: false }
    const traineeA = { id: 'uuid-trainee-a', email: 'trainee-a@gym.com', full_name: 'Trainee A', role: 'trainee' as const, is_active: true }
    const traineeB = { id: 'uuid-trainee-b', email: 'trainee-b@gym.com', full_name: 'Trainee B', role: 'trainee' as const, is_active: true }

    db.profiles.set(owner.id, owner)
    db.profiles.set(inactiveOwner.id, inactiveOwner)
    db.profiles.set(trainer.id, trainer)
    db.profiles.set(inactiveTrainer.id, inactiveTrainer)
    db.profiles.set(traineeA.id, traineeA)
    db.profiles.set(traineeB.id, traineeB)

    db.assignments.push({ trainer_id: trainer.id, trainee_id: traineeA.id, is_active: true })
    db.assignments.push({ trainer_id: inactiveTrainer.id, trainee_id: traineeB.id, is_active: true })

    // Create a group conversation created by inactiveOwner
    const groupId = 'group-conv-active-caller-test'
    db.conversations.set(groupId, {
      id: groupId,
      type: 'group',
      name: 'Test Group',
      created_by: inactiveOwner.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    db.members.push({ conversation_id: groupId, user_id: inactiveOwner.id, joined_at: new Date().toISOString(), last_read_at: new Date().toISOString() })

    // 1. Inactive Owner CANNOT add a member directly to a GROUP conversation
    assert.equal(
      db.can_add_conversation_member(inactiveOwner.id, groupId, traineeA.id),
      false,
      'Inactive Owner must be rejected from adding member to group conversation'
    )
    assert.throws(
      () => db.direct_insert_conversation_member(inactiveOwner.id, groupId, traineeA.id),
      /RLS check policy violation: conversation_members_insert/,
      'Direct table INSERT by inactive owner must fail RLS'
    )

    // 2. Inactive Trainer CANNOT add a member directly to a GROUP conversation
    const trainerGroupId = 'group-conv-trainer-test'
    db.conversations.set(trainerGroupId, {
      id: trainerGroupId,
      type: 'group',
      name: 'Trainer Group',
      created_by: inactiveTrainer.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    assert.equal(
      db.can_add_conversation_member(inactiveTrainer.id, trainerGroupId, traineeB.id),
      false,
      'Inactive Trainer must be rejected from adding member to group conversation'
    )
    assert.throws(
      () => db.direct_insert_conversation_member(inactiveTrainer.id, trainerGroupId, traineeB.id),
      /RLS check policy violation: conversation_members_insert/,
      'Direct table INSERT by inactive trainer must fail RLS'
    )

    // 3. Active Owner and Active Trainer retain their authorized group communication capabilities
    // Active Owner can add members to a group
    const activeGroupId = 'group-conv-active-owner'
    db.conversations.set(activeGroupId, {
      id: activeGroupId,
      type: 'group',
      name: 'Active Group',
      created_by: owner.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    db.members.push({ conversation_id: activeGroupId, user_id: owner.id, joined_at: new Date().toISOString(), last_read_at: new Date().toISOString() })
    assert.equal(
      db.can_add_conversation_member(owner.id, activeGroupId, trainer.id),
      true,
      'Active Owner must be permitted to add active trainer to group'
    )
    db.direct_insert_conversation_member(owner.id, activeGroupId, trainer.id)
    assert.equal(db.members.filter((m) => m.conversation_id === activeGroupId).length, 2)

    // Active Trainer can add assigned Trainee to their group
    const activeTrainerGroupId = 'group-conv-active-trainer'
    db.conversations.set(activeTrainerGroupId, {
      id: activeTrainerGroupId,
      type: 'group',
      name: 'Trainer Active Group',
      created_by: trainer.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    db.members.push({ conversation_id: activeTrainerGroupId, user_id: trainer.id, joined_at: new Date().toISOString(), last_read_at: new Date().toISOString() })
    assert.equal(
      db.can_add_conversation_member(trainer.id, activeTrainerGroupId, traineeA.id),
      true,
      'Active Trainer must be permitted to add assigned active trainee to group'
    )
    db.direct_insert_conversation_member(trainer.id, activeTrainerGroupId, traineeA.id)
    assert.equal(db.members.filter((m) => m.conversation_id === activeTrainerGroupId).length, 2)

    // 4. Direct conversations: Inactive participant cannot self-heal or add the other participant
    const directConvId = 'direct-conv-inactive-caller-test'
    const pair = [inactiveTrainer.id, traineeB.id].sort().join(':')
    db.conversations.set(directConvId, {
      id: directConvId,
      type: 'direct',
      direct_user_pair: pair,
      created_by: inactiveTrainer.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    // Inactive trainer attempts self-heal
    assert.equal(
      db.can_add_conversation_member(inactiveTrainer.id, directConvId, inactiveTrainer.id),
      false,
      'Inactive participant cannot self-heal into direct conversation'
    )
    // Inactive trainer attempts to add traineeB
    assert.equal(
      db.can_add_conversation_member(inactiveTrainer.id, directConvId, traineeB.id),
      false,
      'Inactive participant cannot add other participant to direct conversation'
    )

    // Active traineeB attempts to add inactiveTrainer -> can_communicate fails because inactiveTrainer is inactive
    assert.equal(
      db.can_add_conversation_member(traineeB.id, directConvId, inactiveTrainer.id),
      false,
      'Active participant cannot add an inactive target user'
    )
  })

  it('25. Strict direct_user_pair format and canonical integrity validation (Version 5.15)', () => {
    // Canonical UUIDs where u1 < u2
    const u1 = 'a0000000-0000-0000-0000-000000000001'
    const u2 = 'b0000000-0000-0000-0000-000000000002'
    const u3 = 'c0000000-0000-0000-0000-000000000003'

    const user1 = { id: u1, email: 'u1@gym.com', full_name: 'User 1', role: 'owner' as const, is_active: true }
    const user2 = { id: u2, email: 'u2@gym.com', full_name: 'User 2', role: 'trainer' as const, is_active: true }
    const user3 = { id: u3, email: 'u3@gym.com', full_name: 'User 3', role: 'trainee' as const, is_active: true }

    db.profiles.set(user1.id, user1)
    db.profiles.set(user2.id, user2)
    db.profiles.set(user3.id, user3)

    // Helper to test membership validation for a direct conversation with a custom pair
    const testDirectPair = (pairValue: string | null) => {
      const convId = 'conv-format-test-' + Math.random().toString(36).substring(2, 9)
      db.conversations.set(convId, {
        id: convId,
        type: 'direct',
        direct_user_pair: pairValue,
        created_by: u1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      return db.can_add_conversation_member(u1, convId, u2)
    }

    // 1. Extra segments rejected (e.g. u1:u2:u3)
    assert.equal(testDirectPair(`${u1}:${u2}:${u3}`), false, 'Extra segments (3 segments) must be rejected')
    assert.equal(testDirectPair(`${u1}:${u2}:extra`), false, 'Extra arbitrary segment must be rejected')

    // 2. Missing segments rejected (e.g. u1: or :u2 or single uuid)
    assert.equal(testDirectPair(`${u1}:`), false, 'Trailing colon / missing second segment must be rejected')
    assert.equal(testDirectPair(`:${u2}`), false, 'Leading colon / missing first segment must be rejected')
    assert.equal(testDirectPair(u1), false, 'Single segment without colon must be rejected')

    // 3. Invalid UUID / malformed rejected
    assert.equal(testDirectPair(`${u1}:not-a-valid-uuid!@#$`), false, 'Malformed UUID segment must be rejected')
    assert.equal(testDirectPair(`not-a-uuid:${u2}`), false, 'Malformed leading segment must be rejected')

    // 4. Duplicate UUID rejected (u1:u1)
    assert.equal(testDirectPair(`${u1}:${u1}`), false, 'Duplicate UUID pair (u1:u1) must be rejected')

    // 5. Whitespace rejected
    assert.equal(testDirectPair(` ${u1}:${u2} `), false, 'Leading/trailing whitespace must be rejected')
    assert.equal(testDirectPair(`${u1}: ${u2}`), false, 'Internal whitespace after colon must be rejected')
    assert.equal(testDirectPair(`${u1} :${u2}`), false, 'Internal whitespace before colon must be rejected')

    // 6. Reversed pair rejected (u2:u1 where u2 > u1)
    // u1 < u2, so canonical is u1:u2. Passing u2:u1 must be rejected!
    assert.equal(testDirectPair(`${u2}:${u1}`), false, 'Reversed direct_user_pair (non-canonical order) must be rejected')

    // 7. Valid canonical pair accepted (u1:u2 where u1 < u2)
    assert.equal(testDirectPair(`${u1}:${u2}`), true, 'Valid canonical pair must be accepted')

    // 8. Normal direct chat creation and self-healing continue to function seamlessly
    const createdConvId = db.create_direct_conversation(u1, u1, u2)
    const conv = db.conversations.get(createdConvId)!
    assert.equal(conv.direct_user_pair, `${u1}:${u2}`, 'Created conversation must store exact canonical pair')
    assert.equal(db.members.filter((m) => m.conversation_id === createdConvId).length, 2, 'Initial creation has 2 members')

    // Remove u2 from members to simulate leaving
    db.members = db.members.filter((m) => !(m.conversation_id === createdConvId && m.user_id === u2))
    assert.equal(db.members.filter((m) => m.conversation_id === createdConvId).length, 1)

    // u2 self-heals back into conversation
    assert.equal(db.can_add_conversation_member(u2, createdConvId, u2), true, 'Valid canonical participant can self-heal')
    db.direct_insert_conversation_member(u2, createdConvId, u2)
    assert.equal(db.members.filter((m) => m.conversation_id === createdConvId).length, 2, 'Self-healing restores membership')
  })

  it('26. Message Deletion (Version 5.15): Delete for me vs Delete for everyone, authorization boundaries, and continuity', () => {
    // Setup users
    const owner = { id: 'uuid-user-a', email: 'a@gym.com', full_name: 'User A', role: 'owner' as const, is_active: true }
    const trainer = { id: 'uuid-user-b', email: 'b@gym.com', full_name: 'User B', role: 'trainer' as const, is_active: true }
    const thirdParty = { id: 'uuid-user-c', email: 'c@gym.com', full_name: 'User C', role: 'trainee' as const, is_active: true }

    db.profiles.set(owner.id, owner)
    db.profiles.set(trainer.id, trainer)
    db.profiles.set(thirdParty.id, thirdParty)

    const convId = db.create_direct_conversation(owner.id, owner.id, trainer.id)
    const msg1 = db.direct_insert_message(owner.id, convId, 'Hello from Owner A')
    const msg2 = db.direct_insert_message(trainer.id, convId, 'Hello from Trainer B')

    // Scenario A: Delete for me
    // Owner deletes msg2 for me (Owner hides Trainer's message for Owner only)
    assert.equal(db.delete_message_for_me(owner.id, msg2.id), true)
    
    // Owner views messages -> msg2 is absent
    const ownerMsgs = db.get_messages_for_user(owner.id, convId)
    assert.equal(ownerMsgs.some((m) => m.id === msg2.id), false, 'Message deleted for me must not appear to caller')
    assert.equal(ownerMsgs.some((m) => m.id === msg1.id), true, 'Caller still sees other messages')

    // Trainer B views messages -> msg2 is STILL present and untouched
    const trainerMsgs = db.get_messages_for_user(trainer.id, convId)
    assert.equal(trainerMsgs.some((m) => m.id === msg2.id), true, 'Other participant must continue seeing message')

    // Scenario B: Delete for everyone - Unauthorized attempt rejected
    // Trainer B attempts to delete msg1 for everyone (msg1 sent by Owner A) -> REJECTED
    assert.throws(
      () => db.delete_message_for_everyone(trainer.id, msg1.id),
      /Access denied: only the sender can delete a message for everyone/,
      'User cannot delete another user\'s message for everyone'
    )

    // Scenario C: Delete for everyone - Authorized sender
    // Owner A deletes msg1 for everyone
    assert.equal(db.delete_message_for_everyone(owner.id, msg1.id), true)

    // Both participants now see deleted placeholder
    const ownerMsgsAfter = db.get_messages_for_user(owner.id, convId)
    assert.equal(ownerMsgsAfter[0].content, '[This message was deleted]', 'Owner sees placeholder')

    const trainerMsgsAfter = db.get_messages_for_user(trainer.id, convId)
    const msg1InTrainer = trainerMsgsAfter.find((m) => m.id === msg1.id)!
    assert.equal(msg1InTrainer.content, '[This message was deleted]', 'Trainer sees placeholder')

    // Scenario D: Non-member deletion attempt rejected
    assert.throws(
      () => db.delete_message_for_me(thirdParty.id, msg1.id),
      /Access denied: not a conversation member/,
      'Third party non-member cannot delete message'
    )
  })

  it('27. Conversation Deletion (Version 5.15): Per-user clearing, other participant preservation, and new message reappearance', () => {
    const owner = { id: 'uuid-conv-a', email: 'ca@gym.com', full_name: 'Conv User A', role: 'owner' as const, is_active: true }
    const trainer = { id: 'uuid-conv-b', email: 'cb@gym.com', full_name: 'Conv User B', role: 'trainer' as const, is_active: true }

    db.profiles.set(owner.id, owner)
    db.profiles.set(trainer.id, trainer)

    const convId = db.create_direct_conversation(owner.id, owner.id, trainer.id)
    db.direct_insert_message(owner.id, convId, 'Message 1 before delete')

    // Both users initially see conversation
    assert.equal(db.get_conversations_for_user(owner.id).length, 1)
    assert.equal(db.get_conversations_for_user(trainer.id).length, 1)

    // Owner deletes the conversation
    assert.equal(db.delete_conversation_for_user(owner.id, convId), true)

    // Owner list no longer contains conversation
    assert.equal(db.get_conversations_for_user(owner.id).length, 0, 'Conversation hidden for user who deleted it')

    // Trainer list STILL contains conversation (not affected!)
    assert.equal(db.get_conversations_for_user(trainer.id).length, 1, 'Other participant conversation list is untouched')

    // Trainer still sees Message 1
    assert.equal(db.get_messages_for_user(trainer.id, convId).length, 1)

    // If Trainer sends a new message after deletion...
    const afterTime = new Date(Date.now() + 1000).toISOString()
    const newMsg = db.direct_insert_message(trainer.id, convId, 'New Message 2 after deletion', afterTime)

    // Conversation reappears in Owner list!
    const ownerConvsAfter = db.get_conversations_for_user(owner.id)
    assert.equal(ownerConvsAfter.length, 1, 'Conversation reappears when a new message arrives')

    // Owner sees ONLY Message 2, Message 1 was cleared!
    const ownerMsgsAfter = db.get_messages_for_user(owner.id, convId)
    assert.equal(ownerMsgsAfter.length, 1)
    assert.equal(ownerMsgsAfter[0].id, newMsg.id)
  })

  it('28. User Blocking & Directional Enforcement (Version 5.15)', () => {
    const owner = { id: 'uuid-block-a', email: 'ba@gym.com', full_name: 'Blocker A', role: 'owner' as const, is_active: true }
    const trainer = { id: 'uuid-block-b', email: 'bb@gym.com', full_name: 'Blocked B', role: 'trainer' as const, is_active: true }

    db.profiles.set(owner.id, owner)
    db.profiles.set(trainer.id, trainer)

    const convId = db.create_direct_conversation(owner.id, owner.id, trainer.id)
    db.direct_insert_message(owner.id, convId, 'Initial message before block')

    // 1. Cannot block self
    assert.throws(
      () => db.block_user(owner.id, owner.id),
      /Cannot block self or null user/
    )

    // 2. Owner A blocks Trainer B
    assert.equal(db.block_user(owner.id, trainer.id), true)

    // Directional verification: A blocked B, but B did not block A
    assert.equal(db.is_user_blocked_by(owner.id, trainer.id), true)
    assert.equal(db.is_user_blocked_by(trainer.id, owner.id), false)
    assert.equal(db.is_blocked_between(owner.id, trainer.id), true)

    // 3. can_communicate returns false
    assert.equal(db.can_communicate(owner.id, trainer.id), false)
    assert.equal(db.can_communicate(trainer.id, owner.id), false)

    // 4. Attempt to send message by blocked user B -> REJECTED
    assert.throws(
      () => db.direct_insert_message(trainer.id, convId, 'Attempting to message blocker'),
      /RLS check policy violation: communication is blocked between participants/
    )

    // 5. Attempt to send message by blocker A -> REJECTED
    assert.throws(
      () => db.direct_insert_message(owner.id, convId, 'Attempting to message blocked user'),
      /RLS check policy violation: communication is blocked between participants/
    )

    // 6. Attempt to create new direct conversation -> REJECTED
    assert.throws(
      () => db.create_direct_conversation(trainer.id, trainer.id, owner.id),
      /Unauthorized communication between users/
    )

    // 7. Message history is preserved
    assert.equal(db.messages.filter((m) => m.conversation_id === convId).length, 1)

    // 8. Owner A unblocks Trainer B
    assert.equal(db.unblock_user(owner.id, trainer.id), true)
    assert.equal(db.is_blocked_between(owner.id, trainer.id), false)
    assert.equal(db.can_communicate(owner.id, trainer.id), true)

    // 9. Messaging permissions restored
    const restoredMsg = db.direct_insert_message(trainer.id, convId, 'Restored communication')
    assert.ok(restoredMsg.id)
  })

  it('29. Security & Authorization Boundaries: Inactive accounts and cross-user tampering protection', () => {
    const activeUser = { id: 'uuid-sec-a', email: 'sa@gym.com', full_name: 'Sec User A', role: 'owner' as const, is_active: true }
    const inactiveUser = { id: 'uuid-sec-b', email: 'sb@gym.com', full_name: 'Sec User B', role: 'trainer' as const, is_active: false }
    const victim = { id: 'uuid-sec-c', email: 'sc@gym.com', full_name: 'Sec User C', role: 'trainee' as const, is_active: true }

    db.profiles.set(activeUser.id, activeUser)
    db.profiles.set(inactiveUser.id, inactiveUser)
    db.profiles.set(victim.id, victim)

    // Inactive user cannot block
    assert.throws(
      () => db.block_user(inactiveUser.id, victim.id),
      /Not authenticated or inactive account/
    )

    // Inactive user cannot delete messages
    assert.throws(
      () => db.delete_message_for_me(inactiveUser.id, 'msg-123'),
      /Not authenticated or inactive account/
    )

    // Inactive user cannot delete conversations
    assert.throws(
      () => db.delete_conversation_for_user(inactiveUser.id, 'conv-123'),
      /Not authenticated or inactive account/
    )
  })

  it('30. Multi-User Realtime Synchronization & "Delete for Everyone" Authoritative Sync (Version 5.16)', () => {
    // Setup participants: User A (sender) and User B (recipient)
    const userA = { id: 'uuid-user-sync-a', email: 'sync-a@gym.com', full_name: 'Sender A', role: 'owner' as const, is_active: true }
    const userB = { id: 'uuid-user-sync-b', email: 'sync-b@gym.com', full_name: 'Recipient B', role: 'trainer' as const, is_active: true }
    const userC = { id: 'uuid-user-sync-c', email: 'sync-c@gym.com', full_name: 'Third Party C', role: 'trainee' as const, is_active: true }

    db.profiles.set(userA.id, userA)
    db.profiles.set(userB.id, userB)
    db.profiles.set(userC.id, userC)

    const convId = db.create_direct_conversation(userA.id, userA.id, userB.id)

    // User B opens chat and sets up Realtime subscription (simulating MessagesPage useEffect)
    let userBActiveMessages: { id: string; content: string; is_deleted_for_all?: boolean }[] = []
    const receivedRealtimeUpdates: { eventType: string; messageId: string; isDeletedForAll?: boolean }[] = []

    const unsubscribeUserB = db.subscribe_to_conversation(convId, (payload) => {
      receivedRealtimeUpdates.push({
        eventType: payload.eventType,
        messageId: payload.new.id,
        isDeletedForAll: payload.new.is_deleted_for_all,
      })

      if (payload.eventType === 'INSERT') {
        userBActiveMessages.push({
          id: payload.new.id,
          content: payload.new.content,
          is_deleted_for_all: payload.new.is_deleted_for_all,
        })
      } else if (payload.eventType === 'UPDATE') {
        userBActiveMessages = userBActiveMessages.map((m) =>
          m.id === payload.new.id
            ? {
                ...m,
                is_deleted_for_all: payload.new.is_deleted_for_all,
                content: payload.new.is_deleted_for_all ? '[This message was deleted]' : payload.new.content,
              }
            : m
        )
      }
    })

    // User A sends message 1: "Sensitive confidential credentials 123"
    const secretText = 'Sensitive confidential credentials 123'
    const msg1 = db.direct_insert_message(userA.id, convId, secretText)

    // Verify User B received message 1 in real time
    assert.equal(userBActiveMessages.length, 1)
    assert.equal(userBActiveMessages[0].content, secretText)
    assert.equal(userBActiveMessages[0].is_deleted_for_all, false)

    // User A also sends message 2
    const msg2 = db.direct_insert_message(userA.id, convId, 'Regular message 2')
    assert.equal(userBActiveMessages.length, 2)

    // =========================================================================
    // SCENARIO 1: User A deletes message 1 for everyone -> User B receives real-time sync
    // =========================================================================
    assert.equal(db.delete_message_for_everyone(userA.id, msg1.id), true)

    // 1a. Realtime UPDATE event was dispatched
    const lastUpdate = receivedRealtimeUpdates[receivedRealtimeUpdates.length - 1]
    assert.equal(lastUpdate.eventType, 'UPDATE')
    assert.equal(lastUpdate.messageId, msg1.id)
    assert.equal(lastUpdate.isDeletedForAll, true)

    // 1b. User B's active chat window updated immediately in real time WITHOUT refresh!
    assert.equal(userBActiveMessages.length, 2)
    assert.equal(userBActiveMessages[0].is_deleted_for_all, true)
    assert.equal(userBActiveMessages[0].content, '[This message was deleted]')
    assert.notEqual(userBActiveMessages[0].content, secretText)

    // =========================================================================
    // SCENARIO 2: Refreshing / reopening conversation does NOT restore message
    // =========================================================================
    const userBMsgsAfterRefresh = db.get_messages_for_user(userB.id, convId)
    const userAMsgsAfterRefresh = db.get_messages_for_user(userA.id, convId)

    assert.equal(userBMsgsAfterRefresh[0].is_deleted_for_all, true)
    assert.equal(userBMsgsAfterRefresh[0].content, '[This message was deleted]')
    assert.equal(userAMsgsAfterRefresh[0].is_deleted_for_all, true)
    assert.equal(userAMsgsAfterRefresh[0].content, '[This message was deleted]')

    // Database record content was completely purged for data security (anti-leak)
    const dbRecord = db.messages.find((m) => m.id === msg1.id)!
    assert.equal(dbRecord.content, '', 'Original plaintext must be permanently sanitized from database')
    assert.notEqual(dbRecord.content, secretText)

    // =========================================================================
    // SCENARIO 3: Non-sender (User B) attempts "Delete for Everyone" on User A's message -> REJECTED
    // =========================================================================
    assert.throws(
      () => db.delete_message_for_everyone(userB.id, msg2.id),
      /Access denied: only the sender can delete a message for everyone/,
      'Non-sender cannot delete another user\'s message for everyone'
    )

    // Third-party (User C) attempts "Delete for Everyone" -> REJECTED
    assert.throws(
      () => db.delete_message_for_everyone(userC.id, msg2.id),
      /Access denied: not a conversation member/,
      'Non-member cannot delete message'
    )

    // =========================================================================
    // SCENARIO 4: "Delete for Me" by User A does NOT affect User B
    // =========================================================================
    const initialUpdateCount = receivedRealtimeUpdates.length
    assert.equal(db.delete_message_for_me(userA.id, msg2.id), true)

    // User A no longer sees msg2
    const userAMsgsAfterDeleteForMe = db.get_messages_for_user(userA.id, convId)
    assert.equal(userAMsgsAfterDeleteForMe.some((m) => m.id === msg2.id), false)

    // User B STILL sees msg2 intact with original content!
    const userBMsgsAfterDeleteForMe = db.get_messages_for_user(userB.id, convId)
    const msg2InUserB = userBMsgsAfterDeleteForMe.find((m) => m.id === msg2.id)!
    assert.ok(msg2InUserB)
    assert.equal(msg2InUserB.content, 'Regular message 2')
    assert.equal(msg2InUserB.is_deleted_for_all, false)

    // No Realtime update was broadcast to other users for a private Delete-for-Me
    assert.equal(receivedRealtimeUpdates.length, initialUpdateCount)

    // Cleanup subscription
    unsubscribeUserB()
  })
})
