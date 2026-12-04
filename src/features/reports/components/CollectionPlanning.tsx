import { useMemo, useState } from "react"
import { format, subDays } from "date-fns"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useMovementsStore } from "@/features/inventory/store/movementsStore"
import type { Product } from "@/features/products/types"
import { formatBRL } from "@/features/products/utils"
import {
  buildCollectionPlanning,
  dimensions,
  emptyPlanningFilters,
  planningRanking,
  STALE_STOCK_DAYS,
  type PlanningDimension,
  type PlanningItem,
  type SalesRanking,
} from "@/features/reports/collectionPlanning"
import type { Sale } from "@/features/sales/types"

const chartTitles: Record<PlanningDimension, string> = {
  brand: "Marcas mais vendidas",
  product: "Produtos mais vendidos",
  gender: "Vendas por gênero",
  size: "Tamanhos mais vendidos",
}

const filterLabels: Record<PlanningDimension, string> = {
  brand: "Marca",
  product: "Produto",
  gender: "Gênero",
  size: "Tamanho",
}

const views = {
  vendidos: "Mais vendidos",
  repor: "Revisar reposição",
  promocoes: "Promoções recorrentes",
  parados: "Estoque parado",
} as const

type View = keyof typeof views

const integer = new Intl.NumberFormat("pt-BR")
const percent = new Intl.NumberFormat("pt-BR", { style: "percent" })
const selectClass = "block w-full min-w-0 rounded-md border bg-background p-2 text-sm"

