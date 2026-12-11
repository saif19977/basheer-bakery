import { withinDateRange } from '../../utils/dateRange';

// يحسب كل أرقام تقرير الأرباح والخسائر (P&L) لفترة محددة — مستخرجة حرفياً من
// FinanceView.jsx بلا أي تغيير في المنطق، لتكون دالة نقية قابلة للاختبار
// بمعزل عن الواجهة (لا حالة، لا Firestore، فقط حساب).
//
// ملاحظة: لا يزال هذا التقرير يعتمد على مصفوفة الطلبات الأخيرة المحدودة
// (100) لحساب تكلفة البضاعة المباعة ضمن الفترة المختارة — هذا يكفي للفترات
// الحديثة، لكن فترة قديمة جداً قد تُغفل طلبات خارج هذا الحد. معالجة هذا
// بشكل كامل تتطلب تقارير تجميعية يومية منفصلة (خارج نطاق هذا الاستخراج).
export function calculatePLReport({ transactions, orders, filterCategory, startDate, endDate }) {
  const categoryFilteredTransactions = transactions.filter(t => t && (filterCategory === 'all' || t.category === filterCategory));
  const plFilteredTransactions = categoryFilteredTransactions.filter(t => withinDateRange(t.date, startDate, endDate));

  const calcTotal = (list, condition) => list.filter(condition).reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const income = calcTotal(plFilteredTransactions, t => t.type === 'income');
  const expense = calcTotal(plFilteredTransactions, t => t.type === 'expense');

  const plOrders = orders.filter(o => o && o.status === 'completed' && withinDateRange(o.completedAt, startDate, endDate));
  const cogs = plOrders.reduce((sum, o) => sum + Number(o?.cogs || 0), 0);
  const netRevenue = income - expense;
  const netProfit = netRevenue - cogs;

  return { plFilteredTransactions, income, expense, cogs, netRevenue, netProfit };
}
