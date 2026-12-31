# Hermes Desktop plugins

Independent, opt-in extensions for Hermes Desktop. Each folder is a standalone package. Choose only the ones you want.

### [Orbit Activity](orbit-activity/)

See the current tool stage and code target in a compact status bar with expandable parallel call history.

Reads live tool events and derives short labels from arguments, file names and symbols. Labels may reveal project details on screen; kept only in memory. No file reads or model requests.

### [Orbit Adaptive Mode](orbit-adaptive/)

Choose per-message response styles and measure focused-chat token deltas with TokenLens.

Reads draft text and focused usage counters. When enabled, a style hint can accompany your prompt to the configured model. Explicit effort actions write the active session reasoning setting and can affect cost.

### [Orbit Prism](orbit-prism/)

Turn opt-in Prism prompts into expandable result cards, comparisons and percentage bars.

Reads drafts. A Prism prefix adds a formatting instruction to the prompt sent to your configured model. Card values are model output, not verified measurements.

## Local verification

From a plugin folder, use Node 24 and run `npm test` and `hermes plugins validate . --install-deps`. Optional React DOM tests take the path to a Hermes `apps/desktop` checkout with dependencies installed: `node tests/dom.mjs /path/to/apps/desktop` for Activity or `node tests/lens-dom.mjs /path/to/apps/desktop` for Adaptive. Screenshots are component renders in Chromium with sample data, not a running user session.

Maintained by DanilKulikovCEO. Independent community work, not affiliated with Nous Research. Developed with AI assistance.
