/**
 * Analytics, wired (§G, §L6).
 *
 * Every figure comes from `src/features/analytics`, so what is on screen is
 * what the property tests bind. Adding an expense goes through the repository
 * and the page re-reads — "Kept" moves because it is recomputed, not because
 * anything here updates a total (Rule #3).
 */

import { useMemo } from 'react'

import { useAppData } from '../store'
import { Analytics } from '../../features/analytics/Analytics'
import { knownCategories } from '../../features/expenses/record'
import { analyticsRecords, customerNames, customerOf } from '../derive'
import { todayIso } from '../../domain/dates/calendar'

export function AnalyticsScreen({ today = todayIso() }: { today?: string }) {
  const { company, customers, documents, payments, expenses, creditNotes, assets, loading, actions } =
    useAppData()

  const records = useMemo(() => analyticsRecords(documents), [documents])

  const expenseEntries = useMemo(
    () => expenses.map((expense) => ({ id: expense.id, amount: expense.amount, spentOn: expense.spentOn })),
    [expenses],
  )

  const expenseLines = useMemo(
    () =>
      [...expenses]
        .sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.id.localeCompare(a.id))
        .map((expense) => ({
          id: expense.id,
          description: expense.description,
          amount: expense.amount,
          spentOn: expense.spentOn,
          ...(expense.category === undefined ? {} : { category: expense.category }),
          ...(expense.photoAssetId === undefined ? {} : { photoAssetId: expense.photoAssetId }),
          ...(() => {
            const photoUrl = assets.find((asset) => asset.id === expense.photoAssetId)?.dataUrl
            return photoUrl === undefined ? {} : { photoUrl }
          })(),
        })),
    [expenses, assets],
  )

  const categories = useMemo(
    () =>
      knownCategories(
        expenses.map((expense) => ({
          id: expense.id,
          companyId: expense.companyId,
          amount: expense.amount,
          spentOn: expense.spentOn,
          description: expense.description,
          ...(expense.category === undefined ? {} : { category: expense.category }),
        })),
      ),
    [expenses],
  )

  return (
    <Analytics
      // §G: "a three-field sheet OR receipt photo". The photo half has been
      // absent since Phase 2.5 because nothing passed this prop.
      onStorePhoto={async (dataUrl) => (await actions.storeAsset('expense_photo', dataUrl)).id}
      documents={records}
      payments={payments}
      expenses={expenseEntries}
      expenseLines={expenseLines}
      customerNames={customerNames(customers)}
      customerOf={customerOf(documents)}
      creditNotes={creditNotes}
      today={today}
      defaultCurrency={company?.currency ?? 'NGN'}
      knownCategories={categories}
      loading={loading}
      onChangeExpense={(id, input) => {
        const current = expenses.find((row) => row.id === id)
        if (current === undefined) return
        void actions.replaceExpense({ id, companyId: current.companyId, ...input })
      }}
      onRemoveExpense={(id) => void actions.removeExpense(id)}
      onAddExpense={(input) => {
        void actions.addExpense({
          amount: input.amount,
          spentOn: input.spentOn,
          description: input.description,
          ...(input.category === undefined ? {} : { category: input.category }),
          // §G lets the photo stand in for the description. Dropped here, an
          // expense saved as a photo alone stored neither.
          ...(input.photoAssetId === undefined ? {} : { photoAssetId: input.photoAssetId }),
        })
      }}
    />
  )
}
