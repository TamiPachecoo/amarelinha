import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Customer } from "@/features/customers/types"
import type { DeliveryAddress, SavedDeliveryAddress } from "@/features/deliveries/types"
import { supabase } from "@/services/supabase"

const empty: DeliveryAddress = { label: "", address: "", preferredTime: "" }

export function profileAddress(customer: Customer): DeliveryAddress | null {
  const address = customer.endereco
  if (!address?.logradouro?.trim() || !address.cidade?.trim()) return null
  return {
    label: "Endereço do cadastro",
    address: [address.logradouro, address.numero, address.complemento, address.bairro, address.cidade, address.estado, address.cep].filter(Boolean).join(", "),
    preferredTime: "",
  }
}

export function DeliveryAddressFields({ customer, onSelect }: {
  customer: Customer
  onSelect?: (address: DeliveryAddress | null) => void
}) {
  const [saved, setSaved] = useState<SavedDeliveryAddress[]>([])
  const [selected, setSelected] = useState(profileAddress(customer) ? "profile" : "")
  const [draft, setDraft] = useState(empty)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const profile = profileAddress(customer)

  useEffect(() => {
    let active = true
    void supabase.from("customer_delivery_addresses").select("id,label,address,preferred_time")
      .eq("customer_id", customer.id).order("created_at").then(({ data, error }) => {
        if (!active) return
        if (error) {
          setError("Não foi possível carregar os endereços de entrega.")
          return
        }
        setSaved((data ?? []).map((row) => ({ id: row.id, label: row.label, address: row.address, preferredTime: row.preferred_time })))
      })
    return () => { active = false }
  }, [customer.id])

  const address = selected === "profile" ? profile : saved.find((item) => item.id === selected)
  const choices = [...(profile ? [{ ...profile, id: "profile" }] : []), ...saved]

  async function saveAddress() {
    const value = { label: draft.label.trim(), address: draft.address.trim(), preferredTime: draft.preferredTime.trim() }
    if (!value.label || !value.address) return
    setBusy(true)
    setError("")
    const { data, error } = await supabase.from("customer_delivery_addresses").insert({
      customer_id: customer.id, label: value.label, address: value.address, preferred_time: value.preferredTime,
    }).select("id").single()
    setBusy(false)
    if (error) {
      setError("Não foi possível guardar o endereço. Tente novamente.")
      return
    }
    const item = { ...value, id: data.id }
    setSaved((current) => [...current, item])
    setSelected(item.id)
    onSelect?.(value)
    setDraft(empty)
    setAdding(false)
  }

  return (
    <div className="space-y-3">
      {onSelect ? (
        <>
          <label className="block space-y-1 text-sm">
            <span>Endereço de entrega</span>
            <select className="w-full rounded-md border border-input bg-background px-3 py-2" value={selected}
              onChange={(event) => {
                const id = event.target.value
                setSelected(id)
                onSelect(choices.find((item) => item.id === id) ?? null)
              }}>
              <option value="">Selecione um endereço</option>
              {choices.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {address && <p className="text-sm text-muted-foreground">{address.address}</p>}
          {address && <label className="block space-y-1 text-sm">Horário preferido desta entrega
            <Input key={selected} defaultValue={address.preferredTime} maxLength={120} placeholder="Ex.: 14h–17h"
              onChange={(event) => onSelect({ ...address, preferredTime: event.target.value })} />
          </label>}
        </>
      ) : (
        <ul className="space-y-2 text-sm">
          {choices.map((item) => <li key={item.id}><strong>{item.label}</strong> · {item.address}
            {item.preferredTime && <span> · {item.preferredTime}</span>}
          </li>)}
        </ul>
      )}
      {adding ? (
        <div className="space-y-2 rounded-md border p-3">
          <label className="block space-y-1 text-sm">Nome do endereço
            <Input value={draft.label} maxLength={80} placeholder="Casa, trabalho ou família" onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
          </label>
          <label className="block space-y-1 text-sm">Endereço completo
            <Input value={draft.address} maxLength={400} placeholder="Rua, número, bairro, cidade, estado e CEP" onChange={(event) => setDraft({ ...draft, address: event.target.value })} />
          </label>
          <label className="block space-y-1 text-sm">Horário preferido
            <Input value={draft.preferredTime} maxLength={120} placeholder="Ex.: dias úteis, 14h–17h" onChange={(event) => setDraft({ ...draft, preferredTime: event.target.value })} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || !draft.label.trim() || !draft.address.trim()} onClick={() => void saveAddress()}>Guardar endereço</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAdding(false)}>Cancelar</Button>
          </div>
        </div>
      ) : <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>Adicionar endereço</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

export function DeliveryOption({ customer, delivery, onChange }: {
  customer: Customer | undefined
  delivery: DeliveryAddress | null | undefined
  onChange: (value: DeliveryAddress | null | undefined) => void
}) {
  if (!customer) return null
  return (
    <div className="space-y-3 rounded-md border p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={delivery !== undefined}
          onChange={(event) => onChange(event.target.checked ? profileAddress(customer) : undefined)} />
        Entrega
      </label>
      {delivery !== undefined && <DeliveryAddressFields customer={customer} onSelect={onChange} />}
    </div>
  )
}
