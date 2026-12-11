import { useState } from 'react';
import { deleteRecipe, saveRecipe as saveRecipeService } from '../../services/recipesService';

const EMPTY_RECIPE_FORM = { id: '', cakeCategory: '', customCategory: '', cakeSize: '', customSize: '', materials: [] };

// يدير إنشاء/تعديل/حذف معادلات التصنيع (BOM). مستخرَج حرفياً من
// StoreView.jsx بلا أي تغيير في المنطق. submitLock يُمرَّر من الخارج (مشترك
// عمداً مع useInventoryManagement — نفس السلوك الأصلي).
export function useRecipeManagement({ inventory, recipes, showNotification, submitLock }) {
  const [isModalOpen, setModalOpen] = useState(false);
  const [deleteModal, setDeleteModal] = useState(null);
  const [form, setForm] = useState(EMPTY_RECIPE_FORM);
  const [selectedMat, setSelectedMat] = useState('');
  const [selectedMatQty, setSelectedMatQty] = useState('');

  const addMaterial = () => {
    if (!selectedMat || !selectedMatQty) return;
    const invItem = inventory.find(i => i.id === selectedMat);
    setForm(prev => ({ ...prev, materials: [...prev.materials, { inventoryId: selectedMat, itemName: invItem.itemName, unit: invItem.unit, qty: Number(selectedMatQty) }] }));
    setSelectedMat('');
    setSelectedMatQty('');
  };

  const openNewModal = () => {
    setForm(EMPTY_RECIPE_FORM);
    setModalOpen(true);
  };

  const openEditModal = (r) => {
    setForm({ id: r.id, cakeCategory: r.cakeCategory, customCategory: '', cakeSize: r.cakeSize, customSize: '', materials: r.materials || [] });
    setModalOpen(true);
  };

  const closeModal = () => setModalOpen(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLock.isLocked()) return;
    submitLock.lock();
    try {
      let finalMaterials = [...form.materials];
      if (selectedMat && selectedMatQty) {
        const invItem = inventory.find(i => i.id === selectedMat);
        if (invItem) finalMaterials.push({ inventoryId: selectedMat, itemName: invItem.itemName, unit: invItem.unit, qty: Number(selectedMatQty) });
      }

      if (finalMaterials.length === 0) {
        showNotification('❌ لا يمكن حفظ معادلة فارغة! الرجاء إضافة مواد من خلال زر ( + ).');
        submitLock.unlock();
        return;
      }

      const finalCategory = form.cakeCategory === 'NEW_CATEGORY' ? form.customCategory : form.cakeCategory;
      const finalSize = form.cakeSize === 'NEW_SIZE' ? form.customSize : form.cakeSize;
      if (!finalCategory || !finalSize) {
        showNotification('❌ يرجى تحديد اسم الفئة والحجم بشكل صحيح.');
        submitLock.unlock();
        return;
      }

      await saveRecipeService({ recipeId: form.id, cakeCategory: finalCategory, cakeSize: finalSize, materials: finalMaterials, recipes });
      showNotification('تم حفظ المعادلة بنجاح. سيظهر الصنف تلقائياً في قائمة البيع.');
      setModalOpen(false);
      setSelectedMat('');
      setSelectedMatQty('');
    } finally {
      submitLock.unlock();
    }
  };

  const confirmDelete = async () => {
    if (submitLock.isLocked()) return;
    submitLock.lock();
    try {
      if (deleteModal) {
        await deleteRecipe(deleteModal);
        showNotification('تم حذف المعادلة بنجاح.');
        setDeleteModal(null);
      }
    } finally {
      submitLock.unlock();
    }
  };

  return {
    isModalOpen, deleteModal, setDeleteModal, form, setForm,
    selectedMat, setSelectedMat, selectedMatQty, setSelectedMatQty,
    addMaterial, openNewModal, openEditModal, closeModal,
    handleSubmit, confirmDelete,
  };
}
