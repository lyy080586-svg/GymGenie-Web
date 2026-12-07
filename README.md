# GymGenie Web

React 19 with Vite, TypeScript, and Tailwind CSS. This repository contains only the Web application; it does not require the Flutter SDK or the Mobile project.

## Requirements and setup

- Node.js compatible with the Vite version in `package-lock.json` (Node 24 is currently used in the development environment).
- npm.

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Create `.env.local` from `.env.example` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. These are browser-visible client settings. Never place a Supabase service-role key in Web environment variables or client code. The Supabase client and session handling remain Web-specific in `src/lib/supabase.ts`.

Build and preview:

```bash
npm run build
npm run preview
```

## Vercel

Import this repository directly. Use these project settings:

- Root Directory: `./`
- Framework Preset: Vite
- Build Command: `npm run build`
- Output Directory: `dist`
- Install Command: `npm install` (uses the committed `package-lock.json`)

Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel project settings. The existing `vercel.json` rewrite keeps client-side routes working.
