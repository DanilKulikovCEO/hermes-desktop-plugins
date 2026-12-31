export { testState, host, useValue, __setFocus } from "./plugin-sdk.mjs";
import { createElement, cloneElement, Children } from "react";
export const PopoverTrigger = "button",
  PopoverContent = "aside";
export function Popover({ open, onOpenChange, children }) {
  return createElement(
    "div",
    null,
    Children.map(children, (child, i) =>
      i ? child : cloneElement(child, { onClick: () => onOpenChange(!open) }),
    ),
  );
}
