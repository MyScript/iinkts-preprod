# Environment setup

## Configure project

Requires Node.js >= 22.18 (unit tests load a TypeScript Jest transformer through Node's built-in type stripping).

1. Download sources
2. Install yarn 4 via Corepack (bundled with Node.js).
    * `corepack enable`
    * `corepack install` (reads the `packageManager` field in `package.json` and installs the pinned yarn version)
3. Install dependencies.
    * `yarn install`
4. Build the library using our yarn script.
    * `yarn build:lib`
    * Optional: `yarn setup:examples` once, only to open the tldraw and Excalidraw examples (see below)
5. Put your credentials in `.env.local` (`HOST`, `APPLICATION_KEY`, `HMAC_KEY`, optional `SCHEME`): `yarn dev` loads them into the examples on localhost.
6. Run the server and the live reload using our yarn script.
    * `yarn dev`. Examples will be available on `http://localhost:8000/examples/index.html`

**tldraw and Excalidraw examples**

These two examples (`examples/custom-rendering/tldraw-websocket-client` and `examples/custom-rendering/excalidraw-websocket-client`) are React apps built with Vite, with their own dependencies. They do not use `src/` directly: they use the library build copied into their `node_modules/iink-ts`.

* To open them from the example gallery: run `yarn setup:examples` once. It installs their dependencies, builds the library, copies it into both examples and builds them into their `dist/`, which `yarn dev` then serves.
* To debug one with live reload:
    1. `yarn prepare:tldraw` (or `yarn prepare:excalidraw`): builds the library and copies `dist/` into the example. Run it again after each change in `src/`.
    2. `cd examples/custom-rendering/tldraw-websocket-client` (or `excalidraw-websocket-client`), then `yarn dev`: starts the Vite dev server and opens the browser (`http://localhost:5173` by default). Changes in the example's own `src/` reload the page.
    3. On first load, a form asks for the server (host, scheme, application key, HMAC key): the Vite server runs on another origin, so `.env.local` is not loaded there. The values are kept in the browser's `localStorage`.

**Start coding**

7. Debug using your favorite browser dev tools. `yarn dev` builds with source maps, the TypeScript sources show under `src/`. Every change in sources triggers a rebuild and reloads the page; lint and tests are not run, use the commands below.

**Useful commands**

* `yarn lint` — lint sources and tests
* `yarn typecheck` — type check sources and tests
* `yarn test:unit` — run unit tests (Jest)
* `yarn test:examples` — run end-to-end tests (Playwright); `yarn test:examples:docker` runs them in Docker like the CI
* `yarn build:docs` — generate API documentation (TypeDoc)

**Prefix Helper**

* **T**: correspond to TypeScript type (ex: TInkCanvasConfiguration, TStyle...)
* **I**: correspond to Ink with HTTPClientV2 (IWriterManager, IModel, IHistoryManager...)
* **II**: correspond to Interactive Ink with WebSocketClient (IIModel, IIHistoryManager, IITypesetManager...)
* **InteractiveInkSSR**: correspond to Interactive Ink Server Side Rendering with WebSocketSSRClient
