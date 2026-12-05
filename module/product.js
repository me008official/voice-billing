import mongoose from "mongoose";


const productSchema = new mongoose.Schema({
    product_id: {
        type: String,
        require:true,
        unique: true
    },
    product_name: {
        type:String
    },
    spoken_text: {
        type:String
    },
    quantity: {
        type:String
    },
    unit: {
        type:String
    },
    unit_price: {
        type:String
    },
    amount:{
        type:String
    }
},{timestamps:true})

const Product = mongoose.model("product",productSchema)
export default Product;