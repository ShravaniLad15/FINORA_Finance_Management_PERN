import { z } from "zod";
import { PaymentMethodEnum, RecurringIntervalEnum, TransactionTypeEnum } from "../enums/transaction.enum";

export const transactionIdSchema = z.string().trim().min(1);

const allowedPaymentMethods = new Set(Object.values(PaymentMethodEnum));

const paymentMethodSchema = z.preprocess((value) => {
  if (typeof value !== "string" || !value.trim()) return PaymentMethodEnum.OTHER;

  const normalized = value.trim().toUpperCase();
  return allowedPaymentMethods.has(normalized as PaymentMethodEnum)
    ? (normalized as PaymentMethodEnum)
    : PaymentMethodEnum.OTHER;
}, z.enum([
  PaymentMethodEnum.CASH,
  PaymentMethodEnum.CARD,
  PaymentMethodEnum.BANK_TRANSFER,
  PaymentMethodEnum.MOBILE_PAYMENT,
  PaymentMethodEnum.AUTO_DEBIT,
  PaymentMethodEnum.OTHER,
]).default(PaymentMethodEnum.OTHER));

export const baseTransactionSchema = z.object({
  title: z.string().min(1, "Title is required"),
  type: z.enum([TransactionTypeEnum.INCOME, TransactionTypeEnum.EXPENSE], {
    errorMap: () => ({
      message: "Transaction type must be either INCOME or EXPENSE",
    }),
  }),
  amount: z.number().positive("Amount must be positive").min(1),
  category: z.string().min(1, "Category is required"),
  date: z
    .union([z.string(), z.date()])
    .transform((val) => new Date(val))
    .refine((d) => !isNaN(d.getTime()), { message: "Invalid date string" })
    .refine(
      (d) => {
        const endOfToday = new Date();
        endOfToday.setHours(23, 59, 59, 999);
        return d <= endOfToday;
      },
      { message: "Transaction date cannot be in the future" }
    ),
  description: z.string().optional(),
  isRecurring: z.boolean().default(false),
  recurringInterval: z.enum([
    RecurringIntervalEnum.DAILY,
    RecurringIntervalEnum.WEEKLY,
    RecurringIntervalEnum.MONTHLY,
    RecurringIntervalEnum.YEARLY,
  ]).nullable().optional(),
  receiptUrl: z.string().optional(),
  paymentMethod: paymentMethodSchema,
})

export const createTransactionSchema = baseTransactionSchema;
export const updateTransactionSchema = baseTransactionSchema.partial();
export const bulkDeleteTransactionSchema = z.object({
  transactionIds: z
    .array(z.string().trim().min(1, "Invalid transaction ID format"))
    .min(1, "At least one transaction ID must be provided"),
});

export const bulkTransactionSchema = z.object({
  transactions: z
    .array(baseTransactionSchema)
    .min(1,"At least one transaction is required")
    .max(300,"Must not be more than 300 transactions")
    .refine(
      (txs) => 
        txs.every((tx) => {
          const amount = Number(tx.amount);
          return !isNaN(amount) && amount>0 && amount <= 1000_000_000;
      }),
      {
        message: "Amount must be a positive number",
      }
    ),
});

export type CreateTransactionType = z.infer<typeof createTransactionSchema>;

export type UpdateTransactionType = z.infer<typeof updateTransactionSchema>;

export type bulkDeleteTransactionType = z.infer<typeof bulkDeleteTransactionSchema >;
