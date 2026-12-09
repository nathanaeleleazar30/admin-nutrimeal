import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const BACKEND_BASE = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000')
  .replace(/\/api\/?$/, '')
  .replace(/\/$/, '');
const BACKEND_QUEUE_URL = `${BACKEND_BASE}/api/subscriptions/daily-queue`;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const qs = new URLSearchParams();
    const date = searchParams.get('date');
    const batch = searchParams.get('batch');
    if (date) qs.set('date', date);
    if (batch) qs.set('batch', batch);

    const url = qs.toString() ? `${BACKEND_QUEUE_URL}?${qs.toString()}` : BACKEND_QUEUE_URL;
    const res = await fetch(url, { cache: 'no-store' });
    const json = await res.json();
    return NextResponse.json(json, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Gagal memuat antrean langganan harian.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const res = await fetch(`${BACKEND_QUEUE_URL}/lock-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    return NextResponse.json(json, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Gagal mengunci sesi pengiriman.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const selectionId = body?.selectionId || body?.selection_id;
    const deliveryStatus = body?.delivery_status || body?.deliveryStatus;
    if (!selectionId || !deliveryStatus) {
      return NextResponse.json(
        { success: false, message: 'selectionId dan delivery_status wajib diisi.' },
        { status: 400 }
      );
    }

    const res = await fetch(`${BACKEND_QUEUE_URL}/${selectionId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delivery_status: deliveryStatus }),
    });
    const json = await res.json();
    return NextResponse.json(json, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Gagal memperbarui status pengiriman.' },
      { status: 500 }
    );
  }
}
