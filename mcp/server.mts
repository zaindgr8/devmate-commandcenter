/* Command Center MCP server for apps on this Mac (stdio). See "MCP server" in README.md. */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcpServer } from "../src/lib/mcp/tools";
import { store } from "./db.mjs";

await createMcpServer(store).connect(new StdioServerTransport());
