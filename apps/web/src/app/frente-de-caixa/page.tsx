"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "../../lib/api";
import { printReceipt } from "../../lib/print";
import { fetchSession, type Session } from "../../lib/session";
import {
  paymentMethodLabels,
  productUnitLabels,
  type CashSessionDto,
  type ClientDto,
  type Paginated,
  type PaymentMethod,
  type ProductDto,
  type SaleDto,
  type ServiceDto,
} from "../../lib/types";
import { beep, lookupProduct, parseScan, QuickProductModal, ScanInput } from "../../components/scanner";
import { PixQr, usePixConfig } from "../../components/PixQr";

interface Line {
  kind: "PRODUCT" | "SERVICE";
  /** Id do produto ou do serviço. */
  id: string;
  code: string;
  name: string;
  unit: ProductDto["unit"];
  unitPrice: number;
  stock: number;
  quantity: number;
}

// v2: linhas com produto ou serviço (carrinho salvo no formato antigo é ignorado).
const STORAGE_KEY = "petflow.frente-de-caixa.carrinho.v2";
// Serviço não tem estoque: limite só para a quantidade digitada.
const SERVICE_MAX_QUANTITY = 99;

const paymentKeys: Array<{ method: PaymentMethod; key: string }> = [
  { method: "CASH", key: "F5" },
  { method: "CARD", key: "F6" },
  { method: "PIX", key: "F7" },
  { method: "OTHER", key: "F8" },
];

