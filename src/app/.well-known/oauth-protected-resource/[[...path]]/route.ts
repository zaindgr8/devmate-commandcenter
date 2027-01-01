/* Tells AI apps which sign-in protects /api/mcp (RFC 9728). Contains nothing private. */
import { publicOrigin } from "@/lib/mcp/origin";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json({
    resource: `${publicOrigin(req)}/api/mcp`,
    authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
    bearer_methods_supported: ["header"],
    resource_name: "Devmate Command Center",
  }, { headers: { "Access-Control-Allow-Origin": "*" } });
}
