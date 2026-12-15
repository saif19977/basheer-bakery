import { addDoc, getDoc, getDocs, query, runTransaction, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase/config';
import { dataCollection, dataDoc } from '../firebase/paths';
import { getOrderItems } from '../utils/orderItems';
import { formatOrderNum } from '../utils/format';
import { computePaymentSplit } from '../utils/payment';
import { MANUAL_ENTRY_CATEGORY } from '../constants/cakeCategories';
import { ORDER_STATUS_SEQUENCE } from '../constants/orderStatus';
import { getNextOrderNumber } from './counterService';
import { decrementCustomerOrderCount, upsertCustomerDirectory, addCustomerRevenue } from './customersService';

// --- آلة الحالة (forward-only) ---
// رتبة كل حالة في تسلسل التقدّم الطبيعي، أو -1 لحالة خارج التسلسل (مثل
// "ملغي"، أو قيمة غير متوقعة).
const statusRank = (status) => ORDER_STATUS_SEQUENCE.indexOf(status);

// هل الانتقال من currentStatus إلى targetStatus تقدّم فعلي للأمام؟ يُستخدم
// داخل runTransaction قبل أي كتابة تُغيّر حالة الطلب، بالاعتماد على قراءة
// الحالة الفعلية من الخادم مباشرة (لا من نسخة order المحلية المحتمل تقادمها)
// — هذا هو ما يمنع نقرة مزدوجة أو تحديثاً متأخراً من جهاز آخر من إرجاع طلب
// "جاهز"/"في الطريق"/"مكتمل" إلى "جاري التحضير" أو إعادة تنفيذ خصم مواد
// مكتمل بالفعل.
function isForwardTransition(currentStatus, targetStatus) {
  if (currentStatus === 'cancelled') return false; // لا رجوع عن الإلغاء عبر مسار التقدّم العادي أبداً
  return statusRank(currentStatus) < statusRank(targetStatus);
}

// --- إدارة الطلبات: إنشاء / تعديل / إلغاء ---

// يعيد مواد BOM (المخصومة عند بدء التصنيع) إلى المستودع، بالرجوع لسجلات
// inventory_logs المرتبطة بهذا الطلب تحديداً (relatedOrderId)، بدل الاعتماد
// على أي حساب تقريبي. يُستدعى فقط إن كانت مواد الطلب قد خُصمت فعلاً.
async function reverseManufacturingDeductions(order) {
  const logsQuery = query(
    dataCollection('inventory_logs'),
    where('relatedOrderId', '==', order.id),
    where('type', '==', 'OUT_PRODUCTION'),
  );
  const logsSnap = await getDocs(logsQuery);
  if (logsSnap.empty) return;

  const now = new Date().toISOString();
  for (const logDoc of logsSnap.docs) {
    const log = logDoc.data();
    const invSnap = await getDoc(dataDoc('inventory', log.inventoryId));
    if (!invSnap.exists()) continue;

    await updateDoc(dataDoc('inventory', log.inventoryId), {
      quantity: Number(invSnap.data().quantity || 0) + Number(log.qty || 0),
      lastUpdated: now,
    });
    await addDoc(dataCollection('inventory_logs'), {
      date: now, type: 'IN_CANCEL_REVERSAL', inventoryId: log.inventoryId, itemName: log.itemName,
      qty: Number(log.qty || 0), price: log.price || 0, supplier: '-', relatedOrderId: order.id,
      notes: `استرجاع مواد بسبب إلغاء طلب #${formatOrderNum(order)}`,
    });
  }
}

// يعيد كميات الأصناف "المسحوبة من المخزن التام" إلى رصيدها، ويعيد مواد
// BOM المخصومة فعلياً لأصناف "تصنيع معمل" إن وُجدت، قبل إلغاء الطلب. هذا
// يمنع خسارة مواد خام حقيقية وتكلفة إنتاج (COGS) محسوبة على طلب لن يُنفَّذ.
//
// حارس forward-only أولاً عبر transaction: طلب "مكتمل" أو "ملغي" فعلاً على
// الخادم لا يُلغى مرة أخرى (يمنع استرجاع مزدوج للمخزون عند نقرة مزدوجة أو
// جهازين يُلغيان نفس الطلب في آنٍ واحد).
export async function cancelOrder(order, finishedGoods) {
  const orderRef = dataDoc('orders', order.id);

  const guard = await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(orderRef);
    if (!snap.exists()) throw new Error('تعذّر العثور على الطلب.');
    const currentStatus = snap.data().status;
    if (currentStatus === 'cancelled' || currentStatus === 'completed') {
      return { skipped: true, currentStatus };
    }
    transaction.update(orderRef, { status: 'cancelled', updatedAt: serverTimestamp(), cogs: 0, materialsDeducted: false });
    return { skipped: false, currentStatus };
  });

  if (guard.skipped) return guard;

  const items = getOrderItems(order);
  for (const item of items) {
    if (item.orderSource !== 'ready_made' || !item.selectedFG) continue;
    const fgItem = finishedGoods.find(g => g.id === item.selectedFG);
    if (!fgItem) continue;
    await updateDoc(dataDoc('finished_goods', fgItem.id), {
      quantity: Number(fgItem.quantity || 0) + Number(item.quantity || 0),
    });
  }

  if (order.materialsDeducted) {
    await reverseManufacturingDeductions(order);
  }

  if (order.phone) await decrementCustomerOrderCount(order.phone);

  return guard;
}

