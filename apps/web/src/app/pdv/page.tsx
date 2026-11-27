"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "../../lib/api";
import { printReceipt } from "../../lib/print";
import { fetchSession, type Session } from "../../lib/session";
import {
  paymentMethodLabels,
  productUnitLabels,
  type AppointmentDto,
  type CashSessionDto,
  type ClientDto,
  type Paginated,
  type PaymentMethod,
  type ProductDto,
  type SaleDto,
  type SaleItemKind,
  type ServiceDto,
} from "../../lib/types";
import { Receipt } from "../../components/Receipt";

interface CartItem {
  /** Chave da linha: produto, serviço avulso ou agendamento cobrado. */
  key: string;
  kind: SaleItemKind;
  productId: string | null;
  serviceId: string | null;
  appointmentId: string | null;
  name: string;
  detail: string | null;
  unit: ProductDto["unit"];
  unitPrice: string;
  /** Saldo do produto; null para serviço (sem limite). */
  stock: string | null;
  quantity: number;
}

function newRequest(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function PdvPage() {
  const router = useRouter();

  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [cashOpen, setCashOpen] = useState<boolean | null>(null);

  const [tab, setTab] = useState<SaleItemKind>("PRODUCT");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ProductDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [services, setServices] = useState<ServiceDto[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [paymentNote, setPaymentNote] = useState("");
  const [clients, setClients] = useState<ClientDto[]>([]);
  const [clientId, setClientId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [completedSale, setCompletedSale] = useState<SaleDto | null>(null);
  const [printNotice, setPrintNotice] = useState<string | null>(null);

  const clientRequestId = useRef<string>(newRequest());
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appointmentLoaded = useRef(false);

  useEffect(() => {
    fetchSession().then((value) => {
      if (!value) {
        router.replace("/login");
        return;
      }
      setSession(value);
      setLoading(false);
    });
  }, [router]);

  useEffect(() => {
    if (!session) return;
    api<CashSessionDto>("/api/cash/sessions/current", { redirectOnUnauthorized: false })
      .then(() => setCashOpen(true))
      .catch((err) => setCashOpen(err instanceof ApiError && err.status === 404 ? false : true));
    api<Paginated<ClientDto>>("/api/clients?status=ACTIVE&pageSize=100", {
      redirectOnUnauthorized: false,
    })
      .then((data) => setClients(data.items))
      .catch(() => setClients([]));
    api<Paginated<ServiceDto>>("/api/services?status=ACTIVE&pageSize=100", {
      redirectOnUnauthorized: false,
    })
      .then((data) => setServices(data.items))
      .catch(() => setServices([]));
  }, [session]);

  // /pdv?agendamento=<id> — chega do quadro/agenda já com o serviço no carrinho.
  useEffect(() => {
    if (!session || appointmentLoaded.current) return;
    const appointmentId = new URLSearchParams(window.location.search).get("agendamento");
    if (!appointmentId) return;
    appointmentLoaded.current = true;
    api<AppointmentDto>(`/api/appointments/${encodeURIComponent(appointmentId)}`, {
      redirectOnUnauthorized: false,
    })
      .then((appointment) => {
        if (appointment.charge) {
          setError(`Este atendimento já foi cobrado na venda ${appointment.charge.receiptCode}.`);
          return;
        }
        if (appointment.status === "CANCELLED" || appointment.status === "NO_SHOW") {
          setError("Atendimento cancelado ou sem comparecimento não pode ser cobrado.");
          return;
        }
        setClientId(appointment.client.id);
        setTab("SERVICE");
        setCart([
          {
            key: `appointment:${appointment.id}`,
            kind: "SERVICE",
            productId: null,
            serviceId: appointment.service.id,
            appointmentId: appointment.id,
            name: appointment.service.name,
            detail: `Atendimento de ${appointment.pet?.name ?? appointment.client.name}`,
            unit: "UNIDADE",
            unitPrice: appointment.service.price,
            stock: null,
            quantity: 1,
          },
        ]);
        setNotice(
          `Cobrando o atendimento de ${appointment.pet?.name ?? appointment.client.name}. ` +
            "Adicione produtos ou outros serviços se precisar.",
        );
      })
      .catch(() => setError("Agendamento não encontrado para cobrança."));
  }, [session]);

  const searchProducts = useCallback(async (term: string) => {
    if (!term.trim()) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    try {
      const data = await api<Paginated<ProductDto>>(
        `/api/products?status=ACTIVE&pageSize=8&search=${encodeURIComponent(term.trim())}`,
        { redirectOnUnauthorized: false },
      );
      setResults(data.items);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  function handleSearchChange(value: string) {
    setSearch(value);
    if (tab === "SERVICE") return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      void searchProducts(value);
    }, 300);
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, []);

  function addProduct(product: ProductDto) {
    setError(null);
    const stock = Number(product.stockQuantity);
    if (stock <= 0) {
      setError(`"${product.name}" sem estoque disponível.`);
      return;
    }
    const key = `product:${product.id}`;
    setCart((current) => {
      const existing = current.find((item) => item.key === key);
      if (existing) {
        if (existing.quantity >= stock) {
          setError(`Estoque insuficiente para adicionar mais de "${product.name}".`);
          return current;
        }
        return current.map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...current,
        {
          key,
          kind: "PRODUCT",
          productId: product.id,
          serviceId: null,
          appointmentId: null,
          name: product.name,
          detail: product.sku ? `SKU ${product.sku}` : null,
          unit: product.unit,
          unitPrice: product.salePrice,
          stock: product.stockQuantity,
          quantity: 1,
        },
      ];
    });
  }

  function addService(service: ServiceDto) {
    setError(null);
    const key = `service:${service.id}`;
    setCart((current) => {
      const existing = current.find((item) => item.key === key);
      if (existing) {
        return current.map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...current,
        {
          key,
          kind: "SERVICE",
          productId: null,
          serviceId: service.id,
          appointmentId: null,
          name: service.name,
          detail: "Serviço avulso",
          unit: "UNIDADE",
          unitPrice: service.price,
          stock: null,
          quantity: 1,
        },
      ];
    });
  }

  function changeQuantity(key: string, value: string) {
    const parsed = Number(value);
    setCart((current) =>
      current.map((item) => {
        if (item.key !== key || item.appointmentId) return item;
        if (!Number.isFinite(parsed)) return { ...item, quantity: 1 };
        const max = item.stock === null ? 99 : Number(item.stock);
        const quantity = Math.min(Math.max(1, Math.floor(parsed)), Math.max(1, max));
        return { ...item, quantity };
      }),
    );
  }

  function removeFromCart(key: string) {
    setCart((current) => current.filter((item) => item.key !== key));
  }

  const subtotal = cart.reduce(
    (sum, item) => sum + Number(item.unitPrice) * item.quantity,
    0,
  );
  const discountValue = Number(discount || 0);
  const total = Math.max(0, subtotal - (Number.isFinite(discountValue) ? discountValue : 0));

  const serviceTerm = search.trim().toLowerCase();
  const visibleServices = serviceTerm
    ? services.filter((service) => service.name.toLowerCase().includes(serviceTerm))
    : services;

  async function handleFinish(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPrintNotice(null);

    if (cart.length === 0) {
      setError("Adicione ao menos um produto ou serviço.");
      return;
    }
    if (!Number.isFinite(discountValue) || discountValue < 0) {
      setError("Informe um desconto válido.");
      return;
    }
    if (discountValue > subtotal) {
      setError("O desconto não pode ser maior que o subtotal.");
      return;
    }
    if (paymentMethod === "OTHER" && paymentNote.trim().length < 2) {
      setError("Descreva a forma de pagamento usada em \"Outro\".");
      return;
    }

    setSaving(true);
    try {
      const sale = await api<SaleDto>("/api/sales", {
        method: "POST",
        body: JSON.stringify({
          items: cart.map((item) => ({
            kind: item.kind,
            productId: item.productId,
            serviceId: item.serviceId,
            appointmentId: item.appointmentId,
            quantity: String(item.quantity),
          })),
          discount: discountValue > 0 ? discountValue.toFixed(2) : "0",
          paymentMethod,
          paymentNote: paymentMethod === "OTHER" ? paymentNote.trim() : null,
          clientId: clientId || null,
          clientRequestId: clientRequestId.current,
        }),
      });
      setCompletedSale(sale);
      setCart([]);
      setDiscount("");
      setPaymentNote("");
      setClientId("");
      setNotice(null);
      clientRequestId.current = newRequest();
    } catch (err) {
      if (err instanceof ApiError && err.message.includes("Caixa fechado")) {
        setCashOpen(false);
        setError("O caixa está fechado. Abra o caixa para registrar vendas.");
      } else if (err instanceof ApiError && err.status === 409) {
        setError(
          err.message.includes("Agendamento")
            ? err.message
            : "Esta venda já foi registrada (reenvio detectado). Consulte o histórico de vendas.",
        );
      } else {
        setError(err instanceof ApiError ? err.message : "Falha ao finalizar a venda.");
      }
    } finally {
      setSaving(false);
    }
  }

  function handlePrint(sale: SaleDto) {
    const ok = printReceipt(sale, session?.company.name ?? "PetFlow");
    if (!ok) {
      setPrintNotice("Não foi possível abrir a janela de impressão. Permita pop-ups para este site.");
    } else {
      setPrintNotice(null);
    }
  }

  if (loading || !session) {
    return <p className="py-16 text-center text-sm text-slate-500">Carregando...</p>;
  }

  const inputClass =
    "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none";
  const tabClass = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${
      active ? "bg-teal-700 text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-50"
    }`;

  if (completedSale) {
    return (
      <div className="space-y-6">
        <div className="rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-800">
          Venda registrada com sucesso! Total R$ {Number(completedSale.total).toFixed(2)}.
        </div>
        {printNotice && (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {printNotice}
          </div>
        )}
        <Receipt sale={completedSale} companyName={session.company.name} />
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => handlePrint(completedSale)}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            Imprimir comprovante
          </button>
          <button
            type="button"
            onClick={() => setCompletedSale(null)}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Nova venda
          </button>
          <Link
            href="/agenda/quadro"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Quadro do dia
          </Link>
          <Link
            href="/vendas"
            className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Ver histórico
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Ponto de venda (PDV)</h2>
          <p className="text-sm text-slate-500">
            Venda produtos e cobre serviços (banho, tosa...) na mesma conta.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/vendas"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Histórico de vendas
          </Link>
          <Link
            href="/"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Início
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
          {notice}
        </div>
      )}

      {cashOpen === false && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            <strong>Caixa fechado.</strong> Vendas e cancelamentos só podem ser registrados com o
            caixa aberto.
          </span>
          <Link
            href="/caixa"
            className="rounded-md bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800"
          >
            Abrir caixa
          </Link>
        </div>
      )}

      <form onSubmit={handleFinish} className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="flex gap-2" role="tablist" aria-label="Tipo de item">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "PRODUCT"}
              onClick={() => {
                setTab("PRODUCT");
                setSearch("");
                setResults([]);
              }}
              className={tabClass(tab === "PRODUCT")}
            >
              Produtos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "SERVICE"}
              onClick={() => {
                setTab("SERVICE");
                setSearch("");
              }}
              className={tabClass(tab === "SERVICE")}
            >
              Serviços
            </button>
          </div>

          <div>
            <label htmlFor="pdv-search" className="mb-1 block text-sm font-medium text-slate-700">
              {tab === "PRODUCT" ? "Buscar produto" : "Buscar serviço"}
            </label>
            <input
              id="pdv-search"
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder={tab === "PRODUCT" ? "Nome, SKU ou código de barras" : "Banho, tosa, hidratação..."}
              autoFocus
              className={inputClass}
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-2 text-xs uppercase text-slate-500">
              {searching ? "Buscando..." : tab === "PRODUCT" ? "Produtos" : "Serviços ativos"}
            </div>
            {tab === "PRODUCT" ? (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {results.map((product) => (
                  <li key={product.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">{product.name}</p>
                      <p className="text-xs text-slate-500">
                        {product.sku ? `SKU ${product.sku}` : "Sem SKU"} · saldo{" "}
                        {Number(product.stockQuantity)} {productUnitLabels[product.unit]} · R${" "}
                        {Number(product.salePrice).toFixed(2)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addProduct(product)}
                      disabled={Number(product.stockQuantity) <= 0}
                      className="shrink-0 rounded-md border border-teal-700 px-3 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-40"
                    >
                      {Number(product.stockQuantity) <= 0 ? "Sem saldo" : "Adicionar"}
                    </button>
                  </li>
                ))}
                {!results.length && (
                  <li className="px-4 py-4 text-center text-sm text-slate-400">
                    {search.trim() ? "Nenhum produto encontrado." : "Digite para buscar produtos."}
                  </li>
                )}
              </ul>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {visibleServices.map((service) => (
                  <li key={service.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">{service.name}</p>
                      <p className="text-xs text-slate-500">
                        {service.durationMinutes ? `${service.durationMinutes} min · ` : ""}R${" "}
                        {Number(service.price).toFixed(2)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addService(service)}
                      className="shrink-0 rounded-md border border-teal-700 px-3 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                    >
                      Adicionar
                    </button>
                  </li>
                ))}
                {!visibleServices.length && (
                  <li className="px-4 py-4 text-center text-sm text-slate-400">
                    {services.length ? "Nenhum serviço encontrado." : "Nenhum serviço ativo cadastrado."}
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-2 text-xs uppercase text-slate-500">
              Carrinho ({cart.length})
            </div>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-sm">
                <tbody>
                  {cart.map((item) => (
                    <tr key={item.key} className="border-b border-slate-100">
                      <td className="px-4 py-2">
                        <p className="font-medium text-slate-800">
                          {item.name}
                          {item.kind === "SERVICE" && (
                            <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-800">
                              Serviço
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          R$ {Number(item.unitPrice).toFixed(2)}
                          {item.kind === "PRODUCT" ? ` × ${productUnitLabels[item.unit]}` : ""}
                          {item.detail ? ` · ${item.detail}` : ""}
                        </p>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={1}
                          max={item.stock === null ? 99 : Number(item.stock)}
                          value={item.quantity}
                          disabled={Boolean(item.appointmentId)}
                          onChange={(event) => changeQuantity(item.key, event.target.value)}
                          aria-label={`Quantidade de ${item.name}`}
                          className="w-20 rounded-md border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-2 py-2 text-right font-medium text-slate-800">
                        R$ {(Number(item.unitPrice) * item.quantity).toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.key)}
                          aria-label={`Remover ${item.name}`}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Remover
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!cart.length && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-400">
                        Carrinho vazio.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="pdv-client" className="mb-1 block text-sm text-slate-700">
                Cliente (opcional)
              </label>
              <select
                id="pdv-client"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
                disabled={cart.some((item) => item.appointmentId)}
                className={`${inputClass} disabled:bg-slate-100`}
              >
                <option value="">Venda rápida sem cliente</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pdv-discount" className="mb-1 block text-sm text-slate-700">
                Desconto (R$)
              </label>
              <input
                id="pdv-discount"
                inputMode="decimal"
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
                placeholder="0,00"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="pdv-payment" className="mb-1 block text-sm text-slate-700">
                Forma de pagamento
              </label>
              <select
                id="pdv-payment"
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}
                className={inputClass}
              >
                {(Object.keys(paymentMethodLabels) as PaymentMethod[]).map((method) => (
                  <option key={method} value={method}>
                    {paymentMethodLabels[method]}
                  </option>
                ))}
              </select>
            </div>
            {paymentMethod === "OTHER" && (
              <div className="sm:col-span-2">
                <label htmlFor="pdv-note" className="mb-1 block text-sm text-slate-700">
                  Descreva a forma de pagamento *
                </label>
                <input
                  id="pdv-note"
                  value={paymentNote}
                  onChange={(event) => setPaymentNote(event.target.value)}
                  placeholder="Ex.: vale, transferência, cheque..."
                  className={inputClass}
                />
              </div>
            )}
          </div>

          <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>R$ {subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Desconto</span>
              <span>- R$ {(Number.isFinite(discountValue) ? discountValue : 0).toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-lg font-semibold text-slate-900">
              <span>Total</span>
              <span>R$ {total.toFixed(2)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || cart.length === 0 || cashOpen === false}
            className="w-full rounded-md bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {saving ? "Finalizando..." : cashOpen === false ? "Caixa fechado" : "Finalizar venda"}
          </button>
        </div>
      </form>
    </div>
  );
}
