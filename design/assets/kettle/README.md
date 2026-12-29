# Kettle 3D asset

`kettle-body-32k.sog` is the accepted 3D Kettle body from design iteration 1 of [#95](https://github.com/rudeayelo/aimharder-mcp/issues/95). It is a Gaussian-splat model in SOG version 2 format (compressed WebP attribute textures in one bundle), 32,768 Gaussians, with the original eye cavities cleared so that a separate eye rig can draw and animate the eyes.

| Property | Value |
| --- | --- |
| File | `kettle-body-32k.sog` |
| Size | 414,243 bytes |
| SHA-256 | `28219dffc9d3a50cb4d79f0088bbe5a7a8ef977ed59c51a6b01faf5d508036d7` |
| Gaussians | 32,768 |
| Coordinate system | Source IDOL coordinates: x is front, y is down. Renderers flip Y around X and place the base at the animation pivot. |
| Copied from | `design/identity/idol-motion-prototype/hybrid/kettle-body-32k.sog` at tag [`archive/95-iteration-1`](https://github.com/rudeayelo/aimharder-mcp/tree/archive/95-iteration-1) (commit `75f80c5`), byte-identical |

The body alone does not show eyes. In iteration 1 the eyes were a separate procedural mesh (two deformable recesses projected onto a fitted curved face surface). That rig, the renderer bundle and the motion prototypes stay in the tag; the [Kettle module](../../../kettle/README.md) rebuilds the renderer and the rig with npm dependencies (see [Product experience](../../../docs/product-experience.md#3d-kettle)).

## Poster

`kettle-poster-front.png` is the neutral Kettle rendered by the Kettle module from this body: 512 × 512, transparent background, the module's `front` camera on a square canvas. The module shows it while the body loads and when WebGL is unavailable. Regenerate it with `pnpm poster` from `kettle/` after a change to the body, the eye rig or the `front` camera.

`kettle-poster-celebration.webp` is the same neutral Kettle for the portal's celebration (D15): 720 × 960 (3x its 240 × 320 stage), transparent, the module's `celebration` camera, 32,942 bytes. The page shows it until the animation is ready, and instead of it without WebGL, with reduced motion or when the script fails. It is lossy WebP at quality 85; compared with the lossless render (284,610 bytes) at twice the contrast, the body's gradient shows no banding, only less of the splat grain. Regenerate it after a change to the body, the eye rig or that camera: `pnpm poster 720 960 celebration` from `kettle/` writes the lossless `kettle-poster-celebration.png` here; convert it with `magick kettle-poster-celebration.png -define webp:method=6 -define webp:use-sharp-yuv=true -define webp:alpha-quality=100 -quality 85 kettle-poster-celebration.webp` and delete the PNG.

`kettle-poster-hero-wide.webp` (759 × 880) and `kettle-poster-hero-narrow.webp` (594 × 696) are the landing hero's Kettle at 2x and 3x, transparent, looking at the conversation beside it. The page shows one of them until the live Kettle is ready, and instead of it without WebGL, with reduced motion or without the script. They are 1400 × 1400 renders of the module trimmed to the body and its shadow, with elevation 6, distance 2.7, target height 0.6 and a 32° lens: wide, azimuth 16 and gaze (0.7, 0.3); narrow, azimuth 14 and gaze (0.6, 0.65). `hosted/browser/landing-kettle.js` has the same views, so a change to one is a change to both.

`kettle-network-wide.webp` (3136 × 2016) and `kettle-network-narrow.webp` (3136 × 2080) are the Kettle of the landing's drawing: 22 frames in a grid of 7 × 4, without the module's shadow, camera at azimuth 0, elevation 4, distance 3.5, target height 0.47 and a 20° lens. Frames 0 to 11 are the exposures of `double-blink`; 12 and 13, looking at the apps; 14 and 15, looking at AimHarder; 16 and 17, from the apps to AimHarder; 18 and 19, back; 20 and 21, returning to rest. The apps are to the right in the wide file and below in the narrow one. `hosted/browser/network.js` has the order of the frames. Render all four again after a change to the body, the eye rig or the gaze.

## Provenance

1. **Source image.** A single image of the blue kettlebell character (blue body, dark circular face, orange recessed eyes) from the iteration-1 identity studies, which were generated with GPT Image. Which exact image was given to IDOL is not recorded in the tag.
2. **3D reconstruction.** The maintainer reconstructed that image with [IDOL](https://speridlabs.com/research/idol) (Sperid Labs, single image to 3D Gaussians) and supplied `idol-seed42-262144-b8531060.ply`: 262,144 Gaussians, 17,826,208 bytes, SHA-256 `48334af699ab95a12296ddd2f6f383ff97253777842a5e50c9f9eb90faebc3ae`. The rear and sides are reconstructed by the model, not separately designed. The PLY was not edited and stays in the tag only.
3. **Eye-cavity edit.** A preparation script fitted a quadratic surface to 363 navy samples of the face (RMS residual ≈ 0.0023 source units), then moved 7,238 Gaussians inside the original eye cavities, rims and orange fill to a navy backing 0.085 source units behind that surface.
4. **Decimation and encoding.** The edited body was reduced to 32,768 Gaussians by pairwise merging and encoded as SOG v2 with PlayCanvas [splat-transform](https://github.com/playcanvas/splat-transform) 3.10.3. Both steps are lossy.

The scripts (`prepare-body.py`, `rebuild.py`), the fit data (`face-surface.json`, `body-edit.json`) and the full manifest are at `design/identity/idol-motion-prototype/` in the tag.

## Licenses

The licenses below were checked on 2026-11-24 from the public IDOL SDK repository, its README and the Hugging Face model cards; they are not recorded in the iteration-1 tag.

| Component | Role | License |
| --- | --- | --- |
| [IDOL SDK](https://github.com/speridlabs/idol-sdk) and [IDOL weights](https://huggingface.co/speridlabs/idol) | Produced the source PLY | Apache-2.0 ([copy](licenses/idol-Apache-2.0.txt), from `speridlabs/idol-sdk` at `8db7003`; the Hugging Face model card also declares `apache-2.0`) |
| [DINOv3](https://huggingface.co/facebook/dinov3-vith16plus-pretrain-lvd1689m) | Model that IDOL downloads and runs at inference (IDOL SDK README) | [DINOv3 License](https://ai.meta.com/resources/models-and-libraries/dinov3-license) |
| [FLUX.2-dev](https://huggingface.co/black-forest-labs/FLUX.2-dev) | Model that IDOL downloads and runs at inference (IDOL SDK README) | FLUX Non-Commercial License |
| GPT Image (OpenAI) | Generated the source image | OpenAI terms of use for outputs |
| splat-transform | Tool for decimation and encoding only; no code ships in the asset | MIT |

**How the model terms apply to the body.** Checked on 2026-12-25 by reading the published terms; this is not legal advice.

- **FLUX.2-dev** ([FLUX [dev] Non-Commercial License](https://github.com/black-forest-labs/flux2/blob/main/model_licenses/LICENSE-FLUX-DEV)). IDOL uses only its autoencoder, to read the image. The license claims no ownership of outputs, does not treat them as derivatives, and allows them "for any purpose (including for commercial purposes)", except training a competing model. Running the model is limited to non-commercial purposes. It also asks for a review of the output before publishing (done: the Kettle is our own character) and for an AI disclosure where the law requires one.
- **DINOv3** ([DINOv3 License](https://ai.meta.com/resources/models-and-libraries/dinov3-license)). Its conditions apply to whoever distributes the DINO Materials or derivative works of them. This asset distributes neither code nor weights.
- **GPT Image** ([OpenAI terms of use](https://openai.com/policies/row-terms-of-use/); the EEA version was not read). OpenAI assigns its rights in the output to the user.

The free pilot can publish the body, including on the portal's celebration over Settings (#112). Before a commercial version, regenerate the body with the autoencoder of [FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) (Apache-2.0), which the IDOL README names as a drop-in, so the non-commercial limit on running the model no longer applies.

The renderer libraries used in iteration 1 (Three.js, MIT; `@speridlabs/visus`, Apache-2.0) are not part of this file; production brings its own dependencies with their licenses.
