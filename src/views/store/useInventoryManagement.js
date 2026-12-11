import { useState } from 'react';
import { adjustInventoryQuantity, deleteInventoryItem, updateInventoryItem } from '../../services/inventoryService';

const EMPTY_INVENTORY_FORM = { itemName: '', type: 'مكونات', quantity: '', unit: 'كجم', price: '', supplier: '', invoiceNum: '' };

// يدير تعديل/حذف مادة مخزون موجودة والتعديل السريع للجرد. مستخرَج حرفياً من
// StoreView.jsx بلا أي تغيير في المنطق. submitLock يُمرَّر من الخارج (مشترك
// عمداً مع useRecipeManagement — نفس السلوك الأصلي حيث لا يمكن تنفيذ تعديل
// مخزون وحفظ معادلة في آنٍ واحد).
export function useInventoryManagement({ showNotification, submitLock }) {
  const [isModalOpen, setModalOpen] = useState(false);
  const [editingInvId, setEditingInvId] = useState(null);
  const [deleteInvModal, setDeleteInvModal] = useState(null);
  const [form, setForm] = useState(EMPTY_INVENTORY_FORM);

  const openEditModal = (item) => {
    setEditingInvId(item.id);
    setForm({
      itemName: item.itemName, type: item.type || 'مكونات', quantity: item.quantity,
      unit: item.unit || 'كجم', price: item.price || 0, supplier: '', invoiceNum: '',
    });
    setModalOpen(true);
  };

  const closeModal = () => { setModalOpen(false); setEditingInvId(null); };

  // هذا النموذج أصبح مخصَّصاً فقط لتعديل بيانات مادة موجودة مباشرة (تعديل
  // مباشر بلا دمج أو سجل حركة) — إدخال مشتريات جديدة صار حصراً عبر فاتورة
  // الشراء متعددة الأصناف (usePurchaseInvoiceForm).
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLock.isLocked()) return;
    submitLock.lock();
    try {
      await updateInventoryItem(editingInvId, form);
      showNotification('تم تعديل بيانات المادة بنجاح.');
      setEditingInvId(null);
      setModalOpen(false);
      setForm(EMPTY_INVENTORY_FORM);
    } finally {
      submitLock.unlock();
    }
  };

  const confirmDelete = async () => {
    if (submitLock.isLocked()) return;
    submitLock.lock();
    try {
      if (deleteInvModal) {
        await deleteInventoryItem(deleteInvModal);
        showNotification('تم حذف المادة بنجاح.');
        setDeleteInvModal(null);
      }
    } finally {
      submitLock.unlock();
    }
  };

  // تعديل جرد سريع (+ / -) بلا قفل إرسال — إجراء فوري خفيف الأثر كما في الأصل.
  const adjustQty = (id, currentQty, change, itemName) => {
    adjustInventoryQuantity(id, currentQty, change, itemName);
  };

  return {
    isModalOpen, editingInvId, deleteInvModal, setDeleteInvModal, form, setForm,
    openEditModal, closeModal, handleSubmit, confirmDelete, adjustQty,
  };
}
