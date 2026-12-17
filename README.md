# IITJ Campus Drive

A standalone 3D browser game for exploring the **IIT Jodhpur** campus on foot, by bicycle, on a scooter, or by car — featuring live multiplayer, voice chat, and a Campus Life & Roleplay mode.

**Live deployment:** https://iitj-campus-drive.vercel.app

## Highlights

- **Open Campus & Walk-in Venues:** Roam real IITJ roads, hostels, academic wings, sports grounds, and landmarks across dynamic time-of-day lighting (`Dawn` → `Night`). Step inside walk-in venues including **PHC**, **Library**, **LHC**, **Akash Sports Complex**, **New Tapri**, and **Shamiyana** stalls.
- **Campus Life & Career Roleplay (`L`):** Clock into 6 multi-stage campus roles — *Shamiyana & Tapri Runner*, *Teaching & Lab Assistant*, *Campus Shuttle & EV Driver*, *IT & Maintenance Tech*, *PHC & Wellness Responder*, and *Campus Security Cadet* — complete with optional duty uniforms, service vehicles, daily contracts, skill progression, and animated 3D prop handoffs & scenes.
- **Campus Activities & Security:** Order refreshments at café counters (`B`), earn study/sports payouts with Quizzes & Badminton drills, visit PHC for medical checkups, or deal with patrolling **IITJ Security Guards** (Invigilation, DoSA Hearings, Checkpost surrender, and Community Service).
- **Multiplayer & Voice Chat (`G`, `Z`):** Join open campus servers or private rooms (up to 16 players) over end-to-end encrypted relays or local Wi-Fi. Includes **Proximity (GTA RP)** and **All-Room** voice chat, live player radar pins, map pings, ride-alongs, sparring (`J` / `K`), emotes (`Q`), selfies, races, and tag.
- **Mobile & Desktop Ready:** Adapts automatically for touch devices with a floating thumbstick, driving pedals, swipe camera look, organized quick menu, and full-sheet panels.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / Arrow keys | Move and steer |
| `Space` / `Shift` | Brake or drift / Sprint on foot |
| `Enter` / `E` | Enter or exit vehicle / Interact with store, door, or job stop |
| `1` `2` `3` `4` | Switch to Walk, Cycle, Scooter, or Car |
| `L` / `B` | Campus Life & Jobs / Nearest café order menu |
| `M` / `P` / `H` | Campus Map / Character customizer / Controls & sensitivity |
| `F` | Interact with a nearby player (greet, hug, selfie, carry, race, tag, ride along) |
| `J` / `K` | Spar on foot (Punch / Kick) |
| `Q` / `Y` / `Z` | Emotes / Room chat / Microphone mute or Push-to-Talk |
| `C` / `T` / `V` / `R` | Camera view / Time of day / Reset camera / Recover to road |

> **Campus Map (`M`):** Drag to pan, scroll or pinch to zoom, select any building or ground point to set a route or fast travel, right-click or long-press to ping your room, and track teammates live.

## Play Locally

Requires **Node.js 18+**. Start the local server from the project root:

```powershell
npm.cmd start
```

Open `http://127.0.0.1:4173/` (pass another port with `npm.cmd start -- 4174`). All client assets are served from `dist/`.

### Play Together on Wi-Fi (LAN)

1. Run the LAN host on one computer:
   ```powershell
   npm.cmd run lan
   ```
2. Open the printed **Wi-Fi URL** on devices on the same network (allow Node.js through the private network firewall if prompted).
3. For **microphone access** on Wi-Fi devices, open the **HTTPS** address printed in the terminal and accept the local self-signed certificate once per device (or tap the mic icon twice to switch).
4. Open **Multiplayer** (`G`), pick a name, and join the same room code or share the invite link.

## Development & Tests

| Command | Purpose |
| --- | --- |
| `npm.cmd test` | Run campus geometry/simulation tests and multiplayer/voice integration tests |
| `npm.cmd run import-campus` | Refresh campus map layers & 3D assets from a sibling IITJ Maps checkout into `dist/` |

## Attribution & Licenses

Campus geometry and landmark models are derived from **IITJ Maps**, with supplemental skatepark and crossing details from OpenStreetMap saved in `dist/data/campus-details.json`.

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL)
- [Three.js](dist/vendor/three-LICENSE.txt), [Inter](dist/fonts/inter-OFL.txt), and [JetBrains Mono](dist/fonts/jetbrains-mono-OFL.txt)
