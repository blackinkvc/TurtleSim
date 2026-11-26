"""用 Blender 无头模式生成低模占位龟并导出 GLB。

用法：
    blender --background --python tools/blender/export_turtle.py -- --species mauremys_reevesii
可选参数：
    --out 自定义输出路径（默认 assets/species/<species>/model.glb）

P0 只验证管线与导出流程；骨骼、动画与真实造型在 P1 补齐。
"""

import argparse
import os
import sys

import bpy


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--species", default="mauremys_reevesii")
    parser.add_argument("--out", default="")
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for material in list(bpy.data.materials):
        bpy.data.materials.remove(material)


def make_material(name, rgba):
    material = bpy.data.materials.new(name=name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = 0.8
    return material


def add_sphere(name, location, scale, material):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    return obj


def add_cone(name, location, rotation, scale, material):
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.06, depth=0.12, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = rotation
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(material)
    return obj


def build_turtle():
    shell_mat = make_material("Shell", (0.34, 0.43, 0.27, 1.0))
    skin_mat = make_material("Skin", (0.49, 0.58, 0.37, 1.0))

    parts = [
        add_sphere("Shell", (0.0, 0.0, 0.17), (0.34, 0.26, 0.17), shell_mat),
        add_sphere("Head", (0.0, -0.32, 0.14), (0.09, 0.11, 0.075), skin_mat),
        add_sphere("LegFL", (0.2, -0.14, 0.08), (0.07, 0.09, 0.05), skin_mat),
        add_sphere("LegFR", (-0.2, -0.14, 0.08), (0.07, 0.09, 0.05), skin_mat),
        add_sphere("LegBL", (0.2, 0.14, 0.08), (0.07, 0.09, 0.05), skin_mat),
        add_sphere("LegBR", (-0.2, 0.14, 0.08), (0.07, 0.09, 0.05), skin_mat),
        add_cone("Tail", (0.0, 0.3, 0.1), (1.5708, 0.0, 0.0), (0.5, 0.5, 0.5), skin_mat),
    ]

    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()

    turtle = bpy.context.active_object
    turtle.name = "TurtleP0"
    return turtle


def export_glb(path):
    directory = os.path.dirname(path)
    if directory:
        os.makedirs(directory, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.active_object.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
    )


def main():
    args = parse_args()
    clear_scene()
    build_turtle()

    out = args.out or os.path.join(
        "assets", "species", args.species, "model.glb"
    )
    export_glb(out)
    print(f"[export_turtle] wrote {out}")


if __name__ == "__main__":
    main()
