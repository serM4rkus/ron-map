# Map data files

Each `N_name.json` file in this folder describes one interactive map: its floors, its markers
and its mission objectives. The files are plain JSON (no comments allowed). TypeScript types live in
`src/app/services/game-map.service.ts` (`GameMapConfig`, `MapLayer`, `GameMarker`, `MapObjective`).

## File structure

```jsonc
{
  "layers":     [ /* floors, one image each        */ ],
  "markers":    [ /* everything drawn on the map    */ ],
  "objectives": [ /* hard / soft mission objectives */ ]
}
```

Optional top-level field: `"placeholderImage"` – shown instead of the layers while a map is
under construction.

Markers are conventionally ordered in sections: spawns, stairways, objective markers, then any
extra markers (comms, PCs, cameras, …). Searching for a `"type"` value (e.g. `"type": "spawn"`) is the
quickest way to jump to a section.

## Layers (floors)

```json
{
  "id": "floor1",
  "name": "First Floor",
  "imageUrl": "./maps/10_voll_health_house/voll_health_house_floor1.webp",
  "zIndex": 2,
  "isDefault": true
}
```

| Field       | Required | Notes                                                                 |
|-------------|----------|-----------------------------------------------------------------------|
| `id`        | yes      | Unique within the file. Referenced by `marker.layerId`.               |
| `name`      | yes      | Shown in the floor switcher. Also used by `objective.floorName`.      |
| `imageUrl`  | yes      | Path under `public/` (e.g. `public/maps/<folder>/<file>.webp`).        |
| `zIndex`    | yes      | Stacking order of the floor image.                                     |
| `isDefault` | no       | Floor shown first. At most one layer; otherwise the first layer is used. |

## Markers

```json
{
  "id": "spawn1",
  "x": 42.14,
  "y": 89.92,
  "title": "Parking Lot",
  "description": "Parking Lot",
  "type": "spawn",
  "layerId": "ground"
}
```

| Field             | Required | Notes                                                                                   |
|-------------------|----------|-----------------------------------------------------------------------------------------|
| `id`              | yes      | Unique within the file. Referenced by `connections` and `objective.markerIds`.         |
| `x`, `y`          | yes      | Position in **percent** of the floor image (0–100), origin top-left.                    |
| `title`           | yes      | Marker name / tooltip.                                                                  |
| `description`     | no       | Text shown in the detail panel.                                                         |
| `type`            | yes      | One of the marker types below.                                                          |
| `layerId`         | no*      | Floor the marker belongs to. *Needed on multi-floor maps.                               |
| `color`, `icon`, `svgIconUrl` | no | Override the look defined by the marker type.                                  |
| `connections`     | no       | Stairs navigation targets (see below).                                                  |
| `autoNavigateAll` | no       | Jump straight to the first connection and pulse all connected markers on that floor.   |

Tip: hovering the map in the running app shows the cursor's X/Y percentage in the coordinate
tracker. Copy those values into `x` / `y`.

### Marker types

Defined in `src/app/config/marker-types.config.ts` (icon, colour, legend visibility, behaviour):

`spawn`, `hard_objective`, `soft_objective`, `stairs_down`, `stairs_up`, `stairs_up_down`,
`comms`, `explosion`, `entrance`, `key_card`, `pc`, `light_off`, `private`, `magnetic_doors`,
`camera`, `phone`, `password`, `user_bomb`, `user_death_threat`, `user_trap`, `user_suspect`,
`user_hostage`

The `stairs_*` types are navigable: clicking them switches floors using `connections`.
The `user_*` types are personal-only markers: they are stored in the browser's local storage and are
rejected by map JSON validation. Do not add them to curated map files.

### Stairs / connections

Simple form – list of target marker ids:

```json
{
  "id": "stairs_down1",
  "x": 53.11,
  "y": 8.21,
  "title": "To First Floor",
  "type": "stairs_down",
  "layerId": "floor2",
  "connections": ["stairs_up2"]
}
```

Labelled form – used when one staircase leads to several floors (a choice modal is shown):

```json
{
  "id": "stairs_up_down1",
  "x": 57.65,
  "y": 56.31,
  "title": "To Roof / To First Floor",
  "type": "stairs_up_down",
  "layerId": "floor2",
  "connections": [
    { "targetId": "stairs_down3", "label": "To Roof" },
    { "targetId": "stairs_up3", "label": "To First Floor" }
  ]
}
```

Remember to add the reverse connection on the target marker so navigation works both ways.

## Objectives

```json
{
  "id": "obj1",
  "title": "Locate Voll's Office Computer",
  "description": "Find and seize the laptop and hard drives belonging to Amos Voll",
  "type": "hard",
  "markerIds": ["hard_objective1"],
  "floorName": "First Floor"
}
```

| Field         | Required | Notes                                                           |
|---------------|----------|-----------------------------------------------------------------|
| `id`          | yes      | Unique within the file.                                         |
| `title`       | yes      | Shown in the objectives panel.                                  |
| `description` | no       |                                                                 |
| `type`        | yes      | `"hard"` or `"soft"`.                                           |
| `markerIds`   | no       | Markers for the "locate" button (a pick list if several); hidden once the objective is ticked complete. Must exist in `markers`. |
| `floorName`   | no       | Display name of the floor (matches a `layer.name`).             |

Objectives without `markerIds` (e.g. "Bring order to chaos.") are general mission goals.

## Minimal complete example

```json
{
  "layers": [
    { "id": "ground", "name": "Ground Floor", "imageUrl": "./maps/27_pier/pier_ground.webp", "zIndex": 0, "isDefault": true }
  ],
  "markers": [
    { "id": "spawn1", "x": 42.14, "y": 89.92, "title": "Parking Lot", "type": "spawn", "layerId": "ground" },
    { "id": "soft_objective1", "x": 53.34, "y": 59.62, "title": "Chemical weapon cargo.", "type": "soft_objective", "layerId": "ground" }
  ],
  "objectives": [
    { "id": "obj_order", "title": "Bring order to chaos.", "description": "Arrest or neutralize any contact at the scene", "type": "hard" },
    { "id": "obj1", "title": "Report Chemical weapon cargo.", "type": "soft", "markerIds": ["soft_objective1"], "floorName": "Ground Floor" }
  ]
}
```

## Adding a new map

1. Put the floor images in `public/maps/<N_name>/` (`.webp`).
2. Create `src/app/config/maps/<N_name>.json` following the structure above.
3. Add an entry to `GAME_MAPS_METADATA` in `src/app/config/game-maps-metadata.config.ts`:
   ```ts
   loader: () => import('./maps/<N_name>.json').then(m => parseMapConfig(m.default, '<metadata id>'))
   ```
   The route is prerendered and added to `sitemap.xml` automatically on `npm run build`.
4. Run `npm test`. `game-maps-metadata.spec.ts` validates every map: unique ids, x/y within
   0–100, known marker types, and that `layerId`, `connections` and `markerIds` point to existing
   entries. The same checks log errors in the browser console at runtime.

## Edit mode (?edit=1)

Add `?edit=1` to a map URL and click the floor image to open the marker JSON modal. Set its id, title,
description and type, then copy the live JSON preview and paste it into the map's JSON file. Personal
markers created from the add-marker palette are saved only in this browser's local storage; they are
never added to map JSON files.

## Translations

Map JSON remains the English source. New marker, objective, layer, floor, or connection text falls
back to English until its exact source string is added to the `content` section of each
`src/app/i18n/<lang>.json` pack. Run `npm run i18n:report` to find missing entries.
