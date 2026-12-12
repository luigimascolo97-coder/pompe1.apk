// Lab "Mantieni schermo sempre acceso": attivo solo mentre la schermata che lo contiene è aperta.
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";

import { useLab } from "@/src/lib/lab";

export function KeepAwake() {
  const on = !!useLab().keepAwake;
  useEffect(() => {
    if (!on) return;
    void activateKeepAwakeAsync("lab").catch(() => {});
    return () => void deactivateKeepAwake("lab").catch(() => {});
  }, [on]);
  return null;
}
