import { createPartFromBase64, createUserContent } from "@google/genai";
import { genAI, genAIModel } from "../config/google-ai.config";
import { pool } from "../config/database.config";
import { BadRequestException, NotFoundException } from "../utils/app-error";
import { calculateNextOccurrence } from "../utils/helper";
import { CreateTransactionType, UpdateTransactionType } from "../validators/transaction.validator";
import axios from "axios";
import { receiptPrompt } from "../utils/prompt";
import { convertToPaise, convertToRupee } from "../utils/format-currency";
import { PaymentMethodEnum, TransactionTypeEnum } from "../enums/transaction.enum";

const transactionSelect = `
  id,
  user_id AS "userId",
  type,
  title,
  amount,
  category,
  receipt_url AS "receiptUrl",
  recurring_interval AS "recurringInterval",
  next_recurring_date AS "nextRecurringDate",
  last_processed AS "lastProcessed",
  is_recurring AS "isRecurring",
  description,
  date,
  status,
  payment_method AS "paymentMethod",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const mapTransactionRow = (row: any) => ({
  id: row.id,
  userId: row.userId,
  type: row.type,
  title: row.title,
  amount: convertToRupee(Number(row.amount)),
  category: row.category,
  receiptUrl: row.receiptUrl,
  recurringInterval: row.recurringInterval,
  nextRecurringDate: row.nextRecurringDate,
  lastProcessed: row.lastProcessed,
  isRecurring: row.isRecurring,
  description: row.description,
  date: row.date,
  status: row.status,
  paymentMethod: row.paymentMethod,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

export const createTransactionService = async (
  body: CreateTransactionType,
  userId: string
) => {
  let nextRecurringDate: Date | undefined;
  const currentDate = new Date();

  if (body.isRecurring && body.recurringInterval) {
    const calculatedDate = calculateNextOccurrence(
      body.date,
      body.recurringInterval
    );
    nextRecurringDate =
      calculatedDate < currentDate
        ? calculateNextOccurrence(currentDate, body.recurringInterval)
        : calculatedDate;
  }

  const result = await pool.query(
    `INSERT INTO transactions (
      user_id,
      type,
      title,
      amount,
      category,
      receipt_url,
      recurring_interval,
      next_recurring_date,
      last_processed,
      is_recurring,
      description,
      date,
      payment_method
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    RETURNING ${transactionSelect}`,
    [
      userId,
      body.type,
      body.title,
      convertToPaise(Number(body.amount)),
      body.category,
      body.receiptUrl ?? null,
      body.recurringInterval ?? null,
      nextRecurringDate ?? null,
      null,
      body.isRecurring || false,
      body.description ?? null,
      body.date,
      body.paymentMethod,
    ]
  );

  return mapTransactionRow(result.rows[0]);
};

export const getAllTransactionService = async (
  userId: string,
  filters: {
    keyword?: string;
    type?: keyof typeof TransactionTypeEnum;
    recurringStatus?: "RECURRING" | "NON_RECURRING";
  },
  pagination: {
    pageSize: number;
    pageNumber: number;
  }
) => {
  const { keyword, type, recurringStatus } = filters;
  const { pageSize, pageNumber } = pagination;
  const skip = (pageNumber - 1) * pageSize;

  const conditions: string[] = ["user_id = $1"];
  const values: any[] = [userId];

  if (keyword) {
    values.push(`%${keyword}%`);
    conditions.push(`(title ILIKE $${values.length} OR category ILIKE $${values.length})`);
  }

  if (type) {
    values.push(type);
    conditions.push(`type = $${values.length}`);
  }

  if (recurringStatus) {
    values.push(recurringStatus === "RECURRING");
    conditions.push(`is_recurring = $${values.length}`);
  }

  const whereClause = `WHERE ${conditions.join(" AND ")}`;

  const listQuery = `
    SELECT ${transactionSelect}
    FROM transactions
    ${whereClause}
    ORDER BY created_at DESC
    LIMIT $${values.length + 1}
    OFFSET $${values.length + 2}
  `;

  const countQuery = `
    SELECT COUNT(*)::int AS count
    FROM transactions
    ${whereClause}
  `;

  const [listResult, countResult] = await Promise.all([
    pool.query(listQuery, [...values, pageSize, skip]),
    pool.query(countQuery, values),
  ]);

  const transactions = listResult.rows.map(mapTransactionRow);
  const totalCount = countResult.rows[0]?.count ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize);

  return {
    transations: transactions,
    pagination: {
      pageSize,
      pageNumber,
      totalCount,
      totalPages,
      skip,
    },
  };
};

export const getTransactionByIdService = async (
  userId: string,
  transactionId: string
) => {
  const result = await pool.query(
    `SELECT ${transactionSelect}
     FROM transactions
     WHERE id = $1 AND user_id = $2
     LIMIT 1`,
    [transactionId, userId]
  );

  const transaction = result.rows[0];
  if (!transaction) throw new NotFoundException("Transaction Not Found");
  return mapTransactionRow(transaction);
};

export const duplicateTransactionService = async(
  userId: string,
  transactionId: string
) => {
  const transactionResult = await pool.query(
    `SELECT ${transactionSelect}
     FROM transactions
     WHERE id = $1 AND user_id = $2
     LIMIT 1`,
    [transactionId, userId]
  );

  const transaction = transactionResult.rows[0];
  if (!transaction) throw new NotFoundException("Transaction Not Found");

  const duplicatedResult = await pool.query(
    `INSERT INTO transactions (
      user_id,
      type,
      title,
      amount,
      category,
      receipt_url,
      recurring_interval,
      next_recurring_date,
      last_processed,
      is_recurring,
      description,
      date,
      payment_method
    )
    VALUES ($1, $2, $3, $4, $5, $6, NULL, NULL, NULL, FALSE, $7, $8, $9)
    RETURNING ${transactionSelect}`,
    [
      userId,
      transaction.type,
      `Duplicate ${transaction.title}`,
      transaction.amount,
      transaction.category,
      transaction.receiptUrl,
      transaction.description ? `${transaction.description} (Duplicate)` : "Duplicated transaction",
      transaction.date,
      transaction.paymentMethod,
    ]
  );

  return mapTransactionRow(duplicatedResult.rows[0]);
};

export const updateTransactionService = async(
  userId: string,
  transactionId: string,
  body: UpdateTransactionType
) => {
  const existingResult = await pool.query(
    `SELECT ${transactionSelect}
     FROM transactions
     WHERE id = $1 AND user_id = $2
     LIMIT 1`,
    [transactionId, userId]
  );

  const existingTransaction = existingResult.rows[0];
  if (!existingTransaction) throw new NotFoundException("Transaction Not Found");

  const now = new Date();
  const isRecurring = body.isRecurring ?? existingTransaction.isRecurring;
  const date = body.date != undefined ? new Date(body.date as any) : new Date(existingTransaction.date);
  const recurringInterval = body.recurringInterval || existingTransaction.recurringInterval;

  let nextRecurringDate: Date | undefined;

  if (isRecurring && recurringInterval) {
    const calculatedDate = calculateNextOccurrence(date, recurringInterval);
    nextRecurringDate =
      calculatedDate < now ? calculateNextOccurrence(now, recurringInterval) : calculatedDate;
  }

  const result = await pool.query(
    `UPDATE transactions
     SET title = COALESCE($1, title),
         description = COALESCE($2, description),
         category = COALESCE($3, category),
         type = COALESCE($4, type),
         payment_method = COALESCE($5, payment_method),
         amount = COALESCE($6, amount),
         date = $7,
         is_recurring = $8,
         recurring_interval = $9,
         next_recurring_date = $10,
         updated_at = NOW()
     WHERE id = $11 AND user_id = $12
     RETURNING ${transactionSelect}`,
    [
      body.title ?? null,
      body.description ?? null,
      body.category ?? null,
      body.type ?? null,
      body.paymentMethod ?? null,
      body.amount != undefined ? convertToPaise(Number(body.amount)) : null,
      date,
      isRecurring,
      recurringInterval ?? null,
      nextRecurringDate ?? null,
      transactionId,
      userId,
    ]
  );

  if (!result.rowCount) throw new NotFoundException("Transaction Not Found");

  return mapTransactionRow(result.rows[0]);
};

export const deleteTransactionService = async (
  userId: string,
  transactionId: string
) => {
  const result = await pool.query(
    `DELETE FROM transactions
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [transactionId, userId]
  );

  if (!result.rowCount) throw new NotFoundException("Transaction Not Found");
};

