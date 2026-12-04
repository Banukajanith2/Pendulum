# Sound files

Drop your sound files in this folder, named after the sound they replace. Any sound
without a file keeps its synthesized version, so you can add them one at a time.

- Format: **.mp3** (plays everywhere). `.ogg`, `.wav` and `.m4a` also work. For the three
  looping beds, `.ogg` or `.wav` loop without a gap; an mp3 loop may click at its seam.
- Variations: `step-metal.mp3`, `step-metal-2.mp3`, `step-metal-3.mp3`... one is picked at
  random each time (with a slight pitch change), so footsteps don't repeat.
- Names are lower case with hyphens. Keep one-shots short and trimmed (no silence at the
  start), mono is fine. The game adds the echo and reverb itself: export them dry.

## Loops (play continuously)

| File            | What it is                                                    |
|-----------------|---------------------------------------------------------------|
| `water-bed`     | the flood: low water lapping, always under everything          |
| `room-tone`     | the space: low drone / distant machinery hum                   |
| `machine-hum`   | a machine moving (its speed follows the press); silence = still |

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
| `lever`         | pulling a lever                                               |
| `gate`          | the sluice gate grinding open (about 2.5 s)                   |
| `press-thud`    | a press reaching the end of its travel                        |
| `lamp`          | a lamp igniting (title sequence, spillway lamps)              |
| `ui-move`       | moving between menu items                                     |
| `ui-select`     | choosing a menu item                                          |
| `ui-back`       | going back / pausing                                          |
