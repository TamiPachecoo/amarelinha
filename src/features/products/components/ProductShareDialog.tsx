import { useState } from "react"
import { jsPDF } from "jspdf"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCustomersStore } from "@/features/customers/store/customersStore"
import type { Product } from "@/features/products/types"
import { formatBRL } from "@/features/products/utils"

function sellingPrice(product: Product) {
  return (product.emPromocao ? product.precoPromocional : undefined) ?? product.precoVenda
}

async function buildCatalog(products: Product[]): Promise<File> {
  const pdf = new jsPDF({ unit: "mm", format: "a4" })
  const columns = 2
  const rows = 3
  const pageSize = columns * rows
  const margin = 12
  const gap = 5
  const padding = 4
  const cardWidth = (pdf.internal.pageSize.getWidth() - margin * 2 - gap * (columns - 1)) / columns
  const cardHeight = (pdf.internal.pageSize.getHeight() - margin * 2 - gap * (rows - 1)) / rows
  const contentWidth = cardWidth - padding * 2
  const photoHeight = cardHeight - 23

  for (const [index, product] of products.entries()) {
    const slot = index % pageSize
    if (index > 0 && slot === 0) pdf.addPage()

    const x = margin + (slot % columns) * (cardWidth + gap)
    const y = margin + Math.floor(slot / columns) * (cardHeight + gap)
    const titleY = y + photoHeight + 8
    pdf.setDrawColor(225).roundedRect(x, y, cardWidth, cardHeight, 2, 2)

    pdf.setFontSize(11)
    let title = pdf.splitTextToSize(product.nome, contentWidth) as string[]
    if (title.length > 2) {
      pdf.setFontSize(9)
      title = pdf.splitTextToSize(product.nome, contentWidth) as string[]
    }
    if (title.length > 2) {
      let lastLine = title[1].trimEnd()
      while (pdf.getTextWidth(lastLine + "...") > contentWidth) lastLine = lastLine.slice(0, -1)
      title = [title[0], lastLine + "..."]
    }
    pdf.text(title, x + padding, titleY)
    pdf.setFontSize(11).text(formatBRL(sellingPrice(product)).replace(/\u00a0/g, " "), x + padding, y + cardHeight - padding)

    if (!product.foto) {
      pdf.setFontSize(10).text("Produto sem foto", x + cardWidth / 2, y + padding + photoHeight / 2, { align: "center" })
      continue
    }

    const response = await fetch(product.foto)
    if (!response.ok) throw new Error("Foto indisponível")
    const bitmap = await createImageBitmap(await response.blob())
    try {
      const canvas = document.createElement("canvas")
      const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext("2d")
      if (!context) throw new Error("Não foi possível preparar a foto")
      context.fillStyle = "white"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const fit = Math.min(contentWidth / canvas.width, photoHeight / canvas.height)
      const width = canvas.width * fit
      const height = canvas.height * fit
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.85), "JPEG", x + (cardWidth - width) / 2, y + padding + (photoHeight - height) / 2, width, height)
    } finally {
      bitmap.close()
    }
  }
  return new File([pdf.output("blob")], "Amarelinha-produtos.pdf", { type: "application/pdf" })
}

export function ProductShareDialog({ products, onClose }: { products: Product[]; onClose: () => void }) {
  const customers = useCustomersStore((state) => state.customers)
  const [phone, setPhone] = useState("")
  const [file, setFile] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const digits = phone.replace(/\D/g, "")
  const whatsapp = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
  const validPhone = /^55\d{10,11}$/.test(whatsapp) || (phone.startsWith("+") && /^[1-9]\d{7,14}$/.test(digits))
  const canShare = file && navigator.canShare?.({ files: [file] })

  async function prepare() {
    setBusy(true)
    setError("")
    try {
      setFile(await buildCatalog(products))
    } catch {
      setError("Não foi possível carregar todas as fotos. Atualize a página e tente novamente.")
    } finally {
      setBusy(false)
    }
  }

  async function share() {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: "Produtos Amarelinha" })
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setError("Não foi possível compartilhar. Baixe o catálogo e anexe o arquivo no WhatsApp.")
      }
    }
  }

  function download() {
    if (!file) return
    const url = URL.createObjectURL(file)
    const link = document.createElement("a")
    link.href = url
    link.download = file.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Compartilhar produtos</DialogTitle>
          <DialogDescription>{products.length} produto(s) com fotos disponíveis e preços de venda em um PDF.</DialogDescription>
        </DialogHeader>
        <ul className="max-h-36 space-y-1 overflow-y-auto text-sm">
          {products.map((product) => (
            <li key={product.id}>{product.nome} · {formatBRL(sellingPrice(product))}{!product.foto && " · Sem foto"}</li>
          ))}
        </ul>
        <label className="space-y-2 text-sm">
          Cliente cadastrado
          <select className="block w-full rounded-md border bg-background px-2 py-2" defaultValue="" onChange={(event) => setPhone(customers.find((customer) => customer.id === event.target.value)?.whatsapp ?? "")}>
            <option value="">Escolher cliente</option>
            {customers.filter((customer) => customer.whatsapp).map((customer) => (
              <option key={customer.id} value={customer.id}>{customer.nomeCompleto}</option>
            ))}
          </select>
        </label>
        <label className="space-y-2 text-sm">
          Número do WhatsApp
          <Input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="DDD + número ou +código do país" />
        </label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {file ? (
          <>
            <p className="text-sm text-muted-foreground">
              {canShare ? "Ao compartilhar o PDF, escolha WhatsApp e selecione o cliente." : "Baixe o PDF e anexe-o à conversa no WhatsApp."}
            </p>
            <div className="flex flex-wrap gap-2">
              {canShare && <Button type="button" onClick={() => void share()}>Compartilhar PDF</Button>}
              <Button type="button" variant="outline" onClick={download}>Baixar PDF</Button>
              {validPhone && (
                <Button asChild variant="outline">
                  <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent("Olá! Segue a seleção de produtos da Amarelinha.")}`} target="_blank" rel="noopener noreferrer">Abrir conversa</a>
                </Button>
              )}
            </div>
          </>
        ) : <Button type="button" disabled={busy} onClick={() => void prepare()}>{busy ? "Preparando…" : "Preparar catálogo"}</Button>}
      </DialogContent>
    </Dialog>
  )
}
