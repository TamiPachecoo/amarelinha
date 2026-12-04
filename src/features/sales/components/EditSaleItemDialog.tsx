import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useProductsStore } from "@/features/products/store/productsStore"
import { formatBRL } from "@/features/products/utils"
import { useSalesStore } from "@/features/sales/store/salesStore"
import { formaPagamentoLabel, type Sale } from "@/features/sales/types"
import { useCustomersStore } from "@/features/customers/store/customersStore"

export function EditSaleItemDialog({ sale, onClose, onSaved }: { sale: Sale; onClose: () => void; onSaved: () => void }) {
  const products = useProductsStore((state) => state.products)
  const customers = useCustomersStore((state) => state.customers)
  const editItem = useSalesStore((state) => state.editSaleItem)
  const [productId, setProductId] = useState(sale.productId)
  const [customerId, setCustomerId] = useState(sale.clienteId)
  const [date, setDate] = useState(sale.data.slice(0, 10))
  const [payment, setPayment] = useState(sale.formaPagamento)
  const [variantId, setVariantId] = useState(sale.variantId)
  const [quantity, setQuantity] = useState(String(sale.quantidade))
  const [price, setPrice] = useState(String(sale.precoUnitario))
  const [isPromo, setPromo] = useState(sale.emPromocao)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const selected = products.find((product) => product.id === productId)
  const variant = selected?.variants.find((item) => item.id === variantId)
  const available = (variant?.quantidade ?? 0) + (variantId === sale.variantId && variant ? sale.quantidade : 0)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const quantidade = Number(quantity)
    const precoUnitario = Number(price)
    if (!variant || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > available
      || !price || !Number.isFinite(precoUnitario) || precoUnitario < 0) {
      setError("Selecione uma variante e confira a quantidade disponível e o preço.")
      return
    }
    setSaving(true)
    setError("")
    const result = await editItem(sale, {
      variantId, quantidade, precoUnitario, emPromocao: isPromo,
      clienteId: customerId, data: date, formaPagamento: payment,
    })
    setSaving(false)
    if (result.success) onSaved()
    else setError(result.error ?? "Não foi possível editar a venda.")
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar item da venda</DialogTitle>
          <DialogDescription>Cliente, data e pagamento se aplicam a todos os itens da venda.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(event) => void save(event)}>
          <label className="block space-y-1 text-sm">
            Cliente
            <select required value={customerId} className="block w-full rounded-md border bg-background p-2" onChange={(event) => setCustomerId(event.target.value)}>
              {!customers.some((customer) => customer.id === customerId) && <option value={customerId}>Cliente da venda</option>}
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.nomeCompleto}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-sm">Data da venda<Input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label className="block space-y-1 text-sm">
              Pagamento
              <select value={payment} className="block w-full rounded-md border bg-background p-2" onChange={(event) => setPayment(event.target.value as Sale["formaPagamento"])}>
                {Object.entries(formaPagamentoLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            Produto
            <select required value={productId} className="block w-full rounded-md border bg-background p-2" onChange={(event) => {
              const newProduct = products.find((product) => product.id === event.target.value)
              setProductId(event.target.value)
              setVariantId("")
              if (newProduct) {
                setPromo(newProduct.emPromocao && newProduct.precoPromocional != null)
                setPrice(String((newProduct.emPromocao ? newProduct.precoPromocional : undefined) ?? newProduct.precoVenda))
              }
            }}>
              {!selected && <option value={productId}>Produto indisponível</option>}
              {products.filter((product) => product.id === sale.productId || product.variants.some((item) => item.quantidade > 0)).map((product) => (
                <option key={product.id} value={product.id}>{product.nome} · {product.sku}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            Variante
            <select required value={variantId} className="block w-full rounded-md border bg-background p-2" onChange={(event) => setVariantId(event.target.value)}>
              <option value="">Selecione uma variante</option>
              {selected?.variants.filter((item) => item.id === sale.variantId || item.quantidade > 0).map((item) => (
                <option key={item.id} value={item.id}>{item.cor} · {item.tamanho} · {item.sku}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">Quantidade (até {available})<Input type="number" min={1} max={available} required value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          <label className="block space-y-1 text-sm">Preço unitário (R$)<Input type="number" min={0} step="0.01" required value={price} onChange={(event) => setPrice(event.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPromo} onChange={(event) => setPromo(event.target.checked)} /> Item vendido em promoção</label>
          <p className="text-sm">Total do item: <strong>{formatBRL((Number(price) || 0) * (Number(quantity) || 0))}</strong></p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={saving}>{saving ? "Salvando…" : "Salvar alterações"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
