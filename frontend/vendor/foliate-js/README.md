# foliate-js (vendored)

- Source: https://github.com/johnfactotum/foliate-js — commit `78914aef4466eb960965702401634c2cb348e9b1` — MIT (see LICENSE).
- Why vendored: the project publishes no npm package and says it is unstable; pinning a commit is its own recommendation.
- Copied unchanged: view, epub, epubcfi, mobi, fb2, fixed-layout, paginator, overlayer, progress, search, text-walker, uri-template, tts, vendor/zip.js, vendor/fflate.js.
- Replaced by stubs: `pdf.js` (we use pdfjs-dist in `src/reading/adapters/PdfAdapter.js`) and `comic-book.js` (not supported).
- Not copied: demo reader, UI, tests, bundled pdf.js build.
- To update: re-copy the same files from a newer commit, update the hash above, run the reading-room tests and open one EPUB by hand.
