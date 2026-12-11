import { useActionLock } from '../../hooks/useActionLock';
import { receiveDriverCash } from '../../services/financeService';

// يدير تحصيل نقدية السائقين بالكامل — القفل لكل طلب على حدة وتنفيذ التحصيل.
// مستخرَج حرفياً من FinanceView.jsx بلا أي تغيير في المنطق.
export function useDriverCashCollection({ user, myProfile, showNotification }) {
  const actionLock = useActionLock();
  const isRowBusy = (id) => actionLock.isProcessing(id) || actionLock.isLocked(id);

  // alreadyRecorded لم يعد يعني "لا شيء تغيّر" — buildIdempotentRevenue يُحدّث
  // حالة الطلب دائماً الآن حتى لو كان قيده المالي مسجَّلاً مسبقاً (طلب قديم من
  // الزحف التاريخي مثلاً)، فيختفي من قائمة الانتظار في الحالتين. لذا لا داعي
  // لإنهاء الإجراء مبكراً هنا، فقط تختلف رسالة الإشعار. release(order.id)
  // مُضافة احتياطاً (دفاع إضافي) في حال تأخّر تحديث القائمة اللحظي لأي سبب،
  // حتى لا يبقى الزر معطَّلاً بصرياً بعد أن أُنجز الإجراء فعلياً.
  const confirmDriverCash = async (order) => {
    if (actionLock.isLocked(order.id)) return;
    if (order.cashStatus === 'received_by_finance') {
      showNotification('تم استلام النقدية لهذا الطلب مسبقاً.');
      return;
    }
    actionLock.lock(order.id);
    try {
      const result = await receiveDriverCash(order, { user, myProfile });
      showNotification(result.alreadyRecorded
        ? 'كان هذا الإيراد مسجَّلاً مسبقاً في السجلات — تم تحديث حالة الطلب وإزالته من القائمة بلا تكرار القيد المالي.'
        : 'تم استلام النقدية وتسجيلها في الإيرادات بنجاح.');
      actionLock.release(order.id);
    } catch {
      actionLock.release(order.id);
    } finally {
      actionLock.finish();
    }
  };

  return { isRowBusy, confirmDriverCash };
}
