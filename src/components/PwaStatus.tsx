import { useSyncExternalStore } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { useI18n } from "../lib";
import { localeCatalogs } from "../locales";

function subscribeToConnection(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function PwaStatus() {
  const { language } = useI18n();
  const text = localeCatalogs[language].pwa;
  const online = useSyncExternalStore(subscribeToConnection, () => navigator.onLine);
  const { needRefresh: [updateAvailable], updateServiceWorker } = useRegisterSW();

  if (online && !updateAvailable) return null;
  return (
    <div className="pwa-notice" role="status">
      <span>{online ? text.updateAvailable : text.offline}</span>
      {online && (
        <button type="button" className="button secondary" onClick={() => void updateServiceWorker(true)}>
          {text.reload}
        </button>
      )}
    </div>
  );
}
