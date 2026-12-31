# Orbit Adaptive Mode

Choose per-message response styles and measure focused-chat token deltas with TokenLens.

## Use

Enable **Orbit Adaptive Mode** in Hermes Desktop Plugins after installation. Requires Hermes 1.0.8 or later. Disable there to remove the UI.

Select Auto or a style in the composer. Auto uses local English and Russian rules and skips neutral prompts. Overrides such as `[Deep] compare APIs` work while a mode is enabled. Off disables hints. Styles apply to the window and reset on reload. Lens → Start measuring sets a baseline until focus changes or counters reset. The delta is reported usage, not savings or a bill. Economy does not change reasoning depth. Only Chat actions change depth; this persists for the session until changed again.

![Rendered example using test data](preview.png)

## Privacy and side effects

Reads draft text and focused usage counters. When enabled, a style hint can accompany your prompt to the configured model. Explicit effort actions write the active session reasoning setting and can affect cost. No independent network requests, telemetry, stored credentials, shell commands, background workers or disk writes by the plugin. No Python backend. No other Orbit plugin required.

## Development

Node 24: `npm test` (no install required). Run `hermes plugins validate . --install-deps`. The screenshot shows the real component with sample inputs and a test SDK shell, not a live session.
