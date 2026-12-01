import { useSyncExternalStore } from "react";

const MOBILE_BREAKPOINT = 768;

let mql: MediaQueryList | undefined;
const getMql = () =>
  (mql ??= window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`));

function subscribe(onStoreChange: () => void) {
  const m = getMql();
  m.addEventListener("change", onStoreChange);
  return () => m.removeEventListener("change", onStoreChange);
}

export function useIsMobile() {
  return useSyncExternalStore(
    subscribe,
    () => getMql().matches,
    () => false,
  );
}
