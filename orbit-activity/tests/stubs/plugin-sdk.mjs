// Minimal public-SDK stub for Node tests. No Electron, no app internals.
export const testState = {
  focusedSessionId: {
    value: null,
    get() {
      return this.value;
    },
  },
  focusedSessionProfile: {
    value: "default",
    get() {
      return this.value;
    },
  },
  profile: {
    value: "default",
    get() {
      return this.value;
    },
  },
};

export const host = { state: testState };

export function useValue(atom) {
  return atom.get();
}

export function __setFocus(profile, sessionId) {
  testState.focusedSessionProfile.value = profile;
  testState.focusedSessionId.value = sessionId;
}
export const Popover = "div",
  PopoverTrigger = "button",
  PopoverContent = "aside";
