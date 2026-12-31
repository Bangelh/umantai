'use client';

import { useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Package, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/components/i18n/I18nProvider';
import { EmptyState } from '@/components/ui/EmptyState';
import { centsToInput, formatMoney, parseMoneyInputToCents, unitsToCents } from '@/lib/format';
import {
  cartesianVariants,
  parseVariantAxesInput,
  type CatalogVariant,
  type ProductOptionSchema,
} from '@/lib/catalog';

interface MerchantProduct {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  category: string | null;
  description: string | null;
  imageUrl: string | null;
  priceCents: number;
  currency: string;
  unit: string;
  visible: boolean;
  available: number;
  optionSchema: ProductOptionSchema[];
  variants: CatalogVariant[];
}

interface VariantDraft {
  optionValues: Record<string, string>;
  price: string;
  stock: string;
}

interface MasterHit {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  description: string | null;
  imageUrl: string | null;
  priceCents: number;
  currency: string;
}

/** Lo que el comerciante está editando de un producto en este momento. */
interface ProductDraft {
  name: string;
  price: string;
  stock: string;
  variants: Record<string, { price: string; stock: string }>;
}

function buildVariants(axes: string): VariantDraft[] {
  try {
    const schema = parseVariantAxesInput(axes);
    return cartesianVariants(schema).map((optionValues) => ({
      optionValues,
      price: '',
      stock: '0',
    }));
  } catch {
    return [];
  }
}

/** Copia lo guardado en el servidor para comparar y saber si hay cambios. */
function draftFromProduct(product: MerchantProduct): ProductDraft {
  return {
    name: product.name,
    price: centsToInput(product.priceCents),
    stock: String(product.available),
    variants: Object.fromEntries(
      product.variants.map((variant) => [
        variant.id,
        { price: centsToInput(variant.priceCents), stock: String(variant.available) },
      ]),
    ),
  };
}

function hasChanges(product: MerchantProduct, draft: ProductDraft): boolean {
  const base = draftFromProduct(product);
  if (draft.name !== base.name || draft.price !== base.price) return true;
  if (product.variants.length === 0 && draft.stock !== base.stock) return true;
  return product.variants.some((variant) => {
    const current = draft.variants[variant.id];
    const saved = base.variants[variant.id];
    return !current || current.price !== saved.price || current.stock !== saved.stock;
  });
}

/** Texto a entero 0 o más; null si no es válido. */
function readStock(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Math.floor(Number(trimmed));
  return Number.isInteger(number) && number >= 0 ? number : null;
}

export function MerchantCatalog({
  storeId,
  products,
}: {
  storeId: string;
  products: MerchantProduct[];
}) {
  const router = useRouter();
  const { locale, t } = useI18n();
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [mode, setMode] = useState<'own' | 'master' | null>(null);
  const [busy, setBusy] = useState(false);

  const [masterQuery, setMasterQuery] = useState('');
  const [masterHits, setMasterHits] = useState<MasterHit[]>([]);
  const [master, setMaster] = useState<MasterHit | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState('unidad');
  const [stock, setStock] = useState('0');
  const [axes, setAxes] = useState('');
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ProductDraft>>({});
  const [variantProductId, setVariantProductId] = useState<string | null>(null);
  const [variantValues, setVariantValues] = useState<Record<string, string>>({});
  const [variantPrice, setVariantPrice] = useState('');
  const [variantStock, setVariantStock] = useState('0');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const createGalleryInput = useRef<HTMLInputElement | null>(null);
  const createCameraInput = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(
    () =>
      [...new Set(products.map((product) => product.category).filter(Boolean))].sort((a, b) =>
        String(a).localeCompare(String(b), 'es'),
      ) as string[],
    [products],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryFilter && product.category !== categoryFilter) return false;
      if (!q) return true;
      return [product.name, product.brand, product.category, product.slug]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [products, query, categoryFilter]);

  const clearFilters = () => {
    setQuery('');
    setCategoryFilter('');
  };

  const resetForm = () => {
    setName('');
    setCategory('');
    setBrand('');
    setDescription('');
    setPrice('');
    setUnit('unidad');
    setStock('0');
    setAxes('');
    setVariantDrafts([]);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview(null);
    setMaster(null);
    setMasterQuery('');
    setMasterHits([]);
  };

  const chooseImage = (file: File | undefined) => {
    if (!file) return;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const openOwn = () => {
    resetForm();
    setMode('own');
    window.setTimeout(() => nameInputRef.current?.focus(), 50);
  };

  const openMaster = () => {
    resetForm();
    setMode('master');
  };

  const searchMaster = async () => {
    setBusy(true);
    try {
      const response = await fetch(
        `/api/merchant/master-products?q=${encodeURIComponent(masterQuery)}&limit=20`,
      );
      const payload = (await response.json().catch(() => null)) as { products?: MasterHit[]; error?: string } | null;
      if (!response.ok) throw new Error(payload?.error ?? t('merchant.searchFailed'));
      setMasterHits(payload?.products ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('merchant.searchFailed'));
    } finally {
      setBusy(false);
    }
  };

  const chooseMaster = (hit: MasterHit) => {
    setMaster(hit);
    setName(hit.name);
    setCategory(hit.category ?? '');
    setBrand(hit.brand ?? '');
    setDescription(hit.description ?? '');
    setPrice(hit.priceCents > 0 ? centsToInput(hit.priceCents) : '');
    setMasterHits([]);
    // Sin precio en el catálogo maestro, el siguiente paso es escribirlo.
    if (!(hit.priceCents > 0)) window.setTimeout(() => priceInputRef.current?.focus(), 50);
  };

  const generateVariants = () => {
    const draftsToCreate = buildVariants(axes);
    if (draftsToCreate.length === 0) {
      toast.error(t('merchant.axesExampleError'));
      return;
    }
    setVariantDrafts(draftsToCreate);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const priceValue = Number(price.replace(',', '.'));
    if (!name.trim() || !Number.isFinite(priceValue) || priceValue < 0) {
      toast.error(t('merchant.requiredNamePrice'));
      return;
    }

    const variants = variantDrafts.map((draft) => ({
      optionValues: draft.optionValues,
      priceCents: parseMoneyInputToCents(draft.price),
      initialStock: Math.max(0, Math.floor(Number(draft.stock) || 0)),
    }));

    setBusy(true);
    try {
      const response = await fetch(`/api/merchant/stores/${storeId}/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          masterProductId: master?.id ?? null,
          name: name.trim(),
          category: category.trim() || null,
          brand: brand.trim() || null,
          description: description.trim() || null,
          priceCents: unitsToCents(priceValue),
          unit: unit || 'unidad',
          initialStock: variants.length === 0 ? Math.max(0, Math.floor(Number(stock) || 0)) : 0,
          variants,
          visible: true,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        product?: { id: string } | null;
      } | null;
      if (!response.ok) throw new Error(payload?.error ?? t('merchant.createFailed'));

      // La foto se sube después del alta porque el servidor la asocia al id
      // recién generado. Si falla, el producto ya quedó creado: se avisa aparte.
      if (imageFile && payload?.product?.id) {
        try {
          await uploadProductImage(payload.product.id, imageFile);
        } catch {
          toast.error(t('merchant.uploadImageFailed'));
        }
      }

      toast.success(t('merchant.productPublished'));
      resetForm();
      setMode(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('merchant.createFailed'));
    } finally {
      setBusy(false);
    }
  };

  /** Envía un cambio y convierte la respuesta en un error legible. */
  const send = async (path: string, method: 'PATCH' | 'POST', body: Record<string, unknown>) => {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) throw new Error(payload?.error ?? t('merchant.saveFailed'));
    return payload;
  };

  const productPath = (productId: string) =>
    `/api/merchant/stores/${storeId}/products/${productId}`;

  const setVisibility = async (product: MerchantProduct) => {
    setBusy(true);
    try {
      await send(productPath(product.id), 'PATCH', { visible: !product.visible });
      toast.success(product.visible ? t('merchant.productHidden') : t('merchant.productPublished'));
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('merchant.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Un solo botón guarda todo lo que cambió: nombre, precio, stock y variantes.
   * El stock se manda como diferencia contra lo que había en el servidor.
   */
  const saveProductChanges = async (product: MerchantProduct) => {
    const draft = drafts[product.id];
    if (!draft) return;
    const base = draftFromProduct(product);

    const nextName = draft.name.trim();
    if (!nextName) {
      toast.error(t('merchant.nameRequired'));
      return;
    }

    let nextPriceCents: number | null = null;
    if (draft.price !== base.price) {
      nextPriceCents = parseMoneyInputToCents(draft.price);
      if (nextPriceCents === null) {
        toast.error(t('merchant.invalidPrice'));
        return;
      }
    }

    let nextProductStock: number | null = null;
    if (product.variants.length === 0 && draft.stock !== base.stock) {
      nextProductStock = readStock(draft.stock);
      if (nextProductStock === null) {
        toast.error(t('merchant.stockInvalid'));
        return;
      }
    }

    const variantChanges: { variant: CatalogVariant; priceCents?: number; delta: number }[] = [];
    for (const variant of product.variants) {
      const current = draft.variants[variant.id];
      if (!current) continue;
      let variantPriceCents: number | undefined;
      if (current.price !== centsToInput(variant.priceCents)) {
        const parsed = parseMoneyInputToCents(current.price);
        if (parsed === null) {
          toast.error(t('merchant.invalidPrice'));
          return;
        }
        variantPriceCents = parsed;
      }
      let delta = 0;
      if (current.stock !== String(variant.available)) {
        const next = readStock(current.stock);
        if (next === null) {
          toast.error(t('merchant.stockInvalid'));
          return;
        }
        delta = next - variant.available;
      }
      if (variantPriceCents !== undefined || delta !== 0) {
        variantChanges.push({ variant, priceCents: variantPriceCents, delta });
      }
    }

    setBusy(true);
    try {
      if (nextName !== base.name || nextPriceCents !== null) {
        await send(productPath(product.id), 'PATCH', {
          name: nextName,
          ...(nextPriceCents !== null ? { priceCents: nextPriceCents } : {}),
        });
      }
      if (nextProductStock !== null) {
        await send(`/api/merchant/stores/${storeId}/inventory`, 'POST', {
          productId: product.id,
          variantKey: '',
          delta: nextProductStock - product.available,
          reason: t('merchant.stockAdjustReason'),
        });
      }
      for (const change of variantChanges) {
        if (change.priceCents !== undefined) {
          await send(`${productPath(product.id)}/variants/${change.variant.id}`, 'PATCH', {
            priceCents: change.priceCents,
          });
        }
        if (change.delta !== 0) {
          await send(`/api/merchant/stores/${storeId}/inventory`, 'POST', {
            productId: product.id,
            variantKey: change.variant.variantKey,
            delta: change.delta,
            reason: t('merchant.stockAdjustReason'),
          });
        }
      }
      toast.success(t('merchant.changesSaved'));
      closeEditor(product.id);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('merchant.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  /** Sube la imagen de un producto ya creado (la usa el alta y la edición). */
  const uploadProductImage = async (productId: string, file: File) => {
    const form = new FormData();
    form.set('file', file);
    form.set('scope', 'product_image');
    form.set('productId', productId);
    const response = await fetch(`/api/merchant/stores/${storeId}/media`, {
      method: 'POST',
      body: form,
    });
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) throw new Error(payload?.error ?? t('merchant.uploadImageFailed'));
  };

  const importProductImage = async (product: MerchantProduct, file: File) => {
    setBusy(true);
    try {
      await uploadProductImage(product.id, file);
      toast.success(t('merchant.imageUpdated'));
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('merchant.uploadImageFailed'));
    } finally {
      setBusy(false);
    }
  };

  const closeEditor = (productId: string) => {
    setEditingId((current) => (current === productId ? null : current));
    setDrafts((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
    setVariantProductId((current) => (current === productId ? null : current));
    setVariantValues({});
    setVariantPrice('');
    setVariantStock('0');
  };

  const openEditor = (product: MerchantProduct) => {
    if (editingId === product.id) {
      closeEditor(product.id);
      return;
    }
    setEditingId(product.id);
    setDrafts({ [product.id]: draftFromProduct(product) });
    setVariantProductId(product.id);
    setVariantValues({});
    setVariantPrice('');
    setVariantStock('0');
  };

  const updateDraft = (productId: string, patch: Partial<ProductDraft>) => {
    setDrafts((current) => {
      const draft = current[productId];
      if (!draft) return current;
      return { ...current, [productId]: { ...draft, ...patch } };
    });
  };

  const updateVariantDraft = (
    productId: string,
    variantId: string,
    patch: Partial<{ price: string; stock: string }>,
  ) => {
    setDrafts((current) => {
      const draft = current[productId];
      if (!draft) return current;
      const variant = draft.variants[variantId] ?? { price: '', stock: '0' };
      return {
        ...current,
        [productId]: {
          ...draft,
          variants: { ...draft.variants, [variantId]: { ...variant, ...patch } },
        },
      };
    });
  };

  const stepStock = (productId: string, step: number) => {
    const draft = drafts[productId];
    if (!draft) return;
    const current = readStock(draft.stock) ?? 0;
    updateDraft(productId, { stock: String(Math.max(0, current + step)) });
  };

  const stepVariantStock = (productId: string, variantId: string, step: number) => {
    const draft = drafts[productId];
    if (!draft) return;
    const current = readStock(draft.variants[variantId]?.stock ?? '') ?? 0;
    updateVariantDraft(productId, variantId, { stock: String(Math.max(0, current + step)) });
  };

  const archiveVariant = async (product: MerchantProduct, variant: CatalogVariant) => {
    if (!window.confirm(t('merchant.removeVariantConfirm'))) return;
    setBusy(true);
    try {
      await send(`${productPath(product.id)}/variants/${variant.id}`, 'PATCH', {
        archived: true,
        active: false,
      });
      toast.success(t('merchant.variantUpdated'));
      closeEditor(product.id);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('merchant.saveVariantFailed'));
    } finally {
      setBusy(false);
    }
  };

  /** Ejes que ya usa la tienda; si el producto no tiene, se pide un solo valor. */
  const variantAxesFor = (product: MerchantProduct): string[] => {
    if (product.optionSchema.length > 0) return product.optionSchema.map((axis) => axis.name);
    const first = product.variants[0];
    return first ? Object.keys(first.optionValues) : [];
  };

  const addVariant = async (product: MerchantProduct) => {
    const axesNames = variantAxesFor(product);
    const optionValues: Record<string, string> = {};
    if (axesNames.length === 0) {
      const value = (variantValues.__value ?? '').trim();
      if (!value) {
        toast.error(t('merchant.variantValueRequired'));
        return;
      }
      optionValues['Opción'] = value;
    } else {
      for (const axis of axesNames) {
        const value = (variantValues[axis] ?? '').trim();
        if (!value) {
          toast.error(t('merchant.variantValueRequired'));
          return;
        }
        optionValues[axis] = value;
      }
    }
    setBusy(true);
    try {
      await send(`${productPath(product.id)}/variants`, 'POST', {
        optionValues,
        priceCents: parseMoneyInputToCents(variantPrice),
        initialStock: Math.max(0, Math.floor(Number(variantStock) || 0)),
      });
      toast.success(t('merchant.variantAdded'));
      closeEditor(product.id);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('merchant.addVariantFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3" aria-busy={busy}>
      <div className="surface-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('merchant.catalogSearch')}
            aria-label={t('merchant.catalogSearch')}
            className="h-11 min-w-40 flex-1 rounded-xl border border-border-strong bg-background px-3 text-sm"
          />
          {categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              aria-label={t('merchant.filterCategory')}
              className="h-11 rounded-xl border border-border-strong bg-background px-2 text-sm"
            >
              <option value="">{t('merchant.allCategories')}</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={openMaster} className="btn-primary shrink-0 text-sm">
            {t('merchant.addFromMaster')}
          </button>
          <button type="button" onClick={openOwn} className="btn-secondary shrink-0 text-sm">
            {t('merchant.addOwn')}
          </button>
        </div>
      </div>

      <p role="status" className="mt-2 text-xs text-tertiary tabular-nums">
        {t('merchant.catalogResults', { count: filtered.length })}
      </p>

      {mode && (
        <form onSubmit={submit} className="surface-card relative mt-3 overflow-hidden p-4 sm:p-5">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent"
          />
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[2px] text-muted">
                {t('merchant.productFormKicker')}
              </p>
              <h3 className="mt-1 text-lg font-semibold tracking-tight">
                {master
                  ? t('merchant.addMasterTitle', { name: master.name })
                  : t('merchant.createOwnTitle')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setMode(null);
                resetForm();
              }}
              className="inline-flex h-8 shrink-0 items-center rounded-full border border-border-strong px-3 text-xs font-medium text-secondary transition-colors hover:bg-surface-raised hover:text-primary"
            >
              {t('merchant.close')}
            </button>
          </div>

          {mode === 'master' && !master && (
            <div className="mt-4 rounded-2xl border border-border bg-surface-raised/40 p-3">
              <div className="flex gap-2">
                <input
                  value={masterQuery}
                  onChange={(event) => setMasterQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      // Enter busca en el catálogo maestro; no envía el formulario.
                      event.preventDefault();
                      void searchMaster();
                    }
                  }}
                  placeholder={t('merchant.masterSearchPlaceholder')}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-border-strong bg-background px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void searchMaster()}
                  disabled={busy}
                  className="inline-flex h-10 shrink-0 items-center rounded-full border border-border-strong px-3 text-sm font-medium transition-colors hover:bg-surface-raised disabled:opacity-50"
                >
                  {t('merchant.search')}
                </button>
              </div>
              {masterHits.length > 0 && (
                <ul className="mt-2 divide-y divide-border">
                  {masterHits.map((hit) => (
                    <li key={hit.id}>
                      <button
                        type="button"
                        onClick={() => chooseMaster(hit)}
                        className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm hover:bg-surface-raised/60"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{hit.name}</span>
                          <span className="block truncate text-xs text-tertiary">
                            {[hit.brand, hit.category].filter(Boolean).join(' · ') || t('merchant.noBrand')}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block font-mono text-xs tabular-nums text-secondary">
                            {formatMoney(hit.priceCents, hit.currency || 'PEN', locale)}
                          </span>
                          <span className="text-xs text-brand">{t('merchant.choose')}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {(mode === 'own' || master) && (
            <>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-tertiary sm:col-span-2">
                  {t('merchant.name')}
                  <input ref={nameInputRef} value={name} onChange={(event) => setName(event.target.value)} maxLength={160} required className="field-input mt-1 h-10 text-sm" />
                </label>
                <label className="text-xs text-tertiary">
                  {t('merchant.pricePEN')}
                  <input ref={priceInputRef} value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" required className="field-input mt-1 h-10 text-sm" />
                  {master && (
                    <span className="mt-1 block text-[11px] text-muted">{t('merchant.averagePriceHint')}</span>
                  )}
                </label>
                <label className="text-xs text-tertiary">
                  {t('merchant.category')}
                  <input value={category} onChange={(event) => setCategory(event.target.value)} maxLength={80} className="field-input mt-1 h-10 text-sm" />
                </label>
                <label className="text-xs text-tertiary">
                  {t('merchant.brand')}
                  <input value={brand} onChange={(event) => setBrand(event.target.value)} maxLength={80} className="field-input mt-1 h-10 text-sm" />
                </label>
                <label className="text-xs text-tertiary">
                  {t('merchant.unit')}
                  <select value={unit} onChange={(event) => setUnit(event.target.value)} className="field-input mt-1 h-10 text-sm">
                    <option value="unidad">{t('merchant.unitUnit')}</option>
                    <option value="kg">{t('merchant.unitKg')}</option>
                    <option value="metro">{t('merchant.unitMeter')}</option>
                    <option value="litro">{t('merchant.unitLiter')}</option>
                    <option value="paquete">{t('merchant.unitPack')}</option>
                  </select>
                </label>
                <label className="text-xs text-tertiary sm:col-span-2">
                  {t('merchant.description')}
                  <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} maxLength={4000} className="field-input mt-1 text-sm" />
                </label>
              </div>

              <div className="mt-4 rounded-2xl border border-border bg-surface-raised/40 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[2px] text-muted">
                  {t('merchant.productPhoto')}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => createGalleryInput.current?.click()}
                    className="inline-flex h-10 items-center rounded-full border border-border-strong px-3 text-sm font-medium transition-colors hover:bg-surface-raised"
                  >
                    {t('merchant.chooseImage')}
                  </button>
                  <button
                    type="button"
                    onClick={() => createCameraInput.current?.click()}
                    className="inline-flex h-10 items-center rounded-full border border-border-strong px-3 text-sm font-medium transition-colors hover:bg-surface-raised"
                  >
                    {t('merchant.takePhoto')}
                  </button>
                  {imageFile && <span className="text-xs text-secondary">{imageFile.name}</span>}
                </div>
                {imagePreview && (
                  <Image
                    src={imagePreview}
                    alt=""
                    width={96}
                    height={96}
                    unoptimized
                    className="mt-2 h-24 w-24 rounded-lg border border-border object-cover"
                  />
                )}
                <p className="mt-1 text-[11px] text-muted">{t('merchant.productPhotoHint')}</p>
                <input
                  ref={createGalleryInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    chooseImage(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
                <input
                  ref={createCameraInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="hidden"
                  onChange={(event) => {
                    chooseImage(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
              </div>

              <div className="mt-4 rounded-2xl border border-border bg-surface-raised/40 p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex-1 text-xs text-tertiary">
                    {t('merchant.variantsOptional')}
                    <input
                      value={axes}
                      onChange={(event) => setAxes(event.target.value)}
                      placeholder={t('merchant.variantsPlaceholder')}
                      className="field-input mt-1 h-10 text-sm"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={generateVariants}
                    className="inline-flex h-10 items-center rounded-full border border-border-strong px-3 text-sm font-medium transition-colors hover:bg-surface-raised"
                  >
                    {t('merchant.generateCombinations')}
                  </button>
                </div>
                {variantDrafts.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    <div className="grid gap-2 text-[11px] uppercase tracking-wide text-muted sm:grid-cols-[1fr_1fr_1fr]">
                      <span>{t('merchant.variant')}</span>
                      <span>{t('merchant.priceOptional')}</span>
                      <span>{t('merchant.stock')}</span>
                    </div>
                    {variantDrafts.map((draft, index) => (
                      <div key={Object.values(draft.optionValues).join('|')} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr]">
                        <div className="self-center text-xs text-secondary">{Object.values(draft.optionValues).join(' · ')}</div>
                        <input
                          value={draft.price}
                          onChange={(event) =>
                            setVariantDrafts((current) =>
                              current.map((item, i) => (i === index ? { ...item, price: event.target.value } : item)),
                            )
                          }
                          placeholder={t('merchant.priceOptional')}
                          inputMode="decimal"
                          className="h-9 rounded-lg border border-border-strong bg-background px-2 text-xs"
                        />
                        <input
                          value={draft.stock}
                          onChange={(event) =>
                            setVariantDrafts((current) =>
                              current.map((item, i) => (i === index ? { ...item, stock: event.target.value } : item)),
                            )
                          }
                          placeholder={t('merchant.stock')}
                          inputMode="numeric"
                          className="h-9 rounded-lg border border-border-strong bg-background px-2 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <label className="mt-3 block text-xs text-tertiary">
                    {t('merchant.initialStock')}
                    <input value={stock} onChange={(event) => setStock(event.target.value)} inputMode="numeric" className="field-input mt-1 h-10 text-sm" />
                  </label>
                )}
              </div>

              <button type="submit" disabled={busy} className="btn-primary mt-4 w-full sm:w-auto">
                {busy ? t('merchant.saving') : t('merchant.savePublish')}
              </button>
            </>
          )}
        </form>
      )}

      {products.length === 0 ? (
        <EmptyState
          icon={Package}
          title={t('merchant.catalogEmptyTitle')}
          description={t('merchant.catalogEmptyBody')}
          action={
            <>
              <button type="button" onClick={openMaster} className="btn-primary text-sm">
                {t('merchant.addFromMaster')}
              </button>
              <button type="button" onClick={openOwn} className="btn-secondary text-sm">
                {t('merchant.addOwn')}
              </button>
            </>
          }
          className="mt-3"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          compact
          icon={Search}
          title={t('merchant.noMatches')}
          description={t('merchant.noMatchesBody')}
          action={
            <button type="button" onClick={clearFilters} className="btn-secondary text-sm">
              {t('merchant.clearFilters')}
            </button>
          }
          className="mt-3"
        />
      ) : (
        <ul className="mt-3 space-y-2">
          {filtered.map((product) => {
            const isEditing = editingId === product.id;
            const draft = drafts[product.id];
            const dirty = draft ? hasChanges(product, draft) : false;
            const axes = isEditing ? variantAxesFor(product) : [];
            return (
              <li
                key={product.id}
                className="surface-card p-3 transition-colors hover:border-border-strong sm:p-4"
              >
                <div className="flex gap-3 sm:gap-4">
                  {/* Foto con el botón a la vista, siempre debajo de la imagen. */}
                  <div className="w-[76px] shrink-0 sm:w-[88px]">
                    {product.imageUrl ? (
                      <Image
                        src={product.imageUrl}
                        alt=""
                        width={88}
                        height={88}
                        className="h-[76px] w-full rounded-xl border border-border object-cover sm:h-[88px]"
                      />
                    ) : (
                      <div className="flex h-[76px] w-full items-center justify-center rounded-xl border border-border bg-surface-raised text-base font-semibold text-tertiary sm:h-[88px]">
                        {product.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => fileInputs.current[product.id]?.click()}
                      className="mt-2 h-8 w-full rounded-lg border border-border-strong bg-background px-1 text-[10px] font-medium leading-tight text-secondary transition-colors hover:bg-surface-raised disabled:opacity-50"
                    >
                      {t('merchant.changePhoto')}
                    </button>
                    <input
                      ref={(element) => {
                        fileInputs.current[product.id] = element;
                      }}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      aria-label={t('merchant.changePhoto')}
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void importProductImage(product, file);
                        event.target.value = '';
                      }}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-body font-semibold text-primary">
                        {product.name}
                      </span>
                      {!product.visible && (
                        <span className="rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                          {t('merchant.hiddenBadge')}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-tertiary">
                      <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                        {formatMoney(product.priceCents, product.currency, locale)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          product.available <= 0
                            ? 'font-medium text-destructive'
                            : 'text-secondary'
                        }
                      >
                        {t('merchant.availableShort', { count: product.available })}
                      </span>
                      {product.variants.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{t('merchant.variantsCount', { count: product.variants.length })}</span>
                        </>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEditor(product)}
                        className={
                          isEditing
                            ? 'inline-flex h-10 items-center rounded-full border border-border-strong px-4 text-sm font-medium transition-colors hover:bg-surface-raised'
                            : 'inline-flex h-10 items-center rounded-full bg-brand px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90'
                        }
                      >
                        {isEditing ? t('merchant.close') : t('merchant.editProduct')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void setVisibility(product)}
                        className="inline-flex h-10 items-center rounded-full border border-border-strong px-4 text-sm font-medium transition-colors hover:bg-surface-raised disabled:opacity-50"
                      >
                        {product.visible ? t('merchant.unpublish') : t('merchant.publish')}
                      </button>
                    </div>
                  </div>
                </div>

                {isEditing && draft && (
                  <div className="mt-3 rounded-2xl border border-border bg-surface-raised/40 p-3 sm:p-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs text-tertiary sm:col-span-2">
                        {t('merchant.name')}
                        <input
                          value={draft.name}
                          onChange={(event) => updateDraft(product.id, { name: event.target.value })}
                          maxLength={160}
                          className="mt-1 h-11 w-full rounded-xl border border-border-strong bg-background px-3 text-sm"
                        />
                      </label>
                      <label className="text-xs text-tertiary">
                        {t('merchant.pricePEN')}
                        <input
                          value={draft.price}
                          onChange={(event) => updateDraft(product.id, { price: event.target.value })}
                          inputMode="decimal"
                          className="mt-1 h-11 w-full rounded-xl border border-border-strong bg-background px-3 text-sm"
                        />
                      </label>

                      {product.variants.length === 0 && (
                        <div className="text-xs text-tertiary">
                          <span>{t('merchant.stockCurrent')}</span>
                          <div className="mt-1 flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={t('merchant.decreaseStock')}
                              onClick={() => stepStock(product.id, -1)}
                              className="h-11 w-11 shrink-0 rounded-xl border border-border-strong bg-background text-lg font-semibold leading-none text-secondary transition-colors hover:bg-surface-raised"
                            >
                              −
                            </button>
                            <input
                              value={draft.stock}
                              onChange={(event) => updateDraft(product.id, { stock: event.target.value })}
                              inputMode="numeric"
                              aria-label={t('merchant.stockCurrent')}
                              className="h-11 w-20 rounded-xl border border-border-strong bg-background text-center text-base font-semibold tabular-nums"
                            />
                            <button
                              type="button"
                              aria-label={t('merchant.increaseStock')}
                              onClick={() => stepStock(product.id, 1)}
                              className="h-11 w-11 shrink-0 rounded-xl border border-border-strong bg-background text-lg font-semibold leading-none text-secondary transition-colors hover:bg-surface-raised"
                            >
                              +
                            </button>
                            <span>{t('merchant.stockUnits')}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {product.variants.length > 0 && (
                      <div className="mt-4">
                        <p className="text-[11px] font-semibold uppercase tracking-[2px] text-muted">
                          {t('merchant.variantsCount', { count: product.variants.length })}
                        </p>
                        <ul className="mt-2 space-y-2">
                          {product.variants.map((variant) => {
                            const variantDraft = draft.variants[variant.id];
                            if (!variantDraft) return null;
                            return (
                              <li
                                key={variant.id}
                                className="rounded-xl border border-border bg-background/60 p-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-medium text-primary">
                                    {Object.values(variant.optionValues).join(' / ')}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void archiveVariant(product, variant)}
                                    className="inline-flex h-8 items-center rounded-full border border-destructive/40 px-3 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                                  >
                                    {t('merchant.removeVariant')}
                                  </button>
                                </div>
                                <div className="mt-2 grid grid-cols-2 gap-2">
                                  <label className="text-[11px] text-tertiary">
                                    {t('merchant.pricePEN')}
                                    <input
                                      value={variantDraft.price}
                                      onChange={(event) =>
                                        updateVariantDraft(product.id, variant.id, {
                                          price: event.target.value,
                                        })
                                      }
                                      inputMode="decimal"
                                      className="mt-1 h-11 w-full rounded-xl border border-border-strong bg-background px-3 text-sm"
                                    />
                                  </label>
                                  <label className="text-[11px] text-tertiary">
                                    {t('merchant.stockCurrent')}
                                    <div className="mt-1 flex items-center gap-1">
                                      <button
                                        type="button"
                                        aria-label={t('merchant.decreaseStock')}
                                        onClick={() => stepVariantStock(product.id, variant.id, -1)}
                                        className="h-11 w-9 shrink-0 rounded-xl border border-border-strong bg-background text-base font-semibold leading-none text-secondary transition-colors hover:bg-surface-raised"
                                      >
                                        −
                                      </button>
                                      <input
                                        value={variantDraft.stock}
                                        onChange={(event) =>
                                          updateVariantDraft(product.id, variant.id, {
                                            stock: event.target.value,
                                          })
                                        }
                                        inputMode="numeric"
                                        aria-label={t('merchant.stockCurrent')}
                                        className="h-11 w-full min-w-0 rounded-xl border border-border-strong bg-background text-center text-sm font-semibold tabular-nums"
                                      />
                                      <button
                                        type="button"
                                        aria-label={t('merchant.increaseStock')}
                                        onClick={() => stepVariantStock(product.id, variant.id, 1)}
                                        className="h-11 w-9 shrink-0 rounded-xl border border-border-strong bg-background text-base font-semibold leading-none text-secondary transition-colors hover:bg-surface-raised"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </label>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {variantProductId === product.id && (
                      <div className="mt-4 rounded-xl border border-dashed border-border-strong p-3">
                        <p className="text-xs font-semibold text-secondary">
                          {t('merchant.addVariant')}
                        </p>
                        <div className="mt-2 flex flex-wrap items-end gap-2">
                          {axes.length === 0 ? (
                            <label className="min-w-40 flex-1 text-[11px] text-tertiary">
                              {t('merchant.variantValue')}
                              <input
                                value={variantValues.__value ?? ''}
                                onChange={(event) => setVariantValues({ __value: event.target.value })}
                                placeholder={t('merchant.variantValuePlaceholder')}
                                className="mt-1 h-11 w-full rounded-xl border border-border-strong bg-background px-3 text-sm"
                              />
                            </label>
                          ) : (
                            axes.map((axis) => (
                              <label key={axis} className="min-w-32 flex-1 text-[11px] text-tertiary">
                                {axis.charAt(0).toUpperCase() + axis.slice(1)}
                                <input
                                  value={variantValues[axis] ?? ''}
                                  onChange={(event) =>
                                    setVariantValues((current) => ({ ...current, [axis]: event.target.value }))
                                  }
                                  placeholder={
                                    product.optionSchema
                                      .find((item) => item.name === axis)
                                      ?.values.join(', ') || t('merchant.variantValuePlaceholder')
                                  }
                                  className="mt-1 h-11 w-full rounded-xl border border-border-strong bg-background px-3 text-sm"
                                />
                              </label>
                            ))
                          )}
                          <label className="text-[11px] text-tertiary">
                            {t('merchant.pricePEN')}
                            <input
                              value={variantPrice}
                              onChange={(event) => setVariantPrice(event.target.value)}
                              inputMode="decimal"
                              className="mt-1 block h-11 w-24 rounded-xl border border-border-strong bg-background px-3 text-sm"
                            />
                          </label>
                          <label className="text-[11px] text-tertiary">
                            {t('merchant.stock')}
                            <input
                              value={variantStock}
                              onChange={(event) => setVariantStock(event.target.value)}
                              inputMode="numeric"
                              className="mt-1 block h-11 w-20 rounded-xl border border-border-strong bg-background px-3 text-sm"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void addVariant(product)}
                            className="h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-background disabled:opacity-50"
                          >
                            {t('merchant.add')}
                          </button>
                        </div>
                        <p className="mt-2 text-[11px] text-muted">{t('merchant.variantValueHint')}</p>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                      <button
                        type="button"
                        disabled={busy || !dirty}
                        onClick={() => void saveProductChanges(product)}
                        className="h-11 rounded-full bg-brand px-5 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-40"
                      >
                        {busy ? t('merchant.saving') : t('merchant.saveChanges')}
                      </button>
                      <button
                        type="button"
                        onClick={() => closeEditor(product.id)}
                        className="h-11 rounded-full border border-border-strong px-4 text-sm font-medium text-secondary transition-colors hover:bg-surface-raised"
                      >
                        {t('merchant.cancel')}
                      </button>
                      {!dirty && (
                        <p className="text-xs text-muted">{t('merchant.saveChangesHint')}</p>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
