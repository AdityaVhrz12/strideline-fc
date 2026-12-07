# Strideline FC

A fast, floodlit 5-a-side 2D canvas soccer game (**Harbor Athletic** vs **Slate Royal**) built with static HTML, CSS, and vanilla ES modules — no external libraries and no network requests.

Features include mowed stadium turf with full pitch markings, animated goals with net ripple and 2.5D ball loft/spin, stamina-aware sprinting and sliding tackles, pass-lane previews, tactical team calls, procedural Web Audio SFX, a broadcast scoreboard and 90-minute clock, and a full-time match report with instant replay.

## Controls

- **Move:** `WASD` or Arrow keys
- **Sprint:** `Shift`
- **Aim:** Mouse cursor (or movement direction for keyboard-only play)
- **Pass / Through-Ball / Tackle:** Left Click, `Space`, or `J` / `Z` (hold to charge pass)
- **Shoot / Lob:** Right Click, `K` / `X`, or `Enter` (hold to charge shot power and loft)
- **Switch Defender:** `Q` or `Tab`
- **Tactical Call (Attack Run / Team Press):** `E` or `C`
- **Pause / Resume:** `P` or `Esc`
- **Restart Match (Paused / Full Time):** `R`
- **Mute Audio:** `M`

## Running Locally

Start the local static server (Node 22, standard library only):

```bash
node serve.ts
```

Then open `http://localhost:8080` in your browser.

Deterministic screenshot scenes are supported via `?shot=start&seed=1`, `?shot=play&seed=1`, and `?shot=end&seed=1`.

## Building the Dossier

Once `screenshots/` contains your rendered PNG/JPEG shots, assemble the output directory and `dossier.json`:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
