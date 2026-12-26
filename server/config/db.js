import mongoose from "mongoose";

const connectDB = async() => {
    if(!process.env.MONGO_URI){
        throw new Error("MONGO URI is missing");
    }
    
    const conn = await mongoose.connect(process.env.MONGO_URI);

    console.log(`MongoDB connected: ${conn.connection.name}`);
};

export default connectDB;