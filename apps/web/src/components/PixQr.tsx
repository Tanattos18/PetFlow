"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { pixPayload } from "@petflow/shared";
import { api } from "../lib/api";

export interface PixConfig {
  key: string;
  name: string;
  city: string;
  bank: string | null;
}

/** Recebedor do Pix configurado na API (.env); null quando não há chave. */
export function usePixConfig(): PixConfig | null {
  const [config, setConfig] = useState<PixConfig | null>(null);
  useEffect(() => {
    api<{ pix: PixConfig | null }>("/api/sales/pix", { redirectOnUnauthorized: false })
      .then((data) => setConfig(data.pix))
      .catch(() => setConfig(null));
  }, []);
  return config;
}

/** QR Code Pix grande, com o valor da venda, para o cliente ler + "copia e cola". */
export function PixQr({ config, amount }: { config: PixConfig; amount: number }) {
  const [image, setImage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const payload = amount > 0 ? pixPayload({ ...config, amount: Math.round(amount * 100) / 100 }) : null;

  useEffect(() => {
    setCopied(false);
    if (!payload) {
      setImage(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(payload, { margin: 1, width: 520, errorCorrectionLevel: "M" })
      .then((url) => !cancelled && setImage(url))
      .catch(() => !cancelled && setImage(null));
    return () => {
      cancelled = true;
    };
  }, [payload]);

  if (!payload) {
    return <p className="text-sm text-slate-500">Adicione produtos para gerar o QR do Pix.</p>;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(payload ?? "");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-4xl font-bold tabular-nums text-slate-900">
        {amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
      </p>
      {image ? (
        <img src={image} alt="QR Code Pix com o valor da venda" width={260} height={260} className="rounded-lg border border-slate-200" />
      ) : (
        <div className="h-[260px] w-[260px] animate-pulse rounded-lg bg-slate-100" />
      )}
      <p className="text-base font-medium text-slate-800">{config.name}</p>
      {config.bank && <p className="-mt-2 text-sm text-slate-500">{config.bank}</p>}
      <button
        type="button"
        onClick={() => void copy()}
        className="rounded-md border border-teal-600 px-3 py-1 text-sm font-medium text-teal-800 hover:bg-teal-50"
      >
        {copied ? "Copiado!" : "Copiar código Pix (copia e cola)"}
      </button>
    </div>
  );
}
