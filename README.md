# ARC Raiders Tracker (iOS / iPadOS PWA)

Installable Home Screen companion web app for **ARC Raiders** on iPhone and iPad, ported from the XENEON EDGE v1.2.7 widget.

## Features
- **All 6 tabs:** Overview, Loot List, Stash, Quest, Map (24h rotations, Weekly Trials & Raid Intel), and Workshop (8 hideout stations with live stash counts).
- **Responsive rotation:** Bottom 6-tab bar on iPhone portrait; compact top tab bar + 3-column grids with Dynamic Island side safe-area insets on iPhone landscape; top 6-tab bar on iPad with a docked right-hand Raid Intel panel in iPad landscape.
- **Mobile upgrades:**
  - Pull-to-refresh on any tab
  - Smart background pause when locked/backgrounded + fresh sync on return
  - One-tap **Copy Setup Link** (`#setup=...`) for iPhone ↔ iPad key transfer (hash fragment is never sent to GitHub and is stripped immediately on import)
  - **Keep Screen Awake** (`navigator.wakeLock`) + Offline Service Worker caching

## Install on iPhone or iPad
1. Open the live GitHub Pages URL in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open the app from your Home Screen and tap the **⚙ Settings** button to enter your ARC Tracker App Key & User Key (stored strictly in `localStorage` on your device; never uploaded to GitHub).
