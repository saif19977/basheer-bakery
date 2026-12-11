import { useState } from 'react';
import { deleteTransaction } from '../../services/financeService';
import { withinDateRange } from '../../utils/dateRange';

// يدير حالة تبويب "السجل اليومي" بالكامل — فلتر الفئة والفترة الخاصة به
// (مستقلة عن فترة P&L، انظر الملاحظة في FinanceView.jsx)، القائمة المصفّاة
// الناتجة، وحذف قيد مالي. مستخرَج حرفياً من FinanceView.jsx بلا أي تغيير في
// المنطق. filterCategory مُعاد من هنا أيضاً لأن حساب P&L (plReport.js)
// يحتاجه كمدخل مشترك — نفس الفلتر يُطبَّق على كلا التبويبين، فقط بفترة
// تاريخ مختلفة لكل منهما.
export function useTransactionLog({ transactions, showNotification }) {
  const [filterCategory, setFilterCategory] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const filteredTransactions = transactions
    .filter(t => t && (filterCategory === 'all' || t.category === filterCategory))
    .filter(t => withinDateRange(t.date, startDate, endDate));

  const handleDelete = async (id) => {
    if (!window.confirm('هل أنت متأكد من حذف هذه المعاملة المالية نهائياً؟ (استخدم هذا لتنظيف التكرار القديم)')) return;
    await deleteTransaction(id);
    showNotification('تم حذف المعاملة بنجاح وتحديث الحسابات.');
  };

  return {
    filterCategory, setFilterCategory,
    startDate, setStartDate, endDate, setEndDate,
    filteredTransactions, handleDelete,
  };
}
