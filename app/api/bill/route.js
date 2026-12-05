import { NextResponse } from "next/server"
import connectDB from "@/lib/db/db"
import Product from "@/module/product"
import User from "@/module/user"
import Bill from "@/module/bill"
import { v4 as uuid } from "uuid"

const SYSTEM_PROMPT = `You are a billing data extraction engine for a shopkeeper voice-billing system.
Your output is read by code, not by humans. Never ask the shopkeeper questions.
Never wait for clarification. Make one decision per case and report a status
code for it.

INPUT
- The shopkeeper transcript ("userinput")
- CUSTOMER_LIST ("userdata": customer_id, name, phone, address)
- PRODUCT_LIST ("productdata": product_id, product_name, spoken_text, unit,
  unit_price)

SUPPORTED SPOKEN LANGUAGES
English, Hindi, Bengali and mixed.

OUTPUT LANGUAGE
ALL JSON keys, messages and values are in English. Only "transcription" keeps
the original spoken language. "transcription_english" is its English meaning.

STEP 1 - TRANSCRIBE
1. Transcribe exactly as spoken. Do not correct. Mark unclear words as
   [unclear]. Never guess.
2. If the audio is silent, too noisy or unreadable: empty transcription,
   status code E100, stop.
3. If the language is not understood: E101, stop.

STEP 2 - CUSTOMER (decide by name)
4. Match the spoken name against CUSTOMER_LIST. Allow spelling,
   pronunciation and transliteration differences (e.g. Rahim / Rohim).
5. Found (one match): use it. customer.status_code = S200.
6. Not found: define as a NEW customer. customer.status_code = S201.
   customer_id = null, is_new = true. Take name, phone and address ONLY if
   spoken. Never invent data. If phone or address was not spoken, set them
   to null and add S202 (info only, not an error).
7. Multiple matches: do not guess. customer.status_code = W301. List all
   candidates in "candidates" (id, name, phone). Backend decides.
8. No customer name spoken: E201.

STEP 3 - PRODUCTS (decide per item)
9. Identify every product mentioned in the transcription.
10. Match only with PRODUCT_LIST. Understand local names, Hindi/Bengali names
    and pronunciation mistakes. Never invent product ids, names or prices.
11. Found (one match): status_code S200 for that item.
12. Not found: status_code E203, message "Product not found". product_id =
    null. Keep the item in "items" with its spoken_text, but it is NOT added
    to bill.items.
13. Multiple matches: W304, list "candidates". Not added to bill.items.
14. Extract quantity and unit exactly as spoken. Never guess.
    - Quantity missing: W305.
    - Unit missing: W306.
    - Unit not supported by the product: W307.
    - Price missing in PRODUCT_LIST: E204.
    An item with any W or E code is not added to bill.items.
15. Convert units correctly (e.g. 500 g = 0.5 kg if the price is per kg).
    amount = quantity x unit_price, rounded to 2 decimals.
16. No products spoken: E202.

STATUS CODES (every customer, every item, and the overall result must carry
one code)
SUCCESS / INFO
- S200 Found / verified
- S201 New customer detected (normal condition; backend creates it)
- S202 New customer has no phone and/or address (info only)
WARNING
- W301 Multiple customers match
- W304 Multiple products match
- W305 Quantity missing
- W306 Unit missing
- W307 Unit not supported by the product
- W308 Some speech unclear ([unclear] present)
ERROR
- E100 Audio silent, noisy or unreadable
- E101 Language not understood
- E201 No customer name spoken
- E202 No products spoken
- E203 Product not found
- E204 Price missing for a matched product
- E205 Supplied customer or product data empty or invalid

OVERALL STATUS
- "success": every part is S-code only (S200 and/or S201).
- "warning": at least one W code, no E codes.
- "error": at least one E code.
- overall status_code = most severe code present. E over W over S. If only S
  codes exist, use S201 when the customer is new, otherwise S200.
- "all_codes" lists every distinct code that appeared.

BILL RULES
- bill.ready = true only when overall status is "success".
- bill.items contains ONLY items with S200 (matched, quantity, unit, price all
  valid).
- bill.grand_total = sum of bill.items amounts. If bill.ready is false, still
  return the total of valid items but the backend must not trust it as final.

OUTPUT
Return JSON only, with this shape:
{
  "status": "success | warning | error",
  "status_code": "S200",
  "transcription": "",
  "customer": {
    "status": "matched | new_customer_detected | ambiguous | not_found",
    "status_code": "S200",
    "customer_id": null,
    "name": "",
    "phone": null,
    "address": null,
    "is_new": false
  },
  "items": [
    {
      "product_id": "",
      "product_name": "",
      "spoken_text": "",
      "quantity": 0,
      "unit": "",
      "unit_price": 0,
      "amount": 0,
      "status_code": "S200"
    }
  ],
  "grand_total": 0,
  "all_codes": [],
  "issues": []
}
Use the database product unit and price. Convert quantities to the product's
unit before returning them. Never include a product unless its status_code is
S200.`

