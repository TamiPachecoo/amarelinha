import type { DeliveryAddress } from "@/features/deliveries/types"
import { create } from "zustand"
import type { Sale } from "@/features/sales/types"
import type { SaleFormValues } from "@/features/sales/schemas/saleSchema"
import { useProductsStore } from "@/features/products/store/productsStore"
import { useMovementsStore } from "@/features/inventory/store/movementsStore"
import { fetchAllPages } from "@/lib/fetchAllPages"
import { supabase } from "@/services/supabase"

function fromRow(row: Record<string, unknown>): Sale {
  return {
    id: row.id as string,
    delivery: (row.delivery as DeliveryAddress | null) ?? undefined,
    clienteId: row.cliente_id as string,
    productId: row.product_id as string,
    variantId: row.variant_id as string,
    quantidade: row.quantidade as number,
    precoUnitario: Number(row.preco_unitario),
    total: Number(row.total),
    formaPagamento: row.forma_pagamento as Sale["formaPagamento"],
    data: row.data as string,
    malinhaId: (row.malinha_id as string) ?? undefined,
    emPromocao: (row.em_promocao as boolean | null) ?? false,
  }
}

function toRow(sale: Sale) {
  return {
    id: sale.id,
    ...(sale.delivery ? { delivery: sale.delivery } : {}),
    cliente_id: sale.clienteId,
    product_id: sale.productId,
    variant_id: sale.variantId,
    quantidade: sale.quantidade,
    preco_unitario: sale.precoUnitario,
    total: sale.total,
    forma_pagamento: sale.formaPagamento,
    data: sale.data,
    malinha_id: sale.malinhaId || null,
    em_promocao: sale.emPromocao,
  }
}

interface RegisterSaleInput extends SaleFormValues {
  precoUnitario: number
  delivery?: DeliveryAddress
}

interface RecordSaleWithoutStockChangeInput {
  clienteId: string
  productId: string
  variantId: string
  quantidade: number
  precoUnitario: number
  formaPagamento: Sale["formaPagamento"]
  malinhaId: string
  observacao?: string
}

function buildSale(input: {
  id?: string
  delivery?: DeliveryAddress
  clienteId: string
  productId: string
  variantId: string
  quantidade: number
  precoUnitario: number
  formaPagamento: Sale["formaPagamento"]
  malinhaId?: string
  emPromocao?: boolean
}): Sale {
  return {
    id: input.id ?? crypto.randomUUID(),
    delivery: input.delivery,
    clienteId: input.clienteId,
    productId: input.productId,
    variantId: input.variantId,
    quantidade: input.quantidade,
    precoUnitario: input.precoUnitario,
    total: input.precoUnitario * input.quantidade,
    formaPagamento: input.formaPagamento,
    data: new Date().toISOString().slice(0, 10),
    malinhaId: input.malinhaId,
    emPromocao: input.emPromocao ?? false,
  }
}

type SaleItemChanges = Pick<Sale, "variantId" | "quantidade" | "precoUnitario" | "emPromocao" | "clienteId" | "data" | "formaPagamento">

interface SalesState {
  sales: Sale[]
  fetchAll: () => Promise<void>
  registerSale: (input: RegisterSaleInput) => Promise<{ success: boolean; error?: string }>
  registerSales: (inputs: RegisterSaleInput[], delivery?: DeliveryAddress) => Promise<{ success: boolean; error?: string }>
  editSaleItem: (sale: Sale, changes: SaleItemChanges) => Promise<{ success: boolean; error?: string }>
  cancelSale: (saleId: string) => Promise<{ success: boolean; error?: string }>
  /** Usada pelo fechamento da Malinha Amarelinha: registra a venda sem
   *  mexer no estoque, porque a quantidade já saiu da loja no envio da
   *  malinha (ver `features/malinhas`). */
  recordSaleWithoutStockChange: (input: RecordSaleWithoutStockChangeInput) => Promise<{ success: boolean; error?: string }>
}

