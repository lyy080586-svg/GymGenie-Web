import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { foodService } from '@/services/foodService'
import { useAuthStore } from '@/stores/authStore'
import type { Food, CreateFoodForm } from '@/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Plus, Search, Edit2, Trash2, UtensilsCrossed, Apple, Image as ImageIcon } from 'lucide-react'
import toast from 'react-hot-toast'

export function FoodLibraryPage() {
  const { t } = useTranslation()
  const { profile } = useAuthStore()
  const isOwner = profile?.role === 'owner'

  const [foods, setFoods] = useState<Food[]>([])
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [selectedFood, setSelectedFood] = useState<Food | null>(null)
  const [foodToDelete, setFoodToDelete] = useState<Food | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Add Form
  const [addForm, setAddForm] = useState<CreateFoodForm>({
    name: '',
    description: '',
    image_url: '',
    calories_per_100g: 0,
    protein_per_100g: 0,
    carbs_per_100g: 0,
  })

  // Edit Form
  const [editForm, setEditForm] = useState<CreateFoodForm>({
    name: '',
    description: '',
    image_url: '',
    calories_per_100g: 0,
    protein_per_100g: 0,
    carbs_per_100g: 0,
  })

  const loadFoods = async () => {
    setIsLoading(true)
    const data = await foodService.getAllFoods(search)
    setFoods(data)
    setIsLoading(false)
  }

  useEffect(() => {
    loadFoods()
  }, [search])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!profile) return
    setIsSubmitting(true)
    const { error } = await foodService.createFood(addForm, profile.id)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('foods.created'))
      setIsAddModalOpen(false)
      setAddForm({
        name: '',
        description: '',
        image_url: '',
        calories_per_100g: 0,
        protein_per_100g: 0,
        carbs_per_100g: 0,
      })
      loadFoods()
    }
  }

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedFood) return
    setIsSubmitting(true)
    const { error } = await foodService.updateFood(selectedFood.id, editForm)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('foods.updated'))
      setIsEditModalOpen(false)
      loadFoods()
    }
  }

  const handleDelete = async () => {
    if (!foodToDelete) return
    setIsSubmitting(true)
    const { error } = await foodService.deleteFood(foodToDelete.id)
    setIsSubmitting(false)

    if (error) {
      toast.error(t('common.operationFailed'))
    } else {
      toast.success(t('foods.deleted'))
      setFoodToDelete(null)
      loadFoods()
    }
  }

  const openEditModal = (food: Food) => {
    setSelectedFood(food)
    setEditForm({
      name: food.name,
      description: food.description || '',
      image_url: food.image_url || '',
      calories_per_100g: food.calories_per_100g,
      protein_per_100g: food.protein_per_100g,
      carbs_per_100g: food.carbs_per_100g,
    })
    setIsEditModalOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 font-heading">
            {t('foods.title')}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {isOwner
              ? t('foods.ownerLibraryDescription')
              : t('foods.trainerLibraryDescription')}
          </p>
        </div>

        {isOwner && (
          <Button
            onClick={() => setIsAddModalOpen(true)}
            leftIcon={<Plus className="h-4 w-4" />}
            variant="primary"
          >
            {t('foods.addFood')}
          </Button>
        )}
      </div>

      {/* Search Bar */}
      <div className="max-w-md">
        <Input
          placeholder={t('foods.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
      </div>

      {/* Food Cards Grid */}
      {isLoading ? (
        <div className="p-12 text-center text-surface-400">{t('common.loading')}</div>
      ) : foods.length === 0 ? (
        <div className="p-12 text-center rounded-2xl border border-dashed border-surface-200 dark:border-surface-800 text-surface-400">
          <UtensilsCrossed className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-base font-semibold">{t('foods.noFoods')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {foods.map((food) => (
            <Card key={food.id} hover className="flex flex-col overflow-hidden">
              <div className="h-36 bg-surface-100 dark:bg-surface-800 flex items-center justify-center relative overflow-hidden">
                {food.image_url ? (
                  <img
                    src={food.image_url}
                    alt={food.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Apple className="h-12 w-12 text-surface-300 dark:text-surface-600" />
                )}
              </div>

              <div className="p-4 flex flex-col flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-surface-900 dark:text-surface-100 text-base font-heading">
                    {food.name}
                  </h3>
                  {isOwner && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openEditModal(food)}
                        className="p-1 text-surface-400 hover:text-surface-600 dark:hover:text-surface-200"
                        title={t('common.edit')}
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setFoodToDelete(food)}
                        className="p-1 text-surface-400 hover:text-rose-600"
                        title={t('common.delete')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {food.description && (
                  <p className="text-xs text-surface-500 dark:text-surface-400 line-clamp-2 mt-1">
                    {food.description}
                  </p>
                )}

                {/* Macros breakdown per 100g */}
                <div className="mt-auto pt-4 border-t border-surface-100 dark:border-surface-800">
                  <p className="text-[10px] uppercase font-semibold text-surface-400 mb-2">
                    Nutritional Value (per 100g)
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-1.5 rounded-lg bg-energy-50 dark:bg-energy-950/50">
                      <p className="text-[10px] text-surface-500">{t('nutritionPlans.targetCaloriesShort')}</p>
                      <p className="text-xs font-bold text-energy-600 dark:text-energy-400">
                        {food.calories_per_100g}
                      </p>
                    </div>
                    <div className="p-1.5 rounded-lg bg-primary-50 dark:bg-primary-950/50">
                      <p className="text-[10px] text-surface-500">{t('nutritionPlans.proteinShort')}</p>
                      <p className="text-xs font-bold text-primary-600 dark:text-primary-400">
                        {food.protein_per_100g}g
                      </p>
                    </div>
                    <div className="p-1.5 rounded-lg bg-accent-50 dark:bg-accent-950/50">
                      <p className="text-[10px] text-surface-500">{t('nutritionPlans.carbsShort')}</p>
                      <p className="text-xs font-bold text-accent-600 dark:text-accent-400">
                        {food.carbs_per_100g}g
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add Food Modal (Owner Only) */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={t('foods.addFood')}
        description={t('foods.addDescription')}
        maxWidth="md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label={t('foods.name')}
            placeholder={t('foods.exampleName')}
            required
            value={addForm.name}
            onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
          />

          <div className="w-full">
            <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
              {t('foods.description')}
            </label>
            <textarea
              className="w-full rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={2}
              placeholder={t('foods.exampleDescription')}
              value={addForm.description}
              onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
            />
          </div>

          <Input
            label={t('foods.imageUrl')}
              placeholder={t('foods.imageUrl')}
            value={addForm.image_url}
            onChange={(e) => setAddForm({ ...addForm, image_url: e.target.value })}
            leftIcon={<ImageIcon className="h-4 w-4" />}
          />

          {/* Macros per 100g */}
          <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/50 border border-surface-200 dark:border-surface-700/60 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-500">
              Nutritional Values per 100 grams
            </p>
            <div className="grid grid-cols-3 gap-3">
              <Input
                type="number"
                step="0.1"
                label={t('foods.calories')}
                placeholder="165"
                required
                value={addForm.calories_per_100g || ''}
                onChange={(e) =>
                  setAddForm({
                    ...addForm,
                    calories_per_100g: parseFloat(e.target.value) || 0,
                  })
                }
              />
              <Input
                type="number"
                step="0.1"
                label={t('foods.protein')}
                placeholder="31"
                required
                value={addForm.protein_per_100g || ''}
                onChange={(e) =>
                  setAddForm({
                    ...addForm,
                    protein_per_100g: parseFloat(e.target.value) || 0,
                  })
                }
              />
              <Input
                type="number"
                step="0.1"
                label={t('foods.carbs')}
                placeholder="0"
                required
                value={addForm.carbs_per_100g || ''}
                onChange={(e) =>
                  setAddForm({
                    ...addForm,
                    carbs_per_100g: parseFloat(e.target.value) || 0,
                  })
                }
              />
            </div>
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
              {t('foods.addFood')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Food Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={t('foods.editFood')}
        description={t('foods.editDescription')}
        maxWidth="md"
      >
        <form onSubmit={handleEdit} className="space-y-4">
          <Input
            label={t('foods.name')}
            required
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
          />

          <div className="w-full">
            <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
              {t('foods.description')}
            </label>
            <textarea
              className="w-full rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={2}
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
            />
          </div>

          <Input
            label={t('foods.imageUrl')}
            value={editForm.image_url}
            onChange={(e) => setEditForm({ ...editForm, image_url: e.target.value })}
            leftIcon={<ImageIcon className="h-4 w-4" />}
          />

          <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/50 border border-surface-200 dark:border-surface-700/60 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-surface-500">
              Nutritional Values per 100 grams
            </p>
            <div className="grid grid-cols-3 gap-3">
              <Input
                type="number"
                step="0.1"
                label={t('foods.calories')}
                required
                value={editForm.calories_per_100g || ''}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    calories_per_100g: parseFloat(e.target.value) || 0,
                  })
                }
              />
              <Input
                type="number"
                step="0.1"
                label={t('foods.protein')}
                required
                value={editForm.protein_per_100g || ''}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    protein_per_100g: parseFloat(e.target.value) || 0,
                  })
                }
              />
              <Input
                type="number"
                step="0.1"
                label={t('foods.carbs')}
                required
                value={editForm.carbs_per_100g || ''}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    carbs_per_100g: parseFloat(e.target.value) || 0,
                  })
                }
              />
            </div>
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

      {/* Delete Food Confirmation Dialog */}
      {foodToDelete && (
        <ConfirmDialog
          isOpen={!!foodToDelete}
          onClose={() => setFoodToDelete(null)}
          onConfirm={handleDelete}
          isLoading={isSubmitting}
          variant="danger"
          title={t('foods.confirmDelete')}
          message={`Are you sure you want to delete "${foodToDelete.name}" from the food library?`}
          confirmText={t('common.delete')}
        />
      )}
    </div>
  )
}

