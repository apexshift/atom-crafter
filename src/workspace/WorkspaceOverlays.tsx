// consumer: compositor overlays — busy spinner and toast, mounted by App.tsx.
import type { Toast as PageToast } from "../page/pageModel";

export function BusyOverlay({ message }: { message: string }) {
  return (
    <div className="busy-overlay">
      <div className="spinner" />
      <div>{message}</div>
    </div>
  );
}

export function Toast({ toast }: { toast: PageToast }) {
  return <div className={`toast ${toast.kind}`}>{toast.msg}</div>;
}
