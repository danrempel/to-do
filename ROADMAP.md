# Roadmap

Feature ideas for the app. ★ marks the owner's current top picks. When a feature ships, move it to **Done** in the same commit. Anything that would need the server to read task content must be discussed first (see CLAUDE.md).

## Next up (suggested order)

1. ★ **Fingerprint / Windows Hello unlock:** passkey-based unlock (the WebAuthn PRF extension) as an alternative to typing the passphrase. The passphrase and recovery key keep working. Needs a careful crypto design.

## Ideas

### Everyday task handling
- **Duplicate a task, or save it as a template**, for checklists you reuse.
- **Hide until a date (start date):** tasks you can't act on yet stay out of the lists until a chosen day.
- **Tags across lists:** `@errands`, `@calls` from quick add, and a tag view gathering them from every list.
- **Saved filters ("smart lists"):** e.g. flagged + due this week + Work, pinned in the sidebar, worked out on the device.
- **Turn a subtask into its own task**, and paste a list into notes to make subtasks.
- **Focus timer:** a 25-minute timer on a task; mark it done or keep going when it ends.

### Staying on top of things
- **Morning summary notification** at a chosen time ("4 tasks today, 1 overdue"), encrypted on the device like reminders.

### Sharing (still private)
- **Shared lists others can edit:** the next step after read-only links.

### Importing
- **Import from Google Tasks or Todoist**, like the Microsoft To Do import.

### Safety
- **Auto-lock after inactivity** (for example 15 minutes).

