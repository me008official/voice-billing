import { notFound } from "next/navigation"
import connectDB from "@/lib/db/db"
import Bill from "@/module/bill"
import User from "@/module/user"
import BillPrintActions from "@/components/BillPrintActions"

const formatMoney = (value) => new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
}).format(Number(value) || 0)

export default async function BillPrintPage({ params }) {
    const { txn_id } = await params
    await connectDB()

    const bill = await Bill.findOne({ txn_id }).lean()
    if (!bill) {
        notFound()
    }

    const customer = await User.findOne({ customer_id: bill.customer_id }).lean()

    return (
        <main className="min-h-screen bg-slate-100 px-4 py-10 print:min-h-0 print:bg-white print:p-0">
            <div className="mx-auto max-w-3xl">
                <BillPrintActions />
                <article className="rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200 print:rounded-none print:p-0 print:shadow-none print:ring-0">
                    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
                        <div>
                            <h1 className="text-2xl font-bold tracking-tight">Bill / Receipt</h1>
                            <p className="mt-1 text-sm text-slate-500">Transaction: {bill.txn_id}</p>
                        </div>
                        <div className="text-right text-sm text-slate-600">
                            <p className="font-medium text-slate-900">Voice Billing</p>
                            <p>{bill.createdAt ? new Date(bill.createdAt).toLocaleString("en-IN") : ""}</p>
                        </div>
                    </header>

                    <section className="grid gap-4 border-b border-slate-200 py-6 sm:grid-cols-2">
                        <div>
                            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to</h2>
                            <p className="mt-2 font-semibold">{customer?.name || "Customer"}</p>
                            {customer?.phone && <p className="text-sm text-slate-600">{customer.phone}</p>}
                            {customer?.address && <p className="text-sm text-slate-600">{customer.address}</p>}
                        </div>
                        <div className="sm:text-right">
                            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill details</h2>
                            <p className="mt-2 text-sm text-slate-600">Bill ID: {bill.txn_id}</p>
                            <p className="text-sm text-slate-600">Created by: {bill.genrate_by || "AI"}</p>
                        </div>
                    </section>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-left text-sm">
                            <thead className="border-b border-slate-200 text-slate-500">
                                <tr>
                                    <th className="py-3 pr-3 font-medium">Item</th>
                                    <th className="px-3 py-3 text-right font-medium">Qty</th>
                                    <th className="px-3 py-3 text-right font-medium">Rate</th>
                                    <th className="py-3 pl-3 text-right font-medium">Amount</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {bill.products.map((item, index) => (
                                    <tr key={`${item.product_id}-${index}`}>
                                        <td className="py-4 pr-3">
                                            <p className="font-medium text-slate-900">{item.product_name}</p>
                                            {item.spoken_text && <p className="mt-0.5 text-xs text-slate-500">{item.spoken_text}</p>}
                                        </td>
                                        <td className="px-3 py-4 text-right tabular-nums">{item.quantity} {item.unit}</td>
                                        <td className="px-3 py-4 text-right tabular-nums">{formatMoney(item.unit_price)}</td>
                                        <td className="py-4 pl-3 text-right font-medium tabular-nums">{formatMoney(item.amount)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <footer className="mt-6 border-t border-slate-200 pt-5">
                        <div className="flex justify-between text-lg font-bold">
                            <span>Total</span>
                            <span>{formatMoney(bill.total_ammount)}</span>
                        </div>
                        <p className="mt-6 text-center text-xs text-slate-500">Thank you for your business.</p>
                    </footer>
                </article>
            </div>
        </main>
    )
}