// يخصم من رصيد المخزن التام كل صنف "جاهز" ضمن طلب جديد، ويتوقف فوراً عند أول
// صنف تنقص كميته (الأصناف السابقة في نفس الطلب تبقى مخصومة، كما في السلوك الأصلي).
export async function deductReadyMadeStock(items, finishedGoods) {
  for (const item of items) {
    if (item.orderSource !== 'ready_made') continue;
    const fgItem = finishedGoods.find(g => g.id === item.selectedFG);
    if (!fgItem || Number(fgItem.quantity || 0) < Number(item.quantity || 1)) {
      return { ok: false, itemName: item.cakeCategory };
    }
    await updateDoc(dataDoc('finished_goods', fgItem.id), { quantity: Number(fgItem.quantity) - Number(item.quantity) });
  }
  return { ok: true };
}

// ينشئ طلباً جديداً أو يحدّث طلباً موجوداً. الحالة الابتدائية للطلب الجديد تكون
// "جاهز" مباشرة إن كانت كل أصنافه من المخزن التام، وإلا "بانتظار التحضير".
// رقم الطلب يُولَّد عبر عداد ذري في Firestore (وليس من أكبر رقم في مصفوفة
// الطلبات المحدودة محلياً)، ومبلغ الدفع يُقسَّم دائماً إلى مدفوع/متبقٍ.
// تعديل طلب موجود لا يمسّ status إطلاقاً (ليس جزءاً من orderPayload) — لذا لا
// حاجة لحارس forward-only هنا؛ فقط updatedAt دائماً من ساعة الخادم.
export async function saveOrder({ editingId, orderPayload, user, myProfile }) {
  const { paidAmount, remainingDebt } = computePaymentSplit({
    paymentType: orderPayload.paymentType, totalPrice: orderPayload.price, paidAmount: orderPayload.paidAmount,
  });
  const cashStatus = paidAmount > 0 ? 'pending_delivery' : 'credit_unpaid';

  if (editingId) {
    await updateDoc(dataDoc('orders', editingId), {
      ...orderPayload, paidAmount, remainingDebt, cashStatus, updatedAt: serverTimestamp(),
    });
    return;
  }

  const allReadyMade = orderPayload.items.every(i => i.orderSource === 'ready_made');
  const orderNumber = await getNextOrderNumber();
  await addDoc(dataCollection('orders'), {
    ...orderPayload,
    paidAmount, remainingDebt,
    status: allReadyMade ? 'ready' : 'pending',
    cashStatus,
    createdAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
    orderNumber,
    createdByUid: user.uid,
    createdByName: myProfile?.name || 'غير معروف',
  });

  await upsertCustomerDirectory({
    customerName: orderPayload.customerName, phone: orderPayload.phone, address: orderPayload.address,
    contactMethod: orderPayload.contactMethod, paymentType: orderPayload.paymentType,
  });
}

// --- خط الإنتاج ---

