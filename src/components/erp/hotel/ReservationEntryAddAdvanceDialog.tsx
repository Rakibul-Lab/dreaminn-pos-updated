'use client'

import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api-client'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { formatBdt } from '@/lib/currency'
import {
  PAYMENT_METHOD_OPTIONS_WITH_PAYMENT,
  paymentRequiresLastFour,
  paymentRequiresReference,
  isValidPaymentAccountLastFour,
} from '@/lib/payment-method'

type ReservationEntryAddAdvanceDialogProps = {
  entryId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

type EntrySnapshot = {
  guestName: string | null
  confirmationNumber?: string | null
  totalAmount: number
  advancePayment: number
  dueAmount: number
  entryStatus: 'ACTIVE' | 'PARTIALLY_FULFILLED' | 'FULFILLED' | 'CANCELLED'
}

export function ReservationEntryAddAdvanceDialog({
  entryId,
  open,
  onOpenChange,
}: ReservationEntryAddAdvanceDialogProps) {
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('CASH')
  const [reference, setReference] = useState('')
  const [accountLastFour, setAccountLastFour] = useState('')
  const [notes, setNotes] = useState('')

  const { data: entryRes, refetch: refetchEntry } = useQuery({
    queryKey: ['reservation-entry-advance', entryId],
    queryFn: () =>
      api.get<{ success: boolean; data: EntrySnapshot }>(`/reservation-entries/${entryId}`),
    enabled: open && !!entryId,
  })

  const entry = entryRes?.data
  const dueAmount = Math.max(0, entry?.dueAmount ?? 0)
  const advancePaid = Math.max(0, entry?.advancePayment ?? 0)
  const parsedAmount = Math.max(0, parseFloat(amount) || 0)
  const remainingDue = Math.max(0, dueAmount - parsedAmount)

  const showReference = paymentRequiresReference(method)
  const showLastFour = paymentRequiresLastFour(method)

  const validationError = useMemo(() => {
    if (entry?.entryStatus === 'FULFILLED') {
      return 'This reservation is fully converted. Add the payment on the room folio instead.'
    }
    if (entry?.entryStatus === 'CANCELLED') return 'This reservation is cancelled.'
    if (parsedAmount <= 0) return 'Enter an advance amount greater than zero.'
    if (parsedAmount > dueAmount + 0.01) {
      return `Advance cannot exceed the remaining due (${formatBdt(dueAmount)}).`
    }
    if (showReference && !reference.trim()) {
      return 'Payment reference is required for this payment method.'
    }
    if (showLastFour && !isValidPaymentAccountLastFour(accountLastFour)) {
      return 'Last 4 digits are required for card / bKash / Nagad / Upay.'
    }
    return null
  }, [
    entry?.entryStatus,
    parsedAmount,
    dueAmount,
    showReference,
    reference,
    showLastFour,
    accountLastFour,
  ])

  useEffect(() => {
    if (!open) {
      setAmount('')
      setMethod('CASH')
      setReference('')
      setAccountLastFour('')
      setNotes('')
    }
  }, [open])

  const advanceMutation = useMutation({
    mutationFn: () =>
      api.post<{ success?: boolean; error?: string; message?: string }>(
        `/reservation-entries/${entryId}`,
        {
          action: 'add-advance',
          amount: parsedAmount,
          method,
          reference: showReference ? reference.trim() : undefined,
          accountLastFour: showLastFour ? accountLastFour.trim() : undefined,
          notes: notes.trim() || undefined,
        }
      ),
    onSuccess: async (res) => {
      if (!res?.success) {
        toast.error(res?.error || res?.message || 'Failed to record advance')
        return
      }
      queryClient.invalidateQueries({ queryKey: ['bookings'] })
      queryClient.invalidateQueries({ queryKey: ['reservation-entries'] })
      await refetchEntry()
      toast.success('Advance recorded on the reservation')
      setAmount('')
      setReference('')
      setAccountLastFour('')
      setNotes('')
      setMethod('CASH')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to record advance'),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add advance</DialogTitle>
          {(entry?.guestName || entry?.confirmationNumber) && (
            <p className="text-sm text-muted-foreground">
              {entry?.guestName}
              {entry?.guestName && entry?.confirmationNumber ? ' · ' : ''}
              {entry?.confirmationNumber ?? ''}
            </p>
          )}
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/40 px-4 py-3 grid grid-cols-3 gap-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Advance paid</p>
              <p className="font-semibold tabular-nums text-emerald-700">
                {formatBdt(advancePaid)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Due</p>
              <p className="font-semibold tabular-nums text-red-600">{formatBdt(dueAmount)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">After this</p>
              <p
                className={`font-semibold tabular-nums ${
                  parsedAmount > 0 && remainingDue <= 0.009 ? 'text-emerald-600' : ''
                }`}
              >
                {parsedAmount > 0 ? formatBdt(remainingDue) : formatBdt(dueAmount)}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Amount (BDT)</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              max={dueAmount > 0 ? dueAmount : undefined}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={dueAmount > 0 ? dueAmount.toFixed(2) : '0.00'}
            />
          </div>

          <div className="space-y-2">
            <Label>Payment method</Label>
            <Select
              value={method}
              onValueChange={(value) => {
                setMethod(value)
                if (!paymentRequiresReference(value)) setReference('')
                if (!paymentRequiresLastFour(value)) setAccountLastFour('')
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHOD_OPTIONS_WITH_PAYMENT.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {(showReference || showLastFour) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {showReference && (
                <div className="space-y-2">
                  <Label>
                    Reference <span className="text-red-600">*</span>
                  </Label>
                  <Input
                    placeholder="Transaction / receipt no."
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </div>
              )}
              {showLastFour && (
                <div className="space-y-2">
                  <Label>
                    Last 4 digits <span className="text-red-600">*</span>
                  </Label>
                  <Input
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="e.g. 4567"
                    value={accountLastFour}
                    onChange={(e) =>
                      setAccountLastFour(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                  />
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label>Notes (optional)</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <p className="text-xs text-muted-foreground">
            Recorded against the reservation, so it appears as Advance Paid on the reservation
            confirmation and carries over to the rooms on conversion.
          </p>
        </div>
        <DialogFooter className="flex-col-reverse sm:flex-row gap-2">
          <Button variant="outline" className="w-full sm:w-auto" onClick={() => onOpenChange(false)}>
            Done
          </Button>
          <Button
            className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={advanceMutation.isPending || !!validationError}
            onClick={() => {
              if (validationError) {
                toast.error(validationError)
                return
              }
              advanceMutation.mutate()
            }}
          >
            {advanceMutation.isPending ? 'Saving…' : 'Record advance'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
