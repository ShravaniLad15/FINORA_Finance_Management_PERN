import { pool } from "../../config/database.config";
import { calculateNextOccurrence } from "../../utils/helper";

export const processRecurringTransactions = async () => {
  const now = new Date();
  let processedCount = 0;
  let failedCount = 0;

  try {
    const transactionsResult = await pool.query(
      `SELECT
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
         payment_method AS "paymentMethod"
       FROM transactions
       WHERE is_recurring = TRUE
         AND next_recurring_date IS NOT NULL
         AND next_recurring_date <= $1`,
      [now]
    );

    console.log("Starting recurring process");

    for (const tx of transactionsResult.rows) {
      const client = await pool.connect();
      try {
        const nextDate = calculateNextOccurrence(
          new Date(tx.nextRecurringDate),
          tx.recurringInterval
        );

        await client.query("BEGIN");

        await client.query(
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
             status,
             payment_method,
             created_at,
             updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, NULL, NULL, NULL, FALSE, $7, $8, $9, $10, NOW(), NOW())`,
          [
            tx.userId,
            tx.type,
            `Recurring - ${tx.title}`,
            tx.amount,
            tx.category,
            tx.receiptUrl ?? null,
            tx.description ?? null,
            tx.nextRecurringDate,
            tx.status,
            tx.paymentMethod,
          ]
        );

        await client.query(
          `UPDATE transactions
           SET next_recurring_date = $1,
               last_processed = $2,
               updated_at = NOW()
           WHERE id = $3`,
          [nextDate, now, tx.id]
        );

        await client.query("COMMIT");
        processedCount++;
      } catch (error) {
        await client.query("ROLLBACK");
        failedCount++;
        console.log(`Failed recurring tx: ${tx.id}`, error);
      } finally {
        client.release();
      }
    }

    console.log(`Processed: ${processedCount} transaction`);
    console.log(`Failed: ${failedCount} transaction`);

    return {
      success: true,
      processedCount,
      failedCount,
    };
  } catch (error) {
    console.error("Error Ocurred in processing transaction: ", error);

    return {
      success: false,
      error,
    };
  }
};
