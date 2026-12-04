# Sound files

Drop your sound files in this folder, named after the sound they replace. Any sound
without a file keeps its synthesized version, so you can add them one at a time.

- Format: **.mp3** (plays everywhere). `.ogg`, `.wav` and `.m4a` also work. For the three
  looping beds, `.ogg` or `.wav` loop without a gap; an mp3 loop may click at its seam.
- Variations: `step-metal.mp3`, `step-metal-2.mp3`, `step-metal-3.mp3`... one is picked at
  random each time (with a slight pitch change), so footsteps don't repeat.
- Names are lower case with hyphens. Keep one-shots short and trimmed (no silence at the
  start), mono is fine. The game adds the echo and reverb itself: export them dry.

## What's in here now (your files, renamed)

| Game name            | From                                                  |
|----------------------|-------------------------------------------------------|
| `step-water` ×18     | walking-water 1–18 (also used, slowed, for wading)    |
| `step-metal` ×14     | walking-on-metal 1–14                                 |
| `step-stone` ×14     | walking-on-floor 1–14                                 |
| `rung` ×10           | climbing-ladder 1–10                                  |
| `drip` ×9            | water-droplets-reverb 1–9                             |
| `room-tone` (loop)   | metal-creaking-background                             |
| `gate` ×3            | metal-door-opening, metal-creaking, metal-creaking2   |
| `valve`              | rusty-valve-door                                      |
| `press-thud`         | your press sound (replaced metal-gear-groan): plays as a press starts to move |
| `lever`              | metal-creaking3                                       |
| `opening-lamp-flicker` | the title's lamp igniting: plays from its first audible sound, and the lamp's flicker follows its bursts |

Levels: every file is measured when it loads and brought to the same loudness
(src/audio/level.ts), so files can come in at any volume. The mix between kinds of
sound (footsteps under machines, soft drips) is set in `playFile` in src/audio/audio.ts.
A file that needs more than a 10× boost stays a little quiet: re-export it louder.

## Loops (play continuously)

| File            | What it is                                                    |
|-----------------|---------------------------------------------------------------|
| `water-bed`     | the flood: low water lapping, always under everything          |
| `room-tone`     | the space: low drone / distant machinery hum                   |
| `machine-hum`   | a machine moving (its speed follows the press); silence = still |
| `lift-chain`    | a lift or counterweight chain running (service lift, shafts)   |

## One-shots

| File            | When it plays                                                 |
|-----------------|---------------------------------------------------------------|
| `step-water`    | footstep in ankle-deep water                                  |
| `step-wade`     | step while wading deeper (knee to chest)                      |
| `step-metal`    | footstep on metal grating (catwalks, gantries, machine heads) |
| `step-stone`    | footstep on wet stone                                         |
| `land-water`    | landing from a jump in shallow water (falls back to step-water) |
| `land-wade`     | landing in deeper water                                       |
| `land-metal`    | landing on metal                                              |
| `land-stone`    | landing on stone                                              |
| `rung`          | one ladder rung climbed                                       |
| `splash`        | falling into deep water                                       |
| `drown`         | going under (falls back to splash)                            |
| `death`         | any other death (crush)                                       |
| `respawn`       | back at the checkpoint, as the screen fades in                |
| `drip`          | a drop hitting the water (echoes in tunnels)                  |
| `valve`         | turning a valve wheel (about 2 s)                             |
| `lift-start`    | a service lift setting off (a clank)                          |
| `lift-stop`     | a service lift coming to rest at the top (a heavy clunk)      |
| `water-rush`    | a spillway released far away: water pouring off (about 5 s)   |
| `lever`         | pulling a lever                                               |
| `gate`          | the sluice gate grinding open (about 2.5 s)                   |
| `press-thud`    | a press starting to move (again after resting ≥ 0.35 s)       |
| `lamp`          | a lamp igniting (title sequence, spillway lamps)              |
| `ui-move`       | moving between menu items                                     |
| `ui-select`     | choosing a menu item                                          |
| `ui-back`       | going back / pausing                                          |