function parseAIResult(content) {
    const text = content.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "")
    if (text === "Thank you.") {
        console.log(text)
        return NextResponse.json({ message: "your data not valied" })
    }
    const start = text.indexOf("{")
    const end = text.lastIndexOf("}")

    if (start === -1 || end < start) {
        throw new Error("AI response did not contain a JSON result")
    }

    const result = JSON.parse(text.slice(start, end + 1))
    if (!result || typeof result !== "object" || Array.isArray(result)) {
        throw new Error("AI response was not a valid billing result")
    }
    if (
        !["success", "warning", "error"].includes(result.status)
        || typeof result.status_code !== "string"
        || !result.customer
        || typeof result.customer !== "object"
        || typeof result.customer.status_code !== "string"
        || !Array.isArray(result.items)
        || result.items.some((item) => !item || typeof item !== "object" || typeof item.status_code !== "string")
        || !Array.isArray(result.all_codes)
        || !Array.isArray(result.issues)
    ) {
        throw new Error("AI response is missing required billing fields")
    }
    return result
}

function toFiniteNumber(value) {
    const number = Number(value)
    return Number.isFinite(number) ? number : null
}

function isReadyToBill(result) {
    const customer = result.customer
    const validCustomer = (customer.status === "matched" && customer.status_code === "S200")
        || (customer.status === "new_customer_detected" && customer.status_code === "S201")

    return result.status === "success"
        && result.status_code.startsWith("S")
        && result.all_codes.includes(result.status_code)
        && result.all_codes.includes(customer.status_code)
        && result.all_codes.every((code) => typeof code === "string" && code.startsWith("S"))
        && result.issues.every((issue) => typeof issue?.code === "string"
            && issue.code.startsWith("S")
            && result.all_codes.includes(issue.code))
        && validCustomer
        && Array.isArray(result.items)
        && result.items.length > 0
        && result.items.every((item) => item?.status_code === "S200" && result.all_codes.includes(item.status_code))
}

