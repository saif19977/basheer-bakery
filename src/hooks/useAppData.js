import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { onSnapshot, orderBy, limit, query, where } from 'firebase/firestore';
import { auth } from '../firebase/config';
import { dataCollection } from '../firebase/paths';
import { ACTIVE_ORDER_STATUSES } from '../constants/orderStatus';

const SKIP_LOADING_TIMEOUT_MS = 3000;
// جلب آخر 200 طلب فقط لتسريع الإقلاع بدل تحميل كامل السجل التاريخي. أي
// شاشة تحتاج بيانات لا يجوز أن تختفي بعد هذا الحد (العملاء، الديون، نقدية
// السائقين) تُغذَّى من اشتراك مستقل غير محدود بدل هذه المصفوفة — انظر
// subscribeToCustomers/subscribeToUnpaidDebts/subscribeToPendingDriverCash
// وsubscribeToActiveOrders تحديداً لطلبات الإنتاج/التوصيل النشطة أدناه.
const RECENT_ORDERS_LIMIT = 100;

const sortByDateDesc = (list, dateField) => [...list].sort((a, b) => {
  try {
    return new Date(b[dateField]).getTime() - new Date(a[dateField]).getTime();
  } catch {
    return 0;
  }
});

const snapshotToRecords = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));

// يحوّل updatedAt (قد يكون Firestore Timestamp بعد serverTimestamp()، أو نص
// ISO قديم، أو null/مفقود قبل تأكيد الخادم للكتابة المتفائلة محلياً) إلى رقم
// مللي ثانية قابل للمقارنة. القيمة المفقودة تُعامَل كأقدم قيمة ممكنة (0) —
// لا تفوز أبداً على نسخة تحمل طابعاً زمنياً فعلياً.
const updatedAtMillis = (value) => {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
};

// --- دوال الاشتراك اللحظي (onSnapshot) — دالة واحدة لكل مجموعة بيانات ---
// كل دالة تُنشئ اشتراكاً واحداً وتُعيد دالة إلغائه. فصلها هنا بالاسم فقط
// لسهولة القراءة؛ لا تغيير في عدد الاشتراكات أو نوعها أو فلاترها عن النسخة
// السابقة — تماماً نفس 10 استعلامات Firestore كما كانت.

const subscribeToProfiles = (setProfiles, setProfilesLoaded) =>
  onSnapshot(dataCollection('profiles'), (snap) => {
    setProfiles(snapshotToRecords(snap));
    setProfilesLoaded(true);
  });

// آخر 100 طلب فقط (RECENT_ORDERS_LIMIT) — يكشف وصول طلب جديد عبر onNewOrder
// بمقارنة عدد النتائج بالعدّاد السابق (prevOrderCount).
const subscribeToRecentOrders = ({ setRecentOrders, prevOrderCount, onNewOrder }) => {
  const recentOrdersQuery = query(dataCollection('orders'), orderBy('createdAt', 'desc'), limit(RECENT_ORDERS_LIMIT));
  return onSnapshot(recentOrdersQuery, (snap) => {
    const fetchedOrders = sortByDateDesc(snapshotToRecords(snap), 'createdAt');
    if (prevOrderCount.current !== 0 && fetchedOrders.length > prevOrderCount.current) {
      onNewOrder?.();
    }
    prevOrderCount.current = fetchedOrders.length;
    setRecentOrders(fetchedOrders);
  });
};

// طلبات نشطة (لم تُنجَز أو تُلغَ بعد): استعلام مستقل غير محدود بحقل status
// بدل الاعتماد حصرياً على نافذة أحدث 100 طلب أعلاه — طلب عالق في "قيد
// التحضير" أقدم من هذا الحد يجب أن يبقى ظاهراً في قوائم العمل النشطة إلى
// أن يُنجَز أو يُلغى فعلياً، بصرف النظر عن عدد الطلبات التي أُنشئت بعده.
const subscribeToActiveOrders = (setActiveOrders) => {
  const activeOrdersQuery = query(dataCollection('orders'), where('status', 'in', ACTIVE_ORDER_STATUSES));
  return onSnapshot(activeOrdersQuery, (snap) => setActiveOrders(snapshotToRecords(snap)));
};

const subscribeToInventory = (setInventory) =>
  onSnapshot(dataCollection('inventory'), (snap) => setInventory(snapshotToRecords(snap)));

const subscribeToRecipes = (setRecipes) =>
  onSnapshot(dataCollection('recipes'), (snap) => setRecipes(snapshotToRecords(snap)));

const subscribeToFinishedGoods = (setFinishedGoods) =>
  onSnapshot(dataCollection('finished_goods'), (snap) => setFinishedGoods(snapshotToRecords(snap)));

const subscribeToTransactions = (setTransactions) =>
  onSnapshot(dataCollection('transactions'), (snap) => setTransactions(sortByDateDesc(snapshotToRecords(snap), 'date')));

