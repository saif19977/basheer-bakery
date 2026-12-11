import { useState } from 'react';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { receivePartialCreditPayment } from '../../services/financeService';
import { formatMoney } from '../../utils/format';

// تاريخ اليوم بتوقيت بغداد (لا UTC) — بين الساعة 21:00 و23:59 بتوقيت UTC يكون
// التاريخ المحلي في بغداد (UTC+3) قد تجاوز منتصف الليل فعلاً، فلو استُخدم
// new Date().toISOString() هنا لظهر "اليوم" على أنه تاريخ الأمس.
const todayDateString = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
const emptyDebtPaymentForm = () => ({ amount: '', method: 'نقد', date: todayDateString() });

// يدير نافذة إدارة الدين بالكامل — فتحها/إغلاقها، نموذج الدفعة، وتنفيذ
// التسديد (جزئي أو كامل المتبقي) عبر مسار موحَّد واحد. مستخرَج حرفياً من
// FinanceView.jsx بلا أي تغيير في منطق القفل أو تحويل التاريخ أو استدعاء
// الخدمة — انظر financeService.js::receivePartialCreditPayment لتفاصيل
// الأمان من التزامن (Firestore transaction) التي لا تتأثر بهذا الاستخراج.
export function useDebtManagement({ creditOrders, user, myProfile, showNotification }) {
  const debtPaymentSubmitLock = useSubmitLock();
  const [debtManagementOrderId, setDebtManagementOrderId] = useState(null);
  const [debtPaymentForm, setDebtPaymentForm] = useState(emptyDebtPaymentForm);
  const [debtPaymentAction, setDebtPaymentAction] = useState(null);

  // مشتقّة من creditOrders اللحظي (لا نسخة محلية ثابتة) حتى تعكس نافذة إدارة
  // الدين أي دفعة جديدة أو تحديث للمتبقي فور حدوثه دون إغلاقها وإعادة فتحها.
  // عند التسديد الكامل يختفي الطلب من creditOrders فتُغلَق النافذة تلقائياً.
  const order = creditOrders.find(o => o.id === debtManagementOrderId) || null;

  // فتح/إغلاق نافذة إدارة الدين — وجود معرّف الطلب هو ما يحدد فتحها (نفس نمط
  // CustomerNotesModal)، والطلب نفسه مشتقّ لحظياً من creditOrders أعلاه.
  const openModal = (o) => {
    setDebtPaymentForm(emptyDebtPaymentForm());
    setDebtManagementOrderId(o.id);
  };

  const closeModal = () => setDebtManagementOrderId(null);

  // مسار تسديد موحَّد (جزئي أو كامل المتبقي) يُستدعى بمبلغين مختلفين فقط —
  // الخدمة نفسها (receivePartialCreditPayment) تتكفّل بتمييز التسوية الكاملة
  // عبر transaction آمنة من التزامن.
  const submitDebtPayment = async (amount, actionLabel) => {
    if (debtPaymentSubmitLock.isLocked() || !order) return;
    debtPaymentSubmitLock.lock();
    setDebtPaymentAction(actionLabel);
    try {
      const paymentDateIso = debtPaymentForm.date
        ? new Date(`${debtPaymentForm.date}T00:00:00`).toISOString()
        : new Date().toISOString();
      const result = await receivePartialCreditPayment(order, {
        amount, method: debtPaymentForm.method, date: paymentDateIso, user, myProfile,
      });
      showNotification(result.isFullSettlement
        ? 'تم تسديد كامل الدين المتبقي بنجاح وتسجيله في الإيرادات.'
        : `تم تسجيل دفعة بقيمة ${formatMoney(result.paymentAmount)} IQD. المتبقي الآن: ${formatMoney(result.remainingAfter)} IQD.`);
      if (result.isFullSettlement) {
        closeModal();
      } else {
        setDebtPaymentForm(emptyDebtPaymentForm());
      }
    } catch (err) {
      console.error('فشل تسجيل الدفعة:', err);
      showNotification(`❌ تعذّر تسجيل الدفعة.${err?.message ? ` (${err.message})` : ''}`);
    } finally {
      debtPaymentSubmitLock.unlock();
      setDebtPaymentAction(null);
    }
  };

  const handlePartialPaymentSubmit = (e) => {
    e.preventDefault();
    submitDebtPayment(debtPaymentForm.amount, 'partial');
  };

  const handleFullPaymentSubmit = () => {
    if (!order) return;
    submitDebtPayment(order.remainingDebt, 'full');
  };

  return {
    order, form: debtPaymentForm, setForm: setDebtPaymentForm,
    isProcessing: debtPaymentSubmitLock.isProcessing, processingAction: debtPaymentAction,
    openModal, closeModal, handlePartialPaymentSubmit, handleFullPaymentSubmit,
  };
}
