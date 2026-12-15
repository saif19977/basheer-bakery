import { useState } from 'react';
import { useActionLock } from '../../hooks/useActionLock';
import { dispatchOrderForDelivery, markOrderDelivered } from '../../services/ordersService';

// يدير تفاصيل الطلب المحدَّد وإجراءات التوصيل (الإرسال مع السائق، تأكيد
// التسليم). مستخرَج حرفياً من DeliveryView.jsx بلا أي تغيير في المنطق.
export function useDeliveryActions({ user, myProfile, showNotification }) {
  const [selectedOrder, setSelectedOrder] = useState(null);
  const actionLock = useActionLock();
  const uiProcessing = !!actionLock.processingId;

  const selectOrder = (order) => setSelectedOrder(order);
  const closeOrderDetails = () => setSelectedOrder(null);

  const handleDispatch = async (order) => {
    if (actionLock.isLocked(order.id)) return;
    actionLock.lock(order.id);
    try {
      const result = await dispatchOrderForDelivery(order.id);
      setSelectedOrder(null);
      if (result.skipped) {
        showNotification('⚠️ تعذّر الإرسال — الطلب انتقل بالفعل لمرحلة لاحقة (أو أُلغي) من جهاز آخر.');
      }
    } catch (e) {
      console.error(e);
      showNotification('❌ حدث خطأ أثناء إرسال الطلب مع السائق، يرجى المحاولة مرة أخرى.');
    } finally {
      // finishAndRelease وليس finish فقط: نفس الطلب سينتقل لاحقاً لمرحلة
      // "تم التسليم"، فلا يجوز أن يبقى مقفلاً بعد نجاح هذه المرحلة.
      actionLock.finishAndRelease(order.id);
    }
  };

  const handleDelivered = async (order) => {
    if (actionLock.isLocked(order.id)) return;
    actionLock.lock(order.id);
    try {
      const hasCashToCollect = Number(order.paidAmount ?? order.price ?? 0) > 0;
      // الإشعار يُعرض بعد تأكيد الكتابة الآن (لا قبلها كما كان سابقاً) —
      // markOrderDelivered يرفض الكتابة إن كان الطلب "مكتمل"/"ملغي" فعلاً على
      // الخادم (نقرة مزدوجة أو جهاز آخر أكَّد نفس التسليم للتو)، فإشعار النجاح
      // قبل معرفة ذلك كان سيُضلّل الموظف برسالة نجاح لعملية رُفضت فعلياً.
      const result = await markOrderDelivered(order, { user, myProfile }, hasCashToCollect);
      setSelectedOrder(null);
      if (result.skipped) {
        showNotification('⚠️ تعذّر التأكيد — الطلب مُسجَّل بالفعل كمكتمل (أو ملغي) من جهاز آخر.');
      } else {
        showNotification(hasCashToCollect
          ? 'تم تسليم الطلب. يرجى تسليم النقدية لقسم الحسابات.'
          : 'تم تسليم الطلب بالآجل. الدين مسجل الآن في الحسابات.');
      }
    } catch (e) {
      console.error(e);
      showNotification('❌ حدث خطأ أثناء تأكيد التسليم، يرجى المحاولة مرة أخرى.');
    } finally {
      actionLock.finishAndRelease(order.id);
    }
  };

  return { selectedOrder, selectOrder, closeOrderDetails, uiProcessing, handleDispatch, handleDelivered };
}
