# Golf Shot Tracker

A standalone golf shot-tracking app. Fast tap-based shot entry, auto-scored
scorecards, club/putting/FIR/GIR statistics, an auto-generated "problem
areas" breakdown, and progress trends — all backed by a Google Sheet you own.

Every save writes to your Sheet; every load reads from it. You can also open
the spreadsheet directly any time to browse, filter, or pivot your raw data.

This is built as a single-user app: one Google Sheet = one golfer's data.

---

## 1. Create the Google Sheet

1. Go to [sheets.google.com](https://sheets.google.com) and create a new,
   blank spreadsheet. Name it whatever you like (e.g. "Golf Tracker Data").
2. Copy its ID out of the URL:
   `https://docs.google.com/spreadsheets/d/`**`THIS_PART`**`/edit`
3. Leave it empty — the app creates its own tabs (Courses, Rounds, Holes,
   Shots, Settings) and headers automatically the first time it runs.

## 2. Create a Google Cloud service account

This lets the app read/write your Sheet without you having to log in every
time.

1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and
   create a new project (or use an existing one).
2. In **APIs & Services → Library**, search for **Google Sheets API** and
   click **Enable**.
3. Go to **APIs & Services → Credentials → Create Credentials → Service
   account**. Give it any name (e.g. `golf-tracker`). You don't need to grant
   it any project-level roles.
4. Open the service account you just created → **Keys** tab → **Add Key →
   Create new key → JSON**. This downloads a `.json` file — keep it private,
   it's effectively a password.
5. Open that JSON file. You need two values from it:
   - `client_email` → this is your `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `private_key` → this is your `GOOGLE_PRIVATE_KEY`

## 3. Share the Sheet with the service account

Back in your Google Sheet, click **Share**, and share it with the
`client_email` address from step 2 (it looks like
`golf-tracker@your-project.iam.gserviceaccount.com`). Give it **Editor**
access. This is the step people most often forget — without it the app can't
read or write anything.

## 4. Configure environment variables

```bash
cp .env.local.example .env.local
```

Open `.env.local` and fill in:

```
GOOGLE_SERVICE_ACCOUNT_EMAIL=golf-tracker@your-project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEvQ...\n-----END PRIVATE KEY-----\n"
GOOGLE_SHEET_ID=1a2B3cDeFgHiJkLmNoPqRsTuVwXyZ...
```

Paste the `private_key` value exactly as it appears in the JSON file
(including the `\n` characters and the surrounding quotes).

## 5. Run it locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Add a course under the
**Courses** tab, then **Start a round** under **Play**.

## 6. Deploy it so you can use it on the course

The easiest option is [Vercel](https://vercel.com) (built by the same team
as Next.js, free for personal projects):

1. Push this folder to a new GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new), import that repo.
3. In the project's **Environment Variables** settings, add the same three
   variables from your `.env.local`.
4. Deploy. Vercel gives you a URL like `golf-tracker.vercel.app`.
5. On your phone, open that URL in your browser and **add it to your home
   screen** (Safari: Share → Add to Home Screen; Chrome: menu → Add to Home
   screen). It'll then open full-screen like a normal app icon, and works
   over your phone's data connection so you're not tied to Wi-Fi.

Any other Node hosting works too (Render, Railway, your own server) — just
set the same three environment variables.

## Notes & limitations

- **No live course database.** There's no internet course-data API wired
  in. You add each course's pars, stroke indexes, and tee yardages once,
  manually, and it's saved for every future round. GPS is only used to tag
  a course's coordinates and sort your saved list by distance.
- **Single user.** The app reads/writes one Google Sheet, shared with one
  service account. If you want a second person to have their own separate
  data, give them their own copy of this app pointed at their own Sheet.
- **Saving is debounced**, not instant — the app waits ~0.7s after you stop
  making changes before writing to Sheets, so rapid edits (like typing
  yardages) don't spam the API. You'll see a small "Saving… / Saved to
  Sheets" indicator in the top bar.
- **Editing the Sheet directly** works for browsing/analysis, but be careful
  editing the `holesJson` / `teesJson` columns on the Courses tab by hand —
  they're structured JSON and a typo there will break that course until
  it's fixed or re-saved from the app.
