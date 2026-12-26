import {z} from "zod";

const emailSchema = z.string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Please enter a valid email"));
//pipe(z.email) -> validate the transformed email

const passwordSchema = z.string()
    .min(8,"Password must contain at least 8 characters")
    .refine(
        (password) => Buffer.byteLength(password,"utf8") <= 72,
        {
            message: "Password must not exceed 72 bytes"
        }
    );
    

export const signupSchema = z.strictObject({
    name: z.string()
        .trim()
        .min(2, "Name must contain at least 2 characters")
        .max(50,"Name must not exceed 50 chars"),

    email: emailSchema,
    password: passwordSchema
});

export const loginSchema = z.strictObject({
    email: emailSchema,
    password: passwordSchema
});