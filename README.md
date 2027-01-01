This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:
s
```bash
npm run dev
# or
yarn dev
# orss
pnpm dev ss
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## How a day works

- **Today** holds up to 3 open tasks that you pick from **Later** with the ↑ button. Nothing is picked for you.
- **Later** is every other open task. It stays closed until you open it.
- **Done For Today** moves unfinished tasks to the next day's Later. If you forget, they move by themselves when the next day starts. Finished tasks stay on the day they were finished.
- Click a circle to change status (not started, doing, done). Click text to edit it.
- Each priority can hold a list of sub categories. Employees set to inactive are no longer offered when assigning.
- **Progress** shows tasks finished per day, movement on goals, and what has waited longest.

The rules live in `src/lib/today.ts` and `src/lib/progress.ts`. Claude and Muse use the same rules: send `today: true` or `today: false` on a task.

## MCP server (Claude and Muse)

`mcp/server.mts` lets an AI app read and edit the Command Center. It runs on this Mac over stdio, so the web app does not need to be running.

1. Sign in once: `npm run mcp:login`. The password is not stored; the session is kept in `~/.config/command-center-mcp/session.json`, readable only by your user.
2. Register it, using absolute paths:

   ```
   muse mcp add command-center --user -- <node> --import <repo>/node_modules/tsx/dist/loader.mjs <repo>/mcp/server.mts
   claude mcp add --scope user command-center -- <node> --import <repo>/node_modules/tsx/dist/loader.mjs <repo>/mcp/server.mts
   ```

### Online connection (Muse desktop and phone, Claude chat)

Apps that run in the cloud can't reach this Mac. They use `https://commandcenter.devmatesolutions.com/api/mcp` and sign in through Supabase (OAuth 2.1); `/oauth/consent` is the page where you allow or refuse an app.

Needed once in the Supabase dashboard:

1. **Authentication → URL Configuration**: Site URL `https://commandcenter.devmatesolutions.com`
2. **Authentication → OAuth Server**: enabled, authorization path `/oauth/consent`, dynamic client registration on
3. Keep "Allow new users to sign up" off: any account in the project can read and edit everything

Then add that address as a custom connector in the app. "Today" follows `COMMAND_CENTER_TZ` (default `Asia/Dubai`).

Both versions share the code in `src/lib/mcp`. The undo copy is kept in `app_state` row 2.

Tools: `get_dashboard`, `search`, `add_items`, `update_item`, `add_note`, `delete_item`, `undo_last_change`. Saves use the same revision check as the web app, so an open tab is not overwritten. To disconnect the Mac version, delete the session file.
