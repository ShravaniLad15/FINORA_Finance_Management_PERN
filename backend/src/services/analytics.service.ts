import { pool } from "../config/database.config";
import { DateRangeEnum, DateRangePreset } from "../enums/date-range.enum";
import { TransactionTypeEnum } from "../enums/transaction.enum";
import { getDateRange } from "../utils/date";
import { differenceInDays, subDays, subYears } from "date-fns";
import { convertToRupee } from "../utils/format-currency";

const toNumber = (value: unknown) => Number(value ?? 0);

const buildConditions = (
  userId: string,
  from?: Date | null,
  to?: Date | null,
  type?: TransactionTypeEnum
) => {
  const conditions = ["user_id = $1"];
  const values: any[] = [userId];

  if (from && to) {
    values.push(from, to);
    conditions.push(`date >= $${values.length - 1} AND date <= $${values.length}`);
  }

  if (type) {
    values.push(type);
    conditions.push(`type = $${values.length}`);
  }

  return { conditions, values };
};

export const summaryAnalyticsService = async(
  userId: string,
  dateRangePreset?: DateRangePreset,
  customFrom?: Date,
  customTo?: Date,
) => {
  const range = getDateRange(dateRangePreset, customFrom, customTo);
  const { from, to, value: rangeValue } = range;

  const currentFilter = buildConditions(userId, from, to);
  const currentQuery = `
    SELECT
      COALESCE(SUM(CASE WHEN type = $${currentFilter.values.length + 1} THEN amount ELSE 0 END), 0) AS "totalIncome",
      COALESCE(SUM(CASE WHEN type = $${currentFilter.values.length + 2} THEN amount ELSE 0 END), 0) AS "totalExpenses",
      COUNT(*)::int AS "transactionCount"
    FROM transactions
    WHERE ${currentFilter.conditions.join(" AND ")}
  `;

  const currentResult = await pool.query(
    currentQuery,
    [...currentFilter.values, TransactionTypeEnum.INCOME, TransactionTypeEnum.EXPENSE]
  );

  const current = currentResult.rows[0] || {};
  const totalIncome = toNumber(current.totalIncome);
  const totalExpenses = toNumber(current.totalExpenses);
  const availableBalance = totalIncome - totalExpenses;
  const transactionCount = toNumber(current.transactionCount);

  let percentageChange: any = {
    income: 0,
    expenses: 0,
    balance: 0,
    prevPeriodFrom: null,
    prevPeriodTo: null,
    previousValues: {
      incomeAmount: 0,
      expenseAmount: 0,
      balanceAmount: 0,
    },
  };

  if (from && to && rangeValue !== DateRangeEnum.ALL_TIME) {
    const period = differenceInDays(to, from) + 1;
    const isYearly = [DateRangeEnum.LAST_YEAR, DateRangeEnum.THIS_YEAR].includes(rangeValue);
    const prevPeriodFrom = isYearly ? subYears(from, 1) : subDays(from, period);
    const prevPeriodTo = isYearly ? subYears(to, 1) : subDays(to, period);

    const prevFilter = buildConditions(userId, prevPeriodFrom, prevPeriodTo);
    const prevQuery = `
      SELECT
        COALESCE(SUM(CASE WHEN type = $${prevFilter.values.length + 1} THEN amount ELSE 0 END), 0) AS "totalIncome",
        COALESCE(SUM(CASE WHEN type = $${prevFilter.values.length + 2} THEN amount ELSE 0 END), 0) AS "totalExpenses"
      FROM transactions
      WHERE ${prevFilter.conditions.join(" AND ")}
    `;

    const previousResult = await pool.query(
      prevQuery,
      [...prevFilter.values, TransactionTypeEnum.INCOME, TransactionTypeEnum.EXPENSE]
    );

    const previous = previousResult.rows[0] || {};
    const prevIncome = toNumber(previous.totalIncome);
    const prevExpenses = toNumber(previous.totalExpenses);
    const prevBalance = prevIncome - prevExpenses;

    percentageChange = {
      income: calculatePercentageChange(prevIncome, totalIncome),
      expenses: calculatePercentageChange(prevExpenses, totalExpenses),
      balance: calculatePercentageChange(prevBalance, availableBalance),
      prevPeriodFrom,
      prevPeriodTo,
      previousValues: {
        incomeAmount: prevIncome,
        expenseAmount: prevExpenses,
        balanceAmount: prevBalance,
      },
    };
  }

  return {
    availableBalance: convertToRupee(availableBalance),
    totalIncome: convertToRupee(totalIncome),
    totalExpenses: convertToRupee(totalExpenses),
    savingsRate: {
      percentage: parseFloat(calculateSavingRate(totalIncome, totalExpenses).toFixed(2)),
      expenseRatio: parseFloat(((totalExpenses <= 0 ? 0 : (totalExpenses / totalIncome) * 100) || 0).toFixed(2)),
    },
    transactionCount,
    percentageChange: {
      ...percentageChange,
      previousValues: {
        incomeAmount: convertToRupee(percentageChange.previousValues.incomeAmount),
        expenseAmount: convertToRupee(percentageChange.previousValues.expenseAmount),
        balanceAmount: convertToRupee(percentageChange.previousValues.balanceAmount),
      },
    },
    preset: {
      ...range,
      value: rangeValue || DateRangeEnum.ALL_TIME,
      label: range?.label || "All Time",
    },
  };
};

