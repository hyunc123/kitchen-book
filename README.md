# 🥣 Kitchen Book

A cozy, phone-first recipe book and grocery list builder. It's one HTML file with no frameworks, no build step and no server. Your recipes, photos, tags and notes are stored **only on your phone** (in IndexedDB), and the app works offline.

```
kitchen-book/
├── index.html            ← the whole app
├── manifest.json         ← lets it install to your Home Screen
├── sw.js                 ← makes it open offline
├── icon.svg / icon-192.png / icon-512.png / apple-touch-icon.png
└── README.md
```

---

## Option A: Host it free on GitHub Pages (recommended)

You get a permanent `https://` link you can open on your phone and install like an app.

1. Create a free account at **github.com** (if you don't have one).
2. Click **+ → New repository**. Name it `kitchen-book`, choose **Public**, and click **Create repository**.
   *(Only the app's code is public. Your recipes are never uploaded, because they live on your phone.)*
3. On the new repo page, click **"uploading an existing file"**. Drag in **all the files** from this folder (`index.html`, `manifest.json`, `sw.js`, and the four icon files). Click **Commit changes**.
4. Go to **Settings → Pages**. Under *Build and deployment*, set **Source: Deploy from a branch**, **Branch: `main` / `(root)`**, and click **Save**.
5. Wait about a minute and refresh. Your link appears at the top:
   `https://<your-username>.github.io/kitchen-book/`

> Want the repo **private**? GitHub Pages on private repos needs a paid plan. Use Option B (Vercel) instead, which is free for private repos.

## Option B: Host it free on Vercel

1. Put the files in a GitHub repo (steps 1–3 above; private is fine).
2. Sign in at **vercel.com** with GitHub, then **Add New… → Project**, and pick the `kitchen-book` repo.
3. Leave every setting as it is (Framework: *Other*, no build command) and click **Deploy**.
4. You'll get a link like `https://kitchen-book-yourname.vercel.app`.

*No GitHub at all?* Go to **app.netlify.com/drop** and drag the whole `kitchen-book` folder onto the page. You get an `https://` link instantly.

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

Good for trying it out. Your phone and computer must be on the **same Wi-Fi**.

1. Open Terminal (Mac) or PowerShell (Windows) in the `kitchen-book` folder.
2. Start a tiny web server (Python is built into macOS):

```bash
python3 -m http.server 8000
```

3. Find your computer's local IP address:
   - **Mac:** System Settings → Wi-Fi → Details → *IP address* (e.g. `192.168.1.23`)
   - **Windows:** run `ipconfig` and look for *IPv4 Address*
4. On your phone, open `http://192.168.1.23:8000` (use your own IP).

Limits of this option: it only works while your computer is on and the server is running. Plain `http://` addresses also can't fully install or work offline on iPhone, and the data saved on your phone is tied to that exact address. For everyday use, go with Option A or B.

---

## Using it

- **Add Recipe** → paste a TikTok caption or transcript, a blog recipe, or your own notes. Tap **Sort it into a recipe**, check the fields, add a photo, then **Save**.
  - Pasting **only a link** saves it as the *Source Link* (and guesses the title from blog URLs). Apps can't read TikTok videos or most websites directly, so paste the caption or recipe text too.
  - Ingredients go one per line. A line ending in `:` (like `For the sauce:`) becomes a section header. The preview under the box shows how each line was read (amount · unit · ingredient).
- **Tags:** tap to toggle. Type a new name and tap **Add** to create a custom tag. Manage colors and names in **Settings** (the ⚙ slider icon).
- **Recipe page:** ± changes the servings (ingredients scale), tap ingredients and steps to tick them off as you cook, **Keep awake** stops the screen from dimming (where supported), and **Kitchen Notes** save automatically.
- **Grocery List:**
  1. **Pick recipes.** Search or filter, tap to select, and use **− / +** for multipliers (×½, ×1½, ×2…).
  2. **Shopping list.** Duplicates are combined (2 + 3 cloves garlic → 5 cloves), and units are converted (1 tbsp + 1 tsp → 1⅓ tbsp). Produce in grams becomes a count you can buy (½ onion + 200 g → **~1¾ onions, buy 2**).
  3. ★ marks a **pantry staple**. Staples are checked off automatically on every new list. Edit them in Settings.
  4. **Whole Foods mode** puts a one-tap link next to each item still needed. It opens `amazon.com/s?k=<item>&i=wholefoods` in the Amazon app or browser. Add the item to your cart there, come back, and tick it off.
  5. **Copy clean list** copies the remaining items, grouped by aisle, ready to paste anywhere.
  - 🔒 The app never touches your Amazon cart, checkout or payment. You always review and check out yourself.

## Backups (please do this!)

**Settings → Export backup** saves a `.json` file with all your recipes, photos, tags and pantry staples. On iPhone the share sheet opens: choose **Save to Files** (or AirDrop or email it to yourself). Use **Import backup** to restore on a new phone. Importing merges with what's already there. The app reminds you on the Recipes screen if you haven't backed up in 2 weeks.

## Updating the app later

If you edit `index.html`, also change `VERSION` at the top of `sw.js` (e.g. `kitchen-book-v2`), then re-upload both files. Phones pick up the new version the next time the app is opened while online. Your recipes are not affected.
