# Version-8 voxel-grid fixture

A room encoded in **version 8** of the voxel-grid binary format, the last whose rooms had a flat ceiling of
their own over the top layer, which nobody could break. From version 9 on the top layer's blocks are the
ceiling, with only the sky over them, and the byte that held a voxel's ceiling texture is spare.

It is not hand-written. The `.bin` was produced by the encoder of commit `1829f243` (the last commit before
the ceiling became blocks), run over a room built with that commit's own code, so the bytes are what that code
actually wrote rather than a re-implementation of the format.

The accompanying `.json` records what the same code made of those bytes when it **read them back**, which is
the state the current code has to carry over.

| field              | meaning                                                                    |
|--------------------|----------------------------------------------------------------------------|
| `masks`            | each voxel's layers holding a block, one bit a layer, row by row over 64 x 64 voxels |
| `ceilingTextures`  | each voxel's ceiling texture, in the same order                            |
| `quadsHash`        | FNV-1a over the whole room's quad memory (texture indices), in index order, ceilings included |
| `numVisibleQuads`  | how many quads were drawn                                                  |
| `byteLength`       | how long the encoded blob was                                              |

| fixture | what it is                                                                                  |
|---------|---------------------------------------------------------------------------------------------|
| `hall`  | an open hall right up to its flat ceiling, whose textures lie in a pattern, inside a wall two voxels thick, with full-height pillars, a patch of blocks in the top layer alone, one in every layer but the top, a floor halfway up, and a patch of random blocks |

It is consumed by `tests/integration/scenarios/voxel-grid-migration.test.ts`. Leave it untouched: its whole
value is that nothing in the current tree produced it.
