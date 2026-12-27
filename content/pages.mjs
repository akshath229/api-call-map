// All page text lives here. scripts/build-pages.mjs turns it into HTML files.
const files = 'JPEG, PNG, WebP and iPhone HEIC photos all open.'
const privacy = { q: 'Is my photo uploaded anywhere?', a: 'No. Your browser downloads the upscaler, then does the work itself. You can check by turning off your internet after the first photo. It still works. The <a href="/privacy/">privacy page</a> shows two more ways to check.' }
const free = { q: 'Is it really free?', a: 'Yes. There is no account, watermark, daily limit or paid plan. Your own device does the work, so there is no server bill to pass on.' }
const speed = { q: 'How long does it take?', a: 'It depends on your device and the size of the photo. Fast is usually quick on a small photo. Max and large photos can take minutes, or much longer on a device without a usable graphics chip. You see an estimate once it starts.' }

export const pages = [
  {
    path: '/', nav: 'Upscaler', top: true, preset: 'fast',
    title: 'Free Image Upscaler: Upscale Photos Online | TrueUpscale',
    description: 'Upscale images free, up to 4x, with no sign-up or watermark. Make small photos bigger, remove grain and keep every photo private on your own device.',
    h1: 'Free image upscaler',
    lede: 'Upscale any photo up to 4 times and clean out the grain. It runs on your own device, so nothing is uploaded.',
    sample: { img: 'cat', w: 1804, h: 1200, bw: 451, bh: 300, alt: 'close-up of a tabby cat' },
    body: `
<section class="wide" id="examples">
  <h2>See what it does</h2>
  <p>These are real results from this page. Drag across each picture to compare.</p>
  <div class="shots">
    {{shot:travel|Travel photo|640 × 427, upscaled with Max|roof tiles and carved railings on a lakeside pavilion}}
    {{shot:grain|Grain and compression|300 × 200, cleaned with Fast. We added the grain for this test.|cup of coffee on a red saucer}}
    {{shot:art|Drawings and anime|400 × 266, upscaled with Art|drawing of a house, power lines and a black cat at sunset}}
    {{shot:cut|Background removed|The same cup, cut from the table and saved as a transparent PNG|espresso in a red cup on a wooden table}}
  </div>
</section>
<section class="wide" id="how">
  <h2>How to upscale an image</h2>
  <ol class="steps">
    <li><h3>Choose your photos</h3><p>Pick one or many, drop them on the page or paste one. ${files}</p></li>
    <li><h3>Set quality and size</h3><p>Fast suits most photos. Not sure? Compare Fast, Max and Art on a small part of your photo first. Then choose 2× or 4×.</p></li>
    <li><h3>Compare and download</h3><p>Drag the line to check the result. Then crop, resize, pick a file type and see the exact file size before you save. Or download a whole batch as one ZIP.</p></li>
  </ol>
</section>
<section class="band" id="privacy"><div>
  <h2>Powerful image tools. Private by design.</h2>
  <div><p>Your photos never leave your device. Most online tools send your picture to their servers. TrueUpscale sends the software to you, so there is no upload, no processing server and no subscription. No copies of your photos are kept anywhere. {{tracking}} <a href="/privacy/">See how to check this yourself</a>.</p>
  <p>After the first use it also works offline, so you can upscale on a plane or keep client files on your own computer.</p></div>
</div></section>
<section class="wide" id="uses">
  <h2>More free tools</h2>
  <ul class="uses">
    <li><a href="/background-remover/">Background remover</a><p>Cut out people, products and animals, and save a transparent PNG.</p></li>
    <li><a href="/image-converter/">Image converter</a><p>HEIC to JPG, PNG to WebP and more, one photo or many.</p></li>
    <li><a href="/image-resizer/">Image resizer and compressor</a><p>Set the exact pixels, or keep a file under a size such as 100 KB.</p></li>
    <li><a href="/anime-upscaler/">Anime and art upscaler</a><p>A separate model that keeps lines crisp and colours flat.</p></li>
    <li><a href="/upscale-image-for-print/">Upscale images for print</a><p>How many pixels you need, from a 6 × 4 inch photo to an A2 poster.</p></li>
    <li><a href="/product-photo-upscaler/">Product photo upscaler</a><p>Reach the zoom sizes that Amazon, Etsy and Shopify stores use.</p></li>
  </ul>
</section>
<section class="text" id="expect">
  <h2>What upscaling can and cannot fix</h2>
  <p>Upscaling means making an image larger in pixels. A plain resize stretches the pixels you have, which looks soft. An AI upscaler has learned from many photos what sharp edges and textures look like, so it draws in likely detail as it enlarges.</p>
  <dl>
    <div><dt>Small but clear</dt><dd>Excellent. Old phone photos and web images upscale well.</dd></div>
    <div><dt>Grainy or compressed</dt><dd>Very good. Grain and the blocky marks from messaging apps come out.</dd></div>
    <div><dt>Slightly blurry</dt><dd>Some improvement. Edges get crisper, but the photo stays a little soft.</dd></div>
    <div><dt>Tiny or blurred faces</dt><dd>Poor. The result may not look like the person, so don’t use it to identify anyone.</dd></div>
  </dl>
  <h3>Upscaler or AI chat?</h3>
  <p>Chat assistants usually redraw the whole picture when you ask them to improve it, so faces, lettering and small objects can change. An upscaler works from the pixels you give it and keeps the same composition. It still adds likely fine detail, so compare the result with the original when accuracy matters.</p>
</section>`,
    faq: [free, privacy,
      { q: 'Can I upscale many images at once?', a: 'Yes. Choose or drop several photos and they are done one after another with the same settings. Then download them together as a ZIP. There is no limit on how many, but large batches take time, so keep the tab open.' },
      { q: 'How much can I upscale an image?', a: 'Up to 4 times in each direction, which is 16 times as many pixels. A 1000 × 750 photo becomes 4000 × 3000. The finished image can be up to 64 megapixels on a computer, and less on phones.' },
      { q: 'Can I upscale an image to 4K?', a: 'Yes. 4K is 3840 × 2160 pixels, so a photo that is at least 960 × 540 reaches it at 4×.' },
      speed,
      { q: 'Does it work on a phone?', a: 'Yes, in an up-to-date browser. Phones have less memory, so very large photos may need a computer.' }],
  },
  {
    path: '/background-remover/', nav: 'Background remover', top: true, preset: 'fast', task: 'cut',
    title: 'Free Background Remover: Transparent PNG | TrueUpscale',
    description: 'Remove the background from any photo, free. Clean edges on hair and fur, full-size transparent PNG, no sign-up or watermark. Photos stay on your device.',
    h1: 'Free background remover',
    lede: 'Cut out people, products and animals with clean edges, then save a full-size transparent PNG.',
    sample: { img: 'cut', w: 1200, h: 800, bw: 1200, bh: 800, alt: 'espresso in a red cup and saucer on a wooden table', done: 'Cutout' },
    body: `
<section class="wide" id="how">
  <h2>How to remove a background</h2>
  <ol class="steps">
    <li><h3>Choose your photos</h3><p>Pick one or many, drop them on the page or paste one. ${files}</p></li>
    <li><h3>Remove the background</h3><p>The main subject is found for you. Plain-colour backgrounds behind logos are removed exactly, with no dark or white edge left over.</p></li>
    <li><h3>Pick a background and save</h3><p>Keep it transparent, make it white or choose a colour. Add a soft shadow, crop it square and download it at full size.</p></li>
  </ol>
</section>
<section class="text">
  <h2>Clean edges, not a coloured fringe</h2>
  <p>Hair and soft edges always pick up some of what was behind them. Many tools leave that colour in, so a photo taken on grass gets a green outline on a white page. This one works out how much of each edge belongs to the subject and takes the old background’s colour out.</p>
  <h2>What works well and what doesn’t</h2>
  <dl>
    <div><dt>Products</dt><dd>Excellent, including handles and gaps. Choose White for store listings.</dd></div>
    <div><dt>Logos</dt><dd>Excellent on a plain colour. Letter holes are cleared as well.</dd></div>
    <div><dt>People and pets</dt><dd>Very good, including hair and fur. Loose single hairs may be lost.</dd></div>
    <div><dt>Several subjects</dt><dd>Usually keeps everything that stands out. Crop first if you want only one.</dd></div>
    <div><dt>Glass and smoke</dt><dd>Poor. See-through things keep part of the old background.</dd></div>
    <div><dt>Hidden subjects</dt><dd>If a branch crosses the subject, it is removed and leaves a gap. Paint it back with Restore.</dd></div>
  </dl>
  <h2>Fix anything by hand</h2>
  <p>If a piece is missing or something is left behind, use Restore or Erase and paint over it. A faint copy of the original shows you what can be brought back, and Undo takes back one stroke at a time.</p>
  <h2>Make it bigger too</h2>
  <p>After removing the background, switch to Upscale and make the cutout 2 or 4 times larger. It stays transparent. This helps with small supplier photos that need to be 2000 pixels or more.</p>
</section>`,
    faq: [free, privacy,
      { q: 'Is the download full size?', a: 'Yes. The cutout is saved at the same size as your photo. There is no smaller preview version and no paid HD version.' },
      { q: 'How do I save a transparent background?', a: 'Choose Transparent and save as PNG or WebP. JPEG can’t store transparency, so it is only offered with a white or coloured background.' },
      { q: 'How long does it take?', a: 'The first time, it downloads about 45 MB. After that, expect a few seconds to a minute on most computers.' },
      { q: 'Does it work on a phone?', a: 'It needs about 2.5 GB of memory, which many phones don’t allow a web page to use. If it stops, use a computer.' }],
  },
  {
    path: '/anime-upscaler/', nav: 'Anime and art', preset: 'art',
    title: 'Anime Upscaler: Upscale Anime and Art 4x Free | TrueUpscale',
    description: 'Free anime upscaler that runs in your browser. Upscale anime, manga and digital art up to 4x with crisp lines and flat colours. No sign-up or watermark.',
    h1: 'Free anime upscaler',
    lede: 'Upscale anime, manga and digital art up to 4 times, with crisp lines and clean colour. Nothing is uploaded.',
    sample: { img: 'art', w: 1600, h: 1064, bw: 400, bh: 266, alt: 'drawing of a house, power lines and a black cat at sunset' },
    body: `
<section class="text">
  <h2>Why drawings need their own model</h2>
  <p>An upscaler trained on photos looks for skin, fabric and leaves. Give it a drawing and it can add texture to flat colour or leave outlines fuzzy. The Art setting uses Real-ESRGAN’s anime model, which was trained on illustrations. It keeps outlines sharp, fills flat areas evenly and removes the speckle that JPEG leaves around lines.</p>
  <h2>Which setting to use</h2>
  <dl>
    <div><dt>Anime screenshots</dt><dd>Art at 4×. A 960 × 540 frame becomes 3840 × 2160, which is 4K.</dd></div>
    <div><dt>Manga pages</dt><dd>Art at 2×. Check small lettering at 100% zoom, because tiny text can come out wrong.</dd></div>
    <div><dt>Avatars and icons</dt><dd>Art at 4×, saved as PNG so the edges stay clean.</dd></div>
    <div><dt>Painterly art</dt><dd>Try Fast as well. Art can smooth away brush texture that you want to keep.</dd></div>
    <div><dt>AI-generated art</dt><dd>Art for anime styles, Max for realistic ones.</dd></div>
  </dl>
  <h2>Making a wallpaper</h2>
  <p>Match the picture to your screen. A full HD screen is 1920 × 1080, a 1440p screen is 2560 × 1440 and a 4K screen is 3840 × 2160. If the picture has a different shape, upscale it first and crop afterwards, so you crop from more pixels.</p>
  <p>Upscaling doesn’t change who owns a picture. Ask the artist before you print or repost work that isn’t yours.</p>
</section>`,
    faq: [free,
      { q: 'Can I upscale anime to 4K?', a: 'Yes. Any frame that is at least 960 × 540 reaches 3840 × 2160 at 4×.' },
      { q: 'Does it work on anime video?', a: 'No, only still images. Take a screenshot of the frame you want and upscale that.' },
      { q: 'Should I save as PNG or JPEG?', a: 'PNG for drawings. JPEG can put faint marks around hard lines, which is what you just removed.' }, privacy],
  },
  {
    path: '/upscale-image-for-print/', nav: 'Print', preset: 'max',
    title: 'Upscale Images for Print Free: 300 DPI Sizes | TrueUpscale',
    description: 'Upscale an image for printing, free. See the pixels you need at 300 DPI for A4, A3, posters and photo prints, then upscale your photo up to 4x.',
    h1: 'Upscale images for print',
    lede: 'Give a small photo enough pixels for a sharp print. Open one to see how large it will print at 300 DPI.',
    sample: { img: 'travel', w: 1600, h: 1068, bw: 640, bh: 427, alt: 'roof tiles and carved railings on a lakeside pavilion' },
    body: `
<section class="text">
  <h2>How many pixels you need</h2>
  <p>Printers work in dots per inch. 300 DPI looks sharp at reading distance. 150 DPI is fine for a poster you see from a metre or two away. The last column shows the smallest photo that reaches 300 DPI after a 4× upscale.</p>
  <div class="scroll" tabindex="0" role="region" aria-label="Print sizes"><table>
    <thead><tr><th scope="col">Print size</th><th scope="col">At 300 DPI</th><th scope="col">At 150 DPI</th><th scope="col">Smallest photo for 4×</th></tr></thead>
    <tbody>
      <tr><th scope="row">6 × 4 in photo</th><td>1800 × 1200</td><td>900 × 600</td><td>450 × 300</td></tr>
      <tr><th scope="row">7 × 5 in photo</th><td>2100 × 1500</td><td>1050 × 750</td><td>525 × 375</td></tr>
      <tr><th scope="row">A5</th><td>2480 × 1748</td><td>1240 × 874</td><td>620 × 437</td></tr>
      <tr><th scope="row">10 × 8 in photo</th><td>3000 × 2400</td><td>1500 × 1200</td><td>750 × 600</td></tr>
      <tr><th scope="row">A4</th><td>3508 × 2480</td><td>1754 × 1240</td><td>877 × 620</td></tr>
      <tr><th scope="row">A3</th><td>4961 × 3508</td><td>2480 × 1754</td><td>1241 × 877</td></tr>
      <tr><th scope="row">A2 poster</th><td>7016 × 4961</td><td>3508 × 2480</td><td>1754 × 1241</td></tr>
    </tbody></table></div>
  <h2>Before you send it to the printer</h2>
  <dl>
    <div><dt>Start from the original</dt><dd>Messaging apps shrink photos. Ask for the original file, by email or as a document, before you upscale.</dd></div>
    <div><dt>Upscale once</dt><dd>Running a result through again adds artificial texture. Go straight to the size you need.</dd></div>
    <div><dt>Crop last</dt><dd>Upscale the whole photo, then crop to the paper’s shape. A4 is a different shape from most photos.</dd></div>
    <div><dt>Check at 100%</dt><dd>Look at faces and lettering at 100% zoom. Mistakes that hide on a screen show up on paper.</dd></div>
    <div><dt>Save as PNG or JPEG</dt><dd>Print shops accept both. PNG keeps everything and makes a larger file.</dd></div>
  </dl>
</section>`,
    faq: [
      { q: 'What does 300 DPI mean?', a: 'It means 300 pixels for every inch of paper. Divide the width of your image in pixels by 300 to get the width in inches that prints sharply.' },
      { q: 'Does this change the DPI number inside the file?', a: 'No, and it doesn’t need to. The number in the file is only a label. Sharpness comes from the number of pixels, and your print shop or software sets the size on paper.' },
      { q: 'Can I print a WhatsApp photo?', a: 'Often, yes. A photo that is 1600 pixels wide becomes 6400 at 4×, which is enough for A3. Heavy compression can leave soft patches, so ask for the original if you can.' }, free, privacy],
  },
  {
    path: '/product-photo-upscaler/', nav: 'Product photos', top: true, preset: 'max',
    title: 'Product Photo Upscaler for Online Stores, Free | TrueUpscale',
    description: 'Upscale product photos free for Amazon, Etsy and Shopify. Reach zoom sizes without redrawing your product. No sign-up, watermark or upload.',
    h1: 'Product photo upscaler',
    lede: 'Turn small supplier or phone photos into listing-sized images that shoppers can zoom into.',
    sample: { img: 'cup', w: 1600, h: 1068, bw: 400, bh: 267, alt: 'espresso in a red cup and saucer' },
    body: `
<section class="wide" id="how">
  <h2>From phone photo to store listing</h2>
  <ol class="steps">
    <li><h3>Cut out the product</h3><p>Choose Remove background. Tidy any edge with Erase and Restore, then press “Upscale the cutout”.</p></li>
    <li><h3>Set the scene</h3><p>Press Export. Choose white, transparent or your own colour, and add a soft shadow so the product doesn’t float.</p></li>
    <li><h3>Shape and save</h3><p>Pick 1:1, 4:5 or 16:9. The product is centred for you. Set the pixels, choose JPEG, PNG or WebP and check the file size.</p></li>
  </ol>
</section>
<section class="text">
  <h2>Sizes that online stores ask for</h2>
  <div class="scroll" tabindex="0" role="region" aria-label="Store image sizes"><table>
    <thead><tr><th scope="col">Store</th><th scope="col">Size to aim for</th><th scope="col">Smallest photo for 4×</th></tr></thead>
    <tbody>
      <tr><th scope="row">Amazon</th><td>Over 1000 pixels on the longest side, so zoom works</td><td>Just over 250 pixels</td></tr>
      <tr><th scope="row">Etsy</th><td>2000 pixels on the shortest side</td><td>500 pixels</td></tr>
      <tr><th scope="row">Shopify</th><td>2048 × 2048 is a common choice for square photos</td><td>512 × 512</td></tr>
    </tbody></table></div>
  <p class="hint">Checked in December 2026. Stores change their rules, so confirm in your seller account. Amazon’s are in its <a href="https://sellercentral.amazon.com/gp/help/external/G9FUUH87RBNXGKB7" rel="noopener">image requirements</a>.</p>
  <h2>Do a whole catalogue at once</h2>
  <p>Drop in every product photo together. Choose Remove background, pick White, 1:1 and a soft shadow, and tick “Upscale them as well”. Each photo keeps its own file name, and you download them all as one ZIP.</p>
  <h2>Keep the product honest</h2>
  <p>Shoppers send things back when they don’t match the picture. Tools that redraw an image can change a logo, a stitch or a shade of colour. This upscaler works from your pixels and matches broad colour back to the original. It does add likely fine detail, so check these before you publish:</p>
  <dl>
    <div><dt>Labels and logos</dt><dd>Small lettering is the first thing to go wrong. If it is unreadable in the original, take a new photo.</dd></div>
    <div><dt>Fabric and grain</dt><dd>If a weave looks too smooth, raise Original texture until it matches the real thing.</dd></div>
    <div><dt>Colour</dt><dd>Drag the compare line across the product. The shade should not change.</dd></div>
    <div><dt>White background</dt><dd>Use the <a href="/background-remover/">background remover</a> first and choose White, then upscale the cutout.</dd></div>
  </dl>
</section>`,
    faq: [free,
      { q: 'Can I use the results commercially?', a: 'Yes, if you have the right to use the original photo. We add no restrictions or watermark.' },
      { q: 'Can I upscale many photos at once?', a: 'Yes. Drop them all in, choose the settings once and download them as a ZIP. You can also remove the backgrounds and upscale in the same run.' },
      { q: 'Does the saved photo include my location?', a: 'Not unless you ask for it. Camera details such as date, camera and location are left out by default. Tick “Keep camera details” when you export to carry them over.' },
      { q: 'JPEG, PNG or WebP?', a: 'JPEG is accepted everywhere and keeps files small. Use PNG if the photo has text or a plain white background you plan to edit.' }, privacy],
  },
  {
    path: '/image-converter/', nav: 'Converter', top: true, preset: 'fast', task: 'edit', convert: true,
    title: 'Free Image Converter: HEIC to JPG, PNG to WebP | TrueUpscale',
    description: 'Convert HEIC to JPG, PNG to WebP, WebP to JPG and more, free. Do many photos at once and download a ZIP. No sign-up, watermark or upload.',
    h1: 'Free image converter',
    lede: 'HEIC to JPG, PNG to WebP and back again. Convert one photo or a whole folder without uploading anything.',
    sample: { img: 'convert', w: 1804, h: 1200, alt: 'close-up of a tabby cat', done: 'Converted', before: 'HEIC', after: 'JPG' },
    body: `
<section class="wide" id="how">
  <h2>How to convert an image</h2>
  <ol class="steps">
    <li><h3>Choose your photos</h3><p>${files} So do AVIF, GIF and BMP in most browsers. An animated GIF becomes a still picture.</p></li>
    <li><h3>Pick a file type</h3><p>JPEG, PNG or WebP. You see the real file size before you save.</p></li>
    <li><h3>Download</h3><p>Save one photo with its own name, or many together as a ZIP.</p></li>
  </ol>
</section>
<section class="text">
  <h2>Which file type should you choose?</h2>
  <div class="scroll" tabindex="0" role="region" aria-label="File types compared"><table>
    <thead><tr><th scope="col">Type</th><th scope="col">Best for</th><th scope="col">Keep in mind</th></tr></thead>
    <tbody>
      <tr><th scope="row">JPEG or JPG</th><td>Sharing photos, forms and older software</td><td>No transparency. Loses a little detail each time it is saved.</td></tr>
      <tr><th scope="row">PNG</th><td>Logos, screenshots and transparent pictures</td><td>Keeps every pixel, so photos become large files.</td></tr>
      <tr><th scope="row">WebP</th><td>Websites. Usually smaller than JPEG, and can be transparent</td><td>Some older programs can’t open it.</td></tr>
      <tr><th scope="row">HEIC</th><td>How iPhones save space on photos</td><td>Many websites and Windows programs refuse it. Convert it to JPG.</td></tr>
    </tbody></table></div>
  <h2>HEIC to JPG for iPhone photos</h2>
  <p>iPhones save photos as HEIC. Many upload forms and older Windows computers can’t open them. Choose the photos here, keep JPEG selected and download. Each photo stays the same size in pixels and the right way up.</p>
  <h2>PNG to WebP for faster websites</h2>
  <p>Large PNG photos slow a page down. WebP usually makes them much smaller, and transparent areas stay transparent. Move the quality slider and watch the file size change.</p>
</section>`,
    faq: [free, privacy,
      { q: 'Can I convert many HEIC photos at once?', a: 'Yes. Choose them all together and pick JPEG. They are converted one after another and you download a single ZIP.' },
      { q: 'Does converting lower the quality?', a: 'PNG keeps every pixel. JPEG and WebP lose a little to save space, which is hard to see at the starting quality of 92%.' },
      { q: 'Does turning a JPG into a PNG improve it?', a: 'No. It stops any further loss, but it can’t bring back detail. To make a small photo clearer, use the <a href="/">upscaler</a>.' },
      { q: 'Are dates and locations kept?', a: 'Not unless you tick “Keep camera details”. This works for JPEG, PNG and WebP photos. Details inside HEIC photos are always left out.' }],
  },
  {
    path: '/image-resizer/', nav: 'Resizer', top: true, preset: 'fast', task: 'edit',
    title: 'Free Image Resizer and Compressor: Set Pixels or KB | TrueUpscale',
    description: 'Resize images to exact pixels or compress them under a set size such as 100 KB or 50 KB, free. Many photos at once. No sign-up, watermark or upload.',
    h1: 'Free image resizer and compressor',
    lede: 'Set the exact pixels, or name a limit such as 100 KB and let the page find the best quality that fits.',
    sample: { img: 'resize', w: 1600, h: 1068, alt: 'lakeside pavilion with tiled roofs', done: 'Compressed', before: 'PNG <span>2.0 MB</span>', after: 'JPEG <span>99 KB</span>' },
    body: `
<section class="wide" id="how">
  <h2>How to resize or compress a photo</h2>
  <ol class="steps">
    <li><h3>Choose your photos</h3><p>${files}</p></li>
    <li><h3>Set the size</h3><p>Type the width or height and the other side follows. Or crop to 1:1, 4:5 or 16:9 first.</p></li>
    <li><h3>Set a limit</h3><p>For a form that says “under 100 KB”, type 100 in “Keep under, in KB”. Then check the file size and download.</p></li>
  </ol>
</section>
<section class="text">
  <h2>How the KB limit works</h2>
  <p>The page looks for the highest quality that fits your limit. If even low quality is too big, it makes the picture smaller in pixels and tells you the new size. The limit works for JPEG and WebP. A PNG keeps every pixel, so it can only shrink by having fewer of them.</p>
  <dl>
    <div><dt>Forms and applications</dt><dd>Follow the size on the form. One KB here is 1,000 bytes, so a file that fits here also fits a form that counts 1,024.</dd></div>
    <div><dt>Email</dt><dd>1600 pixels on the longest side is plenty for viewing on a screen.</dd></div>
    <div><dt>Websites</dt><dd>Use WebP, and no more pixels than the space on the page needs.</dd></div>
    <div><dt>Printing</dt><dd>Don’t shrink it. See <a href="/upscale-image-for-print/">how many pixels a print needs</a>.</dd></div>
  </dl>
  <h2>Need it bigger instead?</h2>
  <p>A resizer can only stretch the pixels it has, which looks soft. This page stops at the photo’s own size for that reason. To enlarge a photo and keep it sharp, use the <a href="/">image upscaler</a>.</p>
</section>`,
    faq: [free, privacy,
      { q: 'How do I compress a photo to under 100 KB?', a: 'Open it here, keep JPEG selected and type 100 in “Keep under, in KB”. The file size shown before you download is the real one.' },
      { q: 'Can I resize many photos together?', a: 'Yes. Choose them all, set the longest side or a KB limit, and download them as a ZIP.' },
      { q: 'Will my photo be stretched?', a: 'No. Width and height always change together. Choose a shape such as 1:1 to crop it, then drag the picture to choose what stays in.' }],
  },
  {
    path: '/privacy/', nav: 'Privacy', plain: true, faq: [],
    title: 'Privacy: How to Check Your Photos Stay on Your Device | TrueUpscale',
    description: 'What TrueUpscale sends and stores, and three ways to check for yourself that your photos are never uploaded.',
    h1: 'Your photos stay on your device. Here’s how to check.',
    lede: 'You don’t have to take our word for it. Each claim on this page is something you can test.',
    body: `
<section class="text">
  <h2>What is sent and what is not</h2>
  <dl>
    <div><dt>Your photos</dt><dd>Never sent. They are opened, changed and saved by your own browser.</dd></div>
    <div><dt>File names and details</dt><dd>Never sent. Date, camera and location are left out of saved files unless you choose to keep them.</dd></div>
    <div><dt>Software</dt><dd>Downloaded from this site to your browser the first time you use a tool, then kept there.</dd></div>
    <div><dt>Page visits</dt><dd>{{tracking}} It records things like the page address, the site you came from, your browser type and your country.</dd></div>
    <div><dt>Hosting</dt><dd>The site runs on Cloudflare. Like any web host, it sees your IP address when your browser asks for a page.</dd></div>
    <div><dt>Accounts and cookies</dt><dd>There are none.</dd></div>
  </dl>
  <h2>Three ways to check</h2>
  <h3>Turn off the internet</h3>
  <p>Open a tool, choose “Use it offline” and save the parts you need. Turn off Wi-Fi and mobile data, then do a photo. It works, because nothing has to leave your device.</p>
  <h3>Watch the network</h3>
  <p>On a computer, press F12 and open the Network tab before you choose a photo. You will see software arriving, and small visit-count messages to cloudflareinsights.com. No request will be anywhere near the size of your photo going out.</p>
  <h3>Read the rule your browser enforces</h3>
  <p>This site sends a security rule called a Content Security Policy. It tells your browser to block connections to anywhere except this site and Cloudflare’s visit counter. In the Network tab, click the page itself and look for <b>connect-src</b> in the response headers.</p>
  <h2>What is kept on your device</h2>
  <p>Only software, so the tools start faster and work offline. Your photos and results are gone when you close the page. To see or delete what is saved, open any tool and choose “Use it offline”.</p>
</section>`,
  },
]
