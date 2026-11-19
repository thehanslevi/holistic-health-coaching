import { NextRequest, NextResponse } from "next/server";
import { checkAuth, errorResponse } from "@/lib/auth";
import { OPTIONAL_SHARE, monthSpend } from "@/lib/api-usage";

// This month's API spend against the budget, for the Coach screen. Reads the
// usage table only; never calls the model.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  try {
    return NextResponse.json({ ...(await monthSpend()), optionalShare: OPTIONAL_SHARE });
  } catch (e) {
    return errorResponse(e);
  }
}
