# SportStrike – Penalty Shootout (web edition)

HTML5 Canvas port of the C++ / OpenGL / FreeGLUT game
[SportStrike](https://github.com/rimonalamin/SportStrike-Panalty-Shootout-) by AL Amin Rimon
(Computer Graphics Lab project, Varendra University). Plain HTML, CSS and JavaScript with no build step (only the 3D view uses a library).

## Versions
- **2D** (`index.html`): the faithful port of the original.
- **3D** (`3d/`): the same rules, input, scoreboard and sound, with jointed players (run-up, kick, dives, celebrations), a roofed stadium with a reacting crowd, shadows, a rippling net and a camera that follows the shot. Drawn with [Three.js](https://threejs.org) r188dev (MIT licence, included in `3d/vendor/`). Falls back to the 2D view if WebGL is unavailable.

The shooter is **RIMON**, number 10, in Bangladesh green and red.
Sounds are synthesised with Web Audio (no audio files). Use the SOUND button to mute; on iPhone also check Silent mode.

## Modes (buttons on the start and final screens)
- **1 / 2 players:** two players take turns on one phone, 5 shots each; the second wears red, number 7.
- **NORMAL:** aim anywhere inside the goal. Shots near the posts or bar are harder to save but miss more often.
- **HARD:** a power meter swings while your finger is down. Release in **green** for an accurate shot. Red often flies over the bar but can beat the keeper's hands; yellow is soft and easier to save. The keeper also learns your favourite zones.

In 3D a goal ends with a close-up of the scorer.

## Controls
| Touch | Keyboard (as in the original) | Action |
|---|---|---|
| Drag anywhere, release | Arrows (fine aim), Q W E A D (jump), then Space | Aim and shoot |
| Tap inside the goal | | Shoot at that exact spot |
| Tap after a shot | Enter | Next shot (it also advances by itself) |
| RESTART | R | Restart |

A tap on the grass without dragging does nothing, so shots are not fired by accident.

## Rules
- 5 penalties each. Aim at **any point inside the goal**.
- The keeper dives to one of 5 areas (picked at random in NORMAL). If your shot is in his area he saves it, though shots right in the top corners often beat him.
- Misses happen about 7% of the time in the middle and up to 25% right by the post or bar.
- 4–5 goals: YOU WIN! · 2–3: GOOD PERFORMANCE · 0–1: TRY AGAIN.

## Differences from the desktop version
- Touch controls replace the on-screen keyboard help; ESC (exit) has no web equivalent.
- The camera zooms to fit the screen (the crowd and pitch extend to fill it); scoreboard and messages are HTML so they stay readable.
- GLUT stroke lettering is recreated with SVG line letters; bitmap fonts use Helvetica / Times.
- Logic runs in fixed 16 ms steps, so speed is the same on 60 Hz and 120 Hz screens.

## Run locally
    python3 -m http.server 8000      # needed for 3D; it does not load from a double-clicked file
Open `http://localhost:8000`, or `http://<your-computer-ip>:8000` from an iPhone on the same Wi-Fi.

## Deploy to GitHub Pages
1. Create a **public** repository, for example `sportstrike-web`.
2. Upload `index.html`, `style.css`, `game.js` and the `assets` and `3d` folders to its root (**Add file → Upload files**).
3. **Settings → Pages → Build and deployment → Source: Deploy from a branch**, branch `main`, folder `/ (root)`, **Save**.
4. After a minute or two the game is at `https://<username>.github.io/sportstrike-web/`.

With git you can push the whole folder instead. It includes `.github/workflows/pages.yml`;
to use it, choose **Source: GitHub Actions** in step 3.

On iPhone: open the URL in Safari, then **Share → Add to Home Screen** for a full-screen launch.
