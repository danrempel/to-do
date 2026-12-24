# Todo

A private to-do app for Windows and Android. It is an installable web app (PWA) with end-to-end encryption, local backups and optional Supabase sync.

- Lists, tasks, due dates and times, notes, and attachments of any type (photos, PDFs, documents…), up to 25 MB each. Photos are resized and compressed automatically. Tap a photo to see it full screen, then swipe (or use the arrow buttons or ← →) to go through the task's other photos.
- Drag lists in the sidebar to reorder them: click and drag with a mouse, or press and hold then drag on a phone. The Inbox always stays first.
- **Drag tasks onto the sidebar** (desktop): drop a task on a list to move it there, on My Day to add it to today, or on Important to flag it, with Undo. Dragging one of several picked tasks takes them all.
- **My Day:** pick what you'll work on today, without changing due dates (the button in a task's panel, the selection bar, or the light bulb's suggestions: left over from an earlier My Day, overdue, due today, flagged and coming up). Tasks added there go to the Inbox. My Day starts empty each morning; tasks in it show a small "My Day" mark in other lists.
- **Daily quote:** My Day opens with a short line from a game or anime (Final Fantasy, Persona, Cyberpunk 2077, Clair Obscur: Expedition 33, Dragon Ball Z), a new one each day. Tap it to search the web for the quote; × hides it until tomorrow (with Undo), and the quote button at the top of My Day brings it back; Settings → Appearance turns it off on that device.
- **Notes lists:** for things you refer back to rather than do (Edit list → Notes list). Their items have no checkbox and can't be completed, but can have a date and time to remind you (the reminder offers Snooze, not Done). They stay out of My Day, Today, Upcoming, Important, All tasks and the app badge; the list's own count shows how many notes it holds. Moving a note to another list makes it a task again.
- **All done:** completing the last task in My Day or Today plays a celebration, picked at random and never the same twice in a row: confetti, a suplex from Sabin (Final Fantasy VI), or one of fifteen moves acted out over the finished tasks by characters from your own sprite sheets: Kain's Jump, Rydia's Summon Titan and Cecil's Darkness (Final Fantasy IV), Edgar's Drill, Cyan's Quadra Slam, Setzer's Slots, Shadow's Throw, Locke's Steal and Strago's Aqua Rake (Final Fantasy VI), and Crono's Cyclone, Robo's Shock, Lucca's Flame Toss, Ayla's Triple Kick, Magus's Dark Matter and Crono and Frog's X-Strike (Chrono Trigger). The full sheets are kept in `art/celebrate`, and only the frames used are cut into `public/celebrate`. Settings → Appearance → Celebrations previews each one. Then "All done for today" stays for the rest of the day. With reduced motion turned on, there's no animation, just the message.
- **Select several tasks:** long-press a task (or tap the select button, a ticked box, at the top of a list), then tap tasks to pick them. In a Manual list, hold and let go without moving, since holding and moving drags the task; on a computer you can also Ctrl+click a task to start, Shift+click to pick a range, and Ctrl+A to pick all. The bar at the bottom moves them to another list (handy for emptying the Inbox), changes their date, flags, completes or deletes them, all with one Undo. Back, Escape or the × stops selecting.
- **Swipe on the phone:** swipe a task to the right to complete it, or to the left to move it to another day (Today, Tomorrow, the weekend, Next week, a date you pick, or no date). Both show an Undo message. The row turns green or orange once letting go will act; let go sooner and nothing happens. In Completed, swiping right reopens a task. Start the swipe away from the screen edge, where Android's back gesture takes over.
- **Slide the menu open on the phone:** swipe right on any empty part of a list or on the header, or from just inside the left edge (even over a task), and the menu follows your finger. Swipe left on it, or beside it, to close it. The menu button still works.
- **Quick add understands plain English:** type "Call mom tomorrow 5pm #Family" and the task gets the date, time and list, with the title "Call mom". Chips under the box show what was understood; tap a chip's × to keep those words as plain text instead. It knows:
  - dates: *today*, *tonight*, *tomorrow*, weekdays (*friday*, *next tue*; the same weekday as today means next week), *this weekend*, *next week*, *next month*, *in 3 days*, *in 2 weeks*, *dec 24*, *24 December 2027*, *2027-01-05*
  - times: *5pm*, *5:30 pm*, *17:00*, *noon*, *at 3* (1–7 are taken as afternoon or evening). A time with no date goes on the next time it comes round.
  - lists: *#Family*, *#grocerylist* for "Grocery list", or the start of a name if only one list starts that way
  - a lone *!* flags the task as important
  - repeats: *every day*, *every monday*, *every mon, wed and fri*, *every weekday*, *every other week*, *every 3 months*; *daily*, *weekly*, *monthly* and *yearly* also set a repeat; at the end they leave the title (*Clean dishwasher monthly*), elsewhere they stay (*Monthly budget review*)
  Only the first date, time, list and repeat count, and words like *sat*, *sun* and *wed* are left alone unless they follow *every*. Parsing happens on the device.
