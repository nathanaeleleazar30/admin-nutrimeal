import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      message: 'Pendaftaran admin baru dinonaktifkan. Hanya admin terdaftar yang dapat masuk.',
    },
    { status: 403 }
  );
}
