import { create } from "zustand"
import type { Product, ProductGender, ProductSource, ProductVariant } from "@/features/products/types"
import { fetchAllPages } from "@/lib/fetchAllPages"
import { supabase } from "@/services/supabase"
import {
  createProductImageUrlMap,
  isLegacyProductImage,
  uploadProductImage,
} from "@/services/productImageStorage"

const PRODUCT_COLUMNS = [
  "id",
  "nome",
  "sku",
  "categoria",
  "marca",
  "genero",
  "preco_venda",
  "status",
  "foto_url",
  "origem",
  "created_at",
  "em_promocao",
  "preco_promocional",
].join(",")

let legacyMigrationPromise: Promise<void> | null = null

function migrateLegacyProductImages(
  onMigrated: (productId: string, signedUrl: string) => void
): Promise<void> {
  if (legacyMigrationPromise) return legacyMigrationPromise

  legacyMigrationPromise = (async () => {
    while (typeof navigator === "undefined" || navigator.onLine) {
      // Small batches prevent the original ~60 MB payload from being downloaded at once.
      const { data, error } = await supabase
        .from("products")
        .select("id,foto")
        .is("foto_url", null)
        .like("foto", "data:image/%")
        .order("id")
        .limit(5)

      if (error) {
        console.error("Failed to read legacy product images", error)
        return
      }
      if (!data?.length) return

      for (const row of data) {
        if (!isLegacyProductImage(row.foto)) continue
        try {
          const path = await uploadProductImage(row.id, row.foto)
          const { error: updateError } = await supabase
            .from("products")
            .update({ foto_url: path })
            .eq("id", row.id)
            .is("foto_url", null)
          if (updateError) throw updateError

          const imageUrls = await createProductImageUrlMap([path])
          const signedUrl = imageUrls.get(path)
          if (signedUrl) onMigrated(row.id, signedUrl)
        } catch (migrationError) {
          console.error(`Failed to migrate product image ${row.id}`, migrationError)
          return
        }
      }
    }
  })().finally(() => {
    legacyMigrationPromise = null
  })

  return legacyMigrationPromise
}

export interface NewProductInput {
  nome: string
  sku: string
  categoria: string
  marca: string
  genero?: ProductGender
  precoVenda: number
  custo?: number
  cor: string
  tamanho: string
  localizacaoId: string
  quantidade: number
  estoqueMinimo: number
  foto?: string
}

export interface UpdateProductInput {
  nome: string
  sku: string
  categoria: string
  marca: string
  genero?: ProductGender
  precoVenda: number
  custo: number
  cor: string
  tamanho: string
  localizacaoId: string
  quantidade: number
  estoqueMinimo: number
  foto?: string
}

export interface ReceivingProductInput {
  nome: string
  sku: string
  categoria: string
  marca: string
  precoVenda: number
  cor: string
  tamanho: string
  localizacaoId: string
  quantidadeRecebida: number
  custoUnitario: number
  purchaseOrderItemId: string
  foto?: string
  origem: ProductSource
}

function variantFromRow(row: Record<string, unknown>): ProductVariant {
  return {
    id: row.id as string,
    productId: row.product_id as string,
    cor: row.cor as string,
    tamanho: row.tamanho as string,
    sku: row.sku as string,
    codigoBarras: (row.codigo_barras as string) ?? undefined,
    localizacaoId: row.localizacao_id as string,
    quantidade: row.quantidade as number,
    estoqueMinimo: row.estoque_minimo as number,
    custo: Number(row.custo),
    purchaseOrderItemId: (row.purchase_order_item_id as string) ?? undefined,
  }
}

function variantToRow(variant: ProductVariant, productIdOverride?: string) {
  return {
    id: variant.id,
    product_id: productIdOverride ?? variant.productId,
    cor: variant.cor,
    tamanho: variant.tamanho,
    sku: variant.sku,
    codigo_barras: variant.codigoBarras || null,
    localizacao_id: variant.localizacaoId,
    quantidade: variant.quantidade,
    estoque_minimo: variant.estoqueMinimo,
    custo: variant.custo,
    purchase_order_item_id: variant.purchaseOrderItemId || null,
  }
}

