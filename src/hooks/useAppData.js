import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { onSnapshot, orderBy, limit, query, where } from 'firebase/firestore';
import { auth } from '../firebase/config';
import { dataCollection } from '../firebase/paths';

const SKIP_LOADING_TIMEOUT_MS = 3000;
// جلب آخر 200 طلب فقط لتسريع الإقلاع بدل تحميل كامل السجل التاريخي. أي
// شاشة تحتاج بيانات لا يجوز أن تختفي بعد هذا الحد (العملاء، الديون، نقدية
// السائقين) تُغذَّى من اشتراك مستقل غير محدود بدل هذه المصفوفة — انظر
// أدناه customers/unpaidCreditOrders/pendingDriverCashOrders، وactiveOrders
// تحديداً لطلبات الإنتاج/التوصيل النشطة (انظر التعليق عند تعريفها أدناه).
const RECENT_ORDERS_LIMIT = 100;

// نفس قوائم الحالات النشطة المستخدَمة في OrdersView.jsx/DeliveryView.jsx —
// أي طلب بإحدى هذه الحالات لم يُنجَز أو يُلغَ بعد، ويجب أن يبقى ظاهراً في
// قوائم "النشطة" بصرف النظر عن عمره.
const ACTIVE_ORDER_STATUSES = ['pending', 'baking', 'ready', 'out_for_delivery'];

const sortByDateDesc = (list, dateField) => [...list].sort((a, b) => {
  try {
    return new Date(b[dateField]).getTime() - new Date(a[dateField]).getTime();
  } catch {
    return 0;
  }
});

const snapshotToRecords = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));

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

    const unsubProfiles = onSnapshot(dataCollection('profiles'), (snap) => {
      setProfiles(snapshotToRecords(snap));
      setProfilesLoaded(true);
    });

    const ordersQuery = query(dataCollection('orders'), orderBy('createdAt', 'desc'), limit(RECENT_ORDERS_LIMIT));
    const unsubOrders = onSnapshot(ordersQuery, (snap) => {
      const fetchedOrders = sortByDateDesc(snapshotToRecords(snap), 'createdAt');
      if (prevOrderCount.current !== 0 && fetchedOrders.length > prevOrderCount.current) {
        onNewOrder?.();
      }
      prevOrderCount.current = fetchedOrders.length;
      setRecentOrders(fetchedOrders);
    });

    // طلبات نشطة (لم تُنجَز أو تُلغَ بعد): استعلام مستقل غير محدود بحقل status
    // بدل الاعتماد حصرياً على نافذة أحدث 100 طلب أعلاه — طلب عالق في "قيد
    // التحضير" أقدم من هذا الحد يجب أن يبقى ظاهراً في قوائم العمل النشطة إلى
    // أن يُنجَز أو يُلغى فعلياً، بصرف النظر عن عدد الطلبات التي أُنشئت بعده.
    const activeOrdersQuery = query(dataCollection('orders'), where('status', 'in', ACTIVE_ORDER_STATUSES));
    const unsubActiveOrders = onSnapshot(activeOrdersQuery, (snap) => setActiveOrders(snapshotToRecords(snap)));

    const unsubInventory = onSnapshot(dataCollection('inventory'), (snap) => setInventory(snapshotToRecords(snap)));
    const unsubRecipes = onSnapshot(dataCollection('recipes'), (snap) => setRecipes(snapshotToRecords(snap)));
    const unsubFinished = onSnapshot(dataCollection('finished_goods'), (snap) => setFinishedGoods(snapshotToRecords(snap)));
    const unsubTransactions = onSnapshot(dataCollection('transactions'), (snap) => setTransactions(sortByDateDesc(snapshotToRecords(snap), 'date')));

    // دليل العملاء: مجموعة مستقلة (مستند واحد لكل عميل) لا تتأثر إطلاقاً
    // بحد الـ200 طلب أعلاه — تبقى ظاهرة إلى الأبد.
    const unsubCustomers = onSnapshot(dataCollection('customers'), (snap) => setCustomers(snapshotToRecords(snap)));

    // الديون ونقدية السائقين المعلّقة: استعلامان مستهدفان غير محدودين
    // (equality filter على حقل الطلب مباشرة) بدل تصفية مصفوفة الطلبات
    // المحدودة محلياً — أي دين أو مبلغ معلّق يبقى ظاهراً مهما قدُم تاريخه.
    const debtsQuery = query(dataCollection('orders'), where('remainingDebt', '>', 0));
    const unsubDebts = onSnapshot(debtsQuery, (snap) => setUnpaidCreditOrders(snapshotToRecords(snap)));

    const driverCashQuery = query(dataCollection('orders'), where('cashStatus', '==', 'with_driver'));
    const unsubDriverCash = onSnapshot(driverCashQuery, (snap) => setPendingDriverCashOrders(snapshotToRecords(snap)));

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
  const orders = useMemo(() => {
    const merged = new Map();
    recentOrders.forEach(o => merged.set(o.id, o));
    activeOrders.forEach(o => merged.set(o.id, o));
    return sortByDateDesc(Array.from(merged.values()), 'createdAt');
  }, [recentOrders, activeOrders]);

  return {
    user, authLoading, profilesLoaded, showSkipLoading,
    forceSkipLoading: () => setProfilesLoaded(true),
    profiles, orders, inventory, recipes, finishedGoods, transactions,
    customers, unpaidCreditOrders, pendingDriverCashOrders,
  };
}
