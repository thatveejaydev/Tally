import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Loan } from '../types/models';
import { newId, nowISO } from '../lib/id';
import { PERSON_MAX } from '../lib/loans';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';

export interface LoanInput {
  person: string;
  /** yyyy-MM-dd; null or undefined = no due date. */
  dueDate?: string | null;
  note?: string;
  /** Owed from before tracking (centavos); 0 or undefined = none. */
  openingAmount?: number;
}

interface LoansState {
  loans: Loan[];
  addLoan: (input: LoanInput) => Loan;
  /** Only the fields present in `patch` change. */
  updateLoan: (id: string, patch: Partial<LoanInput>) => void;
  /** An ISO time writes it off; null reopens it. */
  setWrittenOff: (id: string, at: string | null) => void;
  removeLoan: (id: string) => Loan | undefined;
  /** Puts back a loan exactly as it was (Undo). */
  restoreLoan: (loan: Loan) => void;
  replaceAll: (loans: Loan[]) => void;
}

const cleanPerson = (v: string) => v.trim().slice(0, PERSON_MAX) || 'Someone';

export const useLoansStore = create<LoansState>()(
  persist(
    (set, get) => ({
      loans: [],

      addLoan: (input) => {
        const ts = nowISO();
        const note = input.note?.trim();
        const opening = Math.max(0, Math.round(input.openingAmount ?? 0));
        const loan: Loan = {
          id: newId(),
          person: cleanPerson(input.person),
          ...(input.dueDate ? { dueDate: input.dueDate } : null),
          ...(note ? { note } : null),
          ...(opening > 0 ? { openingAmount: opening } : null),
          createdAt: ts,
          updatedAt: ts,
        };
        set((s) => ({ loans: [...s.loans, loan] }));
        return loan;
      },

      updateLoan: (id, patch) =>
        set((s) => ({
          loans: s.loans.map((loan) => {
            if (loan.id !== id) return loan;
            const next: Loan = { ...loan, updatedAt: nowISO() };
            if (patch.person !== undefined) next.person = cleanPerson(patch.person);
            if ('dueDate' in patch) {
              if (patch.dueDate) next.dueDate = patch.dueDate;
              else delete next.dueDate;
            }
            if ('note' in patch) {
              const note = patch.note?.trim();
              if (note) next.note = note;
              else delete next.note;
            }
            if ('openingAmount' in patch) {
              const opening = Math.max(0, Math.round(patch.openingAmount ?? 0));
              if (opening > 0) next.openingAmount = opening;
              else delete next.openingAmount;
            }
            return next;
          }),
        })),

      setWrittenOff: (id, at) =>
        set((s) => ({
          loans: s.loans.map((loan) => {
            if (loan.id !== id) return loan;
            const { writtenOffAt: _drop, ...rest } = loan;
            return { ...rest, ...(at ? { writtenOffAt: at } : null), updatedAt: nowISO() };
          }),
        })),

      removeLoan: (id) => {
        const removed = get().loans.find((l) => l.id === id);
        if (removed) set((s) => ({ loans: s.loans.filter((l) => l.id !== id) }));
        return removed;
      },

      restoreLoan: (loan) =>
        set((s) => (s.loans.some((l) => l.id === loan.id) ? s : { loans: [...s.loans, loan] })),

      replaceAll: (loans) => set({ loans }),
    }),
    {
      name: STORAGE_KEYS.loans,
      version: 1,
      skipHydration: true,
      storage: asyncJSONStorage<Pick<LoansState, 'loans'>>(),
      partialize: (s) => ({ loans: s.loans }),
    },
  ),
);