function productFromRow(
  row: Record<string, unknown>,
  imageUrls: Map<string, string> = new Map()
): Omit<Product, "variants"> {
  const imagePath = (row.foto_url as string) ?? ""
  return {
    id: row.id as string,
    nome: row.nome as string,
    sku: row.sku as string,
    categoria: row.categoria as string,
    marca: row.marca as string,
    genero: (row.genero as ProductGender | undefined) ?? "nao_informado",
    precoVenda: Number(row.preco_venda),
    status: row.status as Product["status"],
    foto: imageUrls.get(imagePath) ?? (row.foto as string) ?? undefined,
    origem: row.origem as ProductSource,
    createdAt: row.created_at as string,
    emPromocao: row.em_promocao as boolean,
    precoPromocional: row.preco_promocional != null ? Number(row.preco_promocional) : undefined,
  }
}

function productToRow(product: Product) {
  return {
    id: product.id,
    nome: product.nome,
    sku: product.sku,
    categoria: product.categoria,
    marca: product.marca,
    genero: product.genero,
    preco_venda: product.precoVenda,
    status: product.status,
    foto: product.foto || null,
    origem: product.origem,
    created_at: product.createdAt,
    em_promocao: product.emPromocao,
    preco_promocional: product.precoPromocional ?? null,
  }
}

function makeProduct(
  input: NewProductInput & {
    id?: string
    variantId?: string
    createdAt?: string
    custo?: number
    purchaseOrderItemId?: string
    foto?: string
    origem?: ProductSource
  }
): Product {
  const productId = input.id ?? crypto.randomUUID()
  const createdAt = input.createdAt ?? new Date().toISOString()
  const variant: ProductVariant = {
    id: input.variantId ?? crypto.randomUUID(),
    productId,
    cor: input.cor,
    tamanho: input.tamanho,
    sku: input.sku,
    localizacaoId: input.localizacaoId,
    quantidade: input.quantidade,
    estoqueMinimo: input.estoqueMinimo,
    custo: input.custo ?? 0,
    purchaseOrderItemId: input.purchaseOrderItemId,
  }

  return {
    id: productId,
    nome: input.nome,
    sku: input.sku,
    categoria: input.categoria,
    marca: input.marca,
    genero: input.genero ?? "nao_informado",
    precoVenda: input.precoVenda,
    status: "ativo",
    foto: input.foto,
    origem: input.origem ?? { tipo: "manual", importadoEm: createdAt },
    variants: [variant],
    createdAt,
    emPromocao: false,
    precoPromocional: undefined,
  }
}

function formatSupabaseError(error: {
  message?: string
  code?: string
  details?: string
}): string {
  // Map common Supabase error codes to user-friendly Portuguese messages
  const message = error.message || error.details || ""

  if (error.code === "PGRST116") {
    return "Nenhuma linha foi retornada. Verifique as informações do produto e tente novamente."
  }
  if (message.includes("localizacao_id") || message.includes("localization")) {
    return "A localização selecionada não existe. Selecione uma localização válida."
  }
  if (message.includes("unique violation") || message.includes("duplicate")) {
    return "Este SKU já existe no sistema. Use um SKU diferente."
  }
  if (message.includes("foreign key")) {
    return "Uma referência obrigatória está faltando (localização). Verifique os dados."
  }
  if (message.includes("not null") || message.includes("null")) {
    return `Campo obrigatório não preenchido: ${message}`
  }
  if (message.includes("connection") || message.includes("timeout")) {
    return "Erro de conexão com o servidor. Verifique sua internet e tente novamente."
  }

  // Return the actual error message if we can't identify it
  return `Erro ao salvar: ${message}`
}

