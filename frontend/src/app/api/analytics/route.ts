import { NextResponse } from 'next/server';
import { db } from '@/lib/data-store';
import { mapBackendOrderToFrontend } from '../orders/route';
import { mapBackendPackageToFrontend } from '../packages/route';

export const dynamic = 'force-dynamic';

const BACKEND_BASE = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000')
  .replace(/\/api\/?$/, '')
  .replace(/\/$/, '');

const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS_SHORT_MON0 = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function toWibParts(input: string | Date) {
  const dt = input instanceof Date ? input : new Date(input);
  const safeDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const wibMs = safeDt.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const year = wib.getUTCFullYear();
  const monthIdx = wib.getUTCMonth(); // 0..11
  const date = wib.getUTCDate(); // 1..31
  const jsDay = wib.getUTCDay(); // 0=Sun..6=Sat
  const monDayIdx = (jsDay + 6) % 7; // 0=Sen..6=Min
  const ymd = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
  return {
    year,
    monthIdx,
    date,
    monDayIdx,
    dayShort: DAYS_SHORT_MON0[monDayIdx],
    dateLabel: `${date} ${ID_MONTHS_SHORT[monthIdx]}`,
    ymd,
    quarter: Math.floor(monthIdx / 3),
    weekOfMonth: Math.ceil(date / 7), // 1..5
  };
}

function addWibDays(ymd: string, deltaDays: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = utc.getUTCFullYear();
  const monthIdx = utc.getUTCMonth();
  const date = utc.getUTCDate();
  const monDayIdx = (utc.getUTCDay() + 6) % 7;
  return {
    year,
    monthIdx,
    date,
    monDayIdx,
    dayShort: DAYS_SHORT_MON0[monDayIdx],
    dateLabel: `${date} ${ID_MONTHS_SHORT[monthIdx]}`,
    ymd: `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`,
  };
}

function classifyOrderBucket(o: any, packageNamesSet: Set<string>) {
  const pkgNameLower = String(o.packageName || '').toLowerCase().trim();
  const detailLower = String(o.packageDetail || '').toLowerCase();
  const isSubscription =
    packageNamesSet.has(pkgNameLower) ||
    (!detailLower.includes('porsi menu katering') &&
      (pkgNameLower.startsWith('paket ') ||
        detailLower.includes('siang & malam') ||
        detailLower.includes('makan siang') ||
        detailLower.includes('makan malam') ||
        detailLower.includes('box (')));
  return isSubscription ? 'subscription' : 'regular';
}

function accumulateOrderToBucket(target: any, o: any, orderKind: 'subscription' | 'regular') {
  const portions = Number(o.portionsCount) || 1;
  const revenue = Number(o.totalPrice) || 0;
  const pkgLower = String(o.packageName || '').toLowerCase();

  if (pkgLower.includes('kantor') || o.customerType === 'Korporat / Kantor') {
    target.kantor += portions;
  } else if (pkgLower.includes('family') || pkgLower.includes('keluarga') || o.customerType === 'Keluarga') {
    target.family += portions;
  } else if (pkgLower.includes('event') || pkgLower.includes('prasmanan')) {
    target.event += portions;
  } else {
    target.diet += portions;
  }

  if (orderKind === 'subscription') {
    target.subscriptionPortions += portions;
    target.subscriptionOrders += 1;
  } else {
    target.regularPortions += portions;
    target.regularOrders += 1;
  }

  target.total += portions;
  target.revenue += revenue;
}

function buildBreakdown(ordersList: any[], palette: string[], useMenuName: boolean) {
  const totalPortions = ordersList.reduce((sum, o) => sum + (Number(o.portionsCount) || 1), 0);
  const totalRevenue = ordersList.reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);
  const map = new Map<string, { name: string; portions: number; revenue: number; orders: number }>();

  for (const o of ordersList) {
    const rawKey = useMenuName
      ? o.menuName || o.packageName || 'Menu Katering'
      : o.packageName || 'Paket Langganan';
    const key = String(rawKey).trim();
    const entry = map.get(key) || { name: key, portions: 0, revenue: 0, orders: 0 };
    entry.portions += Number(o.portionsCount) || 1;
    entry.revenue += Number(o.totalPrice) || 0;
    entry.orders += 1;
    map.set(key, entry);
  }

  const categories = Array.from(map.values())
    .sort((a, b) => b.portions - a.portions || b.revenue - a.revenue)
    .slice(0, 6)
    .map((item, idx) => ({
      name: item.name,
      percent: totalPortions > 0 ? Math.round((item.portions / totalPortions) * 100) : 0,
      portions: item.portions,
      revenue: item.revenue,
      orders: item.orders,
      color: palette[idx % palette.length],
    }));

  return {
    totalPortions,
    totalRevenue,
    totalOrders: ordersList.length,
    categories,
  };
}

