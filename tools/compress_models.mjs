/**
 * Compress the source models with Draco for the website.
 *
 *   npm install
 *   npm run models
 *
 * Reads blender/models/*.glb and writes static/models/*.glb. Draco leaves glTF
 * morph targets uncompressed, so the bud shape of every petal travels as two
 * ordinary vertex attributes (_CLOSED and _CLOSED_NORMAL) that flowers.js reads.
 * The tree repeats its bark many times, so its texture coordinates keep more bits.
 */
import { readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { KHRDracoMeshCompression } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";

const source = new URL("../blender/models/", import.meta.url);
const output = new URL("../static/models/", import.meta.url);
const io = new NodeIO().registerExtensions([KHRDracoMeshCompression])
  .registerDependencies({ "draco3d.encoder": await draco3d.createEncoderModule() });

for (const name of (await readdir(source)).filter(file => file.endsWith(".glb")).sort()) {
  const input = fileURLToPath(new URL(name, source));
  const target = fileURLToPath(new URL(name, output));
  const document = await io.read(input);
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const [closed, ...others] = primitive.listTargets();
      if (!closed) continue;
      if (others.length) throw new Error(`${name}: ${mesh.getName()} has more than the Closed morph target.`);
      primitive.setAttribute("_CLOSED", closed.getAttribute("POSITION"));
      if (closed.getAttribute("NORMAL")) primitive.setAttribute("_CLOSED_NORMAL", closed.getAttribute("NORMAL"));
      primitive.removeTarget(closed);
      closed.dispose();
    }
    mesh.setWeights([]);
  }
  document.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
    method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
    encodeSpeed: 0,
    decodeSpeed: 5,
    quantizationBits: { POSITION: 14, NORMAL: 10, COLOR: 9, TEX_COORD: name === "tree.glb" ? 14 : 12, GENERIC: 12 },
  });
  await io.write(target, document);
  const [before, after] = [await stat(input), await stat(target)].map(file => Math.round(file.size / 1024));
  console.log(`${name}: ${before} KiB -> ${after} KiB`);
}
