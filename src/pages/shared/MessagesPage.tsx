import { useState, useEffect, useRef, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { chatService, type EligibleContact } from '@/services/chatService'
import { useAuthStore } from '@/stores/authStore'
import type { Conversation, Message } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import {
  MessageSquare,
  Send,
  Plus,
  Users,
  Check,
  Search,
  MoreVertical,
  Trash2,
  Ban,
  ShieldCheck,
  Pencil,
  LogOut,
} from 'lucide-react'
import toast from 'react-hot-toast'

export function MessagesPage() {
  const { t, i18n } = useTranslation()
  const { profile } = useAuthStore()
  const isOwner = profile?.role === 'owner'
  const canCreateGroup = isOwner

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConv, setActiveConv] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [inputText, setInputText] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [isSending, setIsSending] = useState(false)

  // Dropdown & Action states
  const [isConvMenuOpen, setIsConvMenuOpen] = useState(false)
  const [isDeleteConvDialogOpen, setIsDeleteConvDialogOpen] = useState(false)
  const [isDeletingConv, setIsDeletingConv] = useState(false)
  const [isRenameGroupModalOpen, setIsRenameGroupModalOpen] = useState(false)
  const [renameGroupName, setRenameGroupName] = useState('')
  const [isRenamingGroup, setIsRenamingGroup] = useState(false)
  const [isLeaveGroupDialogOpen, setIsLeaveGroupDialogOpen] = useState(false)
  const [isLeavingGroup, setIsLeavingGroup] = useState(false)

  const [isBlockDialogOpen, setIsBlockDialogOpen] = useState(false)
  const [isBlockingUser, setIsBlockingUser] = useState(false)
  const [isUnblockDialogOpen, setIsUnblockDialogOpen] = useState(false)
  const [isUnblockingUser, setIsUnblockingUser] = useState(false)

  // Message deletion modal
  const [messageToDelete, setMessageToDelete] = useState<Message | null>(null)
  const [deleteMode, setDeleteMode] = useState<'for_me' | 'for_everyone'>('for_me')
  const [isDeleteMsgModalOpen, setIsDeleteMsgModalOpen] = useState(false)
  const [isDeletingMsg, setIsDeletingMsg] = useState(false)

  // New Group Modal
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [eligibleMembers, setEligibleMembers] = useState<EligibleContact[]>([])
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([])
  const [memberSearch, setMemberSearch] = useState('')
  const [isCreatingGroup, setIsCreatingGroup] = useState(false)

  // New Direct Chat Modal
  const [isDirectModalOpen, setIsDirectModalOpen] = useState(false)
  const [availableContacts, setAvailableContacts] = useState<EligibleContact[]>([])
  const [contactSearch, setContactSearch] = useState('')
  const [isStartingDirect, setIsStartingDirect] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const convMenuRef = useRef<HTMLDivElement>(null)
  const profileId = profile?.id
  const activeConversationId = activeConv?.id
  const conversationsRef = useRef(conversations)
  const translationRef = useRef(t)
  const profileIdRef = useRef(profileId)
  const conversationLoadRef = useRef<{
    profileId: string
    requestId: number
    promise: Promise<void>
  } | null>(null)
  const conversationLoadRequestIdRef = useRef(0)

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  useEffect(() => {
    profileIdRef.current = profileId
  }, [profileId])

  useEffect(() => {
    translationRef.current = t
  }, [t])

  // Close conversation menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (convMenuRef.current && !convMenuRef.current.contains(event.target as Node)) {
        setIsConvMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  // Scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  // Load conversations
  const loadConversations = useCallback(async (showInitialLoading = false) => {
    if (!profileId) {
      setConversations([])
      setActiveConv(null)
      setIsLoading(false)
      return
    }

    if (showInitialLoading) setIsLoading(true)
    const existingRequest = conversationLoadRef.current
    if (existingRequest?.profileId === profileId) {
      await existingRequest.promise
      if (showInitialLoading && profileIdRef.current === profileId) {
        setIsLoading(false)
      }
      return
    }

    const requestId = ++conversationLoadRequestIdRef.current
    const request = (async () => {
      try {
        const convs = await chatService.getUserConversations(profileId)
        if (
          requestId !== conversationLoadRequestIdRef.current ||
          profileIdRef.current !== profileId
        ) {
          return
        }
        setConversations(convs)
        setActiveConv((current) => {
          if (!current) return convs[0] || null
          return convs.find((conversation) => conversation.id === current.id) ||
            convs[0] ||
            null
        })
      } catch (error) {
        if (
          requestId === conversationLoadRequestIdRef.current &&
          profileIdRef.current === profileId
        ) {
          console.warn('Could not refresh chat conversations:', error)
          if (showInitialLoading) {
            toast.error(translationRef.current('chat.loadingConversationsFailed'))
          }
        }
      } finally {
        if (
          requestId === conversationLoadRequestIdRef.current &&
          profileIdRef.current === profileId
        ) {
          if (showInitialLoading) setIsLoading(false)
          if (conversationLoadRef.current?.requestId === requestId) {
            conversationLoadRef.current = null
          }
        }
      }
    })()
    conversationLoadRef.current = { profileId, requestId, promise: request }
    await request
  }, [profileId])

  useEffect(() => {
    void loadConversations(true)
  }, [loadConversations])

  useEffect(() => {
    if (!profileId) return
    return chatService.subscribeToConversationChanges(profileId, () => {
      void loadConversations()
    })
  }, [profileId, loadConversations])

  // Load messages when activeConv changes
  useEffect(() => {
    if (!activeConversationId || !profileId) {
      setMessages([])
      setMessagesLoading(false)
      return
    }

    const conversationId = activeConversationId
    const userId = profileId
    let isCurrentConversation = true
    const deletedForMeMessageIds = new Set<string>()
    const liveMessagesDuringLoad = new Map<string, Message>()
    setMessages([])
    setMessagesLoading(true)

    const handleMessageDeletedForMe = (messageId: string) => {
      if (!isCurrentConversation) return
      deletedForMeMessageIds.add(messageId)
      liveMessagesDuringLoad.delete(messageId)
      setMessages((previous) =>
        previous.filter((message) => message.id !== messageId)
      )
      const previewWasDeleted = conversationsRef.current.find(
        (conversation) => conversation.id === conversationId
      )?.last_message?.id === messageId
      if (previewWasDeleted) {
        void chatService
          .getLatestVisibleMessage(conversationId, userId)
          .then((latestMessage) => {
            if (!isCurrentConversation) return
            setConversations((previous) =>
              previous.map((conversation) =>
                conversation.id === conversationId
                  ? { ...conversation, last_message: latestMessage || undefined }
                  : conversation
              )
            )
          })
          .catch((error) =>
            console.warn('Could not refresh the deleted message preview:', error)
          )
      }
    }

    const unsubscribeMessages = chatService.subscribeToMessages(
      conversationId,
      (newMessage) => {
        if (!isCurrentConversation) return
        liveMessagesDuringLoad.set(newMessage.id, newMessage)
        setMessages((previous) => {
          const index = previous.findIndex((message) => message.id === newMessage.id)
          if (index < 0) return [...previous, newMessage]
          return previous.map((message) =>
            message.id === newMessage.id ? newMessage : message
          )
        })
        setConversations((previous) => {
          const updated = previous.map((conversation) =>
            conversation.id === conversationId
              ? {
                  ...conversation,
                  updated_at: newMessage.created_at,
                  last_message: newMessage,
                  unread_count:
                    newMessage.sender_id === userId
                      ? conversation.unread_count
                      : (conversation.unread_count || 0) + 1,
                }
              : conversation
          )
          return updated.sort((a, b) =>
            b.updated_at.localeCompare(a.updated_at)
          )
        })
        scrollToBottom()
        if (newMessage.sender_id !== userId) {
          void chatService.markConversationAsRead(conversationId, userId).then(() => {
            setConversations((previous) =>
              previous.map((conversation) =>
                conversation.id === conversationId
                  ? { ...conversation, unread_count: 0 }
                  : conversation
              )
            )
          })
        }
      },
      (updatedMessage) => {
        if (!isCurrentConversation) return
        liveMessagesDuringLoad.set(updatedMessage.id, updatedMessage)
        setMessages((previous) =>
          previous.map((message) =>
            message.id === updatedMessage.id ? { ...message, ...updatedMessage } : message
          )
        )
        setConversations((previous) =>
          previous.map((conversation) =>
            conversation.id === conversationId &&
                conversation.last_message?.id === updatedMessage.id
              ? {
                  ...conversation,
                  last_message: {
                    ...conversation.last_message,
                    is_deleted_for_all: updatedMessage.is_deleted_for_all,
                    content: updatedMessage.content,
                  },
                }
              : conversation
          )
        )
      },
      () => {
        if (!isCurrentConversation) return
        void chatService.getMessages(conversationId, userId).then((history) => {
          if (!isCurrentConversation) return
          const merged = new Map(
            history
              .filter((message) => !deletedForMeMessageIds.has(message.id))
              .map((message) => [message.id, message])
          )
          for (const [messageId, message] of liveMessagesDuringLoad) {
            if (!deletedForMeMessageIds.has(messageId)) merged.set(messageId, message)
          }
          setMessages([...merged.values()].sort((a, b) =>
            a.created_at.localeCompare(b.created_at)
          ))
        }).catch((error) => {
          console.warn('Could not restore chat history after reconnect:', error)
        })
        void loadConversations()
      },
      (error) => {
        if (isCurrentConversation) {
          console.warn('Chat Realtime subscription error:', error)
        }
      }
    )
    const unsubscribeMessageDeletions =
      chatService.subscribeToMessageDeletionsForMe(
        conversationId,
        userId,
        handleMessageDeletedForMe,
        (error) => {
          if (isCurrentConversation) {
            console.warn('Message deletion subscription error:', error)
          }
        }
      )

    void chatService.getMessages(conversationId, userId)
      .then((history) => {
        if (!isCurrentConversation) return
        const merged = new Map(
          history
            .filter((message) => !deletedForMeMessageIds.has(message.id))
            .map((message) => [message.id, message])
        )
        for (const [messageId, message] of liveMessagesDuringLoad) {
          if (!deletedForMeMessageIds.has(messageId)) merged.set(messageId, message)
        }
        setMessages([...merged.values()].sort((a, b) =>
          a.created_at.localeCompare(b.created_at)
        ))
        void chatService.markConversationAsRead(conversationId, userId)
      })
      .catch((error) => {
        if (isCurrentConversation) {
          console.warn('Could not load chat history:', error)
          toast.error(translationRef.current('chat.loadingMessagesFailed'))
        }
      })
      .finally(() => {
        if (isCurrentConversation) setMessagesLoading(false)
      })

    return () => {
      isCurrentConversation = false
      unsubscribeMessages()
      unsubscribeMessageDeletions()
    }
  }, [activeConversationId, profileId, loadConversations, scrollToBottom])

  useEffect(() => {
    scrollToBottom()
  }, [messages, scrollToBottom])

  // Direct participant & blocking computation
  const isDirect = activeConv?.type === 'direct'
  const isGroup = activeConv?.type === 'group'
  const otherMember = isDirect
    ? activeConv?.members?.find((m) => m.user_id !== profile?.id)
    : undefined
  const isBlockedByMe =
    Boolean(otherMember && profile && chatService.isUserBlockedByMe(otherMember.user_id, profile.id))
  const isBlockedGeneral =
    Boolean(otherMember && profile && chatService.isUserBlocked(otherMember.user_id, profile.id))

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeConv || !profile || !inputText.trim() || isBlockedGeneral) return

    const text = inputText
    setInputText('')
    setIsSending(true)

    const { data, error } = await chatService.sendMessage(activeConv.id, profile.id, text)
    setIsSending(false)

    if (error) {
      toast.error(t('chat.groupCreateFailed'))
      setInputText(text)
    } else if (data) {
      // realtime listener handles append
    }
  }

  // Message Deletion Handler
  const handleOpenDeleteMessage = (msg: Message) => {
    setMessageToDelete(msg)
    // Default to 'for_me'
    setDeleteMode('for_me')
    setIsDeleteMsgModalOpen(true)
  }

  const handleConfirmDeleteMessage = async () => {
    if (!messageToDelete || !activeConv || !profile) return

    setIsDeletingMsg(true)
    const { success, error } = await chatService.deleteMessage(
      messageToDelete.id,
      deleteMode,
      activeConv.id,
      messageToDelete.sender_id,
      profile.id
    )
    setIsDeletingMsg(false)

    if (error || !success) {
      toast.error(error || 'Failed to delete message')
      return
    }

    toast.success(t('chat.messageDeleted'))
    setIsDeleteMsgModalOpen(false)

    if (deleteMode === 'for_me') {
      // Remove from view
      setMessages((prev) => prev.filter((m) => m.id !== messageToDelete.id))
    } else {
      // Update with placeholder
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageToDelete.id ? { ...m, is_deleted_for_all: true, content: '' } : m
        )
      )
      // Also update conversation last_message preview if affected
      setConversations((prevConvs) =>
        prevConvs.map((conv) => {
          if (conv.id === activeConv.id && conv.last_message?.id === messageToDelete.id) {
            return {
              ...conv,
              last_message: {
                ...conv.last_message,
                is_deleted_for_all: true,
                content: '',
              },
            }
          }
          return conv
        })
      )
    }
    setMessageToDelete(null)
  }

  // Conversation Deletion Handler
  const handleConfirmDeleteConversation = async () => {
    if (!activeConv || !profile) return

    setIsDeletingConv(true)
    const { success, error } = await chatService.deleteConversation(activeConv.id, profile.id)
    setIsDeletingConv(false)

    if (error || !success) {
      toast.error(error || 'Failed to delete conversation')
      return
    }

    toast.success(t('chat.conversationDeleted'))
    setIsDeleteConvDialogOpen(false)

    const remaining = conversations.filter((c) => c.id !== activeConv.id)
    setConversations(remaining)
    setActiveConv(remaining[0] || null)
  }

  const handleOpenRenameGroup = () => {
    if (!isOwner || !profile || !activeConv || activeConv.type !== 'group' ||
        activeConv.created_by !== profile.id) return
    setRenameGroupName(activeConv.name || '')
    setIsRenameGroupModalOpen(true)
  }

  const handleRenameGroup = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!isOwner || !profile || !activeConv || activeConv.type !== 'group' ||
        activeConv.created_by !== profile.id) return
    const normalizedName = renameGroupName.trim()
    if (!normalizedName) {
      toast.error(t('chat.groupNameRequired'))
      return
    }
    if (normalizedName.length > 100) {
      toast.error(t('chat.groupNameTooLong'))
      return
    }

    setIsRenamingGroup(true)
    const { data, error } = await chatService.renameGroupConversation(
      activeConv.id,
      normalizedName,
      profile.id
    )
    setIsRenamingGroup(false)
    if (error || !data) {
      toast.error(t('chat.groupRenameFailed'))
      return
    }
    setConversations((previous) => previous.map((conversation) =>
      conversation.id === data.id ? { ...conversation, name: data.name } : conversation
    ))
    setActiveConv((previous) => previous?.id === data.id
      ? { ...previous, name: data.name }
      : previous
    )
    setIsRenameGroupModalOpen(false)
    toast.success(t('chat.groupRenamed'))
  }

  const handleConfirmLeaveGroup = async () => {
    if (!profile || !activeConv || activeConv.type !== 'group') return
    setIsLeavingGroup(true)
    const { success } = await chatService.leaveGroup(activeConv.id, profile.id)
    setIsLeavingGroup(false)
    if (!success) {
      toast.error(t('chat.leaveGroupFailed'))
      return
    }
    const remaining = conversations.filter((conversation) => conversation.id !== activeConv.id)
    setConversations(remaining)
    setActiveConv(remaining[0] || null)
    setMessages([])
    setIsLeaveGroupDialogOpen(false)
    toast.success(t('chat.groupLeft'))
  }

  // User Blocking Handler
  const handleConfirmBlockUser = async () => {
    if (!otherMember || !profile) return

    setIsBlockingUser(true)
    const { success, error } = await chatService.blockUser(otherMember.user_id, profile.id)
    setIsBlockingUser(false)

    if (error || !success) {
      toast.error(error || 'Failed to block user')
      return
    }

    toast.success(t('chat.userBlocked'))
    setIsBlockDialogOpen(false)
    // Force re-render of active conversation status
    setActiveConv((prev) => (prev ? { ...prev } : null))
  }

  // User Unblocking Handler
  const handleConfirmUnblockUser = async () => {
    if (!otherMember || !profile) return

    setIsUnblockingUser(true)
    const { success, error } = await chatService.unblockUser(otherMember.user_id, profile.id)
    setIsUnblockingUser(false)

    if (error || !success) {
      toast.error(error || 'Failed to unblock user')
      return
    }

    toast.success(t('chat.userUnblocked'))
    setIsUnblockDialogOpen(false)
    setActiveConv((prev) => (prev ? { ...prev } : null))
  }

  // Open group chat modal
  const handleOpenGroupModal = async () => {
    if (!profile || profile.role !== 'owner') return
    try {
      const members = await chatService.getEligibleGroupMembers(profile.id, profile.role)
      setEligibleMembers(members)
      setSelectedMemberIds([])
      setGroupName('')
      setMemberSearch('')
      setIsGroupModalOpen(true)
    } catch {
      toast.error(t('chat.loadingContactsFailed'))
    }
  }

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile || profile.role !== 'owner') {
      toast.error(t('chat.ownerOnlyGroupCreation'))
      return
    }
    if (!groupName.trim()) {
      toast.error(t('chat.groupNameRequired'))
      return
    }
    if (selectedMemberIds.length === 0) {
      toast.error(t('chat.membersRequired'))
      return
    }

    setIsCreatingGroup(true)
    const { data, error } = await chatService.createGroupConversation(
      profile.id,
      groupName.trim(),
      selectedMemberIds
    )
    setIsCreatingGroup(false)

    if (error) {
      toast.error(t('chat.groupCreateFailed'))
    } else {
      toast.success(t('chat.groupCreated'))
      setIsGroupModalOpen(false)
      await loadConversations()
      if (data) {
        setActiveConv(data)
      }
    }
  }

  // Open direct chat modal
  const handleOpenDirectModal = async () => {
    if (!profile) return
    try {
      const contacts = await chatService.getEligibleDirectContacts(profile.id, profile.role)
      setAvailableContacts(contacts)
      setContactSearch('')
      setIsDirectModalOpen(true)
    } catch {
      toast.error(t('chat.loadingContactsFailed'))
    }
  }

  const handleStartDirectChat = async (otherUserId: string) => {
    if (!profile) return
    setIsStartingDirect(true)
    const { data, error } = await chatService.createDirectConversation(profile.id, otherUserId)
    setIsStartingDirect(false)

    if (error) {
      toast.error(error)
    } else if (data) {
      setIsDirectModalOpen(false)
      await loadConversations()
      setActiveConv(data)
    }
  }

  // Helper to format title of conversation
  const getConvTitle = (conv: Conversation) => {
    if (conv.type === 'group') return conv.name || t('common.groupChat')
    const other = conv.members?.find((m) => m.user_id !== profile?.id)
    return other?.profile?.full_name || t('common.directChat')
  }

  const getConvAvatar = (conv: Conversation) => {
    if (conv.type === 'group') return undefined
    const other = conv.members?.find((m) => m.user_id !== profile?.id)
    return other?.profile?.avatar_url || undefined
  }

  const renderRoleBadge = (role: EligibleContact['role']) => {
    switch (role) {
      case 'owner':
        return <Badge variant="primary" size="sm">{t('common.gymOwner')}</Badge>
      case 'trainer':
        return <Badge variant="energy" size="sm">{t('common.trainer')}</Badge>
      case 'assignedTrainee':
        return <Badge variant="success" size="sm">{t('common.assignedTrainee')}</Badge>
      case 'trainee':
      default:
        return <Badge variant="neutral" size="sm">{t('common.trainee')}</Badge>
    }
  }

  const filteredContacts = availableContacts.filter((c) =>
    c.name.toLowerCase().includes(contactSearch.toLowerCase()) ||
    (c.email && c.email.toLowerCase().includes(contactSearch.toLowerCase()))
  )

  const filteredMembers = eligibleMembers.filter((m) =>
    m.name.toLowerCase().includes(memberSearch.toLowerCase()) ||
    (m.email && m.email.toLowerCase().includes(memberSearch.toLowerCase()))
  )

  return (
    <div className="h-[calc(100vh-8rem)] flex flex-col rounded-3xl border border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900 overflow-hidden shadow-xs">
      <div className="flex flex-1 min-h-0">
        {/* Conversations Sidebar (Left) */}
        <div className="w-80 shrink-0 border-e border-surface-200 dark:border-surface-800 flex flex-col bg-surface-50/50 dark:bg-surface-950/20">
          <div className="p-4 border-b border-surface-200 dark:border-surface-800 flex items-center justify-between">
            <h2 className="font-bold text-base text-surface-900 dark:text-surface-100 font-heading">
              {t('chat.title')}
            </h2>
            <div className="flex items-center gap-1">
              {canCreateGroup && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleOpenGroupModal}
                  className="text-xs px-2.5 py-1"
                >
                  <Users className="h-3.5 w-3.5 me-1" />
                  + {t('common.group')}
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                onClick={handleOpenDirectModal}
                className="text-xs px-2.5 py-1"
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="p-2 border-b border-surface-100 dark:border-surface-800 text-[11px] text-surface-400 px-4">
            {t('chat.retentionNotice')}
          </div>

          {/* Conversations list */}
          <div className="flex-1 overflow-y-auto divide-y divide-surface-100 dark:divide-surface-800/60 no-scrollbar">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-surface-400">{t('chat.loading')}</div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-surface-400">
                {t('chat.noConversations')}
              </div>
            ) : (
              conversations.map((c) => {
                const isSelected = activeConv?.id === c.id
                const title = getConvTitle(c)
                const avatar = getConvAvatar(c)

                return (
                  <button
                    key={c.id}
                    onClick={() => setActiveConv(c)}
                    className={`w-full text-start p-3.5 flex items-center gap-3 transition-colors ${
                      isSelected
                        ? 'bg-primary-50 dark:bg-primary-950/40 border-s-4 border-primary-600'
                        : 'hover:bg-surface-100/60 dark:hover:bg-surface-800/40'
                    }`}
                  >
                    {c.type === 'group' ? (
                      <div className="h-10 w-10 rounded-full bg-energy-100 dark:bg-energy-950 text-energy-600 dark:text-energy-400 flex items-center justify-center shrink-0">
                        <Users className="h-5 w-5" />
                      </div>
                    ) : (
                      <Avatar src={avatar} name={title} size="md" />
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-surface-900 dark:text-surface-100 truncate">
                          {title}
                        </p>
                        {c.last_message && (
                          <span className="text-[10px] text-surface-400 shrink-0">
                            {new Date(c.last_message.created_at).toLocaleTimeString(i18n.resolvedLanguage || 'en', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-surface-500 truncate mt-0.5">
                        {c.last_message?.is_deleted_for_all ? (
                          <span className="italic opacity-70">[{t('chat.messageDeletedPlaceholder')}]</span>
                        ) : (
                          c.last_message?.content || t('common.noMessagesYet')
                        )}
                      </p>
                    </div>

                    {(c.unread_count || 0) > 0 && (
                      <span className="h-5 w-5 rounded-full bg-primary-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {c.unread_count}
                      </span>
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* Active Conversation Chat Window (Right) */}
        {activeConv ? (
          <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-surface-900">
            {/* Chat header */}
            <div className="h-16 px-6 border-b border-surface-200 dark:border-surface-800 flex items-center justify-between bg-white dark:bg-surface-900 shrink-0">
              <div className="flex items-center gap-3">
                {activeConv.type === 'group' ? (
                  <div className="h-9 w-9 rounded-full bg-energy-100 dark:bg-energy-950 text-energy-600 flex items-center justify-center">
                    <Users className="h-4 w-4" />
                  </div>
                ) : (
                  <Avatar
                    src={getConvAvatar(activeConv)}
                    name={getConvTitle(activeConv)}
                    size="sm"
                  />
                )}
                <div>
                  <h3 className="font-semibold text-sm text-surface-900 dark:text-surface-100 font-heading">
                    {getConvTitle(activeConv)}
                  </h3>
                  <span className="text-[11px] text-surface-400">
                    {activeConv.type === 'group'
                      ? t('common.participants', { count: activeConv.members?.length || 0 })
                      : t('common.realTimeCommunication')}
                  </span>
                </div>
              </div>

              {/* Conversation Actions Menu */}
              <div className="relative" ref={convMenuRef}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsConvMenuOpen((prev) => !prev)}
                  className="h-8 w-8 p-0 rounded-full hover:bg-surface-100 dark:hover:bg-surface-800"
                  aria-label={t('chat.moreOptions')}
                >
                  <MoreVertical className="h-4 w-4 text-surface-500" />
                </Button>

                {isConvMenuOpen && (
                  <div className="absolute end-0 top-full mt-1 w-52 rounded-xl bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 shadow-lg py-1.5 z-20">
                    {isGroup && isOwner && profile && activeConv?.created_by === profile.id && (
                      <button
                        onClick={() => {
                          setIsConvMenuOpen(false)
                          handleOpenRenameGroup()
                        }}
                        className="w-full text-start px-3.5 py-2 text-xs text-surface-700 dark:text-surface-200 hover:bg-surface-50 dark:hover:bg-surface-800 flex items-center gap-2 transition-colors"
                      >
                        <Pencil className="h-4 w-4" />
                        {t('chat.renameGroup')}
                      </button>
                    )}
                    {isGroup && (
                      <button
                        onClick={() => {
                          setIsConvMenuOpen(false)
                          setIsLeaveGroupDialogOpen(true)
                        }}
                        className="w-full text-start px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 transition-colors"
                      >
                        <LogOut className="h-4 w-4" />
                        {t('chat.leaveGroup')}
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setIsConvMenuOpen(false)
                        setIsDeleteConvDialogOpen(true)
                      }}
                      className="w-full text-start px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                      {t('chat.deleteConversation')}
                    </button>

                    {isDirect && otherMember && (
                      <button
                        onClick={() => {
                          setIsConvMenuOpen(false)
                          if (isBlockedByMe) {
                            setIsUnblockDialogOpen(true)
                          } else {
                            setIsBlockDialogOpen(true)
                          }
                        }}
                        className={`w-full text-start px-3.5 py-2 text-xs flex items-center gap-2 transition-colors ${
                          isBlockedByMe
                            ? 'text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950/30'
                            : 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                        }`}
                      >
                        {isBlockedByMe ? (
                          <>
                            <ShieldCheck className="h-4 w-4" />
                            {t('chat.unblockUser')}
                          </>
                        ) : (
                          <>
                            <Ban className="h-4 w-4" />
                            {t('chat.blockUser')}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Blocked Status Banner */}
            {isBlockedGeneral && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 px-6 py-2.5 flex items-center justify-between text-xs text-amber-800 dark:text-amber-200 shrink-0">
                <div className="flex items-center gap-2">
                  <Ban className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{isBlockedByMe ? t('chat.blockedBanner') : t('chat.cannotMessageBlocked')}</span>
                </div>
                {isBlockedByMe && otherMember && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsUnblockDialogOpen(true)}
                    className="text-xs py-0.5 px-2.5 h-7"
                  >
                    {t('chat.unblockUser')}
                  </Button>
                )}
              </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4 no-scrollbar">
              {messagesLoading ? (
                <div className="p-8 text-center text-xs text-surface-400">
                  {t('common.loading')}
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-surface-400 text-sm">
                  <MessageSquare className="h-10 w-10 opacity-30 mb-2" />
                  <p>{t('chat.noMessages')}</p>
                  <p className="text-xs text-surface-400 mt-1">
                    {t('common.sendFirstMessage')}
                  </p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.sender_id === profile?.id
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col group ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      {!isMine && m.sender && (
                        <span className="text-[11px] text-surface-400 ms-1 mb-1 font-medium">
                          {m.sender.full_name}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5 max-w-md">
                        {/* Delete action for sender (or receiver for_me) */}
                        {!m.is_deleted_for_all && (
                          <button
                            onClick={() => handleOpenDeleteMessage(m)}
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-surface-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-full transition-opacity"
                            title={t('chat.deleteMessage')}
                            aria-label={t('chat.deleteMessage')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <div
                          className={`rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                            m.is_deleted_for_all
                              ? 'bg-surface-100/70 dark:bg-surface-800/50 text-surface-400 dark:text-surface-500 italic border border-dashed border-surface-200 dark:border-surface-700'
                              : isMine
                              ? 'bg-primary-600 text-white rounded-ee-xs'
                              : 'bg-surface-100 dark:bg-surface-800 text-surface-900 dark:text-surface-100 rounded-es-xs'
                          }`}
                        >
                          {m.is_deleted_for_all ? (
                            <p className="flex items-center gap-1.5 text-xs py-0.5">
                              <Trash2 className="h-3.5 w-3.5 opacity-60 shrink-0" />
                              <span>{t('chat.messageDeletedPlaceholder')}</span>
                            </p>
                          ) : (
                            <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                          )}
                        </div>
                      </div>

                      <span className="text-[10px] text-surface-400 mt-1 px-1">
                        {new Date(m.created_at).toLocaleTimeString(i18n.resolvedLanguage || 'en', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  )
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Message Input Box */}
            <form
              onSubmit={handleSendMessage}
              className="p-4 border-t border-surface-200 dark:border-surface-800 bg-white dark:bg-surface-900 flex items-center gap-3 shrink-0"
            >
              <input
                type="text"
                placeholder={isBlockedGeneral ? t('chat.cannotMessageBlocked') : t('chat.typeMessage')}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={isBlockedGeneral || isSending}
                className="flex-1 rounded-xl border border-surface-300 dark:border-surface-700 bg-surface-50 dark:bg-surface-800 text-surface-900 dark:text-surface-100 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
              />

              <Button
                type="submit"
                variant="primary"
                disabled={!inputText.trim() || isSending || isBlockedGeneral}
                isLoading={isSending}
                className="rounded-xl px-4"
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-surface-400">
            <MessageSquare className="h-12 w-12 opacity-30 mb-3" />
            <p className="text-base font-semibold">{t('chat.title')}</p>
            <p className="text-xs text-surface-400 mt-1 max-w-sm">
              {t('chat.emptySelection')}
            </p>
          </div>
        )}
      </div>

      {/* Message Deletion Modal */}
      <Modal
        isOpen={isDeleteMsgModalOpen}
        onClose={() => {
          setIsDeleteMsgModalOpen(false)
          setMessageToDelete(null)
        }}
        title={t('chat.deleteMessageConfirmTitle')}
        maxWidth="sm"
      >
        <div className="space-y-4">
          {messageToDelete?.sender_id === profile?.id ? (
            <>
              <p className="text-xs text-surface-500 dark:text-surface-400">
                {t('chat.chooseDeleteOption')}
              </p>

              <div className="space-y-2">
                <label
                  onClick={() => setDeleteMode('for_me')}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                    deleteMode === 'for_me'
                      ? 'border-primary-500 bg-primary-50/50 dark:bg-primary-950/30'
                      : 'border-surface-200 dark:border-surface-700 hover:bg-surface-50 dark:hover:bg-surface-800/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="deleteMode"
                    checked={deleteMode === 'for_me'}
                    onChange={() => setDeleteMode('for_me')}
                    className="mt-0.5 text-primary-600 focus:ring-primary-500"
                  />
                  <div>
                    <p className="text-sm font-medium text-surface-900 dark:text-surface-100">
                      {t('chat.deleteForMe')}
                    </p>
                    <p className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">
                      {t('chat.deleteForMeDesc')}
                    </p>
                  </div>
                </label>

                <label
                  onClick={() => setDeleteMode('for_everyone')}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                    deleteMode === 'for_everyone'
                      ? 'border-rose-500 bg-rose-50/50 dark:bg-rose-950/30'
                      : 'border-surface-200 dark:border-surface-700 hover:bg-surface-50 dark:hover:bg-surface-800/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="deleteMode"
                    checked={deleteMode === 'for_everyone'}
                    onChange={() => setDeleteMode('for_everyone')}
                    className="mt-0.5 text-rose-600 focus:ring-rose-500"
                  />
                  <div>
                    <p className="text-sm font-medium text-surface-900 dark:text-surface-100">
                      {t('chat.deleteForEveryone')}
                    </p>
                    <p className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">
                      {t('chat.deleteForEveryoneDesc')}
                    </p>
                  </div>
                </label>
              </div>
            </>
          ) : (
            <p className="text-sm text-surface-600 dark:text-surface-300">
              {t('chat.deleteForMeDesc')}
            </p>
          )}

          <div className="flex items-center gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => {
                setIsDeleteMsgModalOpen(false)
                setMessageToDelete(null)
              }}
              disabled={isDeletingMsg}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="danger"
              className="flex-1"
              onClick={handleConfirmDeleteMessage}
              isLoading={isDeletingMsg}
            >
              {t('common.delete')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Conversation Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isDeleteConvDialogOpen}
        onClose={() => setIsDeleteConvDialogOpen(false)}
        onConfirm={handleConfirmDeleteConversation}
        title={t('chat.deleteConversationConfirmTitle')}
        message={t('chat.deleteConversationDesc')}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        variant="danger"
        isLoading={isDeletingConv}
      />

      <Modal
        isOpen={isRenameGroupModalOpen}
        onClose={() => {
          if (!isRenamingGroup) setIsRenameGroupModalOpen(false)
        }}
        title={t('chat.renameGroup')}
        maxWidth="sm"
      >
        <form onSubmit={handleRenameGroup} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-surface-700 dark:text-surface-300 mb-1.5 font-heading">
              {t('chat.groupName')}
            </label>
            <Input
              value={renameGroupName}
              onChange={(event) => setRenameGroupName(event.target.value)}
              maxLength={100}
              required
              autoFocus
              disabled={isRenamingGroup}
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-surface-200 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRenamingGroup}
              onClick={() => setIsRenameGroupModalOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isRenamingGroup}
              disabled={!renameGroupName.trim() || isRenamingGroup}
            >
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={isLeaveGroupDialogOpen}
        onClose={() => {
          if (!isLeavingGroup) setIsLeaveGroupDialogOpen(false)
        }}
        onConfirm={handleConfirmLeaveGroup}
        title={t('chat.leaveGroupConfirmTitle')}
        message={t('chat.leaveGroupDesc')}
        confirmText={t('chat.leaveGroup')}
        cancelText={t('common.cancel')}
        variant="danger"
        isLoading={isLeavingGroup}
      />

      {/* Block User Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isBlockDialogOpen}
        onClose={() => setIsBlockDialogOpen(false)}
        onConfirm={handleConfirmBlockUser}
        title={t('chat.blockUserConfirmTitle')}
        message={t('chat.blockUserDesc')}
        confirmText={t('chat.blockUser')}
        cancelText={t('common.cancel')}
        variant="danger"
        isLoading={isBlockingUser}
      />

      {/* Unblock User Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isUnblockDialogOpen}
        onClose={() => setIsUnblockDialogOpen(false)}
        onConfirm={handleConfirmUnblockUser}
        title={t('chat.unblockUserConfirmTitle')}
        message={t('chat.unblockUserDesc')}
        confirmText={t('chat.unblockUser')}
        cancelText={t('common.cancel')}
        variant="primary"
        isLoading={isUnblockingUser}
      />

      {/* New Group Chat Modal */}
      <Modal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        title={t('chat.newGroup')}
        maxWidth="md"
      >
        <form onSubmit={handleCreateGroup} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-surface-700 dark:text-surface-300 mb-1.5 font-heading">
              {t('chat.groupName')} *
            </label>
            <Input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={t('chat.groupNamePlaceholder')}
              maxLength={100}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-surface-700 dark:text-surface-300 mb-1.5 font-heading">
              {t('chat.selectMembers')} *
            </label>
            <div className="relative mb-2">
              <Search className="absolute start-3 top-2.5 h-4 w-4 text-surface-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={t('chat.searchMembers')}
                className="w-full ps-9 pe-3 py-1.5 text-xs rounded-xl border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800 text-surface-900 dark:text-surface-100 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>

            <div className="max-h-48 overflow-y-auto border border-surface-200 dark:border-surface-700 rounded-xl divide-y divide-surface-100 dark:divide-surface-800">
              {filteredMembers.length === 0 ? (
                <div className="p-4 text-center text-xs text-surface-400">
                  {t('chat.noMembersFound')}
                </div>
              ) : (
                filteredMembers.map((m) => {
                  const isSelected = selectedMemberIds.includes(m.id)
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedMemberIds((prev) =>
                          isSelected ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                        )
                      }}
                      className="w-full p-2.5 text-start flex items-center justify-between hover:bg-surface-50 dark:hover:bg-surface-800/50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar src={m.avatar_url || undefined} name={m.name} size="sm" />
                        <div>
                          <p className="text-xs font-semibold text-surface-900 dark:text-surface-100">
                            {m.name}
                          </p>
                          <div className="mt-0.5">{renderRoleBadge(m.role)}</div>
                        </div>
                      </div>
                      <div
                        className={`h-5 w-5 rounded-md border flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-primary-600 border-primary-600 text-white'
                            : 'border-surface-300 dark:border-surface-600'
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
            <p className="text-[11px] text-surface-400 mt-1">
              {selectedMemberIds.length} {t('common.selected')} (Max 50)
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-surface-200 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsGroupModalOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isCreatingGroup}
              disabled={selectedMemberIds.length === 0 || !groupName.trim()}
            >
              {t('chat.newGroup')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* New Direct Chat Modal */}
      <Modal
        isOpen={isDirectModalOpen}
        onClose={() => setIsDirectModalOpen(false)}
        title={t('chat.newConversation')}
        maxWidth="md"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute start-3 top-2.5 h-4 w-4 text-surface-400" />
            <input
              type="text"
              value={contactSearch}
              onChange={(e) => setContactSearch(e.target.value)}
              placeholder={t('chat.searchContacts')}
              className="w-full ps-9 pe-3 py-1.5 text-xs rounded-xl border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-800 text-surface-900 dark:text-surface-100 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>

          <div className="max-h-64 overflow-y-auto border border-surface-200 dark:border-surface-700 rounded-xl divide-y divide-surface-100 dark:divide-surface-800">
            {filteredContacts.length === 0 ? (
              <div className="p-4 text-center text-xs text-surface-400">
                {t('chat.noContactsFound')}
              </div>
            ) : (
              filteredContacts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleStartDirectChat(c.id)}
                  disabled={isStartingDirect || c.is_blocked}
                  className="w-full p-3 text-start flex items-center justify-between hover:bg-surface-50 dark:hover:bg-surface-800/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="flex items-center gap-3">
                    <Avatar src={c.avatar_url || undefined} name={c.name} size="md" />
                    <div>
                      <p className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                        {c.name}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {renderRoleBadge(c.role)}
                        {c.is_blocked && (
                          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                            ({t('chat.blockUser')})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Plus className="h-4 w-4 text-surface-400" />
                </button>
              ))
            )}
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsDirectModalOpen(false)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
