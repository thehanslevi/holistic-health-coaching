import { NextRequest, NextResponse } from "next/server";
import { checkAuth } from "@/lib/auth";
import { SYSTEM_PROMPT_STATUS } from "@/lib/system-prompt";

// Which coach prompt this deployment runs (env / file / generic) and a 12-char
// hash of it. Never the text. Used to confirm a prompt update went live.
export async function GET(req: NextRequest) {
  const unauthorized = checkAuth(req);
  if (unauthorized) return unauthorized;
  return NextResponse.json(SYSTEM_PROMPT_STATUS);
}
