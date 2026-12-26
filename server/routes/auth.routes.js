import express from "express";
import{signup, login, getMe} from "../controllers/auth.controller.js";
import { signupSchema, loginSchema } from "../validators/auth.validators.js";
import validate from "../middleware/validate.middleware.js";
import { protect, adminOnly } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/signup", validate(signupSchema),signup);

router.post("/login", validate(loginSchema), login);

router.get("/me",protect,getMe);



export default router;