export const bulkDeleteTransactionService = async( 
  userId: string,
  transactionIds: string[]
) => {
  const result = await pool.query(
    `DELETE FROM transactions
     WHERE user_id = $1 AND id = ANY($2::uuid[])
     RETURNING id`,
    [userId, transactionIds]
  );

  if (result.rowCount === 0) throw new NotFoundException(" No transaction found");

  return {
    success: true,
    deletedCount: result.rowCount,
  };
};

export const bulkTransactionService = async(
  userId: string,
  transactions: CreateTransactionType[]
) => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const values: any[] = [];
    const placeholders = transactions.map((tx, index) => {
      const offset = index * 13;
      values.push(
        userId,
        tx.type,
        tx.title,
        convertToPaise(Number(tx.amount)),
        tx.category,
        tx.receiptUrl ?? null,
        tx.recurringInterval ?? null,
        null,
        null,
        false,
        tx.description ?? null,
        tx.date,
        tx.paymentMethod
      );

      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, $${offset + 10}, $${offset + 11}, $${offset + 12}, $${offset + 13})`;
    });

    const query = `
      INSERT INTO transactions (
        user_id,
        type,
        title,
        amount,
        category,
        receipt_url,
        recurring_interval,
        next_recurring_date,
        last_processed,
        is_recurring,
        description,
        date,
        payment_method
      )
      VALUES ${placeholders.join(", ")}
    `;

    const result = await client.query(query, values);
    await client.query("COMMIT");

    return {
      insertedCount: result.rowCount,
      success: true,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

export const scanReceiptService = async (
  file: Express.Multer.File | undefined
) => {
  if (!file) throw new BadRequestException("No file uploaded");

  try {
    if (!file.path) throw new BadRequestException("failed to upload file");

    console.log(file.path);

    const responseData = await axios.get(file.path, {
      responseType: "arraybuffer",
    });
    const base64String = Buffer.from(responseData.data).toString("base64");

    if (!base64String) throw new BadRequestException("Could not process file");

    const result = await genAI.models.generateContent({
      model: genAIModel,
      contents: [
        createUserContent([
          receiptPrompt,
          createPartFromBase64(base64String, file.mimetype),
        ]),
      ],
      config: {
        temperature: 0,
        topP: 1,
        responseMimeType: "application/json",
      },
    });

    const response = result.text;
    const cleanedText = response?.replace(/```(?:json)?\n?/g, "").trim();

    if (!cleanedText)
      return {
        error: "Could not read reciept  content",
      };

    const data = JSON.parse(cleanedText);

    if (!data.amount || !data.date) 
      return { 
        error: "Reciept missing required information" };
    

    const allowedPaymentMethods = new Set(Object.values(PaymentMethodEnum));
    const rawPaymentMethod = typeof data.paymentMethod === "string" ? data.paymentMethod.trim().toUpperCase() : "";
    const paymentMethod = allowedPaymentMethods.has(rawPaymentMethod as PaymentMethodEnum)
      ? rawPaymentMethod
      : PaymentMethodEnum.OTHER;

    return {
      title: data.title || "Receipt",
      amount: data.amount,
      date: data.date,
      description: data.description,
      category: data.category,
      paymentMethod,
      type: data.type,
      receiptUrl: file.path,
    };
  } catch (error) {
    console.error("scanReceiptService error:", error);
    return { error: "Reciept scanning  service unavailable" };
  }
};
