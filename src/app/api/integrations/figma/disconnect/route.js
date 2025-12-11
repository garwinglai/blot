import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error) {
      return NextResponse.json({ error }, { status: 401 });
    }

    const { providers } = await request.json();

    if (!providers || !Array.isArray(providers) || providers.length === 0) {
      return NextResponse.json(
        { error: "Providers array is required" },
        { status: 400 }
      );
    }

    // Soft delete integrations (set is_active to false)
    const { error: integrationError } = await supabase
      .from("user_integrations")
      .update({
        is_active: false,
        disconnected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .in("platform", providers);

    if (integrationError) {
      throw integrationError;
    }

    // Delete associated brand assets
    for (const provider of providers) {
      await supabase
        .from("brand_assets")
        .delete()
        .eq("user_id", user.id)
        .eq("source", provider);
    }

    return NextResponse.json({
      success: true,
      disconnected: providers,
    });
  } catch (error) {
    console.error("Disconnect error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to disconnect" },
      { status: 500 }
    );
  }
}
