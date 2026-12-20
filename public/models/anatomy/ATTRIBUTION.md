# 3D Medical Atlas Assets — Attribution & Licensing

All 3D anatomical meshes in `public/models/anatomy/` are derived from open-source scientific anatomy datasets and converted to Draco-compressed glTF Binary (`.glb`) format in one shared adult coordinate system (meters, Y-up, anterior +Z).

## Required Attributions

1. **Z-Anatomy** (`skeletal.glb`, `visceral.glb`, `cardiovascular.glb`, `brain.glb`, `spleen.glb`)
   - Attribution: **Z-Anatomy — The open source atlas of anatomy — CC BY-SA 4.0**
   - Source repository: https://github.com/Z-Anatomy/Models-of-human-anatomy
   - Browser-optimized GLB export pipeline reference: https://github.com/nqwrc/3d-anatomy
   - License: [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/)
   - Modifications made: Filtered out peripheral limb nerves, microscopic distal vascular twigs, and enveloping serosal sacs (`Pleura`, `Greater omentum`, `Falx cerebri`) for clean clinical inspection and mobile WebGL performance; retained Draco compression.

2. **BodyParts3D / Anatomography** (`body_surface.glb`, and foundational source of Z-Anatomy)
   - Attribution: **BodyParts3D, © The Database Center for Life Science (DBCLS) licensed under CC Attribution-Share Alike 2.1 Japan**
   - Official archive: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
   - Source mesh: `FJ2810.obj` (`FMA7163` — Adult Human Skin) from `partof_BP3D_4.0_obj_99.zip`
   - License: [Creative Commons Attribution-ShareAlike 2.1 Japan (CC BY-SA 2.1 JP)](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en)
   - Modifications made: Isolated outer epidermal connected surface (`comp 0`), oriented normals strictly outward, converted millimeters (Z-up) to Z-Anatomy's meter (Y-up) coordinate system, simplified via Meshoptimizer, and encoded with Draco compression.

## ShareAlike Compliance

Any derivative 3D mesh files redistributed from this folder remain licensed under **CC BY-SA 4.0** (compatible with **CC BY-SA 2.1 Japan**). See `License.txt` in this folder for full upstream credit details.
