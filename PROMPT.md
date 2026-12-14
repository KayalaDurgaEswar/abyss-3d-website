# The prompt

Copy everything inside the box below and paste it into an AI coding agent (I used **Claude Code**). It works best with an agent that can create files, run `npm`, and open the site in a browser to check its own work.

> Tip: run it in an empty folder. Once the first version is up, keep iterating: "the surface is too bright", "make the fish smaller", "the eye should look at me". The polish comes from those follow-up rounds.

---

```text
Build me a complete, award-level 3D website called ABYSS: a scroll-driven dive from the sunlit
ocean surface down to the bottom of the Challenger Deep (10,935 m). It must be real-time 3D,
not a scroll-through-image-frames flipbook. Put it in a new folder.

TECH
- Vite + vanilla JavaScript (ES modules), no framework.
- Three.js with custom GLSL ShaderMaterials for everything (no stock materials).
- GSAP for UI animation, Lenis for smooth scroll.
- Postprocessing: UnrealBloomPass + a custom lens pass (underwater refraction wobble,
  chromatic aberration, film grain, vignette, camera shake).
- Generative Web Audio API for all sound (no audio files).
- Share one underwater "environment" GLSL chunk across every shader: depth fog,
  a torch cone that follows the cursor, and an expanding sonar shell.

THE CAMERA
- The page is 5 sticky chapters. Scroll position maps to a value c from 0 to 5.
- The camera flies along a CatmullRomCurve3 through all zones.
- Water colour, fog density and sunlight are interpolated per zone.

THE FIVE ZONES
1. SUNLIGHT (0–200 m): look up at the underside of the surface with Snell's window,
   caustics and sun glitter. God rays slant down, plankton drifts and a burst of
   bubbles fires when the page loads.
2. TWILIGHT (200–1,000 m): ONE MILLION fish simulated on the GPU with
   GPUComputationRenderer (1024x1024 float textures for position and velocity).
   They swirl in three bait balls, hold their depth layer and follow a flow field.
   They FLEE the cursor ray and a 34 m whale that swims across and scatters them.
   Each fish is an instanced, countershaded shape with a swimming tail wiggle.
   If FPS drops below ~42, halve the fish count automatically.
3. MIDNIGHT (1,000–4,000 m): the sun is gone and the cursor becomes a torch,
   a volumetric light cone that lights particles and creatures. Add pulsing
   bioluminescent jellyfish with glowing canals and trailing tentacles.
   Clicking anywhere fires a sonar ping: an expanding shell that lights up everything
   it passes, plus a matching DOM ring.
4. ABYSSAL (4,000–6,000 m): procedural seafloor with a trench, black-smoker
   hydrothermal vents with glowing cracks, rising heat-shimmer plumes and fields of
   red tube worms.
5. HADAL (6,000–10,935 m): a colossal creature's head slowly emerges from the dark.
   Rows of cyan photophores wake up one by one, then ONE giant eye slowly opens:
   an amber iris and a vertical slit pupil that follows the cursor, blinks, and
   narrows when the torch shines on it. Text: "You are not alone."

UI / HUD
- Loader: sonar rings, the ABYSS letters, a 000–100 counter, then a circular reveal.
- A live depth gauge with a scrolling tape of tick marks and a big depth number.
- Readouts for pressure (atm), temperature, remaining daylight %, live fish count and FPS.
- Nav with the zone name and its Latin name (Epipelagic → Hadopelagic), plus a
  "Hydrophone" sound toggle.
- Editorial typography (Fraunces serif plus Inter and IBM Plex Mono), with headings
  split into words that slide up as each chapter arrives.
- A custom cursor that becomes a torch ring in the deep, and a hint line per zone.

SOUND (Hydrophone)
- Brown-noise water through a lowpass filter that closes as you sink, a drone that
  drops in pitch, whale calls in the twilight zone, sonar pings, and a slow heartbeat
  near the eye.

QUALITY BAR
- 60 FPS on a laptop. Cap the pixel ratio and render bloom at half resolution.
- Use a fake-but-beautiful approach everywhere (billboards, instancing, shaders)
  instead of heavy geometry.
- Honour prefers-reduced-motion and keep mobile working (fewer fish).
- Nothing may blow out to white: balance bloom and additive blending so text stays
  readable.
- Add a dev-only ?c=3.5 URL param that jumps to any point of the dive.

Then run it, open it in a browser, screenshot every zone, fix whatever looks wrong
(shader errors, over-exposure, clipping, framing), and finish with a production
build and a README.
```

---

## Want more like this?

Swap the concept and keep the same structure (tech, camera, zones, UI, sound, quality bar):

- **POWERS OF TEN:** zoom from a galaxy cluster down to a single atom in one continuous shot.
- **GENESIS:** scroll through 13.8 billion years, from the Big Bang to the first cell.
- **LAUNCH:** ride a rocket from the launch pad to orbit, with the Earth curving away beneath you.