export async function GET() {
  try {
    const [ordersRes, mealsRes, packagesRes, customersRes] = await Promise.allSettled([
      fetch(`${BACKEND_BASE}/api/orders`, { cache: 'no-store' }),
      fetch(`${BACKEND_BASE}/api/meals?include_inactive=1`, { cache: 'no-store' }),
      fetch(`${BACKEND_BASE}/api/packages`, { cache: 'no-store' }),
      fetch(`${BACKEND_BASE}/api/customers`, { cache: 'no-store' }),
    ]);

    let orders: any[] = [];
    if (ordersRes.status === 'fulfilled' && ordersRes.value.ok) {
      const json = await ordersRes.value.json();
      if (json.success && Array.isArray(json.data)) {
        orders = json.data.map(mapBackendOrderToFrontend);
      }
    }

    let meals: any[] = [];
    if (mealsRes.status === 'fulfilled' && mealsRes.value.ok) {
      const json = await mealsRes.value.json();
      if (json.success && Array.isArray(json.data)) {
        meals = json.data;
      }
    }

    let packages: any[] = [];
    if (packagesRes.status === 'fulfilled' && packagesRes.value.ok) {
      const json = await packagesRes.value.json();
      if (json.success && Array.isArray(json.data)) {
        packages = json.data.map(mapBackendPackageToFrontend);
      }
    }

    let customers: any[] = [];
    if (customersRes.status === 'fulfilled' && customersRes.value.ok) {
      const json = await customersRes.value.json();
      if (json.success && Array.isArray(json.data)) {
        customers = json.data;
      }
    }

    const packageNamesSet = new Set(
      packages.map((p) => String(p.name || '').toLowerCase().trim()).filter(Boolean)
    );

    const activeKitchenOrders = orders.filter(
      (o) =>
        o.status !== 'Menunggu Pembayaran' &&
        o.status !== 'Dibatalkan' &&
        (o.paymentStatus === 'Lunas' || o.paymentStatus === 'COD')
    );
    const paidOrders = orders.filter((o) => o.paymentStatus === 'Lunas');
    const totalRevenue = paidOrders.reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);
    const readyToShip = activeKitchenOrders.filter((o) => o.status === 'Dikirim').length;
    const inProcess = activeKitchenOrders.filter((o) => o.status === 'Diproses').length;
    const morningBoxes = activeKitchenOrders
      .filter((o) => o.deliveryBatch === 'Pagi/Siang')
      .reduce((sum, o) => sum + (Number(o.portionsCount) || 1), 0);
    const eveningBoxes = activeKitchenOrders
      .filter((o) => o.deliveryBatch === 'Sore/Malam')
      .reduce((sum, o) => sum + (Number(o.portionsCount) || 1), 0);
    const personalCustomers = customers.filter((c) => (c.type || 'Personal') === 'Personal').length;
    const corporateCustomers = customers.filter(
      (c) => (c.type || '').includes('Kantor') || (c.type || '').includes('Korporat')
    ).length;

    const revenueDisplay =
      totalRevenue > 0
        ? totalRevenue >= 1000000
          ? `Rp ${(totalRevenue / 1000000).toFixed(1)}jt`
          : `Rp ${(totalRevenue / 1000).toFixed(0)}rb`
        : 'Rp 0';

    const nowWib = toWibParts(new Date());
    const yesterdayWib = addWibDays(nowWib.ymd, -1);
    const prevMonthDt = new Date(Date.UTC(nowWib.year, nowWib.monthIdx - 1, 1));
    const prevMonthYear = prevMonthDt.getUTCFullYear();
    const prevMonthIdx = prevMonthDt.getUTCMonth();

    const ordersTodayCount = activeKitchenOrders.filter(
      (o) => toWibParts(o.createdAt).ymd === nowWib.ymd
    ).length;
    const ordersYesterdayCount = activeKitchenOrders.filter(
      (o) => toWibParts(o.createdAt).ymd === yesterdayWib.ymd
    ).length;
    const totalOrdersChange =
      ordersYesterdayCount > 0
        ? `${Math.round(((ordersTodayCount - ordersYesterdayCount) / ordersYesterdayCount) * 100)}%`
        : ordersTodayCount > 0
        ? '+100%'
        : '0%';

    const thisMonthRev = paidOrders
      .filter((o) => {
        const p = toWibParts(o.createdAt);
        return p.year === nowWib.year && p.monthIdx === nowWib.monthIdx;
      })
      .reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);
    const lastMonthRev = paidOrders
      .filter((o) => {
        const p = toWibParts(o.createdAt);
        return p.year === prevMonthYear && p.monthIdx === prevMonthIdx;
      })
      .reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0);
    const monthlyRevenueChange =
      lastMonthRev > 0
        ? `${Math.round(((thisMonthRev - lastMonthRev) / lastMonthRev) * 100)}%`
        : thisMonthRev > 0
        ? '+100%'
        : '0%';

    const newCustomersThisMonth = customers.filter((c) => {
      const joined = c.joined_date || c.joinedDate || c.created_at;
      if (!joined) return false;
      const p = toWibParts(joined);
      return p.year === nowWib.year && p.monthIdx === nowWib.monthIdx;
    }).length;

    const activeMenusCount = meals.filter(
      (m) => m.is_available === 1 || m.is_available === true || m.isAvailable === true
    ).length;

    const kpi = {
      totalOrdersToday: ordersTodayCount,
      paidOrdersCount: paidOrders.length,
      totalOrdersChange,
      readyToShip,
      inProcess,
      monthlyRevenue: totalRevenue,
      monthlyRevenueDisplay: revenueDisplay,
      monthlyRevenueChange,
      dailyRevenueAverage:
        paidOrders.length > 0
          ? `Rp ${Math.round(totalRevenue / paidOrders.length).toLocaleString('id-ID')}`
          : 'Rp 0',
      activeCustomers: customers.length,
      newCustomersThisMonth,
      personalCustomers,
      corporateCustomers,
      activeMenus: activeMenusCount,
      availablePackages: packages.length,
    };

    // 1. Mingguan (Hanya hari operasional Senin - Jumat pada minggu WIB berjalan secara real-time)
    const mondayInfo = addWibDays(nowWib.ymd, -nowWib.monDayIdx);
    const weeklyBuckets: any[] = [];
    const weeklyMap = new Map<string, any>();
    for (let i = 0; i < 5; i += 1) {
      const d = addWibDays(mondayInfo.ymd, i);
      const isToday = d.ymd === nowWib.ymd;
      const bucket = {
        day: isToday ? `${d.dayShort} (${d.dateLabel}) • Hari ini` : `${d.dayShort} (${d.dateLabel})`,
        shortLabel: d.dayShort,
        dateLabel: d.dateLabel,
        ymd: d.ymd,
        isToday,
        diet: 0,
        kantor: 0,
        family: 0,
        event: 0,
        regularPortions: 0,
        regularOrders: 0,
        subscriptionPortions: 0,
        subscriptionOrders: 0,
        revenue: 0,
        total: 0,
      };
      weeklyBuckets.push(bucket);
      weeklyMap.set(d.ymd, bucket);
    }

    // 2. Bulanan (Minggu 1 - Minggu 4/5 pada bulan WIB berjalan)
    const daysInMonth = new Date(Date.UTC(nowWib.year, nowWib.monthIdx + 1, 0)).getUTCDate();
    const totalWeeksInMonth = Math.ceil(daysInMonth / 7);
    const monthNameShort = ID_MONTHS_SHORT[nowWib.monthIdx];
    const monthlyBuckets: any[] = [];
    const monthlyMap = new Map<number, any>();
    for (let w = 1; w <= totalWeeksInMonth; w += 1) {
      const startDay = (w - 1) * 7 + 1;
      const endDay = Math.min(w * 7, daysInMonth);
      const isCurrent = w === nowWib.weekOfMonth;
      const rangeLabel = `${startDay}-${endDay} ${monthNameShort}`;
      const bucket = {
        day: isCurrent ? `M${w} (${rangeLabel}) • Hari ini` : `M${w} (${rangeLabel})`,
        shortLabel: `Minggu ${w}`,
        dateLabel: rangeLabel,
        isToday: isCurrent,
        diet: 0,
        kantor: 0,
        family: 0,
        event: 0,
        regularPortions: 0,
        regularOrders: 0,
        subscriptionPortions: 0,
        subscriptionOrders: 0,
        revenue: 0,
        total: 0,
      };
      monthlyBuckets.push(bucket);
      monthlyMap.set(w, bucket);
    }

    // 3. Kuartal (3 bulan pada kuartal WIB berjalan)
    const quarterStartMonth = nowWib.quarter * 3;
    const quarterlyBuckets: any[] = [];
    const quarterlyMap = new Map<number, any>();
    for (let mOffset = 0; mOffset < 3; mOffset += 1) {
      const mIdx = quarterStartMonth + mOffset;
      const mName = ID_MONTHS_SHORT[mIdx];
      const isCurrent = mIdx === nowWib.monthIdx;
      const bucket = {
        day: isCurrent ? `${mName} (${nowWib.year}) • Hari ini` : `${mName} (${nowWib.year})`,
        shortLabel: mName,
        dateLabel: String(nowWib.year),
        isToday: isCurrent,
        diet: 0,
        kantor: 0,
        family: 0,
        event: 0,
        regularPortions: 0,
        regularOrders: 0,
        subscriptionPortions: 0,
        subscriptionOrders: 0,
        revenue: 0,
        total: 0,
      };
      quarterlyBuckets.push(bucket);
      quarterlyMap.set(mIdx, bucket);
    }

    const regularOrdersList: any[] = [];
    const subscriptionOrdersList: any[] = [];

    for (const o of paidOrders) {
      const kind = classifyOrderBucket(o, packageNamesSet);
      if (kind === 'subscription') {
        subscriptionOrdersList.push(o);
      } else {
        regularOrdersList.push(o);
      }

      const orderWib = toWibParts(o.createdAt);
      const weekBucket = weeklyMap.get(orderWib.ymd);
      if (weekBucket) {
        accumulateOrderToBucket(weekBucket, o, kind);
      }

      if (orderWib.year === nowWib.year && orderWib.monthIdx === nowWib.monthIdx) {
        const mBucket = monthlyMap.get(orderWib.weekOfMonth);
        if (mBucket) {
          accumulateOrderToBucket(mBucket, o, kind);
        }
      }

      if (orderWib.year === nowWib.year && orderWib.quarter === nowWib.quarter) {
        const qBucket = quarterlyMap.get(orderWib.monthIdx);
        if (qBucket) {
          accumulateOrderToBucket(qBucket, o, kind);
        }
      }
    }

    const regularPalette = ['#047857', '#059669', '#10b981', '#0284c7', '#0ea5e9', '#475569'];
    const subscriptionPalette = ['#b45309', '#d97706', '#f59e0b', '#7c3aed', '#0284c7', '#475569'];

    const regularMenuSales = buildBreakdown(regularOrdersList, regularPalette, true);
    const subscriptionSales = buildBreakdown(subscriptionOrdersList, subscriptionPalette, false);
    const combinedDonut = buildBreakdown(paidOrders, regularPalette, false);

    return NextResponse.json({
      success: true,
      data: {
        currentDateWib: `${nowWib.dayShort}, ${nowWib.dateLabel} ${nowWib.year}`,
        kpi,
        weeklySales: weeklyBuckets,
        salesByPeriod: {
          Mingguan: weeklyBuckets,
          Bulanan: monthlyBuckets,
          Kuartal: quarterlyBuckets,
        },
        regularMenuSales,
        subscriptionSales,
        packageDonut: {
          totalSoldPortions: combinedDonut.totalPortions,
          categories: combinedDonut.categories,
        },
        deliveryBatches: {
          morning: {
            title: 'Batch Pagi / Siang',
            timeRange: '12:00 - 13:00 WIB',
            countText: `${morningBoxes} Box Terkonfirmasi`,
            boxesCount: morningBoxes,
            status: readyToShip > 0 ? 'Selesai' : 'Siap',
          },
          evening: {
            title: 'Batch Sore / Malam',
            timeRange: '18:00 - 19:00 WIB',
            countText: `${eveningBoxes} Box Terkonfirmasi`,
            boxesCount: eveningBoxes,
            status: inProcess > 0 ? 'Diproses' : 'Siap',
          },
        },
        inventoryNote: {
          content: 'Dapur katering sehat NutriMeal siap memproses pesanan masuk.',
        },
      },
    });
  } catch (error) {
    console.warn('⚠️ Gagal komputasi analitik langsung dari backend Express:', error);
    return NextResponse.json({
      success: true,
      data: db.getAnalytics(),
    });
  }
}
