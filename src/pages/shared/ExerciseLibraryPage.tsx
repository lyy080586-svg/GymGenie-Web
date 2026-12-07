import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { exerciseService } from '@/services/exerciseService'
import { useAuthStore } from '@/stores/authStore'
import type { Exercise, CreateExerciseForm } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ExerciseImage } from '@/components/ui/ExerciseImage'
import { Plus, Search, Edit2, Trash2, Video, Image as ImageIcon, Play, Dumbbell } from 'lucide-react'
import toast from 'react-hot-toast'

export function ExerciseLibraryPage() {
  const { t } = useTranslation()
  const { profile } = useAuthStore()
  const isOwner = profile?.role === 'owner'

  const [exercises, setExercises] = useState<Exercise[]>([])
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [previewExercise, setPreviewExercise] = useState<Exercise | null>(null)
  const [exerciseToDelete, setExerciseToDelete] = useState<Exercise | null>(null)
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Add Form
  const [addForm, setAddForm] = useState<CreateExerciseForm>({
    name: '',
    description: '',
    video_url: '',
    image_url: '',
  })

  // Edit Form
  const [editForm, setEditForm] = useState<CreateExerciseForm>({
    name: '',
    description: '',
    video_url: '',
    image_url: '',
  })

  const loadExercises = async () => {
    setIsLoading(true)
    const data = await exerciseService.getAllExercises(search)
    setExercises(data)
    setIsLoading(false)
  }

  useEffect(() => {
    loadExercises()
  }, [search])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
    setIsSubmitting(true)
    const { error } = await exerciseService.createExercise(addForm, profile.id)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('exercises.created'))
      setIsAddModalOpen(false)
      setAddForm({ name: '', description: '', video_url: '', image_url: '' })
      loadExercises()
    }
  }

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedExercise) return
    setIsSubmitting(true)
    const { error } = await exerciseService.updateExercise(selectedExercise.id, editForm)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('exercises.updated'))
      setIsEditModalOpen(false)
      loadExercises()
    }
  }

  const handleDelete = async () => {
    if (!exerciseToDelete) return
    setIsSubmitting(true)
    const { error } = await exerciseService.deleteExercise(exerciseToDelete.id)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('exercises.deleted'))
      setExerciseToDelete(null)
      loadExercises()
    }
  }

  const openEditModal = (ex: Exercise) => {
    setSelectedExercise(ex)
    setEditForm({
      name: ex.name,
      description: ex.description || '',
      video_url: ex.video_url || '',
      image_url: ex.image_url || '',
    })
    setIsEditModalOpen(true)
  }

  // Format video url for iframe if YouTube
  const getEmbedUrl = (url?: string | null) => {
    if (!url) return null
    if (url.includes('youtube.com/watch?v=')) {
      const id = url.split('v=')[1]?.split('&')[0]
      return `https://www.youtube.com/embed/${id}`
    }
    if (url.includes('youtu.be/')) {
      const id = url.split('youtu.be/')[1]?.split('?')[0]
      return `https://www.youtube.com/embed/${id}`
    }
    return url
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('exercises.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {isOwner
              ? t('exercises.ownerLibraryDescription')
              : t('exercises.trainerLibraryDescription')}
          </p>
        </div>

        {isOwner && (
          <Button
            onClick={() => setIsAddModalOpen(true)}
            leftIcon={<Plus className="h-4 w-4" />}
            variant="primary"
          >
            {t('exercises.addExercise')}
          </Button>
        )}
      </div>

      {/* Search */}
      <div className="max-w-md">
        <Input
          placeholder={t('exercises.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </div>

      {/* Grid of Exercises */}
      {isLoading ? (
        <div className="p-12 text-center text-surface-400">{t('common.loading')}</div>
      ) : exercises.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-surface-200 dark:border-surface-800 text-surface-400">
          <Dumbbell className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-base font-semibold">{t('exercises.noExercises')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {exercises.map((ex) => (
            <Card
              key={ex.id}
              hover
              className="flex flex-col overflow-hidden transition-all duration-200"
            >
              {/* Media banner preview */}
              <div
                className="relative h-44 bg-surface-100 dark:bg-surface-800 flex items-center justify-center cursor-pointer group overflow-hidden"
                onClick={() => setPreviewExercise(ex)}
              >
                <ExerciseImage
                  src={ex.image_url}
                  alt={ex.name}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />

                {ex.video_url && (
                  <div className="absolute inset-0 bg-surface-950/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="h-12 w-12 rounded-full bg-primary-600 text-white flex items-center justify-center shadow-lg">
                      <Play className="h-6 w-6 ms-0.5 fill-current" />
                    </div>
                  </div>
                )}
              </div>

              {/* Info */}
              <div className="p-4 flex flex-col flex-1">
                <h3 className="font-semibold text-surface-900 dark:text-surface-100 text-base font-heading">
                  {ex.name}
                </h3>
                {ex.description && (
                  <p className="text-xs text-surface-500 dark:text-surface-400 line-clamp-2 mt-1">
                    {ex.description}
                  </p>
                )}

                <div className="mt-auto pt-4 flex items-center justify-between border-t border-surface-100 dark:border-surface-800">
                  <div className="flex items-center gap-2 text-xs text-surface-400">
                    {ex.video_url && (
                      <span className="flex items-center gap-1 text-primary-600 dark:text-primary-400">
                        <Video className="h-3.5 w-3.5" /> {t('common.video')}
                      </span>
                    )}
                    {ex.image_url && (
                      <span className="flex items-center gap-1 text-accent-600 dark:text-accent-400">
                        <ImageIcon className="h-3.5 w-3.5" /> {t('common.image')}
                      </span>
                    )}
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditModal(ex)}
                        title={t('common.edit')}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:bg-rose-50"
                        onClick={() => setExerciseToDelete(ex)}
                        title={t('common.delete')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Exercise Detail / Video Preview Modal */}
      {previewExercise && (
        <Modal
          isOpen={!!previewExercise}
          onClose={() => setPreviewExercise(null)}
          title={previewExercise.name}
          description={previewExercise.description}
          maxWidth="lg"
        >
          <div className="space-y-4">
            {previewExercise.video_url && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-surface-500 mb-2">
                  {t('exercises.videoPreview')}
                </h4>
                <div className="relative aspect-video rounded-xl overflow-hidden bg-black">
                  <iframe
                    src={getEmbedUrl(previewExercise.video_url) || ''}
                    title={previewExercise.name}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>
            )}

            {previewExercise.image_url && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-surface-500 mb-2">
                  {t('exercises.imagePreview')}
                </h4>
                <div className="rounded-xl overflow-hidden bg-surface-100 dark:bg-surface-800 h-64 flex justify-center items-center">
                  <ExerciseImage
                    src={previewExercise.image_url}
                    alt={previewExercise.name}
                    objectFit="contain"
                    showDriveLinkOnError
                  />
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Add Exercise Modal (Owner Only) */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={t('exercises.addExercise')}
        description={t('exercises.addDescription')}
        maxWidth="md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label={t('exercises.name')}
            placeholder={t('exercises.exampleName')}
            required
            value={addForm.name}
            onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
          />

          <div className="w-full">
            <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
              {t('exercises.description')}
            </label>
            <textarea
              className="w-full rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={3}
              placeholder={t('exercises.exampleDescription')}
              value={addForm.description}
              onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
            />
          </div>

          <Input
            label={t('exercises.videoUrl')}
              placeholder={t('exercises.videoUrl')}
            value={addForm.video_url}
            onChange={(e) => setAddForm({ ...addForm, video_url: e.target.value })}
            leftIcon={<Video className="h-4 w-4" />}
          />

          <div>
            <Input
              label={t('exercises.imageUrl')}
              placeholder={t('exercises.imageUrl')}
              value={addForm.image_url}
              onChange={(e) => setAddForm({ ...addForm, image_url: e.target.value })}
              leftIcon={<ImageIcon className="h-4 w-4" />}
            />
            <p className="text-xs text-surface-500 dark:text-surface-400 mt-1">
              {t('exercises.driveTip')}
            </p>
            {addForm.image_url && (
              <div className="mt-3">
                <span className="block text-xs font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                  {t('exercises.imagePreview')}
                </span>
                <div className="relative h-44 rounded-xl border border-surface-200 dark:border-surface-700 overflow-hidden bg-surface-50 dark:bg-surface-900 flex items-center justify-center">
                  <ExerciseImage
                    src={addForm.image_url}
                    alt={addForm.name || 'Preview'}
                    objectFit="contain"
                    showDriveLinkOnError
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAddModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {t('exercises.addExercise')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Exercise Modal (Owner Only) */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={t('exercises.editExercise')}
        description={t('exercises.editDescription')}
        maxWidth="md"
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <Input
            label={t('exercises.name')}
            required
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />

          <div className="w-full">
            <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
              {t('exercises.description')}
            </label>
            <textarea
              className="w-full rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={3}
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </div>

          <Input
            label={t('exercises.videoUrl')}
            value={editForm.video_url}
            onChange={(e) => setEditForm({ ...editForm, video_url: e.target.value })}
            leftIcon={<Video className="h-4 w-4" />}
          />

          <div>
            <Input
              label={t('exercises.imageUrl')}
              value={editForm.image_url}
              onChange={(e) => setEditForm({ ...editForm, image_url: e.target.value })}
              leftIcon={<ImageIcon className="h-4 w-4" />}
            />
            <p className="text-xs text-surface-500 dark:text-surface-400 mt-1">
              {t('exercises.driveTip')}
            </p>
            {editForm.image_url && (
              <div className="mt-3">
                <span className="block text-xs font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                  {t('exercises.imagePreview')}
                </span>
                <div className="relative h-44 rounded-xl border border-surface-200 dark:border-surface-700 overflow-hidden bg-surface-50 dark:bg-surface-900 flex items-center justify-center">
                  <ExerciseImage
                    src={editForm.image_url}
                    alt={editForm.name || 'Preview'}
                    objectFit="contain"
                    showDriveLinkOnError
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-surface-100 dark:border-surface-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsEditModalOpen(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Exercise Dialog */}
      {exerciseToDelete && (
        <ConfirmDialog
          isOpen={!!exerciseToDelete}
          onClose={() => setExerciseToDelete(null)}
          onConfirm={handleDelete}
          isLoading={isSubmitting}
          variant="danger"
          title={t('exercises.confirmDelete')}
          message={`Are you sure you want to delete "${exerciseToDelete.name}" from the exercise library?`}
          confirmText={t('common.delete')}
        />
      )}
    </div>
  )
}

