"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "../../../lib/api";
import { fetchSession, type Session } from "../../../lib/session";
import { productUnitLabels, type ProductDto } from "../../../lib/types";
import { beep, lookupProduct, parseScan, QuickProductModal, ScanInput } from "../../../components/scanner";

interface EntryLine {
  productId: string;
  code: string;
  name: string;
  unit: ProductDto["unit"];
  currentStock: number;
  quantity: number;
  isNew: boolean;
}

interface BatchResult {
  items: Array<{ productId: string; name: string; quantity: string; stockQuantity: string }>;
  products: number;
}

const STORAGE_KEY = "petflow.entrada-estoque.itens";

export default function EntradaEstoquePage() {
  const router = useRouter();
  const scanRef = useRef<HTMLInputElement>(null);
  const linesRef = useRef<EntryLine[]>([]);

  const [session, setSession] = useState<Session | null>(null);
  const [lines, setLinesState] = useState<EntryLine[]>([]);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState<{ code: string; quantity: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<BatchResult | null>(null);

  const setLines = useCallback((value: EntryLine[]) => {
    linesRef.current = value;
    setLinesState(value);
  }, []);

  const focusScan = useCallback(() => {
    window.setTimeout(() => scanRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    fetchSession().then((value) => {
      if (!value) {
        router.replace("/login");
        return;
      }
      setSession(value);
    });
  }, [router]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setLines(JSON.parse(saved) as EntryLine[]);
    } catch {
      // sem armazenamento local
    }
  }, [setLines]);
  useEffect(() => {
    try {
      if (lines.length) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignora
    }
  }, [lines]);

  const addLine = useCallback(
    (product: ProductDto, quantity: number, code: string, isNew = false) => {
      if (product.status !== "ACTIVE") {
        beep("error");
        setMessage({ kind: "error", text: `"${product.name}" está inativo. Reative no cadastro de produtos.` });
        return;
      }
      const current = linesRef.current;
      const existing = current.find((line) => line.productId === product.id);
      const line: EntryLine = {
        productId: product.id,
        code: product.barcode ?? product.sku ?? code,
        name: product.name,
        unit: product.unit,
        currentStock: Number(product.stockQuantity),
        quantity: (existing?.quantity ?? 0) + quantity,
        isNew: existing?.isNew ?? isNew,
      };
      setLines([line, ...current.filter((item) => item.productId !== product.id)]);
      beep("ok");
      setMessage({ kind: "ok", text: `+${quantity} ${product.name} (total na nota: ${line.quantity})` });
    },
    [setLines],
  );

  const handleScan = useCallback(
    async (raw: string) => {
      const parsed = parseScan(raw);
      if (!parsed) return;
      setBusy(true);
      setMessage(null);
      setResult(null);
      try {
        const product = await lookupProduct(parsed.code);
        if (!product) {
          beep("error");
          setUnknown(parsed);
          return;
        }
        addLine(product, parsed.quantity, parsed.code);
      } catch (err) {
        beep("error");
        setMessage({ kind: "error", text: err instanceof ApiError ? err.message : "Falha ao consultar o produto." });
      } finally {
        setBusy(false);
        focusScan();
      }
    },
    [addLine, focusScan],
  );

  function changeQuantity(productId: string, value: string) {
    const quantity = Number(value.replace(",", "."));
    setLines(
      linesRef.current.map((line) =>
        line.productId === productId
          ? { ...line, quantity: Number.isFinite(quantity) && quantity > 0 ? Math.round(quantity * 1000) / 1000 : 1 }
          : line,
      ),
    );
  }

  async function confirmEntry() {
    if (!lines.length || saving) return;
    const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0);
    if (!window.confirm(`Dar entrada de ${totalUnits} unidade(s) em ${lines.length} produto(s)?`)) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await api<BatchResult>("/api/stock/entries/batch", {
        method: "POST",
        body: JSON.stringify({
          items: lines.map((line) => ({ productId: line.productId, quantity: String(line.quantity) })),
          reference: reference.trim() || null,
          notes: notes.trim() || "Entrada pelo leitor de código de barras",
        }),
      });
      beep("ok");
      setResult(response);
      setLines([]);
      setReference("");
      setNotes("");
    } catch (err) {
      beep("error");
      setMessage({ kind: "error", text: err instanceof ApiError ? err.message : "Não foi possível registrar a entrada." });
    } finally {
      setSaving(false);
      focusScan();
    }
  }

  if (!session) {
    return <p className="py-16 text-center text-sm text-slate-500">Carregando...</p>;
  }

  const totalUnits = lines.reduce((sum, line) => sum + line.quantity, 0);
  const inputClass =
    "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Entrada de estoque pelo leitor</h2>
          <p className="text-sm text-slate-500">
            Passe o código de cada produto da nota. Repetir o código soma a quantidade.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/frente-de-caixa" className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800">
            Frente de caixa
          </Link>
          <Link href="/produtos" className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Produtos
          </Link>
        </div>
      </div>

      <ScanInput
        ref={scanRef}
        onScan={(raw) => void handleScan(raw)}
        onPick={(product, quantity) => {
          addLine(product, quantity, product.barcode ?? product.sku ?? "");
          focusScan();
        }}
        disabled={busy || saving}
      />

      {message && (
        <div
          aria-live="polite"
          className={`rounded-md px-3 py-2 text-sm font-medium ${
            message.kind === "error" ? "bg-red-50 text-red-700" : "bg-teal-50 text-teal-800"
          }`}
        >
          {message.text}
        </div>
      )}

      {result && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">Entrada registrada: {result.products} produto(s).</p>
          <ul className="mt-2 list-disc pl-5">
            {result.items.map((item) => (
              <li key={item.productId}>
                {item.name}: +{Number(item.quantity)} → saldo {Number(item.stockQuantity)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="entry-ref" className="mb-1 block text-sm text-slate-700">Nota fiscal / referência</label>
          <input id="entry-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex.: NF 12345 — Distribuidora Pet" className={inputClass} />
        </div>
        <div>
          <label htmlFor="entry-notes" className="mb-1 block text-sm text-slate-700">Observação</label>
          <input id="entry-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Opcional" className={inputClass} />
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Produto</th>
              <th className="px-4 py-3 text-right">Saldo atual</th>
              <th className="px-4 py-3 text-center">Entrada</th>
              <th className="px-4 py-3 text-right">Saldo depois</th>
              <th className="px-4 py-3" aria-label="Remover" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.productId} className="border-b border-slate-100">
                <td className="px-4 py-2 font-mono text-xs text-slate-500">{line.code}</td>
                <td className="px-4 py-2 font-medium text-slate-800">
                  {line.name}
                  <span className="ml-1 text-xs font-normal text-slate-400">({productUnitLabels[line.unit]})</span>
                  {line.isNew && (
                    <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-800">
                      Novo
                    </span>
                  )}
                </td>
                <td className="px-4 py-2 text-right text-slate-600">{line.currentStock}</td>
                <td className="px-4 py-2 text-center">
                  <input
                    value={line.quantity}
                    onChange={(event) => changeQuantity(line.productId, event.target.value)}
                    onKeyDown={(event) => event.key === "Enter" && focusScan()}
                    inputMode="decimal"
                    aria-label={`Quantidade de ${line.name}`}
                    className="w-20 rounded border border-slate-300 py-1 text-center"
                  />
                </td>
                <td className="px-4 py-2 text-right font-semibold text-slate-900">
                  {Math.round((line.currentStock + line.quantity) * 1000) / 1000}
                </td>
                <td className="px-4 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => setLines(linesRef.current.filter((item) => item.productId !== line.productId))}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Remover
                  </button>
                </td>
              </tr>
            ))}
            {!lines.length && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                  Nenhum produto lido ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {lines.length} produto(s) · {totalUnits} unidade(s)
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!lines.length}
            onClick={() => window.confirm("Descartar os itens lidos?") && setLines([])}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Limpar
          </button>
          <button
            type="button"
            disabled={!lines.length || saving}
            onClick={() => void confirmEntry()}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {saving ? "Registrando..." : "Confirmar entrada"}
          </button>
        </div>
      </div>

      {unknown && (
        <QuickProductModal
          code={unknown.code}
          askStock={false}
          onCancel={() => {
            setUnknown(null);
            focusScan();
          }}
          onCreated={(product) => {
            const pending = unknown;
            setUnknown(null);
            addLine(product, pending.quantity, pending.code, true);
            focusScan();
          }}
        />
      )}
    </div>
  );
}
