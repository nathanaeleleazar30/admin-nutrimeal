import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const BACKEND_BASE = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000')
  .replace(/\/api\/?$/, '')
  .replace(/\/$/, '');
const BACKEND_ADMIN_NOTIF_URL = `${BACKEND_BASE}/api/notifications/admin`;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.max(1, Math.min(Number(searchParams.get('limit')) || 20, 50));
    const res = await fetch(`${BACKEND_ADMIN_NOTIF_URL}?limit=${limit}`, { cache: 'no-store' });
    const json = await res.json();
    return NextResponse.json(json, { status: res.status });
  } catch {
    return NextResponse.json({ success: true, data: [], unreadCount: 0 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const targetUrl = body?.id
      ? `${BACKEND_ADMIN_NOTIF_URL}/${body.id}/read`
      : `${BACKEND_ADMIN_NOTIF_URL}/read-all`;
    const res = await fetch(targetUrl, { method: 'PATCH' });
    const json = await res.json();
    return NextResponse.json(json, { status: res.status });
  } catch {
    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui status notifikasi.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json(
        { success: false, message: 'ID notifikasi wajib disertakan.' },
        { status: 400 }
      );
    }
    const res = await fetch(`${BACKEND_ADMIN_NOTIF_URL}/${id}`, { method: 'DELETE' });
    const json = await res.json();
    return NextResponse.json(json, { status: res.status });
  } catch {
    return NextResponse.json(
      { success: false, message: 'Gagal menghapus notifikasi.' },
      { status: 500 }
    );
  }
}
