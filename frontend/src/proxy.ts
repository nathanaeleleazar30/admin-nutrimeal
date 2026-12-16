import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function hasValidAdminToken(token?: string): boolean {
  if (!token) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (!payload || payload.type !== 'admin') return false;
    if (payload.exp && payload.exp * 1000 < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  // TEMP: bypass redirect login admin sementara untuk demo tugas (tinggal git revert setelah selesai)
  void request;
  void hasValidAdminToken;
  return NextResponse.next();

  // const { pathname } = request.nextUrl;
  // const token = request.cookies.get('admin_token')?.value;
  // const isAuthenticated = hasValidAdminToken(token);
  //
  // if (pathname === '/admin/login') {
  //   return NextResponse.next();
  // }
  //
  // if (!isAuthenticated) {
  //   const loginUrl = new URL('/admin/login', request.url);
  //   return NextResponse.redirect(loginUrl);
  // }
  //
  // return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|logo.png|uploads).*)',
  ],
};