// يخصم مواد الوصفة (BOM) من المستودع لكل صنف "تصنيع معمل" في الطلب، ويسجّل
// تكلفة الإنتاج (COGS)، قبل نقل الطلب لمرحلة "جاري التحضير".
//
// خطة الخصم (أي المواد وأي كمية) تُحسَب من recipes/inventory الممرَّرين من
// الواجهة (المعادلات لا تتغيّر بتزامن مع إجراءات الإنتاج)، لكن القراءة
// الحاسمة — حالة الطلب الفعلية، وحقل materialsDeducted، والرصيد الفعلي لكل
// مادة — تتم من الخادم مباشرة داخل transaction واحدة بدل الاعتماد على نسخة
// order/inventory المحلية المحتمل تقادمها. هذا يمنع خصماً مزدوجاً للمواد أو
// إرجاع طلب تجاوز "جاري التحضير" فعلاً (جاهز/في الطريق/مكتمل) إلى الخلف عند
// نقرة مزدوجة أو تحديث متأخر من جهاز آخر.
export async function startBakingOrder(order, { recipes, inventory }) {
  const orderRef = dataDoc('orders', order.id);

  const missingRecipes = [];
  const deductionPlan = {};

  for (const item of getOrderItems(order)) {
    if (item.orderSource !== 'manufacturing') continue;

    if (item.cakeCategory === MANUAL_ENTRY_CATEGORY) {
      missingRecipes.push(item.customCakeType || 'كيك يدوي');
      continue;
    }

    const recipe = recipes.find(r => r.cakeCategory === item.cakeCategory && r.cakeSize === item.cakeSize);
    if (!recipe || !recipe.materials || recipe.materials.length === 0) {
      missingRecipes.push(`${item.cakeCategory} - ${item.cakeSize}`);
      continue;
    }

    for (const mat of recipe.materials) {
      const invItem = inventory.find(inv => inv.id === mat.inventoryId);
      if (!invItem) continue;
      const qtyToDeduct = Number(mat.qty) * Number(item.quantity);
      if (!deductionPlan[invItem.id]) {
        deductionPlan[invItem.id] = { itemName: invItem.itemName, price: invItem.price, qtyToDeduct: 0 };
      }
      deductionPlan[invItem.id].qtyToDeduct += qtyToDeduct;
    }
  }

  const invIds = Object.keys(deductionPlan);
  const now = new Date().toISOString();

  const result = await runTransaction(db, async (transaction) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists()) throw new Error('تعذّر العثور على الطلب.');
    const currentOrder = orderSnap.data();

    // الطلب تجاوز "جاري التحضير" فعلاً على الخادم (جاهز/في الطريق/مكتمل) أو
    // أُلغي — أي كتابة هنا ستكون تراجعاً للخلف أو تكراراً، تُرفض بالكامل بلا
    // أي أثر جانبي (لا خصم مواد، لا تغيير حالة).
    if (!isForwardTransition(currentOrder.status, 'baking')) {
      return { skipped: true, alreadyDeducted: !!currentOrder.materialsDeducted, currentStatus: currentOrder.status };
    }

    // isForwardTransition(_, 'baking') لا يتحقق إلا لحالة "pending" (الحالة
    // الوحيدة الأقدم رتبةً من "baking" في التسلسل) أو حالة غير معروفة. يبقى
    // احتمال واحد يستحق التمييز: هل خُصمت المواد فعلاً من محاولة سابقة لم
    // تُكمل تحديث الحالة (نادر، لكن ممكن عند انقطاع شبكة بين الخطوتين قبل
    // تعميم هذا الإصلاح)؟
    if (currentOrder.materialsDeducted) {
      transaction.update(orderRef, { status: 'baking', updatedAt: serverTimestamp() });
      return { skipped: false, alreadyDeducted: true, currentStatus: currentOrder.status };
    }

    // كل قراءات transaction يجب أن تسبق أي كتابة — نقرأ أرصدة كل مادة من
    // الخادم أولاً، ثم نكتب الخصومات وحالة الطلب معاً.
    const invSnaps = {};
    for (const invId of invIds) {
      invSnaps[invId] = await transaction.get(dataDoc('inventory', invId));
    }

    let totalCogs = 0;
    for (const invId of invIds) {
      const invSnap = invSnaps[invId];
      const plan = deductionPlan[invId];
      totalCogs += Number(plan.price || 0) * plan.qtyToDeduct;
      if (!invSnap.exists()) continue;
      const currentQty = Number(invSnap.data().quantity || 0);
      transaction.update(dataDoc('inventory', invId), { quantity: currentQty - plan.qtyToDeduct });
    }

    transaction.update(orderRef, {
      status: 'baking', updatedAt: serverTimestamp(), cogs: totalCogs, materialsDeducted: true,
    });

    return { skipped: false, alreadyDeducted: false, currentStatus: currentOrder.status };
  });

  if (!result.skipped && !result.alreadyDeducted) {
    for (const invId of invIds) {
      const plan = deductionPlan[invId];
      await addDoc(dataCollection('inventory_logs'), {
        date: now, type: 'OUT_PRODUCTION', inventoryId: invId, itemName: plan.itemName,
        qty: plan.qtyToDeduct, price: plan.price, supplier: '-', relatedOrderId: order.id,
        notes: `استهلاك تصنيع طلب #${formatOrderNum(order)}`,
      });
    }
  }

  return {
    skipped: result.skipped,
    alreadyDeducted: result.alreadyDeducted,
    missingRecipes: result.skipped ? [] : missingRecipes,
    deductedItemsCount: (result.skipped || result.alreadyDeducted) ? 0 : invIds.length,
  };
}

