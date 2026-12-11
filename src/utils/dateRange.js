// أدوات فلترة التاريخ المشتركة بين تبويبات المالية (P&L والسجل اليومي).

// يحوّل أي قيمة تاريخ إلى يومها التقويمي بتوقيت بغداد (YYYY-MM-DD)، ليُقارن
// بنفس المنطق في كل من طرفي الفلتر بدل تفسير كل طرف بمنطق UTC/محلي مختلف.
export const toBaghdadDateStr = (dateValue) => {
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
};

// يقارن اليوم التقويمي بتوقيت بغداد حصراً لكل من القيمة والحدَّين — تفسير كل
// طرف بمنطق زمني مختلف (UTC لحد البداية، محلي لحد النهاية مثلاً) كان يستثني
// سجلّ "اليوم" المدخل محلياً من فلتر "اليوم" نفسه لأي مستخدم شرقي UTC (بغداد
// UTC+3)، لأن طابعه الزمني الفعلي (محوَّل من منتصف ليل محلي) يقع قبل منتصف
// ليل UTC لنفس التاريخ.
export const withinDateRange = (dateValue, startDate, endDate) => {
  const dayStr = toBaghdadDateStr(dateValue);
  if (!dayStr) return true; // تاريخ غير صالح: لا يُستبعد السجل بسببه
  if (startDate && dayStr < startDate) return false;
  if (endDate && dayStr > endDate) return false;
  return true;
};
