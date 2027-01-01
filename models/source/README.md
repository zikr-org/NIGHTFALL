# Source models

Files here are for editing, not for shipping. Nothing in this directory is loaded by the game and
nothing here is copied into the app bundle.

## nf_survivor_arberry-uncompressed.glb

The survivor's body, uncompressed. Same geometry, same skeleton, same clips as
`public/models/nf_survivor_arberry.glb` - 11 meshes, 70 nodes, 13 animations, 1 skin, 965 accessors,
identical counts on both files - with `EXT_meshopt_compression` removed and the buffers expanded.

It exists because Blender 4.2.3's glTF importer cannot read meshopt-compressed buffers, so the one
asset the player actually inhabits was the one asset nobody on the project could open. The runtime
is not affected: PlayCanvas loads the compressed file with a meshopt decoder, and it does so today -
measured, HTTP 200, no failures, and the player's own console line reports the model with its clips.

Sizes: compressed 2,502,544 B, uncompressed 5,291,972 B, md5 of the uncompressed file
6a2211b93dd5683d6abf0918a91e8e0e.

Regenerate with:

    node scripts/decompress-model.mjs public/models/nf_survivor_arberry.glb models/source/nf_survivor_arberry-uncompressed.glb

## zombie-stand-in-3610tris.glb

The 3,610-triangle zombie stand-in the garage ran on until the owner's own mesh
(33,812 triangles, same 65 joints, same 12 clip names) replaced it in `public/models/zombie_his_mesh-aa281fdd.glb`.
It lives here rather than in `public/models` because every GLB under that directory must carry an `in_use`
licence row, and a second in_use row for the `zombie` role would make the register ambiguous. Kept so a swap
back cannot silently reuse the wrong rig. md5 cef451870962ba7dfd99f5b4162af065.