// ينهي تصنيع الطلب وينقله لمرحلة "جاهز للتوصيل"، مع صورة المنتج النهائي إن
// وُجدت. حارس forward-only: لا يُنفَّذ إن كان الطلب قد تجاوز "جاهز" فعلاً على
// الخادم (في الطريق/مكتمل) أو أُلغي.
export async function completeProductionOrder(orderId, finalImage) {
  const orderRef = dataDoc('orders', orderId);
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(orderRef);
    if (!snap.exists()) throw new Error('تعذّر العثور على الطلب.');
    const currentStatus = snap.data().status;
    if (!isForwardTransition(currentStatus, 'ready')) {
      return { skipped: true, currentStatus };
    }

    const updateData = { status: 'ready', updatedAt: serverTimestamp() };
    if (finalImage) updateData.finalImage = finalImage;
    transaction.update(orderRef, updateData);
    return { skipped: false, currentStatus };
  });
}

// --- التوصيل ---

// حارس forward-only: لا يُنفَّذ إن كان الطلب قد تجاوز "في الطريق" فعلاً على
// الخادم (مكتمل) أو أُلغي، أو لم يصل بعد لمرحلة "جاهز".
export async function dispatchOrderForDelivery(orderId) {
  const orderRef = dataDoc('orders', orderId);
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(orderRef);
    if (!snap.exists()) throw new Error('تعذّر العثور على الطلب.');
    const currentStatus = snap.data().status;
    if (!isForwardTransition(currentStatus, 'out_for_delivery')) {
      return { skipped: true, currentStatus };
    }

    transaction.update(orderRef, {
      status: 'out_for_delivery', dispatchedAt: new Date().toISOString(), updatedAt: serverTimestamp(),
    });
    return { skipped: false, currentStatus };
  });
}

// hasCashToCollect يُحسب من قِبل المستدعي (قبل الاستدعاء) لأن رسالة الإشعار
// تُعرض قبل انتهاء الكتابة في السحابة، فيبقى الحساب في مكان واحد يستخدمه
// الطرفان. لحظة اكتمال الطلب هي لحظة احتساب إيراده ضمن "إجمالي مدفوعات"
// العميل، بصرف النظر عن طريقة الدفع (مطابقةً للتعريف الأصلي).
//
// حارس forward-only: لا يُنفَّذ إن كان الطلب "مكتمل" أو "ملغي" فعلاً على
// الخادم — يمنع تكرار إضافة "إجمالي مدفوعات" العميل مرتين لنفس الطلب عند
// نقرة مزدوجة أو جهازين يؤكدان نفس التسليم في آنٍ واحد.
export async function markOrderDelivered(order, { user, myProfile }, hasCashToCollect) {
  const orderRef = dataDoc('orders', order.id);
  const now = new Date().toISOString();

  const result = await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(orderRef);
    if (!snap.exists()) throw new Error('تعذّر العثور على الطلب.');
    const currentStatus = snap.data().status;
    if (!isForwardTransition(currentStatus, 'completed')) {
      return { skipped: true, currentStatus };
    }

    transaction.update(orderRef, {
      status: 'completed',
      completedAt: now,
      receivedByUid: user.uid,
      receivedByName: myProfile?.name || 'غير معروف',
      cashStatus: hasCashToCollect ? 'with_driver' : 'credit_unpaid',
      updatedAt: serverTimestamp(),
    });
    return { skipped: false, currentStatus };
  });

  if (!result.skipped && order.phone) await addCustomerRevenue(order.phone, order.price);
  return result;
}
