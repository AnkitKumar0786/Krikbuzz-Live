import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcrypt";

import connectDB from "../config/db.js";
import User from "../models/user.model.js";
import { signupSchema } from "../validators/auth.validators.js";


const seedAdmin = async () => {

    try {

        // Read and validate admin credentials
        const result = signupSchema.safeParse({
            name: process.env.ADMIN_NAME,
            email: process.env.ADMIN_EMAIL,
            password: process.env.ADMIN_PASSWORD
        });

        if (!result.success) {

            const invalidFields = result.error.issues.map(
                (issue) => issue.path.join(".")
            );

            throw new Error(
                `Invalid admin configuration: ${invalidFields.join(", ")}`
            );
        }

        const { name, email, password } = result.data;


        // Connect to MongoDB
        await connectDB();


        // Ensure unique indexes are ready
        await User.init();


        // Check whether account already exists
        const existingUser = await User.findOne({ email });

        if (existingUser) {

            if (existingUser.role === "admin") {
                console.log("Admin already exists");
                return;
            }

            throw new Error(
                "This email is already registered as a fan"
            );
        }


        // Hash the admin password
        const hashedPassword = await bcrypt.hash(password, 12);


        // Create admin account
        const admin = await User.create({
            name,
            email,
            password: hashedPassword,
            role: "admin"
        });


        console.log("Admin created successfully");
        console.log("Admin ID:", admin._id);
        console.log("Admin email:", admin.email);

    } catch (error) {

        console.error("Admin seeding failed:", error.message);

        process.exitCode = 1;

    } finally {

        await mongoose.disconnect();

        console.log("MongoDB disconnected");
    }
};


seedAdmin();