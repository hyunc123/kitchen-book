# 🥣 Kitchen Book

A cozy, phone-first recipe book and grocery list builder. It's one HTML file with no frameworks and no build step. Your recipes, photos, tags and notes are stored on your device (in IndexedDB), and the app works offline. Optional encrypted **sync** (`api/sync.js`) keeps your phone and computer in step. A small optional **link reader** (`api/import.js`) fetches recipes from links you paste when the app is hosted on Vercel.

```
kitchen-book/
├── index.html            ← the whole app
├── api/import.js         ← link reader (runs on Vercel; reads blog recipes + TikTok captions)
├── api/sync.js           ← encrypted sync between devices (Vercel + free Upstash storage)
├── manifest.json         ← lets it install to your Home Screen
├── sw.js                 ← makes it open offline
├── dev-server.js         ← run everything on your own computer (optional)
├── icon.svg / icon-192.png / icon-512.png / apple-touch-icon.png
└── README.md
```

---

## Option A: Host it free on Vercel (recommended; links get read automatically)

You get a permanent `https://` link you can open on your phone and install like an app, and pasted links (blogs, TikTok) are read for you.

**Step 1: Put the files on GitHub**
1. Create a free account at **github.com** (if you don't have one).
2. Click **+ → New repository**. Name it `kitchen-book`. **Private** is fine. Click **Create repository**.
3. On the new repo page, click **"uploading an existing file"**. Unzip `kitchen-book.zip` and drag **everything inside the `kitchen-book` folder** onto the page, **including the `api` folder**. Click **Commit changes**.
   Check that the repo shows `index.html` and `api/import.js` at the top level, not inside another `kitchen-book` folder.

**Step 2: Deploy on Vercel**
1. Go to **vercel.com** and sign up with **Continue with GitHub** (the free *Hobby* plan).
2. Click **Add New… → Project**, then click **Import** next to `kitchen-book`. If it isn't listed, click *Adjust GitHub App Permissions* and give Vercel access to the repo.
3. Leave every setting as it is (Framework Preset: **Other**, no build command) and click **Deploy**.
4. After about a minute you'll get a link like `https://kitchen-book-yourname.vercel.app`. That's your app.
5. To test the link reader, open the app, go to **Add Recipe**, paste a recipe blog link, and tap **Sort it into a recipe**.

**Link reader not working?** Open `https://<your-app>.vercel.app/api/import?url=https://www.justonecookbook.com/oyakodon/`.
- **404: NOT_FOUND** means `api/import.js` isn't in the deployment. In GitHub, check for an `api` folder right next to `index.html`. If it's missing, add it with **Add file → Create new file**: type `api/import.js` as the name (the slash makes the folder), paste in the contents of `import.js`, and commit. Also check Vercel → *Settings → Build and Deployment → Root Directory*. It should be empty (or point at the folder that holds both `index.html` and `api`).
- **Text starting with `{"kind":`** means it works.

**Use your main address.** Open the app from the short **production** address shown under *Domains* on your Vercel project page. Addresses with a random code (`kitchen-book-abc123xyz-you.vercel.app`) are frozen snapshots of one deployment: they never update and may ask you to sign in to Vercel.

**Later updates:** upload changed files to the GitHub repo and Vercel redeploys automatically within a minute.

> **Privacy:** the link reader only receives the link you paste. It fetches that public page, picks out the recipe and sends it back. It stores nothing and can't read your recipes, which stay on your phone. Like any public web address, someone who knew your app's URL could also use your link reader, but it can only read public pages.

## Option B: GitHub Pages (simpler, but no link reading)

GitHub Pages can only host plain files, so `api/import.js` doesn't run there. Everything else works, and pasted links are just saved as the source (paste the recipe text too).
Follow Step 1 above, but make the repo **Public**. Then go to **Settings → Pages** and set **Source: Deploy from a branch**, **Branch: `main` / `(root)`**, then **Save**. Your link appears after about a minute: `https://<your-username>.github.io/kitchen-book/`.

---

## Install it on your phone ("Add to Home Screen")

**iPhone (Safari only):**
1. Open your link in **Safari**.
2. Tap the **Share** button (the square with an up arrow).
3. Scroll down, tap **Add to Home Screen**, then tap **Add**.
4. Open Kitchen Book from the new icon. It runs full-screen like a native app.

> ⚠️ On iPhone, **please install it**. Safari can clear stored data from websites you haven't visited in a few weeks. Apps added to the Home Screen are protected from that.

**Android (Chrome):**
1. Open your link in **Chrome**.
2. Tap the **⋮** menu → **Install app** (or **Add to Home screen**).

---

## Option C: Run it on your computer and open it over Wi-Fi

Good for trying it out. Your phone and computer must be on the **same Wi-Fi**. You need **Node.js** (free from nodejs.org, version 18 or newer).

1. Open Terminal (Mac) or PowerShell (Windows) in the `kitchen-book` folder.
2. Start the app (link reader included):

```bash
node dev-server.js
```

3. On your computer, open `http://localhost:8000`.
4. To use it on your phone, find your computer's local IP address:
   - **Mac:** System Settings → Wi-Fi → Details → *IP address* (e.g. `192.168.1.23`)
   - **Windows:** run `ipconfig` and look for *IPv4 Address*

   Then open `http://192.168.1.23:8000` on your phone (use your own IP).

Limits of this option: it only works while your computer is on and the server is running. Plain `http://` addresses also can't fully install or work offline on iPhone, and the data saved on your phone is tied to that exact address. For everyday use, go with Option A.

---

## Using it

- **Add Recipe** → paste a TikTok caption or transcript, a blog recipe, or your own notes. Tap **Sort it into a recipe**, check the fields, add a photo, then **Save**.
  - **Paste just a link** (when hosted on Vercel) and the link reader fills everything in:
    - **Recipe blogs:** title, times, servings, ingredients, steps and the dish photo. Most recipe sites include hidden, machine-readable recipe data, which is what gets read.
    - **TikTok:** the video's caption and cover photo. If the creator put the recipe only in the video or the comments, you'll need to add it by hand.
    - **Won't work:** Instagram (it doesn't allow this), paywalled sites, and the few sites that block automatic reading. For those, paste the recipe text instead. The app tells you when this happens.
    - Without the link reader (GitHub Pages, or offline), a pasted link is saved as the *Source Link* and the title is guessed from the address.
  - Ingredients go one per line. A line ending in `:` (like `For the sauce:`) becomes a section header. The preview under the box shows how each line was read (amount · unit · ingredient).
