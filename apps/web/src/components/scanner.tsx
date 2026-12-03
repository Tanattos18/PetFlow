"use client";

import { FormEvent, forwardRef, KeyboardEvent, useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { productUnitLabels, type Paginated, type ProductDto, type ProductUnit } from "../lib/types";

/**
 * Leitor de código de barras USB/Bluetooth funciona como teclado: digita o
 * código e aperta Enter. Aceita "3*7891234567890" (ou "3x...") para lançar
 * 3 unidades de uma vez.
 */
export function parseScan(raw: string): { code: string; quantity: number } | null {
  const value = raw.trim();
  if (!value) return null;
  const match = value.match(/^(\d{1,4}(?:[.,]\d{1,3})?)\s*[*xX]\s*(.+)$/);
  if (match) {
    const quantity = Number(match[1].replace(",", "."));
    const code = match[2].trim();
    if (quantity > 0 && code) return { code, quantity };
  }
  return { code: value, quantity: 1 };
}

let audioContext: AudioContext | null = null;

/** Bipe curto: agudo para sucesso, grave e duplo para erro. */
export function beep(kind: "ok" | "error") {
  try {
    const Context =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    audioContext ??= new Context();
    const ctx = audioContext;
    const play = (frequency: number, start: number, duration: number) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = "square";
      oscillator.frequency.value = frequency;
      gain.gain.value = 0.05;
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(ctx.currentTime + start);
      oscillator.stop(ctx.currentTime + start + duration);
    };
    if (kind === "ok") {
      play(1800, 0, 0.08);
    } else {
      play(300, 0, 0.15);
      play(300, 0.2, 0.15);
    }
  } catch {
    // Sem áudio disponível: segue sem som.
  }
}

