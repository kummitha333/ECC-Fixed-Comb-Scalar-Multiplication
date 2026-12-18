import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (
      !body ||
      typeof body !== "object" ||
      !("email" in body) ||
      typeof body.email !== "string"
    ) {
      return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
    }

    const email = body.email.trim().toLowerCase();
    if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Email lookup is not configured." },
        { status: 503 }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabaseAdmin.rpc("is_registered_email", {
      p_email: email,
    });

    if (error) {
      console.error("Supabase registered-email lookup failed:", error.message);
      return NextResponse.json({ error: "Email lookup failed." }, { status: 503 });
    }

    return NextResponse.json({ exists: data === true });
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
