# Bill Hawk

Bill Hawk reads a bill or receipt in your browser and checks that its arithmetic adds up.

![Bill Hawk checking its sample bill: a red banner says the bill doesn't add up, and the wrong amount for eggs, 9.50, is circled with "should be $8.50" below it](docs/screenshot.png)

Drop in a PNG, JPG, WEBP or PDF. The app extracts the line items and totals, then checks that:

- quantity × unit price = line total
- the line totals add up to the subtotal
- subtotal + tax + tip + other charges − discount = grand total

The top of the page gives the answer: green if the bill adds up, red with a list of problems if it doesn't. It stays yellow if there is no total to compare with or the scan was hard to read. Wrong amounts are circled in red with the figure they should be. If the scan missed a line, choose **Add lines from part of the bill** and drag over it. You can correct any misread value, and the checks update as you type. Results export as CSV or JSON.

## Use it

Open `index.html` in a browser. There is nothing to install. Click **Try a sample bill** to see it find a deliberate mistake, or **Type one in** to check a bill by hand.

You need an internet connection to scan: the OCR engine (Tesseract.js), the PDF reader (PDF.js) and the fonts are downloaded when needed.

## Privacy

Scanning runs on your device. If a scan is weak, blank or has no readable items, the app offers a second reading by [OCR.space](https://ocr.space), a third-party online service. It asks before each automatic upload. The **Upload to OCR.space and read again** button uploads the current file as soon as you click it.

The app comes with OCR.space's shared test key, which is heavily rate-limited. You can add your own [free key](https://ocr.space/ocrapi/freekey) under **Settings**. It is saved unencrypted in your browser's local storage.

## Limits

- "The numbers add up" means the numbers that were read add up. It doesn't prove they were read correctly, so compare them with the bill.
- Only the first 8 pages of a PDF are read.
- Handwriting mostly can't be read on your device. In a test with eight small bill photos, only the typed one was read; the seven handwritten ones were not. Type those in by hand.
- It has been tested in Chrome, but not in Firefox or Safari.

## Architecture

Bill Hawk has no server of its own. Everything below runs in the browser except OCR.space.

```mermaid
flowchart TD
    image["Image"] --> canvas["Page images"]
    pdf["PDF"] -->|"PDF.js"| canvas
    canvas --> local["Tesseract.js<br/>reads on your device"]
    local --> good{"Good enough?"}
    good -->|"yes"| parse["Parser<br/>text to items and totals"]
    good -->|"no"| ask{"OK to upload?"}
    ask -->|"no: keep the first reading"| parse
    ask -->|"yes"| cloud(["OCR.space<br/>online service"])
    canvas -.->|"Upload and read again button"| cloud
    cloud --> parse
    parse --> bill["Bill<br/>items and totals"]
    typed["Typed or corrected by hand"] --> bill
    bill --> audit["Audit<br/>checks the arithmetic in cents"]
    audit --> verdict["Verdict and circled mistakes"]
    audit --> files["CSV or JSON file"]
```

**Add lines from part of the bill** sends just the marked area through the same steps and adds what it finds to the bill.

The parsing, audit and export logic is in the `<script data-logic>` block of `index.html`, which `test.mjs` tests. The second script block handles the page, the OCR engines and settings.

## Development

The whole app is in `index.html`. You need Node.js only for these two commands:

```sh
node test.mjs        # test the parsing, audit and export logic
node css/build.mjs   # rebuild the CSS inside index.html
```

Run the CSS build after changing `css/styles.css`, `css/tailwind.config.js` or any class name in `index.html`. It downloads Tailwind CSS through `npx`, so it needs an internet connection. Don't edit the generated `<style id="app-css">` block by hand.

## License

[MIT](LICENSE)
