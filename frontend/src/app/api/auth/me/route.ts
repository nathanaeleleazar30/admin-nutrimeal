import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

export const dynamic = 'force-dynamic';

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(base64, 'base64').toString('utf8');
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get('admin_token')?.value;
  if (!token) {
    return NextResponse.json({ success: false, message: 'Belum login.' }, { status: 401 });
  }

  const jwtPayload = decodeJwtPayload(token);
  if (!jwtPayload || (jwtPayload.exp && jwtPayload.exp * 1000 < Date.now())) {
    return NextResponse.json({ success: false, message: 'Sesi berakhir.' }, { status: 401 });
  }

  const profileRaw = cookieStore.get('admin_profile')?.value;
  if (profileRaw) {
    try {
      const profile = JSON.parse(profileRaw);
      if (profile && profile.email) {
        return NextResponse.json({ success: true, data: profile });
      }
    } catch {
      // Fallback ke payload JWT
    }
  }

  return NextResponse.json({
    success: true,
    data: {
      id: jwtPayload.sub || '',
      name: jwtPayload.name || String(jwtPayload.email || 'Admin').split('@')[0],
      email: jwtPayload.email || '',
      role: jwtPayload.role || 'admin',
    },
  });
}
