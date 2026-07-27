import { endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { pool } from "../../config/database.config";
import { generateReportService } from "../../services/report.services";
import { ReportStatusEnum } from "../../enums/report.enum";
import { calculateNextReportDate } from "../../utils/helper";
import { sendReportEmail } from "../../mailers/report.mailer";

export const processReportJob = async () => {
  const now = new Date();
  let processedCount = 0;
  let failedCount = 0;

  const from = startOfMonth(subMonths(now, 1));
  const to = endOfMonth(subMonths(now, 1));

  try {
    const settingsResult = await pool.query(
      `SELECT
         s.id AS "settingId",
         s.user_id AS "userId",
         s.frequency,
         s.is_enabled AS "isEnabled",
         s.next_report_date AS "nextReportDate",
         s.last_sent_date AS "lastSentDate",
         u.name,
         u.email
       FROM report_settings s
       JOIN users u ON u.id = s.user_id
       WHERE s.is_enabled = TRUE
         AND s.next_report_date IS NOT NULL
         AND s.next_report_date <= $1`,
      [now]
    );

    console.log("Running report");

    for (const setting of settingsResult.rows) {
      try {
        const report = await generateReportService(setting.userId, from, to);

        let emailSent = false;
        if (report) {
          try {
            await sendReportEmail({
              email: setting.email,
              username: setting.name,
              report: {
                period: report.period,
                totalIncome: report.summary.income,
                totalExpenses: report.summary.expenses,
                availableBalance: report.summary.balance,
                savingsRate: report.summary.savingsRate,
                topSpendingCategories: report.summary.topCategories,
                insights: report.insights,
              },
              frequency: setting.frequency,
            });

            emailSent = true;
          } catch (error) {
            console.log(`Email failed for ${setting.userId}`);
          }
        }

        const client = await pool.connect();
        try {
          await client.query("BEGIN");

          await client.query(
            `INSERT INTO reports (
               user_id,
               period,
               sent_date,
               status,
               created_at,
               updated_at
             ) VALUES ($1, $2, $3, $4, $5, $5)`,
            [
              setting.userId,
              report?.period || `${format(from, "MMMM-d")}-${format(to, "d, yyyy")}`,
              now,
              report
                ? (emailSent ? ReportStatusEnum.SENT : ReportStatusEnum.FAILED)
                : ReportStatusEnum.NO_ACTIVITY,
              now,
            ]
          );

          await client.query(
            `UPDATE report_settings
             SET last_sent_date = $1,
                 next_report_date = $2,
                 updated_at = NOW()
             WHERE id = $3`,
            [emailSent && report ? now : null, calculateNextReportDate(now), setting.settingId]
          );

          await client.query("COMMIT");
          processedCount++;
        } catch (error) {
          await client.query("ROLLBACK");
          failedCount++;
          console.log(`Failed to process report`, error);
        } finally {
          client.release();
        }
      } catch (error) {
        console.log(`Failed to process report`, error);
        failedCount++;
      }
    }

    console.log(`Processed: ${processedCount} report`);
    console.log(`Failed: ${failedCount} report`);

    return {
      success: true,
      processedCount,
      failedCount,
    };
  } catch (error) {
    console.error("Error processing report", error);
    return {
      success: false,
      error: "Report processing failed",
    };
  }
};
