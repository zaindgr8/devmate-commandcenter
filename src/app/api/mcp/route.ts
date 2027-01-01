/* Online MCP server, for AI apps that run in the cloud (Muse desktop and phone, Claude chat).
   Every request needs an access token from this project's Supabase sign-in. */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticate } from "@/lib/serverAuth";
import { createStore } from "@/lib/mcp/store";
import { createMcpServer } from "@/lib/mcp/tools";
import { publicOrigin } from "@/lib/mcp/origin";

export const dynamic = "force-dynamic";

// Servers run in UTC, which would put "today" on the wrong day between midnight and 4 AM in Dubai.
process.env.TZ = process.env.COMMAND_CENTER_TZ || "Asia/Dubai";

export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) {
    const headers: Record<string, string> = {};
    // Tells the AI app where to send the user to sign in.
    if (auth.status === 401) headers["WWW-Authenticate"] = `Bearer resource_metadata="${publicOrigin(req)}/.well-known/oauth-protected-resource/api/mcp"`;
    return Response.json({ jsonrpc: "2.0", error: { code: -32001, message: auth.error }, id: null }, { status: auth.status, headers });
  }
  const { db } = auth;
  const server = createMcpServer(createStore(async () => db));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

// Stateless server: there is no event stream to open and no session to close.
const notAllowed = () => Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }, { status: 405, headers: { Allow: "POST" } });
export async function GET(req: Request) {
  // A signed-out GET still has to point to the sign-in, because some apps probe with GET first.
  return req.headers.has("authorization") ? notAllowed() : POST(req);
}
export const DELETE = notAllowed;
