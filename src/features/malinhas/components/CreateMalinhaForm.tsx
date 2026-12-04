import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"

import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useCustomersStore } from "@/features/customers/store/customersStore"
import {
  createMalinhaSchema,
  type CreateMalinhaFormValues,
} from "@/features/malinhas/schemas/malinhaSchema"

import type { DeliveryAddress } from "@/features/deliveries/types"
import { DeliveryOption } from "@/features/deliveries/DeliveryAddressFields"

interface CreateMalinhaFormProps {
  onSubmit: (values: CreateMalinhaFormValues, delivery?: DeliveryAddress) => Promise<boolean>
  onCancel: () => void
}

export function CreateMalinhaForm({ onSubmit, onCancel }: CreateMalinhaFormProps) {
  const customers = useCustomersStore((state) => state.customers)

  const [delivery, setDelivery] = useState<DeliveryAddress | null | undefined>()
  const [error, setError] = useState("")

  const form = useForm<CreateMalinhaFormValues>({
    resolver: zodResolver(createMalinhaSchema),
    defaultValues: { clienteId: "", previsaoDevolucao: "", observacoes: "" },
  })

  const customerId = form.watch("clienteId")

  async function submit(values: CreateMalinhaFormValues) {
    if (delivery === null) {
      setError("Selecione ou cadastre um endereço de entrega.")
      return
    }
    setError("")
    if (!await onSubmit(values, delivery)) setError("Não foi possível criar a malinha. Tente novamente.")
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} noValidate className="space-y-4">
        <FormField
          control={form.control}
          name="clienteId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Cliente</FormLabel>
              <Select onValueChange={(value) => { field.onChange(value); setDelivery(undefined) }} value={field.value}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecione o cliente" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {customers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id}>
                      {customer.nomeCompleto}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="previsaoDevolucao"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Previsão de Devolução (opcional)</FormLabel>
              <FormControl>
                <Input type="date" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="observacoes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Observações (opcional)</FormLabel>
              <FormControl>
                <Textarea placeholder="Combinado com a cliente..." {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <DeliveryOption key={customerId} customer={customers.find((customer) => customer.id === customerId)} delivery={delivery} onChange={setDelivery} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>Criar Malinha</Button>
        </div>
      </form>
    </Form>
  )
}
