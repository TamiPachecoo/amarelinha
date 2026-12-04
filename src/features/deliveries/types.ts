export interface DeliveryAddress {
  label: string
  address: string
  preferredTime: string
}

export type SavedDeliveryAddress = DeliveryAddress & { id: string }
