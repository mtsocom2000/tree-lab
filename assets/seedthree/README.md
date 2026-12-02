# SeedThree comparison assets

Source: https://github.com/SkyeShark/SeedThree @ `3151999` (MIT).

Generated with SeedThree's headless API:

```js
generate({ species: 'paperBirch', seed: 111 })
```

then exported at LOD0 through `GLTFExporter` (`binary: true`).
Materials are **flattened** for this spike: one green `MeshStandardMaterial`
for foliage meshes, one brown material for branch meshes. Textures are not
included, so compare silhouettes/geometry, not material quality.

Files:

| file | SeedThree species | seed |
|---|---|---|
| `whiteOak.glb` | whiteOak | 111 |
| `paperBirch.glb` | paperBirch | 111 |
| `weepingWillow.glb` | weepingWillow | 111 |
| `pine.glb` | pine | 111 |
| `datePalm.glb` | datePalm | 111 |

Open `compare.html?species=crown_birch&ref=paperBirch&seed=111` at the
tree-lab dev server (`http://127.0.0.1:4100/`).
