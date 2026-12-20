"""
Blender Python Export Script — Z-Anatomy (.blend) to Draco-Compressed GLB Atlas
===============================================================================

Sources & Licenses:
  - Z-Anatomy: The open-source atlas of human anatomy
    https://github.com/Z-Anatomy/Models-of-human-anatomy
    License: Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)
  - BodyParts3D: The Database Center for Life Science (DBCLS)
    https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
    License: Creative Commons Attribution-ShareAlike 2.1 Japan (CC BY-SA 2.1 JP)

Usage (Blender 4.0+):
  1. Download Z-Anatomy from https://github.com/Z-Anatomy/Models-of-human-anatomy
     and extract Z-Anatomy.zip to locate Startup.blend.
  2. Run headless from terminal:
       blender --background Startup.blend --python scripts/export_z_anatomy_glb.py -- \
         --out public/models/anatomy
  3. For the adult body surface (skin), download partof_BP3D_4.0_obj_99.zip from
     https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/ , extract FJ2810.obj
     (FMA7163 Skin), isolate the largest connected component (outer epidermal surface),
     apply the BodyParts3D-to-Z-Anatomy meter transform:
       (gx, gy, gz) = (x / 1000 + 0.0005, z / 1000 + 0.0735, -y / 1000 - 0.0920)
     and export with Draco compression to public/models/anatomy/body_surface.glb.
"""

import os
import sys
import bpy  # type: ignore

SYSTEM_COLLECTIONS = {
    "skeletal": ["Skeletal system", "Skeleton"],
    "visceral": ["Visceral system", "Viscera", "Digestive", "Respiratory", "Urinary"],
    "cardiovascular": ["Cardiovascular system", "Heart", "Arteries", "Veins"],
    "brain": ["Nervous system", "Brain", "Central nervous system"],
    "spleen": ["Lymphatic system", "Spleen"],
}


def parse_output_dir() -> str:
    argv = sys.argv
    if "--" in argv:
        extra = argv[argv.index("--") + 1 :]
        if "--out" in extra:
            idx = extra.index("--out")
            if idx + 1 < len(extra):
                return os.path.abspath(extra[idx + 1])
    return os.path.abspath("public/models/anatomy")


def deselect_all_explicitly() -> None:
    for obj in bpy.data.objects:
        obj.select_set(False)


def collect_meshes_for_keywords(keywords: list[str]) -> list:
    matches = []
    kw_lower = [k.lower() for k in keywords]
    for col in bpy.data.collections:
        if any(k in col.name.lower() for k in kw_lower):
            for obj in col.all_objects:
                if obj.type != "MESH":
                    continue
                # Skip Z-Anatomy label markers (.j / .g) and 1-polygon insertion anchors
                if obj.name.endswith((".j", ".g")) or len(obj.data.polygons) <= 1:
                    continue
                obj["za_name"] = obj.name
                matches.append(obj)
    return list({id(o): o for o in matches}.values())


def export_system_glb(name: str, objects: list, out_dir: str) -> None:
    if not objects:
        print(f"[skip] No mesh objects matched system '{name}'")
        return
    deselect_all_explicitly()
    for obj in objects:
        obj.hide_viewport = False
        obj.hide_set(False)
        obj.select_set(True)

    out_path = os.path.join(out_dir, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_extras=True,
        export_yup=True,
        export_normals=True,
        export_materials="PLACEHOLDER",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
    )
    print(f"[ok] Exported {len(objects)} meshes -> {out_path}")


def main() -> None:
    out_dir = parse_output_dir()
    os.makedirs(out_dir, exist_ok=True)
    for sys_name, keywords in SYSTEM_COLLECTIONS.items():
        objs = collect_meshes_for_keywords(keywords)
        export_system_glb(sys_name, objs, out_dir)
    deselect_all_explicitly()


if __name__ == "__main__":
    main()
