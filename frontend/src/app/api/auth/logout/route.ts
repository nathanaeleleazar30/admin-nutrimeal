import { NextResponse } from 'next/server';

export async function POST() {
  const response = NextResponse.json({
    success: true,
    message: 'Berhasil keluar dari sesi admin.',
  });
  response.cookies.set('admin_token', '', { path: '/', maxAge: 0 });
  response.cookies.set('admin_profile', '', { path: '/', maxAge: 0 });
  return response;
}
