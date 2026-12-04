import { create } from "zustand"
import { supabase } from "@/services/supabase"

export interface CompanyExpense {
  id: string
  descricao: string
  categoria: string
  valor: number
  data: string
}

interface ExpensesState {
  expenses: CompanyExpense[]
  expenseLoadError: boolean
  fetchAll: () => Promise<void>
  addExpense: (expense: Omit<CompanyExpense, "id">) => Promise<boolean>
}

const columns = "id,descricao,categoria,valor,data"

export const useExpensesStore = create<ExpensesState>((set) => ({
  expenses: [],
  expenseLoadError: false,
  fetchAll: async () => {
    const { data, error } = await supabase.from("company_expenses").select(columns).order("data", { ascending: false })
    if (error) {
      console.error("Não foi possível carregar despesas", error)
      set({ expenseLoadError: true })
      return
    }
    set({ expenses: (data ?? []).map((expense) => ({ ...expense, valor: Number(expense.valor) })), expenseLoadError: false })
  },
  addExpense: async (expense) => {
    const { data, error } = await supabase.from("company_expenses").insert(expense).select(columns).single()
    if (error || !data) {
      console.error("Não foi possível registrar a despesa", error)
      return false
    }
    set((state) => ({
      expenses: [{ ...data, valor: Number(data.valor) }, ...state.expenses].sort((a, b) => b.data.localeCompare(a.data)),
    }))
    return true
  },
}))