export const chartAnalyticsService = async(
  userId: string,
  dateRangePreset?: DateRangePreset,
  customFrom?: Date,
  customTo?: Date,
) => {
  const range = getDateRange(dateRangePreset, customFrom, customTo);
  const { from, to, value: rangeValue } = range;

  const filter = buildConditions(userId, from, to);
  const query = `
    SELECT
      TO_CHAR(date::date, 'YYYY-MM-DD') AS date,
      COALESCE(SUM(CASE WHEN type = $${filter.values.length + 1} THEN amount ELSE 0 END), 0) AS income,
      COALESCE(SUM(CASE WHEN type = $${filter.values.length + 2} THEN amount ELSE 0 END), 0) AS expenses,
      COUNT(*) FILTER (WHERE type = $${filter.values.length + 1})::int AS "incomeCount",
      COUNT(*) FILTER (WHERE type = $${filter.values.length + 2})::int AS "expenseCount"
    FROM transactions
    WHERE ${filter.conditions.join(" AND ")}
    GROUP BY date::date
    ORDER BY date::date ASC
  `;

  const result = await pool.query(query, [...filter.values, TransactionTypeEnum.INCOME, TransactionTypeEnum.EXPENSE]);

  const transformedData = result.rows.map((item) => ({
    date: item.date,
    income: convertToRupee(toNumber(item.income)),
    expenses: convertToRupee(toNumber(item.expenses)),
  }));

  const totalIncomeCount = result.rows.reduce((sum, item) => sum + toNumber(item.incomeCount), 0);
  const totalExpenseCount = result.rows.reduce((sum, item) => sum + toNumber(item.expenseCount), 0);

  return {
    chartData: transformedData,
    totalIncomeCount,
    totalExpenseCount,
    preset: {
      ...range,
      value: rangeValue || DateRangeEnum.ALL_TIME,
      label: range?.label || "All Time",
    },
  };
};

export const expensePieChartBreakdownService = async(
  userId: string,
  dateRangePreset?: DateRangePreset,
  customFrom?: Date,
  customTo?: Date,
) => {
  const range = getDateRange(dateRangePreset, customFrom, customTo);
  const { from, to, value: rangeValue } = range;

  const filter = buildConditions(userId, from, to, TransactionTypeEnum.EXPENSE);
  const query = `
    SELECT category, COALESCE(SUM(amount), 0) AS value
    FROM transactions
    WHERE ${filter.conditions.join(" AND ")}
    GROUP BY category
    ORDER BY value DESC
  `;

  const result = await pool.query(query, filter.values);
  const grouped = result.rows.map((row) => ({
    name: row.category,
    value: toNumber(row.value),
  }));

  const topThree = grouped.slice(0, 3);
  const othersValue = grouped.slice(3).reduce((sum, item) => sum + item.value, 0);
  const breakdownSource = othersValue > 0 ? [...topThree, { name: "others", value: othersValue }] : topThree;
  const totalSpent = breakdownSource.reduce((sum, item) => sum + item.value, 0);

  const transformedData = {
    totalSpent: convertToRupee(totalSpent),
    breakdown: breakdownSource.map((item) => ({
      ...item,
      value: convertToRupee(item.value),
      percentage: totalSpent === 0 ? 0 : Math.round((item.value / totalSpent) * 100),
    })),
  };

  return {
    ...transformedData,
    preset: {
      ...range,
      value: rangeValue || DateRangeEnum.ALL_TIME,
      label: range?.label || "All Time",
    },
  };
};

function calculatePercentageChange(previous: number, current: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  const changes = ((current - previous) / Math.abs(previous)) * 100;
  const cappedChanges = Math.min(Math.max(changes, -100), 100);
  return parseFloat(cappedChanges.toFixed(2));
}

function calculateSavingRate(totalIncome: number, totalExpenses: number) {
  if (totalIncome <= 0) return 0;
  const savingsRate = ((totalIncome - totalExpenses) / totalIncome) * 100;
  return parseFloat(savingsRate.toFixed(2));
}
