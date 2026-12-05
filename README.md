# Pendulum

*Someone has to keep it swinging.*

A wordless 2.5D side-scroller for the browser. A maintenance runner with a lamp climbs the
Cistern Works, a failing underground dam machine, to release the spillways by hand before
the Low Wards flood.

**Play it:** https://banukajanith2.github.io/Pendulum/ (desktop, keyboard)

![Main menu](docs/menu.jpg)

## The idea

The machines don't run on their own. Their state follows **where you stand**: walk forward
and a press comes down or a lift rises; step back and the machine rewinds. Every puzzle is
about reading which way each machine moves, and sometimes the way up is to walk back.

## Design

- **Wordless world.** No dialogue and no HUD. The story is told by the place itself:
  brass valve tags, chalk tally marks, a clock stopped at 4:52 in every zone, and amber
  lamps lighting up far away each time a spillway is released.
- **Restrained palette.** Six greys, fog-blue water and two reserved colours: amber
  for lamps and rust red for the runner alone.
- **Atmospheric depth.** Layered fog, a pale light shaft and colossal machinery fading
  into the haze.
- **All procedural.** Low-poly geometry generated in code with Three.js. No external
  art assets.

## Zones

**Zone 1: The Intake Hall.** Flooded tunnels, a sluice and the first press.

![Zone 1: The Intake Hall](docs/zone-1-intake-hall.jpg)

**Zone 2: The Pump Galleries.** Pistons, presses and steam vents.

![Zone 2: The Pump Galleries](docs/zone-2-pump-galleries.jpg)

**Zone 3: The Counterweight Shafts.** A vertical climb on cranes and counterweights,
with the water rising behind you.

![Zone 3: The Counterweight Shafts](docs/zone-3-counterweight-shafts.jpg)

The remaining zones and the ending are **still in development**.

## Controls

A / D move · Shift run · Space jump · W / S climb · E use · Esc pause

## Run locally

```
npm install
npm run dev
```

Built with TypeScript, Three.js and Vite.

---

A game by [Banuka Janith](https://banukajanith2.github.io/Portfolio/).
