// Custom screen registry. Anything not listed renders with the Desk
// ListView / FormView from DocType metadata.
import type { ComponentType } from "react";
import TxnForm from "./TxnForm";
import PaymentForm from "./PaymentForm";
import JournalForm from "./JournalForm";
import HdTicket from "./HdTicket";
export type FormScreen = ComponentType<{ doctype: string; name: string | null }>;
export const LIST_SCREENS: Record<string, ComponentType> = {};
const txn = () => TxnForm as FormScreen;
export const FORM_SCREENS: Record<string, (kind: string | null) => FormScreen | null> = {
  "Sales Invoice": txn,
  Quotation: txn,
  "Purchase Invoice": txn,
  "Purchase Order": txn,
  "Payment Entry": (k) => (k === "transfer" || k === "internal" ? null : (PaymentForm as FormScreen)),
  "Journal Entry": () => JournalForm as FormScreen,
  "HD Ticket": () => HdTicket as FormScreen,
};
