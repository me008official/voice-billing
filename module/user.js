import mongoose from "mongoose";


const userSchema = new mongoose.Schema({
    customer_id: {
        type: String,
        require: true,
        unique: true
    },
    name: {
        type: String
    },
    phone: {
        type: String
    },
    address: {
        type: String
    },
}, { timestamps: true })

const User = mongoose.models.user || mongoose.model("user", userSchema)
export default User;