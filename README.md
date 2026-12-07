# Rust Breeder

A crossbreeding calculator for Rust, with multi-generation planning and a screen scanner that reads genes straight from the game.

## Features

- **Calculator.** Give it your clones and an optional goal (for example `GGGYYY`, in any order). It tries every planting of 2–8 neighbours, with repeated clones, and ranks what you can reach.
- **Multi-generation paths.** It works from as few as 2 clones. It breeds stepping-stone clones first, carries the best ones into the next round, and gives you a step-by-step recipe. Each step shows the planter layout, how many of each clone to plant, the chance per seed, and how many copies you need for later steps.
- **Screen scanner.** Share the Rust window, then click seeds in your inventory or look at planted plants. Each new clone is added in under a second, and duplicates are skipped. It finds the gene tiles anywhere on screen at any resolution or UI scale, so there is nothing to calibrate.
- **Manual cross.** Type genes around a target and see the result, including tie odds.
- **Parallel and fast.** Calculations run in Web Workers across your CPU cores.
- **Sharing.** "Copy share link" puts your clone list in a link that a friend can open to import it. Your data stays in your own browser; there is no server.
- **Settings** (similar to rustbreeder.com): workers, plant range, generations, clones carried per generation, repeats, gene scores, minimum chance per seed, sound.

## Breeding rules used

Each neighbour adds weight to its gene in every slot: G, Y and H add 0.6, W and X add 1.0. The heaviest gene wins the slot. Ties are random between the tied genes. The target plant's own genes do not count. These are the community-documented rules; if Rust changes them, edit `src/engine/genes.ts` and `src/engine/cross.ts`.

## Run it locally (Windows, PowerShell)

Install [Node.js 22 LTS](https://nodejs.org), then:

```powershell
npm install
npm run dev          # http://localhost:5173
npm run check        # typecheck + tests + production build
```

The scanner needs a secure context. `localhost` counts, so it works in dev.

## Deploy to Cloudflare Pages (free)

**Option A: from GitHub (auto-deploys on every push)**

1. Push this folder to a GitHub repo.
2. In the Cloudflare dashboard go to **Workers & Pages → Create → Pages → Connect to Git**, then pick the repo.
3. Set the build command to `npm run build`, the output directory to `dist`, and the environment variable `NODE_VERSION` to `22`.
4. Deploy. You get `https://<project>.pages.dev`.

**Option B: straight from your PC**

```powershell
npx wrangler login
npm run deploy       # builds and uploads dist/ to a Pages project called rust-breeder
```

`public/_headers` sets a strict Content-Security-Policy and allows screen capture only for the site itself.

## Scanner notes

- Use Chrome or Edge. They read frames in a worker, so scanning stays at full speed while you're in the game. Firefox works but slows to about one read a second while the tab is in the background.
- Windows HDR changes the colours. Turn it off if nothing gets detected.
- If a letter was uncertain, the clone gets a **check** tag. Click any tile to cycle it to the right gene.
- How it works: it finds green and red blobs, looks for exactly six equal tiles in an evenly spaced row, then reads each letter. The tile colour already narrows the letter to G/Y/H or W/X, and the letter is matched against templates in `src/scanner/templates.json`.
- To improve recognition with your own captures, save single tiles (with a 3px border) as `scripts/glyphs/real_<n>_<LETTER>.png` and run `npm run templates`. `scripts/make-glyphs.py` regenerates the font-rendered ones and needs Python and Pillow.

## Project layout

```
src/engine/     pure breeding logic (genes, cross, combinations, generation search, planner) + tests
src/workers/    Web Worker pool that shards each generation across cores
src/scanner/    strip detection, letter reading, capture worker + tests against real and synthetic captures
src/components/ React UI
src/state/      persisted settings and clones, sounds
```
