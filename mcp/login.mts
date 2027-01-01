/* One-time sign-in for the MCP server: npm run mcp:login. The password is sent to Supabase only and never stored. */
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { signIn, store } from "./db.mjs";

let hide = false;
const output = new Writable({ write(c, _e, cb) { if (!hide) process.stdout.write(c); cb(); } });
const rl = createInterface({ input: process.stdin, output, terminal: true });
const email = (await rl.question("Command Center email: ")).trim();
process.stdout.write("Password (hidden): ");
hide = true;
const password = await rl.question("");
hide = false;
rl.close();
try {
  await signIn(email, password);
  await store.load();
} catch (e) {
  console.error(`\nSign-in failed: ${(e as Error).message}`);
  process.exit(1);
}
console.log("\nSigned in. Claude and Muse can now use your Command Center.");
process.exit(0);