// دليل العملاء: مجموعة مستقلة (مستند واحد لكل عميل) لا تتأثر إطلاقاً
// بحد الـ100 طلب أعلاه — تبقى ظاهرة إلى الأبد.
const subscribeToCustomers = (setCustomers) =>
  onSnapshot(dataCollection('customers'), (snap) => setCustomers(snapshotToRecords(snap)));

// الديون ونقدية السائقين المعلّقة: استعلامان مستهدفان غير محدودين
// (equality/range filter على حقل الطلب مباشرة) بدل تصفية مصفوفة الطلبات
// المحدودة محلياً — أي دين أو مبلغ معلّق يبقى ظاهراً مهما قدُم تاريخه.
const subscribeToUnpaidDebts = (setUnpaidCreditOrders) => {
  const debtsQuery = query(dataCollection('orders'), where('remainingDebt', '>', 0));
  return onSnapshot(debtsQuery, (snap) => setUnpaidCreditOrders(snapshotToRecords(snap)));
};

const subscribeToPendingDriverCash = (setPendingDriverCashOrders) => {
  const driverCashQuery = query(dataCollection('orders'), where('cashStatus', '==', 'with_driver'));
  return onSnapshot(driverCashQuery, (snap) => setPendingDriverCashOrders(snapshotToRecords(snap)));
};

/**
 * يتكفّل بكل حالة الدخول (auth) والاشتراك اللحظي (onSnapshot) بجميع مجموعات
 * بيانات النظام. هذا يفصل "من أين تأتي البيانات" عن App.jsx الذي يهتم فقط
 * بترتيب الواجهة والتوجيه بين الشاشات.
 */
export function useAppData({ onNewOrder } = {}) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [showSkipLoading, setShowSkipLoading] = useState(false);

  const [profiles, setProfiles] = useState([]);
  const [recentOrders, setRecentOrders] = useState([]);
  const [activeOrders, setActiveOrders] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [finishedGoods, setFinishedGoods] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [unpaidCreditOrders, setUnpaidCreditOrders] = useState([]);
  const [pendingDriverCashOrders, setPendingDriverCashOrders] = useState([]);

  const prevOrderCount = useRef(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || profilesLoaded) return;
    const timer = setTimeout(() => setShowSkipLoading(true), SKIP_LOADING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [user, profilesLoaded]);

  useEffect(() => {
    if (!user) {
      setProfilesLoaded(false);
      setShowSkipLoading(false);
      return;
    }

    const unsubProfiles = subscribeToProfiles(setProfiles, setProfilesLoaded);
    const unsubOrders = subscribeToRecentOrders({ setRecentOrders, prevOrderCount, onNewOrder });
    const unsubActiveOrders = subscribeToActiveOrders(setActiveOrders);
    const unsubInventory = subscribeToInventory(setInventory);
    const unsubRecipes = subscribeToRecipes(setRecipes);
    const unsubFinished = subscribeToFinishedGoods(setFinishedGoods);
    const unsubTransactions = subscribeToTransactions(setTransactions);
    const unsubCustomers = subscribeToCustomers(setCustomers);
    const unsubDebts = subscribeToUnpaidDebts(setUnpaidCreditOrders);
    const unsubDriverCash = subscribeToPendingDriverCash(setPendingDriverCashOrders);

    return () => {
      unsubProfiles(); unsubOrders(); unsubActiveOrders(); unsubInventory();
      unsubRecipes(); unsubFinished(); unsubTransactions();
      unsubCustomers(); unsubDebts(); unsubDriverCash();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // دمج نافذة الأحدث 100 مع الطلبات النشطة غير المحدودة في مصفوفة orders
  // واحدة (بدل تسمية منفصلة يُضطر كل مستهلك حالي لمعرفتها) — أي مستهلك
  // موجود يستمر بالعمل كما هو، لكنه الآن لا يخسر طلباً نشطاً قديماً أبداً.
  //
  // عند تعارض (نفس الطلب موجود في كلا الاشتراكين)، تُفضَّل النسخة الأحدث
  // updatedAt بدل تفضيل activeOrders دائماً بلا شرط كما كان سابقاً — اشتراكا
  // onSnapshot المستقلان لا يصلان بالضرورة بنفس الترتيب الزمني لتحديث بعيد
  // (من جهاز آخر)، فتفضيل نسخة أقدم بلا تحقق كان قد يُظهر حالة الطلب متراجعة
  // للخلف لحظياً إلى أن يلحق الاشتراك الآخر بالتحديث.
  const orders = useMemo(() => {
    const merged = new Map();
    const upsert = (o) => {
      const existing = merged.get(o.id);
      merged.set(o.id, (existing && updatedAtMillis(existing.updatedAt) > updatedAtMillis(o.updatedAt)) ? existing : o);
    };
    recentOrders.forEach(upsert);
    activeOrders.forEach(upsert);
    return sortByDateDesc(Array.from(merged.values()), 'createdAt');
  }, [recentOrders, activeOrders]);

  return {
    user, authLoading, profilesLoaded, showSkipLoading,
    forceSkipLoading: () => setProfilesLoaded(true),
    profiles, orders, inventory, recipes, finishedGoods, transactions,
    customers, unpaidCreditOrders, pendingDriverCashOrders,
  };
}
