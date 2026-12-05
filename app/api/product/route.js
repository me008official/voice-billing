import connectDB from "@/lib/db/db"
import Product from "@/module/product"
import { NextResponse } from "next/server"
import { v4 } from "uuid"

export async function GET(req, res) {
    await connectDB()
    const getProduct = await Product.find({})
    if (!getProduct) {
        return NextResponse.json({ message: "Database Error" })
    }
    return NextResponse.json({ message: "Data get ", items: getProduct })
}

export async function POST(req, res) {
    await connectDB()
    const getProduct = await new Product({
        product_id:v4(),
        product_name: "Potato(Allu)",
        spoken_text: "Allu,Allue,Potato",
        quantity: "50",
        unit:"KG",
        unit_price: "20",
        ammount: "1000"
    })
    await getProduct.save()
    if (!getProduct) {
        return NextResponse.json({ message: "Database Error" })
    }
    return NextResponse.json({ message: "Data get ", items: getProduct })
}

