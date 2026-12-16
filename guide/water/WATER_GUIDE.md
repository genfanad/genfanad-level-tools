# Water Authoring Guide

*2026-11-15. The same guide lives as a shared Claude doc (readable copy with the pictures inline); this file is the repo copy with the images beside it. The showcase segment is `debug -1_1` in genfanad-content-maps; open it in the editor to poke at every setting.*

## 1. How water works

Water is terrain. A tile is water when its ground texture is `water.png`; there is no separate water object, layer or mesh to place. Everything else about water (which kind of water it is, how its shore looks, whether it flows) is derived from those tiles plus a small amount of per-tile and per-segment authoring, baked by content-tools, and only read by the game client.

**Four body types.** Every connected patch of water is classified as one of four bodies. The body picks the palette and the shore dressing:

| Body | How a patch gets it | Look |
| --- | --- | --- |
| sea | touches the segment border and has no flow | flat saturated blue, no cell pattern, turquoise shallow ring and sand beside land marked Beach, marching surf waves on natural shores |
| lake | enclosed, no flow | cell pattern, one thin breathing rim line, no surf, no sand |
| river | the tile has a flow vector | cell pattern slides along the flow, thin bank foam, rock wakes, no surf |
| pool | never automatic, only by override (dungeons) | dark palette, dimmed pattern, thin rim |

**Natural vs artificial shores.** Each shore vertex is natural (smoothed, wobbled, scalloped) or artificial (exact square border, crisp lap line). A vertex is artificial when any adjacent land tile has a built texture (stone, brick, wood, tile floors, paths) or the water tiles beside it carry the artificial edge setting. Section 4.

**Flow.** A water tile may carry a flow vector in world units per second. Flow turns a tile into river, advects the cell pattern, sweeps bank foam downstream, and draws wakes behind rocks. Section 3.

