import { useState } from 'react';
import { useActionLock } from '../../hooks/useActionLock';
import { completeProductionOrder, startBakingOrder } from '../../services/ordersService';

// يدير تدفق الإنتاج بالكامل — تفاصيل الطلب المحدَّد، بدء التحضير، ونافذة
// تأكيد الإنجاز (مع رفع الصورة النهائية). مستخرَج حرفياً من
// ProductionView.jsx بلا أي تغيير في المنطق.
export function useProductionOrders({ recipes, inventory, showNotification, uploadToStorage }) {
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderType, setOrderType] = useState('');
  const [completionModal, setCompletionModal] = useState({ isOpen: false, order: null, finalImage: '' });
  const [isUploadingImg, setIsUploadingImg] = useState(false);

  const actionLock = useActionLock({ withGlobalLock: true });
  const uiProcessing = !!actionLock.processingId;

  const selectOrder = (order, type) => { setSelectedOrder(order); setOrderType(type); };
  const closeOrderDetails = () => setSelectedOrder(null);

  const handleStartBaking = async (order) => {
    if (actionLock.isLocked(order.id)) return;
    actionLock.lock(order.id);
    try {
      const result = await startBakingOrder(order, { recipes, inventory });
      setSelectedOrder(null);

      if (result.skipped) {
        // الطلب تجاوز "جاري التحضير" فعلاً على الخادم (جهاز آخر نقله لمرحلة
        // لاحقة) أو أُلغي — لم يُنفَّذ أي شيء، والبطاقة المحلية كانت قديمة.
        showNotification('⚠️ تعذّر البدء — الطلب انتقل بالفعل لمرحلة لاحقة (أو أُلغي) من جهاز آخر.');
        return;
      }
      if (result.alreadyDeducted) {
        showNotification('تم نقل الطلب إلى مرحلة جاري التحضير.');
        return;
      }
      if (result.missingRecipes.length > 0) {
        showNotification(`⚠️ بدأ التحضير، لكن لم تخصم مواد لصنف (${result.missingRecipes.join('، ')}) لعدم وجود معادلة.`);
      } else if (result.deductedItemsCount > 0) {
        showNotification('✅ تم البدء بالتحضير وخصم المواد من المستودع بنجاح!');
      } else {
        showNotification('✅ تم نقل الطلب إلى مرحلة جاري التحضير.');
      }
    } catch (e) {
      console.error(e);
      showNotification('❌ حدث خطأ أثناء بدء التحضير، يرجى المحاولة مرة أخرى.');
    } finally {
      // finishAndRelease وليس finish فقط: الطلب سينتقل لاحقاً لمرحلة أخرى
      // (تأكيد الإنجاز) على نفس المعرّف، فلا يجوز أن يبقى مقفلاً بعد نجاح
      // هذه المرحلة وإلا تُحظر المرحلة التالية بصمت.
      actionLock.finishAndRelease(order.id);
    }
  };

  const triggerCompletion = (order) => {
    setSelectedOrder(null);
    setCompletionModal({ isOpen: true, order, finalImage: '' });
  };

  const closeCompletionModal = () => setCompletionModal({ isOpen: false, order: null, finalImage: '' });

  const handleCompleteUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    setIsUploadingImg(true);
    showNotification('⏳ جاري رفع صورة المنتج للسيرفر...');
    const url = await uploadToStorage(file);
    if (url) {
      setCompletionModal(prev => ({ ...prev, finalImage: url }));
      showNotification('✅ تم رفع الصورة بنجاح!');
    }
    setIsUploadingImg(false);
  };

  const confirmCompletion = async () => {
    const orderId = completionModal.order?.id;
    if (actionLock.isLocked(orderId) || isUploadingImg) return;
    actionLock.lock(orderId);
    try {
      const result = await completeProductionOrder(orderId, completionModal.finalImage);
      setCompletionModal({ isOpen: false, order: null, finalImage: '' });
      showNotification(result.skipped
        ? '⚠️ تعذّر التأكيد — الطلب انتقل بالفعل لمرحلة لاحقة (أو أُلغي) من جهاز آخر.'
        : '✅ تم إنجاز الطلب وهو جاهز الآن للتوصيل!');
    } catch (e) {
      console.error(e);
      showNotification('❌ حدث خطأ أثناء تأكيد الإنجاز، يرجى المحاولة مرة أخرى.');
    } finally {
      actionLock.finishAndRelease(orderId);
    }
  };

  return {
    selectedOrder, orderType, completionModal, isUploadingImg, uiProcessing,
    selectOrder, closeOrderDetails, handleStartBaking, triggerCompletion,
    closeCompletionModal, handleCompleteUpload, confirmCompletion,
  };
}
