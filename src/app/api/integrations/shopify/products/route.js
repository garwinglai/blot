import { NextResponse } from "next/server";
import { getIntegration } from "@/lib/utils/getIntegration";
import { fetchProducts } from "@/services/shopify/products";

export async function GET() {
  const { integration, error, status } = await getIntegration("shopify");

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const shop = integration.metadata?.shop_domain || integration.platform_username;
  const accessToken = integration.access_token;

  if (!shop || !accessToken) {
    return NextResponse.json({ error: "Invalid Shopify credentials" }, { status: 400 });
  }

  try {
    const { products } = await fetchProducts(shop, accessToken);
    return NextResponse.json({ products });
  } catch (err) {
    console.error("[Shopify Products]", err.message);
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
}
