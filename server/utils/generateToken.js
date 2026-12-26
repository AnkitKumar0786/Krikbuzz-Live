import  jwt  from "jsonwebtoken"

const generateToken = (userId) => {
    
    const token = jwt.sign(
        {
            userId: userId.toString()
        },
        process.env.JWT_SECRET,
        {
            algorithm: "HS256",
            expiresIn: process.env.JWT_EXPIRES_IN || "7d"
        }
    );
    return token;
};

export default generateToken;