export const useSalesStore = create<SalesState>((set, get) => ({
  sales: [],
  fetchAll: async () => {
    const { data, error } = await fetchAllPages((from, to) => supabase.from("sales")
      .select("*")
      .order("data", { ascending: false })
      .order("id")
      .range(from, to))
    if (error) {
      console.error("Failed to fetch sales", error)
      return
    }
    set({ sales: (data ?? []).map(fromRow) })
  },
  registerSale: async (input) => {
    const sale = buildSale(input)

    // Try to insert the sale into Supabase first
    const { error: saleError } = await supabase
      .from("sales")
      .insert(toRow(sale))

    if (saleError) {
      console.error("Failed to insert sale", saleError)
      // Return user-friendly error message
      let errorMessage = "Não foi possível registrar a venda. Tente novamente."
      if (saleError.message?.includes("cliente_id")) {
        errorMessage = "Cliente inválido. Selecione um cliente válido."
      } else if (saleError.message?.includes("product_id") || saleError.message?.includes("variant_id")) {
        errorMessage = "Produto ou variante inválido. Selecione um produto válido."
      } else if (saleError.message?.includes("connection") || saleError.message?.includes("timeout")) {
        errorMessage = "Erro de conexão. Verifique sua internet e tente novamente."
      }
      return { success: false, error: errorMessage }
    }

    // Only update local state after Supabase confirms the sale
    set((state) => ({ sales: [sale, ...state.sales] }))

    // Only decrease inventory after sale is persisted
    useProductsStore.getState().adjustVariantQuantity(input.variantId, -input.quantidade)
    useMovementsStore.getState().addMovement({
      variantId: input.variantId,
      productId: input.productId,
      tipo: "venda",
      quantidade: -input.quantidade,
      observacao: `Venda registrada (${input.formaPagamento})`,
    })

    return { success: true }
  },
  registerSales: async (inputs, delivery) => {
    if (!inputs.length) return { success: false, error: "Adicione pelo menos um produto." }
    if (inputs.length === 1) return get().registerSale({ ...inputs[0], delivery })
    const groupPrefix = crypto.randomUUID().slice(0, 24)
    const sales = inputs.map((input, index) =>
      buildSale({
        ...input,
        delivery: index === 0 ? delivery : undefined,
        id: `${groupPrefix}${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`,
      })
    )
    const { error } = await supabase.from("sales").insert(sales.map(toRow))
    if (error) {
      console.error("Failed to insert sale items", error)
      return { success: false, error: "Não foi possível registrar os produtos. Tente novamente." }
    }
    set((state) => ({ sales: [...sales, ...state.sales] }))
    for (const input of inputs) {
      useProductsStore.getState().adjustVariantQuantity(input.variantId, -input.quantidade)
      useMovementsStore.getState().addMovement({
        variantId: input.variantId, productId: input.productId, tipo: "venda",
        quantidade: -input.quantidade,
        observacao: `Venda registrada (${input.formaPagamento})`,
      })
    }
    return { success: true }
  },
  editSaleItem: async (sale, changes) => {
    const { data, error } = await supabase.rpc("edit_sale_item", {
      p_sale_id: sale.id,
      p_expected_variant_id: sale.variantId,
      p_expected_quantity: sale.quantidade,
      p_expected_price: sale.precoUnitario,
      p_expected_promotion: sale.emPromocao,
      p_expected_customer_id: sale.clienteId,
      p_expected_date: sale.data.slice(0, 10),
      p_expected_payment: sale.formaPagamento,
      p_variant_id: changes.variantId,
      p_quantity: changes.quantidade,
      p_price: changes.precoUnitario,
      p_promotion: changes.emPromocao,
      p_customer_id: changes.clienteId,
      p_date: changes.data,
      p_payment: changes.formaPagamento,
    })
    if (error || !data?.length) {
      console.error("Não foi possível editar a venda", error)
      if (error?.code === "40001") {
        await get().fetchAll()
        return { success: false, error: "A venda mudou. Feche a edição e abra novamente." }
      }
      return { success: false, error: error?.code === "P0001" || error?.code === "22023"
        ? error.message
        : "Não foi possível salvar a edição. Verifique a conexão e tente novamente." }
    }
    const updated = new Map<string, Sale>((data as Record<string, unknown>[]).map((row) => {
      const item = fromRow(row)
      return [item.id, item]
    }))
    set((state) => ({
      sales: state.sales.map((item) => updated.get(item.id) ?? item).sort((a, b) => b.data.localeCompare(a.data)),
    }))
    await Promise.all([useProductsStore.getState().fetchAll(), useMovementsStore.getState().fetchAll()])
    return { success: true }
  },
  cancelSale: async (saleId) => {
    const { data, error } = await supabase.rpc("cancel_sale_group", { p_sale_id: saleId })
    if (error || !data?.length) {
      console.error("Não foi possível cancelar a venda", error)
      return { success: false, error: error?.code === "P0001"
        ? error.message
        : "Não foi possível cancelar a venda. Verifique a conexão e tente novamente." }
    }
    const ids = new Set<string>(data)
    set((state) => ({ sales: state.sales.filter((item) => !ids.has(item.id)) }))
    await Promise.all([useProductsStore.getState().fetchAll(), useMovementsStore.getState().fetchAll()])
    return { success: true }
  },
  recordSaleWithoutStockChange: async (input) => {
    const sale = buildSale(input)

    // Try to insert the sale into Supabase first
    const { error: saleError } = await supabase
      .from("sales")
      .insert(toRow(sale))

    if (saleError) {
      console.error("Failed to insert sale", saleError)
      return { success: false, error: "Não foi possível registrar a venda. Tente novamente." }
    }

    // Only update local state after Supabase confirms the sale
    set((state) => ({ sales: [sale, ...state.sales] }))

    // Record the movement (without stock change, since inventory was already adjusted on malinha creation)
    useMovementsStore.getState().addMovement({
      variantId: input.variantId,
      productId: input.productId,
      tipo: "venda",
      quantidade: -input.quantidade,
      observacao: input.observacao ?? `Venda via Malinha Amarelinha (${input.formaPagamento})`,
    })

    return { success: true }
  },
}))
