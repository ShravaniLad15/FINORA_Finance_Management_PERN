import { pool } from "../config/database.config";
import { NotFoundException, UnauthorizedException } from "../utils/app-error";
import { LoginSchemaType, RegisterSchemaType } from "../validators/auth.validator";
import { calculateNextReportDate } from "../utils/helper"
import { signJwtToken } from "../utils/jwt";
import { hashValue, compareValue } from "../utils/bcrypt";
import { ReportFrequencyEnum } from "../enums/report.enum";

const mapUserRow = (row: any) => ({
  _id: row.id,
  id: row.id,
  name: row.name,
  email: row.email,
  profilePicture: row.profilePicture,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

export const registerService = async(body: RegisterSchemaType) => {
  const { email, password, name } = body;
  const client = await pool.connect();

  try{
    await client.query("BEGIN");

    const existingUser = await client.query(
      "SELECT id FROM users WHERE email = $1 LIMIT 1",
      [email]
    );

    if(existingUser.rowCount) throw new UnauthorizedException("User already exists");

    const hashedPassword = await hashValue(password);

    const userResult = await client.query(
      `INSERT INTO users (name, email, password)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, profile_picture AS "profilePicture", created_at AS "createdAt", updated_at AS "updatedAt"`,
      [name, email, hashedPassword]
    );

    const newUser = userResult.rows[0];

    await client.query(
      `INSERT INTO report_settings (user_id, frequency, is_enabled, last_sent_date, next_report_date)
       VALUES ($1, $2, $3, $4, $5)`,
      [newUser.id, ReportFrequencyEnum.MONTHLY, true, null, calculateNextReportDate()]
    );

    await client.query("COMMIT");

    return { user: mapUserRow(newUser) };
  }catch(error){
    await client.query("ROLLBACK");
    throw error;
  } finally{
    client.release();
  }  
};

export const loginService = async(body: LoginSchemaType): Promise<any> => { //remove Promise<any> later , not a part of the tutorial
  const { email, password } = body;
  const userResult = await pool.query(
    `SELECT id, name, email, password, profile_picture AS "profilePicture", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM users
     WHERE email = $1
     LIMIT 1`,
    [email]
  );

  const user = userResult.rows[0];

  if(!user) throw new NotFoundException("Email/password not found")
  const isPasswordValid = await compareValue(password, user.password);
  
  if(!isPasswordValid)
    throw new UnauthorizedException("Invalid email/password");

  const { token, expiresAt} = signJwtToken({userId: user.id});

  const reportSettingResult = await pool.query(
    `SELECT id, frequency, is_enabled AS "isEnabled"
     FROM report_settings
     WHERE user_id = $1
     LIMIT 1`,
    [user.id]
  );

  const reportSetting = reportSettingResult.rows[0] || null;

  return {
    user: mapUserRow(user),
    accessToken: token,
    expiresAt,
    reportSetting,
  };

};