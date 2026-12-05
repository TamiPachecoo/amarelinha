import { CollectionPlanning } from "@/features/reports/components/CollectionPlanning"
import { Link } from "react-router-dom"
import { customersWithoutRecentPurchases, formatCustomerDate } from "@/features/customers/utils"
import { Button } from "@/components/ui/button"
import { useExpensesStore } from "@/features/financial/store/expensesStore"
import { productGenderLabel } from "@/features/products/types"
import { useId, useMemo, useState } from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { AlertTriangle, Package, PackageX, TrendingDown, TrendingUp, Wallet } from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { KpiCardGrid } from "@/components/shared/KpiCardGrid"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { useSalesStore } from "@/features/sales/store/salesStore"
import { usePaymentsStore } from "@/features/financial/store/paymentsStore"
import { useProductsStore } from "@/features/products/store/productsStore"
import { useCustomersStore } from "@/features/customers/store/customersStore"
import { OutstandingBalances } from "@/features/customers/components/OutstandingBalances"
import {
  formatBRL,
  semEstoque,
  temEstoqueBaixo,
  valorEstoque,
  investimentoEstoque,
} from "@/features/products/utils"
import {
  giroStatusLabel,
  monthlyFinancialSeries,
  stockTurnoverBySize,
  promoSalesReport,
  stockByCategoria,
  type GiroStatus,
} from "@/features/reports/utils"

const giroBadgeClass: Record<GiroStatus, string> = {
  parado: "bg-destructive text-white",
  lento: "bg-brand-yellow text-accent-foreground",
  girando: "bg-brand-green text-foreground",
}

const ALL = "todos"

const DEFAULT_DIMENSIONS = { marca: ALL, tamanho: ALL, genero: ALL }

type Dimensions = typeof DEFAULT_DIMENSIONS

function matchesDimensions(row: Dimensions, filters: Dimensions) {
  return (Object.keys(filters) as Array<keyof Dimensions>).every((key) => filters[key] === ALL || row[key] === filters[key])
}

function ReportDimensions({ rows, value, onChange }: {
  rows: Dimensions[]
  value: Dimensions
  onChange: (value: Dimensions) => void
}) {
  const filterId = useId()
  const fields = [
    { key: "marca", label: "Marca" },
    { key: "tamanho", label: "Tamanho" },
    { key: "genero", label: "Gênero" },
  ] as const

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {fields.map(({ key, label }) => (
        <div key={key} className="space-y-1 text-sm">
          <label className="font-medium" htmlFor={`${filterId}-${key}`}>{label}</label>
          <select id={`${filterId}-${key}`} value={value[key]} className="block w-full rounded-md border bg-background p-2" onChange={(event) => onChange({ ...value, [key]: event.target.value })}>
            <option value={ALL}>Todos</option>
            {[...new Set(rows.map((row) => row[key]))].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })).map((option) => (
              <option key={option} value={option}>{key === "genero" ? productGenderLabel[option as keyof typeof productGenderLabel] : option}</option>
            ))}
          </select>
        </div>
      ))}
    </div>
  )
}

