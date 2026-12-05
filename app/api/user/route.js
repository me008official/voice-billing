import User from "@/module/user"
import { NextResponse } from "next/server"
import { v4 } from "uuid"

export async function GET(req, res) {
    const getUser = await User.find()
    if (!getUser) {
        return NextResponse.json({ message: "Database Error" })
    }
    return NextResponse.json({ message: "Data get ", user: getUser })
}
export async function POST(req, res) {
    const { name, phone } = await req.json()
    const setUser = new User({
        customer_id: v4(),
        name: name,
        phone: phone || ""
    })

    await setUser.save()
    if (!setUser) {
        return NextResponse.json({ message: "Database Error" })
    }
    return NextResponse.json({ message: "Data get ", user: setUser })
}