async function persistProduct(product: Product): Promise<{ success: boolean; error?: string }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { success: false, error: "Você está offline. Verifique a conexão e tente novamente." }
  }

  let imagePath: string | null = null
  if (isLegacyProductImage(product.foto)) {
    try {
      imagePath = await uploadProductImage(product.id, product.foto)
    } catch (error) {
      console.error("Failed to upload product image", error)
      return { success: false, error: "Não foi possível enviar a foto do produto. Tente novamente." }
    }
  }

  const productRow = productToRow(product) as ReturnType<typeof productToRow> & { foto_url?: string | null }
  // New uploads go directly to Storage. The legacy Base64 column is retained only as rollback data.
  productRow.foto = isLegacyProductImage(product.foto) ? null : productRow.foto
  productRow.foto_url = imagePath

  const { error: productError } = await supabase
    .from("products")
    .insert(productRow)

  if (productError) {
    console.error("Failed to insert product", productError)
    return {
      success: false,
      error: formatSupabaseError(productError),
    }
  }

  const { error: variantsError } = await supabase
    .from("product_variants")
    .insert(product.variants.map((variant) => variantToRow(variant, product.id)))

  if (variantsError) {
    console.error("Failed to insert product variants", variantsError)
    await supabase.from("products").delete().eq("id", product.id)
    return {
      success: false,
      error: `Erro ao salvar variante: ${variantsError.message || variantsError.details || "Tente novamente."}`,
    }
  }

  return { success: true }
}

interface ProductsState {
  products: Product[]
  fetchAll: () => Promise<void>
  addProduct: (input: NewProductInput) => Promise<{ success: boolean; error?: string }>
  updateProduct: (id: string, input: UpdateProductInput) => Promise<{ success: boolean; error?: string }>
  setProductGender: (ids: string[], gender: ProductGender) => Promise<string[]>
  setProductPhoto: (id: string, foto?: string) => void
  adjustVariantQuantity: (variantId: string, delta: number) => void
  receiveVariant: (
    variantId: string,
    quantidade: number,
    custoUnitario: number,
    localizacaoId: string
  ) => void
  createFromReceiving: (input: ReceivingProductInput) => { productId: string; variantId: string }
  deleteProduct: (id: string) => void
  setPromocao: (id: string, input: { emPromocao: boolean; precoPromocional?: number }) => void
}

