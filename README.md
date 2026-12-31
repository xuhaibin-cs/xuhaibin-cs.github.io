# xuhaibin-cs.github.io

Source of [xuhaibin-cs.github.io](https://xuhaibin-cs.github.io), the personal homepage of Haibin Xu.

- `index.html`: homepage
- `transformer-math/`: MiniANN Transformer Mathematics, 13 interactive chapters (English / 简体中文)
- `circle-of-fifths/`: interactive circle of fifths with chords, piano and sound (English / 中文 / 日本語)

Plain HTML, CSS and JavaScript with no build step. Edit the files, push to `main`, and GitHub Pages serves the result.

## Transformer Mathematics

The homepage AI card opens `transformer-math/` directly. This directory contains
all of the course's runtime assets. GitHub Pages serves it as plain HTML, CSS,
and JavaScript. The Model Lab link opens the ANN setup instructions on GitHub
for readers who want to run that separate application locally.

The course source lives in the [ANN repository](https://github.com/xuhaibin-cs/ann)
under `visualizer/static/math`, with its language helper in `visualizer/static/core`.
The initial snapshot comes from ANN commit `def439e7bef012843a28df390bc1a46e3495623f`.
Make course changes upstream, then regenerate the Pages copy using Node.js from the
site repository root. The sync copies the core mathematics unchanged and adapts
the portal, local Model Lab, and language-module links for static hosting.

```sh
node scripts/sync-transformer-math.mjs ../ANN
node scripts/sync-transformer-math.mjs ../ANN --check
```

The sync checks static JavaScript imports and explicit HTML, SVG, and CSS resource
references before writing the bundle. If you add a course asset upstream, include
it in the sync asset list. Both modes report unexpected files in the output
directory and leave them for manual review.

Run the sync regression tests with Node.js 22. They copy the ANN source into a
temporary fixture. Set `ANN_SOURCE_DIR` if the ANN checkout is elsewhere.

```sh
node --test tests/sync-transformer-math.test.mjs
```

Review the generated files together. For a local preview, serve this repository
root with any static HTTP server and open its homepage, then select the AI card.
Pages is configured to publish the root of `main`.