function downloadReport(filename: string, rows: Array<Array<string | number>>) {
  const csv = rows.map((row) => row.map((value) => {
    const text = String(value)
    const safe = typeof value === "string" && /^\s*[=+@-]/.test(text) ? `'${text}` : text
    return `"${safe.replaceAll('"', '""')}"`
  }).join(";")).join("\r\n")
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ReportBarChart({ title, data, currency = false }: {
  title: string
  data: { label: string; value: number }[]
  currency?: boolean
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {data.some(({ value }) => value > 0) ? (
        <div className="max-h-96 min-w-0 overflow-y-auto">
          <div className="min-w-0" style={{ height: Math.max(105, data.length * 34 + 32) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ right: 16 }}>
                <CartesianGrid horizontal={false} strokeDasharray="3 3" className="stroke-border" />
                <XAxis type="number" allowDecimals={currency} tickFormatter={currency ? formatBRL : undefined} fontSize={11} />
                <YAxis type="category" dataKey="label" width={105} fontSize={11} interval={0}
                  tickFormatter={(label: string) => label.length > 16 ? label.slice(0, 15) + "…" : label} />
                <Tooltip formatter={(value) => currency ? formatBRL(Number(value)) : Number(value).toLocaleString("pt-BR")} />
                <Bar dataKey="value" name={currency ? "Valor" : "Total"} fill="var(--brand-green)" radius={[0, 4, 4, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : <p className="text-sm text-muted-foreground">Sem dados para os filtros selecionados.</p>}
    </section>
  )
}

const MONTH_OPTIONS = [3, 6, 12, 24]

export function ReportsPage() {
  const sales = useSalesStore((state) => state.sales)
  const expenses = useExpensesStore((state) => state.expenses)
  const payments = usePaymentsStore((state) => state.payments)
  const products = useProductsStore((state) => state.products)
  const customers = useCustomersStore((state) => state.customers)

  const inactiveCustomers = customersWithoutRecentPurchases(customers, sales)

  const [lifespanSearch, setLifespanSearch] = useState("")
  const [lifespanStatus, setLifespanStatus] = useState<typeof ALL | GiroStatus>(ALL)
  const [financialMonths, setFinancialMonths] = useState(12)
  const [stockCategoria, setStockCategoria] = useState(ALL)
  const [stockDimensions, setStockDimensions] = useState(DEFAULT_DIMENSIONS)
  const [salesDimensions, setSalesDimensions] = useState(DEFAULT_DIMENSIONS)
  const [onlyPromotions, setOnlyPromotions] = useState(true)
  const [salesFrom, setSalesFrom] = useState("")
  const [salesTo, setSalesTo] = useState("")
  const [promoSearch, setPromoSearch] = useState("")

  const financialSeries = useMemo(
    () => monthlyFinancialSeries(sales, payments, financialMonths, expenses),
    [sales, payments, financialMonths, expenses]
  )
  const totalReceitaPeriodo = financialSeries.reduce((sum, m) => sum + m.receita, 0)
  const totalDespesasPeriodo = financialSeries.reduce((sum, m) => sum + m.despesas, 0)

  const categoriaStock = useMemo(() => stockByCategoria(products), [products])
  const filteredCategoriaStock = useMemo(
    () => (stockCategoria === ALL ? categoriaStock : categoriaStock.filter((c) => c.categoria === stockCategoria)),
    [categoriaStock, stockCategoria]
  )
  const lifespan = useMemo(() => stockTurnoverBySize(products, sales), [products, sales])
  const promoSales = useMemo(() => promoSalesReport(sales, products, customers, false), [sales, products, customers])

  const filteredPromoSales = useMemo(() => {
    const term = promoSearch.trim().toLowerCase()
    return promoSales.filter((row) =>
      (!onlyPromotions || row.emPromocao) &&
      (!salesFrom || row.data >= salesFrom) &&
      (!salesTo || row.data <= salesTo) &&
      matchesDimensions(row, salesDimensions) &&
      (row.productNome.toLowerCase().includes(term) || row.clienteNome.toLowerCase().includes(term))
    )
  }, [promoSales, promoSearch, onlyPromotions, salesFrom, salesTo, salesDimensions])

  const filteredLifespan = useMemo(() => {
    const term = lifespanSearch.trim().toLowerCase()
    return lifespan.filter((row) => {
      const matchesSearch =
        term.length === 0 ||
        row.nome.toLowerCase().includes(term) ||
        row.categoria.toLowerCase().includes(term) ||
        row.marca.toLowerCase().includes(term)
      return matchesSearch && matchesDimensions({ ...row, tamanho: row.tamanho ?? "—" }, stockDimensions)
        && (lifespanStatus === ALL || row.status === lifespanStatus)
    })
  }, [lifespan, lifespanSearch, lifespanStatus, stockDimensions])

  const stockChart = filteredCategoriaStock.map((row) => ({ label: row.categoria, value: row.quantidade }))
  const lifecycleCounts = new Map<GiroStatus, number>()
  for (const row of filteredLifespan) lifecycleCounts.set(row.status, (lifecycleCounts.get(row.status) ?? 0) + 1)
  const lifecycleChart = Array.from(lifecycleCounts, ([status, value]) => ({ label: giroStatusLabel[status], value }))
  const monthlySales = new Map<string, number>()
  for (const row of filteredPromoSales) {
    const month = row.data.slice(0, 7)
    monthlySales.set(month, (monthlySales.get(month) ?? 0) + row.total)
  }
  const salesChart = Array.from(monthlySales).sort(([a], [b]) => b.localeCompare(a)).map(([month, value]) => ({
    label: month.slice(5) + "/" + month.slice(0, 4), value,
  }))
  const neverPurchased = inactiveCustomers.filter(({ lastPurchase }) => !lastPurchase).length
  const customersChart = [
    { label: "Já compraram", value: inactiveCustomers.length - neverPurchased },
    { label: "Nunca compraram", value: neverPurchased },
  ]

  const financialCards = [
    {
      title: `Receita (${financialMonths}m)`,
      value: formatBRL(totalReceitaPeriodo),
      icon: TrendingUp,
      accent: "green" as const,
    },
    {
      title: `Despesas (${financialMonths}m)`,
      value: formatBRL(totalDespesasPeriodo),
      icon: TrendingDown,
      accent: "pink" as const,
    },
    {
      title: `Saldo (${financialMonths}m)`,
      value: formatBRL(totalReceitaPeriodo - totalDespesasPeriodo),
      icon: Wallet,
      accent: "yellow" as const,
    },
  ]

  const stockCards = [
    {
      title: "Valor de Custo do Estoque",
      value: formatBRL(products.reduce((sum, p) => sum + investimentoEstoque(p), 0)),
      icon: Wallet,
      accent: "aqua" as const,
    },
    {
      title: "Valor de Venda do Estoque",
      value: formatBRL(products.reduce((sum, p) => sum + valorEstoque(p), 0)),
      icon: Wallet,
      accent: "aqua" as const,
    },
    {
      title: "Produtos com Estoque Baixo",
      value: products.filter(temEstoqueBaixo).length,
      icon: AlertTriangle,
      accent: "yellow" as const,
    },
    {
      title: "Produtos sem Estoque",
      value: products.filter(semEstoque).length,
      icon: PackageX,
      accent: "pink" as const,
    },
  ]

  const paradosCount = filteredLifespan.filter((r) => r.status === "parado").length

  return (
    <div className="space-y-6">
      <PageHeader title="Relatórios" description="Planejamento de coleções, vendas, estoque e financeiro" />

      <Tabs defaultValue="planejamento" className="min-w-0">
        <div className="max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="planejamento">Planejamento de Coleções</TabsTrigger>
            <TabsTrigger value="financeiro">💰 Financeiro</TabsTrigger>
            <TabsTrigger value="estoque">📦 Estoque</TabsTrigger>
            <TabsTrigger value="ciclo-vida">⏳ Ciclo de Vida dos Produtos</TabsTrigger>
            <TabsTrigger value="promocoes">🏷️ Vendas e Promoções</TabsTrigger>
            <TabsTrigger value="clientes">Clientes</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="planejamento">
          <CollectionPlanning products={products} sales={sales} />
        </TabsContent>

        <TabsContent value="financeiro" className="space-y-4">
          <OutstandingBalances />
          <div className="flex items-center justify-end">
            <Select value={String(financialMonths)} onValueChange={(v) => setFinancialMonths(Number(v))}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Período" />
              </SelectTrigger>
              <SelectContent>
                {MONTH_OPTIONS.map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    Últimos {m} meses
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <KpiCardGrid cards={financialCards} />
          <div className="h-72 rounded-xl border border-border bg-card p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financialSeries}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="mes" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip formatter={(value) => formatBRL(Number(value))} />
                <Legend />
                <Bar dataKey="receita" name="Receita" fill="var(--brand-green)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="despesas" name="Despesas" fill="var(--brand-pink)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </TabsContent>

        <TabsContent value="estoque" className="space-y-4">
          <KpiCardGrid cards={stockCards} />
          <div className="flex items-center justify-end">
            <Select value={stockCategoria} onValueChange={setStockCategoria}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todas as categorias</SelectItem>
                {categoriaStock.map((c) => (
                  <SelectItem key={c.categoria} value={c.categoria}>
                    {c.categoria}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <ReportBarChart title="Peças em estoque por categoria" data={stockChart} />
          <div className="rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Categoria</TableHead>
                  <TableHead className="text-right">Peças</TableHead>
                  <TableHead className="text-right">Valor de Custo</TableHead>
                  <TableHead className="text-right">Valor de Venda</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCategoriaStock.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground">
                      Nenhum produto cadastrado.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredCategoriaStock.map((row) => (
                    <TableRow key={row.categoria}>
                      <TableCell className="font-medium text-foreground">{row.categoria}</TableCell>
                      <TableCell className="text-right">{row.quantidade}</TableCell>
                      <TableCell className="text-right">{formatBRL(row.valorCusto)}</TableCell>
                      <TableCell className="text-right">{formatBRL(row.valorVenda)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="ciclo-vida" className="space-y-4">
          <ReportDimensions rows={lifespan.map((row) => ({ ...row, tamanho: row.tamanho ?? "—" }))} value={stockDimensions} onChange={setStockDimensions} />
          {paradosCount > 0 && (
            <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{paradosCount}</span>{" "}
              {paradosCount === 1 ? "tamanho parado" : "tamanhos parados"} — sem vendas há mais de 60
              dias.
            </p>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input
              placeholder="Buscar por produto, categoria ou marca..."
              value={lifespanSearch}
              onChange={(e) => setLifespanSearch(e.target.value)}
              className="sm:max-w-xs"
            />
            <Select value={lifespanStatus} onValueChange={(v) => setLifespanStatus(v as typeof lifespanStatus)}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Status de giro" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os status</SelectItem>
                <SelectItem value="girando">Girando Bem</SelectItem>
                <SelectItem value="lento">Giro Lento</SelectItem>
                <SelectItem value="parado">Parado</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <ReportBarChart title="Registros de produto e tamanho por status de giro" data={lifecycleChart} />
          <Button type="button" variant="outline" disabled={!filteredLifespan.length} onClick={() => downloadReport("giro-de-estoque.csv", [
            ["Produto", "Categoria", "Marca", "Tamanho", "Gênero", "Dias em estoque", "Estoque atual", "Vendidos", "Última venda", "Status"],
            ...filteredLifespan.map((row) => [row.nome, row.categoria, row.marca, row.tamanho ?? "", productGenderLabel[row.genero],
              row.diasEmEstoque, row.quantidadeAtual, row.quantidadeVendida, row.ultimaVenda ?? "", giroStatusLabel[row.status]]),
          ])}>Baixar CSV de estoque</Button>
          <div className="rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produto</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Marca</TableHead>
                  <TableHead>Tamanho</TableHead>
                  <TableHead>Gênero</TableHead>
                  <TableHead className="text-right">Dias em Estoque</TableHead>
                  <TableHead className="text-right">Estoque Atual</TableHead>
                  <TableHead className="text-right">Vendidos</TableHead>
                  <TableHead>Última Venda</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLifespan.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center text-muted-foreground">
                      <Package className="mx-auto mb-1 size-5" />
                      Nenhum produto encontrado.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLifespan.map((row) => (
                    <TableRow key={JSON.stringify([row.productId, row.tamanho])}>
                      <TableCell className="font-medium text-foreground">{row.nome}</TableCell>
                      <TableCell className="text-muted-foreground">{row.categoria}</TableCell>
                      <TableCell className="text-muted-foreground">{row.marca}</TableCell>
                      <TableCell>{row.tamanho}</TableCell>
                      <TableCell>{productGenderLabel[row.genero]}</TableCell>
                      <TableCell className="text-right">{row.diasEmEstoque}</TableCell>
                      <TableCell className="text-right">{row.quantidadeAtual}</TableCell>
                      <TableCell className="text-right">{row.quantidadeVendida}</TableCell>
                      <TableCell className="text-muted-foreground">{row.ultimaVenda ?? "—"}</TableCell>
                      <TableCell>
                        <Badge className={giroBadgeClass[row.status]}>
                          {giroStatusLabel[row.status]}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="promocoes" className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-sm">De<Input type="date" value={salesFrom} onChange={(event) => setSalesFrom(event.target.value)} /></label>
            <label className="space-y-1 text-sm">Até<Input type="date" value={salesTo} onChange={(event) => setSalesTo(event.target.value)} /></label>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input type="checkbox" checked={onlyPromotions} onChange={(event) => setOnlyPromotions(event.target.checked)} />
              Somente itens vendidos em promoção
            </label>
          </div>
          <ReportDimensions rows={promoSales} value={salesDimensions} onChange={setSalesDimensions} />
          <Input
            placeholder="Buscar por produto ou cliente..."
            value={promoSearch}
            onChange={(e) => setPromoSearch(e.target.value)}
            className="sm:max-w-xs"
          />
          <ReportBarChart title="Valor das vendas por mês" data={salesChart} currency />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              {filteredPromoSales.reduce((sum, row) => sum + row.quantidade, 0)} peça(s) · {formatBRL(filteredPromoSales.reduce((sum, row) => sum + row.total, 0))}
            </p>
            <Button type="button" variant="outline" disabled={!filteredPromoSales.length} onClick={() => downloadReport("vendas-e-promocoes.csv", [
              ["Data", "Produto", "Marca", "Tamanho", "Gênero", "Cliente", "Quantidade", "Em promoção", "Preço vendido", "Total"],
              ...filteredPromoSales.map((row) => [row.data, row.productNome, row.marca, row.tamanho, productGenderLabel[row.genero],
                row.clienteNome, row.quantidade, row.emPromocao ? "Sim" : "Não", row.precoVendido.toFixed(2).replace(".", ","), row.total.toFixed(2).replace(".", ",")]),
            ])}>Baixar CSV de vendas</Button>
          </div>
          <div className="rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Produto</TableHead>
                  <TableHead>Marca</TableHead>
                  <TableHead>Tamanho</TableHead>
                  <TableHead>Gênero</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead className="text-right">Qtd.</TableHead>
                  <TableHead className="text-right">Preço de tabela atual</TableHead>
                  <TableHead className="text-right">Preço Vendido</TableHead>
                  <TableHead className="text-right">Diferença para tabela atual</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPromoSales.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center text-muted-foreground">
                      Nenhuma venda encontrada para os filtros selecionados.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredPromoSales.map((row) => (
                    <TableRow key={row.saleId}>
                      <TableCell className="text-muted-foreground">{row.data}</TableCell>
                      <TableCell className="font-medium text-foreground">{row.productNome}</TableCell>
                      <TableCell>{row.marca}</TableCell>
                      <TableCell>{row.tamanho}</TableCell>
                      <TableCell>{productGenderLabel[row.genero]}</TableCell>
                      <TableCell className="text-muted-foreground">{row.clienteNome}</TableCell>
                      <TableCell className="text-right">{row.quantidade}</TableCell>
                      <TableCell className="text-right text-muted-foreground line-through">
                        {formatBRL(row.precoOriginal)}
                      </TableCell>
                      <TableCell className="text-right font-medium">{formatBRL(row.precoVendido)}</TableCell>
                      <TableCell className="text-right">
                        {row.emPromocao ? <Badge className="bg-brand-pink text-foreground">{Math.max(0, row.descontoPercentual).toFixed(0)}%</Badge> : "—"}
                      </TableCell>
                      <TableCell className="text-right font-medium">{formatBRL(row.total)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
        <TabsContent value="clientes" className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Clientes sem compras nos últimos 30 dias</h2>
            <p className="text-sm text-muted-foreground">{inactiveCustomers.length} cliente(s). Inclui cadastros com mais de 30 dias que ainda não compraram.</p>
          </div>
          <ReportBarChart title="Histórico dos clientes sem compras recentes" data={customersChart} />
          {inactiveCustomers.length === 0 ? (
            <p className="rounded-lg border p-4 text-sm text-muted-foreground">Nenhum cliente encontrado para esse período.</p>
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead>WhatsApp</TableHead>
                    <TableHead>Última compra</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inactiveCustomers.map(({ customer, lastPurchase }) => (
                    <TableRow key={customer.id}>
                      <TableCell className="font-medium">
                        <Link className="underline" to={`/clientes/${customer.id}`}>{customer.nomeCompleto}</Link>
                      </TableCell>
                      <TableCell>{customer.whatsapp || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">{lastPurchase ? formatCustomerDate(lastPurchase) : "Nunca comprou"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