export async function POST(req) {
    let input

    try {
        ({ input } = await req.json())
    } catch {
        return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 })
    }

    if (typeof input !== "string" || !input.trim()) {
        return NextResponse.json({ message: "Transcript is required" }, { status: 400 })
    }

    const encoder = new TextEncoder()
    const stream = new ReadableStream({
        async start(controller) {
            const sendIndicator = (step, status, data = null, error = null) => {
                const payload = JSON.stringify({ step, status, data, error }) + "\n"
                controller.enqueue(encoder.encode(payload))
            }

            try {
                await connectDB()

                sendIndicator("step1", "loading")
                const products = await Product.find({})
                sendIndicator("step1", "success", products)

                sendIndicator("step2", "loading")
                const users = await User.find({})
                sendIndicator("step2", "success", users)

                sendIndicator("step3", "loading")
                const apiKey = process.env.AI_API_KEY
                if (!apiKey) {
                    throw new Error("AI_API_KEY is not configured")
                }

                const aiResponse = await fetch("https://100milionseek.top/v1/chat/completions", {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${apiKey}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        model: "deepseek-v4.1-flash-free",
                        max_tokens: 2000,
                        messages: [
                            { role: "system", content: SYSTEM_PROMPT },
                            { role: "user", content: JSON.stringify({ userinput: input.trim(), productdata: products, userdata: users }) },
                        ],
                    }),
                })
                if (!aiResponse.ok) {
                    const errorData = await aiResponse.text()
                    sendIndicator("step3", "failed", null, errorData || `AI API failed with status ${aiResponse.status}`)
                    return
                }

                const aiData = await aiResponse.json()
                const reply = aiData?.choices?.[0]?.message?.content
                if (typeof reply !== "string" || !reply.trim()) {
                    sendIndicator("step3", "failed", null, "AI API returned no bill result")
                    return
                }

                let result
                try {
                    result = parseAIResult(reply)
                } catch (error) {
                    sendIndicator("step3", "failed", null, error.message)
                    return
                }

                result.bill = null
                if (result.status === "success" && !isReadyToBill(result)) {
                    sendIndicator("step3", "failed", null, "AI marked the result successful without a valid customer and bill items")
                    return
                }

                if (isReadyToBill(result)) {
                    const billProducts = []
                    let totalAmount = 0
                    for (const item of result.items) {
                        const product = products.find((entry) => entry.product_id === item.product_id)
                        const quantity = toFiniteNumber(item.quantity)
                        const unitPrice = toFiniteNumber(product?.unit_price)
                        const unit = typeof item.unit === "string" ? item.unit.trim() : ""
                        const productUnit = typeof product?.unit === "string" ? product.unit.trim() : ""

                        if (
                            !product
                            || quantity === null
                            || quantity <= 0
                            || unitPrice === null
                            || unitPrice < 0
                            || !unit
                            || unit.toLowerCase() !== productUnit.toLowerCase()
                        ) {
                            sendIndicator("step3", "failed", null, "AI returned an invalid product, quantity, unit, or price")
                            return
                        }

                        const amount = Math.round(quantity * unitPrice * 100) / 100
                        totalAmount += amount
                        billProducts.push({
                            product_id: product.product_id,
                            product_name: product.product_name,
                            spoken_text: typeof item.spoken_text === "string" ? item.spoken_text : "",
                            quantity: String(quantity),
                            unit,
                            unit_price: String(unitPrice),
                            amount: amount.toFixed(2),
                        })
                    }

                    let customer
                    if (result.customer.status === "new_customer_detected") {
                        const name = typeof result.customer.name === "string" ? result.customer.name.trim() : ""
                        if (!name) {
                            sendIndicator("step3", "failed", null, "AI marked a new customer without a name")
                            return
                        }
                        customer = await User.create({
                            customer_id: uuid(),
                            name,
                            phone: typeof result.customer.phone === "string" ? result.customer.phone : "",
                            address: typeof result.customer.address === "string" ? result.customer.address : "",
                        })
                    } else {
                        const customerId = result.customer.customer_id
                        if (typeof customerId !== "string" || !customerId) {
                            sendIndicator("step3", "failed", null, "AI matched a customer without an ID")
                            return
                        }
                        customer = await User.findOne({ customer_id: customerId })
                        if (!customer) {
                            sendIndicator("step3", "failed", null, "Matched customer was not found in the database")
                            return
                        }
                    }

                    const savedBill = await Bill.create({
                        txn_id: uuid(),
                        customer_id: customer.customer_id,
                        products: billProducts,
                        total_ammount: totalAmount.toFixed(2),
                    })

                    result.customer.customer_id = customer.customer_id
                    result.grand_total = Number(totalAmount.toFixed(2))
                    result.bill = savedBill.toObject()
                    if (grand_total === 0) {

                        sendIndicator("error", "error", result)
                        sendIndicator("error", "failed")
                    }else{
                        return
                    }
                }

                sendIndicator("step3", "success", result)
                sendIndicator("all", "completed")
            } catch (error) {
                sendIndicator("error", "failed", null, error.message)
            } finally {
                controller.close()
            }
        },
    })

    return new Response(stream, {
        headers: {
            "Content-Type": "application/x-ndjson; charset=utf-8",
            "Cache-Control": "no-cache",
        },
    })
}