// Minimal React stub for module-loading tests. Component rendering is tested
// through the plugin's pure renderPanel() function instead.
export function useState(initial) {
  return [typeof initial === "function" ? initial() : initial, () => {}];
}

export function useSyncExternalStore(_subscribe, getSnapshot) {
  return getSnapshot();
}
