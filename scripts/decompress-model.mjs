import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

const [, , input, output] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(input);
const root = doc.getRoot();
// The extension is what declares the buffers compressed. Dispose it and the same decoded accessors
// are written as plain buffers on the way out.
for (const extension of root.listExtensionsUsed()) {
  if (extension.extensionName === "EXT_meshopt_compression") extension.dispose();
}
for (const extension of root.listExtensionsRequired()) {
  if (extension.extensionName === "EXT_meshopt_compression") extension.dispose();
}
await io.write(output, doc);
