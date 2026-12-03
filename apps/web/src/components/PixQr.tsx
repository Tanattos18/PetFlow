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

/** QR Code Pix com o valor da venda + botão "copia e cola". */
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
    QRCode.toDataURL(payload, { margin: 1, width: 220, errorCorrectionLevel: "M" })
      .then((url) => !cancelled && setImage(url))
      .catch(() => !cancelled && setImage(null));
    return () => {
      cancelled = true;
    };
  }, [payload]);

  if (!payload) {
    return <p className="mt-3 text-sm text-slate-500">Adicione produtos para gerar o QR do Pix.</p>;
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
    <div className="mt-3 flex items-center gap-3 rounded-lg border border-teal-200 bg-teal-50 p-3">
      {image ? (
        <img src={image} alt="QR Code Pix com o valor da venda" width={128} height={128} className="rounded bg-white" />
      ) : (
        <div className="h-32 w-32 animate-pulse rounded bg-white" />
      )}
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-slate-900">Pix de {amount.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
        <p className="truncate text-slate-600">{config.name}</p>
        {config.bank && <p className="text-xs text-slate-500">{config.bank}</p>}
        <button
          type="button"
          onClick={() => void copy()}
          className="mt-2 rounded-md border border-teal-600 px-2 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
        >
          {copied ? "Copiado!" : "Copiar código Pix"}
        </button>
      </div>
    </div>
  );
}
