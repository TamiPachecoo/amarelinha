import { useState } from "react"

import { PageHeader } from "@/components/shared/PageHeader"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { useCustomersStore } from "@/features/customers/store/customersStore"
import { useMalinhasStore } from "@/features/malinhas/store/malinhasStore"
import { useSalesStore } from "@/features/sales/store/salesStore"
import { formatBRL } from "@/features/products/utils"

type Driver = { name: string; phone: string }
const driverStorageKey = "amarelinha.delivery.drivers"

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
  const [selectedStops, setSelectedStops] = useState<string[]>([])
  const [drivers, setDrivers] = useState(readDrivers)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [distance, setDistance] = useState("")
  const [rate, setRate] = useState("")
  const [addresses, setAddresses] = useState("")
  const [feedback, setFeedback] = useState("")

  const digits = phone.replace(/\D/g, "")
  const whatsapp = phone.trim().startsWith("+") || (digits.startsWith("55") && digits.length >= 12)
    ? digits
    : `55${digits}`
  const validPhone = phone.trim().startsWith("+")
    ? /^[1-9]\d{7,14}$/.test(whatsapp)
    : /^55[1-9]\d{9,10}$/.test(whatsapp)
  const km = Number(distance.replace(",", "."))
  const pricePerKm = Number(rate.replace(",", "."))
  const total = km * pricePerKm
  const hasEstimate = distance.trim() !== "" && rate.trim() !== "" && km > 0 && pricePerKm >= 0 && Number.isFinite(total)
  const queue = [
    ...sales.flatMap((sale) => sale.delivery && !sale.malinhaId ? [{ id: sale.id, customerId: sale.clienteId, source: "Venda", delivery: sale.delivery }] : []),
    ...malinhas.flatMap((malinha) => malinha.delivery && malinha.status !== "fechada" ? [{ id: malinha.id, customerId: malinha.clienteId, source: `Malinha ${malinha.numero}`, delivery: malinha.delivery }] : []),
  ].map((stop) => ({ ...stop, customer: customers.find((customer) => customer.id === stop.customerId)?.nomeCompleto ?? "Cliente" }))
  const queuedStops = selectedStops.flatMap((id) => queue.filter((stop) => stop.id === id))
  const manualStops = addresses.split("\n").map((address) => address.trim()).filter(Boolean)
  const routeAddresses = [...queuedStops.map((stop) => stop.delivery.address), ...manualStops]
  const stops = [...queuedStops.map(({ customer, delivery }) =>
    [customer, delivery.address, delivery.preferredTime && `Horário preferido: ${delivery.preferredTime}`].filter(Boolean).join(" · ")
  ), ...manualStops]
  const mapLinks = []
  // Google Maps supports up to three intermediate waypoints in mobile browsers.
  for (let start = 0; start < routeAddresses.length; start += 4) {
    const segment = routeAddresses.slice(start, start + 4)
    const params = new URLSearchParams({ api: "1", destination: segment[segment.length - 1], travelmode: "driving" })
    if (start > 0) params.set("origin", routeAddresses[start - 1])
    if (segment.length > 1) params.set("waypoints", segment.slice(0, -1).join("|"))
    mapLinks.push(`https://www.google.com/maps/dir/?${params.toString()}`)
  }
  const greeting = name.trim() ? `Olá, ${name.trim()}!` : "Olá!"
  const message = [`${greeting} Segue a rota de entregas da Amarelinha:`, ...stops.map((address, index) => `${index + 1}. ${address}`)].join("\n\n")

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
              <p className="text-sm text-muted-foreground">Selecione as paradas na ordem da rota.</p>
              <ul className="space-y-2">
                {queue.map((stop) => {
                  const index = selectedStops.indexOf(stop.id)
                  return (
                    <li key={stop.id} className="rounded-md border p-3">
                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" className="mt-1" checked={index >= 0}
                          onChange={(event) => {
                            const checked = event.target.checked
                            setSelectedStops((current) => checked ? [...current, stop.id] : current.filter((id) => id !== stop.id))
                          }} />
                        <span>
                          <strong>{index >= 0 ? `${index + 1}. ` : ""}{stop.customer} · {stop.source}</strong>
                          <span className="block">{stop.delivery.address}</span>
                          {stop.delivery.preferredTime && <span className="block text-muted-foreground">Horário preferido: {stop.delivery.preferredTime}</span>}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </>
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
            <label className="block space-y-1 text-sm">Distância total (km)<Input inputMode="decimal" value={distance} onChange={(event) => setDistance(event.target.value)} /></label>
            <label className="block space-y-1 text-sm">Preço por km (R$)<Input inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value)} /></label>
            <p aria-live="polite" className="font-semibold">{hasEstimate ? formatBRL(total) : "Informe a distância e o preço por km."}</p>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Paradas da rota</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <label className="block space-y-1 text-sm">
            <span>Endereços extras, um por linha. Eles entram depois das paradas selecionadas.</span>
            <Textarea rows={5} value={addresses} onChange={(event) => setAddresses(event.target.value)} />
          </label>
          {stops.length > 0 && <p className="whitespace-pre-wrap break-words rounded-md border p-3 text-sm">{message}</p>}
          {mapLinks.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {mapLinks.map((link, index) => (
                <Button key={index} asChild variant="outline">
                  <a href={link} target="_blank" rel="noopener noreferrer">{mapLinks.length === 1 ? "Abrir rota no Google Maps" : `Abrir trecho ${index + 1} no Google Maps`}</a>
                </Button>
              ))}
            </div>
          )}
          {validPhone && stops.length > 0 ? (
            <Button asChild>
              <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">Abrir no WhatsApp</a>
            </Button>
          ) : <p className="text-sm text-muted-foreground">Informe um WhatsApp válido e pelo menos uma parada para compartilhar.</p>}
        </CardContent>
      </Card>
    </div>
  )
}
