export const COMPOSER_AREAS = { actions: "composer.actions", middleware: "composer.middleware" };
export const atom = (v) => ({
  get: () => v,
  set: (n) => {
    v = n;
  },
});
export const useValue = (a) => a.get();
export const Popover = "div",
  PopoverTrigger = "button",
  PopoverContent = "section";
export const host = {
  state: {
    focusedSessionId: atom("s"),
    focusedSessionOwner: atom(null),
    focusedSessionProfile: atom("p"),
    connectionId: atom("local"),
    focusedUsage: atom(null),
  },
};
