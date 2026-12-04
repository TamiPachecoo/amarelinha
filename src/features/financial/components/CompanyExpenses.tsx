import { useState, type FormEvent } from "react"
import { format } from "date-fns"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useExpensesStore } from "@/features/financial/store/expensesStore"
import { formatBRL } from "@/features/products/utils"

export function CompanyExpenses({ month }: { month: string }) {
  const expenses = useExpensesStore((state) => state.expenses)
  const expenseLoadError = useExpensesStore((state) => state.expenseLoadError)
  const addExpense = useExpensesStore((state) => state.addExpense)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const monthly = expenses.filter((expense) => expense.data.slice(0, 7) === month)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const descricao = String(fields.get("descricao")).trim()
    const categoria = String(fields.get("categoria")).trim()
    const valor = Number(fields.get("valor"))
    const data = String(fields.get("data"))
    if (!descricao || !categoria || !Number.isFinite(valor) || valor <= 0 || !data) {
      setError("Preencha a descrição, a categoria, o valor e a data.")
      return
    }
    setSaving(true)
    const success = await addExpense({ descricao, categoria, valor, data })
    setSaving(false)
    if (success) setOpen(false)
    else setError("Não foi possível salvar a despesa. Tente novamente.")
  }

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Despesas da empresa</h2>
        <Button onClick={() => { setError(""); setOpen(true) }}>Registrar despesa</Button>
      </div>
      {expenseLoadError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar todas as despesas.</p>}
      {!expenseLoadError && monthly.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma despesa da empresa neste mês.</p>}
      <ul className="divide-y">
        {monthly.map((expense) => (
          <li key={expense.id} className="flex justify-between gap-3 py-2 text-sm">
            <div><p>{expense.descricao}</p><p className="text-muted-foreground">{expense.categoria} · {expense.data.split("-").reverse().join("/")}</p></div>
            <strong>{formatBRL(expense.valor)}</strong>
          </li>
        ))}
      </ul>
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar despesa</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={(event) => void handleSubmit(event)}>
            <label className="block space-y-1 text-sm">Descrição<Input name="descricao" required maxLength={200} /></label>
            <label className="block space-y-1 text-sm">Categoria<Input name="categoria" required maxLength={80} placeholder="Ex.: aluguel, embalagem, combustível" /></label>
            <label className="block space-y-1 text-sm">Valor (R$)<Input name="valor" type="number" required min="0.01" max="9999999999.99" step="0.01" /></label>
            <label className="block space-y-1 text-sm">Data<Input name="data" type="date" required defaultValue={format(new Date(), "yyyy-MM-dd")} /></label>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={saving}>{saving ? "Salvando…" : "Salvar despesa"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  )
}