/** Busca exata pelo código lido (barcode ou SKU). null = não cadastrado. */
export async function lookupProduct(code: string): Promise<ProductDto | null> {
  try {
    return await api<ProductDto>(`/api/products/lookup?code=${encodeURIComponent(code)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/** Texto com letra (ex.: "racao" ou "2*racao") busca pelo nome; só dígitos é código. */
export function nameQuery(raw: string): { query: string; quantity: number } | null {
  const parsed = parseScan(raw);
  if (!parsed || !/\p{L}/u.test(parsed.code) || parsed.code.length < 2) return null;
  return { query: parsed.code, quantity: parsed.quantity };
}

export const ScanInput = forwardRef<
  HTMLInputElement,
  {
    onScan: (raw: string) => void;
    /** Com onPick, digitar o nome mostra sugestões de produtos ativos. */
    onPick?: (product: ProductDto, quantity: number) => void;
    disabled?: boolean;
    placeholder?: string;
    label?: string;
  }
>(function ScanInput({ onScan, onPick, disabled, placeholder, label }, ref) {
  const [value, setValue] = useState("");
  const [suggestions, setSuggestions] = useState<ProductDto[]>([]);
  const [active, setActive] = useState(0);
  const search = onPick ? nameQuery(value) : null;
  const searchText = search?.query ?? "";

  // Busca com pequena espera para não consultar a cada tecla.
  useEffect(() => {
    if (!searchText) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<Paginated<ProductDto>>(
        `/api/products?status=ACTIVE&pageSize=8&search=${encodeURIComponent(searchText)}`,
      )
        .then((data) => {
          if (cancelled) return;
          setSuggestions(data.items);
          setActive(0);
        })
        .catch(() => !cancelled && setSuggestions([]));
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText]);

  function reset() {
    setValue("");
    setSuggestions([]);
  }

  function pick(product: ProductDto) {
    const quantity = search?.quantity ?? 1;
    reset();
    onPick?.(product, quantity);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (search && suggestions[active]) {
      pick(suggestions[active]);
      return;
    }
    const raw = value;
    if (search) {
      // Enter antes das sugestões chegarem: busca agora e usa a primeira.
      const found = await api<Paginated<ProductDto>>(
        `/api/products?status=ACTIVE&pageSize=1&search=${encodeURIComponent(search.query)}`,
      ).catch(() => null);
      if (found?.items[0]) {
        pick(found.items[0]);
        return;
      }
    }
    reset();
    if (raw.trim()) onScan(raw);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!suggestions.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (index + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (index - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === "Escape") {
      reset();
    }
  }

  const showList = Boolean(search) && suggestions.length > 0;

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="relative">
      <label htmlFor="scan-input" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label ?? (onPick ? "Código de barras ou nome do produto" : "Código de barras")}
      </label>
      <div className="flex items-center gap-2 rounded-lg border-2 border-teal-600 bg-white px-3 py-2 shadow-sm focus-within:ring-4 focus-within:ring-teal-100">
        <span aria-hidden className="text-2xl">▮▯▮</span>
        <input
          id="scan-input"
          ref={ref}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          autoComplete="off"
          role={onPick ? "combobox" : undefined}
          aria-expanded={onPick ? showList : undefined}
          aria-controls={onPick ? "scan-suggestions" : undefined}
          aria-activedescendant={showList ? `scan-option-${active}` : undefined}
          placeholder={
            placeholder ??
            (onPick
              ? "Passe o leitor ou digite o código ou o nome do produto e Enter"
              : "Passe o leitor ou digite o código e Enter (3*código = 3 unidades)")
          }
          className="w-full bg-transparent text-xl font-medium tracking-wide text-slate-900 outline-none placeholder:text-base placeholder:font-normal placeholder:text-slate-400 disabled:opacity-50"
        />
      </div>
      {showList && (
        <ul
          id="scan-suggestions"
          role="listbox"
          className="absolute left-0 right-0 z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          {suggestions.map((product, index) => (
            <li
              key={product.id}
              id={`scan-option-${index}`}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(product);
              }}
              onMouseEnter={() => setActive(index)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-2 ${index === active ? "bg-teal-50" : ""}`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-slate-900">{product.name}</span>
                <span className="text-xs text-slate-500">
                  {product.barcode ?? product.sku ?? "sem código"} · estoque {Number(product.stockQuantity)}
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900">
                {Number(product.salePrice).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
});

interface QuickProductProps {
  code: string;
  /** Pede o saldo atual (caixa): o produto é criado já com esse estoque. */
  askStock: boolean;
  minStock?: number;
  onCreated: (product: ProductDto) => void;
  onCancel: () => void;
}

/**
 * Cadastro rápido de produto a partir de um código não encontrado. Só
 * administradores criam produtos (regra da Etapa 2) — a API responde 403
 * para os demais e a mensagem é mostrada aqui.
 */
export function QuickProductModal({ code, askStock, minStock = 1, onCreated, onCancel }: QuickProductProps) {
  const [name, setName] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [unit, setUnit] = useState<ProductUnit>("UNIDADE");
  const [stock, setStock] = useState(askStock ? String(minStock) : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const money = (value: string) => value.trim().replace(",", ".");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError("Informe o nome do produto.");
    if (!/^\d+(\.\d{1,2})?$/.test(money(salePrice)) || Number(money(salePrice)) <= 0) {
      return setError("Informe o preço de venda (ex.: 39,90).");
    }
    if (costPrice && !/^\d+(\.\d{1,2})?$/.test(money(costPrice))) {
      return setError("Preço de custo inválido.");
    }
    const stockValue = Number(money(stock || "0"));
    if (askStock && (!Number.isFinite(stockValue) || stockValue < minStock)) {
      return setError(`Informe quantas unidades há na loja (mínimo ${minStock}).`);
    }

    setSaving(true);
    try {
      const product = await api<ProductDto>("/api/products", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          barcode: code,
          unit,
          salePrice: money(salePrice),
          costPrice: costPrice ? money(costPrice) : "0",
        }),
      });
      let created = product;
      if (stockValue > 0) {
        const result = await api<{ stockQuantity: string }>("/api/stock/entries", {
          method: "POST",
          body: JSON.stringify({
            productId: product.id,
            quantity: String(stockValue),
            reference: "Cadastro rápido",
            notes: "Saldo informado no cadastro pelo leitor",
          }),
        });
        created = { ...product, stockQuantity: result.stockQuantity };
      }
      onCreated(created);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 403
          ? "Só o administrador pode cadastrar produtos. Chame o responsável."
          : err instanceof ApiError
            ? err.message
            : "Não foi possível cadastrar o produto.",
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="quick-title">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-3 rounded-xl bg-white p-6 shadow-xl">
        <div>
          <h3 id="quick-title" className="text-lg font-semibold text-slate-900">Produto não cadastrado</h3>
          <p className="text-sm text-slate-500">
            Código <span className="font-mono font-semibold text-slate-800">{code}</span>. Cadastre agora para continuar.
          </p>
        </div>
        <div>
          <label htmlFor="quick-name" className="mb-1 block text-sm text-slate-700">Nome *</label>
          <input id="quick-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Ração Golden Adulto 15kg" className={inputClass} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="quick-price" className="mb-1 block text-sm text-slate-700">Preço de venda (R$) *</label>
            <input id="quick-price" inputMode="decimal" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} placeholder="0,00" className={inputClass} />
          </div>
          <div>
            <label htmlFor="quick-cost" className="mb-1 block text-sm text-slate-700">Custo (R$)</label>
            <input id="quick-cost" inputMode="decimal" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="0,00" className={inputClass} />
          </div>
          <div>
            <label htmlFor="quick-unit" className="mb-1 block text-sm text-slate-700">Unidade</label>
            <select id="quick-unit" value={unit} onChange={(e) => setUnit(e.target.value as ProductUnit)} className={inputClass}>
              {(Object.keys(productUnitLabels) as ProductUnit[]).map((key) => (
                <option key={key} value={key}>{productUnitLabels[key]}</option>
              ))}
            </select>
          </div>
          {askStock && (
            <div>
              <label htmlFor="quick-stock" className="mb-1 block text-sm text-slate-700">Unidades na loja *</label>
              <input id="quick-stock" inputMode="decimal" value={stock} onChange={(e) => setStock(e.target.value)} className={inputClass} />
            </div>
          )}
        </div>
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Cancelar (Esc)
          </button>
          <button type="submit" disabled={saving} className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
            {saving ? "Salvando..." : "Cadastrar e continuar"}
          </button>
        </div>
      </form>
    </div>
  );
}
