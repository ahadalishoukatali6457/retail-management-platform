"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";
import { formatPKR } from "@/lib/domain";
import type { Locale, TranslationKey } from "@/lib/i18n/dictionary";

export type AnyRecord = Record<string, any>;
export type Translate = (key: TranslationKey) => string;

export function money(value: unknown, locale: Locale): string {
  return formatPKR(Number(value ?? 0), locale);
}

export function productName(product: AnyRecord, locale: Locale): string {
  return locale === "ur" ? product.nameUr || product.nameEn : product.nameEn;
}

export function variantName(variant: AnyRecord, locale: Locale): string {
  return locale === "ur" ? variant.nameUr || variant.nameEn : variant.nameEn;
}

export function variantPrice(variant: AnyRecord): number {
  return Number(variant.discountPrice ?? variant.sellingPrice ?? 0);
}

export function available(variant: AnyRecord): number {
  return Math.max(Number(variant.stockQuantity ?? 0) - Number(variant.reservedStock ?? 0), 0);
}

export function Modal({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <Card className={`max-h-[92vh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-2xl ${wide ? "max-w-4xl" : "max-w-2xl"}`}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-xl font-bold">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </Button>
        </div>
        {children}
      </Card>
    </div>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
    </label>
  );
}

export function TextField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  dir?: string;
}) {
  return (
    <Field label={props.label}>
      <Input
        type={props.type ?? "text"}
        value={props.value}
        placeholder={props.placeholder}
        required={props.required}
        dir={props.dir}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </Field>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <Card className="p-10 text-center text-slate-500 dark:text-slate-400">
      <p className="font-medium">{text}</p>
    </Card>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card className="p-4">
      <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </Card>
  );
}

export function DataTable({
  headers,
  rows,
  emptyText,
}: {
  headers: string[];
  rows: ReactNode[][];
  emptyText: string;
}) {
  if (!rows.length) return <EmptyState text={emptyText} />;
  return (
    <Card className="overflow-x-auto">
      <table>
        <thead>
          <tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
              {row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export function downloadCsv(filename: string, rows: unknown[][]) {
  const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = "\uFEFF" + rows.map((row) => row.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function printHtml(title: string, bodyHtml: string, widthMm: 58 | 80 | 210 = 210) {
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return;
  win.document.write(`<!doctype html><html><head><title>${title}</title>
    <style>
      @page { size: ${widthMm}mm auto; margin: ${widthMm === 210 ? 14 : 4}mm; }
      body { font-family: Arial, sans-serif; color: #111; margin: 0; }
      .receipt { width: ${widthMm === 210 ? "auto" : `${widthMm - 8}mm`}; margin: 0 auto; }
      h1 { font-size: ${widthMm === 210 ? 24 : 17}px; text-align: center; margin: 0 0 4px; }
      .center { text-align: center; } .muted { color: #555; font-size: 12px; }
      table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: ${widthMm === 210 ? 13 : 11}px; }
      th, td { padding: 5px 3px; border-bottom: 1px dashed #bbb; text-align: left; }
      .right { text-align: right; } .total { font-size: 16px; font-weight: 700; }
      .row { display: flex; justify-content: space-between; gap: 12px; margin: 4px 0; }
    </style></head><body><div class="receipt">${bodyHtml}</div>
    <script>window.onload = () => window.print();</script></body></html>`);
  win.document.close();
}

export function Barcode({ value }: { value: string }) {
  const bars = [...value].flatMap((char) => {
    const code = char.charCodeAt(0);
    return [1 + (code % 3), 1 + ((code >> 2) % 2), 1 + ((code >> 4) % 3), 1];
  });
  let x = 0;
  return (
    <svg viewBox={`0 0 ${bars.reduce((a, b) => a + b, 0) * 2} 54`} className="h-12 w-full" role="img" aria-label={value}>
      {bars.map((width, index) => {
        const rectX = x;
        x += width * 2;
        return index % 2 === 0 ? (
          <rect key={index} x={rectX} y={0} width={width * 2 - 1} height={40} fill="currentColor" />
        ) : null;
      })}
      <text x="50%" y="52" textAnchor="middle" fontSize="9" fill="currentColor">{value}</text>
    </svg>
  );
}

export async function runAction(type: string, payload: AnyRecord) {
  const response = await fetch("/api/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, payload }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data.result;
}
