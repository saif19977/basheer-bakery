// أنماط وتسميات حالة الطلب المستخدمة في StatusBadge وأي مكان يعرض الحالة.
export const ORDER_STATUS_STYLES = {
  pending: 'bg-yellow-100 text-yellow-800',
  baking: 'bg-orange-100 text-orange-800',
  ready: 'bg-blue-100 text-blue-800',
  out_for_delivery: 'bg-purple-100 text-purple-800',
  completed: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
};

export const ORDER_STATUS_LABELS = {
  pending: 'بانتظار التحضير',
  baking: 'جاري التحضير',
  ready: 'تم التجهيز',
  out_for_delivery: 'في الطريق',
  completed: 'مكتمل',
  cancelled: 'ملغي',
};

// الحالات التي تُعتبر "طلب نشط" (لم يكتمل ولم يُلغَ بعد). مصدر وحيد — أي شاشة
// أو خطّاف يحتاج هذه القائمة يستوردها من هنا بدل إعادة كتابتها محلياً، حتى لا
// تُنسى إحدى النسخ عند إضافة حالة جديدة مستقبلاً.
export const ACTIVE_ORDER_STATUSES = ['pending', 'baking', 'ready', 'out_for_delivery'];

// ترتيب تقدّم الطلب الطبيعي (كل حالة أعلى رتبةً من التي قبلها) — يُستخدم في
// ordersService.js لمنع أي تحديث يُرجع الطلب لحالة أقدم ممّا هو عليه فعلياً
// على الخادم (نقرة مزدوجة، إعادة محاولة شبكة بطيئة، أو تحديث من جهاز آخر وصل
// متأخراً). "ملغي" حالة طرفية منفصلة تماماً عن هذا التسلسل — تُمنع العودة
// منها بحارس صريح، لا بمقارنة الرتبة.
export const ORDER_STATUS_SEQUENCE = ['pending', 'baking', 'ready', 'out_for_delivery', 'completed'];
