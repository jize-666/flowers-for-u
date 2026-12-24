"""Build the garden tree from the author's own portfolio tree, without its face.

    pip install bpy
    python tools/build_tree.py --source <portfolio checkout>
    npm run models

The branches, roots and bark come from the original scripts, so the tree keeps
its shape. Only the trunk is laid again: the original carves a face into it,
here the bark simply closes. Nothing is hung from the branches.

Writes blender/models/tree.glb, static/models/tree-branches.json (the lines the
hanging tendrils grow from) and static/textures/bark-*.webp.
"""
import argparse
import json
import sys
from math import cos, pi, sin, sqrt, tau
from pathlib import Path
from random import Random

import bpy
from mathutils import Matrix, Vector, noise

HERE = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--source", type=Path, required=True)
source = parser.parse_args().source.resolve()
sys.path.insert(0, str(source / "blender"))

from lib.common import reset_scene, seed, surface_material  # noqa: E402
from tree import branches, materials, periderm, roots, trunk  # noqa: E402

HEIGHT = trunk.HEIGHT


def bark_surface(angle, z, inset=0.0):
    """The original twisted trunk, minus every term that shapes a face."""
    cx = 0.055 * sin(1.63 * z) - 0.024
    cy = -0.023 * z + 0.035 * sin(1.38 * z)
    fork = min(1, max(0, (z - 3.60) / 1.16))
    cy -= 0.36 * fork * fork * (3 - 2 * fork)
    grain = angle - 0.91 * z / HEIGHT + 0.10 * sin(1.81 * z + 2 * angle) + 0.04 * sin(3.2 * z - angle)
    growth = trunk._radius(z)
    radius = growth * (1 + 0.095 * cos(6 * grain + 1.04 * sin(2 * grain + 0.6)) + 0.038 * cos(9 * grain - 1.0))
    radius += growth * (0.024 * sin(17 * grain + sin(6 * grain - z))
                        - 0.052 * (0.5 + 0.5 * cos(23 * grain + 1.6 * sin(4 * grain))) ** 5)
    radius += growth * 0.034 * noise.noise(Vector((2.4 * sin(angle), 2.4 * cos(angle), z * 1.4)))
    for knot, level, width, length, bulge in trunk.BURLS:
        da = (angle - knot + pi) % tau - pi
        dz = z - level
        if abs(da) < width * 2.3 and abs(dz) < length * 2.3:
            distance = sqrt(((da + 0.19 * dz) / width) ** 2 + (dz / length) ** 2)
            radius += bulge * (trunk._bell(distance) - 0.85 * trunk._bell(distance / 0.32))
            radius += 0.037 * trunk._bell((distance - 0.72) / 0.13)
    crown = max(0, (z - 4.22) / (HEIGHT - 4.22))
    top = z + crown * 0.10 * sin(4 * angle + 0.8)
    return cx + (radius - inset) * sin(angle), cy + (radius - inset) * cos(angle), top