- **Tags:** tap to toggle. Type a new name and tap **Add** to create a custom tag. Manage colors and names in **Settings** (the ⚙ slider icon).
- **Recipe page:** − / + changes the servings one at a time (2 → 3 → 4…). Every amount scales, including numbers in the step text ("add 2 cups rice" → "add 4 cups rice"). Units switch to the friendliest size (8 tbsp → ½ cup, 3 tsp → 1 tbsp, 24 oz → 1½ lb), and changed amounts are highlighted. Times, temperatures and pan sizes never change. Tap **Reset** to go back to the original. If you tap **Add to grocery list** while scaled, the list uses the scaled amounts.
- Also on the recipe page: tap ingredients and steps to tick them off as you cook, **Keep awake** stops the screen from dimming (where supported), and **Kitchen Notes** save automatically.
- **Grocery List:**
  1. **Pick recipes.** Search or filter, tap to select, and use **− / +** for multipliers (×½, ×1½, ×2…).
     For recipes with servings, − / + changes them one serving at a time.
  2. **Shopping list.** Duplicates are combined (2 + 3 cloves garlic → 5 cloves), and units are converted (1 tbsp + 1 tsp → 1⅓ tbsp). Produce in grams becomes a count you can buy (½ onion + 200 g → **~1¾ onions, buy 2**).
  3. ★ marks a **pantry staple**. Staples are checked off automatically on every new list. Edit them in Settings.
  4. **Whole Foods mode** puts a one-tap link next to each item still needed. It opens `amazon.com/s?k=<item>&i=wholefoods` in the Amazon app or browser. Add the item to your cart there, come back, and tick it off.
  5. **Copy clean list** copies the remaining items, grouped by aisle, ready to paste anywhere.
  - 🔒 The app never touches your Amazon cart, checkout or payment. You always review and check out yourself.

## Sync your phone and computer (Vercel only)

Sync keeps recipes, photos, tags, pantry staples and the grocery list the same on every device. It is **end-to-end encrypted**: your devices scramble everything with your private sync code before uploading, so the storage only ever holds unreadable data.

**One-time setup on Vercel (about 2 minutes, free):**
1. Open your project on vercel.com → **Storage** tab → **Create Database**.
2. Pick **Upstash for Redis** (the free plan is plenty) → **Create** → **Connect** it to this project (keep all environments ticked).
3. Go to **Deployments** → ⋯ on the newest one → **Redeploy**. (New storage only reaches the app after a redeploy.)

**Turn it on:**
1. On the device that has your recipes, open the app from your main Vercel address (`https://<project>.vercel.app`) → **Settings** → **Sync between devices** → **Start syncing from this device**.
2. Tap **Copy** (or **Show**) to get your code, which looks like `ABCD-EFGH-JKMN-PQRS`.
3. On your other device, open the same address → **Settings** → type the code → **Join**. Anything that was only on that device is merged in.

After that, changes upload a couple of seconds after you make them. Other devices pick them up when you open the app or switch back to it, and every 45 seconds while it is open. If two devices edit the *same* recipe while offline, the most recent edit wins.

Good to know:
- **The code is like a password.** Anyone with it can see and change your recipes. If you lose it, open Settings on a device that is still syncing and tap **Show**. Nobody can recover it for you.
- On iPhone, the Home Screen app and Safari keep separate storage. Join from the one you actually use.
- **Stop syncing here** turns sync off on that device only. Your recipes stay on it, and your other devices keep syncing.
- "Sync storage isn't connected yet" means step 3 of the setup (Redeploy) hasn't happened yet.
- Sync doesn't work on GitHub Pages (Option B), which can't run server code.
- Keep making occasional backups (below). Sync copies mistakes too, such as a deleted recipe.

## Backups (please do this!)

**Settings → Export backup** saves a `.json` file with all your recipes, photos, tags and pantry staples. On iPhone the share sheet opens: choose **Save to Files** (or AirDrop or email it to yourself). Use **Import backup** to restore on a new phone. Importing merges with what's already there. The app reminds you on the Recipes screen if you haven't backed up in 2 weeks.

## Updating the app later

If you edit `index.html`, also change `VERSION` at the top of `sw.js` (e.g. `kitchen-book-v4`), then re-upload both files. Phones pick up the new version the next time the app is opened while online. Your recipes are not affected.
