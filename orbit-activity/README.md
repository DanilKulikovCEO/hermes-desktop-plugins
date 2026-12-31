# Orbit Activity

See the current tool stage and code target in a compact status bar with expandable parallel call history.

## Use

Enable **Orbit Activity** in Hermes Desktop Plugins after installation. Requires Hermes 1.0.8 or later. Disable there to remove the UI.

Click the stage in the status bar to show recent calls. Click again or press Escape to close. No dock is created. Stages are heuristics, not progress guarantees. Up to 80 calls per turn and 12 sessions; counts cover retained events. Unlike a conversation sidebar, this shows task stages inside one turn.

![Rendered example using test data](preview.png)

## Privacy and side effects

Reads live tool events and derives short labels from arguments, file names and symbols. Labels may reveal project details on screen; kept only in memory. No file reads or model requests. No independent network requests, telemetry, stored credentials, shell commands, background workers or disk writes by the plugin. No Python backend. No other Orbit plugin required.

## Development

Node 24: `npm test` (no install required). Run `hermes plugins validate . --install-deps`. The screenshot shows the real component with sample inputs and a test SDK shell, not a live session.
