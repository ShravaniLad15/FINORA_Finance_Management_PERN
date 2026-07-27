import { pool } from "../config/database.config";
import { NotFoundException } from "../utils/app-error";
import { calculateNextReportDate } from "../utils/helper";
import { UpdateReportSettingType } from "../validators/report.validator";
import { convertToRupee } from "../utils/format-currency";
import { format } from "date-fns";
import { genAI, genAIModel } from "../config/google-ai.config";
import { createUserContent } from "@google/genai";
import { reportInsightPrompt } from "../utils/prompt";
import { TransactionTypeEnum } from "../enums/transaction.enum";

const reportSelect = `
  id,
  user_id AS "userId",
  period,
  sent_date AS "sentDate",
  status,
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

const resolveTransactionTypeColumn = async () => {
  const result = await pool.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_name = 'transactions'
       AND column_name IN ('transaction_type_enum', 'transaction_type', 'type')
     ORDER BY CASE
       WHEN column_name = 'transaction_type_enum' THEN 1
       WHEN column_name = 'transaction_type' THEN 2
       ELSE 3
     END
     LIMIT 1`
  );

  return result.rows[0]?.column_name ?? "type";
};

export const getAllReportsService = async(
  userId: string,
  pagination: {
    pageSize: number,
    pageNumber: number
  }
) => {
  const { pageSize, pageNumber } = pagination;
  const skip = (pageNumber - 1) * pageSize;

  const [reportsResult, totalCountResult] = await Promise.all([
    pool.query(
      `SELECT ${reportSelect}
       FROM reports
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, pageSize, skip]
    ),
    pool.query(
      `SELECT COUNT(*)::int AS count
       FROM reports
       WHERE user_id = $1`,
      [userId]
    ),
  ]);

  const totalCount = totalCountResult.rows[0]?.count ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize);

  return {
    reports: reportsResult.rows,
    pagination: {
      pageSize,
      pageNumber,
      totalCount,
      totalPages,
      skip,
    },
  };
};

export const updateReportSettingService = async(
  userId: string,
  body: UpdateReportSettingType
) => {
  const { isEnabled } = body;
  let nextReportDate: Date | null = null;

  const settingResult = await pool.query(
    `SELECT id, user_id AS "userId", frequency, is_enabled AS "isEnabled", next_report_date AS "nextReportDate", last_sent_date AS "lastSentDate"
     FROM report_settings
     WHERE user_id = $1
     LIMIT 1`,
    [userId]
  );

  const existingReportSetting = settingResult.rows[0];
  if (!existingReportSetting) throw new NotFoundException("Report setting not found");

  if (isEnabled) {
    const currentNextReportDate = existingReportSetting.nextReportDate;
    const now = new Date();
    if (!currentNextReportDate || currentNextReportDate <= now) {
      nextReportDate = calculateNextReportDate(existingReportSetting.lastSentDate);
    } else {
      nextReportDate = currentNextReportDate;
    }
  }

  await pool.query(
    `UPDATE report_settings
     SET is_enabled = COALESCE($1, is_enabled),
         next_report_date = $2,
         updated_at = NOW()
     WHERE user_id = $3`,
    [body.isEnabled ?? null, nextReportDate, userId]
  );
};

export const generateReportService = async(
  userId: string,
  fromDate: Date,
  toDate: Date
) => {
  const transactionTypeColumn = await resolveTransactionTypeColumn();

  const result = await pool.query(
    `WITH totals AS (
       SELECT
         COALESCE(SUM(CASE WHEN ${transactionTypeColumn} = $1 THEN ABS(amount) ELSE 0 END), 0)::numeric AS "totalIncome",
         COALESCE(SUM(CASE WHEN ${transactionTypeColumn} = $2 THEN ABS(amount) ELSE 0 END), 0)::numeric AS "totalExpenses"
       FROM transactions
       WHERE user_id = $3
         AND date >= $4
         AND date <= $5
     ),
     top_categories AS (
       SELECT
         category,
         SUM(ABS(amount)) AS total
       FROM transactions
       WHERE user_id = $3
         AND date >= $4
         AND date <= $5
         AND ${transactionTypeColumn} = $2
       GROUP BY category
       ORDER BY total DESC
       LIMIT 5
     )
     SELECT
       totals."totalIncome",
       totals."totalExpenses",
       COALESCE(
         (SELECT JSON_AGG(top_categories) FROM top_categories),
         '[]'::json
       ) AS categories
     FROM totals`,
    [TransactionTypeEnum.INCOME, TransactionTypeEnum.EXPENSE, userId, fromDate, toDate]
  );

  const row = result.rows[0];
  const totalIncome = Number(row?.totalIncome ?? 0);
  const totalExpenses = Number(row?.totalExpenses ?? 0);
  const categories = Array.isArray(row?.categories) ? row.categories : [];

  if (!totalIncome && !totalExpenses) return null;

  const byCategory = categories.reduce(
    (acc: any, item: any) => {
      const name = item.category ?? item._id;
      const total = Number(item.total ?? item.amount ?? 0);
      acc[name] = {
        amount: convertToRupee(total),
        percentage: totalExpenses > 0 ? Math.round((total / totalExpenses) * 100) : 0,
      };
      return acc;
    },
    {} as Record<string, { amount: number; percentage: number }>
  );

  const availableBalance = totalIncome - totalExpenses;
  const savingsRate = calculateSavingRate(totalIncome, totalExpenses);

  const periodLabel = `${format(fromDate, "MMMM d")} - ${format(toDate, "d, yyyy")}`;

  const insights = await generateInsightsAI({
    totalIncome,
    totalExpenses,
    availableBalance,
    savingsRate,
    categories: byCategory,
    periodLabel,
  });

  return {
    period: periodLabel,
    summary: {
      income: convertToRupee(totalIncome),
      expenses: convertToRupee(totalExpenses),
      balance: convertToRupee(availableBalance),
      savingsRate: Number(savingsRate.toFixed(1)),
      topCategories: Object.entries(byCategory)?.map(([name, cat]: any) => ({
        name,
        amount: cat.amount,
        percent: cat.percentage,
      })),
    },
    insights,
  };
};

async function generateInsightsAI({
  totalIncome,
  totalExpenses,
  availableBalance,
  savingsRate,
  categories,
  periodLabel
}: {
  totalIncome: number;
  totalExpenses: number;
  availableBalance: number;
  savingsRate: number;
  categories: Record<string, { amount: number; percentage: number }>;
  periodLabel: string;
}) {
  try {
    const prompt = reportInsightPrompt({
      totalIncome: convertToRupee(totalIncome),
      totalExpenses: convertToRupee(totalExpenses),
      availableBalance: convertToRupee(availableBalance),
      savingsRate: Number(savingsRate.toFixed(1)),
      categories,
      periodLabel,
    });

    const result = await genAI.models.generateContent({
      model: genAIModel,
      contents: [createUserContent([prompt])],
      config: {
        responseMimeType: "application/json",
      },
    });

    const response = result.text;
    const cleanedText = response?.replace(/```(?:json)?\n?/g, "").trim();

    if (!cleanedText) return [];
    const data = JSON.parse(cleanedText);
    return data;
  } catch (error) {
    return [];
  }
}

function calculateSavingRate(totalIncome: number, totalExpenses: number) {
  if (totalIncome <= 0) return 0;
  const savingsRate = ((totalIncome - totalExpenses) / totalIncome) * 100;
  return parseFloat(savingsRate.toFixed(2));
}
