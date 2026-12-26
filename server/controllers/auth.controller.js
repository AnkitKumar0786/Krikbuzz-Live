import User from "../models/user.model.js";
import bcrypt from "bcrypt";
import generateToken from "../utils/generateToken.js";

const getPublicUser = (user) => {
    return {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role
    };
};

// signup..
export const signup = async (req, res) =>{

    try{
        const {name, email, password} = req.body;

        const existingUser = await User.findOne({email});

        if(existingUser){
            return res.status(409).json({
                message:"Email already registered"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const user = await User.create({
            name,
            email,
            password: hashedPassword,
            role: "fan"
        });

        const token = generateToken(user._id);

        return res.status(201).json({
            token,
            user: getPublicUser(user)
        });
    } catch(error){
        if(error.code === 11000){
            return res.status(409).json({
                message: "email already registered"
            });
        }

        console.error("Signup error: ", error.message);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};


// login.

export const login = async (req, res) => {
    try{
        const {email, password} = req.body;

        const user = await User.findOne({email})
            .select("+password");

        if(!user){
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        // compare pass
        const isMatch = await bcrypt.compare(
            password,
            user.password
        );

        if(!isMatch){
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const token = generateToken(user._id);

        return res.status(200).json({
            token,
            user: getPublicUser(user)
        });
        
    }catch(error){
        console.error("Login error:", error.message);

        return res.status(500).json({
            message:"Internal server error"
        });
    }
};

// Get currently authenticated user
export const getMe = (req, res) => {

    return res.status(200).json({
        user: getPublicUser(req.user)
    });
};