import { useEffect, useMemo, useState } from "react"

import { PageHeader } from "@/components/shared/PageHeader"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useCustomersStore } from "@/features/customers/store/customersStore"
import { useMalinhasStore } from "@/features/malinhas/store/malinhasStore"
import { useProductsStore } from "@/features/products/store/productsStore"
import { formatCustomerDate } from "@/features/customers/utils"
import { saleGroupKey } from "@/features/sales/types"
import { useSalesStore } from "@/features/sales/store/salesStore"
import { formatBRL } from "@/features/products/utils"
import { supabase } from "@/services/supabase"

type Driver = { name: string; phone: string }
const driverStorageKey = "amarelinha.delivery.drivers"
const pickupAddress = "Rua Ramon Pedra, 91, Central, CEP 35670-000"

function readDrivers(): Driver[] {
  try {
    return JSON.parse(localStorage.getItem(driverStorageKey) ?? "[]") as Driver[]
  } catch {
    return []
  }
}

export function DeliveriesPage() {
  const customers = useCustomersStore((state) => state.customers)
  const sales = useSalesStore((state) => state.sales)
  const malinhas = useMalinhasStore((state) => state.malinhas)
  const products = useProductsStore((state) => state.products)
  const [selectedStops, setSelectedStops] = useState<string[]>([])
  const [drivers, setDrivers] = useState(readDrivers)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [routeResult, setRouteResult] = useState<{ key: string; meters?: number; error?: string }>()
  const [retry, setRetry] = useState(0)
  const [rate, setRate] = useState("")
  const [feedback, setFeedback] = useState("")

  const digits = phone.replace(/\D/g, "")
  const whatsapp = phone.trim().startsWith("+") || (digits.startsWith("55") && digits.length >= 12)
    ? digits
    : `55${digits}`
  const validPhone = phone.trim().startsWith("+")
    ? /^[1-9]\d{7,14}$/.test(whatsapp)
    : /^55[1-9]\d{9,10}$/.test(whatsapp)
  const pricePerKm = Number(rate.replace(",", "."))
  const queue = useMemo(() => {
    const productById = new Map(products.map((product) => [product.id, product]))
    const customerById = new Map(customers.map((customer) => [customer.id, customer.nomeCompleto]))
    const itemsBySale = new Map<string, typeof sales>()
    function itemLabel(item: { productId: string; variantId: string; quantidade: number }) {
      const product = productById.get(item.productId)
      const variant = product?.variants.find((entry) => entry.id === item.variantId)
      const details = [variant?.cor, variant?.tamanho].filter(Boolean).join(" / ")
      return item.quantidade + " × " + (product?.nome ?? "Produto indisponível") + (details ? " (" + details + ")" : "")
    }
    for (const sale of sales) {
      if (sale.malinhaId) continue
      const key = saleGroupKey(sale.id)
      const group = itemsBySale.get(key) ?? []
      group.push(sale)
      itemsBySale.set(key, group)
    }
    return [
      ...Array.from(itemsBySale.values()).flatMap((items) => {
        const sale = items.find((item) => item.delivery)
        if (!sale?.delivery) return []
        const reference = saleGroupKey(sale.id).slice(0, 8).toUpperCase()
        const source = "Venda #" + reference + " · " + formatCustomerDate(sale.data)
        return [{ id: sale.id, customerId: sale.clienteId, source, delivery: sale.delivery, items: items.map(itemLabel) }]
      }),
      ...malinhas.flatMap((malinha) => malinha.delivery && malinha.status !== "fechada" ? [{
        id: malinha.id, customerId: malinha.clienteId, source: "Malinha " + malinha.numero, delivery: malinha.delivery, items: malinha.itens.map(itemLabel),
      }] : []),
    ].map((order) => ({ ...order, customer: customerById.get(order.customerId) ?? "Cliente" }))
  }, [customers, sales, malinhas, products])

  const queueById = new Map(queue.map((order) => [order.id, order]))
  const stopsByAddress = new Map<string, { address: string; number: number; orders: typeof queue }>()
  const stopNumberByOrder = new Map<string, number>()
  for (const id of selectedStops) {
    const order = queueById.get(id)
    if (!order) continue
    const address = order.delivery.address.trim()
    const key = address.replace(/\s+/g, " ").toLocaleLowerCase("pt-BR")
    const stop = stopsByAddress.get(key) ?? { address, number: stopsByAddress.size + 1, orders: [] }
    stop.orders.push(order)
    stopsByAddress.set(key, stop)
    stopNumberByOrder.set(id, stop.number)
  }

  const queuedStops = [...stopsByAddress.values()]
  const routeAddresses = queuedStops.map((stop) => stop.address)
  const routeKey = routeAddresses.length ? JSON.stringify(routeAddresses) : ""
  const currentResult = routeResult?.key === routeKey ? routeResult : undefined
  const km = currentResult?.meters === undefined ? undefined : currentResult.meters / 1000
  const estimate = km !== undefined && rate.trim() !== "" && pricePerKm >= 0 ? km * pricePerKm : undefined

  useEffect(() => {
    if (!routeKey) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await supabase.auth.getSession()
        if (controller.signal.aborted) return
        if (!data.session) {
          setRouteResult({ key: routeKey, error: "Entre novamente para calcular a distância." })
          return
        }
        const response = await fetch("/api/delivery-distance", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + data.session.access_token,
            "Content-Type": "application/json",
          },
          body: '{"addresses":' + routeKey + '}',
          signal: controller.signal,
        })
        const result = await response.json()
        if (controller.signal.aborted) return
        if (!response.ok || !Number.isFinite(result.distanceMeters)) {
          setRouteResult({ key: routeKey, error: result.error ?? "Não foi possível calcular a distância." })
          return
        }
        setRouteResult({ key: routeKey, meters: result.distanceMeters })
      } catch {
        if (!controller.signal.aborted) setRouteResult({ key: routeKey, error: "Não foi possível calcular a distância. Tente novamente." })
      }
    }, 450)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [routeKey, retry])
  const stops = queuedStops.map(({ address, orders }) => [
    address,
    ...orders.map(({ customer, source, delivery, items }) => [
      customer + " · " + source,
      delivery.preferredTime && "Horário preferido: " + delivery.preferredTime,
      ...items.map((item) => "• " + item),
    ].filter(Boolean).join("\n")),
  ].join("\n"))
  const mapLinks = []
  // Google Maps supports up to three intermediate waypoints in mobile browsers.
  for (let start = 0; start < routeAddresses.length; start += 4) {
    const segment = routeAddresses.slice(start, start + 4)
    const params = new URLSearchParams({ api: "1", destination: segment[segment.length - 1], travelmode: "driving" })
    params.set("origin", start === 0 ? pickupAddress : routeAddresses[start - 1])
    if (segment.length > 1) params.set("waypoints", segment.slice(0, -1).join("|"))
    mapLinks.push(`https://www.google.com/maps/dir/?${params.toString()}`)
  }
  const greeting = name.trim() ? `Olá, ${name.trim()}!` : "Olá!"
  const message = [`${greeting} Segue a rota de entregas da Amarelinha:`, `Retirada: ${pickupAddress}`, ...stops.map((address, index) => `${index + 1}. ${address}`)].join("\n\n")

  function saveDriver() {
    const updated = [...drivers.filter((driver) => driver.phone !== whatsapp), { name: name.trim(), phone: whatsapp }]
    try {
      localStorage.setItem(driverStorageKey, JSON.stringify(updated))
      setDrivers(updated)
      setFeedback("Contato guardado neste navegador.")
    } catch {
      setFeedback("Não foi possível guardar o contato neste navegador.")
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Entregas" description="Calcule o custo da rota e compartilhe a sequência de paradas com o motorista." />
      <Card>
        <CardHeader><CardTitle>Fila de entregas</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {queue.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma venda ou malinha marcada para entrega.</p> : (
            <>
              <p className="text-sm text-muted-foreground">Selecione os pedidos na ordem da rota. Pedidos no mesmo endereço ficam juntos na mesma parada.</p>
              <ul className="space-y-2">
                {queue.map((stop) => {
                  const stopNumber = stopNumberByOrder.get(stop.id)
                  return (
                    <li key={stop.id} className="rounded-md border p-3">
                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" className="mt-1" checked={stopNumber !== undefined}
                          onChange={(event) => {
                            const checked = event.target.checked
                            setSelectedStops((current) => checked ? [...current, stop.id] : current.filter((id) => id !== stop.id))
                          }} />
                        <span>
                          <strong>{stopNumber ? `Parada ${stopNumber} · ` : ""}{stop.customer} · {stop.source}</strong>
                          <span className="block">{stop.delivery.address}</span>
                          {stop.delivery.preferredTime && <span className="block text-muted-foreground">Horário preferido: {stop.delivery.preferredTime}</span>}
                        </span>
                      </label>
                      {stop.items.length > 0 ? (
                        <ul className="ml-6 mt-2 list-disc space-y-1 pl-4 text-sm">
                          {stop.items.map((item, index) => <li key={index}>{item}</li>)}
                        </ul>
                      ) : <p className="ml-6 mt-2 text-sm text-muted-foreground">Nenhum item cadastrado.</p>}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {stops.length > 0 && (
            <div className="space-y-3 border-t pt-3">
            <p className="whitespace-pre-wrap break-words rounded-md border p-3 text-sm">{message}</p>
            {mapLinks.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {mapLinks.map((link, index) => (
                  <Button key={index} asChild variant="outline">
                    <a href={link} target="_blank" rel="noopener noreferrer">{mapLinks.length === 1 ? "Abrir rota no Google Maps" : `Abrir trecho ${index + 1} no Google Maps`}</a>
                  </Button>
                ))}
              </div>
            )}
            {validPhone ? (
              <Button asChild>
                <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Abrir no WhatsApp</a>
              </Button>
            ) : <p className="text-sm text-muted-foreground">Informe o WhatsApp do motorista para compartilhar.</p>}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Motorista</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {drivers.length > 0 && (
              <label className="block space-y-1 text-sm">
                <span>Contatos guardados neste navegador</span>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2"
                  value={drivers.some((driver) => driver.phone === whatsapp) ? whatsapp : ""}
                  onChange={(event) => {
                    const driver = drivers.find((item) => item.phone === event.target.value)
                    setName(driver?.name ?? "")
                    setPhone(driver ? `+${driver.phone}` : "")
                    setFeedback("")
                  }}
                >
                  <option value="">Novo contato</option>
                  {drivers.map((driver) => <option key={driver.phone} value={driver.phone}>{driver.name}</option>)}
                </select>
              </label>
            )}
            <label className="block space-y-1 text-sm">Nome<Input value={name} maxLength={100} onChange={(event) => { setName(event.target.value); setFeedback("") }} /></label>
            <label className="block space-y-1 text-sm">WhatsApp<Input type="tel" value={phone} maxLength={30} placeholder="(31) 99999-9999" onChange={(event) => { setPhone(event.target.value); setFeedback("") }} /></label>
            <Button type="button" variant="outline" disabled={!name.trim() || !validPhone} onClick={saveDriver}>Guardar contato</Button>
            {feedback && <p role="status" className="text-sm">{feedback}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Custo estimado</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground"><strong>Retirada:</strong> {pickupAddress}</p>
            <div aria-live="polite" className="space-y-2 text-sm">
              <p>Distância da retirada à última entrega: <strong>
                {km !== undefined ? km.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " km"
                  : !routeKey ? "Selecione as entregas."
                  : currentResult?.error ? "Indisponível" : "Calculando…"}
              </strong></p>
              {currentResult?.error && (
                <>
                  <p role="alert" className="text-destructive">{currentResult.error}</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => { setRouteResult(undefined); setRetry((value) => value + 1) }}>Tentar novamente</Button>
                </>
              )}
            </div>
            <label className="block space-y-1 text-sm">Preço por km (R$)<Input inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} /></label>
            <p aria-live="polite" className="font-semibold">{estimate !== undefined && Number.isFinite(estimate) ? formatBRL(estimate) : "O custo será exibido com a distância e o preço por km."}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
