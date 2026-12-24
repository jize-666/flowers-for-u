"""Create original, editable flower assets. Uses only the Python standard library.

The GLBs use glTF 2.0, separate named parts, vertex colors, and a Closed
morph target on each petal. The browser combines parts into one draw call
per flower, while preserving the information needed to animate growth.
"""
from __future__ import annotations

import array
import json
import math
from pathlib import Path
import random
import struct

ROOT = Path(__file__).resolve().parents[1]
TAU = math.tau


def normalize(v):
    length = math.sqrt(sum(x * x for x in v)) or 1.0
    return tuple(x / length for x in v)


def normal_vectors(vertices, faces):
    result = [[0.0, 0.0, 0.0] for _ in vertices]
    for a, b, c in faces:
        p, q, r = vertices[a], vertices[b], vertices[c]
        u = [q[i] - p[i] for i in range(3)]
        v = [r[i] - p[i] for i in range(3)]
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        for index in (a, b, c):
            for axis in range(3):
                result[index][axis] += n[axis]
    return [normalize(v) for v in result]


def linear(hex_color):
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb)


def mix(a, b, t):
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(len(a)))


class GLB:
    def __init__(self, name, height):
        self.binary = bytearray()
        self.height = height
        self.tilt = 0.85
        self.doc = {
            "asset": {"version": "2.0", "generator": "Flowers For You / original procedural assets"},
            "scene": 0, "scenes": [{"nodes": [0]}],
            "nodes": [{"name": name, "children": [], "extras": {"height": height, "assetVersion": 1}}],
            "meshes": [], "buffers": [], "bufferViews": [], "accessors": [],
            "materials": [{"name": "Botanical satin", "doubleSided": True,
                           "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.05, "roughnessFactor": 0.43}}],
        }

    def accessor(self, data, kind, component=5126, target=34962, bounds=False):
        flat = [x for row in data for x in row] if kind != "SCALAR" else data
        raw = array.array("f" if component == 5126 else "I", flat)
        import sys
        if sys.byteorder != "little":
            raw.byteswap()
        while len(self.binary) % 4:
            self.binary.append(0)
        view = len(self.doc["bufferViews"])
        self.doc["bufferViews"].append({"buffer": 0, "byteOffset": len(self.binary), "byteLength": len(raw) * raw.itemsize, "target": target})
        self.binary.extend(raw.tobytes())
        acc = {"bufferView": view, "componentType": component, "count": len(data), "type": kind}
        if bounds:
            acc["min"] = [min(row[i] for row in data) for i in range(3)]
            acc["max"] = [max(row[i] for row in data) for i in range(3)]
        self.doc["accessors"].append(acc)
        return len(self.doc["accessors"]) - 1

    def mesh(self, name, vertices, faces, colors, part, pivot=(0, 0, 0), closed=None, emission=0.0, detail=None):
        normals = normal_vectors(vertices, faces)
        primitive = {
            "attributes": {"POSITION": self.accessor(vertices, "VEC3", bounds=True),
                           "NORMAL": self.accessor(normals, "VEC3"),
                           "COLOR_0": self.accessor(colors, "VEC3")},
            "indices": self.accessor([i for f in faces for i in f], "SCALAR", 5125, 34963),
            "material": 0,
        }
        if detail:
            # Across (-1 to 1), along (0 to 1) and a seed: the shader draws veins with it.
            primitive["attributes"]["_DETAIL"] = self.accessor(detail, "VEC3")
        mesh = {"name": name, "primitives": [primitive]}
        if closed:
            closed_normals = normal_vectors(closed, faces)
            primitive["targets"] = [{
                "POSITION": self.accessor([tuple(b[i] - a[i] for i in range(3)) for a, b in zip(vertices, closed)], "VEC3", bounds=True),
                "NORMAL": self.accessor([tuple(b[i] - a[i] for i in range(3)) for a, b in zip(normals, closed_normals)], "VEC3"),
            }]
            mesh["weights"] = [0.0]
            mesh["extras"] = {"targetNames": ["Closed"]}
        self.doc["meshes"].append(mesh)
        self.doc["nodes"][0]["children"].append(len(self.doc["nodes"]))
        self.doc["nodes"].append({"name": name, "mesh": len(self.doc["meshes"]) - 1,
                                  "extras": {"part": part, "pivot": list(pivot), "emission": emission}})

        if part >= 2:
            c, s = math.cos(self.tilt), math.sin(self.tilt)
            h = self.height
            self.doc["nodes"][-1]["matrix"] = [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, h - h * c, -h * s, 1]

    def save(self, path):
        self.doc["buffers"] = [{"byteLength": len(self.binary)}]
        encoded = json.dumps(self.doc, separators=(",", ":")).encode()
        encoded += b" " * ((-len(encoded)) % 4)
        self.binary.extend(b"\0" * ((-len(self.binary)) % 4))
        header = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(encoded) + 8 + len(self.binary))
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(header + struct.pack("<I4s", len(encoded), b"JSON") + encoded + struct.pack("<I4s", len(self.binary), b"BIN\0") + self.binary)
        print(f"{path.name}: {path.stat().st_size / 1024:.0f} KiB")


def grid_faces(rows, cols):
    faces = []
    for i in range(rows - 1):
        for j in range(cols - 1):
            a = i * cols + j
            faces.extend([(a, a + cols, a + 1), (a + 1, a + cols, a + cols + 1)])
    return faces


def stem(asset, height):
    vertices, colors = [], []
    rows, sides = 35, 10
    for i in range(rows):
        t = i / (rows - 1)
        radius = (0.031 * (1 - t) + 0.019 * t)
        for j in range(sides + 1):
            a = j / sides * TAU
            vertices.append((math.cos(a) * radius, height * t, math.sin(a) * radius))
            colors.append(mix(linear("274e40"), linear("719171"), 0.3 + 0.45 * t + 0.2 * math.cos(a)))
    asset.mesh("Stem", vertices, grid_faces(rows, sides + 1), colors, 0)


def leaf(asset, name, y, angle, length, width):
    vertices, colors, detail = [], [], []
    rows, cols = 18, 11
    direction = (math.cos(angle), math.sin(angle))
    for i in range(rows):
        t = i / (rows - 1)
        w = width * max(0.002, math.sin(math.pi * t)) ** 0.8
        for j in range(cols):
            s = j / (cols - 1) * 2 - 1
            x = length * t
            z = w * s
            rise = 0.65 * length * t + 0.13 * math.sin(t * math.pi) - abs(s) ** 1.5 * w * 0.33
            vertices.append((x * direction[0] - z * direction[1], y + rise, x * direction[1] + z * direction[0]))
            rib = math.exp(-abs(s) * 22) * 0.26
            colors.append(mix(linear("183d34"), linear("749568"), min(0.88, 0.26 + rib + 0.2 * t)))
            detail.append((s, t, angle % 1))
    asset.mesh(name, vertices, grid_faces(rows, cols), colors, 1, (0, y, 0), detail=detail)


def smoothstep(a, b, x):
    x = max(0.0, min(1.0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


def petal_width(kind, width, t):
    if kind == "tulip":
        return width * max(0.001, math.sin(math.pi * t * 0.92)) ** 0.62
    if kind == "peony":
        w = width * (0.20 + 0.80 * math.sin(math.pi * min(1, t * 0.70)))
        return w * math.sqrt(max(0.0, 1 - max(0.0, (t - 0.72) / 0.28) ** 2 * 0.55))
    # Narrow claw, widest near two thirds, then a broad rounded tip.
    w = width * (0.16 + 0.84 * math.sin(math.pi * min(1, t * 0.76)) ** (1.25 if kind == "cosmos" else 1.0))
    return w * math.sqrt(max(0.0, 1 - max(0.0, (t - 0.80) / 0.20) ** 2 * 0.40))


PEONY = [
    # count, length, width, pitch at the base, pitch at the tip, start radius, start height
    (8, 0.98, 0.40, 17, 1, 0.10, 0.00),
    (8, 0.89, 0.36, 30, 8, 0.10, 0.03),
    (8, 0.79, 0.31, 41, 20, 0.10, 0.05),
    (7, 0.62, 0.26, 54, 40, 0.10, 0.06),
    (6, 0.44, 0.20, 64, 62, 0.11, 0.06),
]


def sweep(length, start, end, t):
    """Follow a petal whose pitch turns steadily; returns run, rise and pitch."""
    run = rise = 0.0
    for k in range(12):
        pitch = math.radians(start + (end - start) * t * (k + 0.5) / 12)
        run += math.cos(pitch) * length * t / 12
        rise += math.sin(pitch) * length * t / 12
    return run, rise, math.radians(start + (end - start) * t)


def peony_petal(asset, name, height, spec, colors, above, beside):
    """Broad, cupped and ruffled petals for the one flower that leads the garden."""
    vertices, closed, tones, detail = [], [], [], []
    rows, cols = 22, 17
    _, _, _, start, end, inner, lift = PEONY[spec["layer"]]
    layer, length, width, angle, phase = (spec[key] for key in ("layer", "length", "width", "angle", "phase"))
    heart, middle, edge = (linear(c) for c in colors)
    end += spec["droop"] * 160
    for i in range(rows):
        t = i / (rows - 1)
        w = petal_width("peony", width, t)
        for j in range(cols):
            s = j / (cols - 1) * 2 - 1
            arch = math.sin(math.pi * t)
            # The tip is a broad curve with a shallow heart-shaped dip.
            along = t * (1 - 0.19 * abs(s) ** 2.4 * t ** 3 - 0.030 * (1 - s * s) ** 4 * t ** 10)
            run, rise, pitch = sweep(length, start, end, along)
            ruffle = (0.022 * math.sin(s * 5 + phase) + 0.010 * math.sin(s * 9 + phase * 2)) * t ** 4 * (length / 1.1)
            cup = 0.17 * width / 0.4 * s * s * (0.35 + 0.65 * arch) + 0.05 * s * smoothstep(0.1, 0.7, t) + ruffle
            radius = inner + run - math.sin(pitch) * cup
            y = height + lift + rise + math.cos(pitch) * cup
            across = w * s
            x = radius * math.cos(angle) - across * math.sin(angle)
            z = radius * math.sin(angle) + across * math.cos(angle)
            vertices.append((x, y, z))
            bud_r = 0.012 + 0.058 * (1 - t) + math.sin(t * math.pi) * (0.25 - layer * 0.035)
            bud_t = across * 0.34
            closed.append((bud_r * math.cos(angle) - bud_t * math.sin(angle), height + layer * 0.012 + t * (0.80 - layer * 0.05),
                           bud_r * math.sin(angle) + bud_t * math.cos(angle)))
            # Inner rings hold on to the heart colour; outer rings pale towards pearl.
            fade = max(0, min(1, t ** 1.05 * (1.10 - layer * 0.10) + spec["tone"] * arch))
            rgb = mix(heart, middle, smoothstep(0.0, 0.55, fade)) if fade < 0.55 else mix(middle, edge, smoothstep(0.50, 1.0, fade))
            shade = max(contact_shadow(x, z, above) * (1 - layer * 0.12), 0.8 * contact_shadow(x, z, beside) * smoothstep(0.2, -0.5, s))
            tones.append(tuple(c * (1 - shade * amount) for c, amount in zip(rgb, (0.26, 0.50, 0.44))))
            detail.append((s, t, spec["seed"]))
    asset.mesh(name, vertices, grid_faces(rows, cols), tones, 2, (0, height, 0), closed, 0.0, detail)


def petal_spec(kind, angle, length, width, layer, rng):
    """No two petals of a real flower match in length, droop or twist."""
    return {
        "kind": kind, "layer": layer, "width": width,
        "angle": angle + rng.uniform(-0.05, 0.05), "length": length * rng.uniform(0.94, 1.05),
        "droop": rng.uniform(-0.05, 0.05), "twist": rng.uniform(-0.03, 0.03),
        "phase": rng.uniform(0, TAU), "seed": rng.random(), "tone": rng.uniform(-0.07, 0.07),
    }


def contact_shadow(x, z, casters):
    """Soft shade baked where another petal lies directly above this point."""
    shade = 0.0
    for other in casters:
        c, s = math.cos(other["angle"]), math.sin(other["angle"])
        along, across = x * c + z * s, abs(z * c - x * s)
        t = (along - 0.07) / other.get("reach", other["length"])
        if t < 0 or t > 1.25:
            continue
        gap = across - petal_width(other["kind"], other["width"], min(1, t))
        shade = max(shade, (1 - smoothstep(-0.03, 0.075, gap)) * (1 - smoothstep(0.96, 1.16, t)))
    return shade


def petal(asset, name, height, spec, base, tip, above=(), beside=()):
    vertices, closed, colors, detail = [], [], [], []
    rows, cols = 25, 17
    kind, layer, length, width, angle = (spec[key] for key in ("kind", "layer", "length", "width", "angle"))
    base_rgb, tip_rgb = linear(base), linear(tip)
    for i in range(rows):
        t = i / (rows - 1)
        w = petal_width(kind, width, t)
        for j in range(cols):
            s = j / (cols - 1) * 2 - 1
            arch = math.sin(math.pi * t)
            if kind == "tulip":
                # Three inner petals sit inside three outer ones.
                radius = (0.09 + length * 0.52 * math.sin(t * math.pi * 0.63)) * (1 - 0.13 * layer) - 0.05 * s * s * arch
                y = height + length * (t * 0.95 - 0.07 * abs(s) ** 2.2 * t ** 5)
            else:
                notch = 0.010 * math.cos(s * 3 * math.pi) * t ** 9 if kind == "cosmos" else 0.0
                radius = 0.07 + length * (t - 0.12 * abs(s) ** 2.5 * t ** 4) + notch
                y = height + layer * 0.055 + 0.23 * t * t - 0.08 * arch + 0.09 * s * s * arch
                y += spec["droop"] * t * t - 0.10 * t ** 4 + spec["twist"] * s * t
                # Each petal tucks one side under its neighbour, as in a real whorl.
                y += 0.050 * s * smoothstep(0.1, 0.7, t)
                y += 0.014 * math.sin(s * 5 + spec["phase"]) * t ** 3
            tangential = w * s
            x = radius * math.cos(angle) - tangential * math.sin(angle)
            z = radius * math.sin(angle) + tangential * math.cos(angle)
            vertices.append((x, y, z))
            bud_r = 0.08 + math.sin(t * math.pi) * 0.11 + layer * 0.008
            bud_t = w * s * 0.20
            closed.append((bud_r * math.cos(angle) - bud_t * math.sin(angle),
                           height + layer * 0.025 + t * length * 0.95,
                           bud_r * math.sin(angle) + bud_t * math.cos(angle)))
            fade = max(0, min(1, 0.03 + 0.97 * t ** 1.15 - 0.10 * (1 - abs(s)) * arch + spec["tone"] * arch))
            rgb = mix(base_rgb, tip_rgb, fade)
            if kind == "tulip":
                shade = layer * smoothstep(0.35, 0.95, abs(s)) * 0.8
            else:
                shade = max(contact_shadow(x, z, above), 0.85 * contact_shadow(x, z, beside) * smoothstep(0.2, -0.5, s))
            # Shaded petal tissue turns deeper and warmer, never grey.
            colors.append(tuple(c * (1 - shade * amount) for c, amount in zip(rgb, (0.34, 0.52, 0.44))))
            detail.append((s, t, spec["seed"]))
    asset.mesh(name, vertices, grid_faces(rows, cols), colors, 2, (0, height, 0), closed, 0.0, detail)


def sphere(asset, name, center, radius, color, part=3, emission=0.65, squash=1):
    vertices, colors = [], []
    rows, cols = 10, 17
    for i in range(rows):
        phi = math.pi * (i + 0.001) / (rows - 1 + 0.002)
        for j in range(cols):
            theta = TAU * j / (cols - 1)
            vertices.append((center[0] + radius * math.sin(phi) * math.cos(theta),
                             center[1] + radius * math.cos(phi) * squash,
                             center[2] + radius * math.sin(phi) * math.sin(theta)))
            colors.append(linear(color))
    asset.mesh(name, vertices, grid_faces(rows, cols), colors, part, center, emission=emission)


def blob(vertices, faces, colors, center, rx, ry, color, rows=5, sides=6):
    offset = len(vertices)
    for i in range(rows):
        p = math.pi * (i + 0.01) / (rows - 1 + 0.02)
        for j in range(sides + 1):
            a = j / sides * TAU
            vertices.append((center[0] + rx * math.sin(p) * math.cos(a), center[1] + ry * math.cos(p), center[2] + rx * math.sin(p) * math.sin(a)))
            # Lit crowns over darker roots keep single grains readable.
            colors.append(tuple(c * (0.42 + 0.58 * (0.5 + 0.5 * math.cos(p))) for c in linear(color)))
    faces += [tuple(i + offset for i in f) for f in grid_faces(rows, sides + 1)]


def pollen(asset, height, count, disc, grain, rng):
    # A joined mesh avoids a separate draw call for every pollen grain in Blender.
    vertices, faces, colors = [], [], []
    golden = math.pi * (3 - math.sqrt(5))
    for k in range(count):
        q = math.sqrt((k + 0.5) / count)
        r, theta = disc * q, golden * k
        size = grain * (0.72 + 0.42 * q) * rng.uniform(0.9, 1.1)
        center = (r * math.cos(theta), height + 0.075 + 0.075 * (1 - q * q), r * math.sin(theta))
        color = "a9b05c" if q < 0.34 else ("e3a83f" if k % 3 else "f3cf74")
        blob(vertices, faces, colors, center, size, size * 1.35, color)
    asset.mesh("Pollen", vertices, faces, colors, 3, (0, height, 0), emission=0.10)


def stamens(asset, height, count, reach, rise, rng):
    """Fine filaments, each ending in a pollen-dusted anther."""
    vertices, faces, colors = [], [], []
    for k in range(count):
        a = (k + rng.uniform(-0.3, 0.3)) / count * TAU
        far, up = reach * rng.uniform(0.78, 1.12), rise * rng.uniform(0.8, 1.15)
        offset = len(vertices)
        for i in range(5):
            t = i / 4
            r = 0.06 + (far - 0.06) * t
            y = height + 0.06 + up * math.sin(t * math.pi * 0.5)
            for j in range(4):
                b = j / 3 * TAU
                side, lift = 0.0045 * math.cos(b), 0.0045 * math.sin(b)
                vertices.append((r * math.cos(a) - side * math.sin(a), y + lift, r * math.sin(a) + side * math.cos(a)))
                colors.append(mix(linear("b9667f"), linear("f6dcc4"), t))
        faces += [tuple(i + offset for i in f) for f in grid_faces(5, 4)]
        tip = (far * math.cos(a), height + 0.07 + up, far * math.sin(a))
        blob(vertices, faces, colors, tip, 0.015, 0.011, "d98f35" if k % 2 else "efc15e", 4, 5)
    asset.mesh(f"Stamens_{count}", vertices, faces, colors, 3, (0, height, 0), emission=0.08)


def petals(asset, height, specs, base, tip):
    for index, spec in enumerate(specs):
        above = [o for o in specs if o["layer"] > spec["layer"]]
        ring = [o for o in specs if o["layer"] == spec["layer"]]
        beside = [ring[ring.index(spec) - 1]]
        petal(asset, f"Petal_{spec['layer']}_{index:02}", height, spec, base, tip, above, beside)


def flower(path, kind, height=3.15):
    asset = GLB("Flower", height)
    asset.tilt = 0.24 if kind == "tulip" else 0.85
    stem(asset, height)
    leaf(asset, "Leaf_Lower_Left", height * 0.24, math.pi * 0.91, 0.94, 0.18)
    leaf(asset, "Leaf_Lower_Right", height * 0.37, 0.15, 0.91, 0.19)
    leaf(asset, "Leaf_Upper_Left", height * 0.57, math.pi * 1.1, 0.75, 0.135)
    leaf(asset, "Leaf_Upper_Right", height * 0.72, -0.25, 0.57, 0.11)
    rng = random.Random(kind)
    if kind == "peony":
        specs = []
        for layer, (count, length, width, start, end, inner, _) in enumerate(PEONY):
            for k in range(count):
                spec = petal_spec(kind, (k + 0.5 * (layer % 2)) / count * TAU + layer * 0.11, length, width, layer, rng)
                spec["reach"] = max(0.12, inner + sweep(spec["length"], start, end, 1)[0] - 0.07)
                specs.append(spec)
        for index, spec in enumerate(specs):
            above = [o for o in specs if o["layer"] > spec["layer"]]
            ring = [o for o in specs if o["layer"] == spec["layer"]]
            peony_petal(asset, f"Petal_{spec['layer']}_{index:02}", height, spec, ("c4204f", "f77f7c", "ffe4d6"), above, [ring[ring.index(spec) - 1]])
        sphere(asset, "Receptacle", (0, height + 0.035, 0), 0.165, "9a5a2c", squash=0.36, emission=0.1)
        pollen(asset, height + 0.05, 90, 0.115, 0.0145, rng)
        stamens(asset, height, 34, 0.17, 0.22, rng)
        stamens(asset, height, 46, 0.25, 0.17, rng)
        asset.save(path)
        return
    if kind == "cosmos":
        rings = [(0, 9, 0.80, 0.25), (1, 8, 0.62, 0.20), (2, 6, 0.42, 0.15)]
        colors = ("b0447a", "ffe0e6")
    elif kind == "daisy":
        rings = [(0, 14, 0.74, 0.135), (1, 11, 0.60, 0.125)]
        colors = ("dcae90", "fffaf0")
    else:
        rings = [(0, 3, 0.59, 0.29), (1, 3, 0.59, 0.27)]
        colors = ("a03a6c", "ffc6d8")
    specs = []
    for layer, count, length, width in rings:
        turn = math.pi / 3 if kind == "tulip" else 0.30
        specs += [petal_spec(kind, k / count * TAU + layer * turn, length, width, layer, rng) for k in range(count)]
    petals(asset, height, specs, *colors)
    sphere(asset, "Receptacle", (0, height + 0.035, 0), 0.165, "6f5a34", squash=0.36, emission=0.0)
    if kind == "cosmos":
        pollen(asset, height, 70, 0.105, 0.0135, rng)
        stamens(asset, height, 26, 0.205, 0.085, rng)
    elif kind == "daisy":
        pollen(asset, height, 130, 0.150, 0.0135, rng)
    else:
        pollen(asset, height, 14, 0.09, 0.018, rng)
    asset.save(path)


def main():
    # Source models; "npm run models" compresses them into static/models.
    folder = ROOT / "blender" / "models"
    folder.mkdir(parents=True, exist_ok=True)
    flower(folder / "peony.glb", "peony", 2.45)
    flower(folder / "hero-flower.glb", "cosmos")
    flower(folder / "flower.glb", "daisy", 2.95)
    flower(folder / "tulip.glb", "tulip", 2.75)


if __name__ == "__main__":
    main()