export const useProductsStore = create<ProductsState>((set, get) => ({
  products: [],
  fetchAll: async () => {
    const [productsRes, variantsRes] = await Promise.all([
      fetchAllPages((from, to) => supabase.from("products").select(PRODUCT_COLUMNS)
        .order("created_at", { ascending: false }).order("id").range(from, to)),
      fetchAllPages((from, to) => supabase.from("product_variants").select("*").order("id").range(from, to)),
    ])
    if (productsRes.error) {
      console.error("Failed to fetch products", productsRes.error)
      return
    }
    if (variantsRes.error) {
      console.error("Failed to fetch product variants", variantsRes.error)
      return
    }
    const productRows = (productsRes.data ?? []) as unknown as Record<string, unknown>[]
    let imageUrls = new Map<string, string>()
    try {
      imageUrls = await createProductImageUrlMap(
        productRows.map((row) => (row.foto_url as string) ?? "")
      )
    } catch (error) {
      console.error("Failed to create product image URLs", error)
    }

    const variantsByProduct = new Map<string, ProductVariant[]>()
    for (const row of variantsRes.data ?? []) {
      const productId = row.product_id as string
      const list = variantsByProduct.get(productId) ?? []
      list.push(variantFromRow(row))
      variantsByProduct.set(productId, list)
    }
    const products = productRows.map((row) => ({
      ...productFromRow(row, imageUrls),
      variants: variantsByProduct.get(row.id as string) ?? [],
    }))
    set({ products })

    void migrateLegacyProductImages((productId, signedUrl) => {
      set((state) => ({
        products: state.products.map((product) =>
          product.id === productId ? { ...product, foto: signedUrl } : product
        ),
      }))
    })
  },
  addProduct: async (input) => {
    const product = makeProduct(input)
    const result = await persistProduct(product)

    if (!result.success) {
      return result
    }

    set((state) => ({ products: [product, ...state.products] }))
    return { success: true }
  },
  setProductGender: async (ids, gender) => {
    const uniqueIds = [...new Set(ids)]
    const updatedIds: string[] = []
    // Keep the PostgREST filter URL bounded when selecting a large catalog.
    const batchSize = 75
    for (let offset = 0; offset < uniqueIds.length; offset += batchSize) {
      const batch = uniqueIds.slice(offset, offset + batchSize)
      const { data, error } = await supabase.from("products")
        .update({ genero: gender }).in("id", batch).select("id")
      if (error) {
        console.error("Failed to update product gender", error)
        break
      }
      const saved = new Set((data ?? []).map(({ id }) => id))
      updatedIds.push(...saved)
      set((state) => ({
        products: state.products.map((product) => saved.has(product.id) ? { ...product, genero: gender } : product),
      }))
    }
    return updatedIds
  },
  updateProduct: async (id, input) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return { success: false, error: "Você está offline. Verifique a conexão e tente novamente." }
    }

    const existingProduct = get().products.find((product) => product.id === id)
    if (!existingProduct) {
      return { success: false, error: "Produto não encontrado." }
    }

    const previousVariant = existingProduct.variants[0]
    const updatedProduct: Product = {
      ...existingProduct,
      nome: input.nome,
      sku: input.sku,
      categoria: input.categoria,
      marca: input.marca,
      genero: input.genero ?? existingProduct.genero,
      precoVenda: input.precoVenda,
      foto: input.foto ?? existingProduct.foto,
      variants: [
        {
          ...previousVariant,
          cor: input.cor,
          tamanho: input.tamanho,
          sku: input.sku,
          localizacaoId: input.localizacaoId,
          quantidade: input.quantidade,
          estoqueMinimo: input.estoqueMinimo,
          custo: input.custo,
        },
        ...existingProduct.variants.slice(1),
      ],
    }

    let nextPhoto = input.foto ?? existingProduct.foto
    let imagePath: string | undefined
    if (isLegacyProductImage(input.foto)) {
      try {
        imagePath = await uploadProductImage(id, input.foto)
        const imageUrls = await createProductImageUrlMap([imagePath])
        nextPhoto = imageUrls.get(imagePath) ?? input.foto
      } catch (error) {
        console.error("Failed to upload updated product image", error)
        return { success: false, error: "Não foi possível enviar a nova foto. Tente novamente." }
      }
    }

    updatedProduct.foto = nextPhoto
    const productUpdate: Record<string, unknown> = {
      nome: input.nome,
      sku: input.sku,
      categoria: input.categoria,
      marca: input.marca,
      genero: updatedProduct.genero,
      preco_venda: input.precoVenda,
    }
    if (imagePath) productUpdate.foto_url = imagePath

    const { error: productError } = await supabase
      .from("products")
      .update(productUpdate)
      .eq("id", id)

    if (productError) {
      console.error("Failed to update product", productError)
      return {
        success: false,
        error: "Não foi possível salvar as alterações. Verifique a conexão e tente novamente.",
      }
    }

    const { error: variantError } = await supabase
      .from("product_variants")
      .update({
        cor: input.cor,
        tamanho: input.tamanho,
        sku: input.sku,
        localizacao_id: input.localizacaoId,
        quantidade: input.quantidade,
        estoque_minimo: input.estoqueMinimo,
        custo: input.custo,
      })
      .eq("id", previousVariant.id)

    if (variantError) {
      console.error("Failed to update product variant", variantError)
      await supabase
        .from("products")
        .update(productToRow(existingProduct))
        .eq("id", id)
      return {
        success: false,
        error: "Não foi possível completar a atualização do custo e do estoque. Tente novamente.",
      }
    }

    set((state) => ({
      products: state.products.map((product) => (product.id === id ? updatedProduct : product)),
    }))
    return { success: true }
  },
  setProductPhoto: (id, foto) => {
    set((state) => ({
      products: state.products.map((product) =>
        product.id === id
          ? {
              ...product,
              foto,
            }
          : product
      ),
    }))

    if (!foto) {
      supabase
        .from("products")
        .update({ foto_url: null })
        .eq("id", id)
        .then(({ error }) => error && console.error("Failed to remove product photo", error))
      return
    }

    if (isLegacyProductImage(foto)) {
      uploadProductImage(id, foto)
        .then(async (path) => {
          const { error } = await supabase.from("products").update({ foto_url: path }).eq("id", id)
          if (error) throw error
          const imageUrls = await createProductImageUrlMap([path])
          const signedUrl = imageUrls.get(path)
          if (signedUrl) {
            set((state) => ({
              products: state.products.map((product) =>
                product.id === id ? { ...product, foto: signedUrl } : product
              ),
            }))
          }
        })
        .catch((error) => console.error("Failed to update product photo", error))
    }
  },
  adjustVariantQuantity: (variantId, delta) => {
    set((state) => ({
      products: state.products.map((product) => ({
        ...product,
        variants: product.variants.map((variant) =>
          variant.id === variantId
            ? { ...variant, quantidade: Math.max(0, variant.quantidade + delta) }
            : variant
        ),
      })),
    }))
    const variant = get()
      .products.flatMap((p) => p.variants)
      .find((v) => v.id === variantId)
    if (variant) {
      supabase
        .from("product_variants")
        .update({ quantidade: variant.quantidade })
        .eq("id", variantId)
        .then(({ error }) => error && console.error("Failed to update variant quantity", error))
    }
  },
  receiveVariant: (variantId, quantidade, custoUnitario, localizacaoId) => {
    set((state) => ({
      products: state.products.map((product) => ({
        ...product,
        variants: product.variants.map((variant) =>
          variant.id === variantId
            ? {
                ...variant,
                quantidade: variant.quantidade + quantidade,
                custo: custoUnitario,
                localizacaoId,
              }
            : variant
        ),
      })),
    }))
    const variant = get()
      .products.flatMap((p) => p.variants)
      .find((v) => v.id === variantId)
    if (variant) {
      supabase
        .from("product_variants")
        .update({
          quantidade: variant.quantidade,
          custo: variant.custo,
          localizacao_id: variant.localizacaoId,
        })
        .eq("id", variantId)
        .then(({ error }) => error && console.error("Failed to update received variant", error))
    }
  },
  createFromReceiving: (input) => {
    const product = makeProduct({
      nome: input.nome,
      sku: input.sku,
      categoria: input.categoria,
      marca: input.marca,
      precoVenda: input.precoVenda,
      cor: input.cor,
      tamanho: input.tamanho,
      localizacaoId: input.localizacaoId,
      quantidade: input.quantidadeRecebida,
      estoqueMinimo: 3,
      custo: input.custoUnitario,
      purchaseOrderItemId: input.purchaseOrderItemId,
      foto: input.foto,
      origem: input.origem,
    })
    set((state) => ({ products: [product, ...state.products] }))
    persistProduct(product)
    return { productId: product.id, variantId: product.variants[0].id }
  },
  deleteProduct: (id) => {
    set((state) => ({ products: state.products.filter((product) => product.id !== id) }))
    supabase
      .from("products")
      .delete()
      .eq("id", id)
      .then(({ error }) => error && console.error("Failed to delete product", error))
  },
  setPromocao: (id, input) => {
    set((state) => ({
      products: state.products.map((product) =>
        product.id === id
          ? {
              ...product,
              emPromocao: input.emPromocao,
              precoPromocional: input.emPromocao ? input.precoPromocional : undefined,
            }
          : product
      ),
    }))
    supabase
      .from("products")
      .update({
        em_promocao: input.emPromocao,
        preco_promocional: input.emPromocao ? input.precoPromocional ?? null : null,
      })
      .eq("id", id)
      .then(({ error }) => error && console.error("Failed to update promoção", error))
  },
}))
