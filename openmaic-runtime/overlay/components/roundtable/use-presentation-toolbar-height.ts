"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** Measure fullscreen chrome and reserve its occupied space inside this classroom. */
export function usePresentationToolbarHeight(
  isPresenting: boolean,
  dockRef: RefObject<HTMLDivElement | null>,
  // Visibility only changes opacity/presence, never the reserved content slot.
  _dockVisible: boolean,
) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarHeight, setToolbarHeight] = useState(176);

  const [dockHeight, setDockHeight] = useState(76);

  useEffect(() => {
    if (!isPresenting) return;
    const toolbar = toolbarRef.current;
    if (!toolbar) return;
    const dock = dockRef.current;
    // The canvas and the stable iframe portal are siblings of Roundtable. Put
    // this inset on their classroom ancestor, never on documentElement. Padding
    // the real canvas shrinks the measured slot and the child scroll viewport;
    // clipping an unchanged full-height iframe would leave its last controls hidden.
    const root = toolbar.closest<HTMLElement>("[data-mira-classroom-root]");
    const property = "--mira-presentation-content-inset";
    const previousValue = root?.style.getPropertyValue(property) ?? "";
    const previousPriority = root?.style.getPropertyPriority(property) ?? "";
    let appliedValue = "";
    let ownsInset = true;
    const measure = () => {
      const toolbarSize = toolbar.offsetHeight;
      // Reserve the dock even when auto-hidden. Otherwise a pointerdown that
      // reveals controls moves the content before pointerup and loses the tap.
      const dockSize = Math.max(76, dockRef.current?.offsetHeight ?? 0);
      setToolbarHeight(toolbarSize);
      setDockHeight(dockSize);
      // Match the dock's 12px gap above the toolbar, plus a 12px content gap.
      if (appliedValue && (root?.style.getPropertyValue(property) !== appliedValue
          || root.style.getPropertyPriority(property) !== "")) ownsInset = false;
      if (ownsInset) {
        appliedValue = `${toolbarSize + dockSize + 24}px`;
        root?.style.setProperty(property, appliedValue);
      }
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(toolbar);
    if (dock) observer?.observe(dock);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      // Restore a pre-existing owner value and do not erase a later owner write.
      if (ownsInset && root?.style.getPropertyValue(property) === appliedValue
          && root.style.getPropertyPriority(property) === "") {
        if (previousValue) root.style.setProperty(property, previousValue, previousPriority);
        else root.style.removeProperty(property);
      }
    };
  }, [isPresenting, dockRef]);

  return { toolbarRef, toolbarHeight, dockHeight };
}
