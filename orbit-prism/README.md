# Orbit Prism

Turn opt-in Prism prompts into expandable result cards, comparisons and percentage bars.

## Use

Enable **Orbit Prism** in Hermes Desktop Plugins after installation. Requires Hermes 1.0.8 or later. Disable there to remove the UI.

Send `Prism: Compare two queue designs` or `Призма: сравни два варианта`. Ordinary messages are untouched. Cards require the model to emit a valid directive. Invalid cards fall back to text. Example:

```text
::orbit-prism{title="Tradeoffs" summary="Pick by workload" options="FIFO:Ordered|Priority:Urgent first"}
```

![Rendered example using test data](preview.png)

## Privacy and side effects

Reads drafts. A Prism prefix adds a formatting instruction to the prompt sent to your configured model. Card values are model output, not verified measurements. No independent network requests, telemetry, stored credentials, shell commands, background workers or disk writes by the plugin. No Python backend. No other Orbit plugin required.

## Development

Node 24: `npm test` (no install required). Run `hermes plugins validate . --install-deps`. The screenshot shows the real component with sample inputs and a test SDK shell, not a live session.