function brl(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function parseMoney(value: string): number {
  const normalized = value.trim().replace(/\./g, "").replace(",", ".");
  if (!normalized) return 0;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : NaN;
}

function newRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function FrenteDeCaixaPage() {
  const router = useRouter();
  const scanRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(newRequestId());

  const [session, setSession] = useState<Session | null>(null);
  const [cashOpen, setCashOpen] = useState<boolean | null>(null);
  const [clients, setClients] = useState<ClientDto[]>([]);
  const [services, setServices] = useState<ServiceDto[]>([]);
  const pixConfig = usePixConfig();

  const [lines, setLinesState] = useState<Line[]>([]);
  // Cópia síncrona da lista: leituras seguidas do leitor não podem esperar o render.
  const linesRef = useRef<Line[]>([]);
  const setLines = useCallback((next: Line[] | ((current: Line[]) => Line[])) => {
    const value = typeof next === "function" ? next(linesRef.current) : next;
    linesRef.current = value;
    setLinesState(value);
  }, []);
  const [lastId, setLastId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [unknownCode, setUnknownCode] = useState<{ code: string; quantity: number } | null>(null);

  const [payment, setPayment] = useState<PaymentMethod>("CASH");
  const [received, setReceived] = useState("");
  const [discount, setDiscount] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [clientId, setClientId] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [pixOpen, setPixOpen] = useState(false);
  const [done, setDone] = useState<{ sale: SaleDto; change: number } | null>(null);

  // --- sessão, caixa e clientes -------------------------------------------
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
    if (!session) return;
    api<CashSessionDto>("/api/cash/sessions/current", { redirectOnUnauthorized: false })
      .then(() => setCashOpen(true))
      .catch((err) => setCashOpen(err instanceof ApiError && err.status === 404 ? false : true));
    api<Paginated<ServiceDto>>("/api/services?status=ACTIVE&pageSize=50", { redirectOnUnauthorized: false })
      .then((data) => setServices(data.items))
      .catch(() => setServices([]));
    api<Paginated<ClientDto>>("/api/clients?status=ACTIVE&pageSize=100", { redirectOnUnauthorized: false })
      .then((data) => setClients(data.items))
      .catch(() => setClients([]));
  }, [session]);

  // Carrinho sobrevive a um F5 / queda de energia do navegador.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setLines(JSON.parse(saved) as Line[]);
    } catch {
      // sem armazenamento local: começa vazio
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

  const focusScan = useCallback(() => {
    window.setTimeout(() => scanRef.current?.focus(), 0);
  }, []);

  // --- totais ---------------------------------------------------------------
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const discountValue = parseMoney(discount);
  const total = Math.max(0, subtotal - (Number.isFinite(discountValue) ? discountValue : 0));
  const receivedValue = parseMoney(received);
  const change = payment === "CASH" && receivedValue > 0 ? receivedValue - total : 0;
  const itemsCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const lastLine = lines.find((line) => line.id === lastId) ?? null;

  // --- itens ----------------------------------------------------------------
  const addProduct = useCallback((product: ProductDto, quantity: number, code: string) => {
    if (product.status !== "ACTIVE") {
      beep("error");
      setMessage({ kind: "error", text: `"${product.name}" está inativo e não pode ser vendido.` });
      return;
    }
    const stock = Number(product.stockQuantity);
    const current = linesRef.current;
    const existing = current.find((line) => line.kind === "PRODUCT" && line.id === product.id);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    if (nextQuantity > stock) {
      beep("error");
      setMessage({
        kind: "error",
        text: `Estoque insuficiente de "${product.name}" (saldo ${stock}). Registre a entrada de estoque.`,
      });
      return;
    }
    const line: Line = {
      kind: "PRODUCT",
      id: product.id,
      code: product.barcode ?? product.sku ?? code,
      name: product.name,
      unit: product.unit,
      unitPrice: Number(product.salePrice),
      stock,
      quantity: nextQuantity,
    };
    // Item lido de novo sobe para o topo da lista com a quantidade somada.
    setLines([line, ...current.filter((item) => item.id !== product.id)]);
    beep("ok");
    setLastId(product.id);
    setMessage({ kind: "ok", text: `${quantity} × ${product.name}` });
  }, [setLines]);

  const addService = useCallback((service: ServiceDto) => {
    const current = linesRef.current;
    const existing = current.find((line) => line.kind === "SERVICE" && line.id === service.id);
    const line: Line = {
      kind: "SERVICE",
      id: service.id,
      code: "serviço",
      name: service.name,
      unit: "UNIDADE",
      unitPrice: Number(service.price),
      stock: SERVICE_MAX_QUANTITY,
      quantity: Math.min((existing?.quantity ?? 0) + 1, SERVICE_MAX_QUANTITY),
    };
    setLines([line, ...current.filter((item) => item.id !== service.id)]);
    beep("ok");
    setLastId(service.id);
    setMessage({ kind: "ok", text: `1 × ${service.name}` });
  }, [setLines]);

  const handleScan = useCallback(
    async (raw: string) => {
      const parsed = parseScan(raw);
      if (!parsed) return;
      setBusy(true);
      setMessage(null);
      try {
        const product = await lookupProduct(parsed.code);
        if (!product) {
          beep("error");
          setUnknownCode(parsed);
          return;
        }
        addProduct(product, parsed.quantity, parsed.code);
      } catch (err) {
        beep("error");
        setMessage({ kind: "error", text: err instanceof ApiError ? err.message : "Falha ao consultar o produto." });
      } finally {
        setBusy(false);
        focusScan();
      }
    },
    [addProduct, focusScan],
  );

  function changeQuantity(id: string, quantity: number) {
    setLines((current) =>
      current.map((line) => {
        if (line.id !== id) return line;
        const next = Math.min(Math.max(1, Math.floor(quantity) || 1), Math.max(1, line.stock));
        return { ...line, quantity: next };
      }),
    );
  }

  function removeLine(id: string) {
    setLines((current) => current.filter((line) => line.id !== id));
    focusScan();
  }

  const clearSale = useCallback(() => {
    setLines([]);
    setLastId(null);
    setDiscount("");
    setReceived("");
    setPaymentNote("");
    setClientId("");
    setPayment("CASH");
    setMessage(null);
    requestId.current = newRequestId();
    focusScan();
  }, [focusScan, setLines]);

  // --- finalizar --------------------------------------------------------------
  // Pix: ao finalizar, o QR abre no meio da tela para o cliente; a venda só
  // é gravada quando a atendente confirma (ou troca para a maquininha).
  const finish = useCallback(async (options?: { method?: PaymentMethod; pixConfirmed?: boolean }) => {
    const method = options?.method ?? payment;
    if (finishing || !lines.length) return;
    if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue > subtotal) {
      beep("error");
      setMessage({ kind: "error", text: "Desconto inválido ou maior que o subtotal." });
      return;
    }
    if (method === "CASH" && received.trim() && receivedValue < total) {
      beep("error");
      setMessage({ kind: "error", text: "Valor recebido menor que o total." });
      return;
    }
    if (method === "OTHER" && paymentNote.trim().length < 2) {
      beep("error");
      setMessage({ kind: "error", text: "Descreva a forma de pagamento em \"Outro\"." });
      return;
    }

    if (method === "PIX" && pixConfig && !options?.pixConfirmed) {
      setPixOpen(true);
      return;
    }

    const saleChange = method === "CASH" ? Math.max(0, change) : 0;
    setFinishing(true);
    try {
      const sale = await api<SaleDto>("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          items: lines.map((line) =>
            line.kind === "SERVICE"
              ? { kind: "SERVICE", serviceId: line.id, quantity: String(line.quantity) }
              : { kind: "PRODUCT", productId: line.id, quantity: String(line.quantity) },
          ),
          discount: discountValue > 0 ? discountValue.toFixed(2) : "0",
          paymentMethod: method,
          paymentNote:
            method === "OTHER"
              ? paymentNote.trim()
              : method === "CASH" && receivedValue > 0
                ? `Recebido ${brl(receivedValue)} · troco ${brl(saleChange)}`
                : null,
          clientId: clientId || null,
          clientRequestId: requestId.current,
        }),
      });
      beep("ok");
      setPixOpen(false);
      setDone({ sale, change: saleChange });
      setLines([]);
      setLastId(null);
      requestId.current = newRequestId();
    } catch (err) {
      beep("error");
      if (err instanceof ApiError && err.message.includes("Caixa fechado")) setCashOpen(false);
      setMessage({ kind: "error", text: err instanceof ApiError ? err.message : "Falha ao finalizar a venda." });
    } finally {
      setFinishing(false);
    }
  }, [finishing, lines, discountValue, subtotal, payment, received, receivedValue, total, paymentNote, clientId, change, setLines, pixConfig]);

  function startNewSale() {
    setDone(null);
    clearSale();
  }

  // --- atalhos de teclado -----------------------------------------------------
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (unknownCode) {
        if (event.key === "Escape") {
          setUnknownCode(null);
          focusScan();
        }
        return;
      }
      if (pixOpen) {
        if (event.key === "Enter") {
          event.preventDefault();
          void finish({ method: "PIX", pixConfirmed: true });
        } else if (event.key === "F6") {
          event.preventDefault();
          setPayment("CARD");
          void finish({ method: "CARD" });
        } else if (event.key === "Escape") {
          setPixOpen(false);
          focusScan();
        }
        return;
      }
      if (done) {
        if (event.key === "Enter" || event.key === "Escape") {
          event.preventDefault();
          startNewSale();
        }
        return;
      }
      const payKey = paymentKeys.find((item) => item.key === event.key);
      if (payKey) {
        event.preventDefault();
        setPayment(payKey.method);
        return;
      }
      if (event.key === "F2") {
        event.preventDefault();
        void finish();
      } else if (event.key === "F4") {
        event.preventDefault();
        document.getElementById("fc-discount")?.focus();
      } else if (event.key === "F3") {
        event.preventDefault();
        document.getElementById("fc-received")?.focus();
      } else if (event.key === "F9") {
        event.preventDefault();
        if (lines.length && window.confirm("Cancelar esta venda e limpar os itens?")) clearSale();
      } else if (event.key === "Escape") {
        focusScan();
      } else if (
        event.key.length === 1 &&
        !event.ctrlKey &&
        !event.altKey &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement)
      ) {
        // Leitura com o foco fora do campo (ex.: depois de clicar num botão):
        // foca já, no keydown, para o caractere cair no campo do leitor.
        scanRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!session) {
    return <p className="py-16 text-center text-sm text-slate-500">Carregando...</p>;
  }

  const isAdmin = session.user.role === "ADMIN";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100 text-slate-900">
      {/* Barra superior */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-teal-800 px-6 py-3 text-white">
        <div className="flex items-center gap-3">
          <span aria-hidden className="text-2xl">🐾</span>
          <div>
            <h2 className="text-lg font-semibold leading-tight">Frente de caixa</h2>
            <p className="text-xs text-teal-100">
              {session.company.name} · operador {session.user.name}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              cashOpen === false ? "bg-amber-300 text-amber-950" : "bg-teal-600 text-white"
            }`}
          >
            {cashOpen === false ? "Caixa fechado" : "Caixa aberto"}
          </span>
          <Link href="/estoque/entrada" className="rounded-md border border-teal-500 px-3 py-1.5 hover:bg-teal-700">
            Entrada de estoque
          </Link>
          <Link href="/etiquetas" className="rounded-md border border-teal-500 px-3 py-1.5 hover:bg-teal-700">
            Etiquetas
          </Link>
          <Link href="/vendas" className="rounded-md border border-teal-500 px-3 py-1.5 hover:bg-teal-700">
            Vendas
          </Link>
          <Link href="/" className="rounded-md bg-white px-3 py-1.5 font-medium text-teal-800 hover:bg-teal-50">
            Sair
          </Link>
        </div>
      </header>

      {cashOpen === false && (
        <div className="flex items-center justify-between gap-3 bg-amber-100 px-6 py-2 text-sm text-amber-900">
          <span>
            <strong>Caixa fechado.</strong> Abra o caixa para registrar vendas.
          </span>
          <Link href="/caixa" className="rounded-md bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-700">
            Abrir caixa
          </Link>
        </div>
      )}

      <main className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Coluna esquerda: leitor + itens */}
        <section className="flex min-h-0 flex-col gap-3">
          <ScanInput
            ref={scanRef}
            onScan={(raw) => void handleScan(raw)}
            onPick={(product, quantity) => {
              addProduct(product, quantity, product.barcode ?? product.sku ?? "");
              focusScan();
            }}
            disabled={busy || finishing}
          />

          {services.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" aria-label="Cobrar serviço">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Serviços</span>
              {services.map((service) => (
                <button
                  key={service.id}
                  type="button"
                  onClick={() => {
                    addService(service);
                    focusScan();
                  }}
                  disabled={finishing}
                  className="rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-sm font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                >
                  {service.name} · {brl(Number(service.price))}
                </button>
              ))}
            </div>
          )}

          <div
            aria-live="polite"
            className={`flex min-h-[64px] items-center justify-between gap-4 rounded-lg px-4 py-3 ${
              message?.kind === "error"
                ? "bg-red-100 text-red-800"
                : lastLine
                  ? "bg-white text-slate-900 shadow-sm"
                  : "bg-white text-slate-400 shadow-sm"
            }`}
          >
            {message?.kind === "error" ? (
              <p className="text-base font-semibold">{message.text}</p>
            ) : lastLine ? (
              <>
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Último item</p>
                  <p className="truncate text-xl font-semibold">{lastLine.name}</p>
                </div>
                <p className="shrink-0 text-right text-xl font-semibold">
                  {lastLine.quantity} × {brl(lastLine.unitPrice)}
                </p>
              </>
            ) : (
              <p className="text-base">Aguardando o primeiro produto...</p>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Produto</th>
                  <th className="px-3 py-2 text-center">Qtd</th>
                  <th className="px-3 py-2 text-right">Unitário</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2" aria-label="Remover" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr
                    key={line.id}
                    className={`border-t border-slate-100 ${line.id === lastId ? "bg-teal-50" : ""}`}
                  >
                    <td className="px-3 py-2 text-slate-400">{lines.length - index}</td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-500">{line.code}</td>
                    <td className="px-3 py-2 font-medium">
                      {line.name}
                      <span className="ml-1 text-xs font-normal text-slate-400">({productUnitLabels[line.unit]})</span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => changeQuantity(line.id, line.quantity - 1)}
                          aria-label={`Diminuir ${line.name}`}
                          className="h-7 w-7 rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                        >
                          −
                        </button>
                        <input
                          value={line.quantity}
                          onChange={(event) => changeQuantity(line.id, Number(event.target.value))}
                          onKeyDown={(event) => event.key === "Enter" && focusScan()}
                          aria-label={`Quantidade de ${line.name}`}
                          inputMode="numeric"
                          className="w-12 rounded border border-slate-300 py-1 text-center"
                        />
                        <button
                          type="button"
                          onClick={() => changeQuantity(line.id, line.quantity + 1)}
                          aria-label={`Aumentar ${line.name}`}
                          className="h-7 w-7 rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">{brl(line.unitPrice)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{brl(line.unitPrice * line.quantity)}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => removeLine(line.id)}
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
                {!lines.length && (
                  <tr>
                    <td colSpan={7} className="px-3 py-16 text-center text-slate-400">
                      Nenhum produto. Passe o código de barras no leitor ou digite o nome.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-slate-500">
            Atalhos: <b>F2</b> finalizar · <b>F3</b> valor recebido · <b>F4</b> desconto ·{" "}
            <b>F5</b> dinheiro · <b>F6</b> cartão · <b>F7</b> Pix · <b>F8</b> outro · <b>F9</b> cancelar venda ·{" "}
            <b>Esc</b> volta ao leitor · <b>3*código</b> ou <b>3*nome</b> lança 3 unidades · <b>↑↓</b> escolhe na lista
          </p>
        </section>

        {/* Coluna direita: totais e pagamento */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-auto">
          <div className="rounded-lg bg-slate-900 p-5 text-white shadow">
            <p className="text-xs uppercase tracking-wide text-slate-400">Total a pagar</p>
            <p className="text-5xl font-bold tabular-nums">{brl(total)}</p>
            <p className="mt-1 text-sm text-slate-400">
              {itemsCount} {itemsCount === 1 ? "item" : "itens"} · subtotal {brl(subtotal)}
              {discountValue > 0 && Number.isFinite(discountValue) ? ` · desconto ${brl(discountValue)}` : ""}
            </p>
          </div>

          <div className="rounded-lg bg-white p-4 shadow-sm">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Forma de pagamento</p>
            <div className="grid grid-cols-2 gap-2">
              {paymentKeys.map(({ method, key }) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => {
                    setPayment(method);
                    if (method === "CASH") document.getElementById("fc-received")?.focus();
                  }}
                  aria-pressed={payment === method}
                  className={`rounded-lg border-2 px-3 py-3 text-left text-sm font-semibold ${
                    payment === method
                      ? "border-teal-700 bg-teal-700 text-white"
                      : "border-slate-200 text-slate-700 hover:border-teal-400"
                  }`}
                >
                  {paymentMethodLabels[method]}
                  <span className={`block text-xs font-normal ${payment === method ? "text-teal-100" : "text-slate-400"}`}>
                    {key}
                  </span>
                </button>
              ))}
            </div>

            {payment === "CASH" && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fc-received" className="mb-1 block text-xs text-slate-600">Valor recebido (F3)</label>
                  <input
                    id="fc-received"
                    inputMode="decimal"
                    value={received}
                    onChange={(event) => setReceived(event.target.value)}
                    onKeyDown={(event) => event.key === "Enter" && void finish()}
                    placeholder="0,00"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-lg focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <p className="mb-1 text-xs text-slate-600">Troco</p>
                  <p className={`rounded-md px-3 py-2 text-lg font-bold ${change < 0 ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}>
                    {received.trim() ? brl(change) : "—"}
                  </p>
                </div>
              </div>
            )}
            {payment === "OTHER" && (
              <input
                value={paymentNote}
                onChange={(event) => setPaymentNote(event.target.value)}
                placeholder="Descreva: vale, transferência..."
                aria-label="Descrição da forma de pagamento"
                className="mt-3 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-lg bg-white p-4 shadow-sm">
            <div>
              <label htmlFor="fc-discount" className="mb-1 block text-xs text-slate-600">Desconto R$ (F4)</label>
              <input
                id="fc-discount"
                inputMode="decimal"
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && focusScan()}
                placeholder="0,00"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="fc-client" className="mb-1 block text-xs text-slate-600">Cliente</label>
              <select
                id="fc-client"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
                className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="">Sem cliente</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>{client.name}</option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void finish()}
            disabled={finishing || !lines.length || cashOpen === false}
            className="rounded-lg bg-emerald-600 px-4 py-4 text-lg font-bold text-white shadow hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {finishing ? "Finalizando..." : `Finalizar venda (F2)`}
          </button>
          <button
            type="button"
            onClick={() => lines.length && window.confirm("Cancelar esta venda e limpar os itens?") && clearSale()}
            disabled={!lines.length}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
          >
            Cancelar venda (F9)
          </button>
          {!isAdmin && (
            <p className="text-xs text-slate-500">
              Produto sem cadastro: só o administrador pode cadastrar.
            </p>
          )}
        </aside>
      </main>

      {unknownCode && (
        <QuickProductModal
          code={unknownCode.code}
          askStock
          minStock={unknownCode.quantity}
          onCancel={() => {
            setUnknownCode(null);
            focusScan();
          }}
          onCreated={(product) => {
            const pending = unknownCode;
            setUnknownCode(null);
            addProduct(product, pending.quantity, pending.code);
            focusScan();
          }}
        />
      )}

      {pixOpen && pixConfig && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4" role="dialog" aria-modal="true" aria-label="Pagamento com Pix">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 text-center shadow-2xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-teal-700">Pague com Pix</p>
            <PixQr config={pixConfig} amount={total} />
            <div className="grid gap-2">
              <button
                type="button"
                autoFocus
                disabled={finishing}
                onClick={() => void finish({ method: "PIX", pixConfirmed: true })}
                className="rounded-lg bg-emerald-600 px-4 py-3 text-base font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {finishing ? "Finalizando..." : "Pix recebido — finalizar (Enter)"}
              </button>
              <button
                type="button"
                disabled={finishing}
                onClick={() => {
                  setPayment("CARD");
                  void finish({ method: "CARD" });
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cliente pagou na maquininha (cartão) — F6
              </button>
              <button
                type="button"
                onClick={() => {
                  setPixOpen(false);
                  focusScan();
                }}
                className="text-sm text-slate-500 hover:underline"
              >
                Voltar para a venda (Esc)
              </button>
            </div>
          </div>
        </div>
      )}

      {done && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6 text-center shadow-xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Venda concluída</p>
            <p className="text-4xl font-bold">{brl(Number(done.sale.total))}</p>
            <p className="text-sm text-slate-500">
              {paymentMethodLabels[done.sale.paymentMethod]} · comprovante {done.sale.receiptCode}
            </p>
            {done.change > 0 && (
              <p className="rounded-lg bg-emerald-50 py-3 text-2xl font-bold text-emerald-800">
                Troco: {brl(done.change)}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => printReceipt(done.sale, session.company.name)}
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Imprimir comprovante
              </button>
              <button
                type="button"
                autoFocus
                onClick={startNewSale}
                className="flex-1 rounded-md bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                Nova venda (Enter)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