**The pipeline.** The level editor edits `maps/<layer>/<mx>_<my>/new_mesh/mesh.json` in genfanad-content-maps directly (attached mode, which is what the dev launcher's `leveledit` process runs). `node scripts/run_generate.js <layer>` in genfanad-content-tools compiles that into per-segment `combined.json`, computing `water_info` (edges, partial tiles, flow, body, edge, tint, anim). The water bake (`scripts/water/bake_water_geometry.mjs`, run by generate) floods and classifies the bodies, traces and smooths the shorelines, and writes three small field textures plus a body map into the segment. The client decodes those textures in the water shader: every shoreline effect is a level set of the baked distance field. The client never infers shape from tiles.

```
Level editor ──> Compile (collisions.js) ──> Water bake ──> Game client
water.png tiles,   water_info per tile:     classify bodies,   vertex attributes
tile.water,        edges, flow velocity,    trace + smooth     (flow, waterLook),
effects/*.json     body, edge, tint, anim   shores, cut tiles, field textures;
                                            field textures     shader draws it all
```

## 2. Water types and the wave

The surf wave only exists on natural sea shores. To get rid of it, make the patch not-sea or make it still. Both are one click in the Water tool (section 6), and neither touches the ground mesh or textures.

Three ways to kill the wave:

1. **Body override.** Set Body to lake, river or pool on the water tiles. Lake and pool shores get a thin breathing rim line instead of surf and no sand band. This is what dungeon pools do.
2. **Animation 0 (still water).** The surf band is removed from that shore in the bake, the cell pattern stops drifting, bank foam stops wobbling, and no whitecaps spawn there. Values between 0 and 1 scale the speed of everything.
3. **Artificial edge.** Artificial shores never carry surf or sand, only the crisp lap line.

**Colour and animation are per tile.** Boundaries between tiles with different colours are hard tile edges (no blending), so paint whole bodies or hide the change at a bend.

**Colour** replaces the body's base colour. Deep water becomes 25% darker than the colour you picked and the shallow ring 35% lighter. Foam stays white.

| Want | Body | Edge | Colour | Animation |
| --- | --- | --- | --- | --- |
| Normal coast with surf and sand (mark its flat land Beach) | auto (sea) | auto | none | 1 |
| Calm bay, no surf, still blue | lake | auto | none | 1 |
| Harbour basin against stone | auto | artificial (or stone textures on the quay) | none | 1 |
| Swamp / stagnant pool | lake | auto | dark green-brown | 0 |
| Frozen lake | lake | auto | pale blue-white | 0 |
| Dungeon pool outdoors | pool | auto | none | 1 |
| Lava, sewer, glowing water | area style profiles (genfanad-client/docs/ZONE_EFFECTS_GUIDE.md), not per-tile settings | | | |

![Lake](game_lake.png)
*Lake (automatic body): cell pattern, thin rim, no surf.*

![Swamp](game_swamp.png)
*Swamp pond: lake body, colour 70/95/60, animation 0.*

![Pool](game_pool.png)
*Body set to pool on an outdoor pond: the dungeon palette.*

## 3. Rivers and flow

A river is water with a flow vector on its tiles. Paint the flow with the Water tool's **Paint Line** (drag along the river; the direction comes from the drag and the stroke is 5 tiles wide by default) and the bake does the rest: flowing tiles become the river body, the cell pattern slides downstream at the painted speed, bank foam trails the current, and rocks standing in the water get a wake.

* **Flow is per tile**: a direction (any vector) and a speed in units per second. 0.7 lazy, 1.2 to 1.5 a normal river, 2 to 3 rapids.
* **Paint the whole river, mouth included.** Flowing tiles are river; the still tiles around them are flooded separately into sea (touches the border) or lake. Tiles you forget join whichever still body they touch. Where river tiles meet sea tiles the shader draws the foam collar.
* **Three ways to author it**: Paint Line (drag per straight stretch; drags snap to 45 degrees), Paint Tile / Paint Area with a compass direction (N is -z, E is +x) and speed, or the image round trip (`water_flow.png`).
* **Removing flow**: tick Flow and "remove flow", paint; or Clear Settings (area).
* **Where flow is honoured**: the world style profile has flow strength 1; plain and dungeon profiles have 0, so rivers there need the area profile to raise it. Rock wakes need scenery with a waterline hull (rock / boulder / pillar / piling models; `scripts/water/waterline_hulls.json`).

![River](game_river.png)
*Pattern sliding downstream, foam along both banks.*

![River mouth](game_river_mouth.png)
*River meeting the sea: palettes blend under the foam collar.*

![Editor arrows](editor_river_arrows.png)
*The Water layer in the editor: one arrow per tile, longer for faster water.*

![water_flow.png](example_water_flow.png)
*`water_flow.png` for the showcase (one pixel per tile).*

## 4. Tile blending and hard edges

**Natural shores are smoothed for you.** The bake traces the outline of every water patch, smooths it, adds a gentle wobble, and cuts the shoreline tiles to that curve. Paint full water tiles and let the bake round them; half tiles are not needed for curves.

**Artificial shores keep the square.** Crisp lap line, no sand, no surf. Two ways:

1. **Textures on the land tiles** whose name contains stone, brick, tile_, floor, panels, laser, path, wood, kitchen or emerald (for example `stone_floor.png` on the quay).
2. **Edge override in the Water tool** on the water tiles along that stretch (artificial, or natural to force the smooth line next to a path). The older per-segment rectangle list `scripts/water/water_border_overrides.json` in genfanad-content-tools still works; the tile override wins.

The two styles join without a step: the line width eases across the transition over about 2.5 tiles.

**Cliffs get no sand.** Sand goes only on land marked Beach in the Water tool (section 6, step 9), and a shore takes sand and its turquoise shallows only beside marked land; the sand stops at the edge of the marked tiles. Everything else, cliffs included, keeps deep water to the face however low it lies, so nothing is a beach until it is marked. Mark the flat land of a beach and ramp it down to within half a unit of the water so the waves wash over it (the showcase beach drops 0.6 units over 8 tiles).

**Water height.** Water tiles are terrain, so the surface is their elevation. Set them 0.3 to 0.6 units below the bank; keep one body level.

**Half tiles and texture blending.** Tile Shape TL/TR/BL/BR paints water on one triangle of a tile; the shoreline follows the diagonal. Ground colour blending (Weirder Mesh, blend mask) only affects land vertex colours.

![Quay from textures](game_quay_texture.png)
*Quay built from `stone_floor.png` tiles.*

![Quay from override](game_quay_override.png)
*The same crisp edge on grass, from Edge = artificial.*

![Beach](game_beach.png)
*A gentle shore: sand, shallows and surf. The stone quay on the right gets none of it.*

![Cliff coast](game_coast_cliff.png)
*The debug coast drops 2.9 units at the shore: no sand, deep water to the edge.*

## 5. Waterfalls

A waterfall is not water that flows downhill: flow is a horizontal slide of the surface pattern and one body's surface is level. The waterfall is a separate placed effect (vertical sheet, foam collar, rings on the plunge pool, mist) drawn by the client's waterfall system.

**Placing one today**: there is no editor tool yet. Add a JSON file per effect to `maps/<layer>/<mx>_<my>/effects/` in genfanad-content-maps and compile. The showcase fall is `maps/debug/-1_1/effects/waterfall_demo.json`:

```json
{ "type": "waterfall", "x": 66.5, "z": 28.05, "top": 23.5, "bottom": 20.6, "width": 8, "facing": 0 }
```

| Field | Meaning |
| --- | --- |
| x, z | centre of the sheet in segment-local units; a fraction in front of the cliff face |
| top, bottom | elevation of the lip (upper pond surface) and of the plunge pool surface |
| width | sheet width in units (the outlet width) |
| facing | 0 faces +z (south), 90 faces +x (east), 180 faces -z (north), 270 faces -x (west) |

Build an upper pond whose water runs to the cliff edge, a one-tile cliff face, and a plunge pool below (showcase: plateau 24, upper pond 23.5, cliff row z 27, plunge pool 20.6). The sheet shows in the game and in animated recordings, never in a single still frame. Two earlier shader waterfalls were rejected on look; this one is the least reviewed part of the kit, so expect its art to change while the placement schema stays.

![Waterfall](game_waterfall.png)

## 6. Step by step in the level editor

1. **Open the segment.** `start-windows.bat` in genfanad-level-tools or the dev launcher's leveledit. Maps panel: layer, X, Y, Load.
2. **Paint the water tiles.** Buildings tab, Floor Area, Floor = `water.png`, Tile Shape = Full. Erase the floor to remove water.
3. **Set the water height** with the elevation tools or the heightmap round trip: 0.3 to 0.6 below the bank; ramp for a beach, drop for a cliff.
4. **Turn on the Water layer.** Grey = automatic body, blue / green / cyan / purple = sea / lake / river / pool override, or your colour. Arrows = flow, cross = still, orange box = artificial edge, sand-yellow land = marked beach.
5. **Open the Water tab**: Paint Tile, Paint Area, Paint Line (flow), Clear Settings (area). Picking one shows the Water panel.
6. **Tick only the rows you want to change.** Ticked rows are written to every water tile in the selection; land tiles are skipped, except by Beach.
7. **Rivers**: tick Flow, set the speed, Paint Line along each straight stretch.
8. **Still, coloured, dungeon-looking or square-edged water**: Paint Area with Body / Edge / Colour / Animation ticked.
9. **Beaches**: tick Beach and Paint Area over the flat land of the beach. Sand goes only on land marked beach, and a shore gets surf and sand only beside it; unmarked land (cliffs, rocks, grass) stays bare however low it lies. Nothing is a beach until it is marked. "Unmark" removes it.
10. **Undo** (Ctrl-Z) reverts the last paint. Clear Settings removes every water setting and the beach mark; the water tiles stay.
11. **Images (optional)**: Save Water Images writes `water_flow.png`, `water_tint.png` (RGB, grey 128 = none), `water_anim.png` (white 1, black still), `water_body.png` (G/B: sea 0,0,255 · lake 0,255,0 · river 0,255,255 · pool 0,128,128; R: 255 artificial, 128 natural, 0 auto), `water_beach.png` (land: white beach, black none); edit at tile resolution and Load Water Images.
12. **Compile and look at it in the game** (section 7). The overlay shows what you authored; the smoothed shoreline, surf and palettes exist only after the bake.

![Floor list](editor_floor_water.png) ![Layers](editor_layers.png) ![Water tab](editor_water_tab.png)

![Water panel](editor_water_panel.png)

![Overview](editor_overview.png)
*The showcase from above with the Water layer on.*

![Swamp overlay](editor_swamp_overlay.png) ![Quays overlay](editor_quays_overlay.png)

![water_body.png](example_water_body.png)
*`water_body.png`: pool override = teal block, artificial edge = red strip.*

## 7. Compile, publish, verify

```
cd genfanad-content-tools
node scripts/run_generate.js debug
```

Replace `debug` with the layer you edited (comma-separated for several; no argument = everything, slow). Output: `genfanad-static/data_client/<layer>/<mx>_<my>.zip`, which the dev client fetches. Only the shore bake changed (overrides JSON): `node scripts/water/bake_water_geometry.mjs`.

Screenshots: in genfanad-client-test, `node harness/run.mjs --config ww-water --label water` renders the ten showcase views (`harness/output/`, compared against baselines; `--update-baselines` blesses a deliberate change). New locations: add a scene to `fixtures/manifest.json` (player tile in world coordinates = segment x × 128 + local tile; azimuth 180 looks south toward +z) and extract the fixture JSON from the compiled zip. Waterfalls, whitecaps and surf motion only appear on ticked frames.

| Data | File | Written by |
| --- | --- | --- |
| Water tiles, height, per-tile water settings | `maps/<layer>/<mx>_<my>/new_mesh/mesh.json` (`texture1`/`texture2`, `elevation`, `water`) | the level editor |
| Waterfall and other placed effects | `maps/<layer>/<mx>_<my>/effects/*.json` | by hand |
| Shore / body override rectangles (older path) | `scripts/water/water_border_overrides.json` in genfanad-content-tools | by hand |
| Water image round trip | `water_*.png` beside the map | Save / Load Water Images |
| Compiled segment (`water_info`, baked `water_geometry`) | `data_client/<layer>/<mx>_<my>.zip` in genfanad-static | run_generate.js |
| Palettes, surf timing, pattern density | `client/js/shaders/ww_style.mjs` in genfanad-client | programmers |
| Per-area water strength, flow strength, lava | style profiles (Art & Looks tab) | Art & Looks |

Things that bite:

* Paint flow on every river tile down to the mouth, or the unflowed tail joins the lake or sea.
* Colour and animation change at tile edges; hide the seam at a bend or paint the whole body.
* Flow strength is 0 in the plain and dungeon profiles.
* A shore is only a beach when the land is within 0.9 units of the water at the edge and rises less than 1.6 units within two tiles.
* Texture-driven artificial edges follow the texture name; renaming a floor texture can change a harbour's shoreline.
* The editor overlay reflects authored data only.
