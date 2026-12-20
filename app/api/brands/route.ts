import { NextRequest, NextResponse } from 'next/server';
import { sql, hasDatabaseConnection, getDatabaseNotConfiguredError } from '@/lib/db';
import { requireAdminAccess } from '@/lib/admin.server';
import { rateLimitGate } from '@/lib/rate-limit-http.server';

// GET all brands
export async function GET(request: Request) {
  const limited = await rateLimitGate(request, 'catalog-brands', { limit: 120, windowMs: 60_000 });
  if (limited) return limited;

  if (!hasDatabaseConnection()) {
    return NextResponse.json(getDatabaseNotConfiguredError(), { status: 503 });
  }

  try {
    const result = await sql`
      SELECT id, name, created_at, updated_at 
      FROM brands 
      ORDER BY name
    `;
    return NextResponse.json({ success: true, data: result.rows });
  } catch (error) {
    console.error('GET /api/brands error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load brands' }, { status: 500 });
  }
}

// POST - Create new brand
export async function POST(request: NextRequest) {
  const access = await requireAdminAccess(request);
  if (!access.ok) {
    return NextResponse.json({ success: false, error: access.message, code: access.code }, { status: access.status });
  }

  if (!hasDatabaseConnection()) {
    return NextResponse.json(getDatabaseNotConfiguredError(), { status: 503 });
  }

  try {
    const body = await request.json();
    const { name } = body;

    if (!name) {
      return NextResponse.json({ success: false, error: 'Name is required' }, { status: 400 });
    }

    const result = await sql`
      INSERT INTO brands (name) 
      VALUES (${name}) 
      RETURNING *
    `;

    return NextResponse.json({ success: true, data: result.rows[0] });
  } catch (error: unknown) {
    if ((error as { code?: string })?.code === '23505') { // unique violation
      return NextResponse.json({ success: false, error: 'Brand already exists' }, { status: 409 });
    }
    console.error('POST /api/brands error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create brand' }, { status: 500 });
  }
}
