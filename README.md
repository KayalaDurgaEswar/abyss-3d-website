# ABYSS: a 3D website that dives 10,935 m into the ocean

A scroll-driven, real-time WebGL experience. Scroll down and you sink from the sunlit surface to the bottom of the **Challenger Deep**, the deepest point on Earth. Every frame is rendered live on your GPU: no videos and no image sequences.

### 🌊 Live demo: **[abyss-3d-flame.vercel.app](https://abyss-3d-flame.vercel.app)**

Best on a desktop browser with a decent GPU. Scroll slowly, click to send a sonar ping, and switch on the Hydrophone for sound.

![The eye at the bottom](screenshots/05-the-eye.jpg)

> 👉 **Want to build your own?** The exact prompt is in **[PROMPT.md](PROMPT.md)**. Paste it into an AI coding agent.

---

## The dive

| | Zone | What you see |
|---|---|---|
| ![](screenshots/01-surface.jpg) | **Sunlight** · 0–200 m | The surface from underneath: Snell's window, caustics, god rays, bubbles |
| ![](screenshots/02-fish-school.jpg) | **Twilight** · 200–1,000 m | Up to **1,048,576 fish** simulated on the GPU. They scatter from your cursor and from a passing whale |
| ![](screenshots/03-jellyfish.jpg) | **Midnight** · 1,000–4,000 m | Your cursor becomes a torch. Glowing jellyfish. Click anywhere to fire **sonar** |
| ![](screenshots/04-vents.jpg) | **Abyssal** · 4,000–6,000 m | Black-smoker vents, heat plumes, tube worms |
| ![](screenshots/05-the-eye.jpg) | **Hadal** · 6,000–10,935 m | Something is breathing. Its lights wake up, and **one eye opens and follows you** |

A live HUD shows depth, pressure, temperature, remaining daylight, fish count and FPS. Turn on **Hydrophone** for generative sound that gets heavier as you sink.

---

## Tech stack

| Technology | What it does here |
|---|---|
| **[Three.js](https://threejs.org)** (r187) | The whole 3D world: WebGLRenderer, custom `ShaderMaterial`s, instancing, `CatmullRomCurve3` camera path |
| **GLSL shaders** | Water surface, caustics, god rays, fish, whale, jellyfish, vents, the creature's skin and eye. Simplex noise and Voronoi are written by hand |
| **GPGPU** (`GPUComputationRenderer`) | 1 million fish stored in 1024×1024 float textures, with position and velocity updated on the GPU every frame |
| **Three.js postprocessing** | `UnrealBloomPass`, plus a custom lens pass for underwater wobble, chromatic aberration, grain, vignette and shake |
| **[GSAP](https://gsap.com)** (3.15) | Text reveals, loader timeline, HUD animations, magnetic cursor |
| **[Lenis](https://lenis.darkroom.engineering)** (1.3) | Buttery smooth scrolling that drives the camera |
| **Web Audio API** | Fully generative sound: water noise, a drone, whale calls, sonar pings, a heartbeat. No audio files |
| **[Vite](https://vite.dev)** (8) | Dev server and production build |
| **Fonts** | Fraunces, Inter, IBM Plex Mono (Google Fonts) |
| **[Claude Code](https://claude.com/claude-code)** | The AI coding agent that built it from the prompt in [PROMPT.md](PROMPT.md) |

No React and no game engine: just vanilla JavaScript modules.

---

## Run it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/KayalaDurgaEswar/abyss-3d-website.git
cd abyss-3d-website
npm install
npm run dev
```

Open the URL it prints (usually http://localhost:5173) and scroll. For the full effect use a desktop browser with sound on.

- `npm run build` creates a static site in `dist/` that you can deploy anywhere (Vercel, Netlify, GitHub Pages).
- Dev shortcut: add `?c=4.99` to the URL to jump straight to the eye (any value from 0 to 5).

## Project structure

```
src/
  main.js          scroll → chapter mapping, HUD, depth gauge, text reveals, loader
  style.css        all UI styling
  gl/
    world.js       scene, camera path, zone timing, the update loop
    glsl.js        shared GLSL: noise, fog, torch, sonar
    water.js       sky dome, surface (Snell's window and caustics), god rays
    particles.js   marine snow, bubbles
    fish.js        GPU fish simulation (1M fish)
    whale.js       procedural whale
    jelly.js       jellyfish and the torch beam
    seafloor.js    terrain, trench, vents, plumes, tube worms
    leviathan.js   the creature and its eye
    post.js        bloom and lens effects
  ui/
    audio.js       generative "Hydrophone" sound
    cursor.js      custom cursor
```

Works best in Chrome, Edge or Safari on a laptop or desktop. Phones get a lighter version with fewer fish.
