import { useState } from 'react';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { addOrRestockFinishedGood, addStockToFinishedGood, deleteFinishedGood, sellFinishedGood } from '../../services/finishedGoodsService';

const EMPTY_PRODUCT_FORM = { code: '', name: '', quantity: 1, price: '', image: '' };
const EMPTY_SELL_FORM = { type: 'direct', customerName: '', phone: '', address: '', paymentType: 'نقد', paidAmount: '' };

// يدير المخزن التام بالكامل — إضافة منتج جديد، تغذية الرصيد، البيع (مباشر أو
// تحويل للتوصيل)، والحذف، جميعها عبر قفل إرسال واحد مشترك (نفس السلوك
// الأصلي: لا يمكن تنفيذ أكثر من إجراء واحد في آنٍ واحد). مستخرَج حرفياً من
// FinishedGoodsView.jsx بلا أي تغيير في المنطق.
export function useFinishedGoodsManagement({ finishedGoods, user, myProfile, showNotification, uploadToStorage, setPrintData }) {
  const [isAddModalOpen, setAddModalOpen] = useState(false);
  const [isSellModalOpen, setSellModalOpen] = useState(false);
  const [addStockModal, setAddStockModal] = useState(null);
  const [deleteFGModal, setDeleteFGModal] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);

  const [isUploadingImg, setIsUploadingImg] = useState(false);
  const [form, setForm] = useState(EMPTY_PRODUCT_FORM);
  const [sellQty, setSellQty] = useState(1);
  const [addQty, setAddQty] = useState(1);
  const [sellForm, setSellForm] = useState(EMPTY_SELL_FORM);

  const submitLock = useSubmitLock();

  const openAddModal = () => setAddModalOpen(true);
  const closeAddModal = () => setAddModalOpen(false);

  const openAddStockModal = (item) => { setAddStockModal(item); setAddQty(1); };
  const closeAddStockModal = () => setAddStockModal(null);

  const openSellModal = (item) => { setSelectedItem(item); setSellQty(1); setSellForm(EMPTY_SELL_FORM); setSellModalOpen(true); };
  const closeSellModal = () => setSellModalOpen(false);

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    setIsUploadingImg(true);
    showNotification('⏳ جاري رفع صورة المنتج للسيرفر...');
    const url = await uploadToStorage(file);
    if (url) {
      setForm(prev => ({ ...prev, image: url }));
      showNotification('✅ تم رفع الصورة بنجاح!');
    }
    setIsUploadingImg(false);
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (submitLock.isLocked() || isUploadingImg) return;
    submitLock.lock();
    try {
      const { merged } = await addOrRestockFinishedGood(form, finishedGoods);
      showNotification(merged ? `تم إضافة ${form.quantity} للرصيد السابق.` : 'تم إضافة المنتج الجديد للمخزن التام.');
      setAddModalOpen(false);
      setForm(EMPTY_PRODUCT_FORM);
    } finally {
      submitLock.unlock();
    }
  };

  const confirmAddStock = async (e) => {
    e.preventDefault();
    if (submitLock.isLocked()) return;
    submitLock.lock();
    try {
      await addStockToFinishedGood(addStockModal, addQty);
      showNotification('تم زيادة رصيد المنتج بنجاح.');
      setAddStockModal(null);
      setAddQty(1);
    } finally {
      submitLock.unlock();
    }
  };

  const confirmDeleteFG = async () => {
    if (submitLock.isLocked()) return;
    submitLock.lock();
    try {
      await deleteFinishedGood(deleteFGModal);
      showNotification('تم حذف المنتج بنجاح.');
      setDeleteFGModal(null);
    } finally {
      submitLock.unlock();
    }
  };

  const handleSell = async (e) => {
    e.preventDefault();
    if (submitLock.isLocked()) return;
    if (sellQty > Number(selectedItem.quantity || 0)) {
      showNotification('❌ الكمية المطلوبة أكبر من المتوفر!');
      return;
    }
    submitLock.lock();
    try {
      const result = await sellFinishedGood({ selectedItem, sellQty, sellForm, user, myProfile });
      if (result.type === 'direct') {
        showNotification('تم إخراج المنتج وتسجيل البيع بنجاح.');
        setPrintData(result.receiptData);
      } else {
        showNotification('تم سحب المنتج وتحويله لقسم التوصيل بنجاح.');
      }
      setSellModalOpen(false);
      setSelectedItem(null);
      setSellQty(1);
      setSellForm(EMPTY_SELL_FORM);
    } finally {
      submitLock.unlock();
    }
  };

  return {
    isAddModalOpen, openAddModal, closeAddModal,
    isSellModalOpen, openSellModal, closeSellModal, selectedItem,
    addStockModal, openAddStockModal, closeAddStockModal, addQty, setAddQty,
    deleteFGModal, setDeleteFGModal,
    isUploadingImg, form, setForm, sellQty, setSellQty, sellForm, setSellForm,
    isProcessing: submitLock.isProcessing,
    handleUpload, handleAddItem, confirmAddStock, confirmDeleteFG, handleSell,
  };
}
