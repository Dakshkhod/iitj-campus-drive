# IITJ Campus Drive

A standalone browser game for exploring the IIT Jodhpur campus on foot, by bicycle, or by car. The public Vercel deployment serves the game, including free roam, the passport and the time trials. For live Wi-Fi rooms, run the included LAN server on a computer on your network.

## Play locally

With Node.js 18 or newer, start the server from this folder.

```powershell
npm.cmd start
```

Open **http://127.0.0.1:4173/** in a WebGL-capable browser. Pass another port as `npm.cmd start -- 4174` if needed. The game and all assets are served from `dist/`.

| Control | Action |
| --- | --- |
| WASD or arrow keys | Move and steer |
| Space | Brake |
| Shift | Sprint on foot or pedal faster |
| Drag | Look around |
| 1 / 2 / 3 | Walk, cycle, drive |
| C / T | Camera / time of day |
| M / G / H | Campus map / multiplayer / controls |
| R | Recover to a nearby road or restart the active trial |

Free roam starts immediately. Touch devices show on-screen steering, acceleration, reverse and brake controls. Collect the eight Campus Passport stamps, enter either checkpoint time trial, or use the campus map to set a waypoint or fast travel. Stamps, distance and personal bests are saved in the current browser.

## Play together on Wi-Fi

1. On one computer, enter this folder and run `npm.cmd run lan`. Keep the server running while everyone plays.
2. Open the **Wi-Fi** URL printed by the server on each device connected to the same network. If Windows prompts about the firewall, allow Node.js on your private network.
3. Open **Multiplayer** in the game, enter a name, and join the same room code. The host can copy an invite link from the room panel.

Rooms support up to 16 players. You can see nearby players' names, position and travel mode in 3D. Their positions also appear on the minimap and full campus map. Each player controls their own camera and activities. Room state lives in the host's server and ends when that server stops.

## Campus data

The game imports the published map layers and bundled overlay from the sibling IITJ Maps checkout. Real coordinates drive placement, routing, discovery and the minimap. The [skatepark footprint](https://www.openstreetmap.org/way/1525677939) and five mapped crossings come from a separate OpenStreetMap extract saved in `dist/data/campus-details.json`. Field, running track and crossing surface markings are illustrative and follow mapped footprints or positions. Detailed landmark meshes are baked from the existing 3D builders and Brain Tree OBJ using their existing placements and dimensions. Remaining mapped buildings use footprint-based geometry with inferred heights and façades. The world models campus exteriors on level ground.

To refresh the imported map and models, run `npm.cmd run import-campus`. Pass the full IITJ Maps checkout path after `--` if the checkout is located elsewhere. The importer reads the source checkout and writes the game's assets in `dist/`.

Run `npm.cmd test` to check coordinates, routes, collisions, movement, scene construction, and multiplayer updates between two live HTTP clients.

Campus geometry and landmark models are from IITJ Maps. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Third-party license notices for the [Three.js engine](dist/vendor/three-LICENSE.txt), [Inter](dist/fonts/inter-OFL.txt) and [JetBrains Mono](dist/fonts/jetbrains-mono-OFL.txt) are included.
