import { differenceInCalendarDays, parseISO } from "date-fns"

import type { InventoryMovement } from "@/features/inventory/store/movementsStore"
import { productGenderLabel, type Product, type ProductGender } from "@/features/products/types"
import type { Sale } from "@/features/sales/types"

export const UNCLASSIFIED = "Não informado"
export const STALE_STOCK_DAYS = 60
export const dimensions = ["brand", "product", "gender", "size"] as const

export type PlanningDimension = typeof dimensions[number]
export type PlanningFilters = Record<PlanningDimension, string>
export type SalesPeriod = { from: string; to: string }

export const emptyPlanningFilters: PlanningFilters = { brand: "", product: "", gender: "", size: "" }

interface SalesTotals {
  regularUnits: number
  promoUnits: number
  revenue: number
}

interface PlanningRow extends SalesTotals {
  dimensions: PlanningFilters
  labels: PlanningFilters
  stock: number
  stockMinimum: number
  staleStock: number
  active: boolean
}

export interface PlanningItem extends PlanningRow {
  id: string
  units: number
  promoShare: number
  promoDays: number
  reorder: boolean
}

export interface SalesRanking extends SalesTotals {
  key: string
  label: string
  units: number
}

function addSale(totals: SalesTotals, sale: Sale) {
  if (sale.emPromocao) totals.promoUnits += sale.quantidade
  else totals.regularUnits += sale.quantidade
  totals.revenue += sale.total
}

function createRow(product: Product | undefined, productId: string, size = UNCLASSIFIED): PlanningRow {
  const brand = product?.marca.trim() || UNCLASSIFIED
  const gender: ProductGender = product?.genero ?? "nao_informado"
  return {
    dimensions: { brand, product: productId, gender, size },
    labels: { brand, product: product ? `${product.nome} · ${product.sku}` : "Produto fora do catálogo", gender: productGenderLabel[gender], size },
    regularUnits: 0,
    promoUnits: 0,
    revenue: 0,
    stock: 0,
    stockMinimum: 0,
    staleStock: 0,
    active: product?.status === "ativo",
  }
}

export function buildCollectionPlanning(
  products: Product[],
  sales: Sale[],
  movements: InventoryMovement[],
  period: SalesPeriod,
  today: string
) {
  const rows = new Map<string, PlanningRow>()
  const rowKeyByVariant = new Map<string, string>()
  const productsById = new Map(products.map((product) => [product.id, product]))
  const lastActivityByVariant = new Map<string, string>()
  const promoDaysByRow = new Map<PlanningRow, Set<string>>()

  function recordActivity(variantId: string, date: string) {
    const day = date.slice(0, 10)
    if (day <= today && day > (lastActivityByVariant.get(variantId) ?? "")) lastActivityByVariant.set(variantId, day)
  }

  for (const sale of sales) recordActivity(sale.variantId, sale.data)
  for (const movement of movements) {
    if (movement.tipo === "entrada" && movement.quantidade > 0) recordActivity(movement.variantId, movement.data)
  }

  for (const product of products) {
    for (const variant of product.variants) {
      const size = variant.tamanho.trim() || UNCLASSIFIED
      const id = JSON.stringify([product.id, size])
      const row = rows.get(id) ?? createRow(product, product.id, size)
      row.stock += variant.quantidade
      row.stockMinimum += variant.estoqueMinimo
      const lastActivity = [product.createdAt.slice(0, 10), lastActivityByVariant.get(variant.id) ?? ""].sort().at(-1)!
      const idleDays = differenceInCalendarDays(parseISO(today), parseISO(lastActivity))
      if (idleDays >= STALE_STOCK_DAYS) row.staleStock += variant.quantidade
      rows.set(id, row)
      rowKeyByVariant.set(variant.id, id)
    }
  }

  for (const sale of sales) {
    const day = sale.data.slice(0, 10)
    if (day < period.from || day > period.to) continue
    const id = rowKeyByVariant.get(sale.variantId) ?? JSON.stringify([sale.productId, UNCLASSIFIED])
    const row = rows.get(id) ?? createRow(productsById.get(sale.productId), sale.productId)
    addSale(row, sale)
    if (sale.emPromocao) {
      const days = promoDaysByRow.get(row) ?? new Set<string>()
      days.add(day)
      promoDaysByRow.set(row, days)
    }
    rows.set(id, row)
  }

  return Array.from(rows, ([id, row]): PlanningItem => {
    const units = row.regularUnits + row.promoUnits
    return {
      id,
      ...row,
      units,
      promoShare: units ? row.promoUnits / units : 0,
      promoDays: promoDaysByRow.get(row)?.size ?? 0,
      reorder: row.active && row.regularUnits > 0 && row.stock <= row.stockMinimum,
    }
  })
}

export function planningRanking(items: PlanningItem[], dimension: PlanningDimension): SalesRanking[] {
  const entries = new Map<string, SalesRanking>()
  for (const item of items) {
    if (!item.units) continue
    const missingProduct = dimension === "product" && item.labels.product === "Produto fora do catálogo"
    const key = missingProduct ? "" : item.dimensions[dimension]
    const row = entries.get(key) ?? { key, label: item.labels[dimension], units: 0, regularUnits: 0, promoUnits: 0, revenue: 0 }
    row.units += item.units
    row.regularUnits += item.regularUnits
    row.promoUnits += item.promoUnits
    row.revenue += item.revenue
    entries.set(key, row)
  }
  return [...entries.values()].sort((a, b) =>
    b.units - a.units || b.revenue - a.revenue || a.label.localeCompare(b.label, "pt-BR", { numeric: true })
  )
}
