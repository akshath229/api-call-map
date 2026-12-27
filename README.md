# TrueUpscale

**Powerful image tools. Private by design.** A free image upscaler, background remover and product photo studio that runs entirely in your browser. Upscale photos, anime and art up to 4 times, remove grain, and cut out subjects with clean edges. No upload, account, watermark or daily limit.

![TrueUpscale home page with a cat photo, before and after upscaling](docs/screenshot.jpg)

## Results

All of these are real results from the app.

**Small photo, Max mode**

![Close-up of a cat's face, before and after upscaling](docs/cat.jpg)

**Grain and compression, Fast mode** (grain added for this test)

![Coffee cup with heavy grain, before and after cleaning](docs/grain.jpg)

**Drawings and anime, Art mode**

![Drawing of a house and power lines, before and after upscaling](docs/art.jpg)

**Travel photo, Max mode**

![Pavilion with tiled roofs, before and after upscaling](docs/travel.jpg)

**Background removed**

![Red coffee cup on a wooden table, before and after removing the background](docs/cut.jpg)

## Features

- Remove backgrounds, with clean hair and fur edges. Save a transparent PNG, or add white or any colour
- Logos on a plain colour are cut out exactly, without the AI model
- Erase, Restore and Undo brushes to fix a cutout by hand
- Upscale a cutout and keep it transparent
- **Export studio:** crop to 1:1, 4:5 or 16:9, soft shadow, background colour, exact pixels, JPEG or WebP quality, file name, and the real file size before you save
- Camera details and location are left out unless you choose to keep them
- Upscale 2× or 4×, or keep the size and only clean the photo
- Three modes: **Fast** for most photos, **Max** for fine texture, **Art** for anime and drawings
- Sliders for grain removal and original texture
- **Batch:** process many photos with the same settings and download them as one ZIP. Remove backgrounds and upscale in the same run
- **Compare models:** see Fast, Max and Art side by side on a small part of your photo
- Drag to compare before and after, or switch between them. Zoom with buttons, a trackpad or two fingers
- Shows how large the result prints at 300 DPI
- Works offline after a mode has been used once
- Uses the graphics chip through WebGPU, or the processor when that isn't available

![The app on a phone: home page, settings and finished photo](docs/phone.jpg)

- **Convert:** HEIC to JPG, PNG to WebP and more, one photo or many
- **Resize and compress:** exact pixels, or keep a file under a set size such as 100 KB
- Suggests Fast, Max or Art for each photo
- See, save early or delete the software kept on the device
- Tile size adapts to the device, and a tile that runs out of memory is retried smaller
- A [privacy page](https://trueupscale.akshathpacheeri.workers.dev/privacy/) that shows how to check that nothing is uploaded

## Limits

Background removal needs about 2.5 GB of memory, so it may not run on phones. It draws in likely detail and cannot recover what the camera never recorded. Tiny or blurred faces come out poorly and may not look like the person. Large photos can take many minutes without a usable graphics chip.

## Run it

```bash
npm install
npm run dev        # local development
npm run preview    # the real build on Cloudflare's local server
```

## Deploy to Cloudflare

1. Put your public address in `site.config.json`, for example `"url": "https://example.com"`. This adds the canonical links, share image and `sitemap.xml` that search engines need.
2. To count visitors, put your Cloudflare Web Analytics token in `analytics` in the same file. If you use your own domain and Cloudflare adds the script by itself, write `"auto"` instead. Don't use both. The privacy text on the site changes to match.
3. Deploy:

```bash
npx wrangler login
npm run deploy
```

To deploy on every push, connect the repository in Cloudflare under Workers. Use `npm run build` as the build command and `npx wrangler deploy` as the deploy command.

## How it works

The photo is cut into overlapping tiles. A Web Worker runs each tile through [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) using [ONNX Runtime Web](https://onnxruntime.ai), matches the colour back to the original and joins the tiles together. Models are stored at half precision and split into parts under Cloudflare's 25 MiB file limit.

| File | Job |
|---|---|
| `content/pages.mjs` | All page text, titles and questions. Add a page by adding an entry |
| `content/template.html` | The layout shared by every page |
| `scripts/build-pages.mjs` | Turns both into HTML, `robots.txt` and `sitemap.xml` |
| `src/main.ts` | Page behaviour |
| `src/engine.ts` | Opening files, running jobs in the worker and saving. Shared by single photos, batches and the comparison |
| `src/studio.ts`, `src/options.ts`, `src/export.ts`, `src/metadata.ts` | The export window, its settings, drawing the final file and camera details |
| `src/batch.ts` | Many photos with the same settings |
| `src/zip.ts` | Writes the ZIP file |
| `src/compare.ts` | Fast, Max and Art side by side |
| `src/decode.ts`, `src/heic.worker.ts` | Opens files, using libheif for HEIC where the browser can't |
| `src/suggest.ts` | Suggests a quality setting |
| `src/offline.ts` | Saved software and offline use |
| `src/viewer.ts` | Before/after comparison and zoom |
| `src/worker.ts` | Tiling, running the model and colour matching |
| `src/cutout.ts` | Takes the old background's colour out of hair and soft edges |
| `src/flat.ts` | Exact cutouts for logos on a plain colour |
| `src/files.ts` | Downloads models once and keeps them on the device |
| `src/sw.template.js` | Makes the page open offline |
| `public/_headers` | Security rules. The two Cross-Origin lines also allow multi-core processing, so keep them |
| `tools/convert_models.py` | Rebuilds the upscaling models from the official Real-ESRGAN files |
| `tools/convert_cutout.py` | Rebuilds the background remover from the BiRefNet file. Cuts its memory use from over 7 GB to about 2.5 GB |

If you change anything in `public/models`, raise the number in `files-v2` in `src/files.ts`, or returning visitors keep the old models.

## Credits and licence

The code is under the [MIT licence](LICENSE). Real-ESRGAN is BSD 3-Clause. [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) and ONNX Runtime are MIT. Their notices are in [`public/licenses.txt`](public/licenses.txt) and must stay with the app.

Sample photos: cat by Stéfan van der Walt (CC0), coffee by Rachel Michetti (CC0), pavilion by [danielbuechele](https://www.flickr.com/photos/danielbuechele/6061409035/) ([CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)), upscaled, resized and cropped.