- Each list sorts its tasks by **Due date**, **Manual**, **A–Z** or **Z–A** (the toggle under the list's name). In Manual mode you drag tasks into any order, and new tasks appear at the top. A–Z sorts titles the same way as sections do (capitals and accents ignored, 2 before 10, symbols such as `!` first); Z–A is the reverse. Flagged tasks stay on top in every sort. Switching to Manual keeps the current order as the starting point.
- **Sections:** group lists under headings such as Personal and Work (the folder button next to *Lists*). Tap a heading to fold it away; a folded heading shows how many open tasks it holds, and each device remembers which are folded. Drag a list onto a heading or among a section's lists, or pick a section in the list's settings; drag a heading to reorder sections. Each section can sort its lists by hand, A–Z or Z–A (in its settings, the pencil on the heading): A–Z ignores capitals and accents, counts numbers naturally (2 before 10), and puts names starting with symbols such as `!` first; Z–A is the reverse. Your hand-made order is kept for when you switch back. Deleting a section keeps its lists.
- **Stats:** in the menu, what you've finished this week or month: how many (and the change from the period before), a chart per day, the days in a row you've done something, how many dated tasks were done on time, streaks for repeating tasks (doing one a day late still counts), which lists they came from, and the tasks themselves. It's all worked out on the device from your completed tasks.
- **Share a list by link:** the link button at the top of a list makes a read-only link to it. Whoever opens it sees the list's open tasks with their notes, dates and subtasks (not attachments or completed tasks), and it updates as you change the list. The link carries a key made only for that share, after the `#`, which browsers never send to a server: the server keeps only an encrypted copy, and the link opens that list and nothing else. **Turn off link** (or deleting the list) stops it for good. In the menu, shared lists show a small link mark beside their count, and **Shared** lists them all, with their links to copy or turn off. Needs the reminder server (Settings → Notifications, reminders while the app is closed) on at least one device, which keeps the copies. Anyone with the link can read the list, so share it only with people you trust, through a private channel.
- **App icon shortcuts:** long-press the installed app's icon on Android, or right-click it in the Windows taskbar or Start menu, for **New task** (opens the Inbox with the cursor in the add box), **My Day** or **Today**. If the app is locked, it unlocks first and then opens the place.
- **Share to Todo:** share a link, some text, a photo or any file from another app (Android's Share menu, or Share in Edge or Chrome on Windows) and pick **Todo**. A "New task from share" sheet opens with the title and notes filled in and the files attached; choose a list and tap **Add task**. Needs the installed app (see [Install on your devices](#install-on-your-devices)). Shared items stay in memory until you save them, and are then encrypted like everything else.
- **Undo and Trash:** completing or deleting shows a short message with **Undo** (or press Ctrl+Z). Deleted tasks and lists go to the **Trash**, attachments included, where you can restore them or delete them for good. Anything left there for 30 days is deleted automatically.
- **Important:** flag a task from its row or its panel. Flagged tasks go to the top of their list, and the Important view gathers them from every list.
- **Subtasks:** a checklist inside any task. Add several quickly (Enter keeps the box ready; pasting a list adds one per line), drag to reorder, and see progress like "2/5" on the task. A repeating task's subtasks start unchecked each time.
- **Recurring tasks:** every day, every weekday, weekly on chosen days, monthly, yearly, or a custom interval, counted from the due date or from when you complete it. Completing one moves it to its next date and keeps a completed copy (without attachments) in Completed.
- **Search all lists:** the box at the top of the sidebar (or press `/` or Ctrl+K), or the search button in the top bar on a phone. It finds words in task titles, notes and attachment names, ignoring capitals and accents, and shows results grouped by list. Search runs on your device; your searches are never sent or saved.
- **Themes** (Settings → Appearance): System, Light, Dark, Black (true black for phone screens), Lionheart (a late-90s RPG menu look after the owner's mockup in `art/lionheart`: brushed metal windows with small black labels, the VT323 pixel font, SIL OFL, a pointing-hand cursor, a yellow accent and a "done" gauge beside the header), Terra (a 16-bit RPG look in framed windows with eight window styles to pick from, from the owner's own sheet in `art/terra`, a glove cursor, the Final Fantasy 3/6 pixel font by Veylon, CC BY, sized to whole screen pixels so it stays sharp, and Retro's sounds), Epoch (a 16-bit RPG look in textured, framed windows with eight window styles to pick from, the ChronoType pixel font by Caveras, CC BY-NC-SA, a hand cursor and a menu sound when checking and unchecking tasks (`public/themes/epoch/check.wav`), from the owner's own sheets and clip), Parchment (an original strategy-RPG menu look: cream parchment windows framed in dark brown over stone tiles, the Altima pixel font by Caveras, CC BY-NC-SA, a white pointing-hand cursor, a deep blue accent and a "done" gauge), Steel (an original late-90s RPG menu look: brushed steel windows with a thin bevel, a white cursor and a pale cyan accent) or Retro (an original 16-bit RPG look: blue menu windows, a pixel font everywhere, a yellow cursor, a "done" gauge in My Day and Today, and menu sounds when checking and unchecking tasks, from your own recording in `public/themes/retro/`, which Settings → Appearance → Sound turns off), and an accent color. Retro, Parchment, Epoch, Terra and Lionheart have their own pixel fonts, which a switch under the theme turns off to use the usual font; text in them is sized so every font pixel covers whole screen pixels, so it stays sharp at any display scaling. Saved per device. Each theme is described in `THEMES` (`src/lib/theme.ts`); a styled one has its look in `src/themes/`.
- **Menus**: in Edge and Chrome, open dropdowns follow the theme (colors and font; a framed window with the theme's cursor in the 16-bit themes). Other browsers show their own.
- **Version**: the foot of every Settings tab shows the app's version (from `package.json`), the commit it was built from and the build date, so you can check that a device has picked up the latest deploy.
- **List icons:** each list shows an icon in its color; pick one of about 40 in the list's settings (the pencil). The Inbox shows an inbox, other lists a list icon until you choose.
- **List styles:** inside a list, buttons and highlights take the list's color (any color, including custom). Each list can have a background: a pattern drawn from its color, or your own photo with a fade slider. Photos are encrypted and synced like attachments.
- Android's back gesture (or the browser's Back button) returns to the previous screen and closes the menu, dialogs and the photo viewer. It only leaves the app from the first screen.
- Reloading (including pull-to-refresh on a phone) keeps you on the list and task you had open. Opening the app fresh starts on Today.
- Works offline. All data lives on your device first.
- **End-to-end encrypted.** Everything is encrypted on your device with AES-256-GCM before it is stored or synced. The server only ever holds ciphertext.
- Encrypted backup files, automatic folder backups (Chrome or Edge on Windows), and a readable `.zip` export
- **Reminders:** an app badge, and a notification at a task's due time, even while the app is closed (optional, see [Notifications when the app is closed](#notifications-when-the-app-is-closed)). Tapping it opens the task; its **Done** and **Snooze 1 hour** buttons complete it or remind again in an hour (if the app is closed or locked, it opens and does it once unlocked, since only the app can read your tasks).

## Run it locally

```powershell
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests
npm run build     # production build in dist/
```

Without Supabase the app is fully usable as a local-only app ("Local only" in the sidebar).

## How the encryption works

| Thing | Where it lives | Readable by the server? |
|---|---|---|
| **Passphrase** | only in your head | never sent anywhere |
| **Data key** (random 256-bit AES key) | in memory while unlocked; optionally on the device as a non-extractable key ("Stay unlocked") | no |
| **Vault** (the data key, wrapped by your passphrase via PBKDF2-SHA256 600k, and by your recovery key) | device, server, backups | no, it's encrypted |
| **Tasks, lists, notes, image previews** | encrypted records | no, only ids and timestamps are visible |
| **Images** | encrypted blobs | no |

- **Lose your passphrase:** use the recovery key. **Lose both:** the data cannot be recovered, by anyone.
- The **Supabase account password** is separate. It only controls who can download the ciphertext.

## Backups

Settings → **Backups**:

- **Download encrypted backup:** a single `.zip` file holding the encrypted data plus all attachments, still encrypted. Safe to keep in OneDrive, Google Drive or on a USB stick. It opens with your passphrase or recovery key on any device, **with or without Supabase**. Older `.json` backups can still be restored.
- **Automatic backups to a folder** (Chrome or Edge on Windows): pick a folder, for example inside OneDrive. When the app opens and a backup is due, it writes one there and deletes the oldest. Sometimes the browser asks you to confirm folder access, and a banner appears for that.
- **Readable export (.zip):** `todos.md` and `todos.json` plus all attachments, in a folder per task. **Not encrypted.**
- The Backups and Sync tabs show how much attachment storage you use, against Supabase's free 1 GB.
- **Restore:** merges a backup in. The newer version of each item wins.

On Android, download a backup now and then. The app reminds you if it's been more than 7 days.

### Import from Microsoft To Do

Settings → **Backups** → **Import from Microsoft To Do** copies your lists and tasks once, with notes, due dates and reminder times, steps (as subtasks), repeats, the important flag, completed tasks (optional) and attachments (kept as the original files). "Tasks" goes into the Inbox; other lists keep their names. Your tasks go from Microsoft straight to your device and are encrypted there. The sign-in asks only to read tasks, and its token is kept in memory and forgotten afterwards. Microsoft refuses attachments to read-only sign-ins on personal accounts (a Microsoft bug); if that happens, the app offers to sign in again with read-and-write access, which it still only uses to read, or to import without attachments. Running it again skips what was already imported, so an interrupted import can simply be run again.

Microsoft only lets apps you register read your tasks, so it needs a free, one-time app registration. With a personal Microsoft account, this needs a Microsoft directory of your own first; signing up for a free Azure account makes one (it asks for a card to confirm who you are, and isn't charged). Then:

1. In the Microsoft Entra admin center, **App registrations** → **New registration**.
2. Any name; **Supported account types**: *Personal Microsoft accounts only*.
3. **Redirect URI**: *Single-page application (SPA)*, `https://<your app's address>/ms-signin/` (the app shows the exact address; add `http://localhost:5173/ms-signin/` too to try it locally).
4. Copy the **Application (client) ID** into the app. No secret is needed.

Do it on a computer: sign-in opens a pop-up window. Repeats like "the first Monday of the month" become monthly, with a note saying what they were. "My Day" and categories aren't carried over.

## Install on your devices

Open your `workers.dev` address (see [Hosting](#hosting-cloudflare-workers)), then:

- **Windows:** open the site in Edge or Chrome, then ⋯ → *Apps* → *Install this site as an app*. It appears in the Start menu.
- **Android:** open the site in Chrome, then ⋮ → *Add to Home screen* / *Install app*.

If the app was installed before Share to Todo or the icon shortcuts were added and they don't appear, give it a day for the browser to pick up the change, or uninstall and install the app again (your data stays in the browser, or comes back from sync or a backup).

---

## Set up Supabase sync (~10 minutes)

1. Create a free account at <https://supabase.com> and a **New project**. Pick a region near you and save the database password somewhere. The app never uses it.
2. **SQL Editor** → New query → paste all of [`supabase/schema.sql`](supabase/schema.sql) → **Run**. It is safe to run again whenever the file changes.
3. **Authentication → Sign In / Providers → Email:** turn **off** "Confirm email". It's simplest for a single user. Or leave it on and set **Authentication → URL Configuration → Site URL** to your app's address.
4. Copy the **Project URL** and the **publishable key** (`sb_publishable_...`). The quickest way is the **Connect** button at the top of the project dashboard. They are also under **Project Settings → Data API** (URL) and **Project Settings → API Keys** (key). The legacy **anon** key (`eyJ...`, on the *Legacy API Keys* tab) works too. **Never** use the secret or service_role key: it bypasses all security rules.
5. On your **first device**, set up the app with **Start fresh**. Then **Settings → Sync** → paste the URL and key → Save → enter an email and password → **Create account**. (The welcome screen's *Connect to my account* can only sign in to an account that already exists.)
6. **Lock down sign-ups:** **Authentication → Sign In / Providers** → turn **off** "Allow new users to sign up". Now nobody else can create an account on your project.
7. On your **second device**: open the app → **Connect to my account** → same URL and key → sign in → enter your **encryption passphrase**.

If you used the app on two devices *before* connecting sync, the second device asks for the first device's passphrase and merges its data in.

**If sync shows "permission denied for table …":** your database is missing the table grants. Run the latest [`supabase/schema.sql`](supabase/schema.sql) again (step 2), then click **Sync now**.

Optionally, instead of pasting the URL and key on each device, put them in `.env.local` before building. This writes them into the public website, so see [Making it yours only](#making-it-yours-only), step 2, first:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

(The variable keeps its old name, but takes the publishable key or the legacy anon key.) This key is designed to be public. Row Level Security plus your login protect the data, and the data is encrypted anyway.

### Keep the free project from pausing

Free Supabase projects pause after about 7 days without activity. Your data is kept, and you click "Restore" in the dashboard to bring it back. Regular use of the app prevents this. As a safety net, [`.github/workflows/keepalive.yml`](.github/workflows/keepalive.yml) pings the database every 3 days:

1. The project is already on GitHub.
2. Repo → **Settings → Secrets and variables → Actions** → add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (the same publishable key the app uses).
3. **Actions** tab → *Supabase keep-alive* → **Run workflow** once to check it works.

### If Supabase ever goes away

Nothing is lost. Every device has a full local copy, and you have backup files. All server code is in `src/lib/sync.ts`, which only stores and retrieves opaque encrypted records. To move to another back end (self-hosted Supabase, another Postgres host, PocketBase…), only that file changes. Then sign in and the devices upload their data again.

## Hosting: Cloudflare Workers

The app is deployed as a **Cloudflare Worker with static assets**, set up in `wrangler.jsonc`. Cloudflare serves the built files in `dist/` directly; serving static files is free with no request limit. The only code that runs on Cloudflare is the small reminder server in `worker/index.ts`, which answers requests under `/api/` (see [Notifications when the app is closed](#notifications-when-the-app-is-closed)).

**Setting up your own copy:** Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository**, pick your copy of this repo, and use the build settings below. The Worker's name in Cloudflare must match `name` in `wrangler.jsonc` (`todo-app-native`): keep it, or change both to the same new name. Nothing in the code points at a particular Cloudflare or Supabase account: the Supabase details are entered on each device, the reminder server is reached at the app's own address, and `PUSH_SECRET` is set per Worker.

**How it's set up:**

- The Worker is connected to this GitHub repo. **Every push to `master` builds and deploys automatically.** Watch progress under the Worker's **Deployments** tab.
- **Address:** `https://<worker-name>.<your-subdomain>.workers.dev`, switched on under **Settings → Domains & Routes → workers.dev**.
- **Preview URLs:** keep them **off** (same settings page). Otherwise every deployment gets its own extra public address.
- **Build settings** (Settings → Build): build command `npm run build`, deploy command `npx wrangler deploy`. If you ever use the `VITE_SUPABASE_*` variables, add them as **build variables** there. Read [Making it yours only](#making-it-yours-only), step 2, first.
- `public/_headers` adds a strict Content-Security-Policy and other security headers. Workers static assets supports this file.

**Deploying a change:** commit, then `git push`. That's all.

**Custom domain (optional):** Settings → Domains & Routes → Add → Custom domain. This needs a domain managed by Cloudflare.

**Deploying from your own PC** (rarely needed): `npm run build`, then `npx wrangler deploy`. The `name` in `wrangler.jsonc` must match the Worker's name in Cloudflare.

**Running the Worker locally** (to work on the reminder server): put `PUSH_SECRET=<any 16+ characters>` in a `.dev.vars` file (it is git-ignored), run `npm run build`, then `npx wrangler dev`. It serves the app and the API at http://localhost:8787, with its own local storage in `.wrangler/`.

> **Workers vs Pages:** Cloudflare Pages is the older "host a website" product. Workers can now do the same and is where Cloudflare is putting its effort. For this app they behave identically.

## Notifications when the app is closed

Browsers only show notifications from a closed web app when a server sends them. This app's server is the Cloudflare Worker that already hosts it.

**What stays private:** each device encrypts every reminder for the receiving browser (standard Web Push encryption) before sending it to the server. The server and the push service that delivers it (Google's, for Chrome and Android) only see encrypted messages. **What the server learns:** when your reminders are due, how many there are, and your devices' push addresses. Never task titles, notes or anything else.

**Cost:** free. It uses a Durable Object (Cloudflare's storage for Workers) that sets an alarm for the next reminder, well inside the free plan.

**Setup (once):**

1. On one device: Settings → Reminders → **When the app is closed** → **Make a new server key**. Copy the key.
2. Cloudflare dashboard → **Workers & Pages** → your Worker (`todo-app-native` unless you renamed it) → **Settings** → **Variables and Secrets** → **Add**: type **Secret**, name `PUSH_SECRET`, value: the key. Deploy.
3. Back in the app, press **Turn on** and allow notifications. Try **Send a test notification**, then close the app: it should arrive within about 10 seconds.
4. On your other devices: enter the same key (shown under **Show the server key** on the first device) and press **Turn on**.

Reminders are sent for tasks with a due date **and** a time, at that time. Every device that has turned this on gets them, whichever device set the reminder. Turning it off on a device removes that device from the server.

The key lets someone schedule notifications to your devices and see when reminders are due, so keep it private. To change it, set a new `PUSH_SECRET` in Cloudflare and enter the new key on each device.

## Making it yours only

The encryption already keeps your *data* private. These steps keep everything else private too.

### 1. Turn off sign-ups in Supabase (most important)

Covered in step 6 of the Supabase setup: **Authentication → Sign In / Providers** → turn **off** "Allow new users to sign up" once your own account exists. Then nobody else can create an account on your project or use its storage.

### 2. Keep your Supabase details out of the public site

Enter the Supabase URL and publishable key in **Settings → Sync** on each device, rather than in `.env.local`. The deployed website then contains no trace of your Supabase project, so strangers who open it don't even learn its address. Only use `.env.local` if you also put Cloudflare Access in front of the site.

### 3. Optional: put a login in front of the whole site (Cloudflare Access)

Without this, anyone with the URL can *open* the app. That's harmless: they get an empty app that stores data only in their own browser, and they can't reach your data or your Supabase project. To stop strangers loading it at all:

1. Cloudflare dashboard → **Zero Trust** (free for up to 50 users; choose the Free plan when asked).
2. **Access → Applications → Add an application → Self-hosted**.
3. Application domain: your site, `<worker-name>.<your-subdomain>.workers.dev`, plus any custom domain you've added. Keep **Preview URLs** turned off on the Worker, so there are no extra addresses left unprotected.

   Shortcut: if the Worker's **Settings → Domains & Routes → workers.dev** row offers to enable Cloudflare Access, that creates this application for you. You still need to check that the policy allows only your email (step 5).
4. **Session duration:** something long, like 1 month, so you're rarely asked to log in.
5. Add a policy: **Action** Allow, **Include** Emails → your email address.
6. **Login method:** One-time PIN. Cloudflare emails you a code. No extra account needed.

Visitors now have to enter a code sent to your email before the page loads. That includes people you send a shared-list link to, so shared links only work without Access (or with a bypass rule for `/shared` and `/api/share/*`). The installed app still opens offline from its cache. When your Access session runs out, you'll be asked for a new code the next time you're online.

### 4. Turn on two-factor authentication for your accounts

Whoever controls these accounts could change your project's settings, or change the app's code to capture your passphrase. That's the one real way to attack an end-to-end encrypted app. Enable 2FA on:

- **Supabase:** Account → Security
- **Cloudflare:** My Profile → Authentication
- **GitHub** (if you use the keep-alive job or Git-based deploys): Settings → Password and authentication

Use an authenticator app rather than SMS where you can.

### 5. Protect your devices

- "Stay unlocked on this device" means anyone using your unlocked phone or PC can open the app. Keep a screen lock (PIN, fingerprint, Windows Hello) on both.
- On a shared or borrowed computer, don't tick "Stay unlocked". When you're done, use **Settings → Security → Lock now**.
- Lost a device? If it was locked, or not set to stay unlocked, its data is useless to the finder without your passphrase. If it was set to stay unlocked, cut off its access to new data:
  1. **Change your Supabase account password** from another device.
  2. Supabase dashboard → **Authentication → Users** → your user → sign out all sessions.
  3. Sign in again on your remaining devices.

  Data already on the lost device stays readable to whoever can unlock that device. Changing your *encryption* passphrase doesn't help here, because the device holds the data key itself, which a passphrase change doesn't replace. This is why the device screen lock matters.

| Threat | Protection |
|---|---|
| Someone reading your tasks on the server | End-to-end encryption (built in) |
| Strangers using your Supabase project | Sign-ups off (step 1) |
| Strangers finding your Supabase project | Details entered per device, not built into the site (step 2) |
| Strangers loading the website | Cloudflare Access (step 3, optional) |
| Someone taking over your service accounts | Two-factor authentication (step 4) |
| Someone picking up your unlocked device | Screen lock, "Lock now" (step 5) |

## Project layout

```
src/lib/crypto.ts   encryption, vault, recovery key
src/lib/store.ts    in-memory decrypted data + encrypted local writes (IndexedDB)
src/lib/vault.ts    create / unlock / lock / change passphrase / merge vaults
src/lib/sync.ts     optional Supabase sync (records, images, vault)
src/lib/backupFormat.ts  backup file format (.zip, reads old .json)
src/lib/backup.ts   encrypted backups, folder backups, readable export, restore
src/lib/attachments.ts  attach any file; photos are resized + compressed; open/download
src/lib/notify.ts   badge + due-time notifications while the app is open
src/lib/push.ts     notifications while the app is closed (device side)
src/lib/webpush.ts  Web Push message encryption (RFC 8291)
src/lib/mstodo*.ts, msgraph.ts  import from Microsoft To Do
worker/index.ts     Cloudflare Worker: reminder server (Durable Object + alarm)
public/push-sw.js   shows pushed notifications (loaded by the service worker)
src/components/     UI
supabase/schema.sql database tables, security policies, storage bucket
```
