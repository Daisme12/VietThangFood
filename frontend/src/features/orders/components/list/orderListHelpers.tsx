import React from "react";
import { PghDeliveryState } from "../../../../lib/kitchenProductionStore";

export function toIsoDateLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export function isoToDisplayDate(iso: string): string {
  const parts = (iso || "").split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
}

export function renderDeliveryStateBadge(
  isPXK: boolean,
  deliveryState: PghDeliveryState | null,
  overdueDays = 0,
  compact = false,
  onToggle?: () => void,
  busy = false,
): React.ReactNode {
  const sizeCls = compact
    ? "px-2 py-0.5 text-[10px]"
    : "inline-block px-2.5 py-0.5 text-[11px]";

  if (isPXK) {
    return (
      <span
        className={`${sizeCls} rounded-full font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200`}
      >
        PXK
      </span>
    );
  }
  if (deliveryState === "pxk_created") {
    return (
      <span
        className={`${sizeCls} rounded-full font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200`}
      >
        Đã tạo PXK
      </span>
    );
  }
  if (deliveryState === "approved") {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          onToggle?.();
        }}
        className={`${sizeCls} rounded-full font-extrabold bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300 transition cursor-pointer disabled:opacity-60`}
        title="Bấm để chuyển lại về Chưa giao"
      >
        {busy ? "Đang lưu..." : "Dự kiến giao"}
      </button>
    );
  }
  if (overdueDays > 0) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          onToggle?.();
        }}
        className={`${sizeCls} rounded-full font-extrabold bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 transition cursor-pointer disabled:opacity-60`}
        title={`Đơn đã lên quá ${overdueDays} ngày chưa giao — bấm để chuyển sang Dự kiến giao`}
      >
        {busy ? "Đang lưu..." : `⚠️ Quá ${overdueDays} ngày`}
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      className={`${sizeCls} rounded-full font-bold bg-slate-100 hover:bg-amber-100 hover:text-amber-800 hover:border-amber-300 text-slate-600 border border-slate-200 transition cursor-pointer disabled:opacity-60`}
      title="Bấm nhanh để chuyển sang Dự kiến giao"
    >
      {busy ? "Đang lưu..." : "Chưa giao"}
    </button>
  );
}
