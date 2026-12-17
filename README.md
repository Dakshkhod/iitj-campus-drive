# IITJ Campus Drive

A standalone browser game for exploring the IIT Jodhpur campus on foot, by bicycle, on a scooter, or by car. The public Vercel deployment serves the game, including free roam, the passport and the time trials. For live Wi-Fi rooms, run the included LAN server on a computer on your network.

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
| Move the mouse or drag on touch | Look around |
| Enter / E | Get into a nearby vehicle or get out after slowing down |
| 1 / 2 / 3 / 4 | Return to foot travel or find a cycle, scooter, or car |
| C / T | Camera / time of day |
| M / G / H | Campus map / multiplayer / controls |
| F | Interact with a nearby player (greet, selfie, chai, race, tag, ride along) |
| Q / Y | Emotes / room chat |
| R | Recover to a nearby road or restart the active trial |

Free roam starts on foot next to a parked car. More vehicles are parked outside lecture halls, hostels, and departments. The game keeps a vehicle where you leave it during the session. The chase camera follows the vehicle and settles behind it after you stop looking around. Use the map or travel buttons to find a ride. Student groups walk between real campus destinations, gather near tapris, play around the grounds, and take evening walks. Press T to cycle through lighting, including Night. On phones and tablets the HUD slims down to a minimap, a few tool buttons and mobile-game controls: a floating joystick on the left (walk in any direction, or steer), Run on foot, Gas, Brake/Reverse and Drift pedals in a vehicle, drag to look, pinch to zoom, and pop-up buttons to get in, order or interact. Resolution adapts to keep the frame rate smooth. Collect the eight Campus Passport stamps, enter either checkpoint time trial, or use the campus map to set a waypoint or fast travel. Stamps, distance and personal bests are saved in the current browser.

## Campus map

Press **M** for the full map. Drag to pan, scroll or pinch to zoom (or use **+**/**−**, **WASD**), and click anything to select it: a landmark, any building or spot on the ground, a player or a ping. Double-click (or **Enter**) sets a waypoint with a route; **Fast travel** jumps there. Right-click or long-press pings the spot to everyone in your room. Select a player to **Track** them with a live route or **Go to** them. The minimap is a radar that turns with your camera, zooms out with speed and keeps off-screen players and waypoints pinned to its edge.

## Play together online

Open **Multiplayer** (G), pick a name and a room code, and share the invite link. Everyone in the room appears on the minimap and full map with their name and colour, along with their distance and ping in the room list. Online rooms connect through three public relays at once. Traffic is end-to-end encrypted with a key derived from the room code, and the relays see only an opaque topic, so treat the code as the room's password: a longer, less guessable code keeps a room private. Online rooms need the page to be served over HTTPS (or from localhost). Players on different networks share whichever relays they can both reach, and each message takes the fastest route. Remote players are replayed from timestamped positions with a small, self-adjusting buffer, so they move smoothly even on jittery mobile connections. A player who switches tabs stays visible and is shown as away.

Near another player, press **F** to wave, high-five, fist-bump, hug, namaste, take a selfie together (the camera swings round and saves a photo), share chai, dance, start a race, play a two-minute game of tag, or hop on their cycle, scooty or car.

## Voice chat

Press **Z** or tap the mic in a room to talk. **Proximity** carries your voice to players within 36 m. **All Room** works like a radio: everyone in the room hears you, and you hear everyone, at any distance. The voice settings (the **Prox**/**Room** button) also have push-to-talk, a microphone picker and a level meter that shows whether the mic picks you up.

Sound travels directly between players when their networks allow it. Otherwise it goes through the same encrypted relays as player positions, including one on port 443 for networks that block everything else. The mic follows headset changes and comes back after phone calls.

## Play together on Wi-Fi

1. On one computer, enter this folder and run `npm.cmd run lan`. Keep the server running while everyone plays.
2. Open the **Wi-Fi** URL printed by the server on each device connected to the same network. If Windows prompts about the firewall, allow Node.js on your private network.
3. Open **Multiplayer** in the game, enter a name, and join the same room code. The host can copy an invite link from the room panel.

Browsers only allow the microphone on secure pages. For voice chat, use the **https** address the server also prints, and accept the certificate warning once on each device. Tapping the mic twice on the plain address switches over as well.

Rooms support up to 16 players. You can see nearby players' names, position and travel mode in 3D. Parked vehicles and student activity are simulated independently on each device. Their positions also appear on the minimap and full campus map. Each player controls their own camera and activities. Room state lives in the host's server and ends when that server stops.

## Campus data

The game imports the published map layers and bundled overlay from the sibling IITJ Maps checkout. Real coordinates drive placement, routing, discovery and the minimap. The [skatepark footprint](https://www.openstreetmap.org/way/1525677939), six mapped crossings, and a short service path in the sports district come from a separate OpenStreetMap extract saved in `dist/data/campus-details.json`. Field, running track and crossing surface markings are illustrative and follow mapped footprints or positions. Detailed landmark meshes are baked from the existing 3D builders and Brain Tree OBJ using their existing placements and dimensions. Remaining mapped buildings use footprint-based geometry with inferred heights and façades. The world models campus exteriors on level ground.

To refresh the imported map and models, run `npm.cmd run import-campus`. Pass the full IITJ Maps checkout path after `--` if the checkout is located elsewhere. The importer reads the source checkout and writes the game's assets in `dist/`.

Run `npm.cmd test` to check coordinates, routes, collisions, movement, scene construction, and multiplayer updates between two live HTTP clients.

Campus geometry and landmark models are from IITJ Maps. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Third-party license notices for the [Three.js engine](dist/vendor/three-LICENSE.txt), [Inter](dist/fonts/inter-OFL.txt) and [JetBrains Mono](dist/fonts/jetbrains-mono-OFL.txt) are included.
