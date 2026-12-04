import { useState } from "react"

import { PageHeader } from "@/components/shared/PageHeader"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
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
  const stops = addresses.split("\n").map((address) => address.trim()).filter(Boolean)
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
            <span>Digite um endereço por linha, na ordem das entregas. Inclua bairro, cidade e complemento quando necessário.</span>
            <Textarea rows={5} value={addresses} onChange={(event) => setAddresses(event.target.value)} />
          </label>
          {stops.length > 0 && <p className="whitespace-pre-wrap break-words rounded-md border p-3 text-sm">{message}</p>}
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
