"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { Camera, Printer, QrCode, Search, X } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { locationPath } from "@/lib/rules";
import type { Item } from "@/lib/types";
import { Badge, btnGhost, btnPrimary, cardCls, Empty, ErrorNote, Field, inputCls, PageHead } from "@/components/ui";

function LabelInner() {
  const { data } = useStore();
  const params = useSearchParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [qrUrls, setQrUrls] = useState<Record<string, string>>({});
  const [manualCode, setManualCode] = useState(params.get("kode") ?? "");
  const [scanResult, setScanResult] = useState<Item | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);

  useEffect(() => {
    const kode = params.get("kode");
    if (kode) {
      const item = data.items.find((i) => i.code === kode);
      if (item) { setSelected(new Set([item.id])); setScanResult(item); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.items.length]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const item of data.items.filter((i) => selected.has(i.id))) {
        next[item.id] = await QRCode.toDataURL(item.code, { width: 320, margin: 1 });
      }
      if (!cancelled) setQrUrls(next);
    })();
    return () => { cancelled = true; };
  }, [selected, data.items]);

  const findByCode = (raw: string) => {
    const code = raw.trim();
    const item = data.items.find((i) => i.code.toLowerCase() === code.toLowerCase()
      || (i.serial_number ?? "").toLowerCase() === code.toLowerCase());
    if (item) {
      setScanResult(item); setScanError(null);
      setSelected((s) => new Set(s).add(item.id));
    } else {
      setScanResult(null);
      setScanError(`Kode "${code}" tidak ditemukan. Periksa label, atau daftarkan barang baru dengan kode ini di menu Barang.`);
    }
  };

  const stopScan = async () => {
    try { await scannerRef.current?.stop(); } catch { /* sudah berhenti */ }
    try { scannerRef.current?.clear(); } catch { /* abaikan */ }
    scannerRef.current = null;
    setScanning(false);
  };

  const startScan = async () => {
    setScanError(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("qr-reader");
      scannerRef.current = scanner;
      setScanning(true);
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decoded) => { void stopScan(); findByCode(decoded); },
        () => { /* frame tanpa kode: abaikan */ },
      );
    } catch {
      setScanning(false);
      setScanError("Kamera tidak bisa dibuka (izin ditolak / tidak ada kamera / bukan HTTPS). Pakai input kode manual di bawah — scanner USB juga bisa mengetik ke kotak itu.");
    }
  };

  useEffect(() => () => { void stopScan(); }, []);

  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const selectedItems = data.items.filter((i) => selected.has(i.id));

  return (
    <>
      <div className="no-print">
        <PageHead title="Label QR & scan"
          sub="Pilih barang untuk membuat label QR berisi kode barang, lalu cetak. Scan memakai kamera browser; input manual menerima scanner USB/Bluetooth (keyboard wedge)." />
        <ErrorNote message={scanError} />

        <div className="grid gap-4 lg:grid-cols-2">
          <section className={cardCls} aria-label="Scan QR">
            <h2 className="mb-3 flex items-center gap-2 font-bold text-ink">
              <Camera size={20} className="text-teal-ssr" aria-hidden /> Scan kode
            </h2>
            <div id="qr-reader" className={`overflow-hidden rounded-[12px] bg-ink ${scanning ? "min-h-64" : "hidden"}`} />
            <div className="mt-3 flex flex-wrap gap-2">
              {scanning ? (
                <button type="button" className={btnGhost} onClick={() => void stopScan()}>
                  <X size={17} aria-hidden /> Berhenti scan
                </button>
              ) : (
                <button type="button" className={btnPrimary} onClick={() => void startScan()}>
                  <Camera size={17} aria-hidden /> Buka kamera
                </button>
              )}
            </div>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); findByCode(manualCode); }}>
              <label className="min-w-0 flex-1">
                <span className="sr-only">Kode barang manual</span>
                <input value={manualCode} onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Ketik / scan USB kode barang" className={inputCls} />
              </label>
              <button type="submit" className={btnGhost}><Search size={17} aria-hidden /> Cari</button>
            </form>
            {scanResult ? (
              <div className="mt-4 rounded-[12px] border border-teal-ssr/40 bg-teal-soft p-4" role="status">
                <p className="font-bold text-ink">{scanResult.name}</p>
                <p className="num text-sm text-muted-ssr">
                  {scanResult.code} · {locationPath(scanResult.location_id, data.locations)}
                  {scanResult.item_type === "consumable" ? ` · stok ${scanResult.current_stock}` : ` · ${scanResult.status}`}
                </p>
                <Badge tone="teal">Ditemukan — labelnya ikut dipilih di bawah</Badge>
              </div>
            ) : null}
          </section>

          <section className={cardCls} aria-label="Pilih barang untuk label">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-bold text-ink">
                <QrCode size={20} className="text-teal-ssr" aria-hidden /> Pilih label ({selected.size})
              </h2>
              <div className="flex gap-2">
                <button type="button" className={btnGhost} onClick={() => setSelected(new Set(data.items.map((i) => i.id)))}>Semua</button>
                <button type="button" className={btnGhost} onClick={() => setSelected(new Set())}>Kosongkan</button>
              </div>
            </div>
            {data.items.length === 0 ? <Empty title="Belum ada barang" /> : (
              <ul className="max-h-96 divide-y divide-hairline overflow-y-auto">
                {data.items.map((i) => (
                  <li key={i.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2.5">
                      <input type="checkbox" checked={selected.has(i.id)} onChange={() => toggle(i.id)}
                        className="h-5 w-5 accent-[#0f766e]" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">{i.name}</span>
                        <span className="num block text-xs text-muted-ssr">{i.code} · {locationPath(i.location_id, data.locations)}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className="print-area mt-4 rounded-[14px] border border-hairline bg-white p-4 sm:p-5" aria-label="Pratinjau label">
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-ink">Pratinjau label ({selectedItems.length})</h2>
          <button type="button" className={btnPrimary} disabled={selectedItems.length === 0} onClick={() => window.print()}>
            <Printer size={17} aria-hidden /> Cetak label / PDF
          </button>
        </div>
        {selectedItems.length === 0 ? (
          <div className="no-print"><Empty title="Belum ada label dipilih" sub="Centang barang di atas untuk membuat label QR." /></div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {selectedItems.map((i) => (
              <div key={i.id} className="rounded-[10px] border border-hairline p-3 text-center">
                <p className="text-[11px] font-bold tracking-wide text-teal-dark uppercase">Politeknik SSR</p>
                {qrUrls[i.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qrUrls[i.id]} alt={`QR ${i.code}`} className="mx-auto my-2 h-28 w-28" />
                ) : <div className="skeleton mx-auto my-2 h-28 w-28" />}
                <p className="text-sm leading-tight font-bold text-ink">{i.name}</p>
                <p className="num mt-1 text-xs font-semibold">{i.code}</p>
                <p className="mt-0.5 truncate text-[11px] text-muted-ssr">{locationPath(i.location_id, data.locations)}</p>
              </div>
            ))}
          </div>
        )}
      </section>
      <div className="no-print mt-4">
        <Field label="Catatan cetak">
          <p className="text-sm text-muted-ssr">
            Cetak lewat dialog browser (kertas stiker A4 atau simpan PDF). Untuk printer thermal,
            pilih ukuran kertas label di dialog cetak sistem.
          </p>
        </Field>
      </div>
    </>
  );
}

export default function LabelPage() {
  return (
    <Suspense fallback={<div className="skeleton h-64" aria-label="Memuat" />}>
      <LabelInner />
    </Suspense>
  );
}
