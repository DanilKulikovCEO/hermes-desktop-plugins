// Minimal jsx-runtime stub: returns plain trees that tests can inspect.
export function jsx(type, props) {
  return { type, props: props ?? {} };
}

export function jsxs(type, props) {
  return { type, props: props ?? {} };
}