function RankingChart({ title, rows, onChoose }: {
  title: string
  rows: SalesRanking[]
  onChoose: (key: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const max = rows[0]?.units ?? 1

  return (
    <section aria-label={title} className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{title}</h3>
      {!rows.length && <p className="text-sm text-muted-foreground">Sem vendas no período selecionado.</p>}
      <ol className="space-y-3">
        {(expanded ? rows : rows.slice(0, 6)).map((row) => (
          <li key={row.key} className="space-y-1">
            <div className="flex justify-between gap-3 text-sm">
              {row.key ? (
                <button type="button" onClick={() => onChoose(row.key)} className="min-w-0 truncate text-left font-medium hover:underline" title={row.label}>{row.label}</button>
              ) : <span className="font-medium">{row.label}</span>}
              <strong className="shrink-0 tabular-nums">{integer.format(row.units)} pç.</strong>
            </div>
            <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-muted">
              <span className="h-full bg-violet-600" style={{ width: `${row.regularUnits / max * 100}%` }} />
              <span className="h-full bg-amber-500" style={{ width: `${row.promoUnits / max * 100}%` }} />
            </div>
            <p className="text-xs text-muted-foreground">{integer.format(row.regularUnits)} sem promoção · {integer.format(row.promoUnits)} em promoção · {formatBRL(row.revenue)}</p>
          </li>
        ))}
      </ol>
      {rows.length > 6 && <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded(!expanded)}>{expanded ? "Mostrar menos" : `Ver todos (${rows.length})`}</Button>}
    </section>
  )
}

function recurringPromotions(item: PlanningItem) {
  return item.promoDays >= 2 && item.promoShare >= 0.5
}

export function CollectionPlanning({ products, sales }: { products: Product[]; sales: Sale[] }) {
  const movements = useMovementsStore((state) => state.movements)
  const today = format(new Date(), "yyyy-MM-dd")
  const [from, setFrom] = useState(() => format(subDays(new Date(), 89), "yyyy-MM-dd"))
  const [to, setTo] = useState(today)
  const [filters, setFilters] = useState(emptyPlanningFilters)
  const [view, setView] = useState<View>("vendidos")
  const [limit, setLimit] = useState(15)

  const validPeriod = Boolean(from && to && from <= to && to <= today)
  const items = useMemo(() => {
    if (!validPeriod) return []
    return buildCollectionPlanning(products, sales, movements, { from, to }, today)
  }, [products, sales, movements, from, to, today, validPeriod])
  const current = useMemo(() => items.filter((item) =>
    dimensions.every((dimension) => !filters[dimension] || filters[dimension] === item.dimensions[dimension])
  ), [items, filters])
  const rankings = useMemo(() => dimensions.map((dimension) => planningRanking(current, dimension)), [current])
  const options = useMemo(() => dimensions.map((dimension) =>
    Array.from(new Map(items.map((item) => [item.dimensions[dimension], item.labels[dimension]])))
      .sort((a, b) => a[1].localeCompare(b[1], "pt-BR", { numeric: true }))
  ), [items])

  const sold = current.reduce((total, item) => total + item.units, 0)
  const promotional = current.reduce((total, item) => total + item.promoUnits, 0)
  const revenue = current.reduce((total, item) => total + item.revenue, 0)
  const stock = current.reduce((total, item) => total + item.stock, 0)
  const reordered = current.filter((item) => item.reorder)
  const recurring = current.filter(recurringPromotions)
  const stale = current.filter((item) => item.staleStock > 0)
  const groups: Record<View, PlanningItem[]> = {
    vendidos: current.filter((item) => item.units > 0).sort((a, b) => b.units - a.units || b.revenue - a.revenue),
    repor: reordered.sort((a, b) => b.regularUnits - a.regularUnits || a.stock - b.stock),
    promocoes: recurring.sort((a, b) => b.promoShare - a.promoShare || b.promoUnits - a.promoUnits),
    parados: stale.sort((a, b) => b.staleStock - a.staleStock || a.units - b.units),
  }

  function choose(dimension: PlanningDimension, value: string) {
    setFilters((previous) => ({ ...previous, [dimension]: value }))
    setLimit(15)
  }

  const summaries = [
    ["Peças vendidas", integer.format(sold)],
    ["Receita das vendas", formatBRL(revenue)],
    ["Peças em promoção", sold ? `${integer.format(promotional)} (${percent.format(promotional / sold)})` : "0"],
    ["Peças em estoque hoje", integer.format(stock)],
  ]

  return (
    <div className="space-y-5">
      <div className="space-y-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-sm font-medium">Vendas a partir de<Input type="date" value={from} max={to || today} onChange={(event) => { setFrom(event.target.value); setLimit(15) }} /></label>
          <label className="space-y-1 text-sm font-medium">Vendas até<Input type="date" value={to} min={from} max={today} onChange={(event) => { setTo(event.target.value); setLimit(15) }} /></label>
          <Button type="button" variant="outline" onClick={() => {
            setFrom(format(subDays(new Date(), 89), "yyyy-MM-dd"))
            setTo(today)
            setFilters(emptyPlanningFilters)
            setLimit(15)
          }}>Restaurar últimos 90 dias</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {dimensions.map((dimension, index) => (
            <label key={dimension} className="min-w-0 space-y-1 text-sm font-medium">
              {filterLabels[dimension]}
              <select aria-label={filterLabels[dimension]} className={selectClass} value={filters[dimension]} onChange={(event) => choose(dimension, event.target.value)}>
                <option value="">Todos</option>
                {options[index].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>

      {!validPeriod ? <p role="alert" className="text-sm text-destructive">Informe um período válido que termine até hoje.</p> : (
        <>
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {summaries.map(([label, value]) => (
              <div key={label} className="rounded-xl border bg-card p-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-violet-600" />Sem promoção</span>
            <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-amber-500" />Em promoção</span>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {dimensions.map((dimension, index) => (
              <RankingChart key={dimension} title={chartTitles[dimension]} rows={rankings[index]} onChoose={(key) => choose(dimension, key)} />
            ))}
          </div>

          <section className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h3 className="text-lg font-semibold">Planejar compras por produto e tamanho</h3>
              <label className="space-y-1 text-sm font-medium">
                Mostrar
                <select aria-label="Mostrar produtos para planejamento" className={selectClass} value={view} onChange={(event) => { setView(event.target.value as View); setLimit(15) }}>
                  {(Object.keys(views) as View[]).map((value) => <option key={value} value={value}>{views[value]} ({groups[value].length})</option>)}
                </select>
              </label>
            </div>
            {view === "repor" && <p className="text-sm text-muted-foreground">Produtos ativos com venda sem promoção no período e estoque atual no mínimo cadastrado ou abaixo. Confira os pedidos em aberto antes de repor.</p>}
            {view === "promocoes" && <p className="text-sm text-muted-foreground">Pelo menos metade das peças vendidas em promoção, com vendas promocionais em duas ou mais datas do período.</p>}
            {view === "parados" && <p className="text-sm text-muted-foreground">Peças em estoque hoje, de variantes sem venda nem entrada registrada há pelo menos {STALE_STOCK_DAYS} dias. Para variantes sem movimentação, vale a data de cadastro do produto.</p>}
            <div className="rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Produto</TableHead>
                    <TableHead>Marca</TableHead>
                    <TableHead>Tamanho</TableHead>
                    <TableHead>Gênero</TableHead>
                    <TableHead className="text-right">Vendidas</TableHead>
                    <TableHead className="text-right">Em promoção</TableHead>
                    <TableHead className="text-right">Dias com promoção</TableHead>
                    <TableHead className="text-right">Receita</TableHead>
                    <TableHead className="text-right">Estoque atual</TableHead>
                    <TableHead className="text-right">Peças paradas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groups[view].length ? groups[view].slice(0, limit).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="min-w-44 whitespace-normal font-medium">{item.labels.product}</TableCell>
                      <TableCell>{item.labels.brand}</TableCell>
                      <TableCell>{item.labels.size}</TableCell>
                      <TableCell>{item.labels.gender}</TableCell>
                      <TableCell className="text-right">{integer.format(item.units)}</TableCell>
                      <TableCell className="text-right">{item.units ? `${integer.format(item.promoUnits)} (${percent.format(item.promoShare)})` : "—"}</TableCell>
                      <TableCell className="text-right">{integer.format(item.promoDays)}</TableCell>
                      <TableCell className="text-right">{formatBRL(item.revenue)}</TableCell>
                      <TableCell className="text-right">{integer.format(item.stock)}</TableCell>
                      <TableCell className="text-right">{integer.format(item.staleStock)}</TableCell>
                    </TableRow>
                  )) : <TableRow><TableCell colSpan={10} className="text-center text-muted-foreground">Nenhum resultado para estes filtros.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
            {groups[view].length > limit && <Button type="button" variant="outline" onClick={() => setLimit((count) => count + 15)}>Mostrar mais produtos</Button>}
          </section>
        </>
      )}
    </div>
  )
}
