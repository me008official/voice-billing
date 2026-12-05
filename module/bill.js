import mongoose from "mongoose";

const productSchema = ({
    product_id: {
        type: String,
        require: true,
    },
    product_name: {
        type: String
    },
    spoken_text: {
        type: String
    },
    quantity: {
        type: String
    },
    unit: {
        type: String
    },
    unit_price: {
        type: String
    },
    amount: {
        type: String
    }
})

const billSchema = new mongoose.Schema({
    txn_id: {
        type: String,
        require: true,
        unique: true
    },
    customer_id: {
        type: String,
        require: true,
    },
    products: [productSchema],
    total_ammount: {
        type: String
    },
    genrate_by:{
        type:String,
        default:"AI"
    }
},{timestamps:true})

const Bill = mongoose.models.bill || mongoose.model("bill", billSchema)
export default Bill;