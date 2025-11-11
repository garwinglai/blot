export default function PaymentHistoryCard({ invoices }) {
  if (!invoices || invoices.length === 0) {
    return (
      <div className="mb-12">
        <div className="mb-4">
          <h2 className="text-xl font-light text-bg-dark">Payment history</h2>
        </div>
        <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-8">
          <div className="text-center">
            <div className="text-4xl mb-3">💳</div>
            <p className="text-sm text-neutral-dark/60">
              No payment history yet
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-12">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Payment history</h2>
      </div>
      <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 overflow-hidden">
        <table className="w-full">
          <thead className="bg-neutral-dark/5 border-b border-neutral-dark/10">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-neutral-dark/60 uppercase tracking-wider">
                Date
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-neutral-dark/60 uppercase tracking-wider">
                Description
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-neutral-dark/60 uppercase tracking-wider">
                Amount
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-neutral-dark/60 uppercase tracking-wider">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-dark/10">
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="hover:bg-neutral-dark/5">
                <td className="px-6 py-4 whitespace-nowrap text-sm text-bg-dark">
                  {new Date(invoice.date).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </td>
                <td className="px-6 py-4 text-sm text-bg-dark">
                  {invoice.description}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-bg-dark text-right font-medium">
                  ${invoice.amount.toFixed(2)}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right">
                  <span
                    className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${
                      invoice.status === "paid"
                        ? "bg-green-100 text-green-700"
                        : invoice.status === "pending"
                        ? "bg-yellow-100 text-yellow-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {invoice.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