def build_trunk(bark):
    sides, levels = 132, 78
    vertices, faces, uvs = [], [], []
    for row in range(levels + 1):
        for col in range(sides):
            vertices.append(bark_surface((col / sides - 0.5) * tau, HEIGHT * row / levels))

    def bark_uv(col, row):
        angle, z = (col / sides - 0.5) * tau, HEIGHT * row / levels
        return angle - 0.91 * z / HEIGHT + 0.08 * sin(1.8 * z + 2 * angle), z

    for row in range(levels):
        for col in range(sides):
            following = (col + 1) % sides
            low, high = row * sides, (row + 1) * sides
            faces.append((low + following, low + col, high + col, high + following))
            uvs.append((bark_uv(col + 1, row), bark_uv(col, row), bark_uv(col, row + 1), bark_uv(col + 1, row + 1)))
    mesh = bpy.data.meshes.new("Trunk")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    mesh.materials.append(bark)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    layer = mesh.uv_layers.new(name="Bark Grain")
    layer.uv.foreach_set("vector", [value for face in uvs for pair in face for value in pair])
    obj = bpy.data.objects.new("Batang", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


lines = []


def remember(points, radii):
    lines.append([(Vector(p), r) for p, r in zip(points, radii)])


def prepare():
    """Use the plain bark everywhere and note each branch as it is drawn."""
    trunk._surface = periderm._surface = bark_surface
    # These bark flakes frame the eyes; a gap this wide makes the original skip them.
    periderm.fault_section = lambda z: (0.0, 1e9)
    materials._face_weight = lambda point: 0.0

    class Spine(branches.Spine):
        # Fewer rings than the close-up portfolio tree needs.
        def __init__(self, controls, radii, spacing):
            super().__init__(controls, radii, spacing * 1.55)

    class Builder(branches.MeshBuilder):
        def tube(self, points, radii, sides=8, **options):
            remember(points, radii)
            super().tube(points, radii, sides=max(5, round(sides * 0.8)), **options)

    leader = branches._leader_mesh

    def leader_mesh(builder, spine, phase):
        remember(spine.points, spine.radii)
        leader(builder, spine, phase)

    branches.Spine, branches.MeshBuilder, branches._leader_mesh = Spine, Builder, leader_mesh


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        world = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = world
        for layer in obj.data.uv_layers:
            layer.name = "UVMap"
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = objects[0].data.name = name
    return objects[0]


def save_branches(path):
    """Branch lines in the coordinates of the web model: x, y up, z towards the viewer, radius."""
    kept = []
    for line in lines:
        flat, last = [], None
        for i, (point, radius) in enumerate(line):
            if last is None or (point - last).length > 0.26 or i == len(line) - 1:
                flat += [round(v, 2) for v in (-point.x, point.z, point.y)] + [round(radius, 3)]
                last = point
        kept.append(flat)
    path.write_text(json.dumps(kept, separators=(",", ":")) + "\n")
    print(f"{path.name}: {len(kept)} branches")


def save_textures():
    for name, target in (("base.jpg", "bark-color.webp"), ("normal.jpg", "bark-normal.webp")):
        image = bpy.data.images.load(str(source / "assets/textures/bark" / f"bark_brown_02_{name}"))
        if "normal" in name:
            image.colorspace_settings.name = "Non-Color"
        image.scale(1024, 1024)
        image.file_format = "WEBP"
        image.save(filepath=str(HERE / "static/textures" / target), quality=68)


def main():
    prepare()
    reset_scene()
    seed(202)
    bark = surface_material("Bark", "#8a7a80", roughness=0.9)
    glow = surface_material("RootGlow", "#3FF0FF")
    build_trunk(bark)
    periderm.add_bark_plates(bpy.data.objects["Batang"])
    branches.build_branches({"Bark": bark})
    roots.build_roots({"Bark": bark, "RootGlow": glow})
    bpy.context.view_layer.update()
    scene = bpy.context.scene
    for obj in list(scene.objects):
        materials.apply_bark_tint(obj)
    wood = join([o for o in scene.objects if o.type == "MESH" and o.name != "Urat_Akar"], "Wood")
    lighter = wood.modifiers.new("Lighter", "DECIMATE")
    lighter.ratio = 0.62
    bpy.ops.object.modifier_apply(modifier=lighter.name)
    veins = bpy.data.objects["Urat_Akar"]
    veins.name = veins.data.name = "Veins"
    for obj in [o for o in scene.objects if o.type != "MESH"]:
        bpy.data.objects.remove(obj)
    for obj in (wood, veins):
        obj.data.transform(Matrix.Rotation(pi, 4, "Z"))
        obj.data.calc_loop_triangles()
        print(obj.name, len(obj.data.loop_triangles), "triangles")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.export_scene.gltf(
        filepath=str(HERE / "blender/models/tree.glb"), export_format="GLB", export_yup=True,
        export_materials="PLACEHOLDER", export_vertex_color="ACTIVE", export_animations=False,
    )
    save_branches(HERE / "static/models/tree-branches.json")
    save_textures()


main()
