"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { internalEan13, isValidEan13 } from "@petflow/shared";
import { api, ApiError } from "../../lib/api";
import { fetchSession, type Session } from "../../lib/session";
import { type Paginated, type ProductDto } from "../../lib/types";
import { Ean13 } from "../../components/Ean13";

function brl(value: string | number): string {
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function EtiquetasPage() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [products, setProducts] = useState<ProductDto[]>([]);
  const [search, setSearch] = useState("");
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [showPrice, setShowPrice] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [generating, setGenerating] = useState<string | null>(null);

  useEffect(() => {
    fetchSession().then((value) => {
      if (!value) {
        router.replace("/login");
        return;
      }
      setSession(value);
    });
  }, [router]);

  const load = useCallback(async () => {
    try {
      const all: ProductDto[] = [];
      for (let page = 1; page <= 10; page += 1) {
        const data = await api<Paginated<ProductDto>>(
          `/api/products?status=ACTIVE&pageSize=100&page=${page}&orderBy=name&direction=asc`,
        );
        all.push(...data.items);
        if (all.length >= data.total || !data.items.length) break;
      }
      setProducts(all);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível carregar os produtos.");
    }
  }, []);

  useEffect(() => {
    if (session) void load();
  }, [session, load]);

  const term = search.trim().toLowerCase();
  const visible = useMemo(
    () =>
      term
        ? products.filter(
            (product) =>
              product.name.toLowerCase().includes(term) ||
              (product.barcode ?? "").includes(term) ||
              (product.sku ?? "").toLowerCase().includes(term),
          )
        : products,
    [products, term],
  );

  const labels = products.flatMap((product) =>
    product.barcode && isValidEan13(product.barcode)
      ? Array.from({ length: copies[product.id] ?? 0 }, (_, index) => ({ product, key: `${product.id}-${index}` }))
      : [],
  );

  function setCopy(productId: string, value: number) {
    setCopies((current) => ({ ...current, [productId]: Math.max(0, Math.min(99, Math.floor(value) || 0)) }));
  }

  function selectAllVisible(count: number) {
    setCopies((current) => {
      const next = { ...current };
      for (const product of visible) {
        if (product.barcode && isValidEan13(product.barcode)) next[product.id] = count;
      }
      return next;
    });
  }

  async function generateCode(product: ProductDto) {
    setGenerating(product.id);
    setError(null);
    try {
      // Faixa "2" (uso interno da loja): não colide com códigos de fábrica.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = internalEan13(Date.now() % 100_000_000_000 + attempt);
        try {
          await api(`/api/products/${product.id}`, {
            method: "PATCH",
            body: JSON.stringify({ barcode: code }),
          });
          setNotice(`Código ${code} gerado para "${product.name}".`);
          setCopy(product.id, 1);
          await load();
          return;
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 409)) throw err;
        }
      }
      setError("Não foi possível gerar um código livre. Tente de novo.");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 403
          ? "Só o administrador pode alterar o código do produto."
          : err instanceof ApiError
            ? err.message
            : "Falha ao gerar o código.",
      );
    } finally {
      setGenerating(null);
    }
  }

  if (!session) {
    return <p className="py-16 text-center text-sm text-slate-500">Carregando...</p>;
  }

  const isAdmin = session.user.role === "ADMIN";

  return (
    <div className="space-y-5">
      {/* Na impressão aparece só a folha de etiquetas. */}
      <style>{`
        @media print {
          @page { size: A4; margin: 8mm; }
          body * { visibility: hidden !important; }
          #folha-etiquetas, #folha-etiquetas * { visibility: visible !important; }
          #folha-etiquetas { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Etiquetas com código de barras</h2>
          <p className="text-sm text-slate-500">
            Imprima etiquetas para produtos sem código (granel, avulsos) ou para a prateleira.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!labels.length}
            onClick={() => window.print()}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            Imprimir {labels.length ? `${labels.length} etiqueta(s)` : ""}
          </button>
          <Link href="/frente-de-caixa" className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Frente de caixa
          </Link>
        </div>
      </div>

      {error && <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {notice && <div className="rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-800">{notice}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por nome ou código"
          aria-label="Buscar produto"
          className="w-full max-w-xs rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <button type="button" onClick={() => selectAllVisible(1)} className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
          1 de cada (lista atual)
        </button>
        <button type="button" onClick={() => setCopies({})} className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
          Limpar seleção
        </button>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={showPrice} onChange={(event) => setShowPrice(event.target.checked)} />
          Mostrar preço
        </label>
      </div>

      <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <th className="px-4 py-3">Produto</th>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3 text-right">Preço</th>
              <th className="px-4 py-3 text-center">Etiquetas</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((product) => {
              const valid = Boolean(product.barcode && isValidEan13(product.barcode));
              return (
                <tr key={product.id} className="border-b border-slate-100">
                  <td className="px-4 py-2 font-medium text-slate-800">{product.name}</td>
                  <td className="px-4 py-2 font-mono text-xs text-slate-600">
                    {valid ? (
                      product.barcode
                    ) : (
                      <span className="font-sans text-amber-700">
                        {product.barcode ? `${product.barcode} (fora do padrão EAN-13)` : "Sem código"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right text-slate-700">{brl(product.salePrice)}</td>
                  <td className="px-4 py-2 text-center">
                    {valid ? (
                      <input
                        value={copies[product.id] ?? 0}
                        onChange={(event) => setCopy(product.id, Number(event.target.value))}
                        inputMode="numeric"
                        aria-label={`Etiquetas de ${product.name}`}
                        className="w-16 rounded border border-slate-300 py-1 text-center"
                      />
                    ) : isAdmin ? (
                      <button
                        type="button"
                        disabled={generating === product.id}
                        onClick={() => void generateCode(product)}
                        className="rounded-md border border-teal-700 px-2 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                      >
                        {generating === product.id ? "Gerando..." : "Gerar código"}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Peça ao admin</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!visible.length && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                  Nenhum produto ativo encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <section aria-label="Prévia da impressão">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Prévia ({labels.length})
        </h3>
        <div id="folha-etiquetas" className="grid grid-cols-3 gap-2 bg-white">
          {labels.map(({ product, key }) => (
            <div
              key={key}
              className="flex flex-col items-center justify-between rounded border border-dashed border-slate-300 p-2 text-center"
              style={{ breakInside: "avoid" }}
            >
              <p className="line-clamp-2 text-[11px] font-semibold leading-tight text-black">{product.name}</p>
              {showPrice && <p className="text-base font-bold text-black">{brl(product.salePrice)}</p>}
              <Ean13 code={product.barcode as string} height={40} moduleWidth={1.6} />
            </div>
          ))}
          {!labels.length && (
            <p className="col-span-3 rounded border border-dashed border-slate-300 py-8 text-center text-sm text-slate-400">
              Escolha a quantidade de etiquetas na lista acima.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
