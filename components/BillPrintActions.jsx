"use client"

import Link from "next/link"

export default function BillPrintActions() {
    return (
        <div className="mb-6 flex justify-end gap-3 print:hidden">
            <Link href="/" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Create another bill
            </Link>
            <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
            >
                Print / Save PDF
            </button>
        </div>
    )
}
