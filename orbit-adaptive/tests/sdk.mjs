export const COMPOSER_AREAS = { actions: "composer.actions", middleware: "composer.middleware" };
export const atom = (v) => ({
  get: () => v,
  set: (n) => {
    v = n;
  },
});
export const useValue = (a) => a.get();
export const jsx = (type, props) => ({ type, props });
export const host = {};
export const Popover = "popover",
  PopoverTrigger = "button",
  PopoverContent = "section";
export const useState = () => [null, () => {}],
  useEffect = () => {};
