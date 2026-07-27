import { pool } from "../config/database.config";
import { NotFoundException } from "../utils/app-error";
import { UpdateUserType } from "../validators/user.validator";

export const findByIdUserService = async(userId: string) => {
  const result = await pool.query(
    `SELECT id AS "_id", id, name, email, profile_picture AS "profilePicture", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );

  return result.rows[0] || null;
};


export const updateUserService = async(
  userId: string,
  body: UpdateUserType,
  profilePic?: Express.Multer.File 
) => {
  const result = await pool.query(
    `UPDATE users
     SET name = COALESCE($1, name),
         profile_picture = COALESCE($2, profile_picture),
         updated_at = NOW()
     WHERE id = $3
     RETURNING id AS "_id", id, name, email, profile_picture AS "profilePicture", created_at AS "createdAt", updated_at AS "updatedAt"`,
    [body.name ?? null, profilePic?.path ?? null, userId]
  );

  if(!result.rowCount) throw new NotFoundException("User not found");

  return result.rows[0];
}