### Android and Windows
- **Windows widget:** a "Today: 4 tasks" widget on the Windows 11 widget board (Edge only; a count only, since widget content isn't encrypted).

### Planning and overview
- **Calendar / week view:** tasks laid out by day, drag between days.
- **Export due dates to a calendar** as an `.ics` file made on the device.

### Desktop
- **Keyboard shortcuts:** `n` new task, arrows to move, `x` complete, `e` edit.

### Behind the scenes (maybe, not needed)
- **Sync through Cloudflare instead of Supabase** (discussed 2026-12-20; only worth it if Supabase becomes a bother). Records in a Durable Object or D1, attachments in R2, served by the Worker that already hosts the app and reminders. Gains: one provider, and a much smaller app without supabase-js. Costs: our own access check (a per-device sync key, like the reminder key), new `/api/sync` endpoints, and rewriting the transport in `sync.ts`; merging stays the same. Privacy is unchanged: the server still sees only encrypted records. Moving over is easy, since every device holds a full copy to upload.

## Needs a privacy decision first

- **Letting Claude manage tasks** (discussed 2026-12-19, on hold). Preferred options: a local MCP server on the PC that holds the key, and/or an add-only "drop box" using public-key encryption so a connector can add tasks but never read them. Avoid a hosted service holding the key.

## Done

- Lionheart theme: a late-90s RPG menu look after the owner's mockup (`art/lionheart`): brushed metal windows with small black labels, the menu split into search, views, lists and sync windows, the done gauge beside the header on wide screens, due dates at the right edge, a pointing hand on the task list and the VT323 pixel font.
- Three Final Fantasy IV moves for "All done" from the owner's sheets: Kain's Jump (he leaps off the screen and dives onto the list lance first), Rydia's Summon Titan (Titan rises and pounds the list until it cracks open) and Cecil's Darkness (a wave of darkness rolls over the list, at a cost to his own HP).
- Two Chrono Trigger moves for "All done" from the owner's sheets: Ayla's Triple Kick (three kicks with Final Fantasy VI's starbursts, then a spin) and Magus's Dark Matter (orbs, a starfield and a turning triangle the tasks dissolve into).
- Two more sprite moves for "All done", from the owner's Final Fantasy VI sheets: Locke's Steal (he snatches each task: "Stole 3 tasks!") and Strago's Aqua Rake (bubbles rise, then a flood washes the list away).
- Stats view: completions this week or month (with the change from the last), a chart per day or week, days in a row with something done, the share of dated tasks done on time, streaks for repeating tasks (one day of grace), completions by list and the tasks finished, by day. The 16-bit themes draw it in windows with chunky bars.
- Shared lists at a glance: a link mark beside each shared list in the menu, and a Shared view listing them with Copy link and Turn off.
- Share a list by link: a read-only copy of its open tasks, encrypted with a key made for that share alone and carried in the link's `#` part, kept on the reminder server and updated as the list changes. Turning the link off, or deleting the list, stops it for good.
- App icon shortcuts: long-press the icon on Android, or right-click it in the Windows taskbar or Start, for New task (the Inbox, ready to type), My Day or Today.
- Themed dropdowns: open menus take the theme's colors and font, and in the 16-bit themes become windows with the theme's cursor (Edge and Chrome; other browsers keep system menus).
- Drag tasks onto the sidebar on desktop: onto a list to move them, My Day to add them, Important to flag them; picked tasks travel together. The task panel's List menu is grouped by section: the Inbox and lists in no section first, then sections A–Z, each with its lists A–Z.
- Epoch uses ChronoType by Caveras (CC BY-NC-SA) in place of the font traced from the owner's sheet, with the same sharp pixel sizing.
- Sharp pixel fonts in Retro, Parchment and Epoch too: text sizes snapped to the screen's pixel density, as in Terra.
- Versioning: semantic version in package.json, starting at 1.0.0, shown at the foot of Settings with the commit and build date.
- Terra theme: a 16-bit RPG look with window art cut from the owner's own sheet (`art/terra/build.mjs`): eight window styles (Classic, Iron, Marble, Oak, Granite, Earth, Forest, Moogle) chosen per device, a glove cursor, a pale gold accent, Retro's gauge and sounds, and the Final Fantasy 3/6 pixel font by Veylon (CC BY 3.0), at text sizes snapped to the screen's pixel density so every font pixel stays sharp.
- Epoch theme: a 16-bit RPG look with window art and a pixel font cut from the owner's own sheets (`art/epoch/build.mjs`), a hand cursor, a gold accent and gauge, and eight window styles (Slate, Bronze, Indigo, Stone, Forest, Wood, Night, Crimson) chosen per device in Settings. Its own menu sound for checking and unchecking tasks.
- A switch under Settings → Appearance → Theme to use the app's usual font instead of a theme's own (Retro, Parchment), per device.
- Parchment theme: an original strategy-RPG menu look (cream parchment windows framed in dark brown over stone tiles, the Altima pixel font, a white pointing-hand cursor, a deep blue accent and a green progress gauge). The theme picker in Settings now wraps onto a second row on phones.
- Steel theme: an original look after late-90s RPG menus (brushed steel windows with a thin bevel, a white cursor, a pale cyan accent and the progress gauge).
- Preview any "All done" celebration from Settings → Appearance → Celebrations.
- Sprite moves for "All done" from the owner's Final Fantasy VI and Chrono Trigger sheets: Edgar's Drill, Cyan's Quadra Slam, Setzer's Slots, Shadow's Throw, Crono's Cyclone, Robo's Shock, Lucca's Flame Toss and the X-Strike. The energy beam and calling card were retired.
- Themed scrollbars on Windows: a slim rounded handle in the accent color, near-black in Black, and a chunky pixel bar with arrows in Retro.
- Retro theme menu sounds for checking and unchecking tasks (the owner's own clips), with a switch to turn them off.
- Retro theme: an original 16-bit RPG look (blue menu windows, the Press Start 2P pixel font everywhere, a yellow cursor and a progress gauge in My Day and Today).
- More "All done" celebrations, picked at random: an energy beam (Dragon Ball Z), Sabin's suplex (Final Fantasy VI, from the owner's sprite sheet) and a calling card (Persona 5), besides confetti.
- Daily quote in My Day: a line from a JRPG, anime or game, a new one each day, with × to hide it until tomorrow and a switch in Settings → Appearance.
- Notes lists: items can't be completed (no checkbox), keep an optional reminder, and stay out of the to-do views and the badge.
- Slide the menu drawer open and closed with a finger on the phone: from empty space, the header or near the left edge; left to close.
- "All done" moment: completing the last task in My Day or Today celebrates with confetti (none with reduced motion) and an "All done for today" view.
- Done and Snooze 1 hour buttons on reminder notifications. The app carries them out (the service worker can't decrypt), so a press while the app is closed opens it, and a press while it's locked waits for unlock.
- My Day: pick tasks for today without changing their due dates; it starts empty each morning. Suggestions from an earlier My Day, overdue, due today, flagged and coming up; add from the task panel or the selection bar.
- Select several tasks (the select button in a list's header, or Ctrl+click / Shift+click on desktop) to move them to another list, change their date, flag, complete or delete them together, with one Undo.
- Swipe gestures on the phone: swipe a task right to complete it (or reopen a completed one), left to reschedule (Today / Tomorrow / weekend / Next week / Pick a date / Remove date), both with Undo.
- Natural-language quick add: "Call mom tomorrow 5pm #Family !" sets the date, time, list, flag and repeats, shown as chips that can be turned back into text. Parsed on the device.
- Swipe between a task's photos in the photo viewer (also arrow buttons and arrow keys, with a "2 / 5" counter).
- Sort a list's tasks A–Z or Z–A by title, besides by due date or by hand.
- List icons: about 40 line icons to choose from per list, drawn in the list's color (kept visible in light and dark).
- Sidebar sections (e.g. Personal and Work): fold away with a count, drag lists in and out, reorder sections, sort a section's lists manually, A–Z or Z–A, folded state per device.
- Import from Microsoft To Do (one-time, straight from Microsoft Graph to the device; lists, notes, due dates and times, steps, repeats, flags, completed tasks and original attachments; safe to rerun).
- Share to Todo: the installed app is a share target, so links, text, photos and files shared from other apps open a prefilled "New task" sheet (handed over in memory only; files are encrypted as attachments when saved).
- Undo (after completing or deleting, also Ctrl+Z) and a Trash for tasks and lists, emptied automatically after 30 days.
- Notifications while the app is closed (agreed 2026-12-19): Web Push from a Cloudflare Durable Object; messages encrypted on the device, the server only learns reminder times.
- Important flag (on the row or in the task panel; flagged tasks go to the top of their list) and an Important view with a count; adding a task there flags it.
- Subtasks (checklist inside a task: quick entry, paste a list, drag to reorder, progress on the row, reset on repeat, searchable).
- Recurring tasks (presets, custom intervals and weekdays, from due date or completion; completed copies kept for history).
- Search across all lists (titles, notes, attachment names); the search text is never stored.
- Themes (System / Light / Dark / Black / Retro, accent color), per-list colors and backgrounds, status and title bar colors.
- Android back gesture; keeping your place across pull-to-refresh.
- Drag to reorder lists; manual task order per list.
- Attachments of any type (25 MB); encrypted `.zip` backups, folder auto-backups, readable export.
- End-to-end encrypted, local-first PWA with optional Supabase